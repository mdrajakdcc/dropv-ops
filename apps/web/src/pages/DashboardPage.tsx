import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { JOB_STATUSES, STAGE_META, formatUsd } from '@dropv-ops/shared';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { Avatar } from '../components/admin/Avatar';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';
import { Can } from '../permissions';

type JobBrief = {
  id: string;
  jobNumber: string;
  status: string;
  paymentStatus?: string;
  amount?: number;
  deadline?: string | null;
  customer?: { name?: string | null; city?: string | null; state?: string | null } | null;
};

type DashSummary = {
  period: { from: string | null; to: string };
  leadConversion: { total: number; won: number; lost: number; rate: number };
  leadsOpen: number;
  /** Orders in the period that reached "completed" */
  installsClosed: number;
  activeJobs: number;
  revenue: number;
  amountReceived: number;
  amountPending: number;
  csat: number | null;
  delayedCount: number;
  delayedJobs: JobBrief[];
  pipeline: Array<{ status: string; count: number }>;
  paymentBlocked: { count: number; items: JobBrief[] };
  unassignedCount: number;
  boxPrepQueue: {
    box_mechanical: number;
    box_hardware: number;
    box_software: number;
    items: JobBrief[];
  };
  deliveryQueue: {
    box_ready: number;
    delivery_scheduled: number;
    out_for_delivery: number;
    awaiting_signature: number;
    items: JobBrief[];
  };
  myJobs: { count: number; items: JobBrief[] };
  openTickets: {
    count: number;
    items: Array<{
      id: string;
      title: string;
      status: string;
      source?: string;
      surveyScore?: number;
      createdAt?: string;
    }>;
  };
  installsByWeek?: Record<string, number>;
};

type Persona = 'ops' | 'sales' | 'boxprep' | 'delivery' | 'support' | 'viewer';

const BOX_PREP_ROLES = ['mechanical_technician', 'hardware_engineer', 'software_engineer'];

function resolvePersona(roles: string[]): Persona {
  if (roles.includes('admin')) return 'ops';
  if (roles.includes('delivery_manager')) return 'delivery';
  if (roles.includes('sales_manager') || roles.includes('csr')) return 'sales';
  if (roles.some((r) => BOX_PREP_ROLES.includes(r))) return 'boxprep';
  if (roles.includes('driver')) return 'delivery';
  if (roles.includes('support')) return 'support';
  return 'viewer';
}

const PERSONA_COPY: Record<Persona, { title: string; sub: string }> = {
  ops: {
    title: 'Business snapshot',
    sub: 'What we sold, what we collected, and what customers still owe — then pipeline health.',
  },
  sales: {
    title: 'Sales dashboard',
    sub: 'Lead conversion, new orders to confirm, and orders waiting on payment.',
  },
  boxprep: {
    title: 'Box preparation',
    sub: 'Mechanical, hardware and software work assigned to you, and anything past deadline.',
  },
  delivery: {
    title: 'Deliveries',
    sub: 'Boxes ready to ship, scheduled and in-transit deliveries, and signatures still pending.',
  },
  support: {
    title: 'Support desk',
    sub: 'Open tickets, CSAT, and customer issues that need follow-up.',
  },
  viewer: {
    title: 'Dashboard',
    sub: 'Read-only snapshot of orders and performance.',
  },
};

const PERSONA_KICKER: Record<Persona, string> = {
  ops: 'Operations',
  sales: 'Sales',
  boxprep: 'Box prep',
  delivery: 'Delivery',
  support: 'Support',
  viewer: 'Overview',
};

function stageLabel(status: string) {
  return (STAGE_META as Record<string, { label?: string }>)[status]?.label || status?.replaceAll('_', ' ');
}

function placeOf(j: JobBrief) {
  return [j.customer?.city, j.customer?.state].filter(Boolean).join(', ');
}

function formatDate(d: string | Date) {
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function dueMeta(j: JobBrief) {
  return j.deadline ? `Due ${formatDate(j.deadline)}` : undefined;
}

const PERIODS = [
  { id: '30d', label: 'Last 30 days', days: 30 },
  { id: '3m', label: 'Last 3 months', days: 90 },
  { id: '6m', label: 'Last 6 months', days: 180 },
  { id: '1y', label: 'Last year', days: 365 },
  { id: 'overall', label: 'Overall', days: null },
] as const;

type PeriodId = (typeof PERIODS)[number]['id'];

function periodRange(id: PeriodId) {
  const to = new Date();
  if (id === 'overall') return { overall: true as const, from: null as Date | null, to };
  const preset = PERIODS.find((p) => p.id === id);
  const days = preset?.days ?? 30;
  return { overall: false as const, from: new Date(to.getTime() - days * 86400000), to };
}

function formatRangeLabel(from: Date | null, to: Date) {
  if (!from) return `All records through ${formatDate(to)}`;
  return `${formatDate(from)} – ${formatDate(to)}`;
}

function PeriodChips({
  value,
  onChange,
  rangeLabel,
}: {
  value: PeriodId;
  onChange: (id: PeriodId) => void;
  rangeLabel: string;
}) {
  return (
    <div className="dash-period">
      <div className="dash-period-chips" role="tablist" aria-label="Time period">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={value === p.id}
            className={`dash-period-chip${value === p.id ? ' is-active' : ''}`}
            onClick={() => onChange(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="dash-period-caption">{rangeLabel}</p>
    </div>
  );
}

function JobLinkRow({ job, meta }: { job: JobBrief; meta?: string }) {
  const name = job.customer?.name || 'Unknown customer';
  const href = `/jobs/${job.id}`;
  return (
    <div className="dash-row">
      <Avatar name={name} size="sm" />
      <div className="dash-row-meta">
        <Link to={href} className="dash-row-name">
          {name}
        </Link>
        <div className="dash-row-sub">
          <Link to={href}>{job.jobNumber}</Link>
          <span aria-hidden>·</span>
          <Link to={href}>{stageLabel(job.status)}</Link>
          {meta ? (
            <>
              <span aria-hidden>·</span>
              <span>{meta}</span>
            </>
          ) : null}
        </div>
        {placeOf(job) ? <span className="dash-row-place">{placeOf(job)}</span> : null}
      </div>
    </div>
  );
}

type QueueCount = { label: string; count: number };

function boxPrepCounts(data: DashSummary): QueueCount[] {
  const q = data.boxPrepQueue;
  return [
    { label: stageLabel('box_mechanical'), count: q.box_mechanical },
    { label: stageLabel('box_hardware'), count: q.box_hardware },
    { label: stageLabel('box_software'), count: q.box_software },
  ];
}

function deliveryCounts(data: DashSummary): QueueCount[] {
  const q = data.deliveryQueue;
  return [
    { label: stageLabel('box_ready'), count: q.box_ready },
    { label: stageLabel('delivery_scheduled'), count: q.delivery_scheduled },
    { label: stageLabel('out_for_delivery'), count: q.out_for_delivery },
    { label: 'Awaiting signature', count: q.awaiting_signature },
  ];
}

function sumCounts(list: QueueCount[]) {
  return list.reduce((n, c) => n + (c.count || 0), 0);
}

function QueueSection({
  title,
  sub,
  counts,
  items,
  emptyText,
  viewAllHref,
}: {
  title: string;
  sub: string;
  counts: QueueCount[];
  items: JobBrief[];
  emptyText: string;
  viewAllHref?: string;
}) {
  const total = sumCounts(counts);
  return (
    <section className="adm-card dash-section">
      <div className="dash-section-head">
        <div>
          <h2>{title}</h2>
          <p>{sub}</p>
        </div>
        {total > 0 && (
          <div className="dash-section-actions">
            <span className="dash-count">{total}</span>
            {viewAllHref ? (
              <Link to={viewAllHref} className="dash-link">
                View all
              </Link>
            ) : null}
          </div>
        )}
      </div>
      <div className="dash-soft-pills">
        {counts.map((c) => (
          <span key={c.label}>
            {c.label} <strong>{c.count}</strong>
          </span>
        ))}
      </div>
      {items.length === 0 ? (
        <p className="muted dash-empty-inline">{emptyText}</p>
      ) : (
        <div className="dash-list">
          {items.map((j) => (
            <JobLinkRow key={j.id} job={j} meta={dueMeta(j)} />
          ))}
        </div>
      )}
    </section>
  );
}

function FieldJobCard({ job, dueLabel }: { job: JobBrief; dueLabel?: string }) {
  const name = job.customer?.name || 'Unknown customer';
  const place = placeOf(job);
  const href = `/jobs/${job.id}`;

  return (
    <article className={`dash-field-card${dueLabel ? ' dash-field-card-warn' : ''}`}>
      <div className="dash-field-card-customer">
        <Avatar name={name} size="sm" />
        <div className="dash-field-card-meta">
          <Link to={href} className="dash-field-card-name">
            {name}
          </Link>
          {place ? <span className="dash-field-card-place">{place}</span> : null}
          {dueLabel ? <span className="dash-field-card-due">{dueLabel}</span> : null}
        </div>
      </div>
      <Link to={href} className="dash-field-card-order">
        {job.jobNumber}
      </Link>
      <Link to={href} className="dash-field-card-status adm-badge">
        {stageLabel(job.status)}
      </Link>
    </article>
  );
}

function FieldDashboard({
  data,
  kicker,
  queueTitle,
  queue,
  userName,
  period,
  onPeriodChange,
  rangeLabel,
  periodHint,
}: {
  data: DashSummary;
  kicker: string;
  queueTitle: string;
  queue: QueueCount[];
  userName?: string;
  period: PeriodId;
  onPeriodChange: (id: PeriodId) => void;
  rangeLabel: string;
  periodHint: string;
}) {
  const myIds = useMemo(() => new Set(data.myJobs.items.map((j) => j.id)), [data.myJobs.items]);
  const myDelayed = useMemo(
    () => data.delayedJobs.filter((j) => myIds.has(j.id)),
    [data.delayedJobs, myIds]
  );
  const stageBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const j of data.myJobs.items) {
      map.set(j.status, (map.get(j.status) || 0) + 1);
    }
    return [...map.entries()]
      .map(([status, count]) => ({ status, count }))
      .sort(
        (a, b) =>
          JOB_STATUSES.indexOf(a.status as (typeof JOB_STATUSES)[number]) -
          JOB_STATUSES.indexOf(b.status as (typeof JOB_STATUSES)[number])
      );
  }, [data.myJobs.items]);

  const firstName = userName?.split(' ')[0] || 'there';

  return (
    <div className="admin-page dash-page dash-page-field">
      <header className="dash-hero">
        <div>
          <p className="dash-kicker">{kicker}</p>
          <h1 className="page-title">Hi {firstName}</h1>
          <p className="page-sub">Your assigned orders, stages, and anything past deadline.</p>
        </div>
        <div className="dash-hero-actions">
          <Link to="/" className="btn-compact">
            My Work
          </Link>
          <Link to="/jobs" className="btn-compact secondary">
            All orders
          </Link>
        </div>
        <PeriodChips value={period} onChange={onPeriodChange} rangeLabel={rangeLabel} />
      </header>

      <div className="dash-field-stats">
        <article className="dash-field-stat">
          <p className="dash-field-stat-label">Assigned</p>
          <p className="dash-field-stat-value">{data.myJobs.count}</p>
          <p className="dash-field-stat-hint">Open orders on you · {periodHint}</p>
        </article>
        <article className={`dash-field-stat${myDelayed.length ? ' dash-field-stat-warn' : ''}`}>
          <p className="dash-field-stat-label">Needs attention</p>
          <p className="dash-field-stat-value">{myDelayed.length}</p>
          <p className="dash-field-stat-hint">Past stage deadline</p>
        </article>
        <article className="dash-field-stat">
          <p className="dash-field-stat-label">{queueTitle}</p>
          <p className="dash-field-stat-value">{sumCounts(queue)}</p>
          <p className="dash-field-stat-hint">Open across the team</p>
        </article>
      </div>

      <div className="dash-layout dash-field-layout">
        <div className="dash-main">
          {myDelayed.length > 0 && (
            <section className="adm-card dash-section">
              <div className="dash-section-head">
                <div>
                  <h2>Needs attention</h2>
                  <p>These assigned orders are past their stage deadline.</p>
                </div>
                <span className="dash-count dash-count-warn">{myDelayed.length}</span>
              </div>
              <div className="dash-field-list">
                <div className="dash-field-list-head" aria-hidden>
                  <span>Customer</span>
                  <span>Order</span>
                  <span>Status</span>
                </div>
                {myDelayed.map((j) => (
                  <FieldJobCard
                    key={j.id}
                    job={j}
                    dueLabel={
                      j.deadline ? `Due ${formatDate(j.deadline)}` : 'Overdue'
                    }
                  />
                ))}
              </div>
            </section>
          )}

          <section className="adm-card dash-section">
            <div className="dash-section-head">
              <div>
                <h2>Your orders</h2>
                <p>Tap customer, order number, or status to open the order.</p>
              </div>
              {data.myJobs.count > 0 && <span className="dash-count">{data.myJobs.count}</span>}
            </div>

            {data.myJobs.items.length === 0 ? (
              <div className="dash-field-empty">
                <strong>No orders assigned yet</strong>
                <p>When an order is assigned to you, the customer and stage will show here.</p>
                <Link to="/" className="btn-compact">
                  Go to My Work
                </Link>
              </div>
            ) : (
              <div className="dash-field-list">
                <div className="dash-field-list-head" aria-hidden>
                  <span>Customer</span>
                  <span>Order</span>
                  <span>Status</span>
                </div>
                {data.myJobs.items.map((j) => (
                  <FieldJobCard key={j.id} job={j} />
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="dash-side">
          <section className="adm-card dash-section">
            <div className="dash-section-head">
              <div>
                <h2>By stage</h2>
                <p>Where your assigned orders sit.</p>
              </div>
            </div>
            {stageBreakdown.length === 0 ? (
              <p className="muted dash-empty-inline">No open assignments.</p>
            ) : (
              <div className="dash-field-stage-list">
                {stageBreakdown.map((s) => (
                  <div key={s.status} className="dash-field-stage-row">
                    <span>{stageLabel(s.status)}</span>
                    <strong>{s.count}</strong>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="adm-card dash-section">
            <div className="dash-section-head">
              <div>
                <h2>{queueTitle}</h2>
                <p>Team-wide queue by stage.</p>
              </div>
            </div>
            <div className="dash-field-stage-list">
              {queue.map((q) => (
                <div key={q.label} className="dash-field-stage-row">
                  <span>{q.label}</span>
                  <strong>{q.count}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="adm-card dash-section">
            <div className="dash-section-head">
              <div>
                <h2>Shortcuts</h2>
                <p>Jump to daily tools.</p>
              </div>
            </div>
            <div className="dash-field-shortcuts">
              <Link to="/">My Work queue</Link>
              <Link to="/jobs">Browse all orders</Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function PipelineBars({ pipeline }: { pipeline: DashSummary['pipeline'] }) {
  const ordered = [...pipeline].sort(
    (a, b) =>
      JOB_STATUSES.indexOf(a.status as (typeof JOB_STATUSES)[number]) -
      JOB_STATUSES.indexOf(b.status as (typeof JOB_STATUSES)[number])
  );
  const max = Math.max(...ordered.map((p) => p.count), 1);
  if (!ordered.length) {
    return <p className="muted dash-empty-inline">No active orders in pipeline.</p>;
  }
  return (
    <div className="dash-pipeline">
      {ordered.map((p) => (
        <div key={p.status} className="dash-pipeline-row">
          <span className="dash-pipeline-label">{stageLabel(p.status)}</span>
          <div className="dash-pipeline-track" aria-hidden>
            <span style={{ width: `${Math.max(8, (p.count / max) * 100)}%` }} />
          </div>
          <span className="dash-pipeline-count">{p.count}</span>
        </div>
      ))}
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const roles = user?.roles || [];
  const persona = useMemo(() => resolvePersona(roles), [roles]);
  const copy = PERSONA_COPY[persona];
  const canExport = can(user, 'dashboard:export', 'jobs:export');
  const canLeads = can(user, 'leads:read', 'leads:read_own');
  const canJobs = can(user, 'jobs:read', 'jobs:read_own');
  const canTickets = can(user, 'tickets:read', 'tickets:manage');

  const [data, setData] = useState<DashSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<PeriodId>('30d');
  const range = useMemo(() => periodRange(period), [period]);
  const rangeLabel = useMemo(
    () => formatRangeLabel(range.from, range.to),
    [range.from, range.to]
  );
  const periodHint = period === 'overall' ? 'All time' : PERIODS.find((p) => p.id === period)?.label || 'This period';

  useEffect(() => {
    const qs = new URLSearchParams();
    qs.set('to', range.to.toISOString());
    if (range.overall) qs.set('overall', '1');
    else if (range.from) qs.set('from', range.from.toISOString());

    let cancelled = false;
    setError('');
    api<{ data: DashSummary }>(`/dashboard/summary?${qs.toString()}`)
      .then((r) => {
        if (!cancelled) setData(r.data);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Could not load dashboard');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, range.from, range.overall, range.to]);

  const stats = useMemo(() => {
    if (!data) return [];
    const cards: Array<{ label: string; value: string | number; hint?: string }> = [];
    const inPeriod = periodHint.toLowerCase();

    const newOrders = data.pipeline
      .filter((p) => p.status === 'order_received' || p.status === 'order_confirmed')
      .reduce((n, p) => n + p.count, 0);

    if (persona === 'ops' || persona === 'viewer') {
      cards.push(
        {
          label: 'Lead conversion',
          value: `${Math.round((data.leadConversion.rate || 0) * 100)}%`,
          hint: `${data.leadConversion.won}/${data.leadConversion.total} won (${inPeriod})`,
        },
        { label: 'Active orders', value: data.activeJobs, hint: `Not completed · ${inPeriod}` },
        { label: 'Completed orders', value: data.installsClosed, hint: periodHint },
        { label: 'Delayed', value: data.delayedCount, hint: 'Past stage deadline' }
      );
      if (persona === 'ops') {
        cards.push({ label: 'Unassigned', value: data.unassignedCount, hint: 'Need a person' });
      }
    } else if (persona === 'sales') {
      cards.push(
        {
          label: 'Conversion',
          value: `${Math.round((data.leadConversion.rate || 0) * 100)}%`,
          hint: `${data.leadConversion.won} won · ${data.leadConversion.lost} lost`,
        },
        { label: 'Open leads', value: data.leadsOpen, hint: `Not won or lost · ${inPeriod}` },
        { label: 'New orders', value: newOrders, hint: 'Received or confirmed' },
        { label: 'Awaiting payment', value: data.paymentBlocked.count, hint: 'Not fully paid' },
        { label: 'Completed orders', value: data.installsClosed, hint: periodHint }
      );
    } else if (persona === 'delivery') {
      const q = data.deliveryQueue;
      cards.push(
        { label: stageLabel('box_ready'), value: q.box_ready, hint: 'Need a delivery slot' },
        { label: stageLabel('delivery_scheduled'), value: q.delivery_scheduled, hint: 'Slot confirmed' },
        { label: stageLabel('out_for_delivery'), value: q.out_for_delivery, hint: 'With a driver' },
        { label: 'Awaiting signature', value: q.awaiting_signature, hint: 'Delivered, not signed' },
        { label: 'Completed orders', value: data.installsClosed, hint: periodHint }
      );
    } else if (persona === 'boxprep') {
      const q = data.boxPrepQueue;
      cards.push(
        { label: stageLabel('box_mechanical'), value: q.box_mechanical, hint: 'Open' },
        { label: stageLabel('box_hardware'), value: q.box_hardware, hint: 'Open' },
        { label: stageLabel('box_software'), value: q.box_software, hint: 'Open' },
        { label: 'Assigned to you', value: data.myJobs.count, hint: 'Your open orders' }
      );
    } else if (persona === 'support') {
      cards.push(
        { label: 'Open tickets', value: data.openTickets.count, hint: `Open + in progress · ${periodHint}` },
        {
          label: 'CSAT',
          value: data.csat != null ? data.csat.toFixed(1) : '—',
          hint: `Avg survey score · ${periodHint}`,
        },
        { label: 'Active orders', value: data.activeJobs, hint: `In progress · ${periodHint}` },
        { label: 'Completed orders', value: data.installsClosed, hint: periodHint }
      );
    }

    return cards;
  }, [data, persona, periodHint]);

  function exportCsv() {
    if (!canExport) return;
    const t = localStorage.getItem('dropv_ops_token');
    fetch('/api/v1/dashboard/export/jobs.csv', {
      headers: t ? { Authorization: `Bearer ${t}` } : {},
    })
      .then((r) => r.text())
      .then((csv) => {
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'jobs.csv';
        a.click();
        URL.revokeObjectURL(url);
      });
  }

  if (loading) {
    return (
      <div className="admin-page dash-page">
        <header className="dash-hero">
          <div>
            <p className="dash-kicker">Dashboard</p>
            <h1 className="page-title">{copy.title}</h1>
            <p className="page-sub">{copy.sub}</p>
          </div>
          <PeriodChips value={period} onChange={setPeriod} rangeLabel={rangeLabel} />
        </header>
        <div className="adm-card">
          <SkeletonRows rows={6} cols={4} />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="admin-page dash-page">
        <EmptyState title="Dashboard unavailable" body={error || 'No data returned.'} />
      </div>
    );
  }

  // Individual contributors (box prep techs, drivers) get the personal work view
  const isDriverOnly =
    persona === 'delivery' && !roles.includes('delivery_manager') && roles.includes('driver');
  if (persona === 'boxprep' || isDriverOnly) {
    const isPrep = persona === 'boxprep';
    return (
      <FieldDashboard
        data={data}
        kicker={isPrep ? 'Box prep' : 'Driver'}
        queueTitle={isPrep ? 'Box prep queue' : 'Delivery queue'}
        queue={isPrep ? boxPrepCounts(data) : deliveryCounts(data)}
        userName={user?.name}
        period={period}
        onPeriodChange={setPeriod}
        rangeLabel={rangeLabel}
        periodHint={periodHint}
      />
    );
  }

  const showSalesBlocks = persona === 'sales' || persona === 'ops' || persona === 'viewer';
  const showBoxPrepBlocks = persona === 'ops' || persona === 'viewer';
  const showDeliveryBlocks = persona === 'delivery' || persona === 'ops' || persona === 'viewer';
  const showDelayed = ['ops', 'viewer', 'sales', 'delivery'].includes(persona);
  const showSupportBlocks = persona === 'support' || persona === 'ops';
  const showPipeline = ['ops', 'viewer', 'sales', 'delivery'].includes(persona);
  const showMoney = persona === 'ops' || persona === 'viewer' || persona === 'sales';
  const prepCounts = boxPrepCounts(data);
  const shipCounts = deliveryCounts(data);

  return (
    <div className="admin-page dash-page">
      <header className="dash-hero">
        <div>
          <p className="dash-kicker">Dashboard · {PERSONA_KICKER[persona]}</p>
          <h1 className="page-title">{copy.title}</h1>
          <p className="page-sub">{copy.sub}</p>
        </div>
        <div className="dash-hero-actions">
          {canJobs && (
            <Link to="/jobs" className="btn-compact secondary">
              Orders
            </Link>
          )}
          {canLeads && (
            <Link to="/leads" className="btn-compact secondary">
              Leads
            </Link>
          )}
          <Can perm={['dashboard:export', 'jobs:export']}>
            <button type="button" className="btn-compact" onClick={exportCsv}>
              Export CSV
            </button>
          </Can>
        </div>
        <PeriodChips value={period} onChange={setPeriod} rangeLabel={rangeLabel} />
      </header>

      {showMoney && (
        <section className="dash-money" aria-label="Money in this period">
          <article className="dash-money-card">
            <p className="dash-money-label">Sold</p>
            <p className="dash-money-value">{formatUsd(data.revenue)}</p>
            <p className="dash-money-hint">Order totals booked {periodHint.toLowerCase()}</p>
          </article>
          <article className="dash-money-card dash-money-collected">
            <p className="dash-money-label">Collected</p>
            <p className="dash-money-value">{formatUsd(data.amountReceived)}</p>
            <p className="dash-money-hint">Paid to us on those orders</p>
          </article>
          <article className="dash-money-card dash-money-owed">
            <p className="dash-money-label">Still owed</p>
            <p className="dash-money-value">{formatUsd(data.amountPending)}</p>
            <p className="dash-money-hint">Unpaid, including leftover after a deposit</p>
          </article>
        </section>
      )}

      <AdminStatCards stats={stats} />

      <div className="dash-layout">
        <div className="dash-main">
          {showBoxPrepBlocks && (
            <QueueSection
              title="Box prep queue"
              sub={`Mechanical → Hardware → Software work in progress · ${periodHint.toLowerCase()}.`}
              counts={prepCounts}
              items={data.boxPrepQueue.items}
              emptyText="Box preparation is clear."
            />
          )}

          {showDeliveryBlocks && (
            <QueueSection
              title="Delivery queue"
              sub={`Ready boxes, scheduled and in-transit deliveries, and pending signatures · ${periodHint.toLowerCase()}.`}
              counts={shipCounts}
              items={data.deliveryQueue.items}
              emptyText="No deliveries in progress."
            />
          )}

          {showDelayed && (
            <section className="adm-card dash-section">
              <div className="dash-section-head">
                <div>
                  <h2>Delayed orders</h2>
                  <p>Past the stage deadline — needs attention {periodHint.toLowerCase()}.</p>
                </div>
                {data.delayedCount > 0 && (
                  <div className="dash-section-actions">
                    <span className="dash-count dash-count-warn">{data.delayedCount}</span>
                    <Link to="/jobs?delayed=1" className="dash-link">
                      View all
                    </Link>
                  </div>
                )}
              </div>
              {data.delayedJobs.length === 0 ? (
                <EmptyState title="No delays" body="Nothing is past its stage deadline." />
              ) : (
                <div className="dash-list">
                  {data.delayedJobs.map((j) => (
                    <JobLinkRow
                      key={j.id}
                      job={j}
                      meta={dueMeta(j)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {showSalesBlocks && data.paymentBlocked.count > 0 && (
            <section className="adm-card dash-section">
              <div className="dash-section-head">
                <div>
                  <h2>Awaiting payment</h2>
                  <p>Open orders that are not fully paid yet.</p>
                </div>
                <div className="dash-section-actions">
                  <span className="dash-count dash-count-warn">{data.paymentBlocked.count}</span>
                  <Link to="/jobs?payment=unpaid" className="dash-link">
                    View all
                  </Link>
                </div>
              </div>
              <div className="dash-list">
                {data.paymentBlocked.items.map((j) => (
                  <JobLinkRow
                    key={j.id}
                    job={j}
                    meta={`Payment ${j.paymentStatus || 'pending'}${
                      j.amount != null ? ` · ${formatUsd(j.amount)}` : ''
                    }`}
                  />
                ))}
              </div>
            </section>
          )}

          {showSupportBlocks && canTickets && (
            <section className="adm-card dash-section">
              <div className="dash-section-head">
                <div>
                  <h2>Open tickets</h2>
                  <p>Support items that still need a response.</p>
                </div>
                <div className="dash-section-actions">
                  {data.openTickets.count > 0 && (
                    <span className="dash-count dash-count-warn">{data.openTickets.count}</span>
                  )}
                  <Link to="/tickets?status=needs_response" className="dash-link">
                    View all
                  </Link>
                </div>
              </div>
              {data.openTickets.items.length === 0 ? (
                <EmptyState title="No open tickets" body="Support queue is clear." />
              ) : (
                <div className="dash-list">
                  {data.openTickets.items.map((t) => (
                    <div key={t.id} className="dash-ticket-row">
                      <div>
                        <strong>{t.title}</strong>
                        <div className="dash-row-sub">
                          <span className="adm-badge">{t.status.replaceAll('_', ' ')}</span>
                          {t.surveyScore != null ? <span>CSAT {t.surveyScore}</span> : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="dash-side">
          {showPipeline && (
            <section className="adm-card dash-section">
              <div className="dash-section-head">
                <div>
                  <h2>Pipeline</h2>
                  <p>Active orders by stage · {periodHint.toLowerCase()}.</p>
                </div>
              </div>
              <PipelineBars pipeline={data.pipeline} />
            </section>
          )}

          {(persona === 'ops' || persona === 'delivery') && (
            <section className="adm-card dash-section">
              <div className="dash-section-head">
                <div>
                  <h2>Crew signals</h2>
                  <p>Where work is bottlenecked.</p>
                </div>
              </div>
              <div className="dash-signals">
                <div>
                  <span>Unassigned</span>
                  <strong>{data.unassignedCount}</strong>
                </div>
                <div>
                  <span>In box prep</span>
                  <strong>{sumCounts(prepCounts)}</strong>
                </div>
                <div>
                  <span>Awaiting payment</span>
                  <strong>{data.paymentBlocked.count}</strong>
                </div>
                <div>
                  <span>In delivery</span>
                  <strong>{sumCounts(shipCounts)}</strong>
                </div>
              </div>
            </section>
          )}

          {showSalesBlocks && canLeads && (
            <section className="adm-card dash-section">
              <div className="dash-section-head">
                <div>
                  <h2>Lead funnel</h2>
                  <p>Won vs lost vs total created {periodHint.toLowerCase()}.</p>
                </div>
                <Link to="/leads" className="dash-link">
                  Leads
                </Link>
              </div>
              <div className="dash-funnel">
                <div>
                  <span>Created</span>
                  <strong>{data.leadConversion.total}</strong>
                </div>
                <div>
                  <span>Won</span>
                  <strong>{data.leadConversion.won}</strong>
                </div>
                <div>
                  <span>Lost</span>
                  <strong>{data.leadConversion.lost}</strong>
                </div>
                <div>
                  <span>Open now</span>
                  <strong>{data.leadsOpen}</strong>
                </div>
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { JOB_STATUSES, type JobStatus } from '@dropv-ops/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { AdminTabs } from '../components/admin/AdminTabs';
import { toast } from '../components/Toast';
import { JobsBoard } from '../components/jobs/JobsBoard';
import { JobsTable } from '../components/jobs/JobsTable';
import {
  jobCapabilities,
  JobListScope,
  scopeLabel,
} from '../components/jobs/jobCapabilities';
import { isJobDelayed, jobAddress, JobRow, statusLabel } from '../components/jobs/types';

const PAGE_SIZE = 10;
type ViewId = 'board' | 'list';

const PAYMENT_FILTERS = ['all', 'unpaid', 'pending', 'partial', 'paid', 'refunded'] as const;
type PaymentFilter = (typeof PAYMENT_FILTERS)[number];

function parsePaymentFilter(value: string | null): PaymentFilter {
  if (value && (PAYMENT_FILTERS as readonly string[]).includes(value)) {
    return value as PaymentFilter;
  }
  return 'all';
}

const OPEN_STATUSES: JobStatus[] = JOB_STATUSES.filter((s) => s !== 'completed');

export function JobsPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const caps = useMemo(() => jobCapabilities(user), [user]);
  const [items, setItems] = useState<JobRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewId>('board');
  const [scope, setScope] = useState<JobListScope>(() => caps.defaultScope);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>(() =>
    parsePaymentFilter(searchParams.get('payment'))
  );
  const [delayedOnly, setDelayedOnly] = useState(
    () => searchParams.get('delayed') === '1' || searchParams.get('delayed') === 'true'
  );
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [hideEmptyColumns, setHideEmptyColumns] = useState(true);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setPaymentFilter(parsePaymentFilter(searchParams.get('payment')));
    setDelayedOnly(searchParams.get('delayed') === '1' || searchParams.get('delayed') === 'true');
  }, [searchParams]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (scope && scope !== 'all') params.set('scope', scope);
      const q = params.toString() ? `?${params.toString()}` : '';
      const res = await api<{ data: JobRow[] }>(`/jobs${q}`);
      setItems(res.data);
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  useEffect(() => {
    setScope(caps.defaultScope);
  }, [caps.defaultScope]);

  useEffect(() => {
    // Drop removed scopes (e.g. old "mine") onto a valid tab
    if (!caps.listScopes.includes(scope)) {
      setScope(caps.defaultScope);
    }
  }, [caps.listScopes, caps.defaultScope, scope]);

  const boardStatuses = useMemo<JobStatus[]>(() => {
    if (scope === 'closed') return ['completed'];
    if (scope === 'passed') return OPEN_STATUSES;
    if (caps.boardStatuses?.length) {
      // Keep pipeline order regardless of role-merge order
      return JOB_STATUSES.filter((s) => caps.boardStatuses!.includes(s));
    }
    if (scope === 'pending' || scope === 'mine') return OPEN_STATUSES;
    return [...JOB_STATUSES];
  }, [caps.boardStatuses, scope]);

  const engineers = useMemo(() => {
    const map = new Map<string, string>();
    for (const j of items) {
      if (j.engineerId?._id && j.engineerId.name) {
        map.set(j.engineerId._id, j.engineerId.name);
      }
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((j) => {
      if (statusFilter !== 'all') {
        if (j.status !== statusFilter) return false;
      }
      if (caps.canFilterPayment && paymentFilter !== 'all') {
        const status = j.paymentStatus || 'pending';
        if (paymentFilter === 'unpaid') {
          if (status === 'paid') return false;
        } else if (status !== paymentFilter) {
          return false;
        }
      }
      if (delayedOnly && !isJobDelayed(j)) return false;
      if (caps.canFilterEngineer) {
        if (assigneeFilter === 'unassigned' && j.engineerId?._id) return false;
        if (assigneeFilter !== 'all' && assigneeFilter !== 'unassigned') {
          if (j.engineerId?._id !== assigneeFilter) return false;
        }
      }
      if (!q) return true;
      const addr = jobAddress(j);
      const hay = [
        j.jobNumber,
        j.status,
        statusLabel(j.status),
        j.paymentStatus,
        j.boxTypeCode,
        j.boxColorRal,
        j.customerId?.name,
        j.customerId?.email,
        j.customerId?.phone,
        addr?.line1,
        addr?.city,
        addr?.state,
        addr?.zip,
        j.engineerId?.name,
        j.driverId?.name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    items,
    query,
    statusFilter,
    paymentFilter,
    delayedOnly,
    assigneeFilter,
    caps.canFilterPayment,
    caps.canFilterEngineer,
  ]);

  const byBoardKey = useMemo(() => {
    const map: Record<string, JobRow[]> = {};
    for (const s of boardStatuses) map[s] = [];
    for (const item of filtered) {
      // Jobs outside the visible columns (e.g. a role-limited board) are list-only
      if (map[item.status]) map[item.status].push(item);
    }
    return map;
  }, [filtered, boardStatuses]);

  const boardColumns = useMemo(
    () => boardStatuses.map((status) => ({ status, jobs: byBoardKey[status] || [] })),
    [byBoardKey, boardStatuses]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageRows = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  const hasActiveFilters =
    query.trim() !== '' ||
    statusFilter !== 'all' ||
    paymentFilter !== 'all' ||
    delayedOnly ||
    assigneeFilter !== 'all' ||
    scope !== caps.defaultScope;

  const stats = useMemo(() => {
    const open = items.filter((j) => j.status !== 'completed').length;
    const unassigned = items.filter((j) => !j.engineerId).length;
    const unpaid = items.filter((j) => j.paymentStatus !== 'paid').length;
    const inDelivery = items.filter(
      (j) => j.status === 'delivery_scheduled' || j.status === 'out_for_delivery'
    ).length;
    const showUnassignedHint = caps.canAssign || caps.canClaimQueue;
    const cards = [
      {
        label: 'Total orders',
        value: items.length,
        hint: scopeLabel(scope),
      },
      {
        label: scope === 'closed' ? 'Completed' : 'In pipeline',
        value: scope === 'closed' ? items.length : open,
        hint:
          scope === 'closed'
            ? 'Completed orders'
            : showUnassignedHint
              ? `${unassigned} unassigned`
              : 'Active orders',
      },
    ];
    if (caps.canMarkPaid || caps.canSeeOpsStats) {
      cards.push({ label: 'Awaiting payment', value: unpaid, hint: 'Not marked paid' });
    }
    if (scope !== 'closed') {
      cards.push({ label: 'In delivery', value: inDelivery, hint: 'Scheduled or out for delivery' });
    }
    return cards;
  }, [items, scope, caps]);

  function setPaymentFilterAndUrl(next: PaymentFilter) {
    setPaymentFilter(next);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'all') nextParams.delete('payment');
    else nextParams.set('payment', next);
    setSearchParams(nextParams, { replace: true });
  }

  function setDelayedOnlyAndUrl(next: boolean) {
    setDelayedOnly(next);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (next) nextParams.set('delayed', '1');
    else nextParams.delete('delayed');
    setSearchParams(nextParams, { replace: true });
  }

  function resetFilters() {
    setQuery('');
    setStatusFilter('all');
    setPaymentFilter('all');
    setDelayedOnly(false);
    setAssigneeFilter('all');
    setPage(1);
    setScope(caps.defaultScope);
    if (searchParams.has('payment') || searchParams.has('delayed')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('payment');
      nextParams.delete('delayed');
      setSearchParams(nextParams, { replace: true });
    }
  }

  async function handleClaim(job: JobRow) {
    setBusyId(job._id);
    try {
      await api(`/jobs/${job._id}/claim`, { method: 'POST' });
      toast.success(`Claimed ${job.jobNumber}`);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Claim failed');
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkPaid(job: JobRow) {
    setBusyId(job._id);
    try {
      await api(`/jobs/${job._id}`, { method: 'PATCH', json: { paymentStatus: 'paid' } });
      toast.success(`Marked ${job.jobNumber} paid`);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Payment update failed');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendPaymentLink(job: JobRow) {
    setBusyId(job._id);
    try {
      const res = await api<{ data: { emailed: boolean; to?: string; url: string } }>(
        `/jobs/${job._id}/send-payment-link`,
        { method: 'POST', json: {} }
      );
      if (res.data.emailed) {
        toast.success(`Payment link emailed to ${res.data.to || 'customer'}`);
      } else {
        toast.success(`${job.jobNumber}: link created (email not configured)`);
        if (res.data.url && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(res.data.url).catch(() => undefined);
        }
      }
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not send payment link');
    } finally {
      setBusyId(null);
    }
  }

  const quickActions = {
    onClaim: handleClaim,
    onMarkPaid: handleMarkPaid,
    onSendPaymentLink: handleSendPaymentLink,
    busyId,
  };

  const assigneeName =
    assigneeFilter !== 'all' && assigneeFilter !== 'unassigned'
      ? engineers.find(([id]) => id === assigneeFilter)?.[1]
      : null;

  const subtitle = caps.listScopes.includes('passed')
    ? 'All orders, pending work, orders that passed through you, and completed — based on your role access.'
    : 'All orders, pending work, and completed — based on your role access.';

  return (
    <div className="jobs-page admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Operations</p>
          <h1 className="adm-title">Orders</h1>
          <p className="adm-sub">{subtitle}</p>
        </div>
        <div className="adm-header-actions">
          <button
            type="button"
            className="secondary btn-compact"
            onClick={() => load()}
            disabled={loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {caps.canCreateOrder && (
            <button type="button" className="btn-compact" onClick={() => nav('/jobs/new')}>
              New order
            </button>
          )}
        </div>
      </header>

      <AdminStatCards stats={stats} />

      <AdminTabs
        value={view}
        onChange={(id) => setView(id as ViewId)}
        tabs={[
          { id: 'board', label: 'Board' },
          { id: 'list', label: 'List' },
        ]}
      />

      <section className="adm-card jobs-filters">
        <div className="adm-toolbar">
          <input
            className="adm-search"
            placeholder="Search order #, customer, city, state, ZIP…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            aria-label="Search jobs"
          />
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            {boardStatuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
          {caps.canFilterPayment && (
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilterAndUrl(e.target.value as PaymentFilter)}
              aria-label="Filter by payment"
            >
              <option value="all">All payments</option>
              <option value="unpaid">Unpaid</option>
              <option value="pending">Pending</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
              <option value="refunded">Refunded</option>
            </select>
          )}
          {caps.canFilterEngineer && (
            <select
              value={assigneeFilter}
              onChange={(e) => {
                setAssigneeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by person"
            >
              <option value="all">All people</option>
              <option value="unassigned">Unassigned</option>
              {engineers.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
          {hasActiveFilters && (
            <button type="button" className="secondary btn-compact" onClick={resetFilters}>
              Clear filters
            </button>
          )}
        </div>

        <div className="jobs-filter-bar">
          {caps.listScopes.length > 1 && (
            <div className="jobs-seg" role="group" aria-label="Job scope">
              {caps.listScopes.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={scope === s ? 'is-active' : undefined}
                  aria-pressed={scope === s}
                  onClick={() => {
                    setScope(s);
                    setStatusFilter('all');
                    setPage(1);
                  }}
                >
                  {scopeLabel(s)}
                </button>
              ))}
            </div>
          )}

          <label className="jobs-toggle">
            <input
              type="checkbox"
              checked={delayedOnly}
              onChange={(e) => setDelayedOnlyAndUrl(e.target.checked)}
            />
            Delayed only
          </label>

          {view === 'board' && (
            <label className="jobs-toggle">
              <input
                type="checkbox"
                checked={hideEmptyColumns}
                onChange={(e) => setHideEmptyColumns(e.target.checked)}
              />
              Hide empty stages
            </label>
          )}

          <p className="jobs-filter-hint muted">
            <strong>{filtered.length}</strong> of {items.length} orders
            {` · ${scopeLabel(scope)}`}
            {statusFilter !== 'all' ? ` · ${statusLabel(statusFilter)}` : ''}
            {paymentFilter !== 'all' ? ` · ${paymentFilter}` : ''}
            {delayedOnly ? ' · delayed' : ''}
            {assigneeFilter === 'unassigned'
              ? ' · unassigned'
              : assigneeName
                ? ` · ${assigneeName}`
                : ''}
            {query.trim() ? ` · “${query.trim()}”` : ''}
          </p>
        </div>
      </section>

      <div className="adm-tab-panel" role="tabpanel">
        {view === 'board' ? (
          <JobsBoard
            columns={boardColumns}
            loading={loading}
            caps={caps}
            actions={quickActions}
            hideEmptyColumns={hideEmptyColumns || statusFilter !== 'all'}
          />
        ) : (
          <JobsTable
            jobs={pageRows}
            loading={loading}
            page={pageSafe}
            totalPages={totalPages}
            onPageChange={setPage}
            caps={caps}
            actions={quickActions}
          />
        )}
      </div>
    </div>
  );
}

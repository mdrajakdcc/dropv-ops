import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { STAGE_META, DELIVERY_STATUS_LABELS, type DeliveryStatus } from '@dropv-ops/shared';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { Avatar } from '../components/admin/Avatar';
import { EmptyState } from '../components/admin/EmptyState';
import { NotificationsListData } from '../components/NotificationBell';

function stageLabel(status: string) {
  return (STAGE_META as Record<string, { label?: string }>)[status]?.label || status?.replaceAll('_', ' ');
}

/** Field roles that work a personal queue (box prep + driving) */
const FIELD_ROLES = ['mechanical_technician', 'hardware_engineer', 'software_engineer', 'driver'];

type CustomerRef = {
  _id?: string;
  name?: string;
  city?: string;
  state?: string;
} | null;

type MyActions = {
  approvals: any[];
  myJobs: any[];
  paymentBlocked: any[];
};

function customerOf(j: any): CustomerRef {
  return (j.customer || j.customerId || null) as CustomerRef;
}

/** "Austin, TX" — prefers the job's delivery address, falls back to the customer */
function placeOf(job: any, c: CustomerRef) {
  const addr = job?.deliveryAddress;
  const city = addr?.city || c?.city;
  const state = addr?.state || c?.state;
  return [city, state].filter(Boolean).join(', ');
}

function deliveryNote(job: any): string {
  const ds = job?.deliveryStatus as DeliveryStatus | undefined;
  if (!ds || ds === 'pending') return '';
  if (!['delivery_scheduled', 'out_for_delivery', 'delivered'].includes(job.status)) return '';
  return DELIVERY_STATUS_LABELS[ds] || '';
}

function nextActionText(j: any): string {
  const a = j.nextAction;
  if (!a) return '';
  if (a.type === 'waiting') return 'Waiting on another role';
  if (a.type === 'claim') return 'Unassigned — open to claim';
  if (a.type === 'ready') return `Ready — move to ${stageLabel(a.nextStatus || j.nextStatus)}`;
  if (a.type === 'requirement' && a.requirement) {
    return `${a.requirement.label}${a.requirement.detail ? ` — ${a.requirement.detail}` : ''}`;
  }
  return '';
}

function JobWorkRow({
  job,
  subtitle,
  tone,
}: {
  job: any;
  subtitle: string;
  tone?: 'action' | 'warn';
}) {
  const customer = customerOf(job);
  const name = customer?.name || 'Unknown customer';
  const place = placeOf(job, customer);
  const delivery = deliveryNote(job);
  const href = `/jobs/${job._id}`;

  return (
    <article className={`home-job-row${tone ? ` home-job-row-${tone}` : ''}`}>
      <div className="home-job-customer-cell">
        <Avatar name={name} size="sm" />
        <div className="home-job-customer-meta">
          <Link to={href} className="home-job-customer">
            {name}
          </Link>
          {place ? <span className="home-job-place">{place}</span> : null}
        </div>
      </div>

      <Link to={href} className="home-job-order" title="Order ID">
        {job.jobNumber}
      </Link>

      <Link to={href} className="home-job-status adm-badge" title="Status">
        {stageLabel(job.status)}
        {delivery ? ` · ${delivery}` : ''}
      </Link>

      {subtitle ? <p className="home-job-next">{subtitle}</p> : null}
    </article>
  );
}

function JobWorkListHeader() {
  return (
    <div className="home-job-list-head" aria-hidden>
      <span>Customer</span>
      <span>Order</span>
      <span>Status</span>
    </div>
  );
}

export function HomePage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const isField = !isAdmin && (user?.roles || []).some((r) => FIELD_ROLES.includes(r));
  const canLeads = can(user, 'leads:read', 'leads:read_own');
  const canJobs = can(user, 'jobs:read', 'jobs:read_own');
  const canNotifications = can(user, 'notifications:read');
  const canPaymentQueue = can(user, 'jobs:update', 'jobs:update_own') && !isField;
  /** Assigned queue is for pipeline roles — admins oversee via Recent orders / All orders */
  const showAssignedQueue = canJobs && !isAdmin;

  const [leads, setLeads] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [activeJobCount, setActiveJobCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actions, setActions] = useState<MyActions>({
    approvals: [],
    myJobs: [],
    paymentBlocked: [],
  });

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [l, j, n, act] = await Promise.all([
          canLeads
            ? api<{ data: any[] }>('/leads').catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] as any[] }),
          canJobs
            ? api<{ data: any[] }>('/jobs').catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] as any[] }),
          canNotifications
            ? api<{ data: NotificationsListData }>('/notifications?read=false&limit=1&page=1').catch(
                () => ({ data: { items: [], total: 0, page: 1, limit: 1, unreadCount: 0 } })
              )
            : Promise.resolve({
                data: { items: [], total: 0, page: 1, limit: 1, unreadCount: 0 },
              }),
          canJobs
            ? api<{ data: MyActions }>('/jobs/my-actions').catch(() => ({
                data: { approvals: [], myJobs: [], paymentBlocked: [] },
              }))
            : Promise.resolve({
                data: { approvals: [], myJobs: [], paymentBlocked: [] } as MyActions,
              }),
        ]);
        setLeads(l.data.slice(0, 5));
        const allJobs = j.data || [];
        setActiveJobCount(allJobs.filter((job) => job.status !== 'completed').length);
        // Recent list shows latest activity (incl. completed); Active count stays open-only
        setJobs(allJobs.slice(0, 6));
        setUnreadCount(n.data.unreadCount ?? 0);
        setActions(act.data);
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    })();
  }, [canLeads, canJobs, canNotifications]);

  const myJobs = showAssignedQueue ? actions.myJobs : [];
  const paymentBlocked = canPaymentQueue ? actions.paymentBlocked : [];
  const readyCount = myJobs.filter(
    (j: any) =>
      j.nextAction?.type === 'ready' ||
      j.nextAction?.type === 'requirement' ||
      j.nextAction?.type === 'claim'
  ).length;
  const waitingCount = myJobs.filter((j: any) => j.nextAction?.type === 'waiting').length;

  const stats = useMemo(() => {
    const cards: Array<{ label: string; value: string | number; hint?: string }> = [];

    if (isField && showAssignedQueue) {
      cards.push(
        {
          label: 'Assigned',
          value: myJobs.length,
          hint: myJobs.length ? 'Open orders on you' : 'Nothing assigned',
        },
        {
          label: 'Needs you',
          value: readyCount,
          hint: readyCount ? 'Ready for your next step' : 'No action waiting',
        },
        {
          label: canNotifications ? 'Unread alerts' : 'Waiting',
          value: canNotifications ? unreadCount : waitingCount,
          hint: canNotifications
            ? unreadCount
              ? 'Needs attention'
              : 'All caught up'
            : waitingCount
              ? 'Waiting on another role'
              : 'Clear',
        }
      );
      return cards;
    }

    if (showAssignedQueue) {
      cards.push({
        label: 'Your queue',
        value: myJobs.length,
        hint: myJobs.length ? 'Needs your next step' : 'Nothing assigned',
      });
    }
    if (canJobs && isAdmin) {
      cards.push({
        label: 'Active orders',
        value: activeJobCount,
        hint: activeJobCount ? 'Open in pipeline' : 'None open',
      });
    }
    if (canPaymentQueue) {
      cards.push({
        label: 'Payment blocked',
        value: paymentBlocked.length,
        hint: paymentBlocked.length ? 'Waiting on payment' : 'Clear',
      });
    }
    if (canLeads) {
      cards.push({ label: 'Recent leads', value: leads.length, hint: 'Latest in your view' });
    }
    if (canNotifications) {
      cards.push({
        label: 'Unread alerts',
        value: unreadCount,
        hint: unreadCount ? 'Needs attention' : 'All caught up',
      });
    }
    return cards;
  }, [
    isField,
    showAssignedQueue,
    canJobs,
    isAdmin,
    canPaymentQueue,
    canLeads,
    canNotifications,
    myJobs.length,
    readyCount,
    waitingCount,
    activeJobCount,
    paymentBlocked.length,
    leads.length,
    unreadCount,
  ]);

  return (
    <div className={`admin-page home-page${isField ? ' home-page-field' : ''}`}>
      <header className="home-hero">
        <div>
          <p className="home-hero-kicker">Workspace</p>
          <h1 className="page-title">My Work</h1>
          <p className="page-sub">
            Welcome back, {user?.name?.split(' ')[0] || 'there'}. Open an order by customer, order
            number, or status.
          </p>
        </div>
        {canJobs && (
          <Link to="/jobs" className="btn-compact home-hero-cta">
            All orders
          </Link>
        )}
      </header>

      {stats.length > 0 && <AdminStatCards stats={stats} />}

      <div className="home-layout">
        <div className="home-main">
          {showAssignedQueue && (
            <section className="adm-card home-section">
              <div className="home-section-head">
                <div>
                  <h2>Your orders</h2>
                  <p>Pending work in your queue — customer, order, and next step.</p>
                </div>
                {!loading && myJobs.length > 0 && (
                  <span className="home-section-count">{myJobs.length}</span>
                )}
              </div>

              {loading ? (
                <div className="home-job-list" aria-busy>
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="home-job-skel adm-skeleton-bar" />
                  ))}
                </div>
              ) : myJobs.length === 0 ? (
                <EmptyState
                  title="No pending orders"
                  body="When work is waiting in your queue, it will show here with the customer and next step."
                />
              ) : (
                <div className="home-job-list">
                  <JobWorkListHeader />
                  {myJobs.map((j: any) => (
                    <JobWorkRow
                      key={j._id}
                      job={j}
                      subtitle={nextActionText(j)}
                      tone="action"
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {!showAssignedQueue && canJobs && (
            <section className="adm-card home-section">
              <div className="home-section-head">
                <div>
                  <h2>Recent orders</h2>
                  <p>Latest across the pipeline — open by customer, order number, or status.</p>
                </div>
                <Link to="/jobs" className="home-section-link">
                  View all
                </Link>
              </div>
              {loading ? (
                <div className="home-job-list" aria-busy>
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="home-job-skel adm-skeleton-bar" />
                  ))}
                </div>
              ) : jobs.length === 0 ? (
                <EmptyState title="No orders yet" body="Orders will appear here as they come in." />
              ) : (
                <div className="home-job-list">
                  <JobWorkListHeader />
                  {jobs.map((j) => (
                    <JobWorkRow
                      key={j._id}
                      job={j}
                      subtitle={
                        j.paymentStatus && j.paymentStatus !== 'paid'
                          ? `Payment ${j.paymentStatus}`
                          : ''
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {canPaymentQueue && paymentBlocked.length > 0 && (
            <section className="adm-card home-section">
              <div className="home-section-head">
                <div>
                  <h2>Awaiting payment</h2>
                  <p>Open orders that are not fully paid — collect before delivery is completed.</p>
                </div>
                <span className="home-section-count home-section-count-warn">
                  {paymentBlocked.length}
                </span>
              </div>
              <div className="home-job-list">
                <JobWorkListHeader />
                {paymentBlocked.map((j: any) => (
                  <JobWorkRow
                    key={j._id}
                    job={j}
                    subtitle={`Payment ${j.paymentStatus || 'pending'}`}
                    tone="warn"
                  />
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="home-side">
          {showAssignedQueue && canJobs && (
            <section className="adm-card home-section">
              <div className="home-section-head">
                <div>
                  <h2>Recent orders</h2>
                  <p>Latest in your visibility.</p>
                </div>
                <Link to="/jobs" className="home-section-link">
                  View all
                </Link>
              </div>
              {loading ? (
                <div className="home-mini-list" aria-busy>
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="home-mini-skel adm-skeleton-bar" />
                  ))}
                </div>
              ) : jobs.length === 0 ? (
                <p className="muted home-empty-inline">No orders yet.</p>
              ) : (
                <div className="home-mini-list">
                  {jobs.map((j) => {
                    const customer = customerOf(j);
                    const name = customer?.name || 'Unknown customer';
                    const href = `/jobs/${j._id}`;
                    return (
                      <div key={j._id} className="home-mini-row">
                        <Avatar name={name} size="sm" />
                        <div className="home-mini-meta">
                          <Link to={href} className="home-mini-name">
                            {name}
                          </Link>
                          <div className="home-mini-sub">
                            <Link to={href} className="home-mini-order">
                              {j.jobNumber}
                            </Link>
                            <span aria-hidden>·</span>
                            <Link to={href} className="home-mini-status">
                              {stageLabel(j.status)}
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {canLeads && (
            <section className="adm-card home-section">
              <div className="home-section-head">
                <div>
                  <h2>Recent leads</h2>
                  <p>Newest leads in your view.</p>
                </div>
                <Link to="/leads" className="home-section-link">
                  View all
                </Link>
              </div>
              {leads.length === 0 ? (
                <p className="muted home-empty-inline">No leads yet.</p>
              ) : (
                <div className="home-mini-list">
                  {leads.map((l) => (
                    <div key={l._id} className="home-mini-row">
                      <Avatar name={l.name || '?'} size="sm" />
                      <div className="home-mini-meta">
                        <Link to={`/leads/${l._id}`} className="home-mini-name">
                          {l.name}
                        </Link>
                        <div className="home-mini-sub">
                          <span className="adm-badge">{l.stage}</span>
                          {l.source ? <span className="muted">{l.source}</span> : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {canNotifications && unreadCount > 0 && (
            <section className="adm-card home-section home-alert-card">
              <div className="home-section-head">
                <div>
                  <h2>Alerts</h2>
                  <p>
                    You have <strong>{unreadCount}</strong> unread notification
                    {unreadCount === 1 ? '' : 's'}.
                  </p>
                </div>
                <Link to="/notifications" className="home-section-link">
                  Open
                </Link>
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

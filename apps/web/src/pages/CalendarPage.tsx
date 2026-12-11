import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { STAGE_META } from '@dropv-ops/shared';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { Avatar } from '../components/admin/Avatar';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';

type Persona = 'ops' | 'field' | 'sales' | 'viewer';

type ScheduleSlot = {
  _id: string;
  startAt: string;
  endAt: string;
  notes?: string;
  lat?: number;
  lng?: number;
  jobId?: {
    _id: string;
    jobNumber?: string;
    status?: string;
    customerId?: {
      name?: string;
      phone?: string;
      city?: string;
      state?: string;
      zip?: string;
      addressLine?: string;
      addressLine2?: string;
    } | null;
    engineerId?: { _id?: string; name?: string; phone?: string } | null;
  } | null;
};

type MapPoint = {
  scheduleId: string;
  jobId?: string;
  jobNumber?: string;
  status?: string;
  startAt: string;
  endAt: string;
  lat?: number | null;
  lng?: number | null;
  mapsUrl?: string;
  customerName?: string;
  customerPhone?: string;
  address?: string;
  state?: string;
  city?: string;
  engineer?: { _id?: string; name?: string; phone?: string } | null;
};

function resolvePersona(roles: string[]): Persona {
  if (roles.includes('admin') || roles.includes('delivery_manager')) return 'ops';
  if (roles.includes('driver')) return 'field';
  if (roles.includes('sales_manager') || roles.includes('csr')) return 'sales';
  return 'viewer';
}

const PERSONA_COPY: Record<Persona, { title: string; sub: string }> = {
  ops: {
    title: 'Crew calendar',
    sub: 'Delivery slots across the team, with day route and crew coverage.',
  },
  field: {
    title: 'My day',
    sub: 'Your delivery stops today — customer, time, and route in order.',
  },
  sales: {
    title: 'Delivery calendar',
    sub: 'Scheduled deliveries for customers in the pipeline.',
  },
  viewer: {
    title: 'Calendar',
    sub: 'Scheduled delivery slots and day route.',
  },
};

function stageLabel(status?: string) {
  if (!status) return '';
  return (STAGE_META as any)[status]?.label || status.replaceAll('_', ' ');
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function shiftDate(isoDate: string, days: number) {
  const d = new Date(`${isoDate}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function isToday(isoDate: string) {
  return isoDate === new Date().toISOString().slice(0, 10);
}

function formatDayLabel(isoDate: string) {
  const d = new Date(`${isoDate}T12:00:00`);
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

function placeOf(c?: { city?: string; state?: string; zip?: string } | null) {
  const stateZip = [c?.state, c?.zip].filter(Boolean).join(' ');
  return [c?.city, stateZip].filter(Boolean).join(', ');
}

export function CalendarPage() {
  const { user } = useAuth();
  const roles = user?.roles || [];
  const persona = useMemo(() => resolvePersona(roles), [roles]);
  const copy = PERSONA_COPY[persona];
  const canJobs = can(user, 'jobs:read', 'jobs:read_own');
  const showEngineer = persona === 'ops' || persona === 'viewer' || persona === 'sales';

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [mapPoints, setMapPoints] = useState<MapPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [engineerFilter, setEngineerFilter] = useState('all');

  useEffect(() => {
    const from = new Date(date);
    from.setHours(0, 0, 0, 0);
    const to = new Date(date);
    to.setHours(23, 59, 59, 999);
    const engParam =
      showEngineer && engineerFilter !== 'all' ? `engineerId=${encodeURIComponent(engineerFilter)}` : '';

    setLoading(true);
    Promise.all([
      api<{ data: ScheduleSlot[] }>(
        `/schedules?from=${from.toISOString()}&to=${to.toISOString()}${engParam ? `&${engParam}` : ''}`
      ),
      api<{ data: MapPoint[] }>(
        `/schedules/day-map?date=${date}${engParam ? `&${engParam}` : ''}`
      ),
    ])
      .then(([s, m]) => {
        setSlots(s.data);
        setMapPoints(m.data);
      })
      .finally(() => setLoading(false));
  }, [date, engineerFilter, showEngineer]);

  const engineers = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of slots) {
      const e = s.jobId?.engineerId;
      if (e?._id && e.name) map.set(String(e._id), e.name);
    }
    for (const p of mapPoints) {
      if (p.engineer?._id && p.engineer.name) map.set(String(p.engineer._id), p.engineer.name);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [slots, mapPoints]);

  const mappedCount = mapPoints.filter((p) => p.lat != null && p.lng != null).length;
  const nextSlot = slots.find((s) => new Date(s.startAt) >= new Date()) || slots[0];

  const stats = useMemo(() => {
    if (persona === 'field') {
      return [
        {
          label: 'Stops today',
          value: slots.length,
          hint: isToday(date) ? 'On your route' : 'This day',
        },
        {
          label: 'Next stop',
          value: nextSlot ? formatTime(nextSlot.startAt) : '—',
          hint: nextSlot?.jobId?.customerId?.name || 'No more stops',
        },
        {
          label: 'Mapped',
          value: mappedCount,
          hint: mappedCount ? 'Open in Google Maps' : 'No pins yet',
        },
      ];
    }
    if (persona === 'sales') {
      return [
        { label: 'Scheduled', value: slots.length, hint: formatDayLabel(date) },
        {
          label: 'Customers',
          value: new Set(slots.map((s) => s.jobId?.customerId?.name).filter(Boolean)).size,
          hint: 'Unique deliveries',
        },
        {
          label: 'With map pin',
          value: mappedCount,
          hint: 'Ready for routing',
        },
      ];
    }
    return [
      { label: 'Slots', value: slots.length, hint: formatDayLabel(date) },
      {
        label: 'Engineers',
        value: engineers.length,
        hint: engineerFilter === 'all' ? 'On this day' : 'Filtered',
      },
      {
        label: 'Mapped stops',
        value: mappedCount,
        hint: `${mapPoints.length} total stops`,
      },
    ];
  }, [persona, slots, nextSlot, mappedCount, date, engineers.length, engineerFilter, mapPoints.length]);

  return (
    <div className={`admin-page cal-page cal-page-${persona}`}>
      <header className="cal-hero">
        <div>
          <p className="cal-kicker">Calendar · {persona}</p>
          <h1 className="page-title">{copy.title}</h1>
          <p className="page-sub">{copy.sub}</p>
        </div>
        <div className="cal-hero-actions">
          {canJobs && (
            <Link to="/jobs" className="btn-compact secondary">
              Jobs
            </Link>
          )}
          {persona === 'field' && (
            <Link to="/" className="btn-compact">
              My Work
            </Link>
          )}
        </div>
      </header>

      <div className="cal-toolbar">
        <div className="cal-day-nav">
          <button
            type="button"
            className="btn-compact secondary"
            onClick={() => setDate((d) => shiftDate(d, -1))}
          >
            Prev
          </button>
          <input
            type="date"
            className="cal-date-input"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <button
            type="button"
            className="btn-compact secondary"
            onClick={() => setDate((d) => shiftDate(d, 1))}
          >
            Next
          </button>
          {!isToday(date) && (
            <button
              type="button"
              className="btn-compact"
              onClick={() => setDate(new Date().toISOString().slice(0, 10))}
            >
              Today
            </button>
          )}
        </div>
        <div className="cal-day-label">{formatDayLabel(date)}</div>
        {showEngineer && engineers.length > 0 && (
          <label className="cal-filter">
            <span>Engineer</span>
            <select value={engineerFilter} onChange={(e) => setEngineerFilter(e.target.value)}>
              <option value="all">All</option>
              {engineers.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <AdminStatCards stats={stats} />

      {loading ? (
        <div className="adm-card">
          <SkeletonRows rows={5} cols={3} />
        </div>
      ) : (
        <div className="cal-layout">
          <section className="adm-card cal-section">
            <div className="cal-section-head">
              <div>
                <h2>{persona === 'field' ? 'Your stops' : 'Time slots'}</h2>
                <p>
                  {persona === 'field'
                    ? 'Customer first — tap order or name to open the job.'
                    : 'Deliveries ordered by start time.'}
                </p>
              </div>
              {slots.length > 0 && <span className="cal-count">{slots.length}</span>}
            </div>

            {slots.length === 0 ? (
              <EmptyState
                title="No slots this day"
                body={
                  persona === 'field'
                    ? 'Nothing scheduled for you on this date.'
                    : 'Pick another day, or book a slot from a job.'
                }
              />
            ) : (
              <div className="cal-slot-list">
                {slots.map((s) => {
                  const job = s.jobId;
                  const customer = job?.customerId;
                  const name = customer?.name || 'Unknown customer';
                  const jobId = job?._id;
                  const href = jobId ? `/jobs/${jobId}` : undefined;
                  const place = placeOf(customer);

                  return (
                    <article key={s._id} className="cal-slot">
                      <div className="cal-slot-time">
                        <strong>{formatTime(s.startAt)}</strong>
                        <span>{formatTime(s.endAt)}</span>
                      </div>
                      <div className="cal-slot-body">
                        <div className="cal-slot-customer">
                          <Avatar name={name} size="sm" />
                          <div className="cal-slot-meta">
                            {href ? (
                              <Link to={href} className="cal-slot-name">
                                {name}
                              </Link>
                            ) : (
                              <span className="cal-slot-name">{name}</span>
                            )}
                            {place ? <span className="cal-slot-place">{place}</span> : null}
                          </div>
                        </div>
                        <div className="cal-slot-chips">
                          {href && job?.jobNumber ? (
                            <Link to={href} className="cal-slot-order">
                              {job.jobNumber}
                            </Link>
                          ) : null}
                          {job?.status ? (
                            href ? (
                              <Link to={href} className="cal-slot-status adm-badge">
                                {stageLabel(job.status)}
                              </Link>
                            ) : (
                              <span className="adm-badge">{stageLabel(job.status)}</span>
                            )
                          ) : null}
                        </div>
                        {showEngineer && job?.engineerId?.name ? (
                          <div className="cal-slot-eng">
                            <Avatar name={job.engineerId.name} size="sm" />
                            <span>{job.engineerId.name}</span>
                          </div>
                        ) : null}
                        {customer?.phone ? (
                          <a className="cal-slot-phone" href={`tel:${customer.phone}`}>
                            {customer.phone}
                          </a>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="cal-side">
            <section className="adm-card cal-section">
              <div className="cal-section-head">
                <div>
                  <h2>{persona === 'sales' ? 'Locations' : 'Day route'}</h2>
                  <p>
                    {persona === 'field'
                      ? 'Stops in schedule order — open Maps for directions.'
                      : 'Ordered by start time.'}
                  </p>
                </div>
              </div>

              {mapPoints.length === 0 ? (
                <p className="muted cal-empty-inline">No mapped deliveries this day.</p>
              ) : (
                <ol className="cal-route">
                  {mapPoints.map((p, i) => {
                    const href = p.jobId ? `/jobs/${p.jobId}` : undefined;
                    return (
                      <li key={p.scheduleId} className="cal-route-item">
                        <span className="cal-route-num">{i + 1}</span>
                        <div className="cal-route-body">
                          {href ? (
                            <Link to={href} className="cal-route-name">
                              {p.customerName || p.jobNumber || 'Stop'}
                            </Link>
                          ) : (
                            <strong>{p.customerName || p.jobNumber || 'Stop'}</strong>
                          )}
                          <div className="cal-route-sub">
                            {p.jobNumber ? (
                              href ? (
                                <Link to={href}>{p.jobNumber}</Link>
                              ) : (
                                <span>{p.jobNumber}</span>
                              )
                            ) : null}
                            <span>{formatTime(p.startAt)}</span>
                          </div>
                          {p.address ? <p className="cal-route-addr">{p.address}</p> : null}
                          {showEngineer && p.engineer?.name ? (
                            <p className="cal-route-eng">{p.engineer.name}</p>
                          ) : null}
                          {p.lat != null && p.lng != null ? (
                            <a
                              className="cal-route-maps"
                              href={
                                p.mapsUrl ||
                                `https://www.google.com/maps?q=${p.lat},${p.lng}`
                              }
                              target="_blank"
                              rel="noreferrer"
                            >
                              Open in Maps
                            </a>
                          ) : (
                            <span className="cal-route-nomap">No map pin</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            {persona === 'ops' && engineers.length > 0 && (
              <section className="adm-card cal-section">
                <div className="cal-section-head">
                  <div>
                    <h2>Crew out</h2>
                    <p>Engineers with slots this day.</p>
                  </div>
                </div>
                <div className="cal-crew">
                  {engineers.map(([id, name]) => {
                    const count = slots.filter(
                      (s) => String(s.jobId?.engineerId?._id || '') === id
                    ).length;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`cal-crew-chip${engineerFilter === id ? ' is-active' : ''}`}
                        onClick={() =>
                          setEngineerFilter((cur) => (cur === id ? 'all' : id))
                        }
                      >
                        <Avatar name={name} size="sm" />
                        <span>{name}</span>
                        <strong>{count}</strong>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

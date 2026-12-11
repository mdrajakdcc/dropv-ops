import { useNavigate } from 'react-router-dom';
import { Avatar } from '../admin/Avatar';
import { EmptyState } from '../admin/EmptyState';
import { CopyMapsLink } from '../CopyMapsLink';
import { JobCapabilities } from './jobCapabilities';
import {
  JobRow,
  customerMapsUrl,
  formatMoney,
  jobAddress,
  jobPaymentAmounts,
  jobTotal,
  paymentStatusTone,
  statusLabel,
} from './types';

export type JobQuickActionHandlers = {
  onClaim?: (job: JobRow) => void;
  onMarkPaid?: (job: JobRow) => void;
  onSendPaymentLink?: (job: JobRow) => void;
  busyId?: string | null;
};

type Props = {
  columns: Array<{ status: string; jobs: JobRow[] }>;
  loading?: boolean;
  caps: JobCapabilities;
  actions?: JobQuickActionHandlers;
  hideEmptyColumns?: boolean;
};

export function JobsBoard({
  columns,
  loading,
  caps,
  actions,
  hideEmptyColumns,
}: Props) {
  const nav = useNavigate();
  const visible = hideEmptyColumns ? columns.filter((c) => c.jobs.length > 0) : columns;
  const totalJobs = columns.reduce((n, c) => n + c.jobs.length, 0);

  if (loading) {
    return (
      <div className="jobs-board" aria-busy>
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="jobs-col">
            <div className="jobs-col-head">
              <span className="adm-skeleton-bar" style={{ width: '60%' }} />
            </div>
            <div className="jobs-col-body">
              <div className="adm-skeleton-bar" style={{ height: 64 }} />
              <div className="adm-skeleton-bar" style={{ height: 64 }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (totalJobs === 0) {
    return (
      <div className="adm-card jobs-board-empty">
        <EmptyState
          title="No orders to show"
          body="Try another scope (Pending, Passed through me, Completed), or clear filters."
        />
      </div>
    );
  }

  return (
    <div className="jobs-board" role="list" aria-label="Orders board">
      {visible.map(({ status, jobs }) => (
        <section key={status} className="jobs-col" role="listitem" aria-label={statusLabel(status)}>
          <header className="jobs-col-head">
            <h3>{statusLabel(status)}</h3>
            <span className="jobs-col-count">{jobs.length}</span>
          </header>
          <div className="jobs-col-body">
            {jobs.length === 0 && <div className="jobs-col-empty">No orders</div>}
            {jobs.map((j) => {
              const unassigned = !j.engineerId?._id;
              const unpaid = (j.paymentStatus || 'pending') !== 'paid';
              const busy = actions?.busyId === j._id;
              const showClaim = caps.canClaim && unassigned;
              const showMarkPaid = caps.canMarkPaid && unpaid;
              const showSendLink = caps.canMarkPaid && unpaid;
              const hasActions = showClaim || showMarkPaid || showSendLink;
              const addr = jobAddress(j);
              const place =
                [addr?.city, addr?.state].filter(Boolean).join(', ') || j.boxTypeCode || '—';
              const mapsUrl = customerMapsUrl(j.customerId);
              const pay = jobPaymentAmounts(j);
              const assigneeName = j.engineerId?.name || 'Unassigned';

              return (
                <div key={j._id} className={`jobs-card${hasActions ? '' : ' jobs-card-solo'}`}>
                  <button
                    type="button"
                    className="jobs-card-main"
                    onClick={() => nav(`/jobs/${j._id}`)}
                  >
                    <div className="jobs-card-top">
                      <strong>{j.jobNumber}</strong>
                      <span className={`adm-status ${paymentStatusTone(j.paymentStatus)}`}>
                        {j.paymentStatus || 'pending'}
                      </span>
                    </div>
                    <div className="jobs-card-customer">
                      <Avatar name={j.customerId?.name || 'Customer'} size="sm" />
                      <div className="adm-user-cell-meta">
                        <strong>{j.customerId?.name || 'Customer'}</strong>
                        <span>{place}</span>
                      </div>
                    </div>
                    <div className="jobs-card-meta">
                      <div className="jobs-card-money">
                        <span className="jobs-money-chip">Total {formatMoney(jobTotal(j))}</span>
                        <span className="jobs-money-chip jobs-money-chip-paid">
                          Paid {formatMoney(pay.paid)}
                        </span>
                        <span
                          className={`jobs-money-chip ${
                            pay.remaining > 0 ? 'jobs-money-chip-due' : 'jobs-money-chip-clear'
                          }`}
                        >
                          Due {formatMoney(pay.remaining)}
                        </span>
                      </div>
                      <span
                        className={unassigned ? 'jobs-meta-warn' : undefined}
                      >
                        {assigneeName}
                      </span>
                    </div>
                  </button>
                  {mapsUrl ? (
                    <div className="jobs-card-maps">
                      <CopyMapsLink url={mapsUrl} />
                    </div>
                  ) : null}
                  {/* {hasActions && (
                    <div className="jobs-card-actions">
                      {showClaim && (
                        <button
                          type="button"
                          className="btn-compact"
                          disabled={busy}
                          onClick={() => actions?.onClaim?.(j)}
                        >
                          {busy ? '…' : 'Claim'}
                        </button>
                      )}
                      {showSendLink && (
                        <button
                          type="button"
                          className="btn-compact"
                          disabled={busy}
                          onClick={() => actions?.onSendPaymentLink?.(j)}
                        >
                          {busy ? '…' : 'Pay link'}
                        </button>
                      )}
                      {showMarkPaid && (
                        <button
                          type="button"
                          className="secondary btn-compact"
                          disabled={busy}
                          onClick={() => actions?.onMarkPaid?.(j)}
                        >
                          {busy ? '…' : 'Mark paid'}
                        </button>
                      )}
                    </div>
                  )} */}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

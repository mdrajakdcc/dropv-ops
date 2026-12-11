import { Link } from 'react-router-dom';
import { Avatar } from '../admin/Avatar';
import { EmptyState, SkeletonRows } from '../admin/EmptyState';
import { CopyMapsLink } from '../CopyMapsLink';
import { JobCapabilities } from './jobCapabilities';
import { JobQuickActionHandlers } from './JobsBoard';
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

type Props = {
  jobs: JobRow[];
  loading: boolean;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  caps: JobCapabilities;
  actions?: JobQuickActionHandlers;
};

export function JobsTable({
  jobs,
  loading,
  page,
  totalPages,
  onPageChange,
  caps,
  actions,
}: Props) {
  if (loading) {
    return (
      <div className="adm-card">
        <SkeletonRows rows={8} cols={5} />
      </div>
    );
  }

  if (!jobs.length) {
    return (
      <div className="adm-card">
        <EmptyState
          title="No orders match"
          body="Try another scope (Pending, Passed through me, Completed), or clear filters."
        />
      </div>
    );
  }

  return (
    <section className="adm-card">
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Status</th>
              <th>Payment</th>
              <th>Person</th>
              <th>Amount</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => {
              const unassigned = !j.engineerId?._id;
              const unpaid = (j.paymentStatus || 'pending') !== 'paid';
              const busy = actions?.busyId === j._id;
              const showClaim = caps.canClaim && unassigned;
              const showMarkPaid = caps.canMarkPaid && unpaid;
              const showSendLink = caps.canMarkPaid && unpaid;

              const mapsUrl = customerMapsUrl(j.customerId);
              const pay = jobPaymentAmounts(j);
              const addr = jobAddress(j);

              return (
                <tr key={j._id}>
                  <td>
                    <div className="jobs-job-cell">
                      <Link to={`/jobs/${j._id}`} className="jobs-job-link">
                        {j.jobNumber}
                      </Link>
                      <span className="muted">
                        {j.boxTypeCode || '—'}
                        {j.boxColorRal ? ` · ${j.boxColorRal}` : ''}
                      </span>
                    </div>
                  </td>
                  <td>
                    <div className="jobs-customer-cell">
                      <Link to={`/jobs/${j._id}`} className="adm-user-cell jobs-customer-link">
                        <Avatar name={j.customerId?.name || '?'} size="sm" />
                        <div className="adm-user-cell-meta">
                          <strong>{j.customerId?.name || '—'}</strong>
                          <span>
                            {[addr?.city, addr?.state].filter(Boolean).join(', ') ||
                              j.customerId?.phone ||
                              j.customerId?.email ||
                              '—'}
                          </span>
                        </div>
                      </Link>
                      {mapsUrl ? <CopyMapsLink url={mapsUrl} /> : null}
                    </div>
                  </td>
                  <td>
                    <Link to={`/jobs/${j._id}`} className="adm-badge jobs-status-link">
                      {statusLabel(j.status)}
                    </Link>
                  </td>
                  <td>
                    <span className={`adm-status ${paymentStatusTone(j.paymentStatus)}`}>
                      {j.paymentStatus || 'pending'}
                    </span>
                  </td>
                  <td>
                    {j.engineerId?.name ? (
                      <div className="adm-user-cell">
                        <Avatar name={j.engineerId.name} size="sm" />
                        <div className="adm-user-cell-meta">
                          <strong>{j.engineerId.name}</strong>
                        </div>
                      </div>
                    ) : (
                      <span className="jobs-meta-warn">Unassigned</span>
                    )}
                  </td>
                  <td className="jobs-amount-cell">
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
                  </td>
                  <td>
                    <div className="jobs-row-actions">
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
                      {!showClaim && !showMarkPaid && !showSendLink && (
                        <Link to={`/jobs/${j._id}`} className="secondary btn-compact jobs-open-btn">
                          View
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="adm-pagination">
        <button
          type="button"
          className="secondary btn-compact"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <span className="muted">
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          className="secondary btn-compact"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}

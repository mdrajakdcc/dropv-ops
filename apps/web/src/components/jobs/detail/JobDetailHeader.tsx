import { Link } from 'react-router-dom';
import { CopyMapsLink } from '../../CopyMapsLink';
import { paymentStatusTone, statusLabel } from '../types';

type Props = {
  jobNumber: string;
  customerName?: string;
  state?: string;
  city?: string;
  mapsUrl?: string;
  status: string;
  paymentStatus?: string;
  engineerName?: string;
  assignmentLocked?: boolean;
  loading: boolean;
  onRefresh: () => void;
};

export function JobDetailHeader({
  jobNumber,
  customerName,
  state,
  city,
  mapsUrl,
  status,
  paymentStatus,
  engineerName,
  assignmentLocked,
  loading,
  onRefresh,
}: Props) {
  const place = [city, state].filter(Boolean).join(', ');

  return (
    <header className="adm-header jd-header">
      <div>
        <p className="adm-eyebrow">
          <Link to="/jobs" className="jd-back">
            ← Orders
          </Link>
        </p>
        <h1 className="adm-title">{jobNumber}</h1>
        <p className="adm-sub jd-header-sub">
          <span>
            {customerName || 'Customer'}
            {place ? ` · ${place}` : ''}
          </span>
          {mapsUrl ? <CopyMapsLink url={mapsUrl} /> : null}
        </p>
        <div className="jd-badge-row">
          <span className="adm-badge">{statusLabel(status)}</span>
          <span className={`adm-status ${paymentStatusTone(paymentStatus)}`}>
            {paymentStatus || 'pending'}
          </span>
          {engineerName ? (
            <span className="adm-badge">{engineerName}</span>
          ) : (
            <span className="jobs-meta-warn" style={{ fontSize: '0.8rem' }}>
              Unassigned
            </span>
          )}
          {assignmentLocked && <span className="adm-badge jd-chip-warn">Assignment locked</span>}
        </div>
      </div>
      <div className="adm-header-actions">
        <button
          type="button"
          className="secondary btn-compact"
          onClick={onRefresh}
          disabled={loading}
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
    </header>
  );
}

import { Link } from 'react-router-dom';
import { Avatar } from '../admin/Avatar';
import { EmptyState, SkeletonRows } from '../admin/EmptyState';
import {
  formatMoney,
  formatRelativeDate,
  LeadRow,
  sourceLabel,
  stageLabel,
} from './types';

type Props = {
  leads: LeadRow[];
  loading: boolean;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
};

function stageTone(stage: string) {
  if (stage === 'confirmed') return 'on';
  if (stage === 'lost') return 'off';
  return '';
}

export function LeadsTable({ leads, loading, page, totalPages, onPageChange }: Props) {
  if (loading) {
    return (
      <div className="adm-card">
        <SkeletonRows rows={8} cols={7} />
      </div>
    );
  }

  if (!leads.length) {
    return (
      <div className="adm-card">
        <EmptyState
          title="No leads match"
          body="Try clearing filters or creating a new lead."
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
              <th>Lead</th>
              <th>Stage</th>
              <th>Source</th>
              <th>Notes</th>
              <th>Owner</th>
              <th>Amount</th>
              <th>Follow-up</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((l) => {
              const followUp = formatRelativeDate(l.followUpAt);
              const tone = stageTone(l.stage);
              const notes = l.notes?.trim();
              return (
                <tr key={l._id}>
                  <td>
                    <div className="adm-user-cell">
                      <Avatar name={l.name} />
                      <div className="adm-user-cell-meta">
                        <strong>{l.name}</strong>
                        <span>{l.email || l.phone || 'No contact yet'}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    {tone ? (
                      <span className={`adm-status ${tone}`}>{stageLabel(l.stage)}</span>
                    ) : (
                      <span className="adm-badge">{stageLabel(l.stage)}</span>
                    )}
                  </td>
                  <td>
                    <span className="adm-badge">{sourceLabel(l.source)}</span>
                  </td>
                  <td className="leads-notes-cell">
                    {notes ? (
                      <span className="leads-notes-text" title={notes}>
                        {notes}
                      </span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    {l.ownerId?.name ? (
                      <div className="adm-user-cell">
                        <Avatar name={l.ownerId.name} size="sm" />
                        <div className="adm-user-cell-meta">
                          <strong>{l.ownerId.name}</strong>
                        </div>
                      </div>
                    ) : (
                      <span className="muted">Unassigned</span>
                    )}
                  </td>
                  <td>{formatMoney(l.amount)}</td>
                  <td>
                    {followUp ? (
                      <span className="muted">{followUp}</span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <Link to={`/leads/${l._id}`} className="secondary btn-compact leads-open-btn">
                      Open
                    </Link>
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

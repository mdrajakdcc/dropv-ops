import { FormEvent } from 'react';
import { Avatar } from '../../admin/Avatar';
import { EmptyState } from '../../admin/EmptyState';

type Props = {
  comments: any[];
  comment: string;
  onCommentChange: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
  canComment?: boolean;
};

export function JobCommentsPanel({
  comments,
  comment,
  onCommentChange,
  onSubmit,
  canComment = true,
}: Props) {
  return (
    <section className="adm-card jd-comments">
      <div className="adm-card-head">
        <div>
          <h2>Comments</h2>
          <p>Internal notes for this job</p>
        </div>
      </div>
      <div className="jd-comment-thread">
        {comments.length === 0 && (
          <EmptyState
            title="No comments"
            body={canComment ? 'Add the first note for the team.' : 'No notes on this job yet.'}
          />
        )}
        {comments.map((c) => (
          <article key={c._id} className="jd-comment">
            <Avatar name={c.authorId?.name || '?'} size="sm" />
            <div>
              <div className="jd-comment-meta">
                <strong>{c.authorId?.name || 'User'}</strong>
                <span>{new Date(c.createdAt).toLocaleString()}</span>
              </div>
              <p>{c.body}</p>
            </div>
          </article>
        ))}
      </div>
      {canComment && (
        <form className="jd-comment-composer stack" onSubmit={onSubmit}>
          <textarea
            rows={3}
            required
            placeholder="Write a comment…"
            value={comment}
            onChange={(e) => onCommentChange(e.target.value)}
          />
          <div className="adm-actions">
            <button type="submit" className="btn-compact">
              Add comment
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

import { LEAD_STAGES } from '@dropv-ops/shared';
import { stageLabel } from './types';

type Props = {
  currentStage: string;
  canUpdate: boolean;
  onChange: (stage: string) => void;
};

export function LeadStatusSelector({ currentStage, canUpdate, onChange }: Props) {
  const stages = LEAD_STAGES.filter((stage) => stage !== 'confirmed');
  const currentIndex = stages.indexOf(currentStage as (typeof stages)[number]);

  return (
    <section className="lead-status-card" aria-labelledby="lead-status-title">
      <div className="lead-status-heading">
        <div>
          <span className="lead-eyebrow">Lead status</span>
          <h2 id="lead-status-title">Change current status</h2>
          <p>
            Current status: <strong>{stageLabel(currentStage)}</strong>
          </p>
        </div>
        <span className={`lead-status-badge is-${currentStage}`}>
          <span className="lead-status-dot" aria-hidden="true" />
          {stageLabel(currentStage)}
        </span>
      </div>

      {currentStage === 'confirmed' ? (
        <div className="lead-status-complete" role="status">
          This lead is confirmed and linked to a job. Its status can no longer be changed here.
        </div>
      ) : (
        <>
          <div className="lead-stage-track" role="list" aria-label="Select lead status">
            {stages.map((stage, index) => {
              const active = currentStage === stage;
              const complete = currentIndex >= 0 && index < currentIndex && currentStage !== 'lost';
              return (
                <button
                  key={stage}
                  type="button"
                  className={`lead-stage-option${active ? ' is-active' : ''}${complete ? ' is-complete' : ''}`}
                  onClick={() => onChange(stage)}
                  disabled={!canUpdate}
                  aria-current={active ? 'step' : undefined}
                  title={canUpdate ? `Change status to ${stageLabel(stage)}` : 'You do not have permission to update this lead'}
                >
                  <span className="lead-stage-marker" aria-hidden="true">
                    {complete ? '✓' : index + 1}
                  </span>
                  <span>{stageLabel(stage)}</span>
                </button>
              );
            })}
          </div>
          <p className="lead-status-help">
            {canUpdate
              ? 'Select a step above to update this lead immediately.'
              : 'You have view-only access. Ask a lead owner or manager to change the status.'}
          </p>
        </>
      )}
    </section>
  );
}

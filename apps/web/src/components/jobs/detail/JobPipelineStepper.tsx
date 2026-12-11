import { JOB_STATUSES, STAGE_META } from '@dropv-ops/shared';

type Props = {
  currentStatus: string;
  /** Optional: review data for a completed / current stage */
  onStageClick?: (status: string) => void;
};

type StepState = 'done' | 'current' | 'upcoming';

/** Visual grouping above the stepper: Order → Box preparation → Delivery */
const GROUPS: Array<{ label: string; statuses: string[] }> = [
  { label: 'Order', statuses: ['order_received', 'order_confirmed'] },
  { label: 'Box preparation', statuses: ['box_mechanical', 'box_hardware', 'box_software', 'box_ready'] },
  { label: 'Delivery', statuses: ['delivery_scheduled', 'out_for_delivery', 'delivered', 'completed'] },
];

export function JobPipelineStepper({ currentStatus, onStageClick }: Props) {
  const statuses = [...JOB_STATUSES] as string[];
  const currentIdx = statuses.indexOf(currentStatus);

  function stateFor(status: string, idx: number): StepState {
    if (currentStatus === 'completed') return 'done';
    if (status === currentStatus) return 'current';
    if (idx < currentIdx) return 'done';
    return 'upcoming';
  }

  return (
    <div className="jd-stepper-wrap">
      <div className="jd-stepper-groups" aria-hidden="true">
        {GROUPS.map((g) => {
          const active = g.statuses.includes(currentStatus);
          return (
            <span
              key={g.label}
              className={`jd-stepper-group${active ? ' is-active' : ''}`}
              style={{ flex: g.statuses.length }}
            >
              {g.label}
            </span>
          );
        })}
      </div>
      <div className="jd-stepper" role="list" aria-label="Order pipeline">
        {statuses.map((status, idx) => {
          const state = stateFor(status, idx);
          const meta = (STAGE_META as Record<string, { label: string; shortLabel: string; description: string }>)[
            status
          ];
          const clickable = (state === 'done' || state === 'current') && Boolean(onStageClick);
          const className = `jd-step is-${state}${clickable ? ' is-clickable' : ''}`;
          const inner = (
            <>
              <span className="jd-step-dot">
                {state === 'done' ? (
                  <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                    <path
                      d="M2 6.5 5 9l5-6"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : (
                  idx + 1
                )}
              </span>
              <span className="jd-step-label">{meta.shortLabel}</span>
              {idx < statuses.length - 1 && <span className="jd-step-line" aria-hidden="true" />}
            </>
          );

          return clickable ? (
            <button
              key={status}
              type="button"
              role="listitem"
              className={className}
              aria-current={state === 'current' ? 'step' : undefined}
              title={meta.label}
              onClick={() => onStageClick?.(status)}
            >
              {inner}
            </button>
          ) : (
            <div
              key={status}
              role="listitem"
              className={className}
              aria-current={state === 'current' ? 'step' : undefined}
              title={meta.description}
            >
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}

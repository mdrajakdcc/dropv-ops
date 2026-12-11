import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  closestCenter,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Avatar } from '../admin/Avatar';
import { toast } from '../Toast';
import { formatMoney, formatRelativeDate, LeadRow, sourceLabel, stageLabel } from './types';

type Column = { stage: string; leads: LeadRow[] };

type Props = {
  columns: Column[];
  loading?: boolean;
  canUpdate?: boolean;
  onStageChange?: (leadId: string, stage: string) => void | Promise<void>;
};

function LeadCardContent({ lead }: { lead: LeadRow }) {
  const followUp = formatRelativeDate(lead.followUpAt);
  const notes = lead.notes?.trim();
  return (
    <>
      <div className="leads-card-top">
        <div className="adm-user-cell">
          <Avatar name={lead.name} size="sm" />
          <div className="adm-user-cell-meta">
            <strong>{lead.name}</strong>
            <span>{lead.email || lead.phone || 'No contact'}</span>
          </div>
        </div>
      </div>
      {notes ? (
        <p className="leads-card-notes" title={notes}>
          {notes}
        </p>
      ) : null}
      <div className="leads-card-meta">
        <span className="adm-badge">{sourceLabel(lead.source)}</span>
        <span>{formatMoney(lead.amount)}</span>
      </div>
      <div className="leads-card-footer">
        <span>{lead.ownerId?.name || 'Unassigned'}</span>
        {followUp && <span>Follow-up {followUp}</span>}
      </div>
    </>
  );
}

function LeadCard({
  lead,
  canDrag,
  onOpen,
}: {
  lead: LeadRow;
  canDrag: boolean;
  onOpen: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: lead._id,
    data: { lead, stage: lead.stage },
    disabled: !canDrag,
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform), opacity: isDragging ? 0.35 : 1 }
    : undefined;

  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`leads-card${canDrag ? ' is-draggable' : ''}${isDragging ? ' is-dragging' : ''}`}
      style={style}
      onClick={onOpen}
      {...(canDrag ? { ...listeners, ...attributes } : {})}
    >
      <LeadCardContent lead={lead} />
    </button>
  );
}

function BoardColumn({
  stage,
  leads,
  canUpdate,
  onOpen,
}: {
  stage: string;
  leads: LeadRow[];
  canUpdate: boolean;
  onOpen: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });

  return (
    <section
      ref={setNodeRef}
      className={`leads-col${isOver ? ' is-drop-target' : ''}`}
      role="listitem"
      aria-label={stageLabel(stage)}
    >
      <header className="leads-col-head">
        <h3>{stageLabel(stage)}</h3>
        <span className="leads-col-count">{leads.length}</span>
      </header>
      <div className="leads-col-body">
        {leads.length === 0 && <div className="leads-col-empty">No leads</div>}
        {leads.map((l) => (
          <LeadCard
            key={l._id}
            lead={l}
            canDrag={canUpdate && l.stage !== 'confirmed'}
            onOpen={() => onOpen(l._id)}
          />
        ))}
      </div>
    </section>
  );
}

export function LeadsBoard({ columns, loading, canUpdate = false, onStageChange }: Props) {
  const nav = useNavigate();
  const [activeLead, setActiveLead] = useState<LeadRow | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  const leadById = useMemo(() => {
    const map = new Map<string, LeadRow>();
    for (const col of columns) {
      for (const lead of col.leads) map.set(lead._id, lead);
    }
    return map;
  }, [columns]);

  if (loading) {
    return (
      <div className="leads-board" aria-busy>
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="leads-col">
            <div className="leads-col-head">
              <span className="adm-skeleton-bar" style={{ width: '55%' }} />
            </div>
            <div className="leads-col-body">
              <div className="adm-skeleton-bar" style={{ height: 72 }} />
              <div className="adm-skeleton-bar" style={{ height: 72 }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  function handleDragStart(event: DragStartEvent) {
    const lead = leadById.get(String(event.active.id));
    setActiveLead(lead || null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveLead(null);
    const { active, over } = event;
    if (!over || !canUpdate) return;

    const leadId = String(active.id);
    const lead = leadById.get(leadId);
    if (!lead) return;

    const overId = String(over.id);
    const targetStage = columns.some((c) => c.stage === overId)
      ? overId
      : leadById.get(overId)?.stage;
    if (!targetStage) return;
    if (targetStage === lead.stage) return;

    if (targetStage === 'confirmed') {
      toast.success('Convert this lead on the detail page to mark it as confirmed');
      nav(`/leads/${leadId}`);
      return;
    }

    void onStageChange?.(leadId, targetStage);
  }

  function handleDragCancel() {
    setActiveLead(null);
  }

  return (
    <DndContext
      sensors={canUpdate ? sensors : []}
      collisionDetection={closestCenter}
      onDragStart={canUpdate ? handleDragStart : undefined}
      onDragEnd={canUpdate ? handleDragEnd : undefined}
      onDragCancel={canUpdate ? handleDragCancel : undefined}
    >
      <div className="leads-board" role="list" aria-label="Leads board">
        {columns.map(({ stage, leads }) => (
          <BoardColumn
            key={stage}
            stage={stage}
            leads={leads}
            canUpdate={canUpdate}
            onOpen={(id) => nav(`/leads/${id}`)}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeLead ? (
          <div className="leads-card is-drag-overlay">
            <LeadCardContent lead={activeLead} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

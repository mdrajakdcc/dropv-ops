import type { ChatEntity } from './types';

const KIND_LABEL: Record<ChatEntity['kind'], string> = {
  job: 'Job',
  lead: 'Lead',
  customer: 'Customer',
  ticket: 'Ticket',
  user: 'Teammate',
  box_type: 'Box type',
  serial: 'Serial',
};

type Props = {
  entity: ChatEntity;
  onOpen: (entity: ChatEntity) => void;
};

export function EntityCard({ entity, onOpen }: Props) {
  return (
    <button type="button" className="chat-entity-card" onClick={() => onOpen(entity)}>
      <span className="chat-entity-kind">{KIND_LABEL[entity.kind]}</span>
      <strong>{entity.label}</strong>
      {entity.subtitle && <span className="muted">{entity.subtitle}</span>}
    </button>
  );
}

import { FormEvent, useEffect, useState } from 'react';
import { api } from '../../api';
import { AdminModal } from '../admin/AdminModal';
import type { ChatUser } from './types';

type Props = {
  open: boolean;
  mode: 'channel' | 'dm' | 'invite';
  onClose: () => void;
  onCreateChannel: (payload: {
    type: 'group' | 'public';
    name: string;
    topic?: string;
    memberIds: string[];
  }) => Promise<void>;
  onCreateDm: (userId: string) => Promise<void>;
};

export function CreateChannelModal({ open, mode, onClose, onCreateChannel, onCreateDm }: Props) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [type, setType] = useState<'group' | 'public'>('group');
  const [users, setUsers] = useState<ChatUser[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName('');
    setTopic('');
    setType('group');
    setPicked([]);
    setQ('');
    setError('');
    api<{ data: ChatUser[] }>('/chat/users')
      .then((res) => setUsers(res.data || []))
      .catch(() => setUsers([]));
  }, [open]);

  const filtered = users.filter((u) => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle);
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (mode === 'dm' || mode === 'invite') {
        if (!picked.length) throw new Error('Pick a teammate');
        if (mode === 'invite') {
          await Promise.all(picked.map((id) => onCreateDm(id)));
        } else {
          await onCreateDm(picked[0]);
        }
      } else {
        if (!name.trim()) throw new Error('Name is required');
        await onCreateChannel({
          type,
          name: name.trim(),
          topic: topic.trim() || undefined,
          memberIds: type === 'group' ? picked : [],
        });
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Could not create');
    } finally {
      setSaving(false);
    }
  }

  function toggle(id: string) {
    if (mode === 'dm') {
      setPicked([id]);
      return;
    }
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <AdminModal
      open={open}
      title={mode === 'dm' ? 'New direct message' : mode === 'invite' ? 'Invite teammates' : 'New channel'}
      description={
        mode === 'dm'
          ? 'Start a private conversation'
          : mode === 'invite'
            ? 'Add people to this group'
            : 'Create a group or a public channel'
      }
      onClose={onClose}
    >
      <form className="chat-create-form" onSubmit={submit}>
        {mode === 'channel' && (
          <>
            <label>
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
            </label>
            <label>
              Topic
              <input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={240} />
            </label>
            <label>
              Type
              <select value={type} onChange={(e) => setType(e.target.value as 'group' | 'public')}>
                <option value="group">Private group</option>
                <option value="public">Public channel</option>
              </select>
            </label>
          </>
        )}
        <label>
          {mode === 'dm' ? 'Teammate' : mode === 'invite' || type === 'group' ? 'Invite members' : 'People (optional)'}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" />
        </label>
        <div className="chat-user-pick">
          {filtered.map((u) => (
            <label key={u._id} className="chat-user-pick-row">
              <input
                type={mode === 'dm' ? 'radio' : 'checkbox'}
                checked={picked.includes(u._id)}
                onChange={() => toggle(u._id)}
              />
              <span>
                {u.name}
                <span className="muted"> {u.email}</span>
              </span>
            </label>
          ))}
          {!filtered.length && <p className="muted">No teammates found</p>}
        </div>
        {error && <p className="muted">{error}</p>}
        <div className="chat-edit-actions">
          <button type="button" className="secondary btn-compact" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-compact" disabled={saving}>
            {saving ? 'Saving…' : mode === 'invite' ? 'Invite' : 'Create'}
          </button>
        </div>
      </form>
    </AdminModal>
  );
}

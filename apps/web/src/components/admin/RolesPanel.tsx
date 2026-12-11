import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { toast } from '../Toast';
import { AdminModal } from './AdminModal';
import { EmptyState, SkeletonRows } from './EmptyState';

type Role = {
  _id: string;
  name: string;
  key: string;
  description?: string;
  permissions: string[];
  isSystem?: boolean;
  isActive?: boolean;
};

type Props = {
  roles: Role[];
  permCatalog: string[];
  loading: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
};

const emptyRole = { key: '', name: '', description: '', permissions: [] as string[] };

export function RolesPanel({
  roles,
  permCatalog,
  loading,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [permQuery, setPermQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [draftPerms, setDraftPerms] = useState<string[] | null>(null);
  const [metaSaving, setMetaSaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [createForm, setCreateForm] = useState(emptyRole);
  const [editForm, setEditForm] = useState({ name: '', description: '' });

  const selected = useMemo(
    () => roles.find((r) => r._id === (selectedId || roles[0]?._id)) || null,
    [roles, selectedId]
  );

  const activePerms = draftPerms ?? selected?.permissions ?? [];
  const dirty =
    !!selected &&
    draftPerms !== null &&
    (draftPerms.length !== selected.permissions.length ||
      draftPerms.some((p) => !selected.permissions.includes(p)));

  useEffect(() => {
    setDraftPerms(null);
  }, [selected?._id]);

  const filteredPerms = useMemo(() => {
    const q = permQuery.trim().toLowerCase();
    if (!q) return permCatalog;
    return permCatalog.filter((p) => p.toLowerCase().includes(q));
  }, [permCatalog, permQuery]);

  const groups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of filteredPerms) {
      const resource = p.split(':')[0] || 'other';
      if (!map.has(resource)) map.set(resource, []);
      map.get(resource)!.push(p);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filteredPerms]);

  function setPermLocal(perm: string, on: boolean) {
    if (!canUpdate || !selected) return;
    const base = draftPerms ?? selected.permissions;
    setDraftPerms(on ? [...new Set([...base, perm])] : base.filter((p) => p !== perm));
  }

  function setGroup(resourcePerms: string[], on: boolean) {
    if (!canUpdate || !selected) return;
    const base = new Set(draftPerms ?? selected.permissions);
    for (const p of resourcePerms) {
      if (on) base.add(p);
      else base.delete(p);
    }
    setDraftPerms([...base]);
  }

  async function savePermissions() {
    if (!selected || !draftPerms || !canUpdate) return;
    setBusy(true);
    try {
      await api(`/roles/${selected._id}`, {
        method: 'PATCH',
        json: { permissions: draftPerms },
      });
      setDraftPerms(null);
      toast.success('Permissions saved');
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save permissions');
    } finally {
      setBusy(false);
    }
  }

  async function createRole(e: FormEvent) {
    e.preventDefault();
    if (!canCreate) return;
    setMetaSaving(true);
    try {
      const created = await api<{ data: Role }>('/roles', {
        method: 'POST',
        json: {
          key: createForm.key.trim(),
          name: createForm.name.trim(),
          description: createForm.description.trim() || undefined,
          permissions: createForm.permissions,
        },
      });
      setCreateOpen(false);
      setCreateForm(emptyRole);
      toast.success('Role created');
      await onChanged();
      setSelectedId(created.data._id);
    } catch (err: any) {
      toast.error(err.message || 'Failed to create role');
    } finally {
      setMetaSaving(false);
    }
  }

  function openEdit() {
    if (!selected) return;
    setEditForm({
      name: selected.name,
      description: selected.description || '',
    });
    setEditOpen(true);
  }

  async function saveRoleMeta(e: FormEvent) {
    e.preventDefault();
    if (!selected || !canUpdate) return;
    setMetaSaving(true);
    try {
      await api(`/roles/${selected._id}`, {
        method: 'PATCH',
        json: {
          name: editForm.name.trim(),
          description: editForm.description.trim(),
        },
      });
      setEditOpen(false);
      toast.success('Role updated');
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update role');
    } finally {
      setMetaSaving(false);
    }
  }

  async function deleteRole() {
    if (!selected || !canDelete || selected.isSystem) return;
    if (!window.confirm(`Delete role “${selected.name}”? Users with only this role may lose access.`)) {
      return;
    }
    setBusy(true);
    try {
      await api(`/roles/${selected._id}`, { method: 'DELETE' });
      setSelectedId(null);
      toast.success('Role deleted');
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete role');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="adm-card">
        <SkeletonRows rows={8} cols={3} />
      </div>
    );
  }

  return (
    <>
      <div className="adm-roles-layout">
        <aside className="adm-card adm-role-list" aria-label="Roles">
          <div className="adm-role-list-head">
            <strong>Roles</strong>
            {canCreate && (
              <button type="button" className="btn-compact" onClick={() => setCreateOpen(true)}>
                Add role
              </button>
            )}
          </div>
          {!roles.length && <EmptyState title="No roles" body="Create a role to get started." />}
          {roles.map((role) => {
            const active = role._id === selected?._id;
            return (
              <button
                key={role._id}
                type="button"
                className={active ? 'adm-role-item active' : 'adm-role-item'}
                onClick={() => setSelectedId(role._id)}
              >
                <strong>
                  {role.name}
                  {role.isSystem ? <em className="adm-role-tag">system</em> : null}
                </strong>
                <span>
                  {role.key} · {role.permissions.length} perms
                </span>
              </button>
            );
          })}
        </aside>

        {selected ? (
          <section className="adm-card adm-role-detail">
            <div className="adm-card-head">
              <div>
                <h2>
                  {selected.name} <span className="adm-badge">{selected.key}</span>
                </h2>
                <p>{selected.description || 'Manage permissions for this role.'}</p>
              </div>
              <div className="adm-toolbar">
                <input
                  className="adm-search"
                  placeholder="Filter permissions…"
                  value={permQuery}
                  onChange={(e) => setPermQuery(e.target.value)}
                  aria-label="Filter permissions"
                />
                {canUpdate && (
                  <button type="button" className="secondary btn-compact" onClick={openEdit}>
                    Edit details
                  </button>
                )}
                {canDelete && !selected.isSystem && (
                  <button
                    type="button"
                    className="danger btn-compact"
                    disabled={busy}
                    onClick={deleteRole}
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>

            {canUpdate && dirty && (
              <div className="adm-perm-bar">
                <span>{draftPerms!.length} permissions selected · unsaved changes</span>
                <div className="adm-row-actions">
                  <button
                    type="button"
                    className="secondary btn-compact"
                    disabled={busy}
                    onClick={() => setDraftPerms(null)}
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    className="btn-compact"
                    disabled={busy}
                    onClick={savePermissions}
                  >
                    {busy ? 'Saving…' : 'Save permissions'}
                  </button>
                </div>
              </div>
            )}

            <div className={`adm-perm-groups ${busy ? 'is-busy' : ''}`}>
              {groups.map(([resource, perms]) => {
                const allOn = perms.every((p) => activePerms.includes(p));
                const someOn = !allOn && perms.some((p) => activePerms.includes(p));
                return (
                  <div key={resource} className="adm-perm-group">
                    <div className="adm-perm-group-head">
                      <h3>{resource}</h3>
                      {canUpdate && (
                        <button
                          type="button"
                          className="secondary btn-compact"
                          onClick={() => setGroup(perms, !allOn)}
                        >
                          {allOn ? 'Clear' : someOn ? 'Select all' : 'Select all'}
                        </button>
                      )}
                    </div>
                    <div className="adm-perm-grid">
                      {perms.map((p) => {
                        const on = activePerms.includes(p);
                        return (
                          <label key={p} className={`adm-perm ${on ? 'on' : ''}`}>
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={!canUpdate || busy}
                              onChange={(e) => setPermLocal(p, e.target.checked)}
                            />
                            <span>{p}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {groups.length === 0 && (
                <EmptyState title="No permissions match" body="Clear the filter to see all." />
              )}
            </div>
          </section>
        ) : (
          <EmptyState title="Select a role" body="Choose a role to manage its permissions." />
        )}
      </div>

      <AdminModal
        open={createOpen}
        title="Create role"
        description="Define a key, display name, and starting permissions."
        onClose={() => {
          setCreateOpen(false);
        }}
        wide
      >
        <form className="stack" onSubmit={createRole}>
          <div className="adm-form-grid">
            <label className="field">
              <span>Key</span>
              <input
                required
                pattern="^[a-z0-9_]+$"
                title="lowercase letters, numbers, underscores"
                placeholder="e.g. field_ops"
                value={createForm.key}
                onChange={(e) => setCreateForm({ ...createForm, key: e.target.value })}
              />
            </label>
            <label className="field">
              <span>Name</span>
              <input
                required
                value={createForm.name}
                onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              />
            </label>
            <label className="field adm-span-2">
              <span>Description</span>
              <input
                value={createForm.description}
                onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
              />
            </label>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
            You can assign permissions after creating the role.
          </p>
          <div className="adm-actions">
            <button type="submit" className="btn-compact" disabled={metaSaving}>
              {metaSaving ? 'Creating…' : 'Create role'}
            </button>
          </div>
        </form>
      </AdminModal>

      <AdminModal
        open={editOpen}
        title="Edit role details"
        description="Update the display name and description. Key stays fixed."
        onClose={() => {
          setEditOpen(false);
        }}
      >
        <form className="stack" onSubmit={saveRoleMeta}>
          <label className="field">
            <span>Name</span>
            <input
              required
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Description</span>
            <input
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </label>
          <div className="adm-actions">
            <button type="submit" className="btn-compact" disabled={metaSaving}>
              {metaSaving ? 'Saving…' : 'Save details'}
            </button>
          </div>
        </form>
      </AdminModal>
    </>
  );
}

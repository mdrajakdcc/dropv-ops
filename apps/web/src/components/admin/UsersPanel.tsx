import { FormEvent, useEffect, useMemo, useState } from 'react';
import { formatUsPhoneDisplay, isValidUsMobile, normalizeUsMobile, US_MOBILE_HINT } from '@dropv-ops/shared';
import { api } from '../../api';
import { toast } from '../Toast';
import { PhoneInput } from '../PhoneInput';
import { AdminModal } from './AdminModal';
import { Avatar } from './Avatar';
import { EmptyState, SkeletonRows } from './EmptyState';
import { RoleMultiSelect } from './RoleMultiSelect';

type User = {
  _id: string;
  name: string;
  email: string;
  phone?: string | null;
  isActive?: boolean;
  roleIds?: Array<{ _id?: string; name?: string; key?: string } | string>;
  managerId?: { _id?: string; name?: string; email?: string } | string | null;
};

type Role = { _id: string; name: string; key: string };

type Props = {
  users: User[];
  roles: Role[];
  loading: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
};

const PAGE_SIZE = 8;
const emptyForm = {
  name: '',
  email: '',
  phone: '',
  password: '',
  roleIds: [] as string[],
  managerId: '',
  isActive: true,
};

function roleIdsOf(u: User) {
  return (u.roleIds || [])
    .map((r) => (typeof r === 'string' ? r : r._id))
    .filter(Boolean) as string[];
}

function managerIdOf(u: User) {
  if (!u.managerId) return '';
  return typeof u.managerId === 'string' ? u.managerId : u.managerId._id || '';
}

export function UsersPanel({
  users,
  roles,
  loading,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: Props) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState(emptyForm);

  const canWrite = canCreate || canUpdate || canDelete;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (status === 'active' && !u.isActive) return false;
      if (status === 'inactive' && u.isActive) return false;
      if (roleFilter !== 'all') {
        const hasRole = (u.roleIds || []).some((r: any) => {
          if (typeof r === 'string') return r === roleFilter;
          return r._id === roleFilter;
        });
        if (!hasRole) return false;
      }
      if (!q) return true;
      const phone = String(u.phone || '').toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        phone.includes(q.replace(/\s/g, '')) ||
        (u.roleIds || [])
          .map((r: any) => (typeof r === 'string' ? r : r.name || r.key || ''))
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    });
  }, [users, query, status, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageRows = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  useEffect(() => {
    if (mode === 'create') {
      setForm(emptyForm);
      setError('');
    }
  }, [mode]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setError('');
    setMode('create');
  }

  function openEdit(u: User) {
    setEditing(u);
    setForm({
      name: u.name,
      email: u.email,
      phone: u.phone ? formatUsPhoneDisplay(u.phone) : '',
      password: '',
      roleIds: roleIdsOf(u),
      managerId: managerIdOf(u),
      isActive: !!u.isActive,
    });
    setError('');
    setMode('edit');
  }

  function closeModal() {
    setMode('closed');
    setEditing(null);
    setError('');
  }

  async function saveUser(e: FormEvent) {
    e.preventDefault();
    if (!form.roleIds.length) {
      setError('Select at least one role');
      return;
    }
    if (form.phone.trim() && !isValidUsMobile(form.phone)) {
      setError(US_MOBILE_HINT);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const phoneE164 = form.phone.trim() ? normalizeUsMobile(form.phone) : null;
      if (mode === 'create') {
        if (!canCreate) throw new Error('Missing create permission');
        if (!form.password || form.password.length < 8) {
          setError('Password must be at least 8 characters');
          setSaving(false);
          return;
        }
        await api('/users', {
          method: 'POST',
          json: {
            name: form.name,
            email: form.email,
            phone: phoneE164 || undefined,
            password: form.password,
            roleIds: form.roleIds,
            managerId: form.managerId || null,
            isActive: form.isActive,
          },
        });
        toast.success('User created');
      } else if (editing) {
        if (!canUpdate) throw new Error('Missing update permission');
        const payload: Record<string, unknown> = {
          name: form.name,
          email: form.email,
          phone: phoneE164,
          roleIds: form.roleIds,
          managerId: form.managerId || null,
          isActive: form.isActive,
        };
        if (form.password.trim()) payload.password = form.password;
        await api(`/users/${editing._id}`, { method: 'PATCH', json: payload });
        toast.success('User updated');
      }
      closeModal();
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u: User) {
    if (!canUpdate) return;
    setBusyId(u._id);
    try {
      await api(`/users/${u._id}`, {
        method: 'PATCH',
        json: { isActive: !u.isActive },
      });
      toast.success(u.isActive ? 'User deactivated' : 'User activated');
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || 'Could not update user');
    } finally {
      setBusyId(null);
    }
  }

  async function deleteUser(u: User) {
    if (!canDelete) return;
    if (!window.confirm(`Delete user ${u.name}? This cannot be undone.`)) return;
    setBusyId(u._id);
    try {
      await api(`/users/${u._id}`, { method: 'DELETE' });
      if (editing?._id === u._id) closeModal();
      toast.success('User deleted');
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || 'Could not delete user');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="adm-panel-grid">
      <section className="adm-card">
        <div className="adm-card-head">
          <div>
            <h2>Team directory</h2>
            <p>
              {filtered.length} of {users.length} users
            </p>
          </div>
          <div className="adm-toolbar">
            <input
              className="adm-search"
              placeholder="Search name, email, role…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Search users"
            />
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as any);
                setPage(1);
              }}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by role"
            >
              <option value="all">All roles</option>
              {roles.map((r) => (
                <option key={r._id} value={r._id}>
                  {r.name}
                </option>
              ))}
            </select>
            {canCreate && (
              <button type="button" className="btn-compact" onClick={openCreate}>
                Add user
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={6} cols={4} />
        ) : pageRows.length === 0 ? (
          <EmptyState title="No users match" body="Try another search or create a user." />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Mobile</th>
                  <th>Roles</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((u) => {
                  const roleNames = (u.roleIds || []).map((r: any) =>
                    typeof r === 'string' ? r : r.name || r.key
                  );
                  return (
                    <tr key={u._id}>
                      <td>
                        <div className="adm-user-cell">
                          <Avatar name={u.name} />
                          <div className="adm-user-cell-meta">
                            <strong>{u.name}</strong>
                            <span>{u.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        {u.phone ? (
                          <span className="muted">{formatUsPhoneDisplay(u.phone)}</span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className="adm-badge-row">
                          {roleNames.length === 0 && <span className="muted">—</span>}
                          {roleNames.map((name) => (
                            <span key={`${u._id}-${name}`} className="adm-badge">
                              {name}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <span className={`adm-status ${u.isActive ? 'on' : 'off'}`}>
                          {u.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>
                        {canWrite ? (
                          <div className="adm-row-actions">
                            {canUpdate && (
                              <button
                                type="button"
                                className="secondary btn-compact"
                                onClick={() => openEdit(u)}
                              >
                                Edit
                              </button>
                            )}
                            {canUpdate && (
                              <button
                                type="button"
                                className="secondary btn-compact"
                                disabled={busyId === u._id}
                                onClick={() => toggleActive(u)}
                              >
                                {u.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                className="danger btn-compact"
                                disabled={busyId === u._id}
                                onClick={() => deleteUser(u)}
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="muted">View only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="adm-pagination">
          <button
            type="button"
            className="secondary btn-compact"
            disabled={pageSafe <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span className="muted">
            Page {pageSafe} of {totalPages}
          </span>
          <button
            type="button"
            className="secondary btn-compact"
            disabled={pageSafe >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </button>
        </div>
      </section>

      <AdminModal
        open={mode !== 'closed'}
        title={mode === 'create' ? 'Create user' : 'Edit user'}
        description={
          mode === 'create'
            ? 'Add a teammate and assign roles.'
            : 'Update profile, mobile (WhatsApp), roles, password, or status.'
        }
        onClose={closeModal}
      >
        <form className="stack" onSubmit={saveUser}>
          <div className="adm-form-grid">
            <label className="field">
              <span>Name</span>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label className="field">
              <span>Email</span>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label className="field">
              <span>Mobile (WhatsApp)</span>
              <PhoneInput
                mobileOnly
                value={form.phone}
                onChange={(phone) => setForm({ ...form, phone })}
                placeholder="(555) 123-4567"
                aria-label="US mobile for WhatsApp"
              />
            </label>
            <label className="field">
              <span>{mode === 'create' ? 'Password' : 'New password (optional)'}</span>
              <input
                type="password"
                minLength={mode === 'create' ? 8 : undefined}
                required={mode === 'create'}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={mode === 'edit' ? 'Leave blank to keep current' : ''}
              />
            </label>
            <label className="check-field">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              <span>Active account</span>
            </label>
            <label className="field adm-span-2">
              <span>Roles</span>
              <RoleMultiSelect
                options={roles.map((r) => ({ id: r._id, name: r.name, key: r.key }))}
                value={form.roleIds}
                onChange={(roleIds) => setForm({ ...form, roleIds })}
              />
            </label>
            <label className="field adm-span-2">
              <span>Manager (optional)</span>
              <select
                value={form.managerId}
                onChange={(e) => setForm({ ...form, managerId: e.target.value })}
                aria-label="Manager"
              >
                <option value="">None</option>
                {users
                  .filter((u) => !editing || u._id !== editing._id)
                  .map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
              </select>
            </label>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="adm-actions adm-actions-row">
            <button type="submit" className="btn-compact" disabled={saving}>
              {saving ? 'Saving…' : mode === 'create' ? 'Create user' : 'Save changes'}
            </button>
            {mode === 'edit' && editing && canDelete && (
              <button
                type="button"
                className="danger btn-compact"
                disabled={saving || busyId === editing._id}
                onClick={() => deleteUser(editing)}
              >
                Delete user
              </button>
            )}
          </div>
        </form>
      </AdminModal>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { AdminTabs } from '../components/admin/AdminTabs';
import { RolesPanel } from '../components/admin/RolesPanel';
import { UsersPanel } from '../components/admin/UsersPanel';
import { CustomerEmailsPanel } from '../components/admin/CustomerEmailsPanel';
import { SalesTaxPanel } from '../components/admin/SalesTaxPanel';
import { ForbiddenPage } from '../permissions';

type TabId = 'users' | 'roles' | 'emails' | 'tax';

export function AdminPage() {
  const { user } = useAuth();
  const canUsers = can(user, 'users:read', 'users:manage');
  const canRoles = can(user, 'roles:read', 'roles:manage');
  const canSettings = can(user, 'integrations:manage');

  const visibleTabs = useMemo(() => {
    const tabs: { id: TabId; label: string }[] = [];
    if (canUsers) tabs.push({ id: 'users', label: 'Users' });
    if (canRoles) tabs.push({ id: 'roles', label: 'Roles' });
    if (canSettings) tabs.push({ id: 'emails', label: 'Customer emails' });
    if (canSettings) tabs.push({ id: 'tax', label: 'Sales tax' });
    return tabs;
  }, [canUsers, canRoles, canSettings]);

  const [tab, setTab] = useState<TabId>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [permCatalog, setPermCatalog] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const activeTab = visibleTabs.some((t) => t.id === tab)
    ? tab
    : (visibleTabs[0]?.id ?? 'users');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const tasks: Promise<void>[] = [];
      if (canUsers) {
        tasks.push(
          api<{ data: any[] }>('/users').then((u) => {
            setUsers(u.data);
          })
        );
      }
      if (canRoles) {
        tasks.push(
          Promise.all([
            api<{ data: any[] }>('/roles'),
            api<{ data: { permissions: string[] } }>('/roles/catalog/permissions'),
          ]).then(([r, p]) => {
            setRoles(r.data);
            setPermCatalog(p.data.permissions);
          })
        );
      }
      await Promise.all(tasks);
    } finally {
      setLoading(false);
    }
  }, [canUsers, canRoles]);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  const stats = useMemo(() => {
    const cards = [];
    if (canUsers) {
      const activeUsers = users.filter((u) => u.isActive).length;
      cards.push({ label: 'Users', value: users.length, hint: `${activeUsers} active` });
    }
    if (canRoles) {
      cards.push({
        label: 'Roles',
        value: roles.length,
        hint: `${permCatalog.length} permissions`,
      });
    }
    return cards;
  }, [canUsers, canRoles, users, roles, permCatalog]);

  if (!visibleTabs.length) {
    return <ForbiddenPage message="Your role does not include permission to manage admin settings." />;
  }

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Workspace</p>
          <h1 className="adm-title">Admin</h1>
          <p className="adm-sub">Manage people, access roles, customer emails and sales tax.</p>
        </div>
        <div className="adm-header-actions">
          <button
            type="button"
            className="secondary btn-compact"
            onClick={() => load()}
            disabled={loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      {stats.length > 0 && <AdminStatCards stats={stats} />}

      <AdminTabs
        value={activeTab}
        onChange={(id) => setTab(id as TabId)}
        tabs={visibleTabs.map((t) => ({
          id: t.id,
          label: t.label,
          count: t.id === 'users' ? users.length : t.id === 'roles' ? roles.length : undefined,
        }))}
      />

      <div className="adm-tab-panel" role="tabpanel">
        {activeTab === 'users' && canUsers && (
          <UsersPanel
            users={users}
            roles={roles}
            loading={loading}
            canCreate={can(user, 'users:manage', 'users:create')}
            canUpdate={can(user, 'users:manage', 'users:update')}
            canDelete={can(user, 'users:manage', 'users:delete')}
            onChanged={load}
          />
        )}
        {activeTab === 'roles' && canRoles && (
          <RolesPanel
            roles={roles}
            permCatalog={permCatalog}
            loading={loading}
            canCreate={can(user, 'roles:manage', 'roles:create')}
            canUpdate={can(user, 'roles:manage', 'roles:update')}
            canDelete={can(user, 'roles:manage', 'roles:delete')}
            onChanged={load}
          />
        )}
        {activeTab === 'emails' && canSettings && <CustomerEmailsPanel canManage={canSettings} />}
        {activeTab === 'tax' && canSettings && <SalesTaxPanel canManage={canSettings} />}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { LEAD_SOURCES, LEAD_STAGES } from '@dropv-ops/shared';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { AdminTabs } from '../components/admin/AdminTabs';
import { RoleMultiSelect } from '../components/admin/RoleMultiSelect';
import { toast } from '../components/Toast';
import { LeadsBoard } from '../components/leads/LeadsBoard';
import { LeadsTable } from '../components/leads/LeadsTable';
import { NewLeadModal } from '../components/leads/NewLeadModal';
import {
  isOpenStage,
  LeadRow,
  sourceLabel,
  stageLabel,
} from '../components/leads/types';

const PAGE_SIZE = 10;
type ViewId = 'board' | 'list';

export function LeadsPage() {
  const { user } = useAuth();
  const canCreateLead = can(user, 'leads:create');
  const canUpdateLead = can(user, 'leads:update', 'leads:update_own');
  const [items, setItems] = useState<LeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewId>('board');
  const [showNew, setShowNew] = useState(false);
  const [query, setQuery] = useState('');
  const [stages, setStages] = useState<string[]>([]);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [movingId, setMovingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: LeadRow[] }>('/leads');
      setItems(res.data);
    } catch (e: any) {
      toast.error(e.message || 'Failed to load leads');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  const owners = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of items) {
      if (l.ownerId?._id && l.ownerId.name) {
        map.set(l.ownerId._id, l.ownerId.name);
      }
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [items]);

  const stageOptions = useMemo(
    () => LEAD_STAGES.map((s) => ({ id: s, name: stageLabel(s), key: s })),
    []
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((l) => {
      if (stages.length && !stages.includes(l.stage)) return false;
      if (sourceFilter !== 'all' && l.source !== sourceFilter) return false;
      if (ownerFilter === 'unassigned' && l.ownerId?._id) return false;
      if (ownerFilter !== 'all' && ownerFilter !== 'unassigned') {
        if (l.ownerId?._id !== ownerFilter) return false;
      }
      if (!q) return true;
      const hay = [
        l.name,
        l.email,
        l.phone,
        l.stage,
        l.source,
        l.ownerId?.name,
        l.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, query, stages, sourceFilter, ownerFilter]);

  const byStage = useMemo(() => {
    const map: Record<string, LeadRow[]> = {};
    for (const s of LEAD_STAGES) map[s] = [];
    for (const item of filtered) (map[item.stage] ||= []).push(item);
    return map;
  }, [filtered]);

  const boardColumns = useMemo(
    () => LEAD_STAGES.map((stage) => ({ stage, leads: byStage[stage] || [] })),
    [byStage]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageRows = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  const stats = useMemo(() => {
    const open = items.filter((l) => isOpenStage(l.stage)).length;
    const confirmed = items.filter((l) => l.stage === 'confirmed').length;
    const followUps = items.filter((l) => {
      if (!l.followUpAt || !isOpenStage(l.stage)) return false;
      return new Date(l.followUpAt).getTime() <= Date.now() + 7 * 86400000;
    }).length;
    const conversion = items.length ? Math.round((confirmed / items.length) * 100) : 0;
    return [
      { label: 'Total leads', value: items.length, hint: `${open} in pipeline` },
      { label: 'Open pipeline', value: open, hint: 'New → follow-up' },
      { label: 'Confirmed', value: confirmed, hint: `${conversion}% conversion` },
      { label: 'Follow-ups', value: followUps, hint: 'Due within 7 days' },
    ];
  }, [items]);

  function resetFilters() {
    setQuery('');
    setStages([]);
    setSourceFilter('all');
    setOwnerFilter('all');
    setPage(1);
  }

  async function moveLeadStage(leadId: string, stage: string) {
    if (movingId || stage === 'confirmed') return;
    const previous = items;
    setMovingId(leadId);
    setItems((curr) => curr.map((l) => (l._id === leadId ? { ...l, stage } : l)));
    try {
      await api(`/leads/${leadId}`, {
        method: 'PATCH',
        json:
          stage === 'lost'
            ? {
                stage,
                lostReason: 'Not proceeding',
                followUpAt: new Date(Date.now() + 30 * 86400000).toISOString(),
              }
            : { stage },
      });
      toast.success(`Moved to ${stageLabel(stage)}`);
    } catch (e: any) {
      setItems(previous);
      toast.error(e.message || 'Could not update lead status');
    } finally {
      setMovingId(null);
    }
  }

  return (
    <div className="leads-page admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Sales</p>
          <h1 className="adm-title">Leads</h1>
          <p className="adm-sub">Capture, qualify, and convert — board or list.</p>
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
          {canCreateLead && (
            <button type="button" className="btn-compact" onClick={() => setShowNew(true)}>
              New lead
            </button>
          )}
        </div>
      </header>

      <AdminStatCards stats={stats} />

      <AdminTabs
        value={view}
        onChange={(id) => setView(id as ViewId)}
        ariaLabel="Leads views"
        tabs={[
          { id: 'board', label: 'Board', count: filtered.length },
          { id: 'list', label: 'List', count: filtered.length },
        ]}
      />

      <section className="adm-card leads-filters">
        <div className="adm-toolbar leads-toolbar">
          <input
            className="adm-search"
            placeholder="Search name, email, owner…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            aria-label="Search leads"
          />
          <div className="leads-stage-filter" aria-label="Filter by stages">
            <RoleMultiSelect
              options={stageOptions}
              value={stages}
              onChange={(ids) => {
                setStages(ids);
                setPage(1);
              }}
              placeholder="Filter stages…"
              emptyMessage="No stages found"
            />
          </div>
          <select
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by source"
          >
            <option value="all">All sources</option>
            {LEAD_SOURCES.map((s) => (
              <option key={s} value={s}>
                {sourceLabel(s)}
              </option>
            ))}
          </select>
          <select
            value={ownerFilter}
            onChange={(e) => {
              setOwnerFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by owner"
          >
            <option value="all">All owners</option>
            <option value="unassigned">Unassigned</option>
            {owners.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <button type="button" className="secondary btn-compact" onClick={resetFilters}>
            Clear
          </button>
        </div>
        <p className="leads-filter-hint muted">
          Showing {filtered.length} of {items.length} leads
          {stages.length ? ` · ${stages.map(stageLabel).join(', ')}` : ''}
          {sourceFilter !== 'all' ? ` · ${sourceLabel(sourceFilter)}` : ''}
        </p>
      </section>

      <div className="adm-tab-panel" role="tabpanel">
        {view === 'board' ? (
          <LeadsBoard
            columns={boardColumns}
            loading={loading}
            canUpdate={canUpdateLead}
            onStageChange={moveLeadStage}
          />
        ) : (
          <LeadsTable
            leads={pageRows}
            loading={loading}
            page={pageSafe}
            totalPages={totalPages}
            onPageChange={setPage}
          />
        )}
      </div>

      {canCreateLead && (
        <NewLeadModal open={showNew} onClose={() => setShowNew(false)} onCreated={load} />
      )}
    </div>
  );
}

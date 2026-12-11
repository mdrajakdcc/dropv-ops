import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { AdminTabs } from '../components/admin/AdminTabs';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';
import { toast } from '../components/Toast';
import { useRalCatalog } from '../hooks/useRalCatalog';
import { formatRalLabel, type RalCatalogItem } from '../lib/ral';
import { ForbiddenPage } from '../permissions';
import { statusLabel } from '../components/jobs/types';
import { US_STATES } from '@dropv-ops/shared';

/** Prefer job inventory name, else RAL catalog name. */
function colorDisplay(
  code: string | null | undefined,
  inventoryName: string | null | undefined,
  catalog: RalCatalogItem[]
): { code: string; name: string | null; label: string } {
  const raw = String(code || '').trim() || '—';
  const fromJob = inventoryName?.trim() || null;
  if (fromJob) {
    return { code: raw, name: fromJob, label: `${raw} — ${fromJob}` };
  }
  const fromCatalog = formatRalLabel(raw, catalog);
  if (fromCatalog.includes(' — ')) {
    const name = fromCatalog.split(' — ').slice(1).join(' — ').trim() || null;
    return { code: raw, name, label: fromCatalog };
  }
  return { code: raw, name: null, label: raw };
}

type GroupId = 'allocation' | 'customer' | 'boxType' | 'boxColor' | 'typeColor';

const GROUP_LABELS: Record<GroupId, string> = {
  allocation: 'Allocations',
  customer: 'By customer',
  boxType: 'By box type',
  boxColor: 'By color',
  typeColor: 'Type + color',
};

type ReportCustomer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  addressLine: string | null;
  type: string | null;
  companyName: string | null;
};

type ReportRow = {
  jobId: string;
  jobNumber: string;
  status: string;
  boxTypeCode: string;
  boxColorRal: string;
  doorColorRal: string;
  paintType: string;
  inventoryColorName: string | null;
  amount: number | null;
  createdAt: string | null;
  customer: ReportCustomer | null;
};

type ReportData = {
  rows: ReportRow[];
  summaries: {
    totals: {
      boxes: number;
      customers: number;
      boxTypes: number;
      boxColors: number;
      typeColorCombos: number;
    };
    byBoxType: Array<{ key: string; boxes: number; customers: number }>;
    byBoxColor: Array<{
      key: string;
      boxes: number;
      customers: number;
      colorName: string | null;
    }>;
    byTypeColor: Array<{
      boxTypeCode: string;
      boxColorRal: string;
      boxes: number;
      customers: number;
      colorName: string | null;
    }>;
    byCustomer: Array<{
      customerId: string | null;
      name: string;
      email: string | null;
      phone: string | null;
      city: string | null;
      state: string | null;
      boxes: number;
      boxTypes: number;
      boxColors: number;
      types: string[];
      colors: string[];
      allocations: Array<{
        jobId: string;
        jobNumber: string;
        status: string;
        boxTypeCode: string;
        boxColorRal: string;
        doorColorRal: string;
        paintType: string;
      }>;
    }>;
  };
  facets: {
    boxTypes: string[];
    boxColors: string[];
    doorColors: string[];
    paintTypes: string[];
    statuses: string[];
    customers: Array<{ id: string; name: string }>;
  };
};

const PAGE_SIZE = 15;

function reportSearchParams(filters: {
  query: string;
  customerId: string;
  boxTypeCode: string;
  boxColorRal: string;
  paintType: string;
  status: string;
  usState: string;
}) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set('q', filters.query.trim());
  if (filters.customerId !== 'all') params.set('customerId', filters.customerId);
  if (filters.boxTypeCode !== 'all') params.set('boxTypeCode', filters.boxTypeCode);
  if (filters.boxColorRal !== 'all') params.set('boxColorRal', filters.boxColorRal);
  if (filters.paintType !== 'all') params.set('paintType', filters.paintType);
  if (filters.status !== 'all') params.set('status', filters.status);
  if (filters.usState !== 'all') params.set('state', filters.usState);
  return params;
}

export function ReportsPage() {
  const { user } = useAuth();
  const canRead = can(user, 'dashboard:read', 'jobs:read', 'jobs:export');
  const canExport = can(user, 'dashboard:export', 'jobs:export');
  const { ralCatalog } = useRalCatalog();

  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [groupBy, setGroupBy] = useState<GroupId>('allocation');
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [customerId, setCustomerId] = useState('all');
  const [boxTypeCode, setBoxTypeCode] = useState('all');
  const [boxColorRal, setBoxColorRal] = useState('all');
  const [paintType, setPaintType] = useState('all');
  const [status, setStatus] = useState('all');
  const [usState, setUsState] = useState('all');
  const [sortKey, setSortKey] = useState('customer');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setQuery(queryInput), 300);
    return () => window.clearTimeout(t);
  }, [queryInput]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = reportSearchParams({
        query,
        customerId,
        boxTypeCode,
        boxColorRal,
        paintType,
        status,
        usState,
      });
      params.set('groupBy', groupBy);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await api<{ data: ReportData }>(`/reports/customer-products${qs}`);
      setData(res.data);
    } catch (err: any) {
      toast.error(err.message || 'Could not load report');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [query, customerId, boxTypeCode, boxColorRal, paintType, status, usState, groupBy]);

  useEffect(() => {
    if (canRead) load().catch(console.error);
  }, [canRead, load]);

  useEffect(() => {
    setPage(1);
  }, [query, customerId, boxTypeCode, boxColorRal, paintType, status, usState, groupBy, sortKey, sortDir]);

  const sortedRows = useMemo(() => {
    const rows = [...(data?.rows || [])];
    const dir = sortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const av =
        sortKey === 'customer'
          ? a.customer?.name || ''
          : sortKey === 'boxType'
            ? a.boxTypeCode
            : sortKey === 'boxColor'
              ? a.boxColorRal
              : sortKey === 'job'
                ? a.jobNumber
                : sortKey === 'status'
                  ? a.status
                  : a.createdAt || '';
      const bv =
        sortKey === 'customer'
          ? b.customer?.name || ''
          : sortKey === 'boxType'
            ? b.boxTypeCode
            : sortKey === 'boxColor'
              ? b.boxColorRal
              : sortKey === 'job'
                ? b.jobNumber
                : sortKey === 'status'
                  ? b.status
                  : b.createdAt || '';
      return String(av).localeCompare(String(bv)) * dir;
    });
    return rows;
  }, [data?.rows, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageRows = sortedRows.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  const stats = useMemo(() => {
    const t = data?.summaries.totals;
    if (!t) return [];
    return [
      { label: 'Boxes / jobs', value: t.boxes, hint: '1 job = 1 box' },
      { label: 'Customers', value: t.customers, hint: 'With at least one box' },
      { label: 'Box types', value: t.boxTypes, hint: 'Distinct products' },
      { label: 'Box colors', value: t.boxColors, hint: 'Distinct RAL codes' },
      { label: 'Type + color', value: t.typeColorCombos, hint: 'Distinct combinations' },
    ];
  }, [data?.summaries.totals]);

  const hasFilters =
    query.trim() !== '' ||
    customerId !== 'all' ||
    boxTypeCode !== 'all' ||
    boxColorRal !== 'all' ||
    paintType !== 'all' ||
    status !== 'all' ||
    usState !== 'all';

  function resetFilters() {
    setQueryInput('');
    setQuery('');
    setCustomerId('all');
    setBoxTypeCode('all');
    setBoxColorRal('all');
    setPaintType('all');
    setStatus('all');
    setUsState('all');
    setPage(1);
  }

  function toggleSort(key: string) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  useEffect(() => {
    if (!exportOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (!exportRef.current?.contains(event.target as Node)) setExportOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setExportOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [exportOpen]);

  function exportReport(format: 'csv' | 'xlsx') {
    if (!canExport || exporting) return;
    setExportOpen(false);
    const params = reportSearchParams({
      query,
      customerId,
      boxTypeCode,
      boxColorRal,
      paintType,
      status,
      usState,
    });
    const path = format === 'xlsx' ? 'customer-products.xlsx' : 'customer-products.csv';
    const filename =
      format === 'xlsx' ? 'customer-product-report.xlsx' : 'customer-product-report.csv';
    const label = format === 'xlsx' ? 'Excel' : 'CSV';
    const t = localStorage.getItem('dropv_ops_token');
    setExporting(true);
    fetch(`/api/v1/reports/${path}?${params.toString()}`, {
      headers: t ? { Authorization: `Bearer ${t}` } : {},
    })
      .then(async (r) => {
        if (!r.ok) throw new Error('Export failed');
        return r.blob();
      })
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(hasFilters ? `${label} downloaded (filtered)` : `${label} downloaded`);
      })
      .catch((err) => toast.error(err.message || 'Export failed'))
      .finally(() => setExporting(false));
  }

  if (!canRead) return <ForbiddenPage />;

  return (
    <div className="admin-page reports-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Reports</p>
          <h1 className="adm-title">Customer & Product</h1>
          <p className="adm-sub">
            See which customers have which boxes — by type, color, and allocation.
          </p>
        </div>
        <div className="adm-header-actions">
          <button type="button" className="secondary btn-compact" onClick={() => load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {canExport && (
            <div className="reports-export" ref={exportRef}>
              <button
                type="button"
                className="btn-compact"
                onClick={() => setExportOpen((open) => !open)}
                disabled={loading || exporting}
                aria-expanded={exportOpen}
                aria-haspopup="menu"
              >
                {exporting ? 'Exporting…' : 'Export'}
              </button>
              {exportOpen && (
                <div className="reports-export-menu" role="menu">
                  <p className="reports-export-hint">{hasFilters ? 'Filtered rows' : 'All rows'}</p>
                  <button type="button" role="menuitem" onClick={() => exportReport('csv')}>
                    CSV
                  </button>
                  <button type="button" role="menuitem" onClick={() => exportReport('xlsx')}>
                    Excel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <AdminStatCards stats={stats} />

      <AdminTabs
        value={groupBy}
        onChange={(id) => setGroupBy(id as GroupId)}
        tabs={[
          { id: 'allocation', label: 'Allocations' },
          { id: 'customer', label: 'By customer' },
          { id: 'boxType', label: 'By box type' },
          { id: 'boxColor', label: 'By color' },
          { id: 'typeColor', label: 'Type + color' },
        ]}
      />

      <section className="adm-card jobs-filters">
        <div className="adm-toolbar">
          <input
            className="adm-search"
            placeholder="Search customer, job #, type, color…"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            aria-label="Search report"
          />
          <select
            value={usState}
            onChange={(e) => setUsState(e.target.value)}
            aria-label="Filter by location"
          >
            <option value="all">All states</option>
            {US_STATES.map((st) => (
              <option key={st.code} value={st.code}>
                {st.name}
              </option>
            ))}
          </select>
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            aria-label="Filter by customer"
          >
            <option value="all">All customers</option>
            {(data?.facets.customers || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={boxTypeCode}
            onChange={(e) => setBoxTypeCode(e.target.value)}
            aria-label="Filter by box type"
          >
            <option value="all">All box types</option>
            {(data?.facets.boxTypes || []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={boxColorRal}
            onChange={(e) => setBoxColorRal(e.target.value)}
            aria-label="Filter by box color"
          >
            <option value="all">All box colors</option>
            {(data?.facets.boxColors || []).map((c) => (
              <option key={c} value={c}>
                {colorDisplay(c, null, ralCatalog).label}
              </option>
            ))}
          </select>
          <select
            value={paintType}
            onChange={(e) => setPaintType(e.target.value)}
            aria-label="Filter by paint"
          >
            <option value="all">All paint</option>
            {(data?.facets.paintTypes || []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="all">All statuses</option>
            {(data?.facets.statuses || []).map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
          {hasFilters && (
            <button type="button" className="secondary btn-compact" onClick={resetFilters}>
              Clear filters
            </button>
          )}
        </div>
        <div className="reports-filter-meta" aria-live="polite">
          <span className="reports-count-pill">
            <strong>{sortedRows.length}</strong>
            <span>allocation{sortedRows.length === 1 ? '' : 's'}</span>
          </span>
          {hasFilters ? <span className="reports-meta-chip">Filtered</span> : null}
          <span className="reports-meta-sep" aria-hidden="true" />
          <span className="reports-meta-view">
            Viewing <strong>{GROUP_LABELS[groupBy]}</strong>
          </span>
        </div>
      </section>

      <div className="adm-tab-panel" role="tabpanel">
        {loading ? (
          <div className="adm-card">
            <SkeletonRows rows={8} cols={6} />
          </div>
        ) : !data || sortedRows.length === 0 ? (
          <div className="adm-card">
            <EmptyState
              title="No allocations found"
              body="Try clearing filters, or create jobs with box type and color assigned."
            />
          </div>
        ) : groupBy === 'allocation' ? (
          <AllocationTable
            rows={pageRows}
            page={pageSafe}
            pageSize={PAGE_SIZE}
            totalPages={totalPages}
            onPageChange={setPage}
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={toggleSort}
            ralCatalog={ralCatalog}
          />
        ) : groupBy === 'customer' ? (
          <CustomerGroups groups={data.summaries.byCustomer} ralCatalog={ralCatalog} />
        ) : groupBy === 'boxType' ? (
          <SummaryTable
            title="Box type"
            rows={data.summaries.byBoxType.map((r) => ({
              key: r.key,
              label: r.key,
              boxes: r.boxes,
              customers: r.customers,
            }))}
            onPick={(key) => {
              setBoxTypeCode(key);
              setGroupBy('allocation');
            }}
          />
        ) : groupBy === 'boxColor' ? (
          <SummaryTable
            title="Box color"
            rows={data.summaries.byBoxColor.map((r) => ({
              key: r.key,
              label: colorDisplay(r.key, r.colorName, ralCatalog).label,
              boxes: r.boxes,
              customers: r.customers,
            }))}
            onPick={(key) => {
              setBoxColorRal(key);
              setGroupBy('allocation');
            }}
          />
        ) : (
          <TypeColorTable
            rows={data.summaries.byTypeColor}
            ralCatalog={ralCatalog}
            onPick={(type, color) => {
              setBoxTypeCode(type);
              setBoxColorRal(color);
              setGroupBy('allocation');
            }}
          />
        )}
      </div>
    </div>
  );
}

function SortBtn({
  label,
  active,
  dir,
  onClick,
}: {
  label: string;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
}) {
  return (
    <button type="button" className="reports-sort-btn" onClick={onClick}>
      {label}
      {active ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}
    </button>
  );
}

function AllocationTable({
  rows,
  page,
  pageSize,
  totalPages,
  onPageChange,
  sortKey,
  sortDir,
  onSort,
  ralCatalog,
}: {
  rows: ReportRow[];
  page: number;
  pageSize: number;
  totalPages: number;
  onPageChange: (p: number) => void;
  sortKey: string;
  sortDir: 'asc' | 'desc';
  onSort: (k: string) => void;
  ralCatalog: RalCatalogItem[];
}) {
  const start = (page - 1) * pageSize;
  return (
    <section className="adm-card">
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th className="reports-sno">#</th>
              <th>
                <SortBtn label="Customer" active={sortKey === 'customer'} dir={sortDir} onClick={() => onSort('customer')} />
              </th>
              <th>
                <SortBtn label="Job" active={sortKey === 'job'} dir={sortDir} onClick={() => onSort('job')} />
              </th>
              <th>
                <SortBtn label="Box type" active={sortKey === 'boxType'} dir={sortDir} onClick={() => onSort('boxType')} />
              </th>
              <th>
                <SortBtn label="Box color" active={sortKey === 'boxColor'} dir={sortDir} onClick={() => onSort('boxColor')} />
              </th>
              <th>Door / paint</th>
              <th>
                <SortBtn label="Status" active={sortKey === 'status'} dir={sortDir} onClick={() => onSort('status')} />
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const boxColor = colorDisplay(r.boxColorRal, r.inventoryColorName, ralCatalog);
              const doorColor = colorDisplay(r.doorColorRal, null, ralCatalog);
              return (
              <tr key={r.jobId}>
                <td className="reports-sno">{start + i + 1}</td>
                <td>
                  <div className="adm-user-cell-meta">
                    <strong>{r.customer?.name || '—'}</strong>
                    <span>
                      {[r.customer?.city, r.customer?.state].filter(Boolean).join(' · ') ||
                        r.customer?.phone ||
                        r.customer?.email ||
                        '—'}
                    </span>
                  </div>
                </td>
                <td>
                  <Link to={`/jobs/${r.jobId}`} className="jobs-job-link">
                    {r.jobNumber}
                  </Link>
                </td>
                <td>{r.boxTypeCode}</td>
                <td>
                  <div className="adm-user-cell-meta">
                    <strong>{boxColor.code}</strong>
                    {boxColor.name ? <span>{boxColor.name}</span> : null}
                  </div>
                </td>
                <td>
                  <div className="adm-user-cell-meta">
                    <strong>{doorColor.code}</strong>
                    <span>
                      {[doorColor.name, r.paintType].filter(Boolean).join(' · ') || r.paintType}
                    </span>
                  </div>
                </td>
                <td>
                  <span className="adm-badge">{statusLabel(r.status)}</span>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="adm-pagination">
        <button
          type="button"
          className="secondary btn-compact"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <span className="muted">
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          className="secondary btn-compact"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}

function SummaryTable({
  title,
  rows,
  onPick,
}: {
  title: string;
  rows: Array<{ key: string; label: string; boxes: number; customers: number }>;
  onPick: (key: string) => void;
}) {
  return (
    <section className="adm-card">
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th className="reports-sno">#</th>
              <th>{title}</th>
              <th>Boxes</th>
              <th>Customers</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key}>
                <td className="reports-sno">{i + 1}</td>
                <td>
                  <strong>{r.label}</strong>
                </td>
                <td>{r.boxes}</td>
                <td>{r.customers}</td>
                <td>
                  <button type="button" className="secondary btn-compact" onClick={() => onPick(r.key)}>
                    View allocations
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TypeColorTable({
  rows,
  ralCatalog,
  onPick,
}: {
  rows: ReportData['summaries']['byTypeColor'];
  ralCatalog: RalCatalogItem[];
  onPick: (type: string, color: string) => void;
}) {
  return (
    <section className="adm-card">
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th className="reports-sno">#</th>
              <th>Box type</th>
              <th>Box color</th>
              <th>Boxes</th>
              <th>Customers</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const color = colorDisplay(r.boxColorRal, r.colorName, ralCatalog);
              return (
              <tr key={`${r.boxTypeCode}-${r.boxColorRal}`}>
                <td className="reports-sno">{i + 1}</td>
                <td>
                  <strong>{r.boxTypeCode}</strong>
                </td>
                <td>
                  <div className="adm-user-cell-meta">
                    <strong>{color.code}</strong>
                    {color.name ? <span>{color.name}</span> : null}
                  </div>
                </td>
                <td>{r.boxes}</td>
                <td>{r.customers}</td>
                <td>
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() => onPick(r.boxTypeCode, r.boxColorRal)}
                  >
                    View allocations
                  </button>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CustomerGroups({
  groups,
  ralCatalog,
}: {
  groups: ReportData['summaries']['byCustomer'];
  ralCatalog: RalCatalogItem[];
}) {
  return (
    <div className="reports-customer-groups">
      {groups.map((g) => (
        <section key={g.customerId || g.name} className="adm-card">
          <div className="home-section-head">
            <div>
              <h2>{g.name}</h2>
              <p>
                {[g.city, g.state, g.phone, g.email].filter(Boolean).join(' · ') || 'No contact details'}
              </p>
            </div>
            <span className="home-section-count">
              {g.boxes} box{g.boxes === 1 ? '' : 'es'}
            </span>
          </div>
          <p className="muted" style={{ marginBottom: '0.75rem' }}>
            {g.boxTypes} type{g.boxTypes === 1 ? '' : 's'} · {g.boxColors} color
            {g.boxColors === 1 ? '' : 's'}
            {g.types.length ? ` · ${g.types.join(', ')}` : ''}
          </p>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th className="reports-sno">#</th>
                  <th>Job</th>
                  <th>Box type</th>
                  <th>Color</th>
                  <th>Door / paint</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {g.allocations.map((a, i) => {
                  const boxColor = colorDisplay(a.boxColorRal, null, ralCatalog);
                  const doorColor = colorDisplay(a.doorColorRal, null, ralCatalog);
                  return (
                  <tr key={a.jobId}>
                    <td className="reports-sno">{i + 1}</td>
                    <td>
                      <Link to={`/jobs/${a.jobId}`} className="jobs-job-link">
                        {a.jobNumber}
                      </Link>
                    </td>
                    <td>{a.boxTypeCode}</td>
                    <td>
                      <div className="adm-user-cell-meta">
                        <strong>{boxColor.code}</strong>
                        {boxColor.name ? <span>{boxColor.name}</span> : null}
                      </div>
                    </td>
                    <td>
                      {[doorColor.label, a.paintType].filter(Boolean).join(' · ')}
                    </td>
                    <td>
                      <span className="adm-badge">{statusLabel(a.status)}</span>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

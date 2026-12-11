import { findUsState } from '@dropv-ops/shared';
import { Router, Request, Response } from 'express';
import ExcelJS from 'exceljs';
import { Job } from '../Jobs/job.model';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { hasPermission, requirePermission } from '../../core/middlewares/requirePermission';

const router = Router();
router.use(jwtBearerAuth());

function canSeeAllJobs(req: Request) {
  return hasPermission(req, 'jobs:read', 'jobs:assign', 'jobs:approve', 'jobs:update');
}

function jobVisibilityFilter(req: Request) {
  if (canSeeAllJobs(req)) return {};
  return {
    $or: [
      { engineerId: req.user.id },
      { labourIds: req.user.id },
      { salesOwnerId: req.user.id },
      { createdBy: req.user.id },
      { softwareAssigneeId: req.user.id },
      { softwareAssemblyAssigneeId: req.user.id },
      { fieldEngineerId: req.user.id },
      { paintAssigneeId: req.user.id },
    ],
  };
}

type ReportRow = {
  jobId: string;
  jobNumber: string;
  status: string;
  boxTypeCode: string;
  boxColorRal: string;
  doorColorRal: string;
  paintType: string;
  inventoryColorName: string | null;
  inventoryProductTypeId: string | null;
  amount: number | null;
  createdAt: string | null;
  customer: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    city: string | null;
    state: string | null;
    addressLine: string | null;
    type: string | null;
    companyName: string | null;
  } | null;
};

function mapRow(j: any): ReportRow {
  const c = j.customerId;
  return {
    jobId: String(j._id),
    jobNumber: j.jobNumber,
    status: j.status,
    boxTypeCode: j.boxTypeCode || '—',
    boxColorRal: j.boxColorRal || '—',
    doorColorRal: j.doorColorRal || '—',
    paintType: j.paintType || '—',
    inventoryColorName: j.inventoryColorName || null,
    inventoryProductTypeId: j.inventoryProductTypeId || null,
    amount: j.amount ?? null,
    createdAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
    customer: c
      ? {
          id: String(c._id),
          name: c.name || 'Unknown',
          email: c.email || null,
          phone: c.phone || null,
          city: c.city || null,
          state: c.state || null,
          addressLine: c.addressLine || null,
          type: c.type || null,
          companyName: c.companyName || null,
        }
      : null,
  };
}

function uniqueCustomerCount(rows: ReportRow[]) {
  return new Set(rows.map((r) => r.customer?.id).filter(Boolean)).size;
}

function buildSummaries(rows: ReportRow[]) {
  const byBoxTypeMap = new Map<string, ReportRow[]>();
  const byBoxColorMap = new Map<string, ReportRow[]>();
  const byTypeColorMap = new Map<string, ReportRow[]>();
  const byCustomerMap = new Map<string, ReportRow[]>();

  for (const row of rows) {
    const typeKey = row.boxTypeCode || '—';
    const colorKey = row.boxColorRal || '—';
    const typeColorKey = `${typeKey}||${colorKey}`;
    const customerKey = row.customer?.id || '__none__';

    (byBoxTypeMap.get(typeKey) || byBoxTypeMap.set(typeKey, []).get(typeKey)!).push(row);
    (byBoxColorMap.get(colorKey) || byBoxColorMap.set(colorKey, []).get(colorKey)!).push(row);
    (byTypeColorMap.get(typeColorKey) || byTypeColorMap.set(typeColorKey, []).get(typeColorKey)!).push(
      row
    );
    (byCustomerMap.get(customerKey) || byCustomerMap.set(customerKey, []).get(customerKey)!).push(
      row
    );
  }

  const byBoxType = [...byBoxTypeMap.entries()]
    .map(([key, list]) => ({
      key,
      boxes: list.length,
      customers: uniqueCustomerCount(list),
    }))
    .sort((a, b) => b.boxes - a.boxes || a.key.localeCompare(b.key));

  const byBoxColor = [...byBoxColorMap.entries()]
    .map(([key, list]) => ({
      key,
      boxes: list.length,
      customers: uniqueCustomerCount(list),
      colorName: list.find((r) => r.inventoryColorName)?.inventoryColorName || null,
    }))
    .sort((a, b) => b.boxes - a.boxes || a.key.localeCompare(b.key));

  const byTypeColor = [...byTypeColorMap.entries()]
    .map(([key, list]) => {
      const [boxTypeCode, boxColorRal] = key.split('||');
      return {
        boxTypeCode,
        boxColorRal,
        boxes: list.length,
        customers: uniqueCustomerCount(list),
        colorName: list.find((r) => r.inventoryColorName)?.inventoryColorName || null,
      };
    })
    .sort(
      (a, b) =>
        b.boxes - a.boxes ||
        a.boxTypeCode.localeCompare(b.boxTypeCode) ||
        a.boxColorRal.localeCompare(b.boxColorRal)
    );

  const byCustomer = [...byCustomerMap.entries()]
    .map(([key, list]) => {
      const customer = list[0]?.customer;
      const types = [...new Set(list.map((r) => r.boxTypeCode))];
      const colors = [...new Set(list.map((r) => r.boxColorRal))];
      return {
        customerId: key === '__none__' ? null : key,
        name: customer?.name || 'No customer',
        email: customer?.email || null,
        phone: customer?.phone || null,
        city: customer?.city || null,
        state: customer?.state || null,
        boxes: list.length,
        boxTypes: types.length,
        boxColors: colors.length,
        types,
        colors,
        allocations: list.map((r) => ({
          jobId: r.jobId,
          jobNumber: r.jobNumber,
          status: r.status,
          boxTypeCode: r.boxTypeCode,
          boxColorRal: r.boxColorRal,
          doorColorRal: r.doorColorRal,
          paintType: r.paintType,
        })),
      };
    })
    .sort((a, b) => b.boxes - a.boxes || a.name.localeCompare(b.name));

  return {
    totals: {
      boxes: rows.length,
      customers: uniqueCustomerCount(rows),
      boxTypes: byBoxType.length,
      boxColors: byBoxColor.length,
      typeColorCombos: byTypeColor.length,
    },
    byBoxType,
    byBoxColor,
    byTypeColor,
    byCustomer,
  };
}

async function loadReportRows(req: Request): Promise<ReportRow[]> {
  const filter: Record<string, unknown> = { ...jobVisibilityFilter(req) };
  if (req.query.customerId) filter.customerId = String(req.query.customerId);
  if (req.query.boxTypeCode) filter.boxTypeCode = String(req.query.boxTypeCode);
  if (req.query.boxColorRal) filter.boxColorRal = String(req.query.boxColorRal);
  if (req.query.doorColorRal) filter.doorColorRal = String(req.query.doorColorRal);
  if (req.query.paintType) filter.paintType = String(req.query.paintType);
  if (req.query.status) filter.status = String(req.query.status);

  const jobs = await Job.find(filter)
    .populate('customerId', 'name email phone city state addressLine type companyName')
    .sort({ updatedAt: -1 })
    .lean();

  let rows = jobs.map(mapRow);

  const q = String(req.query.q || '')
    .trim()
    .toLowerCase();
  if (q) {
    rows = rows.filter((r) => {
      const hay = [
        r.jobNumber,
        r.status,
        r.boxTypeCode,
        r.boxColorRal,
        r.doorColorRal,
        r.paintType,
        r.inventoryColorName,
        r.customer?.name,
        r.customer?.email,
        r.customer?.phone,
        r.customer?.city,
        r.customer?.state,
        r.customer?.addressLine,
        r.customer?.companyName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  // US state filter (2-letter code or full name)
  const stateFilter = findUsState(String(req.query.state || '').trim())?.code;
  if (stateFilter) {
    rows = rows.filter((r) => findUsState(r.customer?.state)?.code === stateFilter);
  }

  return rows;
}

router.get(
  '/customer-products',
  requirePermission('dashboard:read', 'jobs:read', 'jobs:export'),
  asyncHandler(async (req: Request, res: Response) => {
    const rows = await loadReportRows(req);
    const summaries = buildSummaries(rows);

    const facets = {
      boxTypes: [...new Set(rows.map((r) => r.boxTypeCode).filter(Boolean))].sort(),
      boxColors: [...new Set(rows.map((r) => r.boxColorRal).filter(Boolean))].sort(),
      doorColors: [...new Set(rows.map((r) => r.doorColorRal).filter(Boolean))].sort(),
      paintTypes: [...new Set(rows.map((r) => r.paintType).filter(Boolean))].sort(),
      statuses: [...new Set(rows.map((r) => r.status).filter(Boolean))].sort(),
      customers: [
        ...new Map(
          rows
            .filter((r) => r.customer?.id)
            .map((r) => [r.customer!.id, { id: r.customer!.id, name: r.customer!.name }])
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name)),
    };

    res.json({
      success: true,
      data: {
        rows,
        summaries,
        facets,
        groupBy: String(req.query.groupBy || 'allocation'),
      },
    });
  })
);

const EXPORT_COLUMNS: Array<{ header: string; key: string; width: number }> = [
  { header: 'Job number', key: 'jobNumber', width: 16 },
  { header: 'Status', key: 'status', width: 18 },
  { header: 'Customer', key: 'customerName', width: 28 },
  { header: 'Email', key: 'customerEmail', width: 28 },
  { header: 'Phone', key: 'customerPhone', width: 18 },
  { header: 'City', key: 'city', width: 16 },
  { header: 'State', key: 'state', width: 18 },
  { header: 'Box type', key: 'boxTypeCode', width: 16 },
  { header: 'Box color', key: 'boxColorRal', width: 14 },
  { header: 'Door color', key: 'doorColorRal', width: 14 },
  { header: 'Paint', key: 'paintType', width: 14 },
  { header: 'Color name', key: 'inventoryColorName', width: 22 },
  { header: 'Amount', key: 'amount', width: 12 },
  { header: 'Created', key: 'createdAt', width: 24 },
];

function exportRecord(r: ReportRow): Record<string, string | number> {
  return {
    jobNumber: r.jobNumber,
    status: r.status,
    customerName: r.customer?.name || '',
    customerEmail: r.customer?.email || '',
    customerPhone: r.customer?.phone || '',
    city: r.customer?.city || '',
    state: r.customer?.state || '',
    boxTypeCode: r.boxTypeCode,
    boxColorRal: r.boxColorRal,
    doorColorRal: r.doorColorRal,
    paintType: r.paintType,
    inventoryColorName: r.inventoryColorName || '',
    amount: r.amount ?? '',
    createdAt: r.createdAt || '',
  };
}

router.get(
  '/customer-products.csv',
  requirePermission('dashboard:export', 'jobs:export'),
  asyncHandler(async (req: Request, res: Response) => {
    const rows = await loadReportRows(req);
    const lines = [EXPORT_COLUMNS.map((c) => c.header).join(',')];
    for (const r of rows) {
      const record = exportRecord(r);
      const vals = EXPORT_COLUMNS.map((c) => `"${String(record[c.key] ?? '').replace(/"/g, '""')}"`);
      lines.push(vals.join(','));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="customer-product-report.csv"'
    );
    res.send(lines.join('\n'));
  })
);

router.get(
  '/customer-products.xlsx',
  requirePermission('dashboard:export', 'jobs:export'),
  asyncHandler(async (req: Request, res: Response) => {
    const rows = await loadReportRows(req);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'dropV Ops';
    const sheet = workbook.addWorksheet('Allocations');
    sheet.columns = EXPORT_COLUMNS.map((c) => ({
      header: c.header,
      key: c.key,
      width: c.width,
    }));
    for (const r of rows) sheet.addRow(exportRecord(r));
    const header = sheet.getRow(1);
    header.font = { bold: true };
    header.alignment = { vertical: 'middle' };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: EXPORT_COLUMNS.length },
    };
    const amountCol = sheet.getColumn('amount');
    amountCol.numFmt = '#,##0.00';

    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="customer-product-report.xlsx"'
    );
    res.send(Buffer.from(buffer));
  })
);

export default router;

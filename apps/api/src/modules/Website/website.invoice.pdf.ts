import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import { BRAND } from '@dropv-ops/shared';
import type { WebsiteInvoice } from './website.invoice.service';

/** US Letter, points */
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const HEADER_H = 86;
const CONTENT_TOP = HEADER_H + 34;
const CONTENT_BOTTOM = PAGE_HEIGHT - 72;
const LEFT = 54;
const RIGHT = PAGE_WIDTH - 54;
const WIDTH = RIGHT - LEFT;

const INK = BRAND.colors.ink;
const MUTED = BRAND.colors.muted;
const ACCENT = BRAND.colors.primary;
const LINE = BRAND.colors.border;
const HEADER_BG = BRAND.colors.surface;

/**
 * Optional full-page letterhead (US Letter, 612x792 pt artwork). When present it replaces the drawn
 * header band; content still starts at CONTENT_TOP, so artwork should leave that area clear.
 */
function letterheadCandidates() {
  return [
    path.resolve(__dirname, '../../assets/letterhead.jpg'),
    path.resolve(__dirname, '../assets/letterhead.jpg'),
    path.resolve(process.cwd(), 'src/assets/letterhead.jpg'),
    path.resolve(process.cwd(), 'dist/assets/letterhead.jpg'),
    path.resolve(process.cwd(), 'assets/letterhead.jpg'),
  ];
}

let letterheadCache: Buffer | null | undefined;

export function loadLetterhead(): Buffer | null {
  if (letterheadCache !== undefined) return letterheadCache;
  for (const candidate of letterheadCandidates()) {
    if (fs.existsSync(candidate)) {
      letterheadCache = fs.readFileSync(candidate);
      return letterheadCache;
    }
  }
  letterheadCache = null;
  return null;
}

function paintHeader(doc: PDFKit.PDFDocument, image: Buffer | null, seller: WebsiteInvoice['seller']) {
  doc.save();
  if (image) {
    doc.image(image, 0, 0, { width: PAGE_WIDTH, height: PAGE_HEIGHT });
  } else {
    doc.rect(0, 0, PAGE_WIDTH, HEADER_H).fill(INK);
    doc.rect(0, HEADER_H, PAGE_WIDTH, 4).fill(ACCENT);
    doc.font('Helvetica-Bold').fontSize(26).fillColor('#ffffff').text('drop', LEFT, 28, { continued: true });
    doc.fillColor(ACCENT).text('V');
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#C9CED6')
      .text([seller.name, seller.address].filter(Boolean).join('\n'), LEFT + WIDTH * 0.45, 30, {
        width: WIDTH * 0.55,
        align: 'right',
        lineGap: 1.5,
      });
  }
  doc.restore();
  paintFooter(doc, seller);
}

function paintFooter(doc: PDFKit.PDFDocument, seller: WebsiteInvoice['seller']) {
  const y = PAGE_HEIGHT - 40;
  doc.save();
  doc.moveTo(LEFT, y - 8).lineTo(RIGHT, y - 8).strokeColor(LINE).lineWidth(0.6).stroke();
  const websiteLabel = (seller.website || '').replace(/^https?:\/\//, '');
  const col = WIDTH / 3;
  doc.font('Helvetica').fontSize(8).fillColor(MUTED);
  if (seller.email) doc.text(seller.email, LEFT, y, { width: col, align: 'left' });
  if (websiteLabel) doc.text(websiteLabel, LEFT + col, y, { width: col, align: 'center' });
  if (seller.phone) doc.text(seller.phone, LEFT + col * 2, y, { width: col, align: 'right' });
  doc.restore();
}

function money(value: number, currency: string) {
  const amount = Number.isFinite(value) ? value : 0;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function usDate(iso: string) {
  // Date-only strings are pinned to noon UTC so the day never shifts; full timestamps parse as-is
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function kindLabel(kind?: string) {
  if (kind === 'accessory') return 'Accessory';
  if (kind === 'custom_color') return 'Custom color';
  if (kind === 'civil_work') return 'Civil work';
  return 'Product';
}

function newPage(doc: PDFKit.PDFDocument, image: Buffer | null, seller: WebsiteInvoice['seller']) {
  doc.addPage({ size: 'LETTER', margin: 0 });
  paintHeader(doc, image, seller);
  doc.y = CONTENT_TOP;
}

function ensureSpace(
  doc: PDFKit.PDFDocument,
  image: Buffer | null,
  needed: number,
  seller: WebsiteInvoice['seller']
) {
  if (doc.y + needed <= CONTENT_BOTTOM) return;
  newPage(doc, image, seller);
}

export function renderWebsiteInvoicePdf(invoice: WebsiteInvoice): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const image = loadLetterhead();
    const doc = new PDFDocument({
      size: 'LETTER',
      margin: 0,
      info: {
        Title: `Invoice ${invoice.invoiceNumber}`,
        Author: invoice.seller.name,
        Subject: `${BRAND.name} order invoice`,
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk as Buffer));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    paintHeader(doc, image, invoice.seller);
    doc.y = CONTENT_TOP;

    doc.font('Helvetica-Bold').fontSize(22).fillColor(INK).text('INVOICE', LEFT, doc.y, { width: WIDTH * 0.55 });
    const titleBottom = doc.y;

    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Invoice number', LEFT + WIDTH * 0.55, CONTENT_TOP, {
      width: WIDTH * 0.45,
      align: 'right',
    });
    doc.font('Helvetica-Bold').fontSize(12).fillColor(INK).text(invoice.invoiceNumber, LEFT + WIDTH * 0.55, doc.y, {
      width: WIDTH * 0.45,
      align: 'right',
    });
    doc.moveDown(0.25);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(usDate(invoice.issuedAt), LEFT + WIDTH * 0.55, doc.y, {
      width: WIDTH * 0.45,
      align: 'right',
    });
    if (invoice.seller.taxId) {
      doc.text(`Tax ID ${invoice.seller.taxId}`, LEFT + WIDTH * 0.55, doc.y, { width: WIDTH * 0.45, align: 'right' });
    }
    doc.y = Math.max(titleBottom, doc.y) + 10;

    doc.moveTo(LEFT, doc.y).lineTo(RIGHT, doc.y).strokeColor(ACCENT).lineWidth(1.2).stroke();
    doc.y += 14;

    const billTo = [
      invoice.customer.name,
      invoice.customer.companyName,
      invoice.customer.address,
      invoice.customer.email,
      invoice.customer.phone,
    ]
      .map((row) => String(row || '').trim())
      .filter(Boolean);

    const colWidth = (WIDTH - 16) / 2;
    const blockTop = doc.y;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('BILL TO / SHIP TO', LEFT, blockTop, { width: colWidth });
    doc.font('Helvetica').fontSize(10).fillColor(INK).text(billTo.join('\n') || '—', LEFT, doc.y + 4, {
      width: colWidth,
      lineGap: 2,
    });
    const leftBottom = doc.y;

    const statusLabel = invoice.paid ? 'PAID' : invoice.paymentStatus.toUpperCase();
    doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('ORDER', LEFT + colWidth + 16, blockTop, {
      width: colWidth,
    });
    doc.font('Helvetica').fontSize(10).fillColor(INK).text(
      [
        invoice.jobs.map((job) => `Order ${job.jobNumber}`).join('\n'),
        invoice.paymentType === 'deposit' ? 'Deposit' : 'Full payment',
        statusLabel,
        invoice.paymentRef ? `Ref ${invoice.paymentRef}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      LEFT + colWidth + 16,
      doc.y + 4,
      { width: colWidth, lineGap: 2 }
    );
    doc.y = Math.max(leftBottom, doc.y) + 16;

    const cols = {
      item: LEFT,
      itemW: 270,
      qty: LEFT + 274,
      qtyW: 36,
      unit: LEFT + 314,
      unitW: 90,
      total: LEFT + 408,
      totalW: WIDTH - 408,
    };

    const drawTableHeader = () => {
      ensureSpace(doc, image, 28, invoice.seller);
      doc.rect(LEFT, doc.y, WIDTH, 22).fill(HEADER_BG);
      const y = doc.y + 7;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED);
      doc.text('ITEM', cols.item + 8, y, { width: cols.itemW - 8 });
      doc.text('QTY', cols.qty, y, { width: cols.qtyW, align: 'center' });
      doc.text('UNIT', cols.unit, y, { width: cols.unitW, align: 'right' });
      doc.text('AMOUNT', cols.total, y, { width: cols.totalW - 8, align: 'right' });
      doc.y = y - 7 + 22;
    };

    drawTableHeader();

    for (const item of invoice.items) {
      const subtitle = [kindLabel(item.kind), invoice.jobs.length > 1 ? item.jobNumber : '', item.detail]
        .filter(Boolean)
        .join(' · ');
      doc.font('Helvetica-Bold').fontSize(9);
      const nameHeight = doc.heightOfString(item.name, { width: cols.itemW - 12 });
      doc.font('Helvetica').fontSize(8);
      const subHeight = subtitle ? doc.heightOfString(subtitle, { width: cols.itemW - 12 }) : 0;
      const rowHeight = Math.max(28, nameHeight + subHeight + 14);
      if (doc.y + rowHeight > CONTENT_BOTTOM) {
        newPage(doc, image, invoice.seller);
        drawTableHeader();
      }

      const rowTop = doc.y;
      doc.moveTo(LEFT, rowTop + rowHeight).lineTo(RIGHT, rowTop + rowHeight).strokeColor(LINE).lineWidth(0.6).stroke();
      doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(item.name, cols.item + 8, rowTop + 6, {
        width: cols.itemW - 12,
      });
      if (subtitle) {
        doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(subtitle, cols.item + 8, doc.y + 1, {
          width: cols.itemW - 12,
        });
      }
      doc.font('Helvetica').fontSize(9).fillColor(INK);
      doc.text(String(item.qty), cols.qty, rowTop + 8, { width: cols.qtyW, align: 'center' });
      doc.text(money(item.unitPrice, invoice.currency), cols.unit, rowTop + 8, { width: cols.unitW, align: 'right' });
      doc.font('Helvetica-Bold').text(money(item.lineTotal, invoice.currency), cols.total, rowTop + 8, {
        width: cols.totalW - 8,
        align: 'right',
      });
      doc.y = rowTop + rowHeight;
    }

    ensureSpace(doc, image, 150, invoice.seller);
    doc.y += 10;
    const totalsX = LEFT + 250;
    const totalsW = WIDTH - 250;
    const row = (label: string, value: string): [string, string, boolean] => [label, value, false];
    const balance = Math.max(0, Math.round((invoice.total - invoice.amountPaid) * 100) / 100);
    const rows: Array<[string, string, boolean]> = [
      row('Subtotal', money(invoice.subtotal, invoice.currency)),
      ...(invoice.discount > 0 ? [row('Discount', `-${money(invoice.discount, invoice.currency)}`)] : []),
      ...(invoice.shipmentFee > 0 ? [row('Shipping', money(invoice.shipmentFee, invoice.currency))] : []),
      row(
        invoice.taxRate > 0 ? `Sales tax (${invoice.taxRate}%)` : 'Sales tax',
        money(invoice.taxAmount, invoice.currency)
      ),
      ['Total', money(invoice.total, invoice.currency), true],
      row('Amount paid', money(invoice.amountPaid, invoice.currency)),
      ...(balance > 0 ? [row('Balance due', money(balance, invoice.currency))] : []),
    ];
    for (const [label, value, bold] of rows) {
      const y = doc.y;
      if (bold) {
        doc.moveTo(totalsX, y).lineTo(RIGHT, y).strokeColor(LINE).lineWidth(0.8).stroke();
        doc.font('Helvetica-Bold').fontSize(11).fillColor(INK);
        doc.text(label, totalsX, y + 8, { width: totalsW * 0.45 });
        doc.text(value, totalsX + totalsW * 0.45, y + 8, { width: totalsW * 0.55, align: 'right' });
        doc.y = y + 30;
      } else {
        doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(label, totalsX, y, { width: totalsW * 0.45 });
        doc.font('Helvetica').fontSize(9).fillColor(INK).text(value, totalsX + totalsW * 0.45, y, {
          width: totalsW * 0.55,
          align: 'right',
        });
        doc.y = y + 16;
      }
    }

    ensureSpace(doc, image, 36, invoice.seller);
    doc.y += 10;
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(
      `Thank you for your order. Questions about this invoice? Contact ${invoice.seller.email}.`,
      LEFT,
      doc.y,
      { width: WIDTH }
    );

    doc.end();
  });
}

import PDFDocument from 'pdfkit';
import { BRAND } from '@dropv-ops/shared';

export type DeliveryReceiptData = {
  jobNumber: string;
  customerName: string;
  address: string;
  productName: string;
  boxSerial?: string;
  tabletSerial?: string;
  deliveredAtLabel?: string;
  signedByName: string;
  signedAtLabel: string;
  ip?: string;
  signatureDataUrl?: string;
  acknowledgement: string;
};

/** One-page signed delivery receipt (attached to the "completed" email). */
export function renderDeliveryReceiptPdf(d: DeliveryReceiptData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 54 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c as Buffer));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const C = BRAND.colors;
    const left = 54;
    const width = doc.page.width - 108;

    doc.rect(0, 0, doc.page.width, 72).fill(C.ink);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(22).text('drop', left, 26, { continued: true });
    doc.fillColor(C.primary).text('V');
    doc.rect(0, 72, doc.page.width, 4).fill(C.primary);

    doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(20).text('Delivery Receipt & Acknowledgement', left, 104);
    doc.font('Helvetica').fontSize(10).fillColor(C.muted).text(`Order ${d.jobNumber}`, left, 130);

    let y = 162;
    const row = (label: string, value?: string) => {
      if (!value) return;
      doc.font('Helvetica').fontSize(10).fillColor(C.muted).text(label, left, y, { width: 150 });
      doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink).text(value, left + 160, y, { width: width - 160 });
      y = doc.y + 10;
      doc.moveTo(left, y - 5).lineTo(left + width, y - 5).lineWidth(0.5).strokeColor(C.border).stroke();
    };
    row('Customer', d.customerName);
    row('Delivery address', d.address);
    row('Product', d.productName);
    row('Box serial', d.boxSerial);
    row('Tablet serial', d.tabletSerial);
    row('Delivered', d.deliveredAtLabel);

    y += 10;
    doc.font('Helvetica-Bold').fontSize(12).fillColor(C.ink).text('Acknowledgement', left, y);
    doc.font('Helvetica').fontSize(10).fillColor('#3A404C').text(d.acknowledgement, left, doc.y + 6, {
      width,
      lineGap: 3,
    });

    y = doc.y + 24;
    doc.font('Helvetica-Bold').fontSize(12).fillColor(C.ink).text('Customer signature', left, y);
    y = doc.y + 8;
    doc.roundedRect(left, y, 260, 110, 8).lineWidth(1).strokeColor(C.border).stroke();
    if (d.signatureDataUrl?.startsWith('data:image/')) {
      try {
        const base64 = d.signatureDataUrl.split(',')[1] || '';
        doc.image(Buffer.from(base64, 'base64'), left + 10, y + 8, { fit: [240, 94], align: 'center', valign: 'center' });
      } catch {
        // ignore unreadable signature image
      }
    }
    doc.font('Helvetica').fontSize(10).fillColor(C.muted);
    doc.text(`Signed by: ${d.signedByName}`, left + 280, y + 10);
    doc.text(`Signed at: ${d.signedAtLabel}`, left + 280, doc.y + 4);
    if (d.ip) doc.text(`IP address: ${d.ip}`, left + 280, doc.y + 4);
    doc.text('Signed electronically via secure link', left + 280, doc.y + 4, { width: width - 280 });

    // Footer sits inside the bottom margin: lift the margin so pdfkit doesn't start a new page
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(8).fillColor(C.muted).text(
      `${BRAND.name} · ${BRAND.supportEmail} · ${BRAND.website.replace(/^https?:\/\//, '')}`,
      left,
      doc.page.height - 54,
      { width, align: 'center', lineBreak: false }
    );
    doc.end();
  });
}

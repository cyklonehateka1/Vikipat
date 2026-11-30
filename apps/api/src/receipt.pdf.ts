import { join } from 'path';
import PDFDocument from 'pdfkit';
import type { ReceiptModel, ReceiptStatus } from './receipt.model';

const ASSETS = join(__dirname, 'assets');
const C = {
  ink: '#0D123A', text: '#23263F', muted: '#767AA0', line: '#E3E5EF', panel: '#F6F7FB', accent: '#F38432',
  green: '#14703F', greenBg: '#E6F4EC', red: '#B42318', redBg: '#FDECEA', amber: '#9A5B00', amberBg: '#FFF1D6',
};
const PAGE = { width: 595.28, height: 841.89, margin: 44, bottom: 782 };
const WIDTH = PAGE.width - PAGE.margin * 2;

export const cedis = (pesewas: number) => `GH₵ ${(pesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const longDate = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Accra' }).format(new Date(iso));

const STATUS: Record<ReceiptStatus, { label: string; color: string; bg: string }> = {
  paid: { label: 'PAID', color: C.green, bg: C.greenBg },
  part_paid: { label: 'PART PAID', color: C.amber, bg: C.amberBg },
  unpaid: { label: 'UNPAID', color: C.red, bg: C.redBg },
  refunded: { label: 'REFUNDED', color: C.muted, bg: C.panel },
  part_refunded: { label: 'PART REFUNDED', color: C.amber, bg: C.amberBg },
};
export const statusLook = (status: ReceiptStatus) => STATUS[status];

/** One A4 document: letterhead, who it is for, what was bought, what was paid and what is still owed. */
export function renderReceiptPdf(model: ReceiptModel): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: `${model.kind === 'receipt' ? 'Receipt' : 'Invoice'} ${model.number}`, Author: model.business.name, Subject: `Order ${model.order.number}` } });
  doc.registerFont('Regular', join(ASSETS, 'fonts/Inter-Regular.ttf'));
  doc.registerFont('Semi', join(ASSETS, 'fonts/Inter-SemiBold.ttf'));
  doc.registerFont('Bold', join(ASSETS, 'fonts/Inter-Bold.ttf'));
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => { doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });

  const label = (text: string, x: number, y: number, options: PDFKit.Mixins.TextOptions = {}) =>
    doc.font('Bold').fontSize(7).fillColor(C.muted).text(text.toUpperCase(), x, y, { characterSpacing: 0.9, ...options });
  const status = STATUS[model.status];

  // Letterhead
  doc.rect(0, 0, PAGE.width, 6).fill(C.ink);
  doc.rect(0, 0, 150, 6).fill(C.accent);
  doc.image(join(ASSETS, 'logo.png'), PAGE.margin, 34, { width: 104 });
  doc.font('Semi').fontSize(9).fillColor(C.ink).text(model.business.name, PAGE.margin, 100);
  doc.font('Regular').fontSize(8.5).fillColor(C.muted).text([model.business.address, `${model.business.phone}  ·  ${model.business.email}`, model.business.website].filter(Boolean).join('\n'), PAGE.margin, 113, { width: 250, lineGap: 2 });

  const right = PAGE.margin + WIDTH;
  doc.font('Bold').fontSize(30).fillColor(C.ink).text(model.kind === 'receipt' ? 'RECEIPT' : 'INVOICE', PAGE.margin, 40, { width: WIDTH, align: 'right', characterSpacing: 1.5 });
  doc.font('Semi').fontSize(10).fillColor(C.text).text(model.number, PAGE.margin, 82, { width: WIDTH, align: 'right' });
  doc.font('Regular').fontSize(9).fillColor(C.muted).text(`Issued ${longDate(model.issuedAt)}`, PAGE.margin, 97, { width: WIDTH, align: 'right' });
  const pillWidth = doc.font('Bold').fontSize(8).widthOfString(status.label, { characterSpacing: 1 }) + 24;
  doc.roundedRect(right - pillWidth, 116, pillWidth, 20, 10).fill(status.bg);
  doc.font('Bold').fontSize(8).fillColor(status.color).text(status.label, right - pillWidth, 123, { width: pillWidth, align: 'center', characterSpacing: 1 });

  // Watermark behind the body
  if (model.status === 'paid') {
    doc.save();
    doc.rotate(-16, { origin: [PAGE.width / 2, 470] });
    doc.opacity(0.09).font('Bold').fontSize(96).fillColor(C.green).text('PAID', 0, 420, { width: PAGE.width, align: 'center', characterSpacing: 8 });
    doc.restore();
    doc.opacity(1);
  }

  // Who and what
  const top = 170;
  const colWidth = (WIDTH - 14) / 2;
  type Row = [string, string];
  const rowHeight = (key: string, value: string) => {
    doc.font(key ? 'Semi' : 'Semi').fontSize(key ? 8.5 : 11);
    return Math.max(key ? 14 : 17, doc.heightOfString(value, { width: key ? colWidth - 98 : colWidth - 28 }) + 4);
  };
  const panelHeight = (rows: Row[]) => 27 + rows.reduce((sum, [k, v]) => sum + rowHeight(k, v), 0) + 12;
  const leftRows: Row[] = [['', model.customer.name], ['Phone', model.customer.phone || '—'], ['Email', model.customer.email || '—']];
  const rightRows: Row[] = [
    ['Order no.', model.order.number], ['Placed', longDate(model.order.placedAt)],
    [model.order.collection, model.order.deliveryAddress || (model.order.collection === 'Pickup' ? 'Collect from our shop' : '—')],
    ...(model.order.requestedDate ? ([['Needed by', model.order.requestedDate]] as Row[]) : []),
  ];
  const panelTall = Math.max(panelHeight(leftRows), panelHeight(rightRows), 92);
  const drawPanel = (x: number, title: string, rows: Row[]) => {
    doc.roundedRect(x, top, colWidth, panelTall, 8).fill(C.panel);
    label(title, x + 14, top + 12);
    let y = top + 27;
    rows.forEach(([key, value]) => {
      const h = rowHeight(key, value);
      if (!key) { doc.font('Semi').fontSize(11).fillColor(C.ink).text(value, x + 14, y, { width: colWidth - 28 }); }
      else {
        doc.font('Regular').fontSize(8.5).fillColor(C.muted).text(key, x + 14, y, { width: 70 });
        doc.font('Semi').fontSize(8.5).fillColor(C.text).text(value, x + 84, y, { width: colWidth - 98 });
      }
      y += h;
    });
  };
  drawPanel(PAGE.margin, 'Billed to', leftRows);
  drawPanel(PAGE.margin + colWidth + 14, 'Order', rightRows);

  // Items
  const cols = { desc: PAGE.margin + 14, qty: PAGE.margin + 292, unit: PAGE.margin + 332, amount: PAGE.margin + 412 };
  const widths = { desc: 262, qty: 34, unit: 74, amount: WIDTH - 412 - 14 };
  let y = top + panelTall + 20;
  const header = () => {
    doc.roundedRect(PAGE.margin, y, WIDTH, 24, 6).fill(C.ink);
    const h = (text: string, x: number, w: number, align: 'left' | 'right') => doc.font('Bold').fontSize(7).fillColor('#FFFFFF').text(text, x, y + 9, { width: w, align, characterSpacing: 0.9 });
    h('DESCRIPTION', cols.desc, widths.desc, 'left'); h('QTY', cols.qty, widths.qty, 'right'); h('UNIT PRICE', cols.unit, widths.unit, 'right'); h('AMOUNT', cols.amount, widths.amount, 'right');
    y += 30;
  };
  header();
  model.lines.forEach((line) => {
    doc.font('Semi').fontSize(10);
    const titleHeight = doc.heightOfString(line.description, { width: widths.desc });
    doc.font('Regular').fontSize(8.5);
    const detailHeight = line.details.reduce((sum, d) => sum + doc.heightOfString(d, { width: widths.desc }) + 2, 0);
    const rowHeight = titleHeight + detailHeight + 16;
    if (y + rowHeight > PAGE.bottom) { doc.addPage(); y = PAGE.margin; header(); }
    doc.font('Semi').fontSize(10).fillColor(C.ink).text(line.description, cols.desc, y + 2, { width: widths.desc });
    let dy = y + 2 + titleHeight + 2;
    line.details.forEach((d) => { doc.font('Regular').fontSize(8.5).fillColor(C.muted).text(d, cols.desc, dy, { width: widths.desc }); dy += doc.heightOfString(d, { width: widths.desc }) + 2; });
    doc.font('Regular').fontSize(10).fillColor(C.text).text(String(line.quantity), cols.qty, y + 2, { width: widths.qty, align: 'right' });
    doc.text(line.unitPesewas === null ? '—' : cedis(line.unitPesewas), cols.unit, y + 2, { width: widths.unit, align: 'right' });
    doc.font('Semi').fillColor(C.ink).text(cedis(line.totalPesewas), cols.amount, y + 2, { width: widths.amount, align: 'right' });
    y += rowHeight;
    doc.moveTo(PAGE.margin, y - 5).lineTo(right, y - 5).lineWidth(0.6).strokeColor(C.line).stroke();
  });

  // Totals
  const t = model.totals;
  const boxWidth = 232, boxX = right - boxWidth;
  const rows: [string, string, boolean?][] = [['Items', cedis(t.subtotalPesewas)]];
  if (t.designFeePesewas) rows.push(['Design fee', cedis(t.designFeePesewas)]);
  if (t.deliveryFeePesewas) rows.push(['Delivery', cedis(t.deliveryFeePesewas)]);
  const need = rows.length * 17 + 80 + (t.refundedPesewas ? 17 : 0);
  if (y + need > PAGE.bottom) { doc.addPage(); y = PAGE.margin; }
  y += 8;
  rows.forEach(([k, v]) => {
    doc.font('Regular').fontSize(9.5).fillColor(C.muted).text(k, boxX, y, { width: 110 });
    doc.font('Semi').fontSize(9.5).fillColor(C.text).text(v, boxX + 110, y, { width: boxWidth - 110, align: 'right' });
    y += 17;
  });
  doc.roundedRect(boxX - 8, y, boxWidth + 8, 32, 8).fill(C.panel);
  doc.font('Bold').fontSize(10).fillColor(C.ink).text('Total', boxX, y + 11, { width: 100 });
  doc.font('Bold').fontSize(14).fillColor(C.ink).text(cedis(t.totalPesewas), boxX + 70, y + 8, { width: boxWidth - 78, align: 'right' });
  y += 42;
  doc.font('Regular').fontSize(9.5).fillColor(C.muted).text('Paid', boxX, y, { width: 110 });
  doc.font('Semi').fontSize(9.5).fillColor(C.green).text(cedis(t.paidPesewas), boxX + 110, y, { width: boxWidth - 110, align: 'right' });
  y += 17;
  if (t.refundedPesewas) {
    doc.font('Regular').fontSize(9.5).fillColor(C.muted).text('Refunded', boxX, y, { width: 110 });
    doc.font('Semi').fontSize(9.5).fillColor(C.text).text(`− ${cedis(t.refundedPesewas)}`, boxX + 110, y, { width: boxWidth - 110, align: 'right' });
    y += 17;
  }
  if (t.balancePesewas > 0) {
    doc.roundedRect(boxX - 8, y + 2, boxWidth + 8, 34, 8).fill(C.amberBg);
    doc.font('Bold').fontSize(10).fillColor(C.amber).text('Balance due', boxX, y + 14, { width: 100 });
    doc.font('Bold').fontSize(15).fillColor(C.amber).text(cedis(t.balancePesewas), boxX + 70, y + 11, { width: boxWidth - 78, align: 'right' });
    y += 44;
  } else if (t.paidPesewas > 0) {
    doc.font('Semi').fontSize(9.5).fillColor(C.green).text('Paid in full. Thank you.', boxX, y + 2, { width: boxWidth, align: 'right' });
    y += 22;
  }

  // Payments and refunds
  const table = (title: string, heads: string[], rowsData: string[][], amountIndex: number) => {
    if (!rowsData.length) return;
    const widthsT = [96, 150, 180, WIDTH - 96 - 150 - 180];
    if (y + 40 + rowsData.length * 18 > PAGE.bottom) { doc.addPage(); y = PAGE.margin; }
    y += 14;
    label(title, PAGE.margin, y); y += 14;
    let x = PAGE.margin;
    heads.forEach((head, i) => { doc.font('Bold').fontSize(7).fillColor(C.muted).text(head.toUpperCase(), x, y, { width: widthsT[i], align: i === amountIndex ? 'right' : 'left', characterSpacing: 0.8 }); x += widthsT[i]; });
    y += 12;
    doc.moveTo(PAGE.margin, y).lineTo(right, y).lineWidth(0.6).strokeColor(C.line).stroke(); y += 6;
    rowsData.forEach((row) => {
      x = PAGE.margin;
      row.forEach((cell, i) => { doc.font(i === amountIndex ? 'Semi' : 'Regular').fontSize(9).fillColor(C.text).text(cell || '—', x, y, { width: widthsT[i] - 6, align: i === amountIndex ? 'right' : 'left', lineBreak: false, ellipsis: true }); x += widthsT[i]; });
      y += 18;
    });
  };
  table('Payments received', ['Date', 'Method', 'Reference', 'Amount'], model.payments.map((p) => [longDate(p.date), p.method, p.reference, cedis(p.amountPesewas)]), 3);
  table('Refunds', ['Date', 'Method', 'Reason', 'Amount'], model.refunds.map((r) => [longDate(r.date), r.method, r.reason, `− ${cedis(r.amountPesewas)}`]), 3);

  // Notes and terms
  if (model.notes || model.terms) {
    const text = [model.notes, model.terms].filter(Boolean).join('\n\n');
    doc.font('Regular').fontSize(8);
    const h = doc.heightOfString(text, { width: WIDTH, lineGap: 2 });
    if (y + h + 40 > PAGE.bottom) { doc.addPage(); y = PAGE.margin; }
    y += 20;
    label('Notes and terms', PAGE.margin, y); y += 13;
    doc.font('Regular').fontSize(8).fillColor(C.muted).text(text, PAGE.margin, y, { width: WIDTH, lineGap: 2 });
  }

  // Footer on every page
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.moveTo(PAGE.margin, 800).lineTo(right, 800).lineWidth(0.6).strokeColor(C.line).stroke();
    doc.font('Semi').fontSize(8).fillColor(C.ink).text('Thank you for choosing Vikipat.', PAGE.margin, 808, { width: WIDTH, align: 'left', lineBreak: false });
    doc.font('Regular').fontSize(7.5).fillColor(C.muted).text(`${model.business.name}  ·  ${model.business.phone}  ·  ${model.business.email}`, PAGE.margin, 808, { width: WIDTH, align: 'right', lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, PAGE.margin, 821, { width: WIDTH, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}

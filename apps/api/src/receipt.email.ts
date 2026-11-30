import type { ReceiptModel } from './receipt.model';
import { cedis, longDate, statusLook } from './receipt.pdf';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** The email that carries the receipt: a short summary in the body, the full document attached. */
export function renderReceiptEmail(model: ReceiptModel, links: { download: string; track: string }) {
  const isReceipt = model.kind === 'receipt';
  const t = model.totals;
  const noun = isReceipt ? 'receipt' : 'invoice';
  const subject = isReceipt ? `Your receipt ${model.number}` : `Your invoice ${model.number}`;
  const intro = isReceipt
    ? `Thank you, ${model.customer.name}. We have received your payment of ${cedis(t.paidPesewas)} for order ${model.order.number}. Your receipt is attached.`
    : t.paidPesewas > 0
      ? `Thank you, ${model.customer.name}. We have received ${cedis(t.paidPesewas)} for order ${model.order.number}. ${cedis(t.balancePesewas)} is still to pay. Your invoice is attached.`
      : `Hello ${model.customer.name}, here is the invoice for order ${model.order.number}. It is attached.`;
  const text = [
    intro,
    model.lines.map((l) => `- ${l.description} x ${l.quantity}: ${cedis(l.totalPesewas)}`).join('\n'),
    `Total ${cedis(t.totalPesewas)}. Paid ${cedis(t.paidPesewas)}.${t.balancePesewas > 0 ? ` Balance due ${cedis(t.balancePesewas)}.` : ''}`,
    `Download your ${noun}: ${links.download}`,
    `Track your order: ${links.track}`,
  ].join('\n\n');

  const ink = '#0D123A', muted = '#767AA0', line = '#E8E9F2', accent = '#F38432';
  const look = statusLook(model.status);
  const rows = model.lines.map((l) => `<tr>
      <td style="padding:12px 0;border-bottom:1px solid ${line};font-size:14px;color:${ink};line-height:1.45"><strong>${esc(l.description)}</strong>${l.details.map((d) => `<br><span style="font-size:12px;color:${muted}">${esc(d)}</span>`).join('')}</td>
      <td style="padding:12px 0 12px 12px;border-bottom:1px solid ${line};font-size:13px;color:${muted};text-align:right;white-space:nowrap">× ${l.quantity}</td>
      <td style="padding:12px 0 12px 12px;border-bottom:1px solid ${line};font-size:14px;color:${ink};text-align:right;white-space:nowrap;font-weight:700">${esc(cedis(l.totalPesewas))}</td></tr>`).join('');
  const total = (label: string, value: string, strong = false, color = ink) => `<tr><td style="padding:4px 0;font-size:${strong ? 15 : 13}px;color:${strong ? ink : muted};${strong ? 'font-weight:800' : ''}">${label}</td><td style="padding:4px 0;font-size:${strong ? 17 : 13}px;color:${color};text-align:right;font-weight:${strong ? 800 : 600}">${esc(value)}</td></tr>`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F6F7FB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border:1px solid ${line};border-radius:14px;overflow:hidden">
    <tr><td style="height:5px;background:${accent};line-height:5px;font-size:0">&nbsp;</td></tr>
    <tr><td style="padding:24px 28px 8px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td><span style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:${ink}">Vikipat</span><span style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${accent};margin-left:8px">Media Solutions</span></td>
        <td style="text-align:right"><span style="display:inline-block;padding:5px 12px;border-radius:99px;background:${look.bg};color:${look.color};font-size:11px;font-weight:800;letter-spacing:0.08em">${look.label}</span></td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:8px 28px 4px">
      <h1 style="margin:12px 0 6px;font-size:24px;font-weight:800;letter-spacing:-0.02em;color:${ink}">${isReceipt ? 'Receipt' : 'Invoice'} ${esc(model.number)}</h1>
      <p style="margin:0 0 18px;font-size:13px;color:${muted}">Issued ${esc(longDate(model.issuedAt))} · Order ${esc(model.order.number)}</p>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:${ink}">${esc(intro)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid ${ink}">${rows}</table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px">
        ${t.designFeePesewas ? total('Design fee', cedis(t.designFeePesewas)) : ''}${t.deliveryFeePesewas ? total('Delivery', cedis(t.deliveryFeePesewas)) : ''}
        ${total('Total', cedis(t.totalPesewas), true)}${total('Paid', cedis(t.paidPesewas), false, '#14703F')}
        ${t.balancePesewas > 0 ? total('Balance due', cedis(t.balancePesewas), true, '#9A5B00') : ''}
      </table>
    </td></tr>
    <tr><td style="padding:22px 28px 6px" align="left">
      <a href="${esc(links.download)}" style="display:inline-block;background:${ink};color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:13px 22px;border-radius:99px">Download ${noun} (PDF)</a>
      <a href="${esc(links.track)}" style="display:inline-block;color:${ink};text-decoration:none;font-weight:700;font-size:14px;padding:13px 14px">Track your order</a>
    </td></tr>
    <tr><td style="padding:20px 28px 26px;border-top:1px solid ${line};margin-top:18px;font-size:12px;color:${muted};line-height:1.6">
      ${esc(model.business.name)} · ${esc(model.business.address)}<br>${esc(model.business.phone)} · ${esc(model.business.email)}
    </td></tr>
  </table></body></html>`;
  return { subject, text, html, filename: `${model.number}.pdf` };
}

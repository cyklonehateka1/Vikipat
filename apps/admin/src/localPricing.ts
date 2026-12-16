import { priceLargeFormat, priceSecretarial, normalizeSize, roundUpToCedi, type FinishingRules, type LargeFormatRule } from '@vikipat/pricing-engine/core';
import { priceBookForSource, type OrderSource } from '@vikipat/domain';
import type { PricingRule } from './PricingStudio';
import type { FinishingOptionRow, PullUpPriceRow } from './FinishingFields';
import { PULLUP_LEVELS, PULLUP_MATERIALS } from './FinishingFields';
import type { SecretarialData } from './secretarial';

type DtfRow = { size: string; label: string; pricePesewas: number; active: boolean };
type Product = { id: string; name: string; price: number; stock: number; status: string };

export type PricingData = { rules: PricingRule[]; finishing: FinishingOptionRow[]; pullups: PullUpPriceRow[]; dtf: DtfRow[]; products: Product[]; secretarial?: SecretarialData | null };
export type PricedOrder = { lines: { name: string; totalPesewas: number }[]; requiresReview: boolean; totalPesewas: number };

// Same service codes the server takes lamination and cutting rates from.
const LAMINATION_SERVICE = 'lamination';
const CUTTING_SERVICE = 'cutting-only';

const inInches = (value: number, unit: 'ft' | 'in') => (unit === 'ft' ? value * 12 : value);
const same = (a: number, b: number) => Math.abs(a - b) < 0.01;

type Item = {
  type: string; quantity: number; serviceCode?: string; width?: number; height?: number; unit?: 'ft' | 'in' | 'cm' | 'mm' | 'm';
  needsDesign?: boolean; designFeePesewas?: number; finishing?: { lamination?: boolean; cutting?: boolean; eyelets?: number };
  pullupMaterial?: PullUpPriceRow['material']; pullupLevel?: PullUpPriceRow['level']; pullupSizeCm?: number; dtfSize?: string;
  productId?: string; secretarialCode?: string; name?: string; unitPricePesewas?: number; rollFeet?: number;
};
export type OrderBody = { source: string; deliveryFeePesewas?: number; items: Item[] };

const bookRates = (rule: PricingRule) => ({
  online: rule.onlineRatePesewas, walk_in: rule.walkInRatePesewas, marketer: rule.marketerRatePesewas,
  affiliate: rule.affiliateRatePesewas || rule.marketerRatePesewas, employee: rule.employeeRatePesewas,
});

/** The finishing a material offers, in the shape the pricing engine reads (mirrors the server). */
function finishingRules(data: PricingData, serviceCode: string): FinishingRules {
  const rules: FinishingRules = {};
  for (const option of data.finishing) {
    if (!option.active) continue;
    if (option.serviceCodes.length && !option.serviceCodes.includes(serviceCode)) continue;
    if (option.code === 'eyelets') {
      rules.eyelets = { extraPesewasEach: option.extraPesewasEach ?? 0, freeBands: option.freeBands ?? [] };
      continue;
    }
    const service = data.rules.find((r) => r.code === (option.code === 'lamination' ? LAMINATION_SERVICE : CUTTING_SERVICE));
    rules[option.code] = service
      ? { ratePesewasPerSqFt: service.onlineRatePesewas, ratesPesewasPerSqFt: bookRates(service) }
      : { ratePesewasPerSqFt: option.ratePesewasPerSqFt ?? 0 };
  }
  return rules;
}

function priceLargeFormatLine(item: Item, data: PricingData, source: string) {
  const rule = data.rules.find((r) => r.code === item.serviceCode && r.active);
  if (!rule) throw new Error('Service is unavailable');
  const size = normalizeSize(item.width!, item.height!, item.unit!);
  if (rule.allowCustomSize === false) {
    const sizes = rule.fixedSizes ?? [];
    const w = inInches(size.width, size.unit);
    const h = inInches(size.height, size.unit);
    const fits = sizes.some((s) => {
      const sw = inInches(s.width, s.unit);
      const sh = inInches(s.height, s.unit);
      return (same(w, sw) && same(h, sh)) || (same(w, sh) && same(h, sw));
    });
    if (!fits) throw new Error(`${rule.name} only comes in these sizes: ${sizes.map((s) => `${s.label} (${s.width} × ${s.height} ${s.unit})`).join(', ')}.`);
  }
  const engineRule: LargeFormatRule = {
    serviceCode: rule.code, serviceName: rule.name, version: rule.version, ratesPesewasPerSqFt: bookRates(rule),
    designMinimumPesewas: rule.designMinimumPesewas, roundingMode: rule.roundingMode, roundingStage: 'line',
    rolls: rule.rolls, finishing: item.finishing ? finishingRules(data, rule.code) : undefined,
  };
  try {
    const { estimate } = priceLargeFormat(engineRule, {
      ...size, quantity: item.quantity, priceBook: priceBookForSource(source === 'salesperson' || source === 'affiliate' ? (source as OrderSource) : 'walk_in'),
      needsDesign: Boolean(item.needsDesign), confirmedDesignFeePesewas: item.designFeePesewas, finishing: item.finishing, rollFeet: item.rollFeet,
    });
    return { name: estimate.serviceName, totalPesewas: estimate.totalPesewas, requiresReview: estimate.requiresReview };
  } catch (error) {
    throw error instanceof RangeError ? new Error(error.message) : error;
  }
}

/** Prices a staff order from the rates already in the app; the server re-prices it when the order is saved. */
export function priceOrder(order: OrderBody, data: PricingData): PricedOrder {
  const lines: PricedOrder['lines'] = [];
  let requiresReview = false;
  for (const item of order.items) {
    if (item.type === 'large_format') {
      const quote = priceLargeFormatLine(item, data, order.source);
      lines.push({ name: quote.name, totalPesewas: quote.totalPesewas });
      requiresReview ||= quote.requiresReview;
    } else if (item.type === 'pullup') {
      const row = data.pullups.find((p) => p.material === item.pullupMaterial && p.level === item.pullupLevel && p.sizeCm === item.pullupSizeCm && p.active);
      if (!row) throw new Error(`A ${item.pullupSizeCm} cm pull-up in ${PULLUP_MATERIALS[item.pullupMaterial!]} (${PULLUP_LEVELS[item.pullupLevel!].toLowerCase()}) is not priced yet. Ask us for a quote.`);
      lines.push({ name: `Pull-up banner ${row.sizeCm} cm`, totalPesewas: row.pricePesewas * item.quantity });
    } else if (item.type === 'dtf') {
      const row = data.dtf.find((s) => s.size === item.dtfSize && s.active);
      if (!row) throw new Error(`DTF ${item.dtfSize} is not priced yet.`);
      lines.push({ name: `DTF print ${row.label}`, totalPesewas: row.pricePesewas * item.quantity });
    } else if (item.type === 'secretarial') {
      const row = data.secretarial?.services.find((s) => s.code === item.secretarialCode && s.active);
      if (!data.secretarial || !row) throw new Error('That secretarial service is not available.');
      const quote = priceSecretarial(row, data.secretarial.settings.power, item.quantity, data.secretarial.settings.discount);
      lines.push({ name: row.name, totalPesewas: quote.totalPesewas });
    } else if (item.type === 'product') {
      const product = data.products.find((p) => p.id === item.productId && p.status === 'Active');
      if (!product) throw new Error('Product is unavailable');
      if (product.stock < item.quantity) throw new Error(`Only ${product.stock} of ${product.name} in stock`);
      lines.push({ name: product.name, totalPesewas: Math.round(product.price * 100) * item.quantity });
    } else {
      requiresReview ||= !item.unitPricePesewas;
      lines.push({ name: item.name ?? '', totalPesewas: (item.unitPricePesewas || 0) * item.quantity });
    }
  }
  return { lines, requiresReview, totalPesewas: roundUpToCedi(lines.reduce((sum, l) => sum + l.totalPesewas, 0) + (order.deliveryFeePesewas || 0)) };
}

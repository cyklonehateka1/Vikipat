import React, { useEffect, useMemo, useState } from 'react';
import { Plug, Zap } from 'lucide-react';
import { priceSecretarial, type SecretarialDiscount, type SecretarialPower } from '@vikipat/pricing-engine/core';
import { api } from './api';
import { toast } from './toast';

export type SecretarialRow = { code: string; category: string; name: string; unit: string; lightPesewas: number; generatorPesewas: number | null; active: boolean; sortOrder: number; note: string };
export type PowerChange = { power: SecretarialPower; changedBy: string; changedAt: string };
export type SecretarialSettings = { power: SecretarialPower; discount: SecretarialDiscount; history: PowerChange[] };
export type SecretarialData = { services: SecretarialRow[]; settings: SecretarialSettings };

export const POWER_LABEL: Record<SecretarialPower, string> = { light: 'Light', generator: 'Generator' };
export const cedi2 = (pesewas: number) => 'GH₵ ' + (pesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const whenText = (iso: string) => new Intl.DateTimeFormat('en-GH', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Unable to complete this action');

export function discountText(d: SecretarialDiscount) {
  const off = d.type === 'percent' ? `${d.value}% off` : `${cedi2(d.value)} off each`;
  return `${off} from ${d.minQuantity} and above`;
}

/** The secretarial price list and settings, kept on the device so counter orders price offline. */
export function useSecretarial() {
  const [data, setData] = useState<SecretarialData | null>(() => {
    try { const saved = localStorage.getItem('prices:secretarial'); return saved ? JSON.parse(saved) : null; } catch { return null; }
  });
  const reload = () => api.secretarial<SecretarialData>().then((next) => {
    setData(next);
    try { localStorage.setItem('prices:secretarial', JSON.stringify(next)); } catch { /* storage full */ }
  }).catch(() => undefined);
  useEffect(() => { reload(); }, []);
  return { data, reload };
}

/** Which price column is in force, who set it and when; those allowed to can switch it. */
export function PowerSwitch({ settings, canChange, onChanged }: { settings: SecretarialSettings; canChange: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const last = settings.history[0];
  async function choose(power: SecretarialPower) {
    if (busy || power === settings.power) return;
    setBusy(true);
    try { await api.setSecretarialPower(power); toast(`Prices now follow ${POWER_LABEL[power].toLowerCase()}`, 'success'); onChanged(); }
    catch (e) { toast(errorText(e)); }
    finally { setBusy(false); }
  }
  return (
    <div className="sec-power">
      <span className={'sec-power-icon ' + settings.power} aria-hidden="true">{settings.power === 'light' ? <Plug /> : <Zap />}</span>
      <div className="sec-power-text">
        <strong>Prices on {POWER_LABEL[settings.power].toLowerCase()}</strong>
        <small>{last ? `Set by ${last.changedBy} on ${whenText(last.changedAt)}` : 'Not changed yet'}</small>
      </div>
      {canChange
        ? <div className="ord-choice sec-power-toggle" role="group" aria-label="Power source">
            {(['light', 'generator'] as SecretarialPower[]).map((p) => <button key={p} type="button" disabled={busy} className={settings.power === p ? 'on' : ''} aria-pressed={settings.power === p} onClick={() => choose(p)}>{POWER_LABEL[p]}</button>)}
          </div>
        : <span className="sec-power-note">Changed by the secretary or admin</span>}
    </div>
  );
}

type FieldsProps = { data: SecretarialData | null; code: string; quantity: number | string; description: string; canChangePower: boolean; onChange: (patch: { secretarialCode?: string; description?: string }) => void; onReload: () => void };

/** Picks a service from the fixed price list. There is no price box: the list sets the price. */
export function SecretarialFields({ data, code, quantity, description, canChangePower, onChange, onReload }: FieldsProps) {
  const services = useMemo(() => (data?.services ?? []).filter((s) => s.active), [data]);
  const categories = useMemo(() => [...new Set(services.map((s) => s.category))], [services]);
  const picked = services.find((s) => s.code === code);
  const [category, setCategory] = useState(picked?.category ?? '');
  if (!data) return <p className="muted">Loading the secretarial price list…</p>;
  const qty = Math.max(0, Math.floor(Number(quantity)) || 0);
  const quote = picked && qty >= 1 ? priceSecretarial(picked, data.settings.power, qty, data.settings.discount) : null;
  const gross = quote ? quote.unitPricePesewas * qty : 0;
  const d = data.settings.discount;
  const nearDiscount = picked && d.active && qty >= 1 && qty < d.minQuantity;
  return (
    <div className="sec-fields">
      <PowerSwitch settings={data.settings} canChange={canChangePower} onChanged={onReload} />
      <div className="ord-grid">
        <label>Category
          <select value={category} onChange={(e) => { setCategory(e.target.value); onChange({ secretarialCode: '' }); }}>
            <option value="">Choose category</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label>Service
          <select required disabled={!category} value={code} data-msg="Choose the service" onChange={(e) => onChange({ secretarialCode: e.target.value })}>
            <option value="">{category ? 'Choose service' : 'Choose a category first'}</option>
            {services.filter((s) => s.category === category).map((s) => {
              const unit = data.settings.power === 'generator' && s.generatorPesewas != null ? s.generatorPesewas : s.lightPesewas;
              return <option key={s.code} value={s.code}>{s.name} · {cedi2(unit)}</option>;
            })}
          </select>
        </label>
      </div>
      {picked && quote && (
        <div className="sec-quote" aria-live="polite">
          <div><span>{qty} × {cedi2(quote.unitPricePesewas)} <small>per {picked.unit}</small></span><span>{cedi2(gross)}</span></div>
          {quote.discounted && <div className="sec-discount"><span>Quantity discount ({discountText(d)})</span><span>− {cedi2(quote.discountPesewas)}</span></div>}
          <div className="sec-quote-total"><span>Line total</span><strong>{cedi2(quote.totalPesewas)}</strong></div>
        </div>
      )}
      {nearDiscount && <p className="ord-hint">{discountText(d)}. {d.minQuantity - qty} more to qualify.</p>}
      <label>Details <small>(optional)</small>
        <textarea value={description} maxLength={2000} onChange={(e) => onChange({ description: e.target.value })} placeholder="Pages, paper, anything the operator should know" />
      </label>
    </div>
  );
}

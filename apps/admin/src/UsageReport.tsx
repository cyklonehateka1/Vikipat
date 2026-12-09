import { useEffect, useState } from 'react';
import { api } from './api';
import { WASTE_LABELS } from './JobMaterials';

type Row = { materialItemId: string; materialName: string; unit: string; used: number; wasted: number; wasteByReason: Record<string, number>; costPesewas: number; salesPesewas: number; madePesewas: number; jobs: { jobId: string; jobNumber: string; salesPesewas: number }[] };
type Report = { materials: Row[]; totals: { salesPesewas: number; costPesewas: number; madePesewas: number; jobs: number } };

const cedi = (pesewas: number) => `GH₵ ${(pesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function range(period: string) {
  const now = new Date();
  const to = iso(now);
  if (period === 'today') return { from: to, to };
  if (period === 'week') { const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return { from: iso(d), to }; }
  if (period === 'month') return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to };
  if (period === 'year') return { from: `${now.getFullYear()}-01-01`, to };
  return { from: '2000-01-01', to };
}

export function UsageReport() {
  const [period, setPeriod] = useState('month');
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const { from, to } = range(period);
    setError('');
    api.usageReport<Report>(from, to).then(setReport).catch((e) => setError(e instanceof Error ? e.message : 'Could not load the report'));
  }, [period]);
  return (
    <section className="surface" style={{ border: '1px solid var(--line, #E1E4EA)', borderRadius: 12, padding: 16, marginTop: 16 }}>
      <div className="section-title"><div><h2>Material use and earnings</h2><p>What each material was used for, what was wasted and why, and what the jobs it went into earned.</p></div></div>
      <div className="pills">{[['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['all', 'All time']].map(([value, label]) => <button key={value} className={period === value ? 'active' : ''} onClick={() => setPeriod(value)}>{label}</button>)}</div>
      {error && <div className="alert" role="alert">{error}</div>}
      {report && <>
        <div className="kvs">
          <div className="kv"><span>Jobs with materials recorded</span><span>{report.totals.jobs}</span></div>
          <div className="kv"><span>Sales of those jobs</span><span>{cedi(report.totals.salesPesewas)}</span></div>
          <div className="kv"><span>Material cost</span><span>{cedi(report.totals.costPesewas)}</span></div>
          <div className="kv"><span>Made after materials</span><span>{cedi(report.totals.madePesewas)}</span></div>
        </div>
        {report.materials.length ? <div className="grid-table usage-grid">
          <div className="grid-row grid-head"><span>Material</span><span>Used</span><span>Wasted</span><span>Cost</span><span>Jobs · sales</span><span>Made</span></div>
          {report.materials.map((m) => <div className="grid-row" key={m.materialItemId}>
            <span>{m.materialName}</span>
            <span>{m.used} {m.unit}</span>
            <span>{m.wasted} {m.unit}{m.wasted > 0 && <small className="muted"> {Object.entries(m.wasteByReason).map(([r, q]) => `${WASTE_LABELS[r] || r} ${q}`).join(', ')}</small>}</span>
            <span>{cedi(m.costPesewas)}</span>
            <span title={m.jobs.map((j) => j.jobNumber).join(', ')}>{m.jobs.length} · {cedi(m.salesPesewas)}</span>
            <span>{cedi(m.madePesewas)}</span>
          </div>)}
        </div> : <p className="muted">No materials were recorded in this period.</p>}
        <p className="muted">A job that used several materials appears under each one, so the material rows can add up to more than the total above.</p>
      </>}
    </section>
  );
}

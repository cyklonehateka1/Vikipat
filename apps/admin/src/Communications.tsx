import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from './api';
import { Empty, when } from './main';

type Notification = {
  id: string; orderId: string; channel: 'email' | 'whatsapp'; recipient: string; template: string;
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'; attempts: number; lastError: string;
  createdAt: string; updatedAt: string;
};

const errorText = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong. Please try again.';

export default function Communications({ notify }: { notify: (text: string) => void }) {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'failed' | 'sent' | 'pending'>('failed');

  async function load() {
    setLoading(true); setError('');
    try { setItems(await api.notifications<Notification[]>()); }
    catch (e) { setError(errorText(e)); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function retry(id: string) {
    setRetrying(id); setError('');
    try {
      await api.retryNotification(id);
      await load();
      notify('Notification retried');
    } catch (e) { setError(errorText(e)); }
    finally { setRetrying(null); }
  }

  const visible = items.filter((n) => filter === 'all' || n.status === filter);
  const failedCount = items.filter((n) => n.status === 'failed').length;

  if (loading) return <p className="muted" role="status">Loading messages…</p>;

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const byTemplate = [...new Set(items.map((n) => n.template + '|' + n.channel))].map((key) => {
    const [template, channel] = key.split('|');
    const group = items.filter((n) => n.template === template && n.channel === channel);
    return { template, channel, month: group.filter((n) => new Date(n.createdAt).getTime() >= monthStart).length, failed: group.filter((n) => n.status === 'failed').length };
  }).sort((x, y) => y.month - x.month);
  const label = (t: string) => t.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
  const channel = (c: string) => (c === 'whatsapp' ? 'WhatsApp' : 'Email');
  const counts = { failed: failedCount, pending: items.filter((n) => n.status === 'pending' || n.status === 'sending').length, sent: items.filter((n) => n.status === 'sent').length, all: items.length };

  return (
    <div className="comms view-enter">
      {error && <p className="alert" role="alert">{error}</p>}
      <section>
        <div className="list-head"><h3>Messages by type</h3></div>
        {byTemplate.length ? <div className="template-list">{byTemplate.map((t) => (
          <div className="template-row" key={t.template + t.channel}>
            <div><strong>{label(t.template)}</strong><span>{channel(t.channel)}, sent {t.month} {t.month === 1 ? 'time' : 'times'} this month</span></div>
            {t.failed > 0 ? <span className="status bad">{t.failed} failed</span> : <span className="status good">Delivering</span>}
          </div>
        ))}</div> : <p className="muted">No messages have been queued yet.</p>}
      </section>
      <section>
        <div className="list-head"><h3>Recently sent</h3></div>
        <div className="pills" style={{ marginBottom: 12 }}>
          {(['failed', 'pending', 'sent', 'all'] as const).map((f) => (
            <button key={f} className={(filter === f ? 'active ' : '') + (f === 'failed' && counts.failed ? 'tone-bad' : '')} onClick={() => setFilter(f)}>{f[0].toUpperCase() + f.slice(1)} · {counts[f]}</button>
          ))}
        </div>
        {visible.length ? (
          <div className="grid-table comms-grid">
            <div className="grid-row grid-head"><span>Message</span><span>Recipient</span><span>Channel</span><span>Status</span><span>When</span><span /></div>
            {visible.map((n) => (
              <div className="grid-row" key={n.id}>
                <div className="person"><strong>{label(n.template)}</strong>{n.lastError && <small className="bad-text">{n.lastError}</small>}</div>
                <span>{n.recipient}</span>
                <span>{channel(n.channel)}</span>
                <span className={'status ' + (n.status === 'sent' ? 'good' : n.status === 'failed' ? 'bad' : n.status === 'skipped' ? 'draft' : 'pending')}>{label(n.status)}</span>
                <span className="muted">{when(n.createdAt)}</span>
                {['pending', 'failed'].includes(n.status) ? <button className="manage" disabled={retrying === n.id} onClick={() => retry(n.id)}>{retrying === n.id ? 'Retrying…' : 'Retry'}</button> : <span />}
              </div>
            ))}
          </div>
        ) : (
          <Empty icon={<RefreshCw />} title="Nothing here" copy="No messages match this filter." />
        )}
      </section>
    </div>
  );
}

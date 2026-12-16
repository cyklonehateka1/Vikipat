import { AlertTriangle, CalendarClock, CircleDollarSign, Hourglass, Inbox, UserX } from 'lucide-react';
import { money } from './main';

type Job = { id: string; jobNumber: string; customerName: string; title: string; stage: string; assignedTo: string; dueDate: string };
type Order = { id: string; status: string; paymentStatus: string; totalPesewas: number; outstandingPesewas?: number; payLater?: boolean; requiresReview?: boolean };
type Props = { jobs: Job[]; orders: Order[]; newQuotes: number; go: (view: 'operations' | 'orders' | 'quotes') => void };

const OPEN = (job: Job) => !['deliver', 'cancelled'].includes(job.stage);
const dayStart = () => new Date(new Date().toDateString()).getTime();
const dueIn = (job: Job) => (job.dueDate ? Math.round((new Date(job.dueDate + 'T00:00:00').getTime() - dayStart()) / 86400000) : null);

/** A plain "what needs attention today" page for the desk. No revenue figures. */
export default function Today({ jobs, orders, newQuotes, go }: Props) {
  const open = jobs.filter(OPEN);
  const overdue = open.filter(job => (dueIn(job) ?? 1) < 0);
  const dueToday = open.filter(job => dueIn(job) === 0);
  const waiting = open.filter(job => job.stage === 'client_review');
  const blocked = open.filter(job => job.stage === 'blocked');
  const unassigned = open.filter(job => !job.assignedTo);
  const unpaid = orders.filter(order => (order.outstandingPesewas ?? (order.paymentStatus === 'paid' ? 0 : order.totalPesewas)) > 0 && order.status !== 'cancelled' && !order.requiresReview);
  const unpaidTotal = unpaid.reduce((sum, order) => sum + (order.outstandingPesewas ?? order.totalPesewas), 0);
  const laterCount = unpaid.filter(order => order.payLater).length;
  const tiles = [
    { icon: <AlertTriangle />, label: 'Overdue jobs', value: overdue.length, tone: overdue.length ? 'bad' : '', to: 'operations' as const },
    { icon: <CalendarClock />, label: 'Due today', value: dueToday.length, tone: '', to: 'operations' as const },
    { icon: <Hourglass />, label: 'Waiting on the client', value: waiting.length, tone: '', to: 'operations' as const },
    { icon: <AlertTriangle />, label: 'Blocked jobs', value: blocked.length, tone: blocked.length ? 'bad' : '', to: 'operations' as const },
    { icon: <UserX />, label: 'Not assigned yet', value: unassigned.length, tone: '', to: 'operations' as const },
    { icon: <CircleDollarSign />, label: 'Orders not fully paid', value: unpaid.length, note: unpaid.length ? money(unpaidTotal) + ' still owed' + (laterCount ? ` · ${laterCount} pay later` : '') : '', tone: '', to: 'orders' as const },
    { icon: <Inbox />, label: 'New quote requests', value: newQuotes, tone: '', to: 'quotes' as const },
  ];
  const urgent = [...overdue, ...dueToday].slice(0, 12);
  return <div className="today view-enter">
    <div className="mini-tiles">
      {tiles.map(tile => <button type="button" key={tile.label} className={'surface today-tile' + (tile.tone ? ' ' + tile.tone : '')} onClick={() => go(tile.to)}>
        <span className="today-icon">{tile.icon}</span>
        <strong>{tile.value}</strong>
        <span>{tile.label}</span>
        {'note' in tile && tile.note ? <small>{tile.note}</small> : null}
      </button>)}
    </div>
    <section className="surface today-list">
      <h3>Overdue and due today</h3>
      {urgent.length ? urgent.map(job => <button type="button" key={job.id} className="today-row" onClick={() => go('operations')}>
        <strong>{job.jobNumber}</strong>
        <span>{job.customerName} · {job.title}</span>
        <span className={'status ' + ((dueIn(job) ?? 0) < 0 ? 'bad' : 'warn')}>{(dueIn(job) ?? 0) < 0 ? 'Overdue' : 'Due today'}</span>
        <small>{job.assignedTo || 'Unassigned'}</small>
      </button>) : <p className="muted">Nothing is overdue or due today.</p>}
    </section>
  </div>;
}

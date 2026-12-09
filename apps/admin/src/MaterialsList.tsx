import { useState } from 'react';
import { Search } from 'lucide-react';
import type { MaterialItem } from './main';

/** Read-only stock list for staff who can see materials but not change them. */
export default function MaterialsList({ materials }: { materials: MaterialItem[] }) {
  const [query, setQuery] = useState('');
  const shown = materials.filter(item => item.name.toLowerCase().includes(query.toLowerCase()));
  return <div className="view-enter">
    <div className="toolbar"><label className="search-box"><Search size={14}/><input placeholder="Search materials" aria-label="Search materials" value={query} onChange={e => setQuery(e.target.value)}/></label></div>
    <div className="grid-table">
      <div className="grid-row grid-head"><span>Material</span><span className="num">In stock</span><span className="num">Low at</span><span/></div>
      {shown.map(item => <div key={item.id} className="grid-row">
        <span><strong>{item.name}</strong></span>
        <span className="num">{item.stockQuantity} {item.unit}</span>
        <span className="num">{item.lowStockThreshold} {item.unit}</span>
        <span>{item.lowStock ? <span className="status bad">Low</span> : null}</span>
      </div>)}
      {!shown.length && <p className="muted">No materials match.</p>}
    </div>
    <p className="muted">Only the administrator changes stock.</p>
  </div>;
}

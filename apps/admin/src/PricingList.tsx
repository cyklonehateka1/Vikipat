import { useState } from 'react';
import { Calculator } from 'lucide-react';
import type { PricingRule } from './PricingStudio';

const cedis = (pesewas: number) => (pesewas / 100).toFixed(2);

/** Read-only view of the service price list, for staff who can see prices but not change them. */
export default function PricingList({ rules }: { rules: PricingRule[] }) {
  const [query, setQuery] = useState('');
  const shown = rules.filter(rule => rule.name.toLowerCase().includes(query.toLowerCase()));
  return <div className="pricing view-enter">
    <div className="pricing-main">
      <div className="toolbar"><label className="search-box"><Calculator size={14}/><input placeholder="Search services" aria-label="Search services" value={query} onChange={e => setQuery(e.target.value)}/></label></div>
      <div className="grid-table rates-grid">
        <div className="grid-row grid-head"><span>Service</span><span className="num">Employee</span><span className="num">Marketer</span><span className="num">Affiliate</span><span className="num">Walk in</span><span className="num">Online</span></div>
        {shown.map(rule => <div key={rule.id} className="grid-row">
          <span><strong>{rule.name}</strong>{!rule.allowCustomSize && rule.fixedSizes.length > 0 && <small className="muted"> {rule.fixedSizes.map(size => size.label).join(', ')}</small>}</span>
          <span className="num">{cedis(rule.employeeRatePesewas)}</span>
          <span className="num">{cedis(rule.marketerRatePesewas)}</span>
          <span className="num">{cedis(rule.affiliateRatePesewas)}</span>
          <span className="num">{cedis(rule.walkInRatePesewas)}</span>
          <span className="num">{cedis(rule.onlineRatePesewas)}</span>
        </div>)}
        {!shown.length && <p className="muted">No services match.</p>}
      </div>
      <p className="muted rates-note">Rates are GH₵ per square foot. Only the administrator can change them.</p>
    </div>
  </div>;
}

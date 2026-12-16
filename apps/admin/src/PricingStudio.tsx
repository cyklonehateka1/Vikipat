import FinishingStudio from './FinishingStudio';
import SecretarialStudio from './SecretarialStudio';
import { useEffect, useRef, useState } from 'react';
import { Calculator, Check, FlaskConical, History, Plus, Ruler, Save, Trash2 } from 'lucide-react';
import { api } from './api';
import { ConfirmDialog } from './dialogs';

export type PricingDraft={id:string;baseVersion:number;employeeRatePesewas:number;marketerRatePesewas:number;affiliateRatePesewas:number;walkInRatePesewas:number;onlineRatePesewas:number;designMinimumPesewas:number;roundingMode:'nearest_cedi'|'up_to_cedi';rolls:RollWidth[];rollLengthMetres:number;changeNote:string;updatedAt:string};
export type RollWidth={feet:number;inches:number;billAtRoll?:boolean;billAnyWidth?:boolean};
export type MaterialSize={label:string;width:number;height:number;unit:'ft'|'in'};
export type PricingRule={id:string;code:string;name:string;material:string;version:number;allowCustomSize:boolean;fixedSizes:MaterialSize[];employeeRatePesewas:number;marketerRatePesewas:number;affiliateRatePesewas:number;walkInRatePesewas:number;onlineRatePesewas:number;designMinimumPesewas:number;roundingMode:'nearest_cedi'|'up_to_cedi';rolls:RollWidth[];rollLengthMetres:number;active:boolean;updatedAt:string;draft:PricingDraft|null};
type PricingResult={rollFeet:number|null;rollWidthInches:number|null;billedWidthInches:number;billedHeightInches:number;disposition:string;totalAreaSqFt:number;basePesewas:number;totalPesewas:number;ratePesewasPerSqFt:number};
type Props={rules:PricingRule[];onReload:()=>Promise<void>;notify:(text:string)=>void};

const errorText=(error:unknown)=>error instanceof Error?error.message:'Something went wrong. Please try again.';
type RollRow={feet:string;inches:string;charge:'entered'|'full'|'always'};
const toRows=(rolls:RollWidth[]):RollRow[]=>(rolls||[]).map(r=>({feet:String(r.feet),inches:String(r.inches),charge:r.billAtRoll?(r.billAnyWidth?'always':'full'):'entered'}));
const fromRows=(rows:RollRow[]):RollWidth[]=>rows.map(r=>({feet:Number(r.feet),inches:Number(r.inches),...(r.charge==='entered'?{}:{billAtRoll:true,...(r.charge==='always'?{billAnyWidth:true}:{})})}));
const rowsValid=(rows:RollRow[])=>rows.every(r=>Number(r.feet)>0&&Number(r.inches)>0)&&new Set(rows.map(r=>Number(r.feet))).size===rows.length;
const sameRolls=(a:RollWidth[],b:RollWidth[])=>JSON.stringify([...a].sort((x,y)=>x.feet-y.feet))===JSON.stringify([...b].sort((x,y)=>x.feet-y.feet));

function RollEditor({rows,length,onRows,onLength}:{rows:RollRow[];length:string;onRows:(rows:RollRow[])=>void;onLength:(value:string)=>void}){
  const valid=rowsValid(rows);
  const sorted=[...rows].filter(r=>Number(r.feet)>0&&Number(r.inches)>0).sort((a,b)=>Number(a.feet)-Number(b.feet));
  const update=(index:number,patch:Partial<RollRow>)=>onRows(rows.map((row,i)=>i===index?{...row,...patch}:row));
  return <div className="pricing-rolls">
    <h4>Roll widths</h4>
    <p className="muted">The widths this material comes in. A job is cut from the narrowest roll that fits its width. Each roll is charged on the size entered, or on the roll's real width: for a job entered in feet (so a 9 ft job on the 10 ft roll pays for 120 in), where a job entered in inches pays for the roll only when it is as wide as the roll (36 in on the 3 ft sticker roll = 40 in).</p>
    {rows.map((row,index)=><div className="pricing-roll-row" key={index}>
      <label>Sold as (ft)<input type="number" min="0.5" step="0.5" value={row.feet} onChange={e=>update(index,{feet:e.target.value})}/></label>
      <label>Real width (in)<input type="number" min="1" step="0.5" value={row.inches} onChange={e=>update(index,{inches:e.target.value})}/></label>
      <label>Charged on<select value={row.charge} onChange={e=>update(index,{charge:e.target.value as RollRow['charge']})}><option value="entered">Size entered</option><option value="full">Roll width, for a job as wide as the roll</option><option value="always">Roll width, for jobs entered in feet</option></select></label>
      <button type="button" className="button ghost" aria-label={`Remove the ${row.feet||''} ft roll`} onClick={()=>onRows(rows.filter((_,i)=>i!==index))}><Trash2/></button>
    </div>)}
    {rows.length<20&&<button type="button" className="button ghost" onClick={()=>onRows([...rows,{feet:'',inches:'',charge:'entered'}])}><Plus/>Add a roll width</button>}
    {!valid&&<p className="pricing-hint">Each roll needs a width and a size, and no size can be listed twice.</p>}
    {valid&&sorted.length>0&&<ul className="pricing-roll-example">{sorted.map((r,i)=><li key={i}><span>{i===0?`Up to ${r.feet} ft wide`:`Over ${sorted[i-1].feet} ft, up to ${r.feet} ft`}</span><strong>cut from the {r.inches} in roll</strong></li>)}<li><span>Over {sorted[sorted.length-1].feet} ft</span><strong>not accepted</strong></li></ul>}
    {valid&&!sorted.length&&<p className="muted">No rolls listed, so any width is accepted.</p>}
    <label className="pricing-roll-length">Standard roll length (m)<input type="number" min="1" step="1" value={length} onChange={e=>onLength(e.target.value)}/></label>
  </div>;
}
const cedis=(pesewas:number)=>String((pesewas/100).toFixed(2));
const pesewas=(value:string)=>Math.round(Number(value||0)*100);
/** A print job's price is whole cedis. */
const whole=(pesewas:number)=>(pesewas/100).toLocaleString('en-GH',{minimumFractionDigits:1,maximumFractionDigits:1});
const when=(value:string)=>new Intl.DateTimeFormat('en-GH',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value));

export default function PricingStudio({rules,onReload,notify}:Props){
  const[selectedId,setSelectedId]=useState(rules[0]?.id||'');
  const selected=rules.find(rule=>rule.id===selectedId)||rules[0];
  const[addingService,setAddingService]=useState(false);
  const[newService,setNewService]=useState({name:'',employee:'',marketer:'',affiliate:'',walkIn:'',online:'',designMinimum:'100.00',roundingMode:'nearest_cedi' as PricingRule['roundingMode']});
  const[newRolls,setNewRolls]=useState<RollRow[]>([]);
  const[newRollLength,setNewRollLength]=useState('50');
  const[serviceBusy,setServiceBusy]=useState(false);
  const[serviceError,setServiceError]=useState('');
  async function addService(e:React.FormEvent){
    e.preventDefault();setServiceBusy(true);setServiceError('');
    try{
      const created=await api.createPricingRule<PricingRule>({name:newService.name,employeeRatePesewas:pesewas(newService.employee),marketerRatePesewas:pesewas(newService.marketer),affiliateRatePesewas:pesewas(newService.affiliate),walkInRatePesewas:pesewas(newService.walkIn),onlineRatePesewas:pesewas(newService.online),designMinimumPesewas:pesewas(newService.designMinimum),roundingMode:newService.roundingMode,rolls:fromRows(newRolls),rollLengthMetres:Number(newRollLength)||50});
      setNewService({name:'',employee:'',marketer:'',affiliate:'',walkIn:'',online:'',designMinimum:'100.00',roundingMode:'nearest_cedi'});
      setNewRolls([]);setNewRollLength('50');
      setAddingService(false);
      await onReload();
      setSelectedId(created.id);
      notify('Service created');
    }catch(e){setServiceError(errorText(e))}finally{setServiceBusy(false)}
  }
  const newServiceToggle=<button type="button" className="button ghost" onClick={()=>setAddingService(!addingService)}><Plus/>{addingService?'Close':'New service'}</button>;
  const newServiceForm=<>
    {serviceError&&<div className="alert" role="alert">{serviceError}</div>}
    {addingService&&<form className="form-grid three" onSubmit={addService} style={{margin:'12px 0'}}>
      <label>Name<input required value={newService.name} onChange={e=>setNewService({...newService,name:e.target.value})}/></label>
      {(['employee','marketer','affiliate','walkIn','online'] as const).map(key=><label key={key}>{key} rate (GH₵/ft²)<input required type="number" min="0" step="0.01" value={newService[key]} onChange={e=>setNewService({...newService,[key]:e.target.value})}/></label>)}
      <label>Design minimum<input required type="number" min="100" step="0.01" value={newService.designMinimum} onChange={e=>setNewService({...newService,designMinimum:e.target.value})}/></label>
      <label>Rounding<select value={newService.roundingMode} onChange={e=>setNewService({...newService,roundingMode:e.target.value as PricingRule['roundingMode']})}><option value="nearest_cedi">Nearest cedi</option><option value="up_to_cedi">Always round up</option></select></label>
      <div className="form-wide"><RollEditor rows={newRolls} length={newRollLength} onRows={setNewRolls} onLength={setNewRollLength}/></div>
      <button className="button primary" disabled={serviceBusy||!rowsValid(newRolls)} type="submit">{serviceBusy?'Saving…':'Save service'}</button>
    </form>}
  </>;
  const[form,setForm]=useState({employee:'',marketer:'',affiliate:'',walkIn:'',online:'',designMinimum:'100.00',roundingMode:'nearest_cedi' as PricingRule['roundingMode'],rolls:[] as RollRow[],rollLength:'50',changeNote:''});
  const[test,setTest]=useState({width:'3',height:'3',unit:'ft',quantity:'1',priceBook:'online',needsDesign:false});
  const[result,setResult]=useState<PricingResult|null>(null);
  const[busy,setBusy]=useState<'save'|'test'|'publish'|'sizes'|''>('');
  type SizeRow={label:string;width:string;height:string;unit:'ft'|'in'};
  const[sizes,setSizes]=useState<{allowCustomSize:boolean;rows:SizeRow[]}>({allowCustomSize:true,rows:[]});
  const[error,setError]=useState('');
  const[query,setQuery]=useState('');
  const dirtyRef=useRef(false);

  useEffect(()=>{
    if(!selected)return;
    const source=selected.draft||selected;
    setForm({employee:cedis(source.employeeRatePesewas),marketer:cedis(source.marketerRatePesewas),affiliate:cedis(source.affiliateRatePesewas),walkIn:cedis(source.walkInRatePesewas),online:cedis(source.onlineRatePesewas),designMinimum:cedis(source.designMinimumPesewas),roundingMode:source.roundingMode,rolls:toRows(source.rolls),rollLength:String(source.rollLengthMetres||50),changeNote:selected.draft?.changeNote||''});
    setResult(null);setError('');
  },[selected?.id,selected?.draft?.updatedAt]);

  useEffect(()=>{
    if(!selected)return;
    setSizes({allowCustomSize:selected.allowCustomSize!==false,rows:(selected.fixedSizes||[]).map(size=>({label:size.label,width:String(size.width),height:String(size.height),unit:size.unit}))});
  },[selected?.id,selected?.updatedAt]);

  useEffect(()=>{
    const warn=(e:BeforeUnloadEvent)=>{if(dirtyRef.current)e.preventDefault();};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[]);

  if(!selected)return <div className="view-enter"><section className="surface"><div className="section-title"><div><h2>Print services</h2><p>No services yet</p></div>{newServiceToggle}</div>{newServiceForm}</section><section className="surface pricing-empty"><Calculator/><h2>No pricing rules</h2><p>Published service rates will appear here.</p></section></div>;
  const source=selected.draft||selected;
  const rollsOk=rowsValid(form.rolls)&&Number(form.rollLength)>=1;
  const ratesDirty=pesewas(form.employee)!==source.employeeRatePesewas||pesewas(form.marketer)!==source.marketerRatePesewas||pesewas(form.affiliate)!==source.affiliateRatePesewas||pesewas(form.walkIn)!==source.walkInRatePesewas||pesewas(form.online)!==source.onlineRatePesewas||pesewas(form.designMinimum)!==source.designMinimumPesewas||form.roundingMode!==source.roundingMode||!sameRolls(fromRows(form.rolls),source.rolls||[])||Number(form.rollLength)!==(source.rollLengthMetres||50);
  dirtyRef.current=ratesDirty;
  const[leaveTo,setLeaveTo]=useState<string|null>(null);
  const choose=(id:string)=>{if(id===selected.id)return;if(ratesDirty){setLeaveTo(id);return}setSelectedId(id);};
  const payload=()=>({employeeRatePesewas:pesewas(form.employee),marketerRatePesewas:pesewas(form.marketer),affiliateRatePesewas:pesewas(form.affiliate),walkInRatePesewas:pesewas(form.walkIn),onlineRatePesewas:pesewas(form.online),designMinimumPesewas:pesewas(form.designMinimum),roundingMode:form.roundingMode,rolls:fromRows(form.rolls),rollLengthMetres:Number(form.rollLength),changeNote:form.changeNote});
  async function save(){setBusy('save');setError('');try{await api.savePricingDraft(selected.id,payload());await onReload();notify('Pricing draft saved')}catch(e){setError(errorText(e))}finally{setBusy('')}}
  async function runTest(){setBusy('test');setError('');try{const draft=await api.savePricingDraft<PricingDraft>(selected.id,{...payload(),changeNote:form.changeNote.trim().length>=3?form.changeNote.trim():'Trying out rates'});await onReload();setResult(await api.testPricingDraft<PricingResult>(draft.id,{width:Number(test.width),height:Number(test.height),unit:test.unit,quantity:Number(test.quantity),priceBook:test.priceBook,needsDesign:test.needsDesign}))}catch(e){setError(errorText(e))}finally{setBusy('')}}
  const sizeRowsValid=sizes.rows.every(row=>row.label.trim()&&Number(row.width)>=0.1&&Number(row.height)>=0.1);
  const sizesValid=sizeRowsValid&&(sizes.allowCustomSize||sizes.rows.length>0);
  const updateRow=(index:number,patch:Partial<SizeRow>)=>setSizes({...sizes,rows:sizes.rows.map((row,i)=>i===index?{...row,...patch}:row)});
  async function saveSizes(){setBusy('sizes');setError('');try{await api.updatePricingCopy(selected.id,{allowCustomSize:sizes.allowCustomSize,fixedSizes:sizes.rows.map(row=>({label:row.label.trim(),width:Number(row.width),height:Number(row.height),unit:row.unit}))});await onReload();notify('Customer sizes saved')}catch(e){setError(errorText(e))}finally{setBusy('')}}
  async function publish(){if(!selected.draft)return;setBusy('publish');setError('');try{await api.publishPricingDraft(selected.draft.id);await onReload();notify('New pricing version published')}catch(e){setError(errorText(e))}finally{setBusy('')}}

  const shown=rules.filter(rule=>rule.name.toLowerCase().includes(query.toLowerCase()));
  const bookLabel:Record<string,string>={online:'Online',walk_in:'Walk in',marketer:'Marketer',affiliate:'Affiliate',employee:'Employee'};
  return <div className="pricing view-enter">{leaveTo&&<ConfirmDialog title="Unsaved changes" message={`Your rate changes to ${selected.name} are not saved. Leave them?`} confirmLabel="Leave without saving" onClose={()=>setLeaveTo(null)} onConfirm={()=>setSelectedId(leaveTo)}/>}
    <div className="pricing-main">
      <div className="toolbar"><label className="search-box"><Calculator size={14}/><input placeholder="Search rates" value={query} onChange={e=>setQuery(e.target.value)}/></label>{newServiceToggle}</div>
      {newServiceForm}
      <div className="grid-table rates-grid"><div className="grid-row grid-head"><span>Service</span><span className="num">Employee</span><span className="num">Marketer</span><span className="num">Affiliate</span><span className="num">Walk in</span><span className="num">Online</span><span/></div>{shown.map(rule=><div key={rule.id} className={'grid-row clickable'+(selected.id===rule.id?' selected':'')} onClick={()=>choose(rule.id)}><div className="person"><strong>{rule.name}</strong>{rule.allowCustomSize===false&&<small>Set sizes only</small>}</div><span className="num rate">{cedis(rule.employeeRatePesewas)}</span><span className="num rate">{cedis(rule.marketerRatePesewas)}</span><span className="num rate">{cedis(rule.affiliateRatePesewas)}</span><span className="num rate">{cedis(rule.walkInRatePesewas)}</span><span className="num rate">{cedis(rule.onlineRatePesewas)}</span><span className={'status '+(rule.draft?'pending':rule.active?'active':'draft')}>{rule.draft?'Draft':rule.active?'Active':'Off'}</span></div>)}</div>
      <p className="muted rates-note">Rates are GH₵ per square foot.</p>
      <section className="rate-editor">
        <div className="rate-editor-head"><div><h3>{selected.name}</h3><span className="muted">Version {selected.version} · updated {when(selected.updatedAt)}{selected.draft?' · unpublished draft':''}</span></div><History/></div>
        {error&&<div className="alert" role="alert">{error}</div>}
        <div className="pricing-rate-grid">{([['employee','Employee'],['marketer','Marketer'],['affiliate','Affiliate'],['walkIn','Walk in'],['online','Online']] as const).map(([key,label])=><label key={key}>{label}<input type="number" min="0" step="0.01" value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}/></label>)}</div>
        <div className="pricing-policy"><label>Design minimum (GH₵)<input type="number" min="100" step="0.01" value={form.designMinimum} onChange={e=>setForm({...form,designMinimum:e.target.value})}/></label><label>Rounding<select value={form.roundingMode} onChange={e=>setForm({...form,roundingMode:e.target.value as PricingRule['roundingMode']})}><option value="nearest_cedi">Nearest cedi</option><option value="up_to_cedi">Always round up</option></select></label></div>
        <RollEditor rows={form.rolls} length={form.rollLength} onRows={rolls=>setForm({...form,rolls})} onLength={rollLength=>setForm({...form,rollLength})}/>
        <label className="pricing-note">Reason for change<textarea value={form.changeNote} maxLength={300} onChange={e=>setForm({...form,changeNote:e.target.value})} placeholder="Example: Approved November walk in rate update"/></label>
        <div className="pricing-actions"><button type="button" className="button ghost" disabled={busy!==''||form.changeNote.trim().length<3||!rollsOk} onClick={save}><Save/>{busy==='save'?'Saving…':'Save draft'}</button><button type="button" className="button primary" disabled={busy!==''||!selected.draft} onClick={publish}><Check/>{busy==='publish'?'Publishing…':'Publish draft'}</button></div>
        {ratesDirty&&form.changeNote.trim().length<3&&<p className="pricing-hint">Add a reason for the change to save these rates.</p>}
        {ratesDirty&&form.changeNote.trim().length>=3&&<p className="pricing-hint">Rates not saved yet. Press Save draft.</p>}
        {!ratesDirty&&selected.draft&&<p className="pricing-hint">Draft saved. Orders keep using version {selected.version} until you publish it.</p>}
        <div className="pricing-sizes">
          <label className="sandbox-check"><input type="checkbox" checked={sizes.allowCustomSize} onChange={e=>setSizes({...sizes,allowCustomSize:e.target.checked})}/>Customers can enter a custom size</label>
          {!sizes.allowCustomSize&&<>
            <div className="pricing-size-rows">{sizes.rows.map((row,index)=><div className="pricing-size-row" key={index}>
              <label>Name<input value={row.label} maxLength={40} placeholder="A3" onChange={e=>updateRow(index,{label:e.target.value})}/></label>
              <label>Width<input type="number" min="0.1" step="0.1" value={row.width} onChange={e=>updateRow(index,{width:e.target.value})}/></label>
              <label>Height<input type="number" min="0.1" step="0.1" value={row.height} onChange={e=>updateRow(index,{height:e.target.value})}/></label>
              <label>Unit<select value={row.unit} onChange={e=>updateRow(index,{unit:e.target.value as 'ft'|'in'})}><option value="in">Inches</option><option value="ft">Feet</option></select></label>
              <button type="button" className="button ghost" aria-label={`Remove ${row.label||'size'}`} onClick={()=>setSizes({...sizes,rows:sizes.rows.filter((_,i)=>i!==index)})}><Trash2/></button>
            </div>)}</div>
            {sizes.rows.length<20&&<button type="button" className="button ghost" onClick={()=>setSizes({...sizes,rows:[...sizes.rows,{label:'',width:'',height:'',unit:'in'}]})}><Plus/>Add a size</button>}
            {!sizes.rows.length&&<p className="pricing-size-hint">Add at least one size.</p>}
          </>}
          <div className="pricing-actions"><button type="button" className="button ghost" disabled={busy!==''||!sizesValid} onClick={saveSizes}><Ruler/>{busy==='sizes'?'Saving…':'Save sizes'}</button></div>
        </div>
      </section>
      <FinishingStudio rules={rules.map(r=>({code:r.code,name:r.name}))} notify={notify}/>
      <SecretarialStudio notify={notify}/>
    </div>
    <aside className="pricing-panel side-panel">
      <div className="panel-head"><span className="muted">Try it</span><strong>{selected.name}</strong></div>
      <div className="try-fields"><label>Width<input type="number" min="0.1" value={test.width} onChange={e=>setTest({...test,width:e.target.value})}/></label><label>Height<input type="number" min="0.1" value={test.height} onChange={e=>setTest({...test,height:e.target.value})}/></label><label>Unit<select value={test.unit} onChange={e=>setTest({...test,unit:e.target.value})}><option value="ft">Feet</option><option value="in">Inches</option></select></label><label>Quantity<input type="number" min="1" step="1" value={test.quantity} onChange={e=>setTest({...test,quantity:e.target.value})}/></label><label>Price book<select value={test.priceBook} onChange={e=>setTest({...test,priceBook:e.target.value})}><option value="online">Online</option><option value="walk_in">Walk in</option><option value="marketer">Marketer</option><option value="affiliate">Affiliate</option><option value="employee">Employee</option></select></label><label className="sandbox-check"><input type="checkbox" checked={test.needsDesign} onChange={e=>setTest({...test,needsDesign:e.target.checked})}/>Needs design</label></div>
      <button type="button" className="button primary" disabled={busy!==''} onClick={runTest}><FlaskConical/>{busy==='test'?'Calculating…':'Calculate'}</button>
      {result&&<div className="kvs" aria-live="polite"><div className="kv"><span>Rate applied</span><span>{bookLabel[test.priceBook]}, GH₵ {cedis(result.ratePesewasPerSqFt)} / sq ft</span></div>{result.rollWidthInches!=null&&<div className="kv"><span>Cut from</span><span>{result.rollFeet} ft roll, priced on {result.billedWidthInches} × {result.billedHeightInches} in</span></div>}<div className="kv"><span>Area</span><span>{result.totalAreaSqFt} sq ft</span></div><div className="kv"><span>Base price</span><span>GH₵ {whole(result.basePesewas)}</span></div><div className="try-total"><span>Total</span><strong>GH₵ {whole(result.totalPesewas)}</strong></div><span className="muted">Rounded up to one decimal · {result.disposition.replaceAll('_',' ')}</span></div>}
    </aside>
  </div>;
}

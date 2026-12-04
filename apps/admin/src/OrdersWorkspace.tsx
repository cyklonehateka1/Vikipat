import React,{useEffect,useState} from 'react';
import {Plus,Search} from 'lucide-react';
import type {PricingRule} from './PricingStudio';
import {listCommands, subjectSyncStatus} from './offline/queue';
import type {QueuedCommand} from './offline/queue';
import {SyncStatusBadge} from './offline/SyncStatusBadge';
import OrderForm from './OrderForm';
import OrderDetails from './OrderDetails';
const money=(p:number)=>'GH₵ '+(p/100).toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2});
type Product={id:string;name:string;price:number;stock:number;status:string};
type Order={id:string;orderNumber:string;customerName:string;customerEmail:string;customerPhone:string;source:string;status:string;paymentStatus:string;totalPesewas:number;requiresReview:boolean;createdAt:string};
export default function OrdersWorkspace({orders,products,rules,onChanged,canRecordPayment,isAdmin=false,notify}:{orders:Order[];products:Product[];rules:PricingRule[];onChanged:()=>void;canRecordPayment:boolean;isAdmin?:boolean;notify?:(text:string)=>void}){
  const [creating,setCreating]=useState(false),[selected,setSelected]=useState(''),[search,setSearch]=useState(''),[commands,setCommands]=useState<QueuedCommand[]>([]);
  useEffect(()=>{listCommands().then(setCommands).catch(()=>setCommands([]));},[orders]);
  const [filter,setFilter]=useState<'all'|'review'|'awaiting'|'paid'>('all');
  if(selected)return <OrderDetails id={selected} onBack={()=>setSelected('')} onChanged={onChanged} canRecordPayment={canRecordPayment} isAdmin={isAdmin}/>;
  if(creating)return <OrderForm rules={rules} products={products} onCancel={()=>setCreating(false)} onCreated={id=>{setCreating(false);setSelected(id);onChanged();}} onQueued={()=>{setCreating(false);onChanged();notify?.('Order saved on this device, will sync when back online');}}/>;
  const groups={all:(o:Order)=>true,review:(o:Order)=>o.requiresReview||o.status==='pending_review',awaiting:(o:Order)=>o.paymentStatus!=='paid'&&o.status!=='cancelled',paid:(o:Order)=>o.paymentStatus==='paid'};
  const labels={all:'All',review:'Pending review',awaiting:'Awaiting payment',paid:'Paid'};
  const tone={all:'',review:'warn',awaiting:'bad',paid:'good'};
  const matches=orders.filter(o=>`${o.orderNumber} ${o.customerName} ${o.customerPhone} ${o.customerEmail}`.toLowerCase().includes(search.toLowerCase()));
  const rows=matches.filter(groups[filter]);
  const payTone=(s:string)=>s==='paid'?'paid':s==='part_paid'||s==='partially_paid'?'pending':'unpaid';
  const stageTone=(s:string)=>['completed','delivered','ready'].includes(s)?'good':s==='cancelled'?'draft':s==='pending_review'||s==='on_hold'?'warn':'info';
  return <div className="orders view-enter">
    <div className="toolbar"><label className="search-box"><Search size={14}/><input placeholder="Search orders, customers, phone" value={search} onChange={e=>setSearch(e.target.value)}/></label><button className="button primary" onClick={()=>setCreating(true)}><Plus/>New order</button></div>
    <div className="pills">{(Object.keys(groups) as (keyof typeof groups)[]).map(k=><button key={k} className={(filter===k?'active ':'')+'tone-'+tone[k]} onClick={()=>setFilter(k)}>{labels[k]} · {matches.filter(groups[k]).length}</button>)}</div>
    {rows.length?<div className="grid-table orders-grid"><div className="grid-row grid-head"><span>Order</span><span>Customer</span><span>Source</span><span>Payment</span><span>Status</span><span className="num">Total</span><span/></div>{rows.map(o=><div className="grid-row clickable" key={o.id} onClick={()=>setSelected(o.id)}><div className="person"><strong>{o.orderNumber}</strong><small>{new Intl.DateTimeFormat('en-GH',{day:'numeric',month:'short'}).format(new Date(o.createdAt))}</small></div><div className="person"><strong>{o.customerName}</strong><small>{o.customerPhone||o.customerEmail}</small></div><span>{o.source==='salesperson'?'Marketer':o.source.replace('_',' ').replace(/^./,c=>c.toUpperCase())}</span><span className={'status '+payTone(o.paymentStatus)}>{o.paymentStatus.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())}</span><span style={{display:'flex',gap:6,alignItems:'center',flexWrap:'wrap'}}><span className={'status '+stageTone(o.status)}>{o.status.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())}</span><SyncStatusBadge status={subjectSyncStatus(commands,'orderId',o.id)}/></span><span className="num">{money(o.totalPesewas)}</span><button className="manage" onClick={e=>{e.stopPropagation();setSelected(o.id)}}>Open</button></div>)}</div>:<div className="empty"><h3>No matching orders</h3><p>Create a counter order or change the filter.</p></div>}
  </div>;
}

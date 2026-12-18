import { useEffect, useState, type FormEvent } from 'react';
import { Lock, LockOpen, Plus, ShieldCheck, Palette, ClipboardList, Phone, Wrench, X } from 'lucide-react';
import { api } from './api';
import { PasswordInput } from './PasswordInput';

type Level = 'none'|'view'|'create'|'edit';
const LEVELS: {value:Level;label:string;hint:string}[] = [{value:'none',label:'None',hint:'Cannot open this menu'},{value:'view',label:'View',hint:'Can look, not change'},{value:'create',label:'Create',hint:'Can view and add new records'},{value:'edit',label:'Edit',hint:'Can view, add and change'}];
const MENU_GROUPS: {title:string;menus:[string,string][]}[] = [
  {title:'Front desk',menus:[['orders','Orders'],['customers','Customers'],['quotes','Quote requests'],['products','Catalogue'],['today','Today']]},
  {title:'Production',menus:[['operations','Operations'],['materials','Materials']]},
  {title:'Money',menus:[['finance','Finance'],['expenses','Expenses'],['pricing','Pricing studio']]},
  {title:'Business',menus:[['overview','Overview'],['analytics','Analytics'],['people','People and payroll'],['activity','Audit trail'],['settings','Settings'],['communications','Communications']]},
];
const MENU_LABELS: [string,string][] = MENU_GROUPS.flatMap(g=>g.menus);
const levelLabel = (level?:Level) => LEVELS.find(l=>l.value===(level??'none'))?.label ?? 'None';
type Department = {id:string; code:string; name:string};
type Staff = {id:string; name:string; email:string; role:string; isActive:boolean; mustChangePassword:boolean; departmentId:string|null; strict:boolean; financeWindowDays:number|null; access:Record<string,Level>; roleAccess:Record<string,Level>};
const labels: Record<string,string> = {admin:'Administrator', manager:'Manager', designer:'Designer', office_assistant:'Office assistant', secretary:'Secretary', production_operator:'Production operator'};
const roleIcon: Record<string,typeof ShieldCheck> = {admin:ShieldCheck, manager:ClipboardList, designer:Palette, office_assistant:ClipboardList, secretary:Phone, production_operator:Wrench};
const descriptions: Record<string,string> = {
  manager:'Orders, production, customers and materials. Nothing in finance, pricing or reports.',
  designer:'Design jobs, self-review designs, and add production notes.',
  office_assistant:'Manage orders, mark jobs delivered, and add production notes.',
  secretary:'Manage orders, record client approvals, record payments, and add production notes.',
  production_operator:'Produce, finish, and deliver jobs, and add production notes.',
};
const DEPARTMENT_COLOR:Record<string,[string,string]> = {large_format:['#1177BF','#E6F0F8'], customization_branding:['#C2622A','#FBE9DD'], secretarial:['#0F766E','#DCEFEC']};
const message = (error:unknown) => error instanceof Error ? error.message : 'Request failed. Please try again.';
const initials = (name:string) => name.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase();

function DeptPill({department}:{department?:Department}) {
  if (!department) return <span className="muted-cell">None</span>;
  const [color,soft] = DEPARTMENT_COLOR[department.code] || ['#4A473F','#F0EFEB'];
  return <span className="dept-pill" style={{color,background:soft}}>{department.name}</span>;
}

function RoleLabel({role}:{role:string}) {
  const Icon = roleIcon[role] || ShieldCheck;
  return <span className="role-label"><Icon/>{labels[role]||role}</span>;
}

function StaffEditor({person,roles,departments,onUpdate,onClose}:{person:Staff;roles:string[];departments:Department[];onUpdate:(person:Staff)=>void;onClose:()=>void}) {
  const initialDepartmentId = person.departmentId ?? departments[0]?.id ?? '';
  const [role,setRole] = useState(person.role);
  const [active,setActive] = useState(person.isActive);
  const [departmentId,setDepartmentId] = useState(initialDepartmentId);
  const [strict,setStrict] = useState(person.strict);
  const [financeWindowDays,setFinanceWindowDays] = useState<number|null>(person.financeWindowDays);
  const [access,setAccess] = useState<Record<string,Level>>(person.access);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const roleDefaults = role === person.role ? person.roleAccess : null;
  const levelOf = (menu:string):Level => access[menu] ?? 'none';
  function chooseRole(next:string) { setRole(next); if (next !== person.role) setAccess(Object.fromEntries(MENU_LABELS.map(([m])=>[m,'none'])) as Record<string,Level>); }
  const differs = MENU_LABELS.some(([m])=>levelOf(m)!==(person.roleAccess[m]??'none'));
  const accessChanged = JSON.stringify(MENU_LABELS.map(([m])=>levelOf(m))) !== JSON.stringify(MENU_LABELS.map(([m])=>person.access[m] ?? 'none'));
  const changed = accessChanged || role !== person.role || active !== person.isActive || departmentId !== initialDepartmentId || strict !== person.strict || financeWindowDays !== person.financeWindowDays;
  async function save() {
    setBusy(true); setError('');
    try { onUpdate(await api.updateStaff<Staff>(person.id,{role,isActive:active,departmentId,strict,financeWindowDays:role==='secretary'?financeWindowDays:null,access:role===person.role?access:undefined})); onClose(); }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  const [newPassword,setNewPassword] = useState('');
  const [resetDone,setResetDone] = useState(false);
  async function resetPassword() {
    setBusy(true); setError(''); setResetDone(false);
    try { onUpdate(await api.resetStaffPassword<Staff>(person.id,newPassword)); setNewPassword(''); setResetDone(true); }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  return <div className="staff-editor">
    <label>Role<select value={role} disabled={busy} onChange={e=>chooseRole(e.target.value)}>{roles.map(r=><option key={r} value={r}>{labels[r]||r}</option>)}</select></label>
    <label>Department<select value={departmentId} disabled={busy} onChange={e=>setDepartmentId(e.target.value)}>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <label>Coupling<select value={strict?'strict':'loose'} disabled={busy} onChange={e=>setStrict(e.target.value==='strict')}><option value="strict">Strict, own department only</option><option value="loose">Loose, can work across departments</option></select></label>
    {role==='secretary'&&<label>Finance window<select value={financeWindowDays ?? ''} disabled={busy} onChange={e=>setFinanceWindowDays(e.target.value?Number(e.target.value):null)}><option value="">None</option><option value={7}>7 days</option><option value={30}>30 days</option></select></label>}
    <label>Access<select value={active?'active':'inactive'} disabled={busy} onChange={e=>setActive(e.target.value==='active')}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
    {role===person.role?<div className="access-matrix">
      <div className="access-head">
        <div><h4>Menu access</h4><p>Starts from the {labels[role]||role} role. Each level includes the one before it.</p></div>
        {differs&&<button type="button" className="button ghost" disabled={busy} onClick={()=>setAccess({...person.roleAccess})}>Reset to role default</button>}
      </div>
      {MENU_GROUPS.map(group=><section key={group.title} className="access-group">
        <h5>{group.title}</h5>
        {group.menus.map(([menu,label])=>{const current=levelOf(menu);const base=person.roleAccess[menu]??'none';return <div key={menu} className="access-row" role="radiogroup" aria-label={label}>
          <span className="access-name">{label}{current!==base&&<small title={`Role default: ${levelLabel(base)}`}>Changed</small>}</span>
          <div className="level-picker">{LEVELS.map(l=><button type="button" key={l.value} role="radio" aria-checked={current===l.value} title={l.hint} disabled={busy} className={(current===l.value?'on ':'')+'lv-'+l.value} onClick={()=>setAccess({...access,[menu]:l.value})}>{l.label}</button>)}</div>
        </div>})}
      </section>)}
    </div>:<div className="access-matrix"><div className="access-head"><div><h4>Menu access</h4><p>Save the new role first. You can then fine-tune each menu for this person.</p></div></div></div>}
    {person.mustChangePassword&&<div className="staff-reset">
      <label>New temporary password<PasswordInput autoComplete="new-password" minLength={12} maxLength={72} value={newPassword} disabled={busy} onChange={e=>{setNewPassword(e.target.value);setResetDone(false);}}/><small>{resetDone?'Password replaced. Share it directly; they must change it at first sign-in.':'Only available until they sign in for the first time. 12 to 72 characters.'}</small></label>
      <button className="button ghost" disabled={busy||newPassword.length<12} onClick={resetPassword}>Set new password</button>
    </div>}
    <div className="staff-editor-actions">
      {error&&<p role="alert" className="alert">{error}</p>}
      <span className="muted">Saving signs this person out of existing sessions.</span>
      <button className="button ghost" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="button primary" disabled={!changed||busy} onClick={save}>{busy?'Saving…':'Save access'}</button>
    </div>
  </div>;
}

export default function StaffManagement() {
  const [staff,setStaff] = useState<Staff[]>([]);
  const [roles,setRoles] = useState<string[]>([]);
  const [departments,setDepartments] = useState<Department[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [success,setSuccess] = useState('');
  const [managing,setManaging] = useState<string|null>(null);
  const [adding,setAdding] = useState(false);
  const [form,setForm] = useState({name:'',email:'',role:'production_operator',temporaryPassword:'',departmentId:'',strict:true,financeWindowDays:null as number|null});
  async function load() {
    setLoading(true); setError('');
    try {
      const data=await api.staff<{staff:Staff[];roles:string[];departments:Department[]}>();
      setStaff(data.staff); setRoles(data.roles); setDepartments(data.departments);
      setForm(current=>({...current, departmentId: current.departmentId || data.departments[0]?.id || ''}));
    }
    catch (error) { setError(message(error)); }
    finally { setLoading(false); }
  }
  useEffect(()=>{void load()},[]);
  async function create(event:FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('');
    try {
      const person=await api.createStaff<Staff>({...form, financeWindowDays: form.role==='secretary'?form.financeWindowDays:null});
      setStaff(current=>[...current,person]);
      setForm({...form,name:'',email:'',temporaryPassword:''});
      setAdding(false);
      setSuccess(`Account created for ${person.name}. Share the temporary password directly; they must replace it at first sign-in.`);
    } catch (error) {setError(message(error))}
    finally {setBusy(false)}
  }
  if(loading)return <p className="muted" role="status">Loading staff accounts…</p>;
  const departmentOf=(id:string|null)=>departments.find(d=>d.id===id);
  return <div className="view-enter staff-view">
    <div className="toolbar">
      <span className="muted">{staff.filter(person=>person.isActive).length} active accounts</span>
      <button className="button primary" onClick={()=>setAdding(!adding)}>{adding?<><X/>Close</>:<><Plus/>Add staff member</>}</button>
    </div>
    {success&&<p role="status" className="staff-success">{success}</p>}
    {error&&<div className="alert" role="alert">{error} <button className="button ghost" onClick={load}>Reload staff</button></div>}
    {adding&&<form onSubmit={create} className="staff-add">
      <h3>Add a staff member</h3>
      <div className="staff-add-grid">
        <label>Full name<input value={form.name} minLength={2} maxLength={120} onChange={e=>setForm({...form,name:e.target.value})} required/></label>
        <label>Email address<input type="email" value={form.email} maxLength={254} onChange={e=>setForm({...form,email:e.target.value})} required/></label>
        <label>Role<select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}>{roles.map(role=><option key={role} value={role}>{labels[role]||role}</option>)}</select><small>{descriptions[form.role]}</small></label>
        <label>Department<select value={form.departmentId} onChange={e=>setForm({...form,departmentId:e.target.value})}>{departments.map(department=><option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
        <label>Coupling<select value={form.strict?'strict':'loose'} onChange={e=>setForm({...form,strict:e.target.value==='strict'})}><option value="strict">Strict, own department only</option><option value="loose">Loose, can work across departments</option></select></label>
        {form.role==='secretary'&&<label>Finance window<select value={form.financeWindowDays ?? ''} onChange={e=>setForm({...form,financeWindowDays:e.target.value?Number(e.target.value):null})}><option value="">None</option><option value={7}>7 days</option><option value={30}>30 days</option></select></label>}
        <label>Temporary password<PasswordInput autoComplete="new-password" minLength={12} maxLength={72} value={form.temporaryPassword} onChange={e=>setForm({...form,temporaryPassword:e.target.value})} required/><small>12 to 72 characters.</small></label>
      </div>
      <button className="button primary" disabled={busy||!roles.length||!form.departmentId}>{busy?'Creating account…':'Create staff account'}</button>
    </form>}
    <div className="grid-table staff-grid">
      <div className="grid-row grid-head"><span/><span>Person</span><span>Role</span><span>Department</span><span>Coupling</span><span>Finance window</span><span/></div>
      {staff.map(person=><div key={person.id+person.role+person.isActive+person.departmentId+person.strict+person.financeWindowDays}>
        <div className={'grid-row'+(managing===person.id?' selected':'')+(person.isActive?'':' inactive')}>
          <span className="avatar lg">{initials(person.name)}</span>
          <div className="person"><strong>{person.name}</strong><small>{person.email}</small>{person.mustChangePassword&&<small>Must change password at first sign-in</small>}{!person.isActive&&<small>Inactive</small>}</div>
          <RoleLabel role={person.role}/>
          {person.role==='admin'?<span className="muted-cell">All departments</span>:<DeptPill department={departmentOf(person.departmentId)}/>}
          {person.role==='admin'?<span className="muted-cell">Not applicable</span>:person.strict?<span className="coupling"><Lock/>Strict</span>:<span className="coupling loose"><LockOpen/>Loose</span>}
          {person.role==='secretary'&&person.financeWindowDays?<strong className="window">{person.financeWindowDays} days</strong>:<span className="muted-cell">Not applicable</span>}
          {person.role==='admin'?<span/>:<button className={managing===person.id?'manage active':'manage'} onClick={()=>setManaging(managing===person.id?null:person.id)}>Manage</button>}
        </div>
        {managing===person.id&&<StaffEditor person={person} roles={roles} departments={departments} onClose={()=>setManaging(null)} onUpdate={updated=>{setStaff(current=>current.map(p=>p.id===updated.id?updated:p));setSuccess(`Access updated for ${updated.name}. Existing sessions have been revoked.`)}}/>}
      </div>)}
      {!staff.length&&!error&&<p className="muted">No staff accounts yet.</p>}
    </div>
  </div>;
}

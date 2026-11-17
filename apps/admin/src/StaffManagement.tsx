import { useEffect, useState, type FormEvent } from 'react';
import { api } from './api';

type Department = {id:string; code:string; name:string};
type Staff = {id:string; name:string; email:string; role:string; isActive:boolean; mustChangePassword:boolean; departmentId:string|null; strict:boolean; financeWindowDays:number|null};
const labels: Record<string,string> = {admin:'Administrator', designer:'Designer', office_assistant:'Office assistant', secretary:'Secretary', production_operator:'Production operator'};
const descriptions: Record<string,string> = {
  designer:'Design jobs, self-review designs, and add production notes.',
  office_assistant:'Manage orders, mark jobs delivered, and add production notes.',
  secretary:'Manage orders, record client approvals, record payments, and add production notes.',
  production_operator:'Produce, finish, and deliver jobs, and add production notes.',
};
const message = (error:unknown) => error instanceof Error ? error.message : 'Request failed. Please try again.';
const DEPARTMENT_COLOR:Record<string,string> = {large_format:'#1177BF', customization_branding:'#C2622A', secretarial:'#0F766E'};
function DepartmentDot({departments,id}:{departments:Department[];id:string}){const code=departments.find(d=>d.id===id)?.code;return <i aria-hidden style={{display:'inline-block',width:7,height:7,borderRadius:999,marginRight:6,background:code?DEPARTMENT_COLOR[code]||'var(--color-subtle)':'transparent'}}/>}

function StaffRow({person,roles,departments,onUpdate}:{person:Staff;roles:string[];departments:Department[];onUpdate:(person:Staff)=>void}) {
  const initialDepartmentId = person.departmentId ?? departments[0]?.id ?? '';
  const [role,setRole] = useState(person.role);
  const [active,setActive] = useState(person.isActive);
  const [departmentId,setDepartmentId] = useState(initialDepartmentId);
  const [strict,setStrict] = useState(person.strict);
  const [financeWindowDays,setFinanceWindowDays] = useState<number|null>(person.financeWindowDays);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const changed = role !== person.role || active !== person.isActive || departmentId !== initialDepartmentId || strict !== person.strict || financeWindowDays !== person.financeWindowDays;
  async function save() {
    setBusy(true); setError('');
    try { onUpdate(await api.updateStaff<Staff>(person.id,{role,isActive:active,departmentId,strict,financeWindowDays:role==='secretary'?financeWindowDays:null})); }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  if (person.role==='admin') return <tr><td><strong>{person.name}</strong><small>{person.email}</small></td><td>{labels.admin}</td><td>—</td><td>Active</td><td/></tr>;
  return <tr>
    <td><strong>{person.name}</strong><small>{person.email}</small>{person.mustChangePassword&&<small>First sign-in password change required</small>}</td>
    <td><select aria-label={'Role for '+person.name} value={role} disabled={busy} onChange={e=>setRole(e.target.value)}>{roles.map(role=><option key={role} value={role}>{labels[role]||role}</option>)}</select></td>
    <td style={{display:'flex',alignItems:'center'}}><DepartmentDot departments={departments} id={departmentId}/><select aria-label={'Department for '+person.name} value={departmentId} disabled={busy} onChange={e=>setDepartmentId(e.target.value)}>{departments.map(department=><option key={department.id} value={department.id}>{department.name}</option>)}</select></td>
    <td><label className="check-label"><input type="checkbox" checked={!strict} disabled={busy} onChange={e=>setStrict(!e.target.checked)}/>Loosely coupled</label></td>
    <td>{role==='secretary'&&<select aria-label={'Finance visibility window for '+person.name} value={financeWindowDays ?? ''} disabled={busy} onChange={e=>setFinanceWindowDays(e.target.value?Number(e.target.value):null)}><option value="">None</option><option value={7}>7 days</option><option value={30}>30 days</option></select>}</td>
    <td><label className="check-label"><input type="checkbox" checked={active} disabled={busy} onChange={e=>setActive(e.target.checked)}/>{active?'Active':'Inactive'}</label></td>
    <td><button className="button ghost" disabled={!changed||busy} onClick={save}>{busy?'Saving…':'Save access'}</button>{error&&<p role="alert" className="alert">{error}</p>}</td>
  </tr>;
}

export default function StaffManagement() {
  const [staff,setStaff] = useState<Staff[]>([]);
  const [roles,setRoles] = useState<string[]>([]);
  const [departments,setDepartments] = useState<Department[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [success,setSuccess] = useState('');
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
      setSuccess(`Account created for ${person.name}. Share the temporary password directly; they must replace it at first sign-in.`);
    } catch (error) {setError(message(error))}
    finally {setBusy(false)}
  }
  if(loading)return <section className="surface staff-access" role="status">Loading staff accounts…</section>;
  return <div className="view-enter staff-access-view">
    <section className="surface staff-access">
      <div className="section-title"><div><h2>Staff access</h2><p>Give each person the access their production work needs.</p></div><span className="category-chip">{staff.filter(person=>person.isActive).length} active accounts</span></div>
      <p>All operational roles can view the production board and job activity. Finance, pricing, catalogue, settings, and staff management are reserved for administrators.</p>
      <p>Saving an access change signs that person out. Administrator access cannot be changed here.</p>
      {success&&<p role="status" className="staff-success">{success}</p>}
      {error&&<div className="alert" role="alert">{error}<button className="button ghost" onClick={load}>Reload staff</button></div>}
      <div className="data-table"><table><thead><tr><th>Person</th><th>Role</th><th>Department</th><th>Coupling</th><th>Finance window</th><th>Access</th><th>Action</th></tr></thead><tbody>{staff.map(person=><StaffRow key={person.id+person.role+person.isActive+person.departmentId+person.strict+person.financeWindowDays} person={person} roles={roles} departments={departments} onUpdate={updated=>{setStaff(current=>current.map(person=>person.id===updated.id?updated:person));setSuccess(`Access updated for ${updated.name}. Existing sessions have been revoked.`)}}/>)}</tbody></table></div>
      {!staff.length&&!error&&<p>No staff accounts yet.</p>}
    </section>
    <section className="surface staff-access">
      <div className="section-title"><div><h2>Add a staff member</h2><p>Use their work email and a temporary password.</p></div></div>
      <form onSubmit={create} className="staff-access-form">
        <div className="form-grid two"><label>Full name<input value={form.name} minLength={2} maxLength={120} onChange={e=>setForm({...form,name:e.target.value})} required/></label><label>Email address<input type="email" value={form.email} maxLength={254} onChange={e=>setForm({...form,email:e.target.value})} required/></label></div>
        <div className="form-grid two"><label>Role<select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}>{roles.map(role=><option key={role} value={role}>{labels[role]||role}</option>)}</select><small>{descriptions[form.role]}</small></label><label>Department<span style={{display:'flex',alignItems:'center'}}><DepartmentDot departments={departments} id={form.departmentId}/><select value={form.departmentId} onChange={e=>setForm({...form,departmentId:e.target.value})}>{departments.map(department=><option key={department.id} value={department.id}>{department.name}</option>)}</select></span></label></div>
        <div className="form-grid two">
          <label className="check-label"><input type="checkbox" checked={!form.strict} onChange={e=>setForm({...form,strict:!e.target.checked})}/>Loosely coupled (can be assigned work in other departments)</label>
          {form.role==='secretary'&&<label>Finance visibility window<select value={form.financeWindowDays ?? ''} onChange={e=>setForm({...form,financeWindowDays:e.target.value?Number(e.target.value):null})}><option value="">None</option><option value={7}>7 days</option><option value={30}>30 days</option></select></label>}
        </div>
        <label>Temporary password<input type="password" autoComplete="new-password" minLength={12} maxLength={72} value={form.temporaryPassword} onChange={e=>setForm({...form,temporaryPassword:e.target.value})} required/><small>12–72 characters, including uppercase, lowercase, a number, and a symbol. No invitation email is sent.</small></label>
        <button className="button primary" disabled={busy||!roles.length||!form.departmentId}>{busy?'Creating account…':'Create staff account'}</button>
      </form>
    </section>
  </div>;
}

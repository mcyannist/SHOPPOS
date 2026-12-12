import {useEffect,useState} from 'react'
import {sb} from './supabase'
import {getQ,flush} from './offline'

const useOnline=()=>{const [on,setOn]=useState(navigator.onLine);useEffect(()=>{const u=()=>setOn(navigator.onLine);addEventListener('online',u);addEventListener('offline',u);return()=>{removeEventListener('online',u);removeEventListener('offline',u)}},[]);return on}
const Head=({t,d,children})=><div className="sr"><div><h1 style={{margin:0}}>{t}</h1><p className="mu" style={{margin:'4px 0 14px'}}>{d}</p></div><div className="row" style={{flex:'none'}}>{children}</div></div>
const Back=({go})=><button onClick={()=>go('settings')}>← Settings</button>
const codeOf=(s,n=3)=>((s||'').replace(/[^a-z0-9]/gi,'').toUpperCase()+'XXXXX').slice(0,n)
const DEFAULTS=[['Perfume','PRF'],['Makeup','MKP'],['Skincare','SKN'],['Hair care','HAR'],['Nails','NLS'],['Accessories','ACC']]

// ---------- Users (owner) ----------
export function Users({me}){
  const [rows,setRows]=useState([]),[brs,setBrs]=useState([]),[q,setQ]=useState(''),[fr,setFr]=useState(''),[fb,setFb]=useState(''),[fs,setFs]=useState(''),[m,setM]=useState(''),[dlg,setDlg]=useState(false),on=useOnline()
  const load=()=>{sb.from('profiles').select('*').order('created_at').then(r=>setRows(r.data||[]));sb.from('branches').select('*').order('created_at').then(r=>setBrs(r.data||[]))}
  useEffect(()=>{load()},[])
  const upd=async(id,patch)=>{setM('');const {error}=await sb.from('profiles').update(patch).eq('id',id);error?setM(error.message):load()}
  const n=r=>rows.filter(p=>p.role===r).length
  const F=rows.filter(p=>(!q||(p.full_name||'').toLowerCase().includes(q.toLowerCase()))&&(!fr||p.role===fr)&&(!fb||p.branch_id===fb)&&(!fs||(fs==='Active')===p.active))
  return <><Head t="User Management" d="Staff accounts, roles and branch assignments for your store.">
      <button onClick={load}>⟳ Refresh</button><button className="go" onClick={()=>setDlg(true)}>+ Add New User</button></Head>
    {!on&&<div className="card">You are offline. Adding and editing users needs a connection.</div>}
    <div className="err">{m}</div>
    <div className="kps"><div className="kp bl"><small>Total users</small><b>{rows.length}</b></div><div className="kp gn"><small>Active</small><b>{rows.filter(p=>p.active).length}</b></div><div className="kp rd"><small>Owners</small><b>{n('owner')}</b></div><div className="kp pu"><small>Managers</small><b>{n('manager')}</b></div><div className="kp sl"><small>Inactive</small><b>{rows.filter(p=>!p.active).length}</b></div></div>
    <div className="card"><div className="row"><input placeholder="Search name…" value={q} onChange={e=>setQ(e.target.value)}/>
      <select value={fr} onChange={e=>setFr(e.target.value)}><option value="">All roles</option><option value="owner">Owner</option><option value="manager">Manager</option><option value="cashier">Cashier</option></select>
      <select value={fb} onChange={e=>setFb(e.target.value)}><option value="">All branches</option>{brs.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <select value={fs} onChange={e=>setFs(e.target.value)}><option value="">All status</option><option>Active</option><option>Inactive</option></select></div>
      <div style={{overflowX:'auto'}}><table><thead><tr><th>User</th><th>Role</th><th>Branch</th><th>Status</th><th>Added</th><th>Actions</th></tr></thead><tbody>
        {F.map(p=><tr key={p.id}><td><b>{p.full_name}</b>{p.id===me.id&&<span className="mu"> (you)</span>}</td>
          <td><select disabled={p.id===me.id} value={p.role} onChange={e=>upd(p.id,{role:e.target.value})}><option value="owner">Owner</option><option value="manager">Manager</option><option value="cashier">Cashier</option></select></td>
          <td><select disabled={p.id===me.id} value={p.branch_id||''} onChange={e=>upd(p.id,{branch_id:e.target.value})}>{brs.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
          <td><span className={'tag '+(p.active?'gn':'rd')}>{p.active?'Active':'Inactive'}</span></td>
          <td>{new Date(p.created_at).toLocaleDateString()}</td>
          <td><button disabled={p.id===me.id} onClick={()=>upd(p.id,{active:!p.active})}>{p.active?'Deactivate':'Reactivate'}</button></td></tr>)}
        {!F.length&&<tr><td colSpan="6" className="mu">No users match.</td></tr>}</tbody></table></div></div>
    {dlg&&<AddUser brs={brs} onClose={()=>setDlg(false)} onDone={()=>{setDlg(false);load()}}/>}</>
}
function AddUser({brs,onClose,onDone}){
  const [f,setF]=useState({role:'cashier',branch_id:brs[0]?.id}),[m,setM]=useState(''),[busy,setBusy]=useState(false),set=(k,v)=>setF(x=>({...x,[k]:v}))
  const go=async()=>{
    setM('');if(!navigator.onLine)return setM('Adding a user needs an internet connection.')
    setBusy(true);const {data,error}=await sb.functions.invoke('create-staff',{body:f});setBusy(false)
    if(error){let t=error.message;try{t=(await error.context.json()).error||t}catch{t+=' (If this keeps happening, the create-staff function may not be deployed yet.)'}return setM(t)}
    if(data?.error)return setM(data.error);onDone()
  }
  return <div className="modal"><div className="card"><b>Add New User</b>
    <input placeholder="Full name" value={f.full_name||''} onChange={e=>set('full_name',e.target.value)}/>
    <input placeholder="Email" value={f.email||''} onChange={e=>set('email',e.target.value)}/>
    <input type="password" placeholder="Password (8+ characters)" value={f.password||''} onChange={e=>set('password',e.target.value)}/>
    <select value={f.role} onChange={e=>set('role',e.target.value)}><option value="cashier">Cashier</option><option value="manager">Manager</option></select>
    <select value={f.branch_id||''} onChange={e=>set('branch_id',e.target.value)}>{brs.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
    <p className="mu">Cashier: sells, and asks an admin to approve discounts and older voids. Manager: approves discounts and voids, and manages stock.</p>
    <div className="err">{m}</div><div className="row"><button className="go" disabled={busy} onClick={go}>Create user</button><button onClick={onClose}>Cancel</button></div></div></div>
}

// ---------- Settings hub ----------
export function SettingsHub({me,go}){
  const [c,setC]=useState({}),[n,setN]=useState(getQ().length),[msg,setMsg]=useState(''),on=useOnline(),own=me.role==='owner'
  const load=async()=>{const cnt=t=>sb.from(t).select('id',{count:'exact',head:true}).then(r=>r.count??0);const [a,b,d,e]=await Promise.all([cnt('categories'),cnt('suppliers'),cnt('branches'),cnt('profiles')]);setC({cat:a,sup:b,br:d,us:e})}
  useEffect(()=>{load()},[])
  const seed=async()=>{
    setMsg('');const {data:have}=await sb.from('categories').select('name,code');const names=(have||[]).map(x=>x.name.toLowerCase()),codes=(have||[]).map(x=>x.code)
    const add=DEFAULTS.filter(([nm,cd])=>!names.includes(nm.toLowerCase())&&!codes.includes(cd)).map(([name,code])=>({org_id:me.org_id,name,code}))
    if(add.length){const {error}=await sb.from('categories').insert(add);if(error)return setMsg(error.message)}
    const {count}=await sb.from('suppliers').select('id',{count:'exact',head:true});if(!count)await sb.from('suppliers').insert({org_id:me.org_id,name:'General supplier'})
    setMsg(`Defaults loaded: ${add.length} new categories added. Existing ones were kept.`);load()
  }
  const sync=async()=>{if(!navigator.onLine){setMsg('Can’t sync while offline. Your sales are safe on this device.');return}await flush();setN(getQ().length);setMsg('Synced.')}
  const refresh=()=>{if(getQ().length){setMsg('Sync the waiting sales first.');return}['shoppos_p','shoppos_me'].forEach(k=>localStorage.removeItem(k));location.reload()}
  const card=(i,t,d,l,to)=><div className="card" key={t}><b>{i} {t}</b><p className="mu">{d}</p><button className="lnk" onClick={()=>go(to)}>{l} →</button></div>
  return <><Head t="Settings" d="Manage your store configuration, categories, suppliers, and more"/>
    <div className="kps"><div className="kp bl"><small>Categories</small><b>{c.cat??'…'}</b></div><div className="kp gn"><small>Suppliers</small><b>{c.sup??'…'}</b></div><div className="kp pu"><small>Branches</small><b>{c.br??'…'}</b></div><div className="kp rd"><small>Users</small><b>{c.us??'…'}</b></div></div>
    <div className="dg">{card('📁','Categories','Manage product categories and organize inventory','Manage Categories','tax')}{card('🚚','Suppliers','Manage supplier contacts and vendor information','Manage Suppliers','tax')}
      {own&&card('🏬','Branches','Manage store branches and locations','Manage Branches','branches')}{own&&card('🏪','Stores','Shop name and tax rate','Manage Store','store')}{own&&card('👤','Users','Manage user accounts and permissions','Manage Users','staff')}
      {card('🖨️','Printers and labels','Receipt printer, label printer and the card terminal','Open Printers','printers')}
      <div className="card"><b>🌱 Seed Defaults</b><p className="mu">Load default categories and a first supplier. Existing ones are kept.</p><button className="lnk" onClick={seed}>Load Defaults →</button></div></div>
    {msg&&<div className="card">{msg}</div>}
    <div className="card"><b>🔄 Sync</b><p className="mu">Sales made offline are saved on this device and sent when the connection returns.</p>
      <p>Connectivity: <b>{on?'Online':'Offline'}</b><br/>Sales waiting to sync: <b>{n}</b></p>
      <p>{on?'You are online. Changes sync automatically.':'You are offline. Local changes are safe and will sync once your connection is restored.'}</p>
      <button className="go" style={{width:'auto'}} onClick={sync}>{on?'Sync now':'Retry when online'}</button></div>
    <div className="card"><b>Refresh data on this device</b><p className="mu">Clears the product list and sign-in details saved on this device and loads them fresh from the cloud. Use this if data is missing or looks wrong. Sales still waiting to sync are not touched, and this is blocked while any are waiting.</p>
      <button className="danger" onClick={refresh}>Refresh & start afresh</button></div></>
}

// ---------- Categories and suppliers ----------
export function Taxonomy({go}){
  const [cats,setCats]=useState([]),[sups,setSups]=useState([]),[nc,setNc]=useState({name:'',code:''}),[ns,setNs]=useState({name:'',phone:''}),[m,setM]=useState('')
  const load=()=>{sb.from('categories').select('*').order('name').then(r=>setCats(r.data||[]));sb.from('suppliers').select('*').order('name').then(r=>setSups(r.data||[]))}
  useEffect(()=>{load()},[])
  const me0=async()=>(await sb.from('profiles').select('org_id').maybeSingle()).data?.org_id
  const run=async p=>{setM('');const {error}=await p;error?setM(/foreign key|violates/i.test(error.message)&&/delete/i.test(error.message)?'That one is still in use, so it can’t be deleted.':error.message):load()}
  const addC=async()=>{const name=nc.name.trim();if(name.length<2)return;const code=(nc.code||codeOf(name)).toUpperCase();await run(sb.from('categories').insert({org_id:await me0(),name,code}));setNc({name:'',code:''})}
  const addS=async()=>{const name=ns.name.trim();if(name.length<2)return;await run(sb.from('suppliers').insert({org_id:await me0(),name,phone:ns.phone.trim()||null}));setNs({name:'',phone:''})}
  return <><Head t="Taxonomy Management" d="Create, update, and delete categories and suppliers"><Back go={go}/></Head><div className="err">{m}</div>
    <div className="dg"><div className="card"><b>Categories ({cats.length})</b>
      <div className="row"><input placeholder="New category" value={nc.name} onChange={e=>setNc({...nc,name:e.target.value})}/><input placeholder={'Code '+codeOf(nc.name)} maxLength={5} value={nc.code} onChange={e=>setNc({...nc,code:e.target.value})} style={{maxWidth:90}}/><button className="go" onClick={addC}>Add</button></div>
      <p className="mu">The code (2 to 5 letters or numbers) is used in product numbers like {codeOf(nc.name)||'PRF'}-0001.</p>
      {cats.map(c=><div className="ln" key={c.id}><span>{c.name} <span className="mu">{c.code}</span></span><button onClick={()=>run(sb.from('categories').delete().eq('id',c.id))}>Delete</button></div>)}
      {!cats.length&&<p className="mu">No categories yet. Use Seed Defaults on the Settings page.</p>}</div>
    <div className="card"><b>Suppliers ({sups.length})</b>
      <div className="row"><input placeholder="Supplier name" value={ns.name} onChange={e=>setNs({...ns,name:e.target.value})}/><input placeholder="Phone (optional)" value={ns.phone} onChange={e=>setNs({...ns,phone:e.target.value})}/><button className="go" onClick={addS}>Add</button></div>
      {sups.map(s=><div className="ln" key={s.id}><span>{s.name} <span className="mu">{s.phone||''}</span></span><button onClick={()=>run(sb.from('suppliers').delete().eq('id',s.id))}>Delete</button></div>)}
      {!sups.length&&<p className="mu">No suppliers yet.</p>}</div></div></>
}

// ---------- Branches (owner) ----------
export function Branches({me,go}){
  const [brs,setBrs]=useState([]),[nm,setNm]=useState(''),[m,setM]=useState('')
  const load=()=>sb.from('branches').select('*').order('created_at').then(r=>setBrs(r.data||[]))
  useEffect(()=>{load()},[])
  const add=async()=>{
    setM('');const name=nm.trim();if(name.length<2)return
    const base=codeOf(name,3)
    for(let i=1;i<=9;i++){
      const code=i===1?base:base.slice(0,2)+i
      const {error}=await sb.from('branches').insert({org_id:me.org_id,name,code})
      if(!error){setNm('');return load()}
      if(/_code_/.test(error.message))continue
      return setM(/_name_/.test(error.message)?'A branch with that name already exists.':error.message)
    }
    setM('Could not make a unique branch code. Try a different name.')
  }
  return <><Head t="Branches" d="Manage store branches and locations"><Back go={go}/></Head><div className="err">{m}</div>
    <div className="card"><b>Branches ({brs.length})</b>{brs.map(b=><div className="ln" key={b.id}><span>{b.name} {b.id===me.branch_id&&<span className="tag gn">Your branch</span>}</span><span className="mu">{b.code}</span></div>)}
      <div className="row"><input placeholder="New branch name" value={nm} onChange={e=>setNm(e.target.value)}/><button className="go" onClick={add}>Add branch</button></div></div></>
}

// ---------- Store (owner) ----------
export function Store({me,go,reload}){
  const [n,setN]=useState(me.organizations.name),[t,setT]=useState(String(me.organizations.tax_rate??0)),[m,setM]=useState('')
  const save=async()=>{setM('');const tax=Number(t);if(n.trim().length<2||!(tax>=0&&tax<=100))return setM('Enter a shop name and a tax rate between 0 and 100.')
    const {error}=await sb.from('organizations').update({name:n.trim(),tax_rate:tax}).eq('id',me.org_id);error?setM(error.message):(setM('Saved.'),reload())}
  return <><Head t="Store" d="Shop name and tax rate"><Back go={go}/></Head>
    <div className="card"><label>Shop name<input value={n} onChange={e=>setN(e.target.value)}/></label><label>Tax rate (%)<input type="number" min="0" max="100" step="0.01" value={t} onChange={e=>setT(e.target.value)}/></label>
      <button className="go" style={{width:'auto'}} onClick={save}>Save</button><p className="mu">{m}</p></div></>
}

import {useEffect,useRef,useState} from 'react'
import JsBarcode from 'jsbarcode'
import {sb} from './supabase'
import {flush,getQ,dropQ} from './offline'
import {has,printLabel} from './printers'
import {VoidDialog} from './approvals'
const fmt=n=>'₦'+Number(n||0).toLocaleString()
const wa=(p,t)=>{let d=(p||'').replace(/\D/g,'');if(d[0]==='0')d='234'+d.slice(1);return d?`https://wa.me/${d}?text=${encodeURIComponent(t)}`:null}

export function Status(){
  const [on,setOn]=useState(navigator.onLine),[n,setN]=useState(getQ().length)
  const sync=async()=>{if(!navigator.onLine)return;await flush();setN(getQ().length)}
  useEffect(()=>{const u=()=>{setOn(navigator.onLine);sync()};addEventListener('online',u);addEventListener('offline',u)
    const t=setInterval(()=>{setN(getQ().length);sync()},20000);sync();return()=>{removeEventListener('online',u);removeEventListener('offline',u);clearInterval(t)}},[])
  if(on&&!n)return null
  return <div className="card" style={{background:on?'#fff7e0':'#ffe9ec'}}>{on?'':'Offline: sales are saved on this device and sync when the internet returns. '}{n?`${n} sale(s) waiting to sync. `:''}{on&&n>0&&<button onClick={sync}>Sync now</button>}</div>
}

export const Receipt=({s,shop})=><div id="receipt"><b>{shop}</b><br/>{s.receipt_no}<br/>{new Date().toLocaleString()}<hr/>{(s.lines||[]).map((l,i)=><div key={i}>{l.n} x{l.q} {fmt(l.p*l.q)}</div>)}<hr/>{s.disc?<div>Discount -{fmt(s.disc)}</div>:null}<div>Tax {fmt(s.tax)}</div><b>TOTAL {fmt(s.total)}</b><br/>Paid by {s.pay}<br/>Thank you!</div>

function Bar({v}){const r=useRef();useEffect(()=>{try{JsBarcode(r.current,v,{format:/^\d{13}$/.test(v)?'EAN13':'CODE128',height:32,fontSize:11,margin:0,width:1.6})}catch{}},[v]);return <svg ref={r}/>}
export function Labels({p,close}){
  const [n,setN]=useState(1)
  return <div className="card"><div className="row"><b>Labels: {p.name}</b><input type="number" min="1" value={n} onChange={e=>setN(+e.target.value||1)}/><button className="go" onClick={()=>window.print()}>Print {n}</button>{has('label')&&<button onClick={()=>printLabel(p,n).catch(e=>alert(e.message))}>Label printer</button>}<button onClick={close}>Close</button></div>
    {!p.barcode&&<p className="err">No barcode yet. Edit the product and generate one.</p>}
    <div id="labels">{p.barcode&&Array.from({length:Math.min(n,200)},(_,i)=><div className="label" key={i}><div>{p.name}</div><Bar v={p.barcode}/><b>{fmt(p.price)}</b></div>)}</div></div>
}

export function Dashboard({br}){
  const [s,setS]=useState([]),[lv,setLv]=useState([]),[pr,setPr]=useState([]),[ex,setEx]=useState([])
  useEffect(()=>{const d=new Date();d.setDate(d.getDate()-6);d.setHours(0,0,0,0)
    sb.from('sales').select('total,created_at').eq('status','completed').gte('created_at',d.toISOString()).then(r=>setS(r.data||[]))
    sb.from('stock_levels').select('*').eq('branch_id',br).then(r=>setLv(r.data||[]))
    sb.from('products').select('id,name,low_stock_at').eq('active',true).then(r=>setPr(r.data||[]))
    sb.rpc('expiring_soon',{p_branch:br}).then(r=>setEx(r.data||[]))},[br])
  const days=[...Array(7)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return{l:d.toLocaleDateString(undefined,{weekday:'short'}),v:s.filter(x=>new Date(x.created_at).toDateString()===d.toDateString()).reduce((a,x)=>a+ +x.total,0)}})
  const mx=Math.max(1,...days.map(x=>x.v)),qty=id=>lv.find(l=>l.product_id===id)?.qty||0,low=pr.filter(p=>qty(p.id)<=p.low_stock_at)
  return <><h1>Dashboard</h1><div className="kps">{[['Sales today',fmt(days[6].v)],['Sales, 7 days',fmt(days.reduce((a,x)=>a+x.v,0))],['Low stock',low.length],['Expiring soon',ex.length]].map(([l,v])=><div className="kp" key={l}><small>{l}</small><b>{v}</b></div>)}</div>
    <div className="card"><b>Last 7 days</b><div className="bars">{days.map(x=><div key={x.l}><i style={{height:Math.round(x.v/mx*100)+'%'}}/>{x.l}</div>)}</div></div>
    <div className="card"><b>Low stock</b>{low.map(p=><div className="ln" key={p.id}><span>{p.name}</span><b>{qty(p.id)}</b></div>)}{!low.length&&<p className="mu">Nothing is running low.</p>}</div></>
}

export function History({me}){
  const [ask,setAsk]=useState(null),[rows,setRows]=useState([]),[m,setM]=useState(''),[bad,setBad]=useState(getQ().filter(x=>x._err))
  const load=()=>sb.from('sales').select('id,receipt_no,total,status,created_at,cashier_id,customers(name),payments(method)').order('created_at',{ascending:false}).limit(100).then(r=>setRows(r.data||[]))
  useEffect(()=>{load()},[])
  const vd=s=>setAsk(s)
  return <><h1>Sales history</h1>{bad.map(b=><div className="card" key={b.id}><b>A saved sale could not sync</b><p className="err">{b._err}</p><button onClick={()=>{dropQ(b.id);setBad(getQ().filter(x=>x._err))}}>Discard this sale</button></div>)}
    {ask&&<VoidDialog sale={ask} me={me} onClose={()=>setAsk(null)} onDone={msg=>{setAsk(null);msg?setM(msg):load()}}/>}
    <div className="err">{m}</div><div className="card" style={{overflowX:'auto'}}><table><thead><tr><th>Receipt</th><th>Time</th><th>Customer</th><th>Total</th><th>Paid by</th><th>Status</th><th></th></tr></thead><tbody>{rows.map(s=><tr key={s.id}><td>{s.receipt_no}</td><td>{new Date(s.created_at).toLocaleString()}</td><td>{s.customers?.name||'Walk-in'}</td><td>{fmt(s.total)}</td><td>{[...new Set((s.payments||[]).map(p=>p.method))].join(', ')}</td><td>{s.status}</td><td>{s.status==='completed'&&<button onClick={()=>vd(s)}>{['owner','manager'].includes(me.role)||(s.cashier_id===me.id&&Date.now()-new Date(s.created_at)<60000)?'Void':'Request void'}</button>}</td></tr>)}</tbody></table></div></>
}

export function Customers({me}){
  const [rows,setRows]=useState([]),[a,setA]=useState({}),[nm,setNm]=useState(''),[ph,setPh]=useState(''),[m,setM]=useState('')
  const load=()=>sb.from('customer_balances').select('*').order('name').then(r=>setRows(r.data||[]))
  useEffect(()=>{load()},[])
  const add=async()=>{if(!nm.trim())return;const {error}=await sb.from('customers').insert({org_id:me.org_id,name:nm.trim(),phone:ph.trim()||null});error?setM(error.message):(setNm(''),setPh(''),load())}
  const rec=async c=>{const {error}=await sb.rpc('record_customer_payment',{p_customer:c.customer_id,p_amount:+a[c.customer_id]});error?setM(error.message):(setA({}),load())}
  return <><h1>Customers</h1><div className="card row"><input placeholder="Name" value={nm} onChange={e=>setNm(e.target.value)}/><input placeholder="Phone (WhatsApp)" value={ph} onChange={e=>setPh(e.target.value)}/><button className="go" onClick={add}>Add</button></div><div className="err">{m}</div>
    {rows.map(c=><div className="card" key={c.customer_id}><div className="ln" style={{border:0}}><b>{c.name} <span className="mu">{c.phone}</span></b><b>{c.balance>0?'Owes '+fmt(c.balance):'Clear'}</b></div>
      {c.balance>0&&<div className="row"><input type="number" placeholder="Amount received ₦" value={a[c.customer_id]||''} onChange={e=>setA({...a,[c.customer_id]:e.target.value})}/><button onClick={()=>rec(c)}>Record payment</button>{wa(c.phone,`Hello ${c.name}, a friendly reminder: you owe ${fmt(c.balance)}. Thank you.`)&&<a href={wa(c.phone,`Hello ${c.name}, a friendly reminder: you owe ${fmt(c.balance)}. Thank you.`)} target="_blank" rel="noreferrer"><button>WhatsApp reminder</button></a>}</div>}</div>)}</>
}

export function Display(){
  const read=()=>{try{return JSON.parse(localStorage.getItem('shoppos_display'))||{}}catch{return{}}}
  const [d,setD]=useState(read)
  useEffect(()=>{const h=()=>setD(read());addEventListener('storage',h);return()=>removeEventListener('storage',h)},[])
  return <div className="disp"><h1>{d.shop||'Welcome'}</h1>{d.done?<><h1>Thank you!</h1><div className="big">{fmt(d.done)}</div></>:<>{(d.lines||[]).map((l,i)=><div className="ln" key={i}><span>{l.n} × {l.q}</span><b>{fmt(l.p*l.q)}</b></div>)}{!(d.lines||[]).length&&<p>Welcome</p>}<div className="big">{fmt(d.total)}</div></>}</div>
}

export function Staff({me}){
  const [rows,setRows]=useState([]),[brs,setBrs]=useState([]),[f,setF]=useState({role:'cashier'}),[bn,setBn]=useState(''),[m,setM]=useState('')
  const load=()=>{sb.from('profiles').select('*').order('created_at').then(r=>setRows(r.data||[]));sb.from('branches').select('*').order('created_at').then(r=>{setBrs(r.data||[]);setF(x=>({...x,branch_id:x.branch_id||r.data?.[0]?.id}))})}
  useEffect(()=>{load()},[])
  const upd=async(id,patch)=>{setM('');const {error}=await sb.from('profiles').update(patch).eq('id',id);error?setM(error.message):load()}
  const add=async()=>{setM('');const {data,error}=await sb.functions.invoke('create-staff',{body:f})
    if(error){let t=error.message;try{t=(await error.context.json()).error||t}catch{}return setM(t)}
    if(data?.error)return setM(data.error);setF({role:'cashier',branch_id:brs[0]?.id});load()}
  const addBr=async()=>{if(!bn.trim())return;const {error}=await sb.from('branches').insert({org_id:me.org_id,name:bn.trim()});error?setM(error.message):(setBn(''),load())}
  const set=(k,v)=>setF({...f,[k]:v})
  return <><h1>Staff and branches</h1><div className="err">{m}</div>
    <div className="card"><b>Add a staff login</b><div className="row"><input placeholder="Full name" value={f.full_name||''} onChange={e=>set('full_name',e.target.value)}/><input placeholder="Email" value={f.email||''} onChange={e=>set('email',e.target.value)}/></div>
      <div className="row"><input type="password" placeholder="Password (8+ characters)" value={f.password||''} onChange={e=>set('password',e.target.value)}/><select value={f.role} onChange={e=>set('role',e.target.value)}><option value="cashier">Cashier</option><option value="manager">Manager</option></select>
      <select value={f.branch_id||''} onChange={e=>set('branch_id',e.target.value)}>{brs.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div><button className="go" onClick={add}>Create login</button></div>
    <div className="card"><b>Team</b>{rows.map(p=><div className="row ln" key={p.id}><span>{p.full_name}{p.id===me.id&&' (you)'}</span>
      <select disabled={p.id===me.id} value={p.role} onChange={e=>upd(p.id,{role:e.target.value})}><option value="owner">Owner</option><option value="manager">Manager</option><option value="cashier">Cashier</option></select>
      <select disabled={p.id===me.id} value={p.branch_id||''} onChange={e=>upd(p.id,{branch_id:e.target.value})}>{brs.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <button disabled={p.id===me.id} onClick={()=>upd(p.id,{active:!p.active})}>{p.active?'Deactivate':'Reactivate'}</button></div>)}</div>
    <div className="card row"><input placeholder="New branch name" value={bn} onChange={e=>setBn(e.target.value)}/><button onClick={addBr}>Add branch</button></div></>
}

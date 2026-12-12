import {useEffect,useRef,useState} from 'react'
import {sb} from './supabase'
const fmt=n=>'₦'+Number(n||0).toLocaleString()
const REASONS={
  discount:['Loyal customer','Promotion','Damaged or near expiry','Price correction','Other'],
  void:['Customer returned it','Wrong item rung up','Entered in error','Other']
}

// Shown to a cashier. Approved either with an admin PIN typed on the spot, or by sending the request to an admin.
export function AskApproval({action,refId,amount,onApproved,onClose}){
  const [reason,setReason]=useState(REASONS[action][0]),[note,setNote]=useState(''),[pin,setPin]=useState(''),[m,setM]=useState(''),[wait,setWait]=useState(false),[busy,setBusy]=useState(false)
  const req=useRef(null),timer=useRef(null)
  useEffect(()=>()=>clearInterval(timer.current),[])
  const why=reason==='Other'?'Other: '+note.trim():reason
  const ensure=async()=>{
    if(req.current)return req.current
    if(reason==='Other'&&note.trim().length<3){setM('Say what happened.');return null}
    if(!navigator.onLine){setM('Approvals need an internet connection.');return null}
    const {data,error}=await sb.rpc('request_approval',{p_action:action,p_ref:refId,p_amount:amount||0,p_reason:why})
    if(error){setM(error.message);return null}
    req.current=data;return data
  }
  const byPin=async()=>{
    setM('');if(!pin)return setM('Enter the admin PIN.')
    setBusy(true);const id=await ensure()
    if(!id){setBusy(false);return}
    const {data,error}=await sb.rpc('approve_with_pin',{p_id:id,p_pin:pin});setBusy(false)
    if(error){req.current=null;return setM(error.message)}
    if(data.ok)onApproved(id,why);else{setM(data.message);setPin('')}
  }
  const remote=async()=>{
    setM('');setBusy(true);const id=await ensure();setBusy(false)
    if(!id)return
    setWait(true)
    timer.current=setInterval(async()=>{
      const {data}=await sb.from('approvals').select('status').eq('id',id).maybeSingle()
      if(data?.status==='approved'){clearInterval(timer.current);onApproved(id,why)}
      else if(data&&data.status!=='pending'){clearInterval(timer.current);req.current=null;setWait(false);setM('The admin declined this request.')}
    },3000)
  }
  return <div className="modal"><div className="card">
    <b>{action==='discount'?`A discount of ${fmt(amount)} needs admin approval`:`Voiding this sale (${fmt(amount)}) needs admin approval`}</b>
    <label>Reason<select value={reason} disabled={!!req.current} onChange={e=>setReason(e.target.value)}>{REASONS[action].map(r=><option key={r}>{r}</option>)}</select></label>
    {reason==='Other'&&<input placeholder="What happened?" value={note} disabled={!!req.current} onChange={e=>setNote(e.target.value)}/>}
    {wait?<p>Waiting for an admin to approve. Keep this open.</p>:<>
      <input type="password" inputMode="numeric" autoComplete="off" placeholder="Admin PIN" value={pin} onChange={e=>setPin(e.target.value)} onKeyDown={e=>e.key==='Enter'&&byPin()}/>
      <div className="row"><button className="go" disabled={busy} onClick={byPin}>Approve with PIN</button><button disabled={busy} onClick={remote}>Send to admin</button></div></>}
    <div className="err">{m}</div>
    <button onClick={onClose}>Cancel</button>
  </div></div>
}

// Managers and owners: set your own PIN, and approve or reject requests that were sent to you.
export function Approvals({me}){
  const [rows,setRows]=useState([]),[pin,setPin]=useState(''),[m,setM]=useState(''),[ok,setOk]=useState('')
  const load=()=>sb.from('approvals').select('*, requester:profiles!requested_by(full_name), approver:profiles!decided_by(full_name)').order('created_at',{ascending:false}).limit(40).then(r=>setRows(r.data||[]))
  useEffect(()=>{load();const t=setInterval(load,5000);return()=>clearInterval(t)},[])
  const decide=async(a,yes)=>{setM('');const {error}=await sb.rpc('decide_approval',{p_id:a.id,p_approve:yes});error?setM(error.message):load()}
  const save=async()=>{setM('');setOk('');const {error}=await sb.rpc('set_approval_pin',{p_pin:pin});if(error)return setM(error.message);setPin('');setOk('Your approval PIN is saved.')}
  const what=a=>a.action==='discount'?`Discount of ${fmt(a.amount)}`:`Void ${a.label||''} (${fmt(a.amount)})`
  const now=Date.now(),open=rows.filter(a=>a.status==='pending'&&new Date(a.expires_at)>now),past=rows.filter(a=>!open.includes(a))
  return <><h1>Approvals</h1>
    <div className="card"><b>Your approval PIN</b><p className="mu">Cashiers type an admin PIN to approve a discount or a void on the spot. Use 4 to 6 digits and keep it private.</p>
      <div className="row"><input type="password" inputMode="numeric" autoComplete="new-password" placeholder="New PIN" value={pin} onChange={e=>setPin(e.target.value)}/><button onClick={save}>Save PIN</button></div></div>
    <div className="err">{m}</div>{ok&&<p>{ok}</p>}
    <div className="card"><b>Waiting for you</b>
      {open.map(a=><div className="ln" key={a.id}><span>{what(a)}<br/><span className="mu">{a.requester?.full_name}: {a.reason}</span></span><span><button className="go" onClick={()=>decide(a,true)}>Approve</button> <button onClick={()=>decide(a,false)}>Reject</button></span></div>)}
      {!open.length&&<p className="mu">No requests are waiting.</p>}</div>
    <div className="card" style={{overflowX:'auto'}}><b>Recent</b><table><thead><tr><th>When</th><th>What</th><th>Requested by</th><th>Reason</th><th>Result</th></tr></thead><tbody>
      {past.map(a=><tr key={a.id}><td>{new Date(a.created_at).toLocaleString()}</td><td>{what(a)}</td><td>{a.requester?.full_name}</td><td>{a.reason}</td><td>{a.status}{a.approver?` (${a.approver.full_name}, ${a.method})`:''}</td></tr>)}
    </tbody></table></div></>
}

// Voiding a sale. The reason comes first, for everyone. Managers and owners void any sale; a cashier can void their own sale in its first
// minute; after that a cashier needs an admin approval. The server enforces all of this, this screen just follows it.
export function VoidDialog({sale,me,onDone,onClose}){
  const mgr=['owner','manager'].includes(me.role)
  const grace=sale.cashier_id===me.id&&Date.now()-new Date(sale.created_at)<60000
  const [reason,setReason]=useState(REASONS.void[0]),[note,setNote]=useState(''),[m,setM]=useState(''),[busy,setBusy]=useState(false),[needAppr,setNeedAppr]=useState(!mgr&&!grace)
  if(needAppr)return <AskApproval action="void" refId={sale.id} amount={sale.total} onClose={onClose} onApproved={async(id,why)=>{const {error}=await sb.rpc('void_sale',{p_sale:sale.id,p_reason:why,p_approval:id});onDone(error?error.message:null)}}/>
  const go=async()=>{
    if(reason==='Other'&&note.trim().length<3)return setM('Say what happened.')
    setBusy(true);setM('')
    const {error}=await sb.rpc('void_sale',{p_sale:sale.id,p_reason:reason==='Other'?'Other: '+note.trim():reason});setBusy(false)
    if(error){if(/needs admin approval/i.test(error.message)){setNeedAppr(true);return}return setM(error.message)}
    onDone(null)
  }
  return <div className="modal"><div className="card"><b>Void sale {sale.receipt_no} ({fmt(sale.total)})?</b><p className="mu">The stock goes back to the shelf. Give the reason first.</p>
    <label>Reason<select value={reason} onChange={e=>setReason(e.target.value)}>{REASONS.void.map(r=><option key={r}>{r}</option>)}</select></label>
    {reason==='Other'&&<input placeholder="What happened?" value={note} onChange={e=>setNote(e.target.value)}/>}
    {!mgr&&<p className="mu">You can void your own sale in its first minute. After that, a void needs an admin.</p>}
    <div className="err">{m}</div><div className="row"><button className="go" disabled={busy} onClick={go}>Void sale</button><button onClick={onClose}>Cancel</button></div></div></div>
}

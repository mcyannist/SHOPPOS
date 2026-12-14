import {useEffect,useState} from 'react'
import {sb} from './supabase'
import {getQ,dropQ} from './offline'
import {VoidDialog} from './approvals'
import {Receipt} from './extra'
const fmt=n=>'₦'+Number(n||0).toLocaleString()
const wa=(p,t)=>{let d=(p||'').replace(/\D/g,'');if(d[0]==='0')d='234'+d.slice(1);return d?`https://wa.me/${d}?text=${encodeURIComponent(t)}`:null}
const Head=({t,d,children})=><div className="sr"><div><h1 style={{margin:0}}>{t}</h1><p className="mu" style={{margin:'4px 0 14px'}}>{d}</p></div><div className="row" style={{flex:'none'}}>{children}</div></div>
const Kp=({l,v,c})=><div className={'kp '+c}><small>{l}</small><b>{v}</b></div>

// ---------- Sales history ----------
export function History({me}){
  const [ask,setAsk]=useState(null),[rows,setRows]=useState([]),[m,setM]=useState(''),[bad,setBad]=useState(getQ().filter(x=>x._err)),[q,setQ]=useState(''),[fs,setFs]=useState(''),[view,setView]=useState(null)
  const load=()=>sb.from('sales').select('id,receipt_no,total,subtotal,discount,tax,status,created_at,cashier_id,customers(name,phone),payments(method)').order('created_at',{ascending:false}).limit(200).then(r=>setRows(r.data||[]))
  useEffect(()=>{load()},[])
  const ok=rows.filter(s=>s.status==='completed'),rev=ok.reduce((a,s)=>a+ +s.total,0)
  const L=rows.filter(s=>(!q||(s.receipt_no+(s.customers?.name||'')).toLowerCase().includes(q.toLowerCase()))&&(!fs||s.status===fs))
  const open=async s=>{
    const {data}=await sb.from('sale_items').select('name,qty,unit_price').eq('sale_id',s.id)
    const pay=[...new Set((s.payments||[]).map(p=>p.method))].join(', ')
    setView({s:{receipt_no:s.receipt_no,total:+s.total,lines:(data||[]).map(i=>({n:i.name,q:i.qty,p:+i.unit_price})),pay,disc:+s.discount||0,tax:+s.tax||0},phone:s.customers?.phone})
  }
  const text=v=>`${me.organizations.name}\nReceipt ${v.s.receipt_no}\n${v.s.lines.map(l=>`${l.n} x${l.q}  ${fmt(l.p*l.q)}`).join('\n')}\nTotal ${fmt(v.s.total)}\nPaid by ${v.s.pay}\nThank you!`
  const canVoid=s=>s.status==='completed'
  return <><Head t="Sales History" d="Track and manage all sales transactions"/>
    {bad.map(b=><div className="card" key={b.id}><b>A saved sale could not sync</b><p className="err">{b._err}</p><button onClick={()=>{dropQ(b.id);setBad(getQ().filter(x=>x._err))}}>Discard this sale</button></div>)}
    {ask&&<VoidDialog sale={ask} me={me} onClose={()=>setAsk(null)} onDone={msg=>{setAsk(null);msg?setM(msg):load()}}/>}
    {view&&<div className="modal"><div className="card"><b>Receipt {view.s.receipt_no}</b>{view.s.lines.map((l,i)=><div className="ln" key={i}><span>{l.n} × {l.q}</span><b>{fmt(l.p*l.q)}</b></div>)}{view.s.disc>0&&<div className="ln"><span>Discount</span><b>-{fmt(view.s.disc)}</b></div>}<div className="ln"><b>Total</b><b>{fmt(view.s.total)}</b></div><p className="mu">Paid by {view.s.pay||'—'}</p>
      <div className="row"><button onClick={()=>window.print()}>Print receipt</button><button onClick={()=>window.open(wa(view.phone,text(view))||'https://wa.me/?text='+encodeURIComponent(text(view)),'_blank')}>Send on WhatsApp</button></div><button className="go" onClick={()=>setView(null)}>Close</button></div></div>}
    {view&&<Receipt s={view.s} shop={me.organizations.name}/>}
    <div className="err">{m}</div>
    <div className="kps"><Kp l="Total sales" v={ok.length} c="bl"/><Kp l="Revenue" v={fmt(rev)} c="gn"/><Kp l="Average sale" v={fmt(ok.length?Math.round(rev/ok.length):0)} c="pu"/><Kp l="Voided" v={rows.length-ok.length} c="rd"/></div>
    <div className="card"><div className="row"><input placeholder="Search receipt number or customer…" value={q} onChange={e=>setQ(e.target.value)}/><select value={fs} onChange={e=>setFs(e.target.value)}><option value="">All statuses</option><option value="completed">Completed</option><option value="voided">Voided</option></select><button onClick={load}>⟳ Refresh</button></div>
      <div style={{overflowX:'auto'}}><table><thead><tr><th>Receipt</th><th>Date and time</th><th>Customer</th><th>Amount</th><th>Payment</th><th>Status</th><th></th></tr></thead><tbody>
        {L.map(s=><tr key={s.id}><td>{s.receipt_no}</td><td>{new Date(s.created_at).toLocaleString()}</td><td>{s.customers?.name||'Walk-in'}</td><td><b>{fmt(s.total)}</b></td><td style={{textTransform:'capitalize'}}>{[...new Set((s.payments||[]).map(p=>p.method))].join(', ')}</td>
          <td><span className={'tag '+(s.status==='completed'?'gn':'rd')}>{s.status==='completed'?'Completed':'Voided'}</span></td>
          <td><button onClick={()=>open(s)}>View</button>{canVoid(s)&&<> <button onClick={()=>setAsk(s)}>{['owner','manager'].includes(me.role)||(s.cashier_id===me.id&&Date.now()-new Date(s.created_at)<60000)?'Void':'Request void'}</button></>}</td></tr>)}
        {!L.length&&<tr><td colSpan="7" className="mu">No sales found.</td></tr>}</tbody></table></div></div></>
}

// ---------- Customers ----------
export function Customers({me}){
  const [rows,setRows]=useState([]),[a,setA]=useState({}),[nm,setNm]=useState(''),[ph,setPh]=useState(''),[m,setM]=useState(''),[q,setQ]=useState('')
  const load=()=>sb.from('customer_balances').select('*').order('name').then(r=>setRows(r.data||[]))
  useEffect(()=>{load()},[])
  const add=async()=>{if(!nm.trim())return;const {error}=await sb.from('customers').insert({org_id:me.org_id,name:nm.trim(),phone:ph.trim()||null});error?setM(error.message):(setNm(''),setPh(''),load())}
  const rec=async c=>{const {error}=await sb.rpc('record_customer_payment',{p_customer:c.customer_id,p_amount:+a[c.customer_id]});error?setM(error.message):(setA({}),load())}
  const owing=rows.filter(c=>c.balance>0),L=rows.filter(c=>!q||(c.name+(c.phone||'')).toLowerCase().includes(q.toLowerCase()))
  return <><Head t="Customers" d="Your customers, what they owe, and payments received."/>
    <div className="kps"><Kp l="Customers" v={rows.length} c="bl"/><Kp l="Owing you" v={owing.length} c="am"/><Kp l="Total owed" v={fmt(owing.reduce((s,c)=>s+ +c.balance,0))} c="rd"/></div>
    <div className="card"><b>Add customer</b><div className="row"><input placeholder="Name" value={nm} onChange={e=>setNm(e.target.value)}/><input placeholder="Phone (WhatsApp)" value={ph} onChange={e=>setPh(e.target.value)}/><button className="go" onClick={add}>Add</button></div></div><div className="err">{m}</div>
    <div className="card"><input placeholder="Search name or phone…" value={q} onChange={e=>setQ(e.target.value)}/></div>
    {L.map(c=><div className="card" key={c.customer_id}><div className="ln" style={{border:0}}><b>{c.name} <span className="mu">{c.phone}</span></b><b>{c.balance>0?'Owes '+fmt(c.balance):'Clear'}</b></div>
      {c.balance>0&&<div className="row"><input type="number" placeholder="Amount received ₦" value={a[c.customer_id]||''} onChange={e=>setA({...a,[c.customer_id]:e.target.value})}/><button onClick={()=>rec(c)}>Record payment</button>{wa(c.phone,`Hello ${c.name}, a friendly reminder: you owe ${fmt(c.balance)}. Thank you.`)&&<a href={wa(c.phone,`Hello ${c.name}, a friendly reminder: you owe ${fmt(c.balance)}. Thank you.`)} target="_blank" rel="noreferrer"><button>WhatsApp reminder</button></a>}</div>}</div>)}
    {!L.length&&<p className="mu">No customers found.</p>}</>
}

// ---------- Reports (owner and manager) ----------
export function Reports(){
  const [per,setPer]=useState(7),[sales,setSales]=useState([]),[items,setItems]=useState([]),[owed,setOwed]=useState(0),[prof,setProf]=useState(true)
  useEffect(()=>{
    const d=new Date();d.setDate(d.getDate()-(per-1));d.setHours(0,0,0,0);const iso=d.toISOString()
    sb.from('sales').select('id,total,discount,status,created_at,payments(method,amount)').gte('created_at',iso).then(r=>setSales(r.data||[]))
    const q=sel=>sb.from('sale_items').select(sel).eq('sales.status','completed').gte('sales.created_at',iso)
    q('name,qty,line_total,sales!inner(status,created_at),sale_item_costs(unit_cost)').then(r=>{if(r.error){setProf(false);q('name,qty,line_total,sales!inner(status,created_at)').then(x=>setItems(x.data||[]))}else{setProf(true);setItems(r.data||[])}})
    sb.from('customer_balances').select('balance').then(r=>setOwed((r.data||[]).reduce((s,c)=>s+Math.max(0,+c.balance),0)))
  },[per])
  const done=sales.filter(s=>s.status==='completed'),gross=done.reduce((a,s)=>a+ +s.total,0),units=items.reduce((a,i)=>a+i.qty,0)
  const cost=items.reduce((a,i)=>{const c=Array.isArray(i.sale_item_costs)?i.sale_item_costs[0]:i.sale_item_costs;return a+i.qty*(+c?.unit_cost||0)},0)
  const profit=items.reduce((a,i)=>a+ +i.line_total,0)-cost-done.reduce((a,s)=>a+ +s.discount,0)
  const n=Math.max(per,7),days=[...Array(n)].map((_,k)=>{const d=new Date();d.setDate(d.getDate()-(n-1-k));return{d,v:done.filter(s=>new Date(s.created_at).toDateString()===d.toDateString()).reduce((a,s)=>a+ +s.total,0)}}),mx=Math.max(1,...days.map(x=>x.v))
  const pts=days.map((z,k)=>`${Math.round(k*600/(n-1))},${Math.round(150-z.v/mx*135)}`).join(' ')
  const top={};items.forEach(i=>{const t=top[i.name]||(top[i.name]={q:0,r:0});t.q+=i.qty;t.r+=+i.line_total})
  const tops=Object.entries(top).sort((a,b)=>b[1].r-a[1].r).slice(0,5),by={};done.forEach(s=>(s.payments||[]).forEach(p=>{by[p.method]=(by[p.method]||0)+ +p.amount}))
  const pm=Math.max(1,...Object.values(by)),dl=d=>d.toLocaleDateString(undefined,{day:'numeric',month:'short'})
  return <><Head t="Reports" d="Sales, profit and what customers owe."><div className="pbar">{[[1,'Today'],[7,'7 days'],[30,'30 days']].map(([v,l])=><button key={v} className={per===v?'on':''} onClick={()=>setPer(v)}>{l}</button>)}</div></Head>
    <div className="kps">{[['Gross sales',fmt(gross),'bl'],['Orders',done.length,'gn'],['Average sale',fmt(done.length?Math.round(gross/done.length):0),'pu'],['Items sold',units,'sl'],['Owed to you',fmt(owed),'am'],['Gross profit',prof?fmt(Math.round(profit)):'—','rd']].map(([l,v,c])=><Kp key={l} l={l} v={v} c={c}/>)}</div>
    <div className="card"><b>Gross sales</b><svg viewBox="0 0 600 160" preserveAspectRatio="none" style={{width:'100%',height:170,marginTop:8}}><polygon points={`0,150 ${pts} 600,150`} style={{fill:'var(--ac)',opacity:.15}}/><polyline points={pts} style={{fill:'none',stroke:'var(--ac)',strokeWidth:3,vectorEffect:'non-scaling-stroke'}}/></svg><div className="ln" style={{border:0}}><span className="mu">{dl(days[0].d)}</span><span className="mu">{dl(days[n-1].d)}</span></div></div>
    <div className="dg"><div className="card"><b>Top items</b><table><thead><tr><th>Item</th><th>Sold</th><th>Sales</th></tr></thead><tbody>{tops.map(([k,v])=><tr key={k}><td>{k}</td><td>{v.q}</td><td>{fmt(v.r)}</td></tr>)}{!tops.length&&<tr><td colSpan="3" className="mu">No sales in this period</td></tr>}</tbody></table></div>
      <div className="card"><b>Sales by payment type</b>{Object.entries(by).map(([k,v])=><div key={k} style={{margin:'8px 0'}}><div className="ln" style={{border:0}}><span style={{textTransform:'capitalize'}}>{k}</span><b>{fmt(v)}</b></div><div style={{height:6,borderRadius:3,background:'var(--bd,#dfe3f5)'}}><div style={{height:6,borderRadius:3,width:Math.round(v/pm*100)+'%',background:'var(--ac,#3b4ff0)'}}/></div></div>)}{!Object.keys(by).length&&<p className="mu">No sales in this period</p>}</div></div>
    {!prof&&<p className="mu">Profit is not shown because costs could not be read.</p>}</>
}

import {useEffect,useState} from 'react'
import {sb} from './supabase'
const fmt=n=>'₦'+Number(n||0).toLocaleString()
const sum=a=>a.reduce((s,x)=>s+ +x,0)

// Dashboard for owners and managers: today and the last 7 days.
export function Dash({br,go}){
  const [sales,setSales]=useState([]),[items,setItems]=useState([]),[lv,setLv]=useState([]),[pr,setPr]=useState([]),[ex,setEx]=useState([])
  const load=()=>{
    const d=new Date();d.setDate(d.getDate()-6);d.setHours(0,0,0,0);const iso=d.toISOString()
    sb.from('sales').select('id,receipt_no,total,status,created_at,payments(method,amount)').gte('created_at',iso).order('created_at',{ascending:false}).then(r=>setSales(r.data||[]))
    sb.from('sale_items').select('name,qty,line_total,sales!inner(status,created_at)').eq('sales.status','completed').gte('sales.created_at',iso).then(r=>setItems(r.data||[]))
    sb.from('stock_levels').select('*').eq('branch_id',br).then(r=>setLv(r.data||[]))
    sb.from('products').select('id,name,low_stock_at').eq('active',true).then(r=>setPr(r.data||[]))
    sb.rpc('expiring_soon',{p_branch:br}).then(r=>setEx(r.data||[]))
  }
  useEffect(()=>{load()},[br])
  const done=sales.filter(s=>s.status==='completed'),today=new Date().toDateString()
  const days=[...Array(7)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return{l:d.toLocaleDateString(undefined,{weekday:'short'}),v:sum(done.filter(x=>new Date(x.created_at).toDateString()===d.toDateString()).map(x=>x.total))}})
  const mx=Math.max(1,...days.map(x=>x.v)),week=sum(days.map(x=>x.v))
  const qty=id=>lv.find(l=>l.product_id===id)?.qty||0
  const low=pr.filter(p=>qty(p.id)<=p.low_stock_at),out=pr.filter(p=>qty(p.id)<=0)
  const byPay={};done.forEach(s=>(s.payments||[]).forEach(p=>{byPay[p.method]=(byPay[p.method]||0)+ +p.amount}))
  const pays=Object.entries(byPay).sort((a,b)=>b[1]-a[1]),pmx=Math.max(1,...pays.map(p=>p[1]))
  const top={};items.forEach(i=>{const t=top[i.name]||(top[i.name]={q:0,v:0});t.q+=i.qty;t.v+=+i.line_total})
  const tops=Object.entries(top).sort((a,b)=>b[1].v-a[1].v).slice(0,5)
  const kp=(l,v,c)=><div className={'kp '+c} key={l}><small>{l}</small><b>{v}</b></div>
  return <><div className="sr"><div><h1 style={{margin:0}}>Dashboard</h1><p className="mu" style={{margin:'4px 0 14px'}}>How the shop is doing today and over the last 7 days.</p></div><button onClick={load}>⟳ Refresh</button></div>
    <div className="kps">{[['Sales today',fmt(days[6].v),'bl'],['Sales, 7 days',fmt(week),'gn'],['Average sale',fmt(done.length?week/done.length:0),'pu'],['Voided',sales.filter(s=>s.status==='voided').length,'rd'],['Low stock',low.length,'am'],['Out of stock',out.length,'rd'],['Expiring soon',ex.length,'sl'],['Products',pr.length,'bl']].map(([l,v,c])=>kp(l,v,c))}</div>
    <div className="dg">
      <div className="card"><b>Last 7 days</b><div className="bars">{days.map(x=><div key={x.l}><i style={{height:Math.round(x.v/mx*100)+'%'}}/>{x.l}</div>)}</div></div>
      <div className="card"><b>Sales by payment type</b>{pays.map(([m,v])=><div key={m} style={{margin:'8px 0'}}><div className="ln"><span style={{textTransform:'capitalize'}}>{m}</span><b>{fmt(v)}</b></div><div style={{height:6,borderRadius:3,background:'var(--bd,#dfe3f5)'}}><div style={{height:6,borderRadius:3,width:Math.round(v/pmx*100)+'%',background:'var(--ac,#3b4ff0)'}}/></div></div>)}{!pays.length&&<p className="mu">No sales in the last 7 days.</p>}</div>
      <div className="card"><b>Top items</b>{tops.map(([n,t])=><div className="ln" key={n}><span>{n}<br/><small className="mu">{t.q} sold</small></span><b>{fmt(t.v)}</b></div>)}{!tops.length&&<p className="mu">Nothing sold yet.</p>}</div>
      <div className="card"><b>Quick actions</b><div className="row" style={{marginTop:8}}><button className="go" onClick={()=>go('sell')}>New sale</button><button onClick={()=>go('products')}>Add product</button></div><div className="row" style={{marginTop:8}}><button onClick={()=>go('stock')}>Receive stock</button><button onClick={()=>go('po')}>Purchase order</button></div></div></div>
    <div className="card" style={{overflowX:'auto'}}><b>Recent transactions</b><table><thead><tr><th>Receipt</th><th>When</th><th>Payment</th><th>Total</th><th>Status</th></tr></thead><tbody>
      {sales.slice(0,8).map(s=><tr key={s.id}><td>{s.receipt_no}</td><td>{new Date(s.created_at).toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}</td><td style={{textTransform:'capitalize'}}>{[...new Set((s.payments||[]).map(p=>p.method))].join(', ')||'—'}</td><td>{fmt(s.total)}</td><td><span className={'tag '+(s.status==='completed'?'gn':'rd')}>{s.status==='completed'?'Completed':'Voided'}</span></td></tr>)}
      {!sales.length&&<tr><td colSpan="5" className="mu">No sales yet.</td></tr>}</tbody></table></div>
    <div className="card"><b>Low stock</b>{low.map(p=><div className="ln" key={p.id}><span>{p.name}</span><b>{qty(p.id)}</b></div>)}{!low.length&&<p className="mu">Nothing is running low.</p>}</div></>
}

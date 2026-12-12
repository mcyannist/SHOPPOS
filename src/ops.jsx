import {useEffect,useState} from 'react'
import {sb} from './supabase'
import * as pr from './printers'
import {CameraScan,canCamera} from './camera'
import {callTerminal} from './terminal'
const fmt=n=>'₦'+Number(n||0).toLocaleString()

export function Purchasing({me,br}){
  const [pos,setPos]=useState([]),[prods,setProds]=useState([]),[sup,setSup]=useState([]),[f,setF]=useState({lines:[]}),[ld,setLd]=useState({}),[sel,setSel]=useState(null),[pp,setPp]=useState(null),[rl,setRl]=useState({}),[sn,setSn]=useState(''),[m,setM]=useState('')
  const load=()=>{sb.from('purchase_orders').select('*, suppliers(name,phone), purchase_order_items(*, products(name,track_expiry))').order('created_at',{ascending:false}).limit(50).then(r=>setPos(r.data||[]));sb.from('products').select('id,name').eq('active',true).order('name').then(r=>setProds(r.data||[]));sb.from('suppliers').select('*').order('name').then(r=>setSup(r.data||[]))}
  useEffect(()=>{load()},[])
  const nm=id=>prods.find(p=>p.id===id)?.name||''
  useEffect(()=>{if(!pp)return;const t=setTimeout(()=>window.print(),150);return()=>clearTimeout(t)},[pp])
  const addLine=()=>{if(!ld.product_id||!(+ld.qty>0))return setM('Choose a product and a quantity');setM('');setF({...f,lines:[...f.lines,{product_id:ld.product_id,qty:+ld.qty,unit_cost:+ld.unit_cost||0}]});setLd({})}
  const create=async()=>{setM('');const {error}=await sb.rpc('create_po',{p:{branch_id:br,supplier_id:f.supplier_id||null,note:f.note||null,items:f.lines}});error?setM(error.message):(setF({lines:[]}),load())}
  const addSup=async()=>{if(!sn.trim())return;const {error}=await sb.from('suppliers').insert({org_id:me.org_id,name:sn.trim()});error?setM(error.message):(setSn(''),load())}
  const recv=async()=>{setM('');const lines=Object.entries(rl).map(([item_id,v])=>({item_id,qty:+v.qty||0,batch_no:v.batch_no||null,expiry:v.expiry||null})).filter(x=>x.qty>0);const {error}=await sb.rpc('receive_po',{p_po:sel.id,p_lines:lines});error?setM(error.message):(setSel(null),setRl({}),load())}
  const cancel=async o=>{if(!confirm(`Cancel ${o.po_no}?`))return;const {error}=await sb.rpc('cancel_po',{p_po:o.id});error?setM(error.message):load()}
  const up=(id,k,v)=>setRl({...rl,[id]:{...(rl[id]||{}),[k]:v}})
  if(sel)return <><h1>Receive {sel.po_no}</h1><div className="card">{sel.purchase_order_items.map(i=>{const left=i.qty_ordered-i.qty_received;if(left<=0)return null;const v=rl[i.id]||{}
    return <div className="ln" style={{display:'block'}} key={i.id}><b>{i.products.name}</b> <span className="mu">{left} left to receive</span><div className="row"><input type="number" max={left} placeholder="Qty received" value={v.qty??''} onChange={e=>up(i.id,'qty',e.target.value)}/><input placeholder="Batch no." value={v.batch_no||''} onChange={e=>up(i.id,'batch_no',e.target.value)}/>{i.products.track_expiry&&<input type="date" title="Expiry date" value={v.expiry||''} onChange={e=>up(i.id,'expiry',e.target.value)}/>}</div></div>})}
    <div className="err">{m}</div><div className="row"><button onClick={()=>setSel(null)}>Back</button><button className="go" onClick={recv}>Receive into stock</button></div></div></>
  return <><h1>Purchase orders</h1><div className="card"><b>New order</b><div className="row"><select value={f.supplier_id||''} onChange={e=>setF({...f,supplier_id:e.target.value})}><option value="">Supplier (optional)</option>{sup.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><input placeholder="New supplier name" value={sn} onChange={e=>setSn(e.target.value)}/><button onClick={addSup}>Add supplier</button></div>
    <div className="row"><select value={ld.product_id||''} onChange={e=>setLd({...ld,product_id:e.target.value})}><option value="">Product</option>{prods.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><input type="number" placeholder="Qty" value={ld.qty||''} onChange={e=>setLd({...ld,qty:e.target.value})}/><input type="number" placeholder="Cost each ₦" value={ld.unit_cost||''} onChange={e=>setLd({...ld,unit_cost:e.target.value})}/><button onClick={addLine}>Add line</button></div>
    {f.lines.map((l,i)=><div className="ln" key={i}><span>{nm(l.product_id)} × {l.qty}</span><button onClick={()=>setF({...f,lines:f.lines.filter((_,j)=>j!==i)})}>Remove</button></div>)}
    <input placeholder="Note (optional)" value={f.note||''} onChange={e=>setF({...f,note:e.target.value})}/><div className="err">{m}</div><button className="go" disabled={!f.lines.length} onClick={create}>Create purchase order</button></div>
    {pos.map(o=><div className="card" key={o.id}><div className="ln" style={{border:0}}><b>{o.po_no} <span className="mu">{o.suppliers?.name||''}</span></b><span>{o.status} <button onClick={()=>{setPp(null);setTimeout(()=>setPp(o),0)}}>Print</button></span></div>{o.purchase_order_items.map(i=><div className="mu" key={i.id}>{i.products.name}: {i.qty_received}/{i.qty_ordered} received</div>)}
      {o.status==='ordered'&&<div className="row" style={{marginTop:8}}><button className="go" onClick={()=>setSel(o)}>Receive</button><button onClick={()=>cancel(o)}>Cancel</button></div>}</div>)}{pp&&<PoSheet o={pp} shop={me.organizations.name}/>}</>
}
function PoSheet({o,shop}){
  const tot=o.purchase_order_items.reduce((a,i)=>a+i.qty_ordered*i.unit_cost,0)
  return <div id="po"><h2>{shop}</h2><h3>Purchase order {o.po_no}</h3>
    <p>Date: {new Date(o.created_at).toLocaleDateString()}<br/>Supplier: {o.suppliers?.name||'Not set'}{o.suppliers?.phone?` (${o.suppliers.phone})`:''}<br/>Status: {o.status}</p>
    <table><thead><tr><th>Item</th><th>Qty</th><th>Cost each</th><th>Total</th></tr></thead><tbody>{o.purchase_order_items.map(i=><tr key={i.id}><td>{i.products.name}</td><td>{i.qty_ordered}</td><td>{fmt(i.unit_cost)}</td><td>{fmt(i.qty_ordered*i.unit_cost)}</td></tr>)}</tbody><tfoot><tr><td colSpan="3"><b>Total</b></td><td><b>{fmt(tot)}</b></td></tr></tfoot></table>
    {o.note&&<p>Note: {o.note}</p>}<p style={{marginTop:40}}>Prepared by: ____________________ &nbsp; Approved by: ____________________</p></div>
}

export function Transfers({br}){
  const [rows,setRows]=useState([]),[brs,setBrs]=useState([]),[prods,setProds]=useState([]),[to,setTo]=useState(''),[lines,setLines]=useState([]),[ld,setLd]=useState({}),[m,setM]=useState('')
  const load=()=>{sb.from('transfers').select('*, from_b:branches!transfers_from_branch_fkey(name), to_b:branches!transfers_to_branch_fkey(name), transfer_items(qty, products(name))').order('created_at',{ascending:false}).limit(50).then(r=>setRows(r.data||[]));sb.from('branches').select('id,name').then(r=>setBrs(r.data||[]));sb.from('products').select('id,name').eq('active',true).order('name').then(r=>setProds(r.data||[]))}
  useEffect(()=>{load()},[])
  const nm=id=>prods.find(p=>p.id===id)?.name||''
  const add=()=>{if(!ld.product_id||!(+ld.qty>0))return setM('Choose a product and a quantity');setM('');setLines([...lines,{product_id:ld.product_id,qty:+ld.qty}]);setLd({})}
  const send=async()=>{setM('');const {error}=await sb.rpc('create_transfer',{p_from:br,p_to:to,p_items:lines});error?setM(error.message):(setLines([]),load())}
  const recv=async t=>{const {error}=await sb.rpc('receive_transfer',{p_transfer:t.id});error?setM(error.message):load()}
  return <><h1>Transfers</h1><div className="card"><b>Send stock from this branch</b><select value={to} onChange={e=>setTo(e.target.value)}><option value="">To branch</option>{brs.filter(b=>b.id!==br).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
    <div className="row"><select value={ld.product_id||''} onChange={e=>setLd({...ld,product_id:e.target.value})}><option value="">Product</option>{prods.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><input type="number" placeholder="Qty" value={ld.qty||''} onChange={e=>setLd({...ld,qty:e.target.value})}/><button onClick={add}>Add</button></div>
    {lines.map((l,i)=><div className="ln" key={i}><span>{nm(l.product_id)} × {l.qty}</span><button onClick={()=>setLines(lines.filter((_,j)=>j!==i))}>Remove</button></div>)}
    <div className="err">{m}</div><button className="go" disabled={!to||!lines.length} onClick={send}>Send transfer</button></div>
    {rows.map(t=><div className="card" key={t.id}><div className="ln" style={{border:0}}><b>{t.from_b?.name} → {t.to_b?.name}</b><span>{t.status==='in_transit'?'In transit':'Received'}</span></div>{t.transfer_items.map((i,k)=><div className="mu" key={k}>{i.products.name} × {i.qty}</div>)}
      {t.status==='in_transit'&&t.to_branch===br&&<button className="go" style={{marginTop:8}} onClick={()=>recv(t)}>Receive here</button>}</div>)}</>
}

export function Stocktake({br}){
  const [st,setSt]=useState(null),[prods,setProds]=useState([]),[q,setQ]=useState(''),[cur,setCur]=useState(null),[n,setN]=useState(''),[v,setV]=useState([]),[m,setM]=useState(''),[cam,setCam]=useState(false)
  const refresh=id=>sb.rpc('stocktake_variance',{p_st:id}).then(r=>setV(r.data||[]))
  useEffect(()=>{setSt(null);setV([]);sb.from('stocktakes').select('id').eq('branch_id',br).eq('status','open').maybeSingle().then(r=>{if(r.data){setSt(r.data.id);refresh(r.data.id)}});sb.from('products').select('id,name,sku,barcode').eq('active',true).order('name').then(r=>setProds(r.data||[]))},[br])
  const start=async()=>{const {data,error}=await sb.rpc('start_stocktake',{p_branch:br});error?setM(error.message):(setSt(data),refresh(data))}
  const find=c=>{const qq=(typeof c==='string'?c:q).trim(),t=qq.toLowerCase(),p=prods.find(x=>x.barcode===qq||x.sku.toLowerCase()===t)||(t&&prods.find(x=>x.name.toLowerCase().includes(t)));p?(setCur(p),setM('')):setM('No product found')}
  const save=async()=>{const {error}=await sb.rpc('stocktake_count',{p_st:st,p_product:cur.id,p_counted:+n});if(error)return setM(error.message);setCur(null);setQ('');setN('');refresh(st)}
  const apply=async()=>{if(!confirm('Apply these counts? Stock levels will change.'))return;const {data,error}=await sb.rpc('apply_stocktake',{p_st:st});error?setM(error.message):(setM(`Applied. ${data} product(s) adjusted.`),setSt(null),setV([]))}
  return <><h1>Stocktake</h1><div className="err">{m}</div>{!st?<div className="card"><p>Count what is physically on the shelves, then apply the differences. Only products you count are changed.</p><button className="go" onClick={start}>Start stocktake</button></div>:<>
    <div className="card">{cam&&<CameraScan close={()=>setCam(false)} onCode={c=>{setCam(false);setQ(c);find(c)}}/>}{!cur&&canCamera()&&<button style={{marginBottom:8}} onClick={()=>setCam(true)}>Scan with camera</button>}{!cur?<input autoFocus placeholder="Scan a barcode, or type a SKU or name, then press Enter" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=>e.key==='Enter'&&find()}/>:<><b>{cur.name}</b><input autoFocus type="number" min="0" placeholder="How many are on the shelf?" value={n} onChange={e=>setN(e.target.value)} onKeyDown={e=>e.key==='Enter'&&n!==''&&save()}/><div className="row"><button onClick={()=>{setCur(null);setQ('')}}>Cancel</button><button className="go" onClick={save}>Save count</button></div></>}</div>
    <div className="card"><b>Counted so far</b><table><thead><tr><th>Product</th><th>System</th><th>Counted</th><th>Difference</th></tr></thead><tbody>{v.map(r=><tr key={r.product_id}><td>{r.name}</td><td>{r.system_qty}</td><td>{r.counted}</td><td style={{color:r.diff?'#d92d3f':'inherit'}}>{r.diff>0?'+':''}{r.diff}</td></tr>)}</tbody></table>
    <button className="go" disabled={!v.length} onClick={apply}>Apply counts</button></div></>}</>
}

export function Printers(){
  const [m,setM]=useState(''),[terms,setTerms]=useState([]),[,tick]=useState(0),g=(k,d)=>localStorage.getItem('shoppos_'+k)||d,s=(k,v)=>{localStorage.setItem('shoppos_'+k,v);tick(x=>x+1)}
  const run=f=>async()=>{try{await f();setM('Done');tick(x=>x+1)}catch(e){setM(e.message)}}
  const loadT=async()=>{setM('');try{const r=await callTerminal({action:'terminals'});setTerms(r.terminals||[]);if(!(r.terminals||[]).length)setM('No terminals found on this Paystack account.')}catch(e){setM(e.message)}}
  return <><h1>Printers</h1><div className="card"><p className="mu">Direct printing works in Chrome or Edge for printers that appear as a COM port. Other printers can still print with the normal Print buttons (receipt and labels).</p>
    <div className="row"><button className="go" onClick={run(()=>pr.connect('receipt'))}>{pr.has('receipt')?'Receipt printer connected':'Connect receipt printer'}</button><button onClick={run(()=>pr.printReceipt('TEST SHOP',{receipt_no:'TEST',lines:[{n:'Test item',q:1,p:1000}],total:1000,pay:'cash'},false))}>Test receipt</button><button onClick={run(pr.drawer)}>Open cash drawer</button></div>
    <div className="row"><label>Paper width<select value={g('cols','42')} onChange={e=>s('cols',e.target.value)}><option value="32">58mm (32 characters)</option><option value="42">80mm (42 characters)</option><option value="48">80mm (48 characters)</option></select></label><label>Speed (baud)<input value={g('baud','9600')} onChange={e=>s('baud',e.target.value)}/></label></div></div>
  <div className="card"><div className="row"><button className="go" onClick={run(()=>pr.connect('label'))}>{pr.has('label')?'Label printer connected':'Connect label printer'}</button></div>
    <div className="row"><label>Label width (mm)<input value={g('lw','50')} onChange={e=>s('lw',e.target.value)}/></label><label>Label height (mm)<input value={g('lh','30')} onChange={e=>s('lh',e.target.value)}/></label></div><div className="row"><label>Label printer language<select value={g('llang','tspl')} onChange={e=>s('llang',e.target.value)}><option value="tspl">TSPL (TSC, Xprinter, most compatibles)</option><option value="zpl">ZPL (Zebra)</option></select></label><label>Print resolution<select value={g('dpi','203')} onChange={e=>s('dpi',e.target.value)}><option value="203">203 dpi</option><option value="300">300 dpi</option></select></label></div><p className="mu">Use a product's Labels button to print. Printers that only have a Windows driver can still print labels with the normal Print button.</p></div>
  <div className="card"><b>Card terminal (Paystack)</b><p className="mu">Choose which Paystack Terminal this device sends card payments to. The Paystack secret key lives on the server, never in the app.</p><div className="row"><button onClick={loadT}>Load my terminals</button>{terms.length>0&&<select value={g('terminal','')} onChange={e=>s('terminal',e.target.value)}><option value="">Choose a terminal</option>{terms.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select>}</div>{g('terminal','')&&<p className="mu">This device uses terminal {g('terminal','')}.</p>}</div>
  <div className="err">{m}</div><p className="mu">Connections last until you close the browser. Reconnect each morning.</p></>
}

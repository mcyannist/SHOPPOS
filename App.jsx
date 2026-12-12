import {useEffect,useRef,useState,useCallback} from 'react'
import {sb} from './supabase'
import {sellSafe} from './offline'
import {Purchasing,Transfers,Stocktake,Printers} from './ops'
import {tryPrint} from './printers'
import {AskApproval,Approvals} from './approvals'
import {CameraScan,canCamera} from './camera'
import {useLive} from './live'
import {TerminalPay} from './terminal'
import {Users,SettingsHub,Taxonomy,Branches,Store} from './settings'
import {Dashboard,History,Customers,Status,Receipt,Labels,Staff,Display} from './extra'
const fmt=n=>'₦'+Number(n||0).toLocaleString()
const mgr=me=>me&&['owner','manager'].includes(me.role)

export default function App(){return location.hash==='#display'?<Display/>:<Main/>}
function Main(){
  const [ses,setSes]=useState(undefined),[me,setMe]=useState(null),[br,setBr]=useState(null),[tab,setTab]=useState('sell')
  const load=useCallback(async s=>{
    if(!s){setMe(null);return}
    let {data,error}=await sb.from('profiles').select('*, organizations(name,tax_rate)').eq('id',s.user.id).maybeSingle()
    if(error){try{data=JSON.parse(localStorage.getItem('shoppos_me'))}catch{}}else if(data)localStorage.setItem('shoppos_me',JSON.stringify(data))
    setMe(data||(error?null:false));if(data)setBr(data.branch_id)
  },[])
  useEffect(()=>{sb.auth.getSession().then(({data})=>{setSes(data.session);load(data.session)})
    const {data:l}=sb.auth.onAuthStateChange((_e,s)=>{setSes(s);load(s)});return()=>l.subscription.unsubscribe()},[load])
  if(ses===undefined)return <p className="mu" style={{padding:30}}>Loading…</p>
  if(!ses)return <Login/>
  if(me===false)return <Setup done={()=>load(ses)}/>
  if(!me)return <p className="mu" style={{padding:30}}>Loading…</p>
  const tabs=[...(mgr(me)?[['dash','Dashboard']]:[]),['sell','Sell'],['history','Sales history'],...(mgr(me)?[['appr','Approvals']]:[]),['cust','Customers'],...(mgr(me)?[['products','Products'],['stock','Stock and expiry'],['po','Purchase orders'],['transfer','Transfers'],['count','Stocktake'],['printers','Printers']]:[]),...(mgr(me)?[['settings','Settings']]:[]),...(me.role==='owner'?[['staff','Users']]:[])]
  return <div className="app"><nav className="side"><h2>{me.organizations.name}</h2>
    {tabs.map(([k,l])=><button key={k} className={(tab===k||(k==='settings'&&['tax','branches','store'].includes(tab)))?'on':''} onClick={()=>setTab(k)}>{l}</button>)}
    <button onClick={()=>sb.auth.signOut()} style={{marginTop:'auto'}}>Sign out ({me.role})</button></nav>
    <main className="main"><Status/>{tab==='dash'&&<Dashboard br={br}/>}{tab==='history'&&<History me={me}/>}{tab==='appr'&&<Approvals me={me}/>}{tab==='cust'&&<Customers me={me}/>}{tab==='po'&&<Purchasing me={me} br={br}/>}{tab==='transfer'&&<Transfers br={br}/>}{tab==='count'&&<Stocktake br={br}/>}{tab==='printers'&&<Printers/>}{tab==='staff'&&me.role==='owner'&&<Users me={me}/>}{tab==='settings'&&mgr(me)&&<SettingsHub me={me} go={setTab}/>}{tab==='tax'&&mgr(me)&&<Taxonomy go={setTab}/>}{tab==='branches'&&me.role==='owner'&&<Branches me={me} go={setTab}/>}{tab==='store'&&me.role==='owner'&&<Store me={me} go={setTab} reload={()=>load(ses)}/>}{tab==='sell'&&<Sell me={me} br={br}/>}{tab==='products'&&<Products me={me}/>}{tab==='stock'&&<Stock br={br}/>}</main></div>
}

function Login(){
  const [e,setE]=useState(''),[p,setP]=useState(''),[m,setM]=useState('')
  const go=async up=>{setM('');const f=up?sb.auth.signUp:sb.auth.signInWithPassword;const {error}=await f.call(sb.auth,{email:e,password:p});if(error)setM(error.message);else if(up)setM('Account created. If email confirmation is on, confirm it, then sign in.')}
  return <div className="auth card"><h1>ShopPOS</h1><input placeholder="Email" value={e} onChange={x=>setE(x.target.value)}/><input type="password" placeholder="Password" value={p} onChange={x=>setP(x.target.value)}/>
    <div className="err">{m}</div><div className="row"><button className="go" onClick={()=>go(false)}>Sign in</button><button onClick={()=>go(true)}>Create owner account</button></div></div>
}

function Setup({done}){
  const [o,setO]=useState(''),[b,setB]=useState('Main branch'),[n,setN]=useState(''),[m,setM]=useState('')
  const go=async()=>{const {error}=await sb.rpc('bootstrap_org',{p_org:o,p_branch:b,p_name:n});error?setM(error.message):done()}
  return <div className="auth card"><h1>Set up your shop</h1><input placeholder="Shop name" value={o} onChange={x=>setO(x.target.value)}/><input placeholder="First branch name" value={b} onChange={x=>setB(x.target.value)}/><input placeholder="Your name" value={n} onChange={x=>setN(x.target.value)}/>
    <div className="err">{m}</div><button className="go" onClick={go}>Create shop</button></div>
}

function useScanner(cb){  // USB and Bluetooth scanners type fast and end with Enter
  useEffect(()=>{let buf='',t=0
    const h=e=>{if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return
      const n=Date.now();if(n-t>80)buf='';t=n
      if(e.key==='Enter'){if(buf.length>=4)cb(buf);buf=''}else if(e.key.length===1)buf+=e.key}
    addEventListener('keydown',h);return()=>removeEventListener('keydown',h)},[cb])
}

function Sell({me,br}){
  const [items,setItems]=useState([]),[cust,setCust]=useState([]),[q,setQ]=useState(''),[cart,setCart]=useState([]),[disc,setDisc]=useState(''),[pay,setPay]=useState('cash'),[cu,setCu]=useState(''),[m,setM]=useState(''),[done,setDone]=useState(null),[ask,setAsk]=useState(false),[appr,setAppr]=useState(null),[cam,setCam]=useState(false),[tp,setTp]=useState(null),[conf,setConf]=useState(false)
  const sid=useRef(crypto.randomUUID())
  const loadItems=()=>sb.from('products').select('id,name,sku,barcode,price').eq('active',true).order('name').then(r=>{if(r.error){try{setItems(JSON.parse(localStorage.getItem('shoppos_p'))||[])}catch{}}else{setItems(r.data);localStorage.setItem('shoppos_p',JSON.stringify(r.data));setCart(c=>c.map(x=>{const p=r.data.find(y=>y.id===x.id);return p?{...x,name:p.name,price:p.price}:x}))}})
  useLive(me.org_id,loadItems)
  useEffect(()=>{loadItems();sb.from('customers').select('id,name').order('name').then(r=>setCust(r.data||[]))},[])
  const add=p=>{setM('');setDone(null);setCart(c=>c.find(x=>x.id===p.id)?c.map(x=>x.id===p.id?{...x,q:x.q+1}:x):[...c,{...p,q:1}])}
  const scan=useCallback(code=>{const p=items.find(x=>x.barcode===code||x.sku===code);p?add(p):setM('No product has the code '+code)},[items])
  useScanner(scan)
  const sub=cart.reduce((a,x)=>a+x.price*x.q,0),d=Math.min(+disc||0,sub),tax=Math.round((sub-d)*(me.organizations.tax_rate||0))/100,total=sub-d+tax,needsAppr=!mgr(me)&&d>0&&appr?.amount!==d
  const list=items.filter(p=>!q||(p.name+p.sku+(p.barcode||'')).toLowerCase().includes(q.toLowerCase())).slice(0,60)
  useEffect(()=>{localStorage.setItem('shoppos_display',JSON.stringify(done?{shop:me.organizations.name,done:done.total}:{shop:me.organizations.name,lines:cart.map(x=>({n:x.name,q:x.q,p:x.price})),total}))},[cart,disc,done])
  const key=e=>{if(e.key==='Enter'){const p=items.find(x=>x.barcode===q.trim()||x.sku===q.trim());if(p){add(p);setQ('')}}}
  const addCust=async()=>{const name=document.getElementById('nc').value.trim();if(!name)return;const {data,error}=await sb.from('customers').insert({org_id:me.org_id,name}).select().single();if(error)return setM(error.message);setCust(c=>[...c,data]);setCu(data.id);document.getElementById('nc').value=''}
  const go=async()=>{setM('')
    const body={id:sid.current,branch_id:br,customer_id:pay==='credit'?cu||null:null,discount:d,...(d>0&&appr?.amount===d?{approval_id:appr.id}:{}),items:cart.map(x=>({product_id:x.id,qty:x.q})),payments:[{method:pay,amount:total}]}
    const r=await sellSafe(body);if(r.error)return setM(r.error);const sd={...(r.data||{receipt_no:'(saved offline, will sync)'}),total,lines:cart.map(x=>({n:x.name,q:x.q,p:x.price})),pay:pay==='terminal'?'card':pay,disc:d,tax};setDone(sd);tryPrint(me.organizations.name,sd);setCart([]);setDisc('');sid.current=crypto.randomUUID();setAppr(null);setTp(null)}
  return <><h1>Sell <button onClick={()=>window.open(location.pathname+'#display','_blank')}>Customer display</button></h1><div className="pos"><section><div className="card"><div className="row"><input autoFocus placeholder="Scan a barcode or search products" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={key}/>{canCamera()&&<button onClick={()=>setCam(true)}>Scan with camera</button>}</div>{cam&&<CameraScan close={()=>setCam(false)} onCode={c=>{setCam(false);scan(c)}}/>}</div>
    <div className="tiles">{list.map(p=><button key={p.id} className="tile" onClick={()=>add(p)}><b>{p.name}</b><span>{fmt(p.price)}</span></button>)}</div></section>
    <aside className="card"><b>Cart</b>{cart.map(x=><div className="ln" key={x.id}><span>{x.name}</span><span><button onClick={()=>setCart(c=>c.map(y=>y.id===x.id?{...y,q:y.q-1}:y).filter(y=>y.q>0))}>−</button> {x.q} <button onClick={()=>add(x)}>+</button></span><b>{fmt(x.price*x.q)}</b></div>)}
      {!cart.length&&<p className="mu">Scan or tap items to start.</p>}
      <input type="number" min="0" placeholder="Discount ₦" value={disc} onChange={e=>setDisc(e.target.value)}/>
      {needsAppr&&<div className="row"><span className="err">This discount needs admin approval.</span><button onClick={()=>setAsk(true)}>Get approval</button></div>}
      {!needsAppr&&d>0&&!mgr(me)&&<p className="mu">Discount approved.</p>}
      <select value={pay} onChange={e=>setPay(e.target.value)}><option value="cash">Cash</option><option value="card">Card</option><option value="terminal">Card terminal</option><option value="mobile">Mobile</option><option value="credit">Credit</option></select>
      {pay==='terminal'&&<TerminalPay saleId={sid.current} amount={total} paid={tp} onPaid={setTp}/>}
      {pay==='credit'&&<><select value={cu} onChange={e=>setCu(e.target.value)}><option value="">Choose customer</option>{cust.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><div className="row"><input id="nc" placeholder="New customer name"/><button onClick={addCust}>Add</button></div></>}
      <div className="ln"><span>Tax ({me.organizations.tax_rate}%)</span><b>{fmt(tax)}</b></div><div className="ln"><b>Total</b><b>{fmt(total)}</b></div>
      {ask&&<AskApproval action="discount" refId={sid.current} amount={d} onClose={()=>setAsk(false)} onApproved={id=>{setAppr({id,amount:d});setAsk(false)}}/>}
      <div className="err">{m}</div>{done&&<p>✓ Sale {done.receipt_no} complete: {fmt(done.total)} <button onClick={()=>window.print()}>Print receipt</button></p>}{done&&<Receipt s={done} shop={me.organizations.name}/>}
      <button className="go" style={{width:'100%'}} disabled={!cart.length||needsAppr||(pay==='terminal'&&tp?.amount!==total)} onClick={()=>setConf(true)}>Complete sale</button>
      {conf&&<div className="modal"><div className="card"><b>Confirm sale</b>{cart.map(x=><div className="ln" key={x.id}><span>{x.name} × {x.q}</span><b>{fmt(x.price*x.q)}</b></div>)}{d>0&&<div className="ln"><span>Discount</span><b>-{fmt(d)}</b></div>}<div className="ln"><span>Tax</span><b>{fmt(tax)}</b></div><div className="ln"><b>Total</b><b>{fmt(total)}</b></div><p className="mu">Payment: {pay==='terminal'?'Card terminal (paid)':pay}</p><div className="row"><button className="go" onClick={()=>{setConf(false);go()}}>Confirm sale</button><button onClick={()=>setConf(false)}>Back</button></div></div></div>}</aside></div></>
}

function Products({me}){
  const [rows,setRows]=useState([]),[cats,setCats]=useState([]),[f,setF]=useState(null),[m,setM]=useState(''),[nc,setNc]=useState({name:'',code:''}),[lab,setLab]=useState(null)
  const load=()=>{sb.from('products').select('*, product_costs(cost)').order('name').then(r=>setRows(r.data||[]));sb.from('categories').select('*').order('name').then(r=>setCats(r.data||[]))}
  useEffect(load,[]);useLive(me.org_id,load)
  const set=(k,v)=>setF(x=>({...x,[k]:v}))
  const gen=async k=>{setM('');const r=k==='sku'?(f.category_id?await sb.rpc('next_sku',{p_category:f.category_id}):{error:{message:'Choose a category first'}}):await sb.rpc('next_barcode');r.error?setM(r.error.message):set(k,r.data)}
  const save=async()=>{setM('');const {error}=await sb.rpc('save_product',{p:{...f,price:+f.price||0,cost:+f.cost||0,expiry_warn_days:+f.expiry_warn_days||90}});error?setM(error.message):(setF(null),load())}
  const addCat=async()=>{const {error}=await sb.from('categories').insert({org_id:me.org_id,name:nc.name,code:nc.code.toUpperCase()});error?setM(error.message):(setNc({name:'',code:''}),load())}
  const del=async p=>{if(!confirm(`Delete ${p.name}? Sales history stays.`))return;const {error}=await sb.rpc('delete_product',{p_product:p.id,p_reason:'Deleted from app'});error?setM(error.message):load()}
  if(f)return <><h1>{f.id?'Edit':'Add'} product</h1><div className="card"><input placeholder="Product name *" value={f.name||''} onChange={e=>set('name',e.target.value)}/>
    <select value={f.category_id||''} onChange={e=>set('category_id',e.target.value)}><option value="">Category</option>{cats.map(c=><option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}</select>
    <div className="row"><input placeholder="SKU (blank = generate)" value={f.sku||''} onChange={e=>set('sku',e.target.value)}/>{!f.sku&&<button onClick={()=>gen('sku')}>Generate SKU</button>}</div>
    <div className="row"><input placeholder="Barcode (scan, or blank = generate)" value={f.barcode||''} onChange={e=>set('barcode',e.target.value)}/>{!f.barcode&&<button onClick={()=>gen('barcode')}>Generate barcode</button>}</div>
    <div className="row"><input type="number" placeholder="Cost price ₦" value={f.cost??''} onChange={e=>set('cost',e.target.value)}/><input type="number" placeholder="Selling price ₦" value={f.price??''} onChange={e=>set('price',e.target.value)}/></div>
    <label><input type="checkbox" style={{width:'auto'}} checked={!!f.track_expiry} onChange={e=>set('track_expiry',e.target.checked)}/> This product expires (track batches)</label>
    {f.track_expiry&&<input type="number" placeholder="Warn this many days before expiry" value={f.expiry_warn_days??90} onChange={e=>set('expiry_warn_days',e.target.value)}/>}
    <div className="err">{m}</div><div className="row"><button onClick={()=>setF(null)}>Cancel</button><button className="go" onClick={save}>Save product</button></div></div></>
  return <>{lab&&<Labels p={lab} close={()=>setLab(null)}/>}<h1>Products</h1><div className="card row"><input placeholder="New category name" value={nc.name} onChange={e=>setNc({...nc,name:e.target.value})}/><input placeholder="Code, e.g. BEA" maxLength={5} value={nc.code} onChange={e=>setNc({...nc,code:e.target.value})}/><button onClick={addCat}>Add category</button></div>
    <div className="err">{m}</div><button className="go" onClick={()=>setF({track_expiry:false})}>+ Add product</button>
    <div className="card" style={{marginTop:12,overflowX:'auto'}}><table><thead><tr><th>Name</th><th>SKU</th><th>Barcode</th><th>Cost</th><th>Price</th><th></th></tr></thead><tbody>{rows.map(p=><tr key={p.id}><td>{p.name}{p.track_expiry&&' ⏳'}</td><td>{p.sku}</td><td>{p.barcode}</td><td>{fmt(p.product_costs?.cost)}</td><td>{fmt(p.price)}</td>
      <td><button onClick={()=>setF({...p,cost:p.product_costs?.cost})}>Edit</button><button onClick={()=>setLab(p)}>Labels</button>{me.role==='owner'&&<button onClick={()=>del(p)}>Delete</button>}</td></tr>)}</tbody></table></div></>
}

function Stock({br}){
  const [prods,setProds]=useState([]),[lv,setLv]=useState([]),[ex,setEx]=useState([]),[f,setF]=useState({}),[m,setM]=useState('')
  const load=()=>{sb.from('products').select('id,name,track_expiry').order('name').then(r=>setProds(r.data||[]));sb.from('stock_levels').select('*').eq('branch_id',br).then(r=>setLv(r.data||[]));sb.rpc('expiring_soon',{p_branch:br}).then(r=>setEx(r.data||[]))}
  useEffect(load,[br])
  const nm=id=>prods.find(p=>p.id===id)?.name||'—',tr=prods.find(p=>p.id===f.p)?.track_expiry
  const recv=async()=>{setM('');const {error}=await sb.rpc('receive_stock',{p_branch:br,p_product:f.p,p_qty:+f.q,p_cost:+f.c||0,p_batch_no:f.b||null,p_expiry:f.e||null});error?setM(error.message):(setF({}),load())}
  const wo=async()=>{const {data,error}=await sb.rpc('write_off_expired',{p_branch:br});error?setM(error.message):(setM(`Written off ${data[0].items} batches worth ${fmt(data[0].value)}`),load())}
  return <><h1>Stock and expiry</h1><div className="card"><b>Receive stock</b><select value={f.p||''} onChange={e=>setF({...f,p:e.target.value})}><option value="">Product</option>{prods.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
    <div className="row"><input type="number" placeholder="Quantity" value={f.q||''} onChange={e=>setF({...f,q:e.target.value})}/><input type="number" placeholder="Cost each ₦" value={f.c||''} onChange={e=>setF({...f,c:e.target.value})}/></div>
    <div className="row"><input placeholder="Batch number" value={f.b||''} onChange={e=>setF({...f,b:e.target.value})}/><input type="date" disabled={!tr} title="Expiry date" value={f.e||''} onChange={e=>setF({...f,e:e.target.value})}/></div>
    <div className="err">{m}</div><button className="go" onClick={recv}>Receive</button></div>
    <div className="card"><div className="row"><b>Expiring soon</b><button onClick={wo}>Write off expired</button></div><table><tbody>{ex.map(x=><tr key={x.batch_id}><td>{x.product}</td><td>{x.batch_no}</td><td>{x.expiry_date}</td><td>{x.qty}</td><td>{x.days_left<0?'Expired':x.days_left+' days'}</td></tr>)}</tbody></table>{!ex.length&&<p className="mu">Nothing expiring.</p>}</div>
    <div className="card"><b>Stock levels</b><table><tbody>{lv.map(x=><tr key={x.product_id}><td>{nm(x.product_id)}</td><td>{x.qty}</td></tr>)}</tbody></table></div></>
}

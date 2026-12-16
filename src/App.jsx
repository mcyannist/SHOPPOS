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
import {Dash} from './dashboard'
import {Status,Receipt,Display} from './extra'
import {Products,Stock} from './catalog'
import {History,Customers,Reports} from './sales'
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
  const tabs=[...(mgr(me)?[['dash','Dashboard']]:[]),...(mgr(me)?[['reports','Reports']]:[]),['sell','Sell'],['history','Sales history'],...(mgr(me)?[['appr','Approvals']]:[]),['cust','Customers'],...(mgr(me)?[['products','Products'],['stock','Stock and expiry'],['po','Purchase orders'],['transfer','Transfers'],['count','Stocktake'],['printers','Printers']]:[]),...(mgr(me)?[['settings','Settings']]:[]),...(me.role==='owner'?[['staff','Users']]:[])]
  return <div className="app"><nav className="side"><h2>{me.organizations.name}</h2>
    {tabs.map(([k,l])=><button key={k} className={(tab===k||(k==='settings'&&['tax','branches','store'].includes(tab)))?'on':''} onClick={()=>setTab(k)}>{l}</button>)}
    <button onClick={()=>sb.auth.signOut()} style={{marginTop:'auto'}}>Sign out ({me.role})</button></nav>
    <main className="main"><Status/>{tab==='dash'&&<Dash br={br} go={setTab}/>}{tab==='history'&&<History me={me}/>}{tab==='appr'&&<Approvals me={me}/>}{tab==='cust'&&<Customers me={me}/>}{tab==='po'&&<Purchasing me={me} br={br}/>}{tab==='transfer'&&<Transfers br={br}/>}{tab==='count'&&<Stocktake br={br}/>}{tab==='printers'&&<Printers/>}{tab==='reports'&&mgr(me)&&<Reports/>}{tab==='staff'&&me.role==='owner'&&<Users me={me}/>}{tab==='settings'&&mgr(me)&&<SettingsHub me={me} go={setTab}/>}{tab==='tax'&&mgr(me)&&<Taxonomy go={setTab}/>}{tab==='branches'&&me.role==='owner'&&<Branches me={me} go={setTab}/>}{tab==='store'&&me.role==='owner'&&<Store me={me} go={setTab} reload={()=>load(ses)}/>}{tab==='sell'&&<Sell me={me} br={br}/>}{tab==='products'&&<Products me={me} br={br}/>}{tab==='stock'&&<Stock br={br}/>}</main></div>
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
  const [items,setItems]=useState([]),[cust,setCust]=useState([]),[q,setQ]=useState(''),[cart,setCart]=useState([]),[disc,setDisc]=useState(''),[pay,setPay]=useState('cash'),[cu,setCu]=useState(''),[m,setM]=useState(''),[done,setDone]=useState(null),[ask,setAsk]=useState(false),[appr,setAppr]=useState(null),[cam,setCam]=useState(false),[tp,setTp]=useState(null),[conf,setConf]=useState(false),[held,setHeld]=useState(()=>{try{return JSON.parse(localStorage.getItem('shoppos_held'))||[]}catch{return[]}}),[hl,setHl]=useState(null),[hv,setHv]=useState(false),[sh,setSh]=useState([]),[cats,setCats]=useState([]),[cf,setCf]=useState(''),[pn,setPn]=useState(''),[st,setSt]=useState(()=>{try{return JSON.parse(localStorage.getItem('shoppos_st_'+br))||{}}catch{return{}}}),[pd,setPd]=useState(null)
  const sid=useRef(crypto.randomUUID())
  const loadItems=()=>sb.from('products').select('id,name,sku,barcode,price,category_id,low_stock_at,track_expiry').eq('active',true).order('name').then(r=>{if(r.error){try{setItems(JSON.parse(localStorage.getItem('shoppos_p'))||[])}catch{}}else{setItems(r.data);localStorage.setItem('shoppos_p',JSON.stringify(r.data));setCart(c=>c.map(x=>{const p=r.data.find(y=>y.id===x.id);return p?{...x,name:p.name,price:p.price}:x}))}})
  useLive(me.org_id,loadItems)
  const loadStock=()=>sb.from('stock_levels').select('product_id,qty').eq('branch_id',br).then(r=>{if(r.error)return;const o={};(r.data||[]).forEach(x=>o[x.product_id]=x.qty);setSt(o);localStorage.setItem('shoppos_st_'+br,JSON.stringify(o))})
  const loadHeld=()=>sb.from('held_orders').select('*').eq('branch_id',br).order('created_at').then(r=>setSh(r.data||[]))
  useEffect(()=>{loadItems();loadHeld();loadStock();sb.from('customers').select('id,name,phone').order('name').then(r=>setCust(r.data||[]));sb.from('categories').select('id,name').order('name').then(r=>setCats(r.data||[]));const t=setInterval(()=>{loadHeld();loadStock()},30000);addEventListener('focus',loadStock);addEventListener('online',loadStock);return()=>{clearInterval(t);removeEventListener('focus',loadStock);removeEventListener('online',loadStock)}},[br])
  const stR=useRef(st),cartR=useRef(cart);stR.current=st;cartR.current=cart
  // an item with no stock can't be sold, whether tapped, typed or scanned; the server checks this too
  const add=p=>{
    setM('');setDone(null)
    const have=stR.current[p.id],inCart=cartR.current.find(x=>x.id===p.id)?.q||0
    if(have!==undefined){
      if(have<=0){const t=`${p.name} is out of stock.`;setM(t);return t}
      if(inCart+1>have){const t=`Only ${have} of ${p.name} left in stock.`;setM(t);return t}
    }
    setCart(c=>c.find(x=>x.id===p.id)?c.map(x=>x.id===p.id?{...x,q:x.q+1}:x):[...c,{...p,q:1}]);return null
  }
  const scan=useCallback(code=>{const p=items.find(x=>x.barcode===code||x.sku===code);if(!p){const t='No product has the code '+code;setM(t);return t}return add(p)||('Added '+p.name)},[items])
  const openD=async p=>{
    setPd({p});loadStock();const mg=mgr(me)
    const [b,c,s,bn]=await Promise.all([p.track_expiry?sb.from('batch_levels').select('batch_no,expiry_date,qty').eq('product_id',p.id).eq('branch_id',br):null,mg?sb.from('products').select('product_costs(cost)').eq('id',p.id).maybeSingle():null,mg?sb.from('stock_levels').select('branch_id,qty').eq('product_id',p.id):null,mg?sb.from('branches').select('id,name'):null].map(x=>x||Promise.resolve(null)))
    setPd({p,batches:(b?.data||[]).filter(x=>x.qty>0),cost:c?.data?.product_costs?.cost,branches:(s?.data||[]).map(x=>({name:bn?.data?.find(y=>y.id===x.branch_id)?.name||'Branch',qty:x.qty}))})
  }
  useScanner(scan)
  const sub=cart.reduce((a,x)=>a+x.price*x.q,0),d=Math.min(+disc||0,sub),tax=Math.round((sub-d)*(me.organizations.tax_rate||0))/100,total=sub-d+tax,needsAppr=!mgr(me)&&d>0&&appr?.amount!==d
  const list=items.filter(p=>(!cf||p.category_id===cf)&&(!q||(p.name+p.sku+(p.barcode||'')).toLowerCase().includes(q.toLowerCase()))).slice(0,60)
  useEffect(()=>{localStorage.setItem('shoppos_display',JSON.stringify(done?{shop:me.organizations.name,done:done.total}:{shop:me.organizations.name,lines:cart.map(x=>({n:x.name,q:x.q,p:x.price})),total}))},[cart,disc,done])
  const key=e=>{if(e.key==='Enter'){const p=items.find(x=>x.barcode===q.trim()||x.sku===q.trim());if(p){add(p);setQ('')}else if(q.trim())setM('No product has the code '+q.trim())}}
  const addCust=async()=>{const name=document.getElementById('nc').value.trim();if(!name)return;const {data,error}=await sb.from('customers').insert({org_id:me.org_id,name}).select().single();if(error)return setM(error.message);setCust(c=>[...c,data]);setCu(data.id);document.getElementById('nc').value=''}
  const saveHeld=h=>{setHeld(h);localStorage.setItem('shoppos_held',JSON.stringify(h))}
  const mine=[...sh.map(r=>({...r.payload,id:r.id,server:true})),...held.filter(h=>h.org===me.org_id&&h.br===br)]
  const snap=label=>({id:crypto.randomUUID(),label:(label||'').trim()||'Ticket '+(mine.length+1),org:me.org_id,br,cart,disc,pay,cu,sid:sid.current,appr,t:Date.now()})
  const clear=()=>{setCart([]);setDisc('');setCu('');setPn('');sid.current=crypto.randomUUID();setAppr(null);setTp(null)}
  const park=async label=>{const s=snap(label);if(navigator.onLine){const {error}=await sb.from('held_orders').insert({org_id:me.org_id,branch_id:br,created_by:me.id,payload:s});if(!error){loadHeld();return}}saveHeld([...held,s])}
  const drop=async h=>{if(h.server){await sb.from('held_orders').delete().eq('id',h.id);loadHeld()}else saveHeld(held.filter(x=>x.id!==h.id))}
  const holdIt=async()=>{await park(hl);clear();setHl(null)}
  const resume=async h=>{if(cart.length)await park('');await drop(h);setCart(h.cart);setDisc(h.disc);setPay(h.pay);setCu(h.cu||'');sid.current=h.sid;setAppr(h.appr||null);setTp(null);setHv(false)}
  const heldTotal=h=>h.cart.reduce((s,x)=>s+x.price*x.q,0)-(Number(h.disc)||0)
  const waText=s=>encodeURIComponent(`${me.organizations.name}\nReceipt ${s.receipt_no}\n${s.lines.map(l=>`${l.n} x${l.q}  ${fmt(l.p*l.q)}`).join('\n')}\n${s.disc?'Discount -'+fmt(s.disc)+'\n':''}Total ${fmt(s.total)}\nPaid by ${s.pay}\nThank you!`)
  const go=async()=>{setM('')
    const body={id:sid.current,branch_id:br,customer_id:cu||null,discount:d,...(d>0&&appr?.amount===d?{approval_id:appr.id}:{}),items:cart.map(x=>({product_id:x.id,qty:x.q})),payments:pay==='credit'&&+pn>0&&+pn<total?[{method:'cash',amount:+pn},{method:'credit',amount:total-pn}]:[{method:pay,amount:total}]}
    const r=await sellSafe(body);if(r.error)return setM(r.error);const sd={...(r.data||{receipt_no:'(saved offline, will sync)'}),total,lines:cart.map(x=>({n:x.name,q:x.q,p:x.price})),pay:pay==='terminal'?'card':pay,disc:d,tax,phone:cust.find(c=>c.id===cu)?.phone};setDone(sd);tryPrint(me.organizations.name,sd);setSt(o=>{const n={...o};cart.forEach(x=>{if(n[x.id]!==undefined)n[x.id]-=x.q});return n});setTimeout(loadStock,1500);clear()}
  return <><h1>Sell <button onClick={()=>window.open(location.pathname+'#display','_blank')}>Customer display</button></h1><div className="pos"><section><div className="card"><div className="row"><input autoFocus placeholder="Scan a barcode or search products" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={key}/><select value={cf} onChange={e=>setCf(e.target.value)} style={{maxWidth:200}}><option value="">All categories</option>{cats.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>{canCamera()&&<button onClick={()=>setCam(true)}>📷 Scan with phone camera</button>}</div>{cam&&<CameraScan keep close={()=>setCam(false)} onCode={scan}/>}</div>
    <div className="tiles">{list.map(p=>{const have=st[p.id],lv=have===undefined?'':have<=0?'out':have<=(p.low_stock_at??5)?'low':'';return <div className="tilew" key={p.id}><button className={'tile'+(lv==='out'?' out':'')} onClick={()=>add(p)}><b>{p.name}</b><span>{fmt(p.price)}</span>{have!==undefined&&<em className={'stk '+lv}>{lv==='out'?'Out of stock':lv==='low'?have+' left':have+' in stock'}</em>}</button><button className="info" title="Details" aria-label={'Details for '+p.name} onClick={()=>openD(p)}>ⓘ</button></div>})}</div></section>
    <aside className="card"><div className="sr"><b>🛒 Cart <span className="tag">{cart.reduce((s,x)=>s+x.q,0)}</span></b>{cart.length>0&&<button className="lnk" onClick={clear}>Clear all</button>}</div>{cart.map(x=><div className="ln" key={x.id}><span>{x.name}</span><span><button onClick={()=>setCart(c=>c.map(y=>y.id===x.id?{...y,q:y.q-1}:y).filter(y=>y.q>0))}>−</button> {x.q} <button onClick={()=>add(x)}>+</button></span><b>{fmt(x.price*x.q)}</b><button className="lnk" onClick={()=>setCart(c=>c.filter(y=>y.id!==x.id))}>Remove</button></div>)}
      {!cart.length&&<p className="mu">Scan or tap items to start.</p>}
      <input type="number" min="0" placeholder="Discount ₦" value={disc} onChange={e=>setDisc(e.target.value)}/>
      {needsAppr&&<div className="row"><span className="err">This discount needs admin approval.</span><button onClick={()=>setAsk(true)}>Get approval</button></div>}
      {!needsAppr&&d>0&&!mgr(me)&&<p className="mu">Discount approved.</p>}
      <div className="chips">{[['cash','Cash'],['card','Card'],['terminal','Terminal'],['mobile','Transfer'],['credit','Credit']].map(([v,l])=><button key={v} className={pay===v?'on':''} onClick={()=>setPay(v)}>{l}</button>)}</div>
      {pay==='terminal'&&<TerminalPay saleId={sid.current} amount={total} paid={tp} onPaid={setTp}/>}
      <select value={cu} onChange={e=>setCu(e.target.value)}><option value="">{pay==='credit'?'Choose customer (required)':'Customer (optional)'}</option>{cust.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><div className="row"><input id="nc" placeholder="New customer name"/><button onClick={addCust}>Add</button></div>{pay==='credit'&&<input type="number" min="0" placeholder="Paid now ₦ (the rest is owed)" value={pn} onChange={e=>setPn(e.target.value)}/>}
      <div className="ln"><span>Subtotal</span><b>{fmt(sub)}</b></div>{d>0&&<div className="ln"><span>Discount</span><b>-{fmt(d)}</b></div>}<div className="ln"><span>Tax ({me.organizations.tax_rate}%)</span><b>{fmt(tax)}</b></div><div className="ln"><b>Total</b><b>{fmt(total)}</b></div>
      {ask&&<AskApproval action="discount" refId={sid.current} amount={d} onClose={()=>setAsk(false)} onApproved={id=>{setAppr({id,amount:d});setAsk(false)}}/>}
      <div className="err">{m}</div>{done&&<div className="modal"><div className="card" style={{textAlign:'center'}}><div style={{fontSize:56,color:'var(--ok,#1f9d57)'}}>✓</div><h2 style={{margin:0}}>Sale complete</h2><p className="mu">Receipt {done.receipt_no}</p><b style={{fontSize:30}}>{fmt(done.total)}</b><p className="mu">Paid by {done.pay}</p><div className="row"><button onClick={()=>window.print()}>Print receipt</button><button onClick={()=>window.open('https://wa.me/'+(done.phone?(p=>{let d=p.replace(/\D/g,'');return d[0]==='0'?'234'+d.slice(1):d})(done.phone):'')+'?text='+waText(done),'_blank')}>Send on WhatsApp</button></div><button className="go" onClick={()=>setDone(null)}>New sale</button></div></div>}{done&&<Receipt s={done} shop={me.organizations.name}/>}
      <div className="row"><button disabled={!cart.length||(pay==='terminal'&&!!tp)} onClick={()=>setHl('')}>⏸ Hold</button><button onClick={()=>setHv(true)}>Held ({mine.length})</button></div>
      <button className="go" style={{width:'100%'}} disabled={!cart.length||needsAppr||(pay==='terminal'&&tp?.amount!==total)} onClick={()=>setConf(true)}>Complete sale</button>
      {conf&&<div className="modal"><div className="card"><b>Confirm sale</b>{cart.map(x=><div className="ln" key={x.id}><span>{x.name} × {x.q}</span><b>{fmt(x.price*x.q)}</b></div>)}{d>0&&<div className="ln"><span>Discount</span><b>-{fmt(d)}</b></div>}<div className="ln"><span>Tax</span><b>{fmt(tax)}</b></div><div className="ln"><b>Total</b><b>{fmt(total)}</b></div><p className="mu">Payment: {pay==='terminal'?'Card terminal (paid)':pay}</p><div className="row"><button className="go" onClick={()=>{setConf(false);go()}}>Confirm sale</button><button onClick={()=>setConf(false)}>Back</button></div></div></div>}
      {pd&&(()=>{const p=pd.p,have=st[p.id],low=p.low_stock_at??5,tc=have===undefined?'':have<=0?'rd':have<=low?'am':'gn';return <div className="modal"><div className="card"><div className="sr"><b style={{fontSize:18}}>{p.name}</b><button className="lnk" onClick={()=>setPd(null)}>✕</button></div>{have!==undefined&&<div className="sr"><span>Stock remaining</span><span className={'tag '+tc} style={{fontSize:16}}>{have<=0?'Out of stock':have+' in stock'}</span></div>}<div className="ln"><span>Price</span><b>{fmt(p.price)}</b></div><div className="ln"><span>Low-stock alert at</span><b>{low}</b></div><div className="ln"><span>SKU</span><b>{p.sku}</b></div>{p.barcode&&<div className="ln"><span>Barcode</span><b>{p.barcode}</b></div>}{p.category_id&&<div className="ln"><span>Category</span><b>{cats.find(c=>c.id===p.category_id)?.name}</b></div>}{pd.cost!=null&&<div className="ln"><span>Cost and margin</span><b>{fmt(pd.cost)} · {p.price>0?Math.round((p.price-pd.cost)/p.price*100):0}%</b></div>}{pd.batches?.length>0&&<><b>Batches</b>{pd.batches.map((x,i)=><div className="ln" key={i}><span>{x.batch_no||'No batch no.'} <small className="mu">expires {x.expiry_date||'—'}</small></span><b>{x.qty}</b></div>)}</>}{pd.branches?.length>1&&<><b>Stock by branch</b>{pd.branches.map((x,i)=><div className="ln" key={i}><span>{x.name}</span><b>{x.qty}</b></div>)}</>}<div className="row"><button className="go" disabled={have!==undefined&&have<=0} onClick={()=>{add(p);setPd(null)}}>Add to cart</button><button onClick={()=>setPd(null)}>Close</button></div></div></div>})()}
      {hl!==null&&<div className="modal"><div className="card"><b>Hold this ticket</b><p className="mu">Set the sale aside to serve the next customer. You can bring it back from Held.</p><input autoFocus placeholder="Label, e.g. Amaka, lashes" value={hl} onChange={e=>setHl(e.target.value)} onKeyDown={e=>e.key==='Enter'&&holdIt()}/><div className="row"><button className="go" onClick={holdIt}>Hold ticket</button><button onClick={()=>setHl(null)}>Cancel</button></div></div></div>}
      {hv&&<div className="modal"><div className="card"><b>Held tickets</b>{mine.map(h=><div className="ln" key={h.id}><span>{h.label}<br/><small className="mu">{h.cart.length} item(s) · {fmt(heldTotal(h))} · {new Date(h.t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></span><span><button className="go" style={{width:'auto'}} onClick={()=>resume(h)}>Resume</button> <button onClick={()=>drop(h)}>Discard</button></span></div>)}{!mine.length&&<p className="mu">No held tickets.</p>}<button onClick={()=>setHv(false)}>Close</button></div></div>}</aside></div></>
}


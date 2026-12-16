import {useEffect,useState} from 'react'
import {sb} from './supabase'
import {Labels} from './extra'
import {useLive} from './live'
const fmt=n=>'₦'+Number(n||0).toLocaleString()
const margin=(p,c)=>+p>0?Math.round((p-(c||0))/p*100):0
const Head=({t,d,children})=><div className="sr"><div><h1 style={{margin:0}}>{t}</h1><p className="mu" style={{margin:'4px 0 14px'}}>{d}</p></div><div className="row" style={{flex:'none'}}>{children}</div></div>
const Kp=({l,v,c})=><div className={'kp '+c}><small>{l}</small><b>{v}</b></div>

// ---------- Products ----------
export function Products({me,br}){
  const [rows,setRows]=useState([]),[cats,setCats]=useState([]),[f,setF]=useState(null),[m,setM]=useState(''),[nc,setNc]=useState({name:'',code:''}),[lab,setLab]=useState(null),[q,setQ]=useState(''),[fc,setFc]=useState(''),[fs,setFs]=useState('1'),[lv,setLv]=useState([]),[fk,setFk]=useState('')
  const load=()=>{br&&sb.from('stock_levels').select('product_id,qty').eq('branch_id',br).then(r=>setLv(r.data||[]));sb.from('products').select('*, product_costs(cost)').order('name').then(r=>setRows(r.data||[]));sb.from('categories').select('*').order('name').then(r=>setCats(r.data||[]))}
  useEffect(load,[br]);useLive(me.org_id,load)
  useEffect(()=>{const t=setInterval(load,30000);return()=>clearInterval(t)},[br])
  const qty=id=>lv.find(l=>l.product_id===id)?.qty||0
  const stat=p=>qty(p.id)<=0?'out':qty(p.id)<=(p.low_stock_at??5)?'low':'ok'
  const set=(k,v)=>setF(x=>({...x,[k]:v}))
  const gen=async k=>{setM('');const r=k==='sku'?(f.category_id?await sb.rpc('next_sku',{p_category:f.category_id}):{error:{message:'Choose a category first'}}):await sb.rpc('next_barcode');r.error?setM(r.error.message):set(k,r.data)}
  const save=async()=>{
    setM('');if(!(f.name||'').trim()||f.price===undefined||f.price==='')return setM('Product name and selling price are required.')
    const {error}=await sb.rpc('save_product',{p:{...f,price:+f.price||0,cost:+f.cost||0,expiry_warn_days:+f.expiry_warn_days||90,low_stock_at:f.low_stock_at===''||f.low_stock_at==null?5:+f.low_stock_at,active:f.active!==false}})
    error?setM(error.message):(setF(null),load())
  }
  const addCat=async()=>{const {error}=await sb.from('categories').insert({org_id:me.org_id,name:nc.name,code:nc.code.toUpperCase()});error?setM(error.message):(setNc({name:'',code:''}),load())}
  const del=async p=>{if(!confirm(`Delete ${p.name}? Sales history stays.`))return;const {error}=await sb.rpc('delete_product',{p_product:p.id,p_reason:'Deleted from app'});error?setM(error.message):load()}
  const cn=id=>cats.find(c=>c.id===id)?.name||''
  if(f){
    const cost=f.cost??f.product_costs?.cost
    return <><Head t={(f.id?'Edit':'Add New')+' Product'} d="Name, codes, category, pricing and stock alerts."><button onClick={()=>setF(null)}>← Back</button></Head>
      <div className="card"><b>ℹ️ Basic information</b>
        <input placeholder="Product name *" value={f.name||''} onChange={e=>set('name',e.target.value)}/>
        <select value={f.category_id||''} onChange={e=>set('category_id',e.target.value)}><option value="">Category</option>{cats.map(c=><option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}</select>
        <div className="row"><input placeholder="SKU (blank = generate)" value={f.sku||''} onChange={e=>set('sku',e.target.value)}/>{!f.sku&&<button onClick={()=>gen('sku')}>Generate SKU</button>}</div>
        <div className="row"><input placeholder="Barcode (scan, or blank = generate)" value={f.barcode||''} onChange={e=>set('barcode',e.target.value)}/>{!f.barcode&&<button onClick={()=>gen('barcode')}>Generate barcode</button>}</div></div>
      <div className="card"><b>₦ Pricing and alerts</b>
        <div className="row"><label>Cost price ₦<input type="number" min="0" value={cost??''} onChange={e=>set('cost',e.target.value)}/></label><label>Selling price ₦ *<input type="number" min="0" value={f.price??''} onChange={e=>set('price',e.target.value)}/></label><label>Profit margin<input disabled value={margin(f.price,cost)+'%'}/></label></div>
        <div className="row"><label>Low-stock alert at<input type="number" min="0" value={f.low_stock_at??5} onChange={e=>set('low_stock_at',e.target.value)}/></label><label>Status<select value={f.active===false?'0':'1'} onChange={e=>set('active',e.target.value==='1')}><option value="1">Active</option><option value="0">Inactive (hidden from Sell)</option></select></label></div>
        <label style={{flexDirection:'row',display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} checked={!!f.track_expiry} onChange={e=>set('track_expiry',e.target.checked)}/> This product expires (track batches)</label>
        {f.track_expiry&&<input type="number" placeholder="Warn this many days before expiry" value={f.expiry_warn_days??90} onChange={e=>set('expiry_warn_days',e.target.value)}/>}
        <div className="err">{m}</div><div className="row"><button onClick={()=>setF(null)}>Cancel</button><button className="go" onClick={save}>Save product</button></div></div></>
  }
  const L=rows.filter(p=>(!q||(p.name+(p.sku||'')+(p.barcode||'')).toLowerCase().includes(q.toLowerCase()))&&(!fc||p.category_id===fc)&&(fs==='all'||(fs==='1')===(p.active!==false))&&(!fk||stat(p)===fk))
  return <>{lab&&<Labels p={lab} close={()=>setLab(null)}/>}
    <Head t="Products" d="Your catalogue: names, codes, categories and prices. Stock shows what is on the shelf at this branch."><button className="go" onClick={()=>setF({track_expiry:false,low_stock_at:5})}>+ Add Product</button></Head>
    <div className="kps"><Kp l="Total products" v={rows.length} c="pu"/><Kp l="Active" v={rows.filter(p=>p.active!==false).length} c="gn"/><Kp l="Inactive" v={rows.filter(p=>p.active===false).length} c="bl"/><Kp l="Categories" v={cats.length} c="rd"/></div>
    <div className="card"><b>New category</b><div className="row"><input placeholder="Category name" value={nc.name} onChange={e=>setNc({...nc,name:e.target.value})}/><input placeholder="Code, e.g. BEA" maxLength={5} value={nc.code} onChange={e=>setNc({...nc,code:e.target.value})}/><button onClick={addCat}>Add category</button></div></div>
    <div className="err">{m}</div>
    <div className="card"><div className="row"><input placeholder="Search products, SKU, barcode…" value={q} onChange={e=>setQ(e.target.value)}/><select value={fc} onChange={e=>setFc(e.target.value)}><option value="">All categories</option>{cats.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><select value={fs} onChange={e=>setFs(e.target.value)}><option value="1">Active products</option><option value="0">Inactive</option><option value="all">All</option></select><select value={fk} onChange={e=>setFk(e.target.value)}><option value="">All stock levels</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></div>
      <div style={{overflowX:'auto'}}><table><thead><tr><th>Product</th><th>SKU</th><th>Category</th><th>Stock</th><th>Cost</th><th>Price</th><th>Margin</th><th></th></tr></thead><tbody>
        {L.map(p=><tr key={p.id}><td><b>{p.name}</b>{p.track_expiry&&' ⏳'}<br/><small className="mu">{p.barcode}</small></td><td>{p.sku}</td><td>{cn(p.category_id)}</td><td><b>{qty(p.id)}</b> <span className={'tag '+(stat(p)==='out'?'rd':stat(p)==='low'?'am':'gn')}>{stat(p)==='out'?'Out':stat(p)==='low'?'Low':'In stock'}</span></td><td>{fmt(p.product_costs?.cost)}</td><td>{fmt(p.price)}</td><td>{margin(p.price,p.product_costs?.cost)}%</td>
          <td><button onClick={()=>setF({...p,cost:p.product_costs?.cost})}>Edit</button> <button onClick={()=>setLab(p)}>Labels</button>{me.role==='owner'&&<> <button onClick={()=>del(p)}>Delete</button></>}</td></tr>)}
        {!L.length&&<tr><td colSpan="8" className="mu">No products found.</td></tr>}</tbody></table></div></div></>
}

// ---------- Stock and expiry ----------
export function Stock({br}){
  const [prods,setProds]=useState([]),[lv,setLv]=useState([]),[ex,setEx]=useState([]),[f,setF]=useState({}),[m,setM]=useState(''),[q,setQ]=useState(''),[fl,setFl]=useState('')
  const load=()=>{sb.from('products').select('id,name,sku,barcode,track_expiry,low_stock_at,active,product_costs(cost)').order('name').then(r=>setProds(r.data||[]));sb.from('stock_levels').select('*').eq('branch_id',br).then(r=>setLv(r.data||[]));sb.rpc('expiring_soon',{p_branch:br}).then(r=>setEx(r.data||[]))}
  useEffect(load,[br])
  const qty=id=>lv.find(l=>l.product_id===id)?.qty||0,tr=prods.find(p=>p.id===f.p)?.track_expiry
  const act=prods.filter(p=>p.active!==false),low=p=>qty(p.id)<=p.low_stock_at
  const recv=async()=>{setM('');const {error}=await sb.rpc('receive_stock',{p_branch:br,p_product:f.p,p_qty:+f.q,p_cost:+f.c||0,p_batch_no:f.b||null,p_expiry:f.e||null});error?setM(error.message):(setF({}),load())}
  const wo=async()=>{const {data,error}=await sb.rpc('write_off_expired',{p_branch:br});error?setM(error.message):(setM(`Written off ${data[0].items} batches worth ${fmt(data[0].value)}`),load())}
  const L=act.filter(p=>(!q||(p.name+(p.sku||'')+(p.barcode||'')).toLowerCase().includes(q.toLowerCase()))&&(!fl||(fl==='out'?qty(p.id)<=0:low(p)&&qty(p.id)>0)))
  const value=p=>qty(p.id)*(p.product_costs?.cost||0)
  return <><div className="sr"><div><h1 style={{margin:0}}>Stock and expiry</h1><p className="mu" style={{margin:'4px 0 14px'}}>Quantities at this branch, new stock and batches that are close to expiring.</p></div></div>
    <div className="kps"><Kp l="Products stocked" v={act.filter(p=>qty(p.id)>0).length} c="pu"/><Kp l="Total units" v={act.reduce((a,p)=>a+Math.max(0,qty(p.id)),0)} c="bl"/><Kp l="Stock value (cost)" v={fmt(act.reduce((a,p)=>a+Math.max(0,value(p)),0))} c="gn"/><Kp l="Low stock" v={act.filter(p=>low(p)&&qty(p.id)>0).length} c="am"/><Kp l="Out of stock" v={act.filter(p=>qty(p.id)<=0).length} c="rd"/></div>
    <div className="card"><b>Receive stock</b><select value={f.p||''} onChange={e=>setF({...f,p:e.target.value})}><option value="">Product</option>{act.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <div className="row"><input type="number" placeholder="Quantity" value={f.q||''} onChange={e=>setF({...f,q:e.target.value})}/><input type="number" placeholder="Cost each ₦" value={f.c||''} onChange={e=>setF({...f,c:e.target.value})}/></div>
      <div className="row"><input placeholder="Batch number" value={f.b||''} onChange={e=>setF({...f,b:e.target.value})}/><input type="date" disabled={!tr} title="Expiry date" value={f.e||''} onChange={e=>setF({...f,e:e.target.value})}/></div>
      <div className="err">{m}</div><button className="go" onClick={recv}>Receive</button></div>
    <div className="card"><div className="row"><b>Expiring soon</b><button onClick={wo}>Write off expired</button></div><div style={{overflowX:'auto'}}><table><tbody>{ex.map(x=><tr key={x.batch_id}><td>{x.product}</td><td>{x.batch_no}</td><td>{x.expiry_date}</td><td>{x.qty}</td><td>{x.days_left<0?'Expired':x.days_left+' days'}</td></tr>)}</tbody></table></div>{!ex.length&&<p className="mu">Nothing expiring.</p>}</div>
    <div className="card"><b>Stock levels</b><div className="row"><input placeholder="Search product, SKU or barcode…" value={q} onChange={e=>setQ(e.target.value)}/><select value={fl} onChange={e=>setFl(e.target.value)}><option value="">All stock levels</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></div>
      <div style={{overflowX:'auto'}}><table><thead><tr><th>Product</th><th>SKU</th><th>Quantity</th><th>Value (cost)</th><th>Status</th></tr></thead><tbody>
        {L.map(p=><tr key={p.id}><td><b>{p.name}</b></td><td>{p.sku}</td><td>{qty(p.id)}</td><td>{fmt(Math.max(0,value(p)))}</td><td><span className={'tag '+(qty(p.id)<=0?'rd':low(p)?'am':'gn')}>{qty(p.id)<=0?'Out':low(p)?'Low':'OK'}</span></td></tr>)}
        {!L.length&&<tr><td colSpan="5" className="mu">No stock items found.</td></tr>}</tbody></table></div></div></>
}

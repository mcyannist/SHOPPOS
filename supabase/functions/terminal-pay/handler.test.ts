// Run with:  deno run handler.test.ts     (no network and no Paystack account needed; Paystack and the database are faked)
import {handle} from './handler.ts'
const ok=(c:boolean,m:string)=>{if(!c)throw new Error('FAIL: '+m);console.log('PASS:',m)}
function fakeDb(t:any){
  return {from(name:string){
    const f:any[]=[];let op='select',patch:any=null
    const rows=()=>t[name].filter((r:any)=>f.every(x=>x(r)))
    const b:any={select(){return b},order(){return b},limit(){return b},
      eq(k:string,v:any){f.push((r:any)=>r[k]===v);return b},
      in(k:string,vs:any[]){f.push((r:any)=>vs.includes(r[k]));return b},
      update(p:any){op='update';patch=p;return b},
      insert(r:any){t[name].push({id:crypto.randomUUID(),status:'pending',created_at:new Date().toISOString(),...r});return Promise.resolve({error:null})},
      maybeSingle(){return Promise.resolve({data:rows()[0]??null})},
      then(res:any){if(op==='update')rows().forEach((r:any)=>Object.assign(r,patch));return res({error:null})}}
    return b}}
}
const world=()=>{
  const tables:any={profiles:[{id:'cashier1',org_id:'o1',role:'cashier',active:true},{id:'cashier2',org_id:'o1',role:'cashier',active:true},{id:'mgr',org_id:'o1',role:'manager',active:true}],sales:[],terminal_payments:[]}
  const calls:any[]=[];const st={paid:false,paidKobo:0,customerCreateFails:false}
  const ps=async(path:string,init?:any)=>{
    calls.push({path,method:init?.method||'GET',body:init?.body?JSON.parse(init.body):null})
    if(path==='/customer'&&init?.method==='POST'){if(st.customerCreateFails)throw new Error('Customer exists');return {data:{customer_code:'CUS_1'}}}
    if(path.startsWith('/customer/'))return {data:{customer_code:'CUS_9'}}
    if(path==='/paymentrequest')return {data:{id:55,request_code:'PRQ_'+calls.length,offline_reference:'OFF'+calls.length}}
    if(path.endsWith('/event'))return {data:{id:999}}
    if(path.startsWith('/paymentrequest/verify/'))return {data:{paid:st.paid,amount:st.paidKobo}}
    if(path==='/terminal')return {data:[{terminal_id:'T1',name:'Front counter',status:'online'}]}
    throw new Error('unexpected '+path)}
  const as=(u:string|null)=>(body:any)=>handle(new Request('http://x',{method:'POST',body:JSON.stringify(body),headers:{}}),{db:fakeDb(tables),ps,walkinEmail:'w@x.com',userId:async()=>u}).then(async r=>({s:r.status,j:await r.json()}))
  return {tables,calls,st,as}
}
const S1='11111111-1111-1111-1111-111111111111',S2='22222222-2222-2222-2222-222222222222'
let w=world()
ok((await w.as(null)({action:'terminals'})).s===401,'no login is refused')
ok((await w.as('cashier1')({action:'terminals'})).s===403,'a cashier cannot list terminals')
ok((await w.as('mgr')({action:'terminals'})).j.terminals[0].id==='T1','a manager can list terminals')
ok((await w.as('cashier1')({action:'start',sale_id:S1,amount:0,terminal_id:'T1'})).s===400,'zero amount is refused')

let r=await w.as('cashier1')({action:'start',sale_id:S1,amount:900,terminal_id:'T1'})
const code=r.j.request_code
ok(r.j.status==='pending'&&!!code,'start creates a pending request')
const pr=w.calls.find((c:any)=>c.path==='/paymentrequest')
ok(pr.body.amount===90000&&pr.body.send_notification===false,'amount is sent in kobo and no email is sent')
const ev=w.calls.find((c:any)=>c.path==='/terminal/T1/event')
ok(ev.body.type==='invoice'&&ev.body.action==='process'&&ev.body.data.id===55,'the request is pushed to the terminal')
ok(w.tables.terminal_payments[0].status==='pending'&&w.tables.terminal_payments[0].paystack_id==='55','a pending row is saved')

ok((await w.as('cashier1')({action:'status',request_code:code})).j.status==='pending','status is pending before payment')
w.st.paid=true;w.st.paidKobo=50000
ok((await w.as('cashier1')({action:'status',request_code:code})).j.status==='pending','a part payment does not count')
w.st.paidKobo=90000
ok((await w.as('cashier2')({action:'status',request_code:code})).s===404,'another cashier cannot read it')
ok((await w.as('cashier1')({action:'status',request_code:code})).j.status==='paid','full payment is confirmed')
ok(w.tables.terminal_payments[0].status==='paid'&&!!w.tables.terminal_payments[0].paid_at,'the row is marked paid')
const n=w.calls.filter((c:any)=>c.path==='/paymentrequest').length
r=await w.as('cashier1')({action:'start',sale_id:S1,amount:900,terminal_id:'T1'})
ok(r.j.status==='paid'&&w.calls.filter((c:any)=>c.path==='/paymentrequest').length===n,'starting again after payment does not charge twice')

w=world()
await w.as('cashier1')({action:'start',sale_id:S2,amount:500,terminal_id:'T1'})
r=await w.as('cashier1')({action:'start',sale_id:S2,amount:500,terminal_id:'T1'})
ok(w.calls.filter((c:any)=>c.path==='/paymentrequest').length===1,'pressing Send twice makes one request')
ok(w.calls.filter((c:any)=>c.path.endsWith('/event')).length===2&&w.calls.filter((c:any)=>c.path.endsWith('/event'))[1].body.data.id==='55','the second press resends the same request to the terminal')
r=await w.as('cashier1')({action:'start',sale_id:S2,amount:600,terminal_id:'T1'})
ok(w.calls.filter((c:any)=>c.path==='/paymentrequest').length===2,'a different amount makes a new request')
w.tables.sales.push({id:S2})
ok((await w.as('cashier1')({action:'start',sale_id:S2,amount:500,terminal_id:'T1'})).s===409,'a finished sale cannot be charged again')

w=world();w.st.customerCreateFails=true
r=await w.as('cashier1')({action:'start',sale_id:S1,amount:100,terminal_id:'T1'})
ok(r.j.status==='pending'&&w.calls.some((c:any)=>c.path==='/customer/w%40x.com'),'an existing walk-in customer is looked up instead')
console.log('ALL PASSED')

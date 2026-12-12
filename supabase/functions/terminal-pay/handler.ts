// Paystack Terminal payments for ShopPOS. The logic lives here so it can be tested; index.ts wires in the real Supabase and Paystack.
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'}
const J=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,'Content-Type':'application/json'}})

export type Deps={
  db:any                                                   // Supabase client using the service role key
  userId:(req:Request)=>Promise<string|null>               // who is calling, from their login token
  ps:(path:string,init?:{method?:string,body?:string})=>Promise<any>   // Paystack API call; throws on an error
  walkinEmail:string
}

const kobo=(n:number)=>Math.round(n*100)

async function verify(d:Deps,row:any){
  const r=await d.ps('/paymentrequest/verify/'+encodeURIComponent(row.request_code))
  const x=r.data||{}
  const paidOk=(x.paid===true||x.status==='success')&&Number(x.amount_paid??x.amount)>=kobo(Number(row.amount))
  if(paidOk&&row.status==='pending'){
    await d.db.from('terminal_payments').update({status:'paid',paid_at:new Date().toISOString()}).eq('id',row.id).eq('status','pending')
    row.status='paid'
  }
  return row.status==='paid'||row.status==='used'
}

async function push(d:Deps,terminal:string,invoiceId:unknown,reference:unknown){
  const r=await d.ps('/terminal/'+encodeURIComponent(terminal)+'/event',{method:'POST',body:JSON.stringify({type:'invoice',action:'process',data:{id:invoiceId,reference}})})
  return r.data?.id?String(r.data.id):null
}

async function walkinCode(d:Deps){
  try{const c=await d.ps('/customer',{method:'POST',body:JSON.stringify({email:d.walkinEmail,first_name:'Walk-in',last_name:'Customer'})});if(c.data?.customer_code)return c.data.customer_code}catch{}
  const c=await d.ps('/customer/'+encodeURIComponent(d.walkinEmail))
  return c.data.customer_code
}

export async function handle(req:Request,d:Deps):Promise<Response>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
  try{
    const uid=await d.userId(req)
    if(!uid)return J({error:'Not signed in'},401)
    const {data:me}=await d.db.from('profiles').select('org_id,role').eq('id',uid).eq('active',true).maybeSingle()
    if(!me)return J({error:'Not allowed'},403)
    const isMgr=['owner','manager'].includes(me.role)
    const b=await req.json()

    if(b.action==='terminals'){
      if(!isMgr)return J({error:'Only managers and owners can choose the terminal'},403)
      const r=await d.ps('/terminal')
      return J({terminals:(r.data||[]).map((t:any)=>({id:t.terminal_id||String(t.id),label:`${t.name||t.serial_number||t.terminal_id||t.id}${t.status?' ('+t.status+')':''}`}))})
    }

    if(b.action==='start'){
      const amount=Number(b.amount),sale=String(b.sale_id||''),term=String(b.terminal_id||'')
      if(!(amount>0)||!/^[0-9a-f-]{36}$/i.test(sale)||!term)return J({error:'Missing amount, sale or terminal'},400)
      const {data:done}=await d.db.from('sales').select('id').eq('id',sale).maybeSingle()
      if(done)return J({error:'This sale is already complete'},409)
      // The same sale and amount reuses its earlier request, so pressing Send twice never charges twice
      const {data:old}=await d.db.from('terminal_payments').select('*').eq('org_id',me.org_id).eq('sale_id',sale).eq('amount',amount).eq('cashier_id',uid).in('status',['pending','paid']).order('created_at',{ascending:false}).limit(1).maybeSingle()
      if(old){
        if(await verify(d,old))return J({request_code:old.request_code,status:'paid'})
        await push(d,term,old.paystack_id,old.offline_reference)  // resend the same request to the terminal
        return J({request_code:old.request_code,status:'pending'})
      }
      const cust=await walkinCode(d)
      const pr=await d.ps('/paymentrequest',{method:'POST',body:JSON.stringify({customer:cust,amount:kobo(amount),description:'POS sale',send_notification:false})})
      const x=pr.data
      const event=await push(d,term,x.id,x.offline_reference)
      const {error}=await d.db.from('terminal_payments').insert({org_id:me.org_id,sale_id:sale,amount,request_code:x.request_code,paystack_id:String(x.id),offline_reference:x.offline_reference,terminal_id:term,event_id:event,cashier_id:uid})
      if(error)return J({error:error.message},500)
      return J({request_code:x.request_code,status:'pending'})
    }

    if(b.action==='status'){
      const {data:row}=await d.db.from('terminal_payments').select('*').eq('org_id',me.org_id).eq('request_code',String(b.request_code||'')).maybeSingle()
      if(!row||(!isMgr&&row.cashier_id!==uid))return J({error:'Payment not found'},404)
      return J({status:(await verify(d,row))?'paid':'pending'})
    }
    return J({error:'Unknown action'},400)
  }catch(e){return J({error:(e as Error).message},400)}
}

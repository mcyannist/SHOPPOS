// Card terminal payments (Paystack Terminal).
// Set the secret once:  npx supabase secrets set PAYSTACK_SECRET_KEY=sk_live_xxx
// Deploy:               npx supabase functions deploy terminal-pay
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2'
import {handle} from './handler.ts'
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
Deno.serve(req=>handle(req,{
  db,
  walkinEmail:Deno.env.get('PAYSTACK_WALKIN_EMAIL')||'pos-walkin@example.com',
  userId:async r=>{const t=(r.headers.get('Authorization')||'').replace('Bearer ','');const {data}=await db.auth.getUser(t);return data?.user?.id??null},
  ps:async(path,init)=>{
    const sk=Deno.env.get('PAYSTACK_SECRET_KEY')
    if(!sk)throw new Error('PAYSTACK_SECRET_KEY is not set on the server')
    const res=await fetch('https://api.paystack.co'+path,{method:init?.method||'GET',body:init?.body,headers:{Authorization:'Bearer '+sk,'Content-Type':'application/json'}})
    const j=await res.json().catch(()=>({}))
    if(!res.ok||j.status===false)throw new Error(j.message||'Paystack error '+res.status)
    return j
  }
}))

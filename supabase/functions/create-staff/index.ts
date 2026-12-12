// Lets the shop owner create a staff login from the app. Deploy: npx supabase functions deploy create-staff
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2'
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'}
const J=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,'Content-Type':'application/json'}})
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
  try{
    const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const jwt=(req.headers.get('Authorization')||'').replace('Bearer ','')
    const {data:u}=await admin.auth.getUser(jwt)
    if(!u.user)return J({error:'Not signed in'},401)
    const {data:me}=await admin.from('profiles').select('org_id,role').eq('id',u.user.id).eq('active',true).maybeSingle()
    if(!me||me.role!=='owner')return J({error:'Only the owner can add staff'},403)
    const b=await req.json()
    if(!b.email||!b.full_name||!b.password||b.password.length<8)return J({error:'Name, email and a password of at least 8 characters are required'},400)
    if(!['manager','cashier'].includes(b.role))return J({error:'Role must be manager or cashier'},400)
    const {data:br}=await admin.from('branches').select('id').eq('id',b.branch_id).eq('org_id',me.org_id).maybeSingle()
    if(!br)return J({error:'Branch not found'},400)
    const {data:c,error:e}=await admin.auth.admin.createUser({email:b.email,password:b.password,email_confirm:true})
    if(e)return J({error:e.message},400)
    const {error:pe}=await admin.from('profiles').insert({id:c.user.id,org_id:me.org_id,full_name:b.full_name,role:b.role,branch_id:b.branch_id})
    if(pe){await admin.auth.admin.deleteUser(c.user.id);return J({error:pe.message},400)}
    await admin.from('audit_log').insert({org_id:me.org_id,user_id:u.user.id,action:'add_staff',entity:'profile',entity_id:c.user.id,details:{role:b.role}})
    return J({ok:true})
  }catch(e){return J({error:String(e)},500)}
})

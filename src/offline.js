import {sb} from './supabase'
const K='shoppos_queue',get=()=>{try{return JSON.parse(localStorage.getItem(K))||[]}catch{return[]}},put=q=>localStorage.setItem(K,JSON.stringify(q))
export const getQ=get
export const dropQ=id=>put(get().filter(x=>x.id!==id))
// A sale is posted now if online, otherwise saved on this device. The sale id makes retries safe.
export async function sellSafe(body){
  if(navigator.onLine){const {data,error}=await sb.rpc('complete_sale',{p:body})
    if(!error)return{data}
    if(error.code)return{error:error.message}}   // a real rule failed (stock, credit limit...)
  put([...get(),body]);return{queued:true}
}
export async function flush(){
  const left=[]
  for(const b of get()){
    if(b._err){left.push(b);continue}
    const {error}=await sb.rpc('complete_sale',{p:b})
    if(!error)continue
    left.push(error.code?{...b,_err:error.message}:b)   // network problem: retry later. rule failure: flag for the manager
  }
  put(left);return left.length
}

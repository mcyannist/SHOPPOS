import {useEffect,useRef} from 'react'
import {sb} from './supabase'
// Keeps a screen's product data fresh on every device. The database bumps a per-shop version row whenever a product changes;
// this listens to it with Supabase Realtime and calls reload straight away. Reloads also run when the device comes back online,
// when the tab is focused again, and once a minute, in case a live message was missed.
export function useLive(orgId,reload){
  const f=useRef(reload);f.current=reload
  useEffect(()=>{
    if(!orgId)return
    let t;const go=()=>{clearTimeout(t);t=setTimeout(()=>f.current(),250)}
    const ch=sb.channel('catalog-'+orgId).on('postgres_changes',{event:'*',schema:'public',table:'catalog_version',filter:'org_id=eq.'+orgId},go).subscribe()
    const iv=setInterval(go,60000)
    window.addEventListener('online',go);window.addEventListener('focus',go)
    return()=>{clearTimeout(t);clearInterval(iv);sb.removeChannel(ch);window.removeEventListener('online',go);window.removeEventListener('focus',go)}
  },[orgId])
}

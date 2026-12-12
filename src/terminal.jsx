import {useEffect,useRef,useState} from 'react'
import {sb} from './supabase'
const fmt=n=>'₦'+Number(n||0).toLocaleString()
export const termId=()=>localStorage.getItem('shoppos_terminal')||''
// Calls the terminal-pay function (it holds the Paystack secret key; the app never sees it)
export async function callTerminal(body){
  const r=await sb.functions.invoke('terminal-pay',{body})
  if(r.error){let msg=r.error.message;try{const j=await r.error.context.json();if(j.error)msg=j.error}catch{};throw new Error(msg)}
  if(r.data?.error)throw new Error(r.data.error)
  return r.data
}
// Sends the sale total to the card terminal and waits for the customer to pay. The sale can only be completed once the server has confirmed the payment.
export function TerminalPay({saleId,amount,paid,onPaid}){
  const [wait,setWait]=useState(false),[m,setM]=useState(''),t=useRef(null)
  useEffect(()=>()=>clearInterval(t.current),[])
  useEffect(()=>{clearInterval(t.current);setWait(false)},[amount])
  const send=async()=>{
    setM('')
    if(!navigator.onLine)return setM('The card terminal needs an internet connection.')
    const terminal_id=termId();if(!terminal_id)return setM('No terminal chosen yet. An admin can choose one on the Printers page.')
    setWait(true)
    try{
      const r=await callTerminal({action:'start',sale_id:saleId,amount,terminal_id})
      if(r.status==='paid'){setWait(false);return onPaid({amount,code:r.request_code})}
      let tries=0
      t.current=setInterval(async()=>{
        tries++
        try{const s=await callTerminal({action:'status',request_code:r.request_code});if(s.status==='paid'){clearInterval(t.current);setWait(false);onPaid({amount,code:r.request_code})}}catch{}
        if(tries>60){clearInterval(t.current);setWait(false);setM('Still waiting. Check the terminal. Pressing Send again will not charge twice.')}
      },3000)
    }catch(e){setWait(false);setM(e.message)}
  }
  const ok=paid&&paid.amount===amount
  return <div className="card">{ok?<p><b>Paid on the terminal: {fmt(amount)}</b></p>:<div className="row"><button className="go" disabled={wait||!(amount>0)} onClick={send}>{wait?'Waiting for the customer…':`Send ${fmt(amount)} to terminal`}</button>{wait&&<button onClick={()=>{clearInterval(t.current);setWait(false)}}>Stop waiting</button>}</div>}
    {paid&&!ok&&<p className="err">The total changed after the customer paid {fmt(paid.amount)}. Put the cart back to that total, or refund on the terminal.</p>}
    <div className="err">{m}</div></div>
}

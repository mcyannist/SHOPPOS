// Direct printing over Web Serial (Chrome or Edge). Works for printers that show up as a COM port (serial, Bluetooth serial, USB-to-serial).
// Printers installed only with a Windows driver cannot be opened this way: use the browser Print buttons for those.
const P={receipt:null,label:null},E=(...a)=>new Uint8Array(a),enc=s=>new TextEncoder().encode(s)
const ls=(k,d)=>localStorage.getItem('shoppos_'+k)||d
export const has=k=>!!P[k]
export async function connect(k){
  if(!('serial' in navigator))throw new Error('This browser cannot reach printers directly. Use Chrome or Edge.')
  const port=await navigator.serial.requestPort();await port.open({baudRate:+ls('baud',9600)});P[k]=port
}
async function send(k,b){if(!P[k])throw new Error('Printer not connected');const w=P[k].writable.getWriter();try{await w.write(typeof b==='string'?enc(b):b)}finally{w.releaseLock()}}
const clean=s=>String(s).replace(/₦/g,'N').replace(/[^\x20-\x7E]/g,'?')
const cat=(...p)=>{const n=p.reduce((a,x)=>a+x.length,0),o=new Uint8Array(n);let i=0;p.forEach(x=>{o.set(x,i);i+=x.length});return o}
export const drawer=()=>send('receipt',E(0x1b,0x70,0x00,0x19,0xfa))
export async function printReceipt(shop,s,kick){
  const c=+ls('cols',42),n=x=>'N'+Number(x||0).toLocaleString(),row=(l,r)=>clean(l).slice(0,c-r.length-1).padEnd(c-r.length)+r
  const lines=[row('','').trim(),...(s.lines||[]).map(l=>row(`${l.q} x ${l.n}`,n(l.p*l.q))),'-'.repeat(c)]
  if(s.disc)lines.push(row('Discount','-'+n(s.disc)));if(s.tax)lines.push(row('Tax',n(s.tax)))
  lines.push(row('TOTAL',n(s.total)),'Paid by '+s.pay,'')
  await send('receipt',cat(E(0x1b,0x40,0x1b,0x61,1,0x1b,0x45,1),enc(clean(shop)+'\n'),E(0x1b,0x45,0,0x1b,0x61,0),enc(`${s.receipt_no||''}\n${new Date().toLocaleString()}\n${'-'.repeat(c)}\n`),enc(lines.join('\n')+'\n'),E(0x1b,0x61,1),enc('Thank you!\n\n\n\n'),E(0x1d,0x56,0x42,0x00),kick?E(0x1b,0x70,0x00,0x19,0xfa):E()))
}
export const tryPrint=(shop,s)=>{if(has('receipt'))printReceipt(shop,s,s.pay==='cash').catch(()=>{})}
// TSPL labels (TSC, Xprinter and many compatibles). Label size is set on the Printers page.
export async function printLabel(p,copies){
  if(ls('llang','tspl')==='zpl')return printLabelZPL(p,copies)
  const w=ls('lw',50),h=ls('lh',30),f=/^\d{13}$/.test(p.barcode)?'EAN13':'128'
  await send('label',`SIZE ${w} mm,${h} mm\r\nGAP 2 mm,0\r\nCLS\r\nTEXT 12,10,"2",0,1,1,"${clean(p.name).slice(0,24).replace(/"/g,'')}"\r\nBARCODE 12,40,"${f}",60,1,0,2,2,"${p.barcode}"\r\nTEXT 12,${Math.round(h*8-34)},"3",0,1,1,"N${Number(p.price).toLocaleString()}"\r\nPRINT 1,${copies}\r\n`)
}
// ZPL labels (Zebra and compatibles). Size comes from the Printers page; resolution is 203 or 300 dpi.
async function printLabelZPL(p,copies){
  const dm=ls('dpi','203')==='300'?11.8:8,w=Math.round(ls('lw',50)*dm),h=Math.round(ls('lh',30)*dm),ean=/^\d{13}$/.test(p.barcode),bh=Math.round(h*0.35)
  const nm=clean(p.name).slice(0,24).replace(/[\^~]/g,' '),bc=ean?`^BEN,${bh},Y,N^FD${p.barcode.slice(0,12)}^FS`:`^BCN,${bh},Y,N,N^FD${p.barcode}^FS`
  const t=Math.round(h*0.13)
  await send('label',`^XA^PW${w}^LL${h}^PQ${copies}\r\n^FO20,${Math.round(h*0.05)}^A0N,${t},${t}^FD${nm}^FS\r\n^FO20,${Math.round(h*0.22)}^BY2${bc}\r\n^FO20,${Math.round(h*0.82)}^A0N,${t},${t}^FDN${Number(p.price).toLocaleString()}^FS\r\n^XZ\r\n`)
}

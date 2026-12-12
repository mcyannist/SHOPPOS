import {useEffect,useRef,useState} from 'react'
// Camera barcode scanning for phones and tablets. Uses the browser's built-in BarcodeDetector (Chrome on Android, and Chrome or Edge on Mac and ChromeOS).
export const canCamera=()=>'BarcodeDetector' in window&&!!navigator.mediaDevices?.getUserMedia
export function CameraScan({onCode,close}){
  const v=useRef(),[m,setM]=useState('Starting the camera…')
  useEffect(()=>{
    let stop=false,stream,timer;
    (async()=>{
      try{
        const det=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128','code_39']})
        stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}})
        v.current.srcObject=stream;await v.current.play();setM('Point the camera at a barcode')
        const tick=async()=>{
          if(stop)return
          try{const r=await det.detect(v.current);if(r.length){stop=true;onCode(r[0].rawValue);return}}catch{}
          timer=setTimeout(tick,200)
        }
        tick()
      }catch(e){setM(e.name==='NotAllowedError'?'Camera permission was refused. Allow the camera for this site and try again.':'Could not start the camera: '+e.message)}
    })()
    return()=>{stop=true;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop())}
  },[])
  return <div className="modal"><div className="card"><video ref={v} playsInline muted style={{width:'100%',borderRadius:8,background:'#000'}}/><p className="mu">{m}</p><button onClick={close}>Close</button></div></div>
}

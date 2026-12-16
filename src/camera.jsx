import {useEffect,useRef,useState} from 'react'
// Camera barcode scanning for phones, tablets and computers.
// Uses the browser's built-in BarcodeDetector when it has one (Chrome on Android, Chrome or Edge on Mac) and a bundled reader (ZXing)
// everywhere else, including iPhones. The site must be opened over https for the camera to work.
// keep = stay open and keep scanning (the last result is shown); otherwise it closes after the first code.
export const canCamera=()=>!!navigator.mediaDevices?.getUserMedia
export function CameraScan({onCode,close,keep}){
  const v=useRef(),[m,setM]=useState('Starting the camera…'),[fb,setFb]=useState('')
  useEffect(()=>{
    let stop=false,stream,timer,controls,last='',lastAt=0
    const hit=code=>{
      const now=Date.now();if(code===last&&now-lastAt<2000)return;last=code;lastAt=now
      navigator.vibrate?.(60)
      const r=onCode(code)
      if(keep)setFb(typeof r==='string'?r:'');else{stop=true;controls?.stop()}
    };
    (async()=>{
      try{
        if('BarcodeDetector' in window){
          const det=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128','code_39']})
          stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}})
          v.current.srcObject=stream;await v.current.play();setM('Point the camera at a barcode')
          const tick=async()=>{
            if(stop)return
            try{const r=await det.detect(v.current);if(r.length)hit(r[0].rawValue)}catch{}
            if(!stop)timer=setTimeout(tick,200)
          }
          tick()
        }else{
          const [{BrowserMultiFormatReader},{BarcodeFormat,DecodeHintType}]=await Promise.all([import('@zxing/browser'),import('@zxing/library')])
          const hints=new Map([[DecodeHintType.POSSIBLE_FORMATS,[BarcodeFormat.EAN_13,BarcodeFormat.EAN_8,BarcodeFormat.UPC_A,BarcodeFormat.UPC_E,BarcodeFormat.CODE_128,BarcodeFormat.CODE_39]],[DecodeHintType.TRY_HARDER,true]])
          const reader=new BrowserMultiFormatReader(hints,{delayBetweenScanAttempts:150})
          controls=await reader.decodeFromConstraints({video:{facingMode:{ideal:'environment'}}},v.current,res=>{if(res&&!stop)hit(res.getText())})
          if(stop)controls.stop();else setM('Point the camera at a barcode')
        }
      }catch(e){setM(e.name==='NotAllowedError'?'Camera permission was refused. Allow the camera for this site and try again.':e.name==='NotFoundError'?'No camera was found on this device.':window.isSecureContext===false?'The camera only works when the site is opened with https.':'Could not start the camera: '+e.message)}
    })()
    return()=>{stop=true;clearTimeout(timer);controls?.stop();stream?.getTracks().forEach(t=>t.stop())}
  },[])
  return <div className="modal"><div className="card"><video ref={v} playsInline muted style={{width:'100%',borderRadius:12,background:'#000',maxHeight:'55vh',objectFit:'cover'}}/><p className="mu">{m}</p>{keep&&fb&&<p><b>{fb}</b></p>}<button className="go" onClick={close}>{keep?'Done':'Close'}</button></div></div>
}

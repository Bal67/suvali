// Browser-local image processing. Model assets may be downloaded, never user image data.
import {normalizeBarcode} from './barcode-utils.js';
const HF_VERSION="3.8.1";
const MODEL_REVISION="e5e50bfc6425aa546f3b4421ca8bd79d0dd610b8";
export const MODEL_ID="onnx-community/swin-finetuned-food101-ONNX";
let classifierPromise, ocrLib, decoderPromise;
const deadline=(promise,ms,message)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer))};
const importTimeout=(url)=>deadline(import(url),30000,"Tool download timed out");
function modelProgress(event,progress){
 if(event.status==="progress"&&Number.isFinite(event.progress))progress("Downloading "+(event.file?.endsWith(".onnx")?"food model":"model assets")+" "+Math.round(event.progress)+"%");
 else if(event.status==="done")progress("Preparing the food model…");
}
export async function classifyFood(imageUrl,onProgress=()=>{}) {
 if(!classifierPromise){
  classifierPromise=(async()=>{
   onProgress("Loading food recognition tools…");
   const {pipeline,env}=await importTimeout("https://cdn.jsdelivr.net/npm/@huggingface/transformers@"+HF_VERSION);
   env.allowLocalModels=false;env.useBrowserCache=true;
   // Single WASM thread works without cross-origin isolation; avoids SharedArrayBuffer requirements.
   if(env.backends?.onnx?.wasm){env.backends.onnx.wasm.numThreads=1;}
   return pipeline("image-classification",MODEL_ID,{device:"wasm",dtype:"q8",revision:MODEL_REVISION,progress_callback:x=>modelProgress(x,onProgress)});
  })().catch(e=>{classifierPromise=null;throw e});
 }
 const classifier=await deadline(classifierPromise,180000,"Food model download or setup timed out. Retry on Wi-Fi.");
 onProgress("Analyzing image locally…");
 // Normalize image to a reasonably sized raster to bound memory and remove embedded metadata.
 const canvas=await imageCanvas(imageUrl,768,0);
 const normalized=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Image conversion failed")),"image/jpeg",.92));
 const url=URL.createObjectURL(normalized);
 try {
  const out=await deadline(classifier(url,{top_k:3}),90000,"Food recognition timed out");
  return out.filter(x=>typeof x.label==="string"&&Number.isFinite(x.score)).map(x=>({label:x.label.replace(/_/g," "),score:x.score})).sort((a,b)=>b.score-a.score);
 }finally{URL.revokeObjectURL(url)}
}
function loadTesseract(){
 if(globalThis.Tesseract)return Promise.resolve(globalThis.Tesseract);
 if(ocrLib)return ocrLib;
 ocrLib=new Promise((resolve,reject)=>{
  const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
  const timer=setTimeout(()=>{script.remove();ocrLib=null;reject(Error("OCR download timed out"))},30000);
  script.onload=()=>{clearTimeout(timer);if(globalThis.Tesseract)resolve(globalThis.Tesseract);else{ocrLib=null;reject(Error("OCR runtime missing"))}};
  script.onerror=()=>{clearTimeout(timer);ocrLib=null;script.remove();reject(Error("OCR runtime unavailable"))};document.head.append(script);
 });
 return ocrLib;
}
export async function extractText(imageUrl,lang="eng",onProgress=()=>{},{timeoutMs=Infinity}={}){
 if(!["eng","por","spa","fra","deu","ita"].includes(lang))throw Error("Unsupported OCR language");
 const started=Date.now(),remaining=max=>Math.max(1,Math.min(max,timeoutMs-(Date.now()-started)));
 const t=await deadline(loadTesseract(),remaining(30000),"OCR runtime timeout");let worker, canceled=false;
 try{
  const loading=t.createWorker(lang,1,{logger:x=>{if(!canceled)onProgress(x.status==="recognizing text"?"Reading text "+Math.round(x.progress*100)+"%":x.status||"Preparing OCR…")}});
  // A worker that finishes initializing after timeout is terminated too.
  loading.then(w=>{if(canceled)w.terminate().catch(()=>{})},()=>{});
  worker=await deadline(loading,remaining(120000),"OCR language setup timed out");
  const image=await deadline(imageCanvas(imageUrl,2200,0),remaining(15000),"Image preparation timed out");
  const {data}=await deadline(worker.recognize(image),remaining(90000),"OCR timed out");
  return {text:data.text,confidence:data.confidence,lines:Array.isArray(data.lines)?data.lines.map(l=>({text:l.text,confidence:l.confidence})):[]};
 } finally{canceled=true;if(worker)await worker.terminate().catch(()=>{})}
}
async function imageCanvas(url,maxDimension=1800,rotation=0){
 const img=new Image();img.src=url;await deadline(img.decode(),15000,"Image is unreadable or unsupported");
 if(!img.naturalWidth||!img.naturalHeight)throw Error("Empty image");
 return frameCanvas(img,img.naturalWidth,img.naturalHeight,maxDimension,rotation);
}
function frameCanvas(source,w,h,maxDimension,rotation=0){
 const scale=Math.min(1,maxDimension/Math.max(w,h)),width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
 const canvas=document.createElement("canvas"),r=rotation*Math.PI/180;
 canvas.width=Math.ceil(Math.abs(width*Math.cos(r))+Math.abs(height*Math.sin(r)));canvas.height=Math.ceil(Math.abs(width*Math.sin(r))+Math.abs(height*Math.cos(r)));
 const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Canvas unavailable");
 ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(source,-width/2,-height/2,width,height);
 return canvas;
}
async function getDecoder(){
 if(!decoderPromise)decoderPromise=(async()=>{
  // The complete ZXing dependency is bundled with AllerLens. No external decoder request is needed.
  const {BrowserMultiFormatReader,BarcodeFormat,DecodeHintType}=await import("./vendor/zxing.mjs");
  const formats=["EAN_8","EAN_13","UPC_A","UPC_E","ITF"].map(n=>BarcodeFormat[n]);
  const hints=new Map([[DecodeHintType.POSSIBLE_FORMATS,formats],[DecodeHintType.TRY_HARDER,true]]);
  const reader=new BrowserMultiFormatReader(hints);
  return {reader,BarcodeFormat};
 })().catch(e=>{decoderPromise=null;throw e});
 return decoderPromise;
}
let nativeDetector;
async function getNativeDetector(){
 if(nativeDetector!==undefined)return nativeDetector;
 nativeDetector=null;
 try{
  if(!("BarcodeDetector" in globalThis))return null;
  const supported=await BarcodeDetector.getSupportedFormats();
  const formats=["ean_13","ean_8","upc_a","upc_e","itf"].filter(x=>supported.includes(x));
  if(formats.length)nativeDetector=new BarcodeDetector({formats});
 }catch{}
 return nativeDetector;
}
async function decodeCanvas(canvas,{native=true}={}){
 if(native){
  const detector=await getNativeDetector();
  if(detector){try{
   const results=await detector.detect(canvas);
   const codes=[...new Set(results.map(x=>normalizeBarcode(x.rawValue,x.format)).filter(Boolean))];
   if(codes.length===1)return codes[0];
   if(codes.length>1)throw Error("Multiple barcodes found");
  }catch(e){if(e.message==="Multiple barcodes found")throw e;}}
 }
 const {reader,BarcodeFormat}=await getDecoder();
 try{const result=reader.decodeFromCanvas(canvas);return normalizeBarcode(result.getText(),BarcodeFormat[result.getBarcodeFormat()]);}
 catch{return null}
}
function centerBarcodeCrop(original){
 const c=document.createElement("canvas"),cw=Math.max(1,Math.round(original.width*.88)),ch=Math.max(1,Math.round(original.height*.55));
 c.width=cw;c.height=ch;const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(original,(original.width-cw)/2,(original.height-ch)/2,cw,ch,0,0,cw,ch);return c;
}
export async function decodeBarcodeImage(url,{native=true}={}){
 const original=await imageCanvas(url,1800,0);
 let code=await decodeCanvas(original,{native});if(code)return code;
 code=await decodeCanvas(centerBarcodeCrop(original),{native});if(code)return code;
 // Rotate the raster for vertical or upside-down codes; try a center crop for busy images.
 for(const rotation of [90,180,270,-15,15,-30,30]){
  const candidate=frameCanvas(original,original.width,original.height,1800,rotation);
  code=await decodeCanvas(candidate,{native});if(code)return code;
 }

 throw Error("No valid UPC/EAN barcode found");
}
// Camera frames use exactly the same decoder as the photo workflow.
export async function decodeBarcodeFrame(video){
 if(!video.videoWidth||!video.videoHeight||video.readyState<2)return null;
 const frame=frameCanvas(video,video.videoWidth,video.videoHeight,1600,0);
 return (await decodeCanvas(frame))||(await decodeCanvas(centerBarcodeCrop(frame)));
}

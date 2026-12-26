import * as pdf from "./lib/pdf.min.mjs";
import { linesFromPDF, pdfMarkdown, ocrMarkdown, usable } from "./text.mjs";

const asset = path => new URL("./lib/"+path, import.meta.url).href;
pdf.GlobalWorkerOptions.workerSrc = asset("pdf.worker.min.mjs");
const CHUNK = 256*1024;
class FileRanges extends pdf.PDFDataRangeTransport {
  constructor(file,first) {
    super(file.size, first, true);
    this.file=file;
  }
  async requestDataRange(begin,end) {
    try {
      const bytes = new Uint8Array(await this.file.slice(begin,end).arrayBuffer());
      if (!this.closed) this.onDataRange(begin,bytes);
    } catch {
      if (!this.closed) this.failure();
    }
  }
  abort() { this.closed=true; }
}

export async function openPDF(file,password) {
  const first=new Uint8Array(await file.slice(0,CHUNK).arrayBuffer());
  if (!new TextDecoder().decode(first.subarray(0,1024)).includes("%PDF-"))
    throw new Error("Bu dosya PDF olarak okunamadı. Geçerli bir PDF seçin.");
  const range=new FileRanges(file,first);
  const task=pdf.getDocument({
    ...(file.size<=CHUNK ? {data:first} : {range,rangeChunkSize:CHUNK,disableAutoFetch:true,disableStream:true}),
    password, isEvalSupported:false, enableXfa:false, useSystemFonts:true,
    canvasMaxAreaInBytes:16*1024*1024, cMapUrl:asset("cmaps/"), cMapPacked:true,
    standardFontDataUrl:asset("standard_fonts/"), wasmUrl:asset("wasm/"),
    verbosity:pdf.VerbosityLevel.ERRORS
  });
  range.failure=()=>task.destroy();
  try {
    const doc=await task.promise;
    if (!doc.numPages) throw Error("Empty");
    return doc;
  } catch(e) {
    await task.destroy().catch(()=>{});
    if(e.name==="PasswordException") throw e;
    throw new Error("PDF açılamadı. Dosyanın tam ve okunabilir olduğunu kontrol edin.");
  }
}

function timeout(promise,ms) {
  let timer;
  const alarm=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("Zaman aşımı")),ms);});
  return Promise.race([promise,alarm]).finally(()=>clearTimeout(timer));
}

export class Reader {
  constructor(doc,mode,notify) {
    this.doc=doc;
    this.mode=mode;
    this.notify=notify;
    this.recognized=0;
  }
  async prepareOCR() {
    const {default:Tesseract}=await import("./lib/tesseract.esm.min.js");
    let errorHandler;
    const failure=new Promise((_,reject)=>{errorHandler=reject;});
    const worker=Tesseract.createWorker(this.mode==="eng"?"eng":"tur",1,{
      workerPath:asset("worker.min.js"),corePath:asset(""),langPath:asset(""),
      workerBlobURL:false,cacheMethod:"none",errorHandler,
      logger:event=>{
        if (event.status==="recognizing text") this.notify("Metin tanınıyor · %"+Math.round(event.progress*100));
      }
    });
    this.ocr=await timeout(Promise.race([worker,failure]),90000);
    await this.ocr.setParameters({tessedit_pageseg_mode:"3",user_defined_dpi:"260"});
  }
  async scan(page) {
    if (!this.ocr) {
      this.notify("Metin tanıma motoru hazırlanıyor…");
      try {await this.prepareOCR();}
      catch {throw Object.assign(new Error("OCR motoru açılamadı. Bağlantınızı kontrol edip devam edin veya OCR’ı kapatın."),{stop:true});}
    }
    this.notify("Taranmış sayfa okunuyor…");
    const canvas=document.createElement("canvas");
    try {
      const {width,height}=page.getViewport({scale:1});
      const mobile=(navigator.deviceMemory||8)<=4;
      const scale=Math.min(2450/Math.max(width,height),Math.sqrt((mobile?2300000:3300000)/(width*height)));
      const viewport=page.getViewport({scale});
      canvas.width=Math.ceil(viewport.width);
      canvas.height=Math.ceil(viewport.height);
      const context=canvas.getContext("2d",{alpha:false});
      const render=page.render({canvas,canvasContext:context,viewport,background:"#fff"});
      await render.promise;
      const {data}=await timeout(this.ocr.recognize(canvas),150000);
      this.recognized++;
      return {text:ocrMarkdown(data.text),ocr:true,confidence:data.confidence};
    } finally {
      canvas.width=canvas.height=0;
    }
  }
  async read(index) {
    this.notify("Metin katmanı okunuyor…");
    const page=await this.doc.getPage(index);
    try {
      let lines=[];
      if (this.mode==="auto" || this.mode==="off") {
        try { lines=linesFromPDF((await page.getTextContent()).items); }
        catch (err) { if(this.mode==="off") throw err; }
        let direct=this.mode==="off" || usable(lines);
        // A scanned page can also have a small digital page number or watermark.
        if (this.mode==="auto" && direct && lines.length<4 && lines.map(l=>l.value).join("").length<45) {
          const ops=await page.getOperatorList();
          direct=!ops.fnArray.some(fn=>[pdf.OPS.paintImageXObject,pdf.OPS.paintInlineImageXObject,pdf.OPS.paintImageMaskXObject].includes(fn));
        }
        if (direct) return {page:index,text:pdfMarkdown(lines),ocr:false};
      }
      const result=await this.scan(page);
      if (!result.text && usable(lines)) return {page:index,text:pdfMarkdown(lines),ocr:false};
      return {page:index,...result};
    } finally {page.cleanup();}
  }
  async releaseOCR() {
    if (this.ocr) await this.ocr.terminate();
    this.ocr=null;
    this.recognized=0;
  }
  async cleanup(done) {
    if (done%48===0) await this.doc.cleanup();
    if (this.recognized>=80) await this.releaseOCR();
  }
}

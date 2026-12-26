import {count,selectPages,pageMarkdown} from "./text.mjs";
import {pageDelay} from "./pace.mjs";
import * as cache from "./cache.mjs";
const $=id=>document.getElementById(id);
const show=(id,visible)=>{$(id).hidden=!visible;};
const put=(id,text)=>{$(id).textContent=text;};
const wait=t=>new Promise(r=>setTimeout(r,t));
const visible=(id,text)=>{show(id,!!text);put(id,text || "");};
const error=message=>visible("error",message);
let phase="idle", file, doc, password, job, pages=[], stop=false, packaging=false, link, toastTimer;
let total=0, selectedKey, recentSpeed=0;
function toast(msg) {
  visible("toast",msg);
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>show("toast",false),3300);
}
function theme(dark){
  document.documentElement.classList.toggle("dark",dark);
  const label=dark?"Açık temaya geç":"Koyu temaya geç";
  $("theme").setAttribute("aria-label",label);
  $("theme").title=label;
}
try {theme(localStorage.getItem("sayfa-theme")==="dark");}catch{}
$("theme").onclick=()=>{
  const dark=!document.documentElement.classList.contains("dark");
  theme(dark);
  try{localStorage.setItem("sayfa-theme",dark?"dark":"light");}catch{}
};
$("help").onclick=()=>$("guide").showModal();
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>b.closest("dialog").close());
// Only the public home URL is shared, even when a PDF is in progress.
const siteUrl=document.querySelector('link[rel="canonical"]').href;
$("siteUrl").value=siteUrl;
$("siteUrl").onclick=()=>$("siteUrl").select();
$("shareSite").onclick=()=>{
  visible("shareResult","");
  $("copyUrl").querySelector("span").textContent="Bağlantıyı kopyala";
  show("nativeShare",typeof navigator.share==="function");
  $("sharing").showModal();
};
function selectSiteUrl(){
  $("siteUrl").focus();
  $("siteUrl").select();
  visible("shareResult","Bağlantı seçildi. Cihazınızın Kopyala komutunu kullanabilirsiniz.");
}
$("copyUrl").onclick=async()=>{
  try {
    await navigator.clipboard.writeText(siteUrl);
    $("copyUrl").querySelector("span").textContent="Kopyalandı";
    visible("shareResult","Site bağlantısı panoya kopyalandı.");
  } catch {selectSiteUrl();}
};
$("nativeShare").onclick=async()=>{
  try {
    await navigator.share({title:"pdf2mdconvert — PDF’ten Markdown’a",url:siteUrl});
  } catch(e) {if(e.name!=="AbortError")selectSiteUrl();}
};
function ask(id) {
  const d=$(id);
  d.returnValue="";
  return new Promise(resolve=>{
    d.addEventListener("close",()=>resolve(d.returnValue==="ok"),{once:true});
    d.showModal();
  });
}
function bytes(size) {
  const level=Math.min(3,Math.max(0,Math.floor(Math.log(size||1)/Math.log(1024))));
  return (size/1024**level).toLocaleString("tr-TR",{maximumFractionDigits:1})+" "+["bayt","KB","MB","GB"][level];
}
function updateSpeedControl(){
  const available=["ready","busy","paused"].includes(phase) && $("ocr").value!=="off";
  show("speedControl",available);
  if(!available) $("fastMode").checked=false;
  put("speedHint",$("fastMode").checked
    ?"OCR molaları 80 ms’ye indi. İşlemci kullanımı artabilir."
    :"Taranmış sayfalarda beklemeyi kısaltır. OCR kalitesi değişmez.");
}
$("ocr").addEventListener("change",updateSpeedControl);
$("fastMode").addEventListener("change",()=>{
  updateSpeedControl();
  recentSpeed=0;
  put("estimate","");
});
function render(next=phase){
  phase=next;
  updateSpeedControl();
  const active=phase==="busy", ready=phase==="ready", done=phase==="done", paused=phase==="paused";
  const working=active||paused||done;
  show("drop",phase==="idle");
  show("loading",phase==="opening");
  show("work",ready||working);
  show("options",!active && phase!=="opening");
  show("actions",ready||working);
  show("remove",!active&&!packaging);
  show("progress",working);
  show("start",ready);
  show("pause",active);
  show("resume",paused);
  show("reset",done);
  show("zip",(done||paused)&&job?.done>0&&!link);
  show("save",!!link);
  show("preview",(paused||done)&&job?.done>0);
  $("zip").className=paused?"secondary":"primary";
  $("zip").querySelector("span").textContent=packaging?"ZIP hazırlanıyor…":paused?"Hazır sayfaları indir":"ZIP indir";
  $("range").disabled=$("ocr").disabled=$("pages").disabled=working;
  for (const id of ["layout","zip","reset","resume"]) $(id).disabled=packaging;
  show("pages",$("range").value==="custom");
  $("pause").disabled=stop;
  if(ready) {
    put("filename",file.name);
    $("filename").title=file.name;
    put("meta",count(total)+" sayfa · "+bytes(file.size));
  }
  if(working) {
    put("status",active?(stop?"Sayfa bitince duraklatılacak":"Dönüştürülüyor…"):paused?"Dönüştürme duraklatıldı":"Dönüştürme tamamlandı");
    updateProgress();
  }
  const hint=!cache.persistent()?"Yerel kayıt kullanılamıyor. İndirme tamamlanana kadar bu sekmeyi kapatmayın.":
    paused?"İlerlemeniz bu tarayıcıda kayıtlı. Aynı PDF’yi yeniden seçerek 24 saat içinde devam edebilirsiniz.":
    done?"Yeni PDF seçtiğinizde bu cihazdaki geçici kayıt silinir.":
    active?"Sekmeyi açık tutun. İlerlemeniz bu tarayıcıya kaydediliyor.":
    "İlerleme bu tarayıcıda saklanır. Kaydı silmek için dosyayı kaldırın.";
  visible("cacheHint",working||ready?hint:"");
}
function updateProgress(){
  const pct=job.done===pages.length?100:Math.floor(job.done/pages.length*100);
  $("meter").value=pct;
  put("percent","%"+pct);
  const detail=count(job.done)+" / "+count(pages.length)+" sayfa";
  put("detail",detail);
  const extra=[job.ocr?count(job.ocr)+" sayfada OCR kullanıldı":"",
    job.empty?count(job.empty)+" sayfada metin bulunamadı":"",
    job.failed?count(job.failed)+" sayfa okunamadı":""].filter(Boolean);
  visible("stats",extra.join(" · "));
  if(phase==="busy" && recentSpeed && job.done>2) {
    const secs=Math.ceil(recentSpeed*(pages.length-job.done)/1000);
    put("estimate",secs<60?"Yaklaşık "+secs+" sn kaldı":secs<3600?"Yaklaşık "+Math.ceil(secs/60)+" dk kaldı":"Yaklaşık "+(secs/3600).toLocaleString("tr-TR",{maximumFractionDigits:1})+" saat kaldı");
  } else put("estimate","");
}

$("password").onkeydown=e=>{
  if(e.key==="Enter"){e.preventDefault();$("passwordDialog").close("ok");}
};
function discardLink() {
  if(link) URL.revokeObjectURL(link);
  link=null;
  $("save").removeAttribute("href");
  show("save",false);
}
async function clear() {
  if(packaging||phase==="busy")return;
  if(job?.done && !(await ask("confirmDialog"))) return;
  if(job) await cache.erase(job.key).catch(()=>toast("Tarayıcı kaydı silinemedi."));
  discardLink();
  await doc?.destroy().catch(()=>{});
  file=doc=password=job=selectedKey=null;
  pages=[];total=0;
  $("range").value="all";
  $("pages").value="";
  $("viewPage").replaceChildren();
  put("text","");
  put("filename","");
  error("");
  render("idle");
}
$("reset").onclick=$("remove").onclick=clear;
$("range").onchange=()=>{
  const custom=$("range").value==="custom";
  show("pages",custom);
  if(custom) $("pages").focus();
  error("");
};
$("layout").onchange=()=>{discardLink();render();};
$("pages").oninput=()=>error("");
$("drop").onclick=e=>{
  if (e.target.closest("#sample") || e.target===$("picker")) return;
  $("picker").click();
};
$("picker").onchange=e=>{
  const f=e.target.files[0];
  e.target.value="";
  if(f) open(f);
};
$("sample").onclick=async()=>{
  if(phase!=="idle")return;
  render("opening");
  try {
    const response=await fetch("./ornek.pdf");
    if(!response.ok)throw new Error();
    const blob=await response.blob();
    await open(new File([blob],"Türkçe örnek.pdf",{type:"application/pdf",lastModified:1}));
  } catch {render("idle");error("Örnek PDF açılamadı. Lütfen yeniden deneyin.");}
};
window.addEventListener("dragover",e=>{
  e.preventDefault();
  if(phase==="idle") $("drop").classList.add("over");
});
window.addEventListener("dragleave",e=>{if(!e.relatedTarget)$("drop").classList.remove("over");});
window.addEventListener("drop",e=>{
  e.preventDefault();
  $("drop").classList.remove("over");
  if(phase!=="idle")return;
  const files=e.dataTransfer.files;
  if(files.length!==1)return error("Her seferinde bir PDF dosyası bırakın.");
  open(files[0]);
});
async function open(input){
  error("");
  file=input;
  password=undefined;
  render("opening");
  try{
    if(!file.size) throw Error("Dosya boş. Başka bir PDF seçin.");
    const {openPDF}=await import("./reader.mjs");
    while(true) {
      try{doc=await openPDF(file,password);break;}
      catch(e){
        if(e.name!=="PasswordException")throw e;
        put("pwMessage",password?"Parola yanlış. Tekrar deneyin.":"Bu PDF parola korumalı. Parolanız yalnızca bu sekmede kullanılır.");
        if(!await ask("passwordDialog")) {file=password=null;$("password").value="";render("idle");return;}
        password=$("password").value;
        $("password").value="";
      }
    }
    total=doc.numPages;
    selectedKey=JSON.stringify([file.name,file.size,file.lastModified,doc.fingerprints,total]);
    await cache.ready;
    render("ready");
    const old=await cache.latest().catch(()=>null);
    if(old?.file===selectedKey && old.done>0 && Date.now()-old.updated<86400000){
      job=old;
      pages=selectPages(job.range,total);
      $("ocr").value=job.mode;
      $("range").value=job.range?"custom":"all";
      $("pages").value=job.range;
      $("layout").value=job.layout;
      await present();
      toast("Kayıtlı sayfalar geri yüklendi.");
    }else if(old?.done) {
      put("cacheHint","Dönüşümü başlattığınızda önceki belgenin ilerleme kaydı silinecek.");
    }
  }catch(e){
    await doc?.destroy().catch(()=>{});
    doc=file=password=job=null;
    render("idle");
    error(e instanceof TypeError?"PDF okuyucu yüklenemedi. Bağlantınızı kontrol edin.":e.message);
  }
}
$("start").onclick=async()=>{
  if(phase!=="ready")return;
  error("");
  const range=$("range").value==="custom"?$("pages").value.trim():"";
  try {
    if($("range").value==="custom" && !range) throw Error("Dönüştürmek istediğiniz sayfaları girin.");
    pages=selectPages(range,total);
  } catch(e){error(e.message);$("pages").focus();return;}
  job={key:crypto.randomUUID(),file:selectedKey,range,mode:$("ocr").value,layout:$("layout").value,done:0,ocr:0,empty:0,failed:0};
  $("start").disabled=true;
  try {await cache.begin(job);}
  catch {error("İlerleme kaydı oluşturulamadı. Tarayıcınızda yer açıp tekrar deneyin.");job=null;return;}
  finally {$("start").disabled=false;}
  await processPages();
};
$("pause").onclick=()=>{stop=true;render();};
$("resume").onclick=()=>{if(phase==="paused") processPages();};
async function processPages(){
  discardLink();
  error("");
  stop=false;
  recentSpeed=0;
  render("busy");
  let reader;
  try{
    const {Reader,openPDF}=await import("./reader.mjs");
    const report=message=>put("detail",count(job.done)+" / "+count(pages.length)+" sayfa · "+message);
    while(job.done<pages.length && !stop){
      const page=pages[job.done], start=performance.now();
      if(!doc) doc=await openPDF(file,password);
      if(!reader) reader=new Reader(doc,job.mode,report);
      let record;
      try {record=await reader.read(page);}
      catch(e) {
        if(e.stop)throw e;
        if(!reader.ocr && job.mode!=="off" && /worker|network|fetch|canvas/i.test(String(e))) throw Error("Sayfa yüklenemedi. Bağlantınızı kontrol edip yeniden deneyin.");
        if(job.failed>=2 && job.failed===job.done) throw Error("Arka arkaya sayfalar okunamadı. PDF’yi veya OCR ayarını kontrol edin.");
        record={page,failed:true,text:""};
        await reader.releaseOCR();
      }
      const next={...job,layout:$("layout").value,done:job.done+1,ocr:job.ocr+Number(!!record.ocr),failed:job.failed+Number(!!record.failed),empty:job.empty+Number(!record.text&&!record.failed)};
      try{await cache.append(next,record);}
      catch{throw Error("İlerleme kaydedilemedi. Diğer pdf2mdconvert sekmelerini kontrol edin veya cihazda yer açın.");}
      job=next;
      await reader.cleanup(job.done);
      // PDF.js holds its own page cache. Release it periodically for long or very large PDFs.
      if(job.done%(file.size>64000000?96:384)===0 && job.done<pages.length){
        await reader.releaseOCR();
        await doc.destroy();
        doc=reader=null;
      }
      const elapsed=performance.now()-start;
      const rest=pageDelay(record.ocr,elapsed,job.done,$("fastMode").checked);
      recentSpeed=recentSpeed?recentSpeed*.87+(elapsed+rest)*.13:elapsed+rest;
      updateProgress();
      if(!stop && rest && job.done<pages.length) await wait(rest);
    }
  }catch(e){error(e.message||"İşlem durdu. Lütfen yeniden deneyin.");}
  finally{
    await reader?.releaseOCR().catch(()=>{});
    await doc?.destroy().catch(()=>{});
    doc=null;
    stop=false;
    await present();
  }
}
async function present(){
  const completed=job.done===pages.length;
  render(completed?"done":"paused");
  if(!job.done)return;
  if(completed && job.done===job.empty+job.failed) error("Metin bulunamadı. Taranmış bir belgeyse OCR ayarını kontrol edin.");
  const selector=$("viewPage");
  const fragment=document.createDocumentFragment();
  for(let i=0;i<job.done;i++)fragment.append(new Option("Sayfa "+count(pages[i]),String(i+1)));
  selector.replaceChildren(fragment);
  await preview();
}
async function preview() {
  const i=+$("viewPage").value;
  try {
    const [row]=await cache.getBatch(job.key,i,i);
    if(i===+$("viewPage").value){
      put("text",pageMarkdown(row));
      $("text").scrollTop=0;
    }
  }catch(e){error(e.message);}
}
$("viewPage").onchange=preview;
$("copy").onclick=async()=>{
  try{await navigator.clipboard.writeText($("text").textContent);toast("Sayfa kopyalandı.");}
  catch{const range=document.createRange();range.selectNodeContents($("text"));window.getSelection().removeAllRanges();window.getSelection().addRange(range);toast("Metin seçildi. Kopyala komutunu kullanabilirsiniz.");}
};
function archive(config){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL("./archive.mjs",import.meta.url),{type:"module"});
    const fail=()=>{worker.terminate();reject(new Error("ZIP hazırlanamadı. Lütfen tekrar deneyin."));};
    worker.onerror=fail;
    worker.onmessage=async({data})=>{
      if(data.error)return fail();
      if(data.blob){worker.terminate();resolve(data.blob);return;}
      try{
        const records=await cache.getBatch(job.key,data.next,Math.min(data.next+31,job.done));
        worker.postMessage({records});
      }catch(e){worker.terminate();reject(e);}
    };
    worker.postMessage({config});
  });
}
$("zip").onclick=async()=>{
  if(packaging || !job?.done)return;
  packaging=true;
  render();
  const base=file.name.normalize("NFC").replace(/\.pdf$/i,"").replace(/[\\/:*?"<>|\u0000-\u001f]/g,"-").replace(/^[. ]+|[. ]+$/g,"").slice(0,80) || "Sayfa";
  const layout=$("layout").value;
  const name=base+(phase==="paused"?"-kısmi":"");
  try {
    const blob=await archive({name,layout,total:job.done,group:layout==="each"?1:layout==="group"?100:job.done,digits:Math.max(4,String(total).length)});
    link=URL.createObjectURL(blob);
    $("save").href=link;
    $("save").download=name+".zip";
    $("save").lastChild.textContent=phase==="paused"?"Hazır sayfaları indir":"ZIP indir";
    show("save",true);
    $("save").click();
    toast("ZIP hazır · "+bytes(blob.size));
  }catch(e){error(e.message);}
  finally{packaging=false;render();}
};
render();


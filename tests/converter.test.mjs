import test from "node:test";
import assert from "node:assert/strict";
import {selectPages,ocrMarkdown,linesFromPDF,pdfMarkdown} from "../public/text.mjs";
import {unzipSync} from "../public/lib/fflate.mjs";
import {pageDelay} from "../public/pace.mjs";

test("Varsayılan OCR beklemesi korunur ve hızlı mod sadece OCR molalarını değiştirir",()=>{
  assert.equal(pageDelay(true,1000,1),300);
  assert.equal(pageDelay(true,4100,1),750);
  assert.equal(pageDelay(true,4100,1,true),80);
  assert.equal(pageDelay(true,4100,2,false),750);
  for(const fast of [true,false]){
    assert.equal(pageDelay(false,20,1,fast),0);
    assert.equal(pageDelay(false,20,8,fast),18);
  }
});

test("Sayfa seçimi sıralanır, aynı sayfa iki kez eklenmez",()=>{
  assert.deepEqual(selectPages("9, 2-4, 3–5",9),[2,3,4,5,9]);
  for(const value of ["0","9-2","2-10","1,","a"]) assert.throws(()=>selectPages(value,9));
});
test("OCR satır sonları ve Türkçe başlıklar",()=>{
  assert.equal(ocrMarkdown("KÜTÜPHANE\n\nİstan-\nbul"),"## KÜTÜPHANE\n\nİstanbul");
});
test("PDF metninde Türkçe harfler ve Markdown başlıkları",()=>{
  const item=(str,y,height)=>({str,height,width:90,transform:[height,0,0,height,12,y],hasEOL:true});
  const lines=linesFromPDF([item("Başlık",60,20),item("Çç Ğğ İı Öö Şş Üü",20,12)]);
  assert.equal(pdfMarkdown(lines),"# Başlık\n\nÇç Ğğ İı Öö Şş Üü");
});
for(const [layout,group] of [["single",3050],["group",100],["each",1]]) {
  test("3.050 sayfalık ZIP / "+layout,async t=>{
    const config={layout,group,digits:4,total:3050,name:"İğde çiçeği"};
    let message;
    globalThis.self={postMessage:value=>{message=value;}};
    t.after(()=>{delete globalThis.self;});
    await import("../public/archive.mjs?"+layout);
    self.onmessage({data:{config}});
    while(message?.next) {
      const first=message.next;
      const records=Array.from({length:Math.min(32,config.total-first+1)},(_,i)=>({
        page:first+i,text:"Çağrı "+(first+i)+" Çç Ğğ İı Öö Şş Üü"
      }));
      self.onmessage({data:{records}});
    }
    const entries=unzipSync(new Uint8Array(await message.blob.arrayBuffer()));
    assert.equal(Object.keys(entries).length,Math.ceil(config.total/group));
    const all=Object.values(entries).map(bytes=>new TextDecoder("utf-8",{fatal:true}).decode(bytes)).join("");
    assert.equal(all.match(/Çç Ğğ İı Öö Şş Üü/g).length,config.total);
    assert.deepEqual(Array.from(all.matchAll(/<!-- Sayfa (\d+) -->/g),m=>+m[1]),selectPages("",3050));
    if(layout==="single")assert.ok(entries["İğde çiçeği.md"]);
  });
}

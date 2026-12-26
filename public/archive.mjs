import {Zip,ZipDeflate} from "./lib/fflate.mjs";
import {pageMarkdown} from "./text.mjs";

// Pages come in small batches. DEFLATE and the ZIP directory are built off the UI thread.
let archive, entry, config, index=0, blobs=[], chunks=[], buffered=0;
const encoder=new TextEncoder();
const pad=n=>String(n).padStart(config.digits,"0");
function collect(error,data,final) {
  if(error) throw error;
  chunks.push(data);
  buffered+=data.byteLength;
  if(buffered>524288 || final){
    blobs.push(new Blob(chunks));
    chunks=[];
    buffered=0;
  }
  if(final) self.postMessage({blob:new Blob(blobs,{type:"application/zip"})});
}
function add(row) {
  const position=index%config.group;
  if(position===0){
    const name=config.layout==="single"?config.name:config.layout==="each"?"Sayfa-"+pad(row.page):"Bölüm-"+pad(1+Math.floor(index/100));
    entry=new ZipDeflate(name+".md",{level:4});
    archive.add(entry);
  }
  index++;
  const last=index===config.total || index%config.group===0;
  entry.push(encoder.encode((position>0?"\n---\n\n":"")+pageMarkdown(row)),last);
}
self.onmessage=({data})=>{
  try {
    if(data.config){
      config=data.config;
      archive=new Zip(collect);
    } else {
      for(const row of data.records) add(row);
      if(index===config.total){archive.end();return;}
    }
    self.postMessage({next:index+1});
  } catch {self.postMessage({error:true});}
};

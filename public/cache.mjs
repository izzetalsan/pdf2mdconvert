// Only one unfinished job per browser. The original PDF and password are never stored.
let db;
const memory=new Map();
const pageKey=(key,i)=>[key,i];

function transaction(mode,action) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(["job","pages"],mode);
    tx.oncomplete=()=>resolve(result?.result);
    tx.onabort=()=>reject(tx.error || Error("İşlem yarıda kaldı."));
    const result=action(tx.objectStore("job"),tx.objectStore("pages"),tx);
  });
}
async function connect() {
  db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open("sayfa-md",1);
    req.onupgradeneeded=()=>{
      req.result.createObjectStore("job");
      req.result.createObjectStore("pages");
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error("blocked"));
  });
  db.onversionchange=()=>db.close();
  const job=await latest();
  if (job && Date.now()-job.updated>86400000) await erase(job.key);
}
export const ready=connect().catch(()=>{db=null;});
export const persistent=()=>!!db;
export async function latest() {
  return db && transaction("readonly",j=>j.get("last"));
}
export async function begin(job) {
  memory.clear();
  if (!db) return;
  await transaction("readwrite",(j,p)=>{
    p.clear();
    j.put({...job,updated:Date.now()},"last");
  });
}
export async function append(job,record) {
  if (!db) {memory.set(job.done,record);return;}
  await transaction("readwrite",(j,p,tx)=>{
    const check=j.get("last");
    check.onsuccess=()=>{
      if (check.result?.key!==job.key) {tx.abort();return;}
      j.put({...job,updated:Date.now()},"last");
      p.put(record,pageKey(job.key,job.done));
    };
  });
}
export async function getBatch(key,first,last) {
  const values=db ? await transaction("readonly",(j,p)=>p.getAll(IDBKeyRange.bound(pageKey(key,first),pageKey(key,last)))) :
    Array.from({length:last-first+1},(_,i)=>memory.get(first+i));
  if (values.length!==last-first+1 || values.some(v=>!v)) throw Error("Kayıt bulunamadı. Lütfen PDF’yi yeniden dönüştürün.");
  return values;
}
export async function erase(key) {
  memory.clear();
  if (db) await transaction("readwrite",(j,p)=>{
    const check=j.get("last");
    check.onsuccess=()=>{
      if(check.result?.key===key){j.clear();p.clear();}
    };
  });
}

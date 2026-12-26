const tr = new Intl.NumberFormat("tr-TR");
export const count = n => tr.format(n);
export function selectPages(input, max) {
  if (!input) return Array.from({length:max}, (_,i) => i+1);
  const selected = new Set();
  for (const token of input.split(/[,;]/)) {
    const m = token.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
    if (!m) throw new Error("Sayfa numarası veya aralık girin. Örneğin 1-5, 9, 12-20.");
    const a = +m[1], b = +(m[2] || m[1]);
    if (a < 1 || b < a || b > max) throw new Error("1 ile " + count(max) + " arasında, küçükten büyüğe bir aralık seçin.");
    for (let n=a;n<=b;n++) selected.add(n);
  }
  return [...selected].sort((a,b)=>a-b);
}

function clean(s) {
  return s.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b\ufeff]/g,"")
    .replace(/\u00ad/g,"-").replace(/i\u0307/g,"i").normalize("NFC")
    .replace(/[ﬀﬁﬂﬃﬄ]/g, c=>c.normalize("NFKC")).replace(/[ \t\u00a0]+/g," ").trim();
}
// Gaps between positioned glyphs determine word and line breaks.
export function linesFromPDF(items) {
  const lines = [];
  let row;
  for (const part of items) {
    if (part.str == null) continue;
    const [a,b,,,x,y] = part.transform;
    const h = part.height || Math.hypot(a,b) || 10;
    const value = part.str;
    if (value.trim()) {
      if (!row || row.finished || Math.abs(y - row.y) > Math.max(h,row.h)*.48 || x < row.x - 2*h) {
        row={value:"",x,y,h,end:x};
        lines.push(row);
      }
      const gap = x - row.end;
      if (row.value && gap > h*.16 && !/\s$/.test(row.value) && !/^[.,:;!?)]/.test(value)) row.value += " ";
      row.value += value;
      row.end=x+part.width;
      row.h=Math.max(row.h,h);
    } else if (row && value) row.value+=" ";
    if (row && part.hasEOL) row.finished=true;
  }
  return lines.map(l=>({...l,value:clean(l.value)})).filter(l=>l.value);
}
export function usable(lines) {
  const s=lines.map(l=>l.value).join("");
  return /[\p{L}\p{N}]/u.test(s) && (s.match(/[\ufffd\ue000-\uf8ff]/g)||[]).length <= .06*s.length;
}
const bullet=/^([•●▪‣◦]|[-–*]|\d{1,3}[.)])\s+/;
function escape(s) {
  return s.replace(/[\\*_\x60\[\]<>~]/g, "\\$&").replace(/^([#+-])(?=\s)/,"\\$1");
}
function uppercase(s) {
  return s.length<90 && (s.match(/\p{Lu}/gu)||[]).length>=4 && !/\p{Ll}/u.test(s) && !/[.!?;]$/.test(s);
}
function format(lines) {
  const sizes=lines.map(l=>l.h).sort((a,b)=>a-b);
  const body=sizes[Math.floor((sizes.length-1)*.5)] || 10;
  const output=[];
  let text="", previous, list=false;
  function flush() {
    if (text) output.push(text);
    text="";
    list=false;
  }
  for (const line of lines) {
    const s=line.value;
    if (!s) { flush(); previous=null; continue; }
    const item=s.match(bullet);
    const title = !item && s.length<150 && (line.h > body*1.16 || uppercase(s));
    if (title) {
      flush();
      output.push((line.h>body*1.55?"# ":"## ")+escape(s));
    } else if (item) {
      if (!list) flush();
      text+=(text?"\n":"")+(/^\d/.test(item[1])?parseInt(item[1],10)+". ":"- ")+escape(s.slice(item[0].length));
      list=true;
    } else {
      const gap = previous && (Math.abs(previous.y - line.y)>1.62*body || line.x-previous.x>body*1.35 && /[.!?…»”]$/.test(previous.value));
      if (gap || (list && previous && previous.x>=line.x)) flush();
      const join = /\p{L}[-‐]$/u.test(text) && /^\p{Ll}/u.test(s);
      if (join) text=text.slice(0,-1);
      else if (text) text+=" ";
      text+=escape(s);
    }
    previous=line;
  }
  flush();
  return output.join("\n\n");
}
export const pdfMarkdown=lines=>format(lines);
export const ocrMarkdown=text=>format(text.split(/\r?\n/).map((v,i)=>({value:clean(v),x:0,y:i,h:1})));
export function pageMarkdown(record) {
  return "<!-- Sayfa "+record.page+" -->\n\n"+(record.text || (record.failed ? "<!-- Bu sayfa okunamadı. -->":"<!-- Bu sayfada metin bulunamadı. -->"))+"\n";
}

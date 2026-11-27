const accepted = new Set(["pdf", "pptx", "xlsx", "docx", "csv", "txt", "md"]);
export const fold = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const elements = (node, name) => [...node.getElementsByTagNameNS("*", name)];
const texts = (node, name) => elements(node, name).map(el => el.textContent).join(" ");
const xml = data => {
  const doc = new DOMParser().parseFromString(data, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw Error("El XML del documento es ilegible.");
  return doc;
};
async function xmlPart(zip, path) {
  const part = zip.file(path);
  if (!part) throw Error("Falta una parte del documento: " + path);
  return xml(await part.async("string"));
}
function relationshipPath(path) {
  return path.replace(/([^/]+)$/, "_rels/$1.rels");
}
async function relations(zip, path) {
  if (!zip.file(relationshipPath(path))) return new Map();
  const doc = await xmlPart(zip, relationshipPath(path));
  const result = new Map();
  for (const rel of elements(doc, "Relationship")) {
    if (rel.getAttribute("TargetMode") === "External") continue;
    const target = new URL(rel.getAttribute("Target"), "https://file.invalid/" + path);
    if (target.origin === "https://file.invalid") result.set(rel.getAttribute("Id"), decodeURIComponent(target.pathname.slice(1)));
  }
  return result;
}
function relId(el) { return el.getAttribute("r:id") || el.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"); }
function rowEntry(where, cells, state) {
  const labels = cells.map(fold);
  const codeIndex = labels.indexOf("ubicacion tecnica");
  const isHeader = codeIndex >= 0 && labels.includes("denominacion de la ubicacion tecnica");
  if (isHeader) { state.labels = cells; state.codeIndex = codeIndex; }
  const code = !isHeader && state.labels ? (cells[state.codeIndex] || "").trim() : "";
  const text = state.labels && !isHeader ? cells.map((v,i) => v ? (state.labels[i] || "Columna "+(i+1)) + " · " + v : "").filter(Boolean).join("\n") : cells.filter(Boolean).join(" | ");
  return {where, text, ...(code ? {code} : {})};
}
function csvRows(data) {
  const first = data.split(/\r?\n/)[0] || "";
  const separator = [";", ",", "\t"].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
  const rows = []; let cells = [], value = "", quoted = false, line = 1, start = 1;
  for (let i=0;i<data.length;i++) {
    const c=data[i];
    if(c==='"' && quoted && data[i+1]==='"'){value+='"';i++;}
    else if(c==='"'){quoted=!quoted;}
    else if(c===separator && !quoted){cells.push(value.trim());value="";}
    else if((c==="\r" || c==="\n") && !quoted){
      if(c==="\r" && data[i+1]==="\n")i++;
      cells.push(value.trim());rows.push([start,cells]);cells=[];value="";start=++line;
    } else {value+=c;if(c==="\n")line++;}
  }
  if(quoted) throw Error("Hay comillas sin cerrar en el CSV.");
  if(value||cells.length){cells.push(value.trim());rows.push([start,cells]);}
  return rows;
}
async function sheets(zip, progress) {
  const path="xl/workbook.xml", book=await xmlPart(zip,path), refs=await relations(zip,path);
  const strings=zip.file("xl/sharedStrings.xml") ? elements(await xmlPart(zip,"xl/sharedStrings.xml"),"si").map(si=>elements(si,"t").map(t=>t.textContent).join("")) : [];
  const entries=[];
  for(const sheet of elements(book,"sheet")) {
    const target=refs.get(relId(sheet));if(!target)continue;
    const name=sheet.getAttribute("name");progress("Leyendo "+name);
    const doc=await xmlPart(zip,target), state={};
    for(const [index,row] of elements(doc,"row").entries()) {
      const cells=[];
      for(const c of elements(row,"c")) {
        const col=(c.getAttribute("r")||"").match(/^[A-Z]+/)?.[0];
        const i=col ? [...col].reduce((a,ch)=>a*26+ch.charCodeAt(0)-64,0)-1 : cells.length;
        const type=c.getAttribute("t"), raw=elements(c,"v")[0]?.textContent || "";
        const formula=elements(c,"f")[0]?.textContent;
        const value=type==="s" ? (strings[Number(raw)] ?? "") : type==="inlineStr" ? texts(c,"t") : raw;
        cells[i]=formula ? [value,"="+formula].filter(Boolean).join(" · ") : value;
      }
      if(cells.some(Boolean)) entries.push(rowEntry(name+" · fila "+(row.getAttribute("r")||index+1),cells,state));
    }
  }
  return entries;
}
async function slides(zip, progress) {
  const path="ppt/presentation.xml", manifest=await xmlPart(zip,path), refs=await relations(zip,path), entries=[];
  for(const [i,slide] of elements(manifest,"sldId").entries()) {
    const target=refs.get(relId(slide));if(!target)continue;
    const where="Diapositiva "+(i+1);progress(where);
    const doc=await xmlPart(zip,target);const assets=await relations(zip,target);
    const images=elements(doc,"blip").map(el=>assets.get(el.getAttribute("r:embed"))).filter(path=>path && /\.(png|jpe?g|gif|webp)$/i.test(path));
    const text=elements(doc,"p").map(p=>elements(p,"t").map(el=>el.textContent).join("")).filter(Boolean).join("\n");
    entries.push({where,text,images:[...new Set(images)]});
  }
  return entries;
}
async function pdfEntries(data, progress) {
  const pdfjs=await import("./vendor/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc=new URL("./vendor/pdf.worker.min.mjs",import.meta.url).href;
  const task=pdfjs.getDocument({data:new Uint8Array(data), isEvalSupported:false, useSystemFonts:true, useWasm:false});
  try {
    const pdf=await task.promise, entries=[];
    for(let i=1;i<=pdf.numPages;i++){
      progress("Página "+i+" de "+pdf.numPages);
      const page=await pdf.getPage(i),content=await page.getTextContent();
      const text=content.items.filter(x=>"str" in x).map(x=>x.str+(x.hasEOL?"\n":" ")).join("").trim();
      entries.push({where:"Página PDF "+i,text});page.cleanup();
    }
    return entries;
  } finally {await task.destroy();}
}
let database;
function openDB() {
  if(!database) database=new Promise((resolve,reject)=>{
    const req=indexedDB.open("staticai-web-biblioteca-v1",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("documents",{keyPath:"name"});
    req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();database=null;};resolve(req.result);};
    req.onerror=()=>{database=null;reject(req.error);};
  });
  return database;
}
async function transact(mode, operation) {
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("documents",mode);
    const req=operation(tx.objectStore("documents"));
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error || Error("No se pudo guardar el documento."));
    tx.onerror=()=>reject(tx.error || Error("Error en la biblioteca local."));
  });
}
export const listDocuments=()=>transact("readonly",s=>s.getAll());
export const deleteDocument=name=>transact("readwrite",s=>s.delete(name));
export async function importDocument(file,progress=()=>{}) {
  const ext=file.name.split(".").pop().toLowerCase(),name=file.webkitRelativePath || file.name;
  if(!accepted.has(ext))throw Error("Formato incompatible. Usa PDF, PPTX, DOCX, XLSX, CSV o TXT.");
  if(!file.size)throw Error("El archivo está vacío.");
  const data=await file.arrayBuffer(), hash=await crypto.subtle.digest("SHA-256",data);
  const sha=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  const previous=await transact("readonly",s=>s.get(name));
  if(previous?.sha===sha)return {name,action:"Ya estaba en tu biblioteca"};
  let entries;
  if(ext==="pdf")entries=await pdfEntries(data,progress);
  else if(["docx","xlsx","pptx"].includes(ext)){
    const zip=await JSZip.loadAsync(data);
    if(ext==="xlsx")entries=await sheets(zip,progress);
    if(ext==="pptx")entries=await slides(zip,progress);
    if(ext==="docx"){
      const doc=await xmlPart(zip,"word/document.xml");
      entries=elements(doc,"p").map((p,i)=>({where:"Párrafo "+(i+1),text:elements(p,"t").map(t=>t.textContent).join("")})).filter(e=>e.text);
    }
  } else {
    let raw=new TextDecoder().decode(data);if(raw.includes("�"))raw=new TextDecoder("windows-1252").decode(data);
    if(ext==="csv"){const state={};entries=csvRows(raw).filter(([,r])=>r.some(Boolean)).map(([i,r])=>rowEntry("Fila "+i,r,state));}
    else entries=raw.split(/\r?\n/).map((text,i)=>({where:"Línea "+(i+1),text})).filter(e=>e.text.trim());
  }
  if(!entries.length)throw Error("El documento no contiene ubicaciones legibles.");
  await transact("readwrite",s=>s.put({name,sha,ext,entries,blob:file,size:file.size}));
  return {name,action:previous?"Versión actualizada":"Incorporado"};
}
export async function slidePictures(doc,entry) {
  if(!entry.images?.length)return [];
  const zip=await JSZip.loadAsync(await doc.blob.arrayBuffer()), pictures=[];
  for(const path of entry.images){const item=zip.file(path);if(!item)continue;
    const ext=path.split(".").pop().toLowerCase();const data=await item.async("uint8array");
    pictures.push(new Blob([data],{type:"image/"+(ext==="jpg"?"jpeg":ext)}));
  }return pictures;
}
const stop=new Set("que cual cuales donde como del los las con por para una uno hay tiene tengo dame busca busca informacion sobre quiero necesito equipo documentos documento dice segun muestra muestrame favor pregunta busca buscar esta este estos estas codigo codigos".split(" "));
const normCode=s=>fold(s).replace(/[‐‑‒–—−]/g,"-").replace(/\s*-\s*/g,"-").replace(/[^a-z0-9]/g,"");
export function search(docs,query,limit=5) {
  const normalized=fold(query).replace(/[‐‑‒–—−]/g,"-"), words=[...new Set((normalized.match(/[a-z0-9]+/g)||[]).filter(w=>w.length>1&&!stop.has(w)))];
  const tokens=normalized.match(/[a-z0-9]+(?:-[a-z0-9]+)*/g)||[];
  const pieces=tokens.filter(t=>/\d/.test(t));
  for(let i=0;i<tokens.length-1;i++)if(/^[a-z]{1,5}$/.test(tokens[i])&&!stop.has(tokens[i])&&/^\d+[a-z]?$/.test(tokens[i+1]))pieces.push(tokens[i]+tokens[i+1]);
  const codes=new Set([normCode(query),...pieces.map(normCode)]);
  const exact=[], suffix=[], results=[];
  for(const doc of docs){for(const entry of doc.entries){
    const item={name:doc.name,sha:doc.sha,where:entry.where,text:entry.text,code:entry.code};
    if(entry.code){const n=normCode(entry.code);if(codes.has(n))exact.push(item);
      else {const segments=entry.code.split(/[-‐‑‒–—−]/);if(codes.has(normCode(segments.at(-1)))||(segments.length>2&&codes.has(normCode(segments.slice(-2).join("-")))))suffix.push(item);}}
    const source=fold(doc.name+" "+entry.where),body=fold(entry.text);
    const present=words.filter(w=>body.includes(w)||source.includes(w));
    if(!present.length)continue;
    const score=present.length*5+present.filter(w=>body.includes(w)).length+Number(body.includes(normalized))*12;
    results.push({...item,score});
  }}
  const matches=exact.length?exact:suffix;
  if(matches.length)return {equipment:true,ambiguous:new Set(matches.map(r=>r.code)).size>1,hits:matches};
  if(pieces.length&&(/\b(equipo|ubicacion tecnica|codigo)\b/.test(normalized)||/^\d{4,6}[a-z]?$/.test(normalized)))return {equipment:true,hits:[]};
  return {equipment:false,hits:results.sort((a,b)=>b.score-a.score).slice(0,limit)};
}

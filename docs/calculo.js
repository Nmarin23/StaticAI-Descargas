const positive=(raw,label)=>{
  const s=String(raw??"").trim().replace(",",".");
  if(!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)||!Number.isFinite(Number(s))||Number(s)<=0)throw Error(label+" debe ser un número positivo.");
  return Number(s);
};
function timeValue(value){
  if(!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value))throw Error("Usa AAAA, AAAA-MM o AAAA-MM-DD en las mediciones.");
  const iso=value.padEnd(4,"0")+(value.length===4?"-01-01":value.length===7?"-01":"");
  const date=new Date(iso+"T00:00:00Z");
  if(!Number.isFinite(date.valueOf())||date.toISOString().slice(0,10)!==iso)throw Error("Revisa la fecha "+value+".");
  return {year:date.getUTCFullYear(),month:date.getUTCMonth(),ms:date.valueOf()};
}
export function period(start,end){
  const a=timeValue(start),b=timeValue(end);
  if(start.length!==end.length)throw Error("Usa la misma precisión en todas las fechas.");
  const years=start.length===10?(b.ms-a.ms)/86400000/365.25:b.year-a.year+(b.month-a.month)/12;
  if(years<=0)throw Error("Las fechas de las mediciones deben ser crecientes.");return years;
}
export function checkSources(catalog,ids,docs){
  const available=[],missing=[];
  for(const id of new Set(ids)){
    const card=catalog.find(c=>c.id===id);
    if(!card?.fuentes?.length)throw Error("Falta el catálogo de referencias de "+id+".");
    for(const ref of card.fuentes){
      const doc=docs.find(d=>d.sha===ref.sha && d.entries.some(e=>e.where===ref.ubicacion));
      if(doc)available.push({name:doc.name,sha:doc.sha,where:ref.ubicacion});
      else missing.push(ref.archivo+" · "+ref.ubicacion);
    }
  }
  return {available,missing};
}
export function assess(data,docs,catalog){
  const vals=[],notes=[],ids=["tc","vr"];
  if(!["mm","in"].includes(data.unit))throw Error("Selecciona una unidad de espesor válida.");
  if(data.unit==="in")ids.push("unidades");
  const factor=data.unit==="in"?25.4:1;
  const rows=[];
  for(const [key,label] of [["initial","Inicial"],["previous","Anterior"],["current","Actual"]]){
    const t=String(data[key+"Date"]||"").trim(),v=String(data[key+"Value"]||"").trim();
    if(!t&&!v&&key!=="current")continue;
    if(!t||!v)throw Error("Completa la fecha y el espesor de la lectura "+label.toLowerCase()+".");
    timeValue(t);rows.push({key,t,v:positive(v,"El espesor "+label.toLowerCase())*factor});
  }
  if(rows.length<2)throw Error("Agrega al menos una lectura anterior a la actual.");
  if(!data.comparable)throw Error("Confirma que las mediciones corresponden al mismo punto y son comparables.");
  const current=rows.at(-1);
  for(let i=1;i<rows.length;i++)period(rows[i-1].t,rows[i].t);
  const limit=data.limit?positive(data.limit,"El retiro")*factor:null;
  const horizon=data.horizon?positive(data.horizon,"El horizonte"):null;
  const refs=checkSources(catalog,ids,docs);
  if(refs.missing.length)return {vals,notes:["Adjunta la edición revisada de las fuentes para habilitar este cálculo."],refs};
  if(limit!==null && current.v<=limit)return {vals,notes:["El espesor actual alcanza o queda por debajo del retiro indicado. Se requiere evaluación técnica."],refs};
  const rates=[];
  for(const row of rows.slice(0,-1)){
    const t=period(row.t,current.t), loss=row.v-current.v, rate=loss/t;
    if(![rate,loss,100*loss/row.v].every(Number.isFinite))throw Error("Las magnitudes exceden el intervalo numérico.");
    const short=row.key==="initial"?"TCLP":"TCCP";
    vals.push({label:short,value:rate,unit:"mm/año",detail:"("+fmt(row.v)+" − "+fmt(current.v)+") mm / "+fmt(t)+" años"});
    rates.push(rate);
  }
  if(rates.some(r=>r<=0))return {vals,notes:["Hay aumento aparente o pérdida nula. Revisa el historial antes de adoptar una tasa o extrapolar."],refs};
  const rate=Math.max(...rates);
  vals.push({label:"Tasa preliminar",value:rate,unit:"mm/año",detail:rates.length>1?"Mayor de las dos tasas positivas, sujeta a juicio experto.":"Único tramo medido."});
  if(limit!==null&&data.reference?.trim()&&data.linear){
    vals.push({label:"Vida remanente",value:(current.v-limit)/rate,unit:"años",detail:"("+fmt(current.v)+" − "+fmt(limit)+") mm / "+fmt(rate)+" mm/año. Retiro según "+data.reference.trim()});
  } else notes.push("Para estimar la vida remanente, indica el espesor de retiro, su referencia aplicable y confirma la tendencia lineal.");
  if(horizon!==null){
    if(!data.linear)notes.push("Para proyectar el espesor, confirma que la tendencia lineal es aplicable.");
    else{const next=current.v-rate*horizon;
      if(next<=0||(limit!==null&&next<limit))notes.push("El horizonte supera el límite indicado o el espesor físico.");
      else vals.push({label:"Espesor proyectado",value:next,unit:"mm",detail:fmt(current.v)+" mm − "+fmt(rate)+" mm/año × "+fmt(horizon)+" años"});}
  }
  if(vals.some(v=>!Number.isFinite(v.value)))throw Error("Las magnitudes exceden el intervalo numérico.");
  notes.push("La fecha de próxima inspección requiere el criterio y la clase de servicio aplicables.");
  return {vals,notes,refs};
}
export const fmt=n=>new Intl.NumberFormat("es-CL",{maximumFractionDigits:4,useGrouping:false}).format(n);
export function readCampaigns(text){
  const matches=[...text.matchAll(/\bUT\s*(?:a[ñn]o\s*)?(\d{4})\s*[:=]\s*(\d+(?:[.,]\d+)?)\s*(mm\b|pulg(?:adas?)?\.?|in\b|["”″])/gi)];
  if(matches.length<2)return null;
  const units=matches.map(m=>m[3].toLowerCase()==="mm"?"mm":"in");
  if(new Set(units).size>1)throw Error("La serie mezcla unidades. Revisa las lecturas antes de llevarlas al cálculo.");
  matches.sort((a,b)=>a[1].localeCompare(b[1]));
  if(new Set(matches.map(m=>m[1])).size!==matches.length)throw Error("Hay años repetidos. Identifica una medición comparable por campaña.");
  const data={unit:units[0],initialDate:matches[0][1],initialValue:matches[0][2],currentDate:matches.at(-1)[1],currentValue:matches.at(-1)[2]};
  if(matches.length>2){data.previousDate=matches.at(-2)[1];data.previousValue=matches.at(-2)[2];}
  return {data,count:matches.length};
}

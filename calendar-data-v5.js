/* Calendar V5 presentation contract. No economic processing or source fallback. */
(function install(root){
 "use strict";
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const keys=["psdid","name","country","unit","frequency","importance","category","day","scheduled_at","received_at","reference","previous","forecast","actual","revised_actual","event_id","status","ai_prediction"];
 const isCompact=r=>r&&own(r,"event_id")&&!own(r,"event")&&!own(r,"native_event");
 function normalizeRow(r,force=false){
  if(!r||typeof r!=="object"||Array.isArray(r))throw Error("Invalid Calendar record");
  if(!force&&!isCompact(r))return r;
  if(!keys.every(k=>own(r,k))||!/^[A-Z]{2}[0-9]{3,8}$/.test(r.psdid)||!/^[a-f0-9]{64}$/.test(r.event_id)||!/^[A-Z]{2}$/.test(r.country)||typeof r.name!=="string"||!r.name.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(r.day)||!Number.isFinite(Date.parse(r.day))||new Date(r.day+"T00:00:00Z").toISOString().slice(0,10)!==r.day)throw Error("Invalid compact Calendar identity or fields");
  for(const k of ["scheduled_at","received_at"])if(r[k]!==null&&(typeof r[k]!=="string"||!/(?:Z|[+-]\d{2}:\d{2})$/.test(r[k])||!Number.isFinite(Date.parse(r[k]))))throw Error("Invalid compact Calendar timestamp");
  for(const k of ["previous","forecast","actual","revised_actual","ai_prediction"])if(r[k]!==null&&!(typeof r[k]==="number"&&Number.isFinite(r[k]))&&!(typeof r[k]==="string"&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(r[k])))throw Error("Invalid compact Calendar value");
  return {...r,id:"psdid-event:"+r.psdid+":"+r.event_id,series_id:"psdid:"+r.psdid,event:r.name,country_code:r.country,native_day:r.day,date:r.scheduled_at??r.day,time_mode:r.scheduled_at===null?"date_only":"exact"};
 }
 function normalizeEnvelope(data){
  if(!data||!Array.isArray(data.events))throw Error("Invalid Calendar feed");
  const explicit=typeof data.delivery_contract==="string"&&/^psdid-compact-v[12]$/.test(data.delivery_contract);
  return {...data,events:data.events.map(r=>normalizeRow(r,explicit))};
 }
 const aiPrediction=r=>own(r??{},"ai_prediction")?r.ai_prediction:null;
 const revisedActual=r=>own(r??{},"revised_actual")?r.revised_actual:null;
 const apiForecast=r=>r?.forecast??null;
 function sameRows(a,b){if(a===b)return true;if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;return a.every((r,i)=>JSON.stringify(r)===JSON.stringify(b[i]));}
 function rawRecord(r){
  if(keys.every(k=>own(r,k))&&!own(r,"native_event")&&r.id==="psdid-event:"+r.psdid+":"+r.event_id&&r.event===r.name&&r.native_day===r.day){
   const {id,series_id,event,country_code,native_day,date,time_mode,...raw}=r;return raw;
  }
  return r;
 }
 root.PSDCalendarData=Object.freeze({FEED_URL:"https://api-contabo.publicsentimentdash.com/functions/v1/economic-calendar-feed",normalizeRow,normalizeEnvelope,aiPrediction,revisedActual,apiForecast,sameRows,rawRecord});
})(typeof window!=="undefined"?window:globalThis);

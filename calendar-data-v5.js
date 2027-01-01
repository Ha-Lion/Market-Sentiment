/* Calendar V5 presentation contract. No economic processing or source fallback. */
(function install(root){
 "use strict";
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const keys=["psdid","name","country","unit","frequency","importance","category","day","scheduled_at","received_at","reference","previous","forecast","actual","revised_actual","event_id","status","ai_prediction"];
 const v3Keys=[...keys,"time_mode","relevant_assets"];
 const BROWSER_REQUEST=Object.freeze({delivery_contract:"psdid-compact-v3"});
 const isCompact=r=>r&&own(r,"event_id")&&!own(r,"event")&&!own(r,"native_event");
 function normalizeRow(r,force=false){
  if(!r||typeof r!=="object"||Array.isArray(r))throw Error("Invalid Calendar record");
  if(!force&&!isCompact(r)){
   if(!own(r,"category")&&r.master_registry&&own(r.master_registry,"category"))return {...r,category:r.master_registry.category};
   return r;
  }
  const v3=force==="v3"||(!force&&own(r,"time_mode")&&own(r,"relevant_assets"));
  if(v3&&(!v3Keys.every(k=>own(r,k))||Object.keys(r).length!==v3Keys.length||r.time_mode!==(r.scheduled_at===null?"date_only":"exact")||!(r.relevant_assets===null||typeof r.relevant_assets==="string"||Array.isArray(r.relevant_assets)&&r.relevant_assets.every(x=>typeof x==="string"))))throw Error("Invalid browser Calendar record");
  if(!keys.every(k=>own(r,k))||!/^[A-Z]{2}[0-9]{3,8}$/.test(r.psdid)||!/^[a-f0-9]{64}$/.test(r.event_id)||!/^[A-Z]{2}$/.test(r.country)||typeof r.name!=="string"||!r.name.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(r.day)||!Number.isFinite(Date.parse(r.day))||new Date(r.day+"T00:00:00Z").toISOString().slice(0,10)!==r.day)throw Error("Invalid compact Calendar identity or fields");
  for(const k of ["scheduled_at","received_at"])if(r[k]!==null&&(typeof r[k]!=="string"||!/(?:Z|[+-]\d{2}:\d{2})$/.test(r[k])||!Number.isFinite(Date.parse(r[k]))))throw Error("Invalid compact Calendar timestamp");
  for(const k of ["previous","forecast","actual","revised_actual","ai_prediction"])if(r[k]!==null&&!(typeof r[k]==="number"&&Number.isFinite(r[k]))&&!(typeof r[k]==="string"&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(r[k])))throw Error("Invalid compact Calendar value");
  return {...r,id:"psdid-event:"+r.psdid+":"+r.event_id,series_id:"psdid:"+r.psdid,event:r.name,country_code:r.country,native_day:r.day,date:r.scheduled_at??r.day,time_mode:v3?r.time_mode:(r.scheduled_at===null?"date_only":"exact")};
 }
 const PSD_KAGGLE_PREVIEW_CONTRACT="psd-kaggle-v5-research/1";
 // Browser presentation only. No in-browser forecasting or independent source matching.
 function attachExperimentalPreview(data,rows,now=Date.now()){
  const candidates=data?.experimental_forecasts;
  if(data?.experimental_forecast_contract!==PSD_KAGGLE_PREVIEW_CONTRACT||
     !Array.isArray(candidates)||candidates.length>1000||data.provider_error)return rows;
  const counts=new Map();
  for(const e of rows){const id=String(e?.event_id||"");counts.set(id,(counts.get(id)||0)+1);}
  const matches=new Map(),ambiguous=new Set();
  for(const p of candidates){
   if(!p||typeof p!=="object"||Array.isArray(p)||!/^[a-f0-9]{64}$/.test(p.event_id||"")||
      !/^[A-Z]{2}[0-9]{3,8}$/.test(p.psdid||"")||
      p.status!=="EXPERIMENTAL"||p.source!=="KAGGLE_V5_RESEARCH"||
      !/^[a-f0-9]{64}$/.test(p.source_snapshot_sha256||"")||
      typeof p.value!=="number"||!Number.isFinite(p.value)||
      typeof p.modeled_unit!=="string"||!p.modeled_unit.trim())continue;
   const cutoff=Date.parse(p.snapshot_cutoff_utc),release=Date.parse(p.scheduled_at);
   if(!Number.isFinite(cutoff)||!Number.isFinite(release)||cutoff>=release||
      cutoff>now+300000||now-cutoff>9*86400000||release<=now)continue;
   if(matches.has(p.event_id)||ambiguous.has(p.event_id)){
      matches.delete(p.event_id);ambiguous.add(p.event_id);
   }else matches.set(p.event_id,p);
  }
  return rows.map(e=>{
   const p=matches.get(e?.event_id);
   if(!p||counts.get(e.event_id)!==1||p.psdid!==e.psdid||p.period!==e.reference||
      p.unit!==(e.unit??null)||!e.scheduled_at||
      Date.parse(p.scheduled_at)!==Date.parse(e.scheduled_at)||
      (e.actual!==null&&e.actual!==undefined&&String(e.actual).trim()!=="")||
      (e.ai_prediction!==null&&e.ai_prediction!==undefined&&String(e.ai_prediction).trim()!==""))return e;
   return {...e,experimental_ai_prediction:p.value,experimental_ai_modeled_unit:p.modeled_unit};
  });
 }
 function normalizeEnvelope(data){
  if(!data||!Array.isArray(data.events))throw Error("Invalid Calendar feed");
  const explicit=data.delivery_contract==="psdid-compact-v3"?"v3":typeof data.delivery_contract==="string"&&/^psdid-compact-v[12]$/.test(data.delivery_contract);
  return {...data,events:attachExperimentalPreview(data,data.events.map(r=>normalizeRow(r,explicit)))};
 }
 const aiPrediction=r=>own(r??{},"ai_prediction")?r.ai_prediction:null;
 const experimentalAiPrediction=r=>own(r??{},"experimental_ai_prediction")?r.experimental_ai_prediction:null;
 const formatAiForecast=v=>{
  if(v==null||String(v).trim()==="")return "—";
  const n=Number(v);return Number.isFinite(n)?n.toFixed(3):String(v);
 };
 // Presentation metric only: compare the explicit published AI forecast to Release Final.
 // A research preview is not a retained pre-release forecast and must never be scored.
 function numericForecastValue(value){
  if(typeof value==="number")return Number.isFinite(value)?value:null;
  if(typeof value!=="string"||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()))return null;
  const n=Number(value);return Number.isFinite(n)?n:null;
 }
 // Archive pairs are independent read-only evidence, not changes to the native Calendar record.
 function readAccuracyArchive(data,year){
  if(data?.contract!=="psd-forecast-accuracy/1"||data.year!==year||data.complete!==true||!Array.isArray(data.pairs)||data.pairs.length>20000)throw Error("Invalid forecast accuracy archive");
  const pairs=new Map();
  for(const p of data.pairs){
   if(!p||!/^[A-Z]{2}[0-9]{3,8}$/.test(p.psdid||"")||!/^[a-f0-9]{64}$/.test(p.event_id||"")||
      typeof p.day!=="string"||!p.day.startsWith(year+"-")||!/^\d{4}-\d{2}-\d{2}$/.test(p.day)||
      typeof p.unit!=="string"||!p.unit.trim()||typeof p.reference!=="string"||
      numericForecastValue(p.actual)===null||numericForecastValue(p.ai_prediction)===null||
      !["RETAINED_RESEARCH","PUBLISHED"].includes(p.kind))throw Error("Invalid forecast accuracy pair");
   const release=Date.parse(p.scheduled_at),saved=Date.parse(p.stored_at),cutoff=Date.parse(p.snapshot_cutoff_utc);
   const asOf=Date.parse(data.as_of);
   if(!Number.isFinite(release)||!Number.isFinite(saved)||!Number.isFinite(asOf)||saved>=release||release>asOf)throw Error("Invalid forecast vintage");
   if(p.kind==="RETAINED_RESEARCH"&&(!Number.isFinite(cutoff)||cutoff>saved))throw Error("Invalid research forecast vintage");
   const key=p.psdid+":"+p.event_id;
   if(pairs.has(key))throw Error("Duplicate forecast accuracy pair");
   pairs.set(key,p);
  }
  return pairs;
 }
 function retainedForecast(event,pairs){
  if(numericForecastValue(event?.actual)===null||numericForecastValue(aiPrediction(event))!==null)return null;
  const p=pairs?.get(event.psdid+":"+event.event_id);
  if(!p||!["RETAINED_RESEARCH","PUBLISHED"].includes(p.kind)||p.day!==(event.native_day??event.day)||p.reference!==event.reference||p.unit!==event.unit||numericForecastValue(p.actual)!==numericForecastValue(event.actual)||Date.parse(p.scheduled_at)!==Date.parse(event.scheduled_at))return null;
  return p.ai_prediction;
 }
 function forecastAccuracy(event,retained=null){
  const actual=numericForecastValue(event?.actual),forecast=(numericForecastValue(aiPrediction(event))??numericForecastValue(retained));
  if(actual===null||forecast===null)return null;
  // Relative error is undefined for a nonzero forecast against zero. Explicit
  // scoring convention: exact zero/zero = 100%; otherwise zero actual = 0%.
  const error=actual===0?(forecast===0?0:Infinity):Math.abs(forecast-actual)/Math.abs(actual)*100;
  const accuracy=Math.max(0,100-error);
  const band=[10,20,30,40,50].findIndex(limit=>error<=limit+1e-9);
  return {accuracy,error,band};
 }
 function formatForecastAccuracy(event,retained=null){
  const result=forecastAccuracy(event,retained);return result?result.accuracy.toFixed(2)+"%":"";
 }
 function forecastYtdSummary(rows,start,end){
  const records=new Map(),conflicts=new Set();
  for(const event of rows){
   const day=event?.native_day??event?.day;
   if(typeof day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<start||day>end)continue;
   if(!/^[A-Z]{2}[0-9]{3,8}$/.test(event.psdid||"")||!/^[a-f0-9]{64}$/.test(event.event_id||""))continue;
   const key=event.psdid+":"+event.event_id,score=forecastAccuracy(event);
   const signature=JSON.stringify([day,event.unit??null,numericForecastValue(event.actual),numericForecastValue(aiPrediction(event))]);
   if(records.has(key)&&records.get(key).signature!==signature)conflicts.add(key);
   else if(!records.has(key))records.set(key,{signature,score});
  }
  const bands=[0,0,0,0,0];let total=0,below=0,unscored=0;
  for(const [key,{score}] of records){
   if(conflicts.has(key)||!score){unscored++;continue;}
   total++;if(score.band<0)below++;else bands[score.band]++;
  }
  return {bands,total,below,unscored,conflicts:conflicts.size};
 }
 const revisedActual=r=>own(r??{},"revised_actual")?r.revised_actual:null;
 const apiForecast=r=>r?.forecast??null;
 function sameRows(a,b){if(a===b)return true;if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;return a.every((r,i)=>r===b[i]||JSON.stringify(r)===JSON.stringify(b[i]));}
 // Measure successful polling from request start, not completion. A slow
 // response still gets a one-second rest; failures retain their full backoff.
 function pollDelay(interval,failures,elapsed){
  if(failures>0)return Math.min(120000,interval*2**Math.min(failures,3));
  return Math.max(1000,interval-Math.max(0,Number.isFinite(elapsed)?elapsed:0));
 }
 function rawRecord(r){
  if(keys.every(k=>own(r,k))&&!own(r,"native_event")&&r.id==="psdid-event:"+r.psdid+":"+r.event_id&&r.event===r.name&&r.native_day===r.day){
   const {id,series_id,event,country_code,native_day,date,time_mode,experimental_ai_prediction,experimental_ai_modeled_unit,...raw}=r;return own(raw,"relevant_assets")?{...raw,time_mode}:raw;
  }
  return r;
 }
 // Optional, explicitly negotiated transport optimization. No use of publication_hash
 // alone: the server token must cover the requested view, coverage, metadata and forecasts.
 function conditionalVersion(data){
  const c=data?.conditional_refresh;
  return (data?.experimental_forecast_contract!==PSD_KAGGLE_PREVIEW_CONTRACT||data?.experimental_forecast_included_in_version===true)&&data?.complete===true&&data?.partial!==true&&!data?.provider_error&&c?.supported===true&&typeof c.version==="string"&&c.version.length>0&&c.version.length<=256?c.version:null;
 }
 function acceptUnchanged(data,previous,viewKey,sentVersion){
  if(data?.not_modified!==true)return null;
  if(!sentVersion||!previous?.complete||previous.key!==viewKey||previous.conditionalVersion!==sentVersion||conditionalVersion(data)!==sentVersion||own(data,"events"))throw Error("Invalid conditional Calendar response");
  return {...data,events:previous.rows};
 }
 function boundedStore(storage,prefix,key,serialized,budget,maxEntries){
  if(typeof serialized!=="string"||serialized.length>budget)return false;
  const full=prefix+key;
  const existing=[];
  for(let i=0;i<storage.length;i++){
   const k=storage.key(i);if(k&&k.startsWith(prefix)&&k!==full&&k!==prefix+"index"){const v=storage.getItem(k)||"";let at=0;try{const p=JSON.parse(v);at=Number(p.receivedAt??p.saved_at)||0;}catch(_err){}existing.push({key:k,size:v.length,at});}
  }
  existing.sort((a,b)=>a.at-b.at);
  let total=serialized.length+existing.reduce((n,x)=>n+x.size,0);
  while(existing.length&&(existing.length>=maxEntries||total>budget)){const x=existing.shift();storage.removeItem(x.key);total-=x.size;}
  for(;;){try{storage.setItem(full,serialized);return true;}catch(err){if(!existing.length||!(err?.name==="QuotaExceededError"||err?.name==="NS_ERROR_DOM_QUOTA_REACHED"||err?.code===22||err?.code===1014))throw err;storage.removeItem(existing.shift().key);}}
 }
 function rememberHistory(cache,key,result,savedAt,ttl,maxEntries=128){
  cache.delete(key);cache.set(key,{result,savedAt,ttl});while(cache.size>maxEntries)cache.delete(cache.keys().next().value);
 }
 function historyTTL(result){return result?.mode==="api-error"?30000:(result?.history?.length??0)<2?60000:300000;}
 // Graphical coordinates only; source observations remain intact in Details.
 function historyTrend(rows,today=new Date().toISOString().slice(0,10)){
 function day(v){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(v))return null;const d=v.slice(0,10),t=Date.parse(d+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d?d:null;}
 const end=day(today);if(!end)throw Error("Invalid history window");
 const cutoff=new Date(end+"T00:00:00Z"),month=cutoff.getUTCMonth();cutoff.setUTCFullYear(cutoff.getUTCFullYear()-1);if(cutoff.getUTCMonth()!==month)cutoff.setUTCDate(0);
 const start=cutoff.toISOString().slice(0,10),groups=new Map(),units=new Set(),bases=new Set();
 let numeric=0,undated=0,outside=0;
 for(const entry of rows){const d=day(entry.date),v=entry.value,valid=typeof v==="number"&&Number.isFinite(v);if(!d){if(valid)undated++;continue;}if(d<start||d>end){outside++;continue;}if(!groups.has(d))groups.set(d,{date:d,values:new Set()});if(!valid)continue;numeric++;groups.get(d).values.add(v);units.add(String(entry.row?.unit??""));const basis=entry.row?.date_basis;if(typeof basis==="string"&&basis)bases.add(basis);}
 const sorted=[...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)),conflicts=sorted.filter(g=>g.values.size>1).length;
 const points=sorted.map(g=>({date:g.date,time:Date.parse(g.date+"T00:00:00Z"),value:g.values.size===1?[...g.values][0]:null}));
 const validPoints=points.filter(p=>p.value!==null),distinctDates=sorted.filter(g=>g.values.size>0).length;
 const result={points,distinctDates,numeric,undated,outside,conflicts,start,end,constant:false,state:"ready"};
 if(units.size>1)result.state="mixed_units";else if(conflicts)result.state="conflict";else if(bases.size>1)result.state="mixed_dates";else if(distinctDates<2)result.state=distinctDates===1?"single_date":"no_history";else result.constant=validPoints.every(p=>p.value===validPoints[0].value);
 return result;
}
 root.PSDCalendarData=Object.freeze({BROWSER_REQUEST,readAccuracyArchive,retainedForecast,forecastAccuracy,formatForecastAccuracy,forecastYtdSummary,historyTrend,conditionalVersion,acceptUnchanged,boundedStore,rememberHistory,historyTTL,FEED_URL:"https://api-contabo.publicsentimentdash.com/functions/v1/economic-calendar-feed",normalizeRow,normalizeEnvelope,aiPrediction,experimentalAiPrediction,formatAiForecast,revisedActual,apiForecast,sameRows,pollDelay,rawRecord});
})(typeof window!=="undefined"?window:globalThis);

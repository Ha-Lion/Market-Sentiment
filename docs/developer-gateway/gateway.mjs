// Contabo/Cloudflare staging candidate. NOT an automatic deployment.
// Node >= 22, no external dependencies. No widget or API path is activated by this file.
import {createHash} from "node:crypto";
export const TERMS="2026-12-15";
const FIELDS=["psdid","name","country","unit","frequency","importance","category","day","scheduled_at","received_at","reference","previous","forecast","actual","revised_actual","event_id","status","ai_prediction","time_mode","relevant_assets"];
const iso=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const numeric=v=>v===null||(typeof v==="number"&&Number.isFinite(v))||(typeof v==="string"&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v));
const originValid=s=>{
 try{const u=new URL(s);return s===u.origin&&u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&s.length<=253&&/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(u.hostname);}catch{return false;}
};
function json(status,data,headers={}){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers}});}
function project(d,start,end,countries){
 if(d?.delivery_contract!=="psdid-compact-v3"||d.complete!==true||d.partial===true||d.provider_error||!Array.isArray(d.events)||d.events.length>20000)throw Error("Unverified feed");
 const rows=d.events.map(r=>{
  if(!r||typeof r!=="object"||Array.isArray(r)||!FIELDS.every(k=>Object.hasOwn(r,k))||Object.keys(r).length!==FIELDS.length||
   !/^[A-Z]{2}[0-9]{3,8}$/.test(r.psdid)||!/^[a-f0-9]{64}$/.test(r.event_id)||!/^[A-Z]{2}$/.test(r.country)||typeof r.name!=="string"||!r.name.trim()||
   !iso(r.day)||r.time_mode!==(r.scheduled_at===null?"date_only":"exact")||
   !["scheduled_at","received_at"].every(k=>r[k]===null||typeof r[k]==="string"&&/(?:Z|[+-]\d{2}:\d{2})$/.test(r[k])&&Number.isFinite(Date.parse(r[k])))||
   !["previous","forecast","actual","revised_actual","ai_prediction"].every(k=>numeric(r[k]))||
   !(r.relevant_assets===null||typeof r.relevant_assets==="string"||Array.isArray(r.relevant_assets)&&r.relevant_assets.every(a=>typeof a==="string"))||
   !["unit","frequency","importance","category","reference","status"].every(k=>r[k]===null||["string","number"].includes(typeof r[k])))throw Error("Unverified row");
  return Object.fromEntries(FIELDS.map(k=>[k,r[k]]));
 }).filter(r=>r.day>=start&&r.day<=end&&(!countries.length||countries.includes(r.country)));
 return rows;
}
// rpc(name,args) is a server-only, restricted credential adapter. feed(body) must
// be a dedicated authorized read-only feed, not a freely configurable URL.
export function createHandler({rpc,feed,apiAuthorized=false,widgetAuthorized=false,widgetRenderer=null,registrationGuard=null}){
 return async function handle(request){
  const u=new URL(request.url),path=u.pathname;
  try{
   if(path==="/developer-api/v1/events"){
    if(request.method!=="GET")return json(405,{error:"method_not_allowed"});
    if(!apiAuthorized)return json(503,{error:"service_disabled"});
    const start=u.searchParams.get("start"),end=u.searchParams.get("end"),countries=(u.searchParams.get("countries")||"").split(",").filter(Boolean);
    const offset=Number(u.searchParams.get("offset")??0),limit=Number(u.searchParams.get("limit")??250);
    if(!iso(start)||!iso(end)||start>end||(Date.parse(end)-Date.parse(start))/86400000>30||countries.length>50||countries.some(c=>!/^[A-Z]{2}$/.test(c))||!Number.isSafeInteger(offset)||offset<0||offset>20000||!Number.isSafeInteger(limit)||limit<1||limit>500||[...u.searchParams.keys()].some(k=>!["start","end","countries","offset","limit"].includes(k))||[...new Set(u.searchParams.keys())].some(k=>u.searchParams.getAll(k).length!==1))return json(400,{error:"invalid_query"});
    const auth=request.headers.get("authorization")||"";
    if(!/^Bearer psd_live_[0-9a-f]{64}$/.test(auth))return json(401,{error:"invalid_credentials"});
    const hash=createHash("sha256").update(auth.slice(7)).digest("hex");
    const gate=await rpc("psd_developer_consume_v2",{p_hash:hash});
    if(gate?.allowed!==true)return json(gate?.reason==="quota"?429:gate?.reason==="disabled"?503:401,{error:gate?.reason==="quota"?"quota_exceeded":gate?.reason==="disabled"?"service_disabled":"invalid_credentials"});
    const payload=await feed({start,end,countries,delivery_contract:"psdid-compact-v3"});
    const rows=project(payload,start,end,countries);
    return json(200,{contract:"psdid-compact-v3",attribution:"Public Sentiment Dash",source:"https://publicsentimentdash.com/economic-calendar.html",events:rows.slice(offset,offset+limit),total:rows.length,next_offset:offset+limit<rows.length?offset+limit:null,remaining_today:gate.remaining_today});
   }
   if(path==="/widget/register"){
    if(request.method!=="POST")return json(405,{error:"method_not_allowed"});
    // No registration until both the dedicated renderer and abuse protection
    // are independently configured and authorized.
    if(!widgetAuthorized||typeof widgetRenderer!=="function"||typeof registrationGuard!=="function")return json(503,{error:"service_disabled"});
    if(request.headers.get("origin")!=="https://publicsentimentdash.com"||!request.headers.get("content-type")?.startsWith("application/json"))return json(403,{error:"forbidden"});
    if(await registrationGuard(request)!==true)return json(429,{error:"rate_limited"});
    const body=await request.text();if(body.length>2048)return json(413,{error:"too_large"});
    const d=JSON.parse(body);
    if(!originValid(d?.origin)||d.accepted!==true||d.terms_version!==TERMS)return json(400,{error:"invalid_registration"});
    const out=await rpc("psd_developer_widget_register_v2",{p_origin:d.origin,p_terms:d.terms_version,p_accepted:true});
    if(out?.origin!==d.origin||!/^[a-f0-9-]{36}$/.test(out?.id??""))return json(503,{error:"registration_unconfirmed"});
    return json(201,{id:out.id,origin:out.origin});
   }
   if(path==="/widget/calendar.html"){
    if(request.method!=="GET")return json(405,{error:"method_not_allowed"});
    if(!widgetAuthorized||typeof widgetRenderer!=="function"||typeof registrationGuard!=="function")return json(503,{error:"service_disabled"});
    const id=u.searchParams.get("installation"),theme=u.searchParams.get("theme");
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id??"")||!["light","dark"].includes(theme))return json(400,{error:"invalid_installation"});
    const gate=await rpc("psd_developer_widget_load_v2",{p_id:id});
    if(gate?.allowed!==true||!originValid(gate.origin))return json(403,{error:"installation_disabled"});
    // Renderer must be the original Calendar with an isolated, authorized data
    // adapter and explicit action boundaries. Do not substitute a mock calendar.
    const markup=await widgetRenderer({id,theme,origin:gate.origin});
    if(typeof markup!=="string"||!markup.length)return json(503,{error:"renderer_unavailable"});
    return new Response(markup,{headers:{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"frame-ancestors "+gate.origin,"Cache-Control":"no-store","Referrer-Policy":"strict-origin-when-cross-origin","X-Content-Type-Options":"nosniff"}});
   }
   return json(404,{error:"not_found"});
  }catch{return json(503,{error:"service_unavailable"});}
 };
}

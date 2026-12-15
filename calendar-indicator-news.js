/* PSD Calendar indicator news: read-only candidate retrieval and conservative relevance. */
(function(root){
"use strict";
const DAY=86400000,MAX_RESULTS=5,MAX_CANDIDATES=40;
const codes=["EU","WW","AE","AF","AL","AM","AO","AR","AT","AU","AZ","BA","BD","BE","BF","BG","BH","BI","BJ","BN","BO","BR","BS","BT","BW","BY","BZ","CA","CD","CF","CG","CH","CI","CL","CM","CN","CO","CR","CU","CV","CY","CZ","DE","DJ","DK","DO","DZ","EC","EE","EG","ER","ES","ET","FI","FJ","FR","GA","GB","GE","GH","GM","GN","GQ","GR","GT","GW","GY","HK","HN","HR","HT","HU","ID","IE","IL","IN","IQ","IR","IS","IT","JM","JO","JP","KE","KG","KH","KR","KW","KZ","LA","LB","LK","LR","LT","LU","LV","LY","MA","MD","ME","MG","MK","ML","MM","MN","MR","MT","MU","MV","MW","MX","MY","MZ","NA","NE","NG","NI","NL","NO","NP","NZ","OM","PA","PE","PG","PH","PK","PL","PR","PS","PT","PY","QA","RO","RS","RU","RW","SA","SD","SE","SG","SI","SK","SL","SN","SO","SR","SV","SY","SZ","TD","TG","TH","TJ","TM","TN","TR","TT","TW","TZ","UA","UG","US","UY","UZ","VE","VN","YE","ZA","ZM","ZW"];
const aliases={
 US:["United States","American","U.S.","US","USA"],GB:["United Kingdom","British","Britain","Great Britain","U.K.","UK"],EU:["Eurozone","Euro Area","Euro Zone","European Monetary Union","ECB","European Central Bank"],
 IT:["Italy","Italian"],DE:["Germany","German"],FR:["France","French"],ES:["Spain","Spanish"],PT:["Portugal","Portuguese"],FI:["Finland","Finnish"],NL:["Netherlands","Dutch"],BE:["Belgium","Belgian"],AT:["Austria","Austrian"],IE:["Ireland","Irish"],GR:["Greece","Greek"],PL:["Poland","Polish"],RO:["Romania","Romanian"],HU:["Hungary","Hungarian"],CZ:["Czechia","Czech Republic","Czech"],SK:["Slovakia","Slovak"],SI:["Slovenia","Slovenian"],SE:["Sweden","Swedish"],NO:["Norway","Norwegian"],DK:["Denmark","Danish"],CH:["Switzerland","Swiss"],CA:["Canada","Canadian"],AU:["Australia","Australian"],NZ:["New Zealand"],JP:["Japan","Japanese"],CN:["China","Chinese"],HK:["Hong Kong"],KR:["South Korea","South Korean","Republic of Korea"],IN:["India","Indian"],BR:["Brazil","Brazilian"],MX:["Mexico","Mexican"],AR:["Argentina","Argentine","Argentinian"],CL:["Chile","Chilean"],CO:["Colombia","Colombian"],ZA:["South Africa","South African"],TR:["Turkey","Türkiye","Turkish"],RU:["Russia","Russian"],ID:["Indonesia","Indonesian"],MY:["Malaysia","Malaysian"],TH:["Thailand","Thai"],PH:["Philippines","Philippine","Filipino"],SG:["Singapore","Singaporean"],TW:["Taiwan","Taiwanese"],IL:["Israel","Israeli"],SA:["Saudi Arabia","Saudi"],AE:["United Arab Emirates","Emirati","UAE"],EG:["Egypt","Egyptian"],VN:["Vietnam","Vietnamese"],UA:["Ukraine","Ukrainian"],IS:["Iceland","Icelandic"],PE:["Peru","Peruvian"],BD:["Bangladesh","Bangladeshi"],PK:["Pakistan","Pakistani"],WW:["Global","Worldwide","World economy"]
};
const display=typeof Intl.DisplayNames==="function"?new Intl.DisplayNames(["en"],{type:"region"}):null;
const names=new Map(codes.map(code=>[code,[...new Set([...(aliases[code]||[]),...(code==="EU"||code==="WW"||!display?[]:[display.of(code)])])].filter(x=>typeof x==="string"&&x.length>2&&x!==code)]));
function norm(v){return String(v??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");}
function has(s,p){p=norm(p);return !!p&&(" "+s+" ").includes(" "+p+" ");}
function geo(title,code){
 if(code==="US"&&/\b(?:US|U\.S\.?|USA)\b/.test(title))return true;
 if(code==="GB"&&/\b(?:UK|U\.K\.?)\b/.test(title))return true;
 return (names.get(code)||[]).some(x=>norm(x).length>2&&has(norm(title),x));
}
const primary=code=>(names.get(code)||[])[0]||"";
const families=[
 ["HICP","harmonised index of consumer prices","harmonized index of consumer prices","harmonised consumer prices","harmonized consumer prices","harmonised inflation","harmonized inflation"],
 ["CPI","consumer price index","consumer prices","consumer price inflation"],
 ["PPI","producer price index","producer prices","producer price inflation"],
 ["WPI","wholesale price index","wholesale price inflation","wholesale prices"],
 ["GDP","gross domestic product"],["nonfarm payrolls","non farm payrolls","NFP","nonfarm employment"],
 ["unemployment rate","jobless rate"],["employment change","employment growth","job growth"],
 ["initial jobless claims","initial unemployment claims","new jobless claims"],
 ["continuing jobless claims","continuing unemployment claims"],
 ["industrial production","industrial output"],["manufacturing production","manufacturing output"],
 ["retail sales","retail turnover"],["wholesale trade","wholesale sales"],
 ["trade balance","balance of trade","trade deficit","trade surplus"],
 ["current account","current account balance","current account deficit","current account surplus"],
 ["manufacturing PMI","manufacturing purchasing managers index"],["services PMI","service sector PMI","services purchasing managers index"],["composite PMI","composite purchasing managers index"],
 ["consumer confidence","consumer sentiment"],["business confidence","business sentiment"],
 ["interest rate decision","policy rate decision","central bank rate decision","interest rate cut","interest rate hike","policy rate cut","policy rate hike"],
 ["building permits","construction permits"],["housing starts","new housing starts"],["existing home sales","existing house sales"],["new home sales","new house sales"],
 ["durable goods orders","durable goods"],["factory orders","manufacturing orders"],["average hourly earnings","hourly earnings"],["capacity utilization","capacity utilisation"],
 ["inflation rate","headline inflation"],["Tankan small manufacturing","small manufacturers Tankan","small manufacturing Tankan"],["Tankan large manufacturing","large manufacturers Tankan","large manufacturing Tankan"]
];
const qualifiers=[
 ["core",["core","excluding food and energy","ex food and energy","excluding energy and food"]],
 ["flash",["flash","preliminary","advance estimate","first estimate"]],
 ["final",["final","revised estimate","second estimate"]],
 ["food",["food"]],["energy",["energy"]]
];
function freq(v){
 const t=norm(v),out=new Set();
 for(const [key,phrases] of [["mom",["mom","m m","month on month","month over month","month to month"]],["yoy",["yoy","y y","year on year","year over year","year to year"]],["qoq",["qoq","q q","quarter on quarter","quarter over quarter","quarter to quarter"]],["wow",["wow","w w","week on week","week over week"]]])if(phrases.some(p=>has(t,p)))out.add(key);
 return out;
}
function stripFreq(v){return String(v??"").replace(/\(\s*(?:mom|yoy|qoq|wow|m\/m|y\/y|q\/q|w\/w)\s*\)/gi," ").replace(/\b(?:mom|yoy|qoq|wow|m\/m|y\/y|q\/q|w\/w|(?:month|year|quarter|week)[- ](?:on|over)[- ](?:month|year|quarter|week))\b/gi," ").replace(/\s+/g," ").trim();}
function day(v){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return NaN;const t=Date.parse(v+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===v?t:NaN;}
function stamp(v){if(typeof v!=="string"||!v.trim())return NaN;return /^\d{4}-\d{2}-\d{2}$/.test(v)?day(v):/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(v)&&Number.isFinite(day(v.slice(0,10)))?Date.parse(v):NaN;}
const generic=new Set(["the","of","and","index","rate","report","change","data","final","preliminary","monthly","annual","quarterly","speech","statement","release","growth","s","sa","nsa","adjusted","seasonally","unadjusted"]);
function context(e){
 const code=String(e?.country_code??e?.country??"").toUpperCase().replace(/^UK$/,"GB");
 const title=String(e?.event??e?.name??"").trim(),base=stripFreq(title),t=norm(base);
 const release=stamp(e?.scheduled_at??e?.native_day??e?.day??e?.date);
 if(!names.has(code)||!primary(code)||!title||!t||!Number.isFinite(release))return null;
 const candidates=families.map(f=>({f,n:Math.max(0,...f.filter(p=>has(t,p)).map(p=>norm(p).length))})).filter(x=>x.n).sort((a,b)=>b.n-a.n);
 const family=candidates[0]?.f,known=family||[base];
 if(!family&&t.split(" ").filter(x=>!generic.has(x)).length<2)return null;
 const wanted=freq(title);
 const qset=new Set(qualifiers.filter(([k,terms])=>terms.some(p=>has(t,p))).map(([k])=>k));
 // Core CPI's explanation "excluding food and energy" is not the food/energy subseries.
 if(qset.has("core")){qset.delete("food");qset.delete("energy");}
 const longest=family?[...family].filter(p=>has(t,p)).sort((a,b)=>norm(b).length-norm(a).length)[0]:null;
 let extras=[];
 if(longest){
  let rest=(" "+t+" ").replace(" "+norm(longest)+" "," ").trim();
  for(const [,terms] of qualifiers)for(const term of terms)rest=(" "+rest+" ").replace(" "+norm(term)+" "," ").trim();
  extras=rest.split(" ").filter(x=>x&&!generic.has(x));
 }
 return {code,title,base,known,wanted,qset,extras,release,reference:String(e?.reference??"")};
}
function queryPlan(ctx){
 if(!ctx)return [];
 const country=primary(ctx.code),alt=(names.get(ctx.code)||[]).find(x=>x!==country&&norm(x).length>3),family=ctx.known[0],expanded=ctx.known.find(x=>x!==family);
 return [...new Map([country+" "+ctx.base,alt&&alt+" "+family,expanded&&country+" "+expanded,family].filter(Boolean).map(x=>[norm(x),x])).values()].slice(0,4);
}
function link(v){
 try{const u=new URL(String(v??""));if(!["https:","http:"].includes(u.protocol)||!u.hostname||u.username||u.password)return null;const href=u.href;u.hash="";for(const k of [...u.searchParams.keys()])if(/^utm_/i.test(k)||/^(fbclid|gclid|mc_cid|mc_eid)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();u.hostname=u.hostname.replace(/^www\./i,"");u.protocol="https:";u.pathname=u.pathname.replace(/\/+$/,"")||"/";return {href,key:u.href};}catch{return null;}
}
function referenceConflict(title,reference){
 const r=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(reference);if(!r)return false;
 const months="january february march april may june july august september october november december".split(" ");
 const matches=[...norm(title).matchAll(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(20\d{2})\b/g)];
 return matches.length>0&&!matches.some(m=>Number(r[2])===months.findIndex(x=>x.startsWith(m[1]))+1&&r[1]===m[2]);
}
function rank(ctx,item,now){
 if(!ctx||!item||typeof item.title!=="string"||!item.title.trim())return null;
 const url=link(item.url),pub=stamp(item.published_at),title=item.title.trim(),t=norm(title);
 if(!url||!Number.isFinite(pub)||pub>now||pub<ctx.release-14*DAY||pub>ctx.release+7*DAY)return null;
 if(!geo(title,ctx.code)||!ctx.known.some(p=>has(t,p)))return null;
 // A cross-country headline does not prove which country's specific release it describes.
 if(codes.some(code=>code!==ctx.code&&code!=="WW"&&geo(title,code)))return null;
 if(ctx.extras.some(word=>!has(t,word)))return null;
 const present=new Set(qualifiers.filter(([k,terms])=>terms.some(p=>has(t,p))).map(([k])=>k));
 if(present.has("core")){present.delete("food");present.delete("energy");}
 for(const key of ["core","flash","final","food","energy"])if(ctx.qset.has(key)!==present.has(key))return null;
 if(ctx.known===families[1]&&families[0].some(p=>has(t,p)))return null;
 if(referenceConflict(title,ctx.reference))return null;
 const found=freq(title);
 if(ctx.wanted.size&&[...found].some(x=>!ctx.wanted.has(x)))return null;
 const direct=!ctx.wanted.size||[...ctx.wanted].every(x=>found.has(x));
 const proximity=Math.max(0,15-Math.abs(pub-ctx.release)/DAY);
 return {title,url:url.href,urlKey:url.key,titleKey:t,source:String(item.canonical_source??item.source??""),published_at:item.published_at,pub,direct,score:70+proximity+(direct?10:0)};
}
function similar(a,b){
 if(a===b)return true;
 const x=new Set(a.split(" ")),y=new Set(b.split(" "));if(Math.min(x.size,y.size)<5)return false;
 const overlap=[...x].filter(v=>y.has(v)).length;return overlap/(x.size+y.size-overlap)>=0.85;
}
function select(ctx,items,now=Date.now()){
 const ranked=(Array.isArray(items)?items:[]).map(x=>rank(ctx,x,now)).filter(Boolean).sort((a,b)=>Number(b.direct)-Number(a.direct)||b.score-a.score||b.pub-a.pub||a.title.localeCompare(b.title)||a.urlKey.localeCompare(b.urlKey));
 const selected=[];
 for(const item of ranked){if(selected.some(x=>x.urlKey===item.urlKey||similar(x.titleKey,item.titleKey)))continue;selected.push(item);if(selected.length===MAX_RESULTS)break;}
 return {direct:selected.filter(x=>x.direct),context:selected.filter(x=>!x.direct)};
}
async function search(ctx,invoke,signal,now=Date.now()){
 const queries=queryPlan(ctx),items=[];let failures=0,successes=0;
 for(let i=0;i<queries.length;i+=2){
  if(signal?.aborted)throw Error("News request cancelled");
  const batch=await Promise.allSettled(queries.slice(i,i+2).map(q=>Promise.resolve().then(()=>invoke({action:"news",query:q,limit:MAX_CANDIDATES,offset:0},signal))));
  for(const result of batch){if(result.status==="fulfilled"&&Array.isArray(result.value)){successes++;items.push(...result.value.slice(0,MAX_CANDIDATES));}else failures++;}
  if(signal?.aborted)throw Error("News request cancelled");
  if(select(ctx,items,now).direct.length>=MAX_RESULTS)break;
 }
 if(queries.length&&!successes)throw Error("News archive unavailable");
 return {...select(ctx,items,now),partial:failures>0};
}
root.PSDCalendarNews=Object.freeze({context,queryPlan,select,search});
})(typeof window!=="undefined"?window:globalThis);

/* PSD Calendar indicator news: read-only candidate retrieval and conservative relevance. */
(function(root){
"use strict";
const DAY=86400000,MAX_RESULTS=5,MAX_CANDIDATES=40;
const codes=["EU","WW","AE","AF","AL","AM","AO","AR","AT","AU","AZ","BA","BD","BE","BF","BG","BH","BI","BJ","BN","BO","BR","BS","BT","BW","BY","BZ","CA","CD","CF","CG","CH","CI","CL","CM","CN","CO","CR","CU","CV","CY","CZ","DE","DJ","DK","DO","DZ","EC","EE","EG","ER","ES","ET","FI","FJ","FR","GA","GB","GE","GH","GM","GN","GQ","GR","GT","GW","GY","HK","HN","HR","HT","HU","ID","IE","IL","IN","IQ","IR","IS","IT","JM","JO","JP","KE","KG","KH","KR","KW","KZ","LA","LB","LK","LR","LT","LU","LV","LY","MA","MD","ME","MG","MK","ML","MM","MN","MR","MT","MU","MV","MW","MX","MY","MZ","NA","NE","NG","NI","NL","NO","NP","NZ","OM","PA","PE","PG","PH","PK","PL","PR","PS","PT","PY","QA","RO","RS","RU","RW","SA","SD","SE","SG","SI","SK","SL","SN","SO","SR","SV","SY","SZ","TD","TG","TH","TJ","TM","TN","TR","TT","TW","TZ","UA","UG","US","UY","UZ","VE","VN","YE","ZA","ZM","ZW"];
const aliases={
 US:["United States","American","U.S.","US","USA"],GB:["United Kingdom","British","Britain","Great Britain","U.K.","UK"],EU:["Eurozone","Euro Area","Euro Zone","European Monetary Union","ECB","European Central Bank"],
 IT:["Italy","Italian"],DE:["Germany","German"],FR:["France","French"],ES:["Spain","Spanish"],PT:["Portugal","Portuguese"],FI:["Finland","Finnish"],NL:["Netherlands","Dutch"],BE:["Belgium","Belgian"],AT:["Austria","Austrian"],IE:["Ireland","Irish"],GR:["Greece","Greek"],PL:["Poland","Polish"],RO:["Romania","Romanian"],HU:["Hungary","Hungarian"],CZ:["Czechia","Czech Republic","Czech"],SK:["Slovakia","Slovak"],SI:["Slovenia","Slovenian"],SE:["Sweden","Swedish"],NO:["Norway","Norwegian"],DK:["Denmark","Danish"],CH:["Switzerland","Swiss"],CA:["Canada","Canadian"],AU:["Australia","Australian"],NZ:["New Zealand"],JP:["Japan","Japanese"],CN:["China","Chinese"],HK:["Hong Kong"],KR:["South Korea","South Korean","Republic of Korea"],IN:["India","Indian"],BR:["Brazil","Brazilian"],MX:["Mexico","Mexican"],AR:["Argentina","Argentine","Argentinian"],CL:["Chile","Chilean"],CO:["Colombia","Colombian"],ZA:["South Africa","South African"],TR:["Turkey","Türkiye","Turkish"],RU:["Russia","Russian"],ID:["Indonesia","Indonesian"],MY:["Malaysia","Malaysian"],TH:["Thailand","Thai"],PH:["Philippines","Philippine","Filipino"],SG:["Singapore","Singaporean"],TW:["Taiwan","Taiwanese"],IL:["Israel","Israeli"],SA:["Saudi Arabia","Saudi"],AE:["United Arab Emirates","Emirati","UAE"],EG:["Egypt","Egyptian"],VN:["Vietnam","Vietnamese"],UA:["Ukraine","Ukrainian"],IS:["Iceland","Icelandic"],PE:["Peru","Peruvian"],BD:["Bangladesh","Bangladeshi"],PK:["Pakistan","Pakistani"],WW:["Global","Worldwide","World economy"]
};
// Country/issuer aliases from the active Contabo PSDID registry. Currency pairs,
// market tags and publication country are never geographic evidence.
const issuerAliases={
 US:["Federal Reserve","FOMC"],GB:["Bank of England","BoE"],JP:["Bank of Japan","BoJ"],CA:["Bank of Canada","BoC"],AU:["Reserve Bank of Australia","RBA"],NZ:["Reserve Bank of New Zealand","RBNZ"],CH:["Swiss National Bank","SNB"],CN:["People's Bank of China","PBOC"],BR:["Banco Central do Brasil","BCB"],MX:["Bank of Mexico","Banxico"],IN:["Reserve Bank of India","RBI"],DE:["Bundesbank"],FR:["Banque de France"],IT:["Bank of Italy","Banca d'Italia"],ES:["Banco de España"],SE:["Riksbank"],CZ:["Czech National Bank","CNB"],KR:["Bank of Korea","BOK"],PL:["National Bank of Poland"],ID:["Bank Indonesia"],NO:["Norges Bank"],RU:["Bank of Russia"],SG:["Monetary Authority of Singapore"],MY:["Bank Negara Malaysia"],TH:["Bank of Thailand"],HU:["Magyar Nemzeti Bank"],PH:["Bangko Sentral ng Pilipinas"],HK:["Hong Kong Monetary Authority","HKMA"],IL:["Bank of Israel"],SA:["Saudi Central Bank"],ZA:["South African Reserve Bank","SARB"],TR:["Central Bank of the Republic of Turkey","CBRT"]
};
const extraAliases={BG:["Bulgarian"],BH:["Bahraini"],BW:["Botswanan"],EE:["Estonian"],GE:["Georgian"],KE:["Kenyan"],KW:["Kuwaiti"],KZ:["Kazakh"],LK:["Sri Lankan"],LT:["Lithuanian"],LV:["Latvian"],MU:["Mauritian"],MW:["Malawian"],MZ:["Mozambican"],NA:["Namibian"],NG:["Nigerian"],OM:["Omani"],QA:["Qatari"],RS:["Serbian"],RW:["Rwandan"],UG:["Ugandan"],ZM:["Zambian"],AO:["Angolan"],WW:["world economy","global economy","worldwide economic"]};
for(const [code,values] of Object.entries(extraAliases))aliases[code]=[...(aliases[code]||[]),...values];
const display=typeof Intl.DisplayNames==="function"?new Intl.DisplayNames(["en"],{type:"region"}):null;
const names=new Map(codes.map(code=>[code,[...new Set([...(aliases[code]||[]),...(issuerAliases[code]||[]),...(code==="EU"||code==="WW"||!display?[]:[display.of(code)])])].filter(x=>typeof x==="string"&&x.length>2&&x!==code)]));
function norm(v){return String(v??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");}
function has(s,p){p=norm(p);return !!p&&(" "+s+" ").includes(" "+p+" ");}
function geo(title,code){
 title=String(title).replace(/\bNew Mexico\b|\bDawn French\b|\b(?:Atlanta|Savannah),?\s+Georgia\b|\bGeorgia state\b/gi," ");
 if(code==="US"&&/\b(?:US|U\.S\.?|USA)\b/.test(title))return true;
 if(code==="GB"&&/\b(?:UK|U\.K\.?)\b/.test(title))return true;
 return (names.get(code)||[]).some(x=>norm(x).length>2&&has(norm(title),x));
}
const primary=code=>(names.get(code)||[])[0]||"";
const families=[
 ["HICP","harmonised index of consumer prices","harmonized index of consumer prices","harmonised consumer prices","harmonized consumer prices","harmonised inflation","harmonized inflation"],
 ["CPI","consumer price index","consumer prices","consumer price inflation","headline inflation"],
 ["PPI","producer price index","producer prices","producer price inflation"],
 ["WPI","wholesale price index","wholesale price inflation","wholesale prices"],
 ["GDP","gross domestic product"],["nonfarm payrolls","nonfarm payroll","non farm payrolls","non farm payroll","NFP","nonfarm employment"],
 ["unemployment rate","jobless rate"],["employment change","employment growth","job growth"],
 ["initial jobless claims","initial unemployment claims","new jobless claims"],
 ["continuing jobless claims","continuing unemployment claims"],
 ["industrial production","industrial output"],["manufacturing production","manufacturing output"],
 ["retail sales","retail sale","retail turnover"],["wholesale trade","wholesale sales","wholesale sale"],
 ["trade balance","balance of trade","trade deficit","trade surplus"],
 ["current account","current account balance","current account deficit","current account surplus"],
 ["manufacturing PMI","manufacturing purchasing managers index"],["services PMI","service sector PMI","services purchasing managers index"],["composite PMI","composite purchasing managers index"],
 ["consumer confidence","consumer sentiment"],["business confidence","business sentiment"],
 ["interest rate decision","policy rate decision","central bank rate decision","rate decision","bank rate","benchmark rate","benchmark interest rate","policy rate","interest rate cut","interest rate hike","policy rate cut","policy rate hike","interest rate","interest rates"],
 ["building permits","construction permits"],["housing starts","new housing starts"],["existing home sales","existing house sales"],["new home sales","new house sales"],
 ["durable goods orders","durable goods"],["factory orders","manufacturing orders"],["average hourly earnings","hourly earnings"],["capacity utilization","capacity utilisation"],
 ["inflation rate","headline inflation","inflation"],["Tankan small manufacturing","Tankan small manufacturers index","Tankan small manufacturing index","small manufacturers Tankan","small manufacturing Tankan"],["Tankan large manufacturing","Tankan large manufacturers index","Tankan large manufacturing index","Tankan big manufacturers index","large manufacturers Tankan","large manufacturing Tankan"],
 ["exports","export shipments","export"],["imports","import shipments","import"],["FDI","foreign direct investment"],["RPI","retail price index"],["CPIH","consumer prices index including owner occupiers housing costs"],["CPIF","consumer price index with fixed interest rate"],["IPPI","industrial product price index"],["RMPI","raw materials price index"],["GNP","gross national product"],["FPI","food price index"],["Redbook","Redbook retail sales"]
];
const qualifiers=[
 ["core",["core","excluding food and energy","ex food and energy","excluding energy and food"]],
 ["flash",["flash","preliminary","advance estimate","first estimate"]],
 ["final",["final","revised estimate","second estimate"]],
 ["food",["food"]],["energy",["energy"]],["nsa",["nsa","n s a","not seasonally adjusted","unadjusted"]],["sa",["sa","s a","seasonally adjusted"]]
];
function qualifierFlags(t){
 const set=new Set(qualifiers.filter(([k,terms])=>terms.some(p=>has(t,p))).map(([k])=>k));
 if(set.has("core")){set.delete("food");set.delete("energy");}
 if(set.has("nsa"))set.delete("sa");
 return set;
}
function freq(v){
 const t=norm(v),out=new Set();
 for(const [key,phrases] of [["mom",["mom","m m","m o m","month on month","month over month","month to month"]],["yoy",["yoy","y y","y o y","year on year","year over year","year to year"]],["qoq",["qoq","q q","q o q","quarter on quarter","quarter over quarter","quarter to quarter"]],["wow",["wow","w w","week on week","week over week"]]])if(phrases.some(p=>has(t,p)))out.add(key);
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
 const qset=qualifierFlags(t);
 // Core CPI's explanation "excluding food and energy" is not the food/energy subseries.
 if(qset.has("core")){qset.delete("food");qset.delete("energy");}
 const longest=family?[...family].filter(p=>has(t,p)).sort((a,b)=>norm(b).length-norm(a).length)[0]:null;
 let extras=[];
 if(longest){
  let rest=(" "+t+" ").replace(" "+norm(longest)+" "," ").trim();
  for(const [,terms] of qualifiers)for(const term of terms)rest=(" "+rest+" ").replace(" "+norm(term)+" "," ").trim();
  // The issuer is already validated by country, and is not an indicator subtype.
  if(family[0]==="interest rate decision"){
   for(const name of (names.get(code)||[]))rest=(" "+rest+" ").replace(" "+norm(name)+" "," ").trim();
  }
  extras=rest.split(" ").filter(x=>x&&!generic.has(x)&&x!=="headline");
 }
 return {code,title,base,known,wanted,qset,extras,release,reference:String(e?.reference??"")};
}
function topicTerms(ctx){
 const key=ctx.known[0];
 if(["CPI","HICP","inflation rate","CPIH","CPIF","RPI"].includes(key))return ["inflation","CPI","HICP","consumer prices","consumer price index","harmonized inflation","harmonised inflation"];
 if(key.startsWith("Tankan"))return ["Tankan"];
 return ctx.known;
}
function queryPlan(ctx){
 if(!ctx)return [];
 const country=primary(ctx.code),all=names.get(ctx.code)||[];
 const alt=all.find(x=>x!==country&&norm(x).length>3);
 const issuer=(issuerAliases[ctx.code]||[])[1]||(issuerAliases[ctx.code]||[])[0];
 const family=ctx.known[0],terms=topicTerms(ctx);
 const unique=xs=>[...new Set(xs.filter(Boolean))];
 // Plain country + topic queries work with the existing archive search. Never
 // require every qualifier in the search string; validate qualifiers after retrieval.
 const primaryTerm=family.startsWith("Tankan")?"Tankan":family==="interest rate decision"?"rate":family;
 const alternative=terms.find(x=>x!==primaryTerm)||ctx.known[1]||primaryTerm;
 const group=unique([country,alt,issuer,ctx.code==="GB"?"UK":ctx.code==="US"?"US":null]);
 const broad=group.slice(0,5).flatMap(g=>terms.slice(0,3).map(n=>g+" "+n)).join(" OR ");
 return unique([country+" "+primaryTerm,alt&&alt+" "+primaryTerm,country+" "+alternative,issuer?issuer+" "+primaryTerm:broad]).slice(0,4);
}
function link(v){
 try{const u=new URL(String(v??""));if(!["https:","http:"].includes(u.protocol)||!u.hostname||u.username||u.password)return null;const href=u.href;u.hash="";for(const k of [...u.searchParams.keys()])if(/^utm_/i.test(k)||/^(fbclid|gclid|mc_cid|mc_eid)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();u.hostname=u.hostname.replace(/^www\./i,"");u.protocol="https:";u.pathname=u.pathname.replace(/\/+$/,"")||"/";return {href,key:u.href};}catch{return null;}
}
const MONTHS="january february march april may june july august september october november december".split(" ");
function referenceConflict(title,reference){
 const ref=String(reference||"").trim();
 const month=/^(20\d{2})-(0[1-9]|1[0-2])(?:$|[-T])/.exec(ref);
 const quarter=/^(20\d{2})[- ]?Q([1-4])$/i.exec(ref)||(()=>{const q=/^Q([1-4])\s+(20\d{2})$/i.exec(ref);return q?[q[0],q[2],q[1]]:null;})();
 // Comparisons to earlier periods must not be mistaken for the reported period.
 const head=String(title).split(/\b(?:vs\.?|versus|compared (?:with|to)|from)\b/i)[0];
 const normalized=norm(head);
 const matches=[...normalized.matchAll(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b(?:\s+(20\d{2}))?/g)].filter(m=>m[1]!=="may"||m[2]||/\bMay\b/.test(head));
 const monthNo=m=>MONTHS.findIndex(x=>x.startsWith(m[1]))+1;
 if(month&&matches.length&&!matches.some(m=>monthNo(m)===Number(month[2])&&(!m[2]||m[2]===month[1])))return true;
 if(quarter){
  const qs=[...normalized.matchAll(/\bq([1-4])(?:\s+(20\d{2}))?\b|\b(20\d{2})\s*q([1-4])\b/g)];
  if(qs.length&&!qs.some(q=>Number(q[1]||q[4])===Number(quarter[2])&&(!(q[2]||q[3])||(q[2]||q[3])===quarter[1])))return true;
  if(has(normalized,"tankan")&&matches.length&&!matches.some(m=>Math.ceil(monthNo(m)/3)===Number(quarter[2])&&(!m[2]||m[2]===quarter[1])))return true;
 }
 return false;
}
const MARKET=/\b(?:price forecast|stock market today|market outlook|weekly outlook|trading outlook|futures edge|technical analysis|price target|technical indicator)\b/i;
const PREVIEW=/\b(?:what to expect|expected to|ahead of|focus turns to|focus on|next week|looming|approaches|predicted to|predicts|set to|will the|could|preview|brace for|before|awaits?|upcoming)\b/i;
const RATE_ACTION=/\b(?:holds?|held|keeps?|kept|raises?|raised|hikes?|hiked|cuts?|cut|lowers?|lowered|unchanged|maintains?|maintained|leaves?|left)\b/i;
const RATE_OTHER=/\b(?:bank interest rate statistics|mortgage rates?|deposit rates?|lending rates?|credit card|interest rate cap|interest rates pressure)\b/i;
const REACTION=/\b(?:eur\/usd|usd\/jpy|usd\/cad|gbp\/usd|aud\/usd|dxy|gold|silver|stocks|yen|euro|pound|dollar|greenback|bitcoin|futures)\b/i;
const hints={"CPI":["CPI / Inflation","Inflation / Real Yields"],"PPI":["PPI"],"GDP":["US GDP / Growth"],"nonfarm payrolls":["Jobs / NFP"],"interest rate decision":["Fed / FOMC"]};
function rank(ctx,item,now){
 if(!ctx||!item||typeof item.title!=="string"||!item.title.trim())return null;
 const url=link(item.url),pub=stamp(item.published_at),title=item.title.trim(),t=norm(title);
 if(!url||!Number.isFinite(pub)||pub>now||pub<ctx.release-14*DAY||pub>ctx.release+7*DAY)return null;
 // Mandatory country match BEFORE testing indicator, never infer country from tags.
 if(!geo(title,ctx.code))return null;
 if(!ctx.known.some(p=>has(t,p)))return null;
 if(MARKET.test(title)||PREVIEW.test(title))return null;
 const rate=ctx.known[0]==="interest rate decision";
 if(rate&&(RATE_OTHER.test(title)||!RATE_ACTION.test(title)))return null;
 if(ctx.known[0]==="nonfarm payrolls"&&/\b(?:ADP|private payrolls?|private nonfarm)\b/i.test(title))return null;
 // Market reaction is not the primary release. Allow a rate decision result
 // when the action precedes market commentary ("holds at ... CHF ...").
 const reaction=REACTION.exec(title);
 if(reaction&&(!rate||RATE_ACTION.exec(title)?.index>=reaction.index))return null;
 // A cross-country headline does not prove which country's specific release it describes.
 if(codes.some(code=>code!==ctx.code&&code!=="WW"&&geo(title,code)))return null;
 if(ctx.extras.some(word=>!has(t,word)))return null;
 const present=qualifierFlags(t);
 if(present.has("core")){present.delete("food");present.delete("energy");}
 for(const key of ["core","flash","final","food","energy"])if(ctx.qset.has(key)!==present.has(key))return null;
 for(const key of ["sa","nsa"])if(present.has(key)&&!ctx.qset.has(key))return null;
 if((ctx.known===families[1]||ctx.known[0]==="inflation rate")&&families[0].some(p=>has(t,p)))return null;
 if(referenceConflict(title,ctx.reference))return null;
 const found=freq(title);
 if(ctx.wanted.size&&[...found].some(x=>!ctx.wanted.has(x)))return null;
 const direct=(!ctx.wanted.size||[...ctx.wanted].every(x=>found.has(x)))&&["sa","nsa"].every(k=>!ctx.qset.has(k)||present.has(k));
 const proximity=Math.max(0,15-Math.abs(pub-ctx.release)/DAY);
 // Contabo's existing classification is a small ranking hint, not evidence
 // of geography or an exact release identity.
 const instruments=Array.isArray(item.instruments)?item.instruments:[];
 const tagged=(hints[ctx.known[0]]||[]).some(x=>instruments.includes(x));
 const score=Number(item.relevance_score);
 const quality=Number.isFinite(score)?Math.max(0,Math.min(10,score))/10:0;
 return {title,url:url.href,urlKey:url.key,titleKey:t,source:String(item.canonical_source??item.source??""),published_at:item.published_at,pub,direct,score:70+proximity+(direct?10:0)+(tagged?0.5:0)+quality};
}
function similar(a,b){
 if(a===b)return true;
 const x=new Set(a.split(" ")),y=new Set(b.split(" "));if(Math.min(x.size,y.size)<5)return false;
 const overlap=[...x].filter(v=>y.has(v)).length;return overlap/(x.size+y.size-overlap)>=0.85;
}
// Separate context is never called an exact indicator release. It must still
// have a verified country in the headline, and cannot be unrelated trading filler.
const ECONOMIC=/\b(?:inflation|consumer prices?|producer prices?|CPI|HICP|PPI|GDP|gross domestic product|unemployment|jobless|payrolls?|employment|PMI|retail sales?|industrial (?:output|production)|manufacturing (?:output|production)|trade balance|trade deficit|trade surplus|exports|imports|interest rate decision|policy rate|economic growth|economy|economic outlook|Tankan|business confidence|consumer confidence)\b/i;
const MARKET_CONTEXT=/\b(?:price forecast|stock market today|market outlook|weekly outlook|trading outlook|futures edge|technical analysis|price target|technical indicator|focus turns to|focus on|traders|market wrap|crypto week ahead)\b/i;
function relatedRank(ctx,item,now,countryOnly=false){
 if(!ctx||!item||typeof item.title!=="string")return null;
 const title=item.title.trim(),text=norm(title),url=link(item.url),pub=stamp(item.published_at);
 if(!url||!Number.isFinite(pub)||pub>now||pub<ctx.release-14*DAY||pub>ctx.release+7*DAY)return null;
 if(!geo(title,ctx.code)||codes.some(c=>c!==ctx.code&&c!=="WW"&&geo(title,c)))return null;
 if(MARKET_CONTEXT.test(title))return null;
 const rate=ctx.known[0]==="interest rate decision";
 if(rate&&RATE_OTHER.test(title))return null;
 const reaction=REACTION.exec(title);
 // A headline whose main subject is a traded asset is not country economic news.
 if(reaction&&reaction.index<Math.min(...[...(names.get(ctx.code)||[])].map(g=>title.toLowerCase().indexOf(g.toLowerCase())).filter(i=>i>=0),Infinity)&&(!rate||!RATE_ACTION.test(title)))return null;
 const topic=topicTerms(ctx).some(p=>has(text,p));
 if(referenceConflict(title,ctx.reference)&&topic)return null;
 if(countryOnly){
   if(topic||!Array.isArray(item.markets)||!item.markets.includes("macro")||!ECONOMIC.test(title))return null;
 }else if(!topic)return null;
 const proximity=Math.max(0,15-Math.abs(pub-ctx.release)/DAY);
 const relevance=Number(item.relevance_score);
 return {title,url:url.href,urlKey:url.key,titleKey:text,source:String(item.canonical_source??item.source??""),published_at:item.published_at,pub,direct:false,score:proximity+(Number.isFinite(relevance)?Math.min(10,Math.max(0,relevance))/10:0)};
}
function select(ctx,items,now=Date.now()){
 const ranked=(Array.isArray(items)?items:[]).map(x=>rank(ctx,x,now)).filter(Boolean).sort((a,b)=>Number(b.direct)-Number(a.direct)||b.score-a.score||b.pub-a.pub||a.title.localeCompare(b.title)||a.urlKey.localeCompare(b.urlKey));
 const selected=[];
 for(const item of ranked){if(selected.some(x=>x.urlKey===item.urlKey||similar(x.titleKey,item.titleKey)))continue;selected.push(item);if(selected.length===MAX_RESULTS)break;}
 const direct=selected.filter(x=>x.direct),context=selected.filter(x=>!x.direct);
 const collect=(countryOnly,limit)=>{
  const candidates=(Array.isArray(items)?items:[]).map(x=>relatedRank(ctx,x,now,countryOnly)).filter(Boolean).sort((a,b)=>b.score-a.score||b.pub-a.pub||a.title.localeCompare(b.title));
  const out=[];
  for(const item of candidates){if(selected.some(x=>x.urlKey===item.urlKey||similar(x.titleKey,item.titleKey)))continue;selected.push(item);out.push(item);if(out.length>=limit)break;}
  return out;
 };
 const related=selected.length<MAX_RESULTS?collect(false,MAX_RESULTS-selected.length):[];
 const country=direct.length+context.length+related.length===0?collect(true,3):[];
 return {direct,context,related,country};
}
async function search(ctx,invoke,signal,now=Date.now()){
 const queries=queryPlan(ctx),items=[];let failures=0,successes=0;
 for(let i=0;i<queries.length;i+=2){
  if(signal?.aborted)throw Error("News request cancelled");
  const batch=await Promise.allSettled(queries.slice(i,i+2).map(q=>Promise.resolve().then(()=>invoke({action:"news",query:q,market:"all",instrument:"all",source:"all",limit:MAX_CANDIDATES,offset:0},signal))));
  for(const result of batch){if(result.status==="fulfilled"&&Array.isArray(result.value)){successes++;items.push(...result.value.slice(0,MAX_CANDIDATES));}else failures++;}
  if(signal?.aborted)throw Error("News request cancelled");
  if(select(ctx,items,now).direct.length>=MAX_RESULTS)break;
 }
 if(queries.length&&!successes)throw Error("News archive unavailable");
 let result=select(ctx,items,now);
 if(!result.direct.length&&!result.context.length&&!result.related.length){
  // Only after the specific topic searches fail: separately labeled same-country macro news.
  const country=primary(ctx.code),alt=(names.get(ctx.code)||[]).find(x=>x!==country&&norm(x).length>3);
  const fallback=[...new Set([country,alt].filter(Boolean))];
  const batch=await Promise.allSettled(fallback.map(query=>Promise.resolve().then(()=>invoke({action:"news",query,market:"macro",instrument:"all",source:"all",limit:MAX_CANDIDATES,offset:0},signal))));
  for(const r of batch){if(r.status==="fulfilled"&&Array.isArray(r.value))items.push(...r.value.slice(0,MAX_CANDIDATES));else failures++;}
  if(signal?.aborted)throw Error("News request cancelled");
  result=select(ctx,items,now);
 }
 return {...result,partial:failures>0};
}
root.PSDCalendarNews=Object.freeze({context,queryPlan,select,search});
})(typeof window!=="undefined"?window:globalThis);

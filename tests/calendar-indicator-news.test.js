"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."),source=fs.readFileSync(path.join(root,"calendar-indicator-news.js"),"utf8"),html=fs.readFileSync(path.join(root,"economic-calendar.html"),"utf8");
const C=new Function("window",source+";return window.PSDCalendarNews;")({});
const now=Date.parse("2026-12-16T12:00:00Z");
const event=(country_code="IT",name="HICP (MoM)",extra={})=>({country_code,event:name,scheduled_at:"2026-12-15T09:00:00Z",reference:"2026-11",...extra});
const a=(title,i=1,extra={})=>({title,url:"https://example.test/"+i,published_at:"2026-12-14T10:00:00Z",canonical_source:"Fixture",...extra});
const select=(e,rows)=>C.select(C.context(e),rows,now);
const accepted=(e,title)=>{const x=select(e,[a(title)]);return x.direct.length+x.context.length;};
let count=0;
function test(name,fn){fn();count++;console.log("PASS",name);}
test("All five screenshot headlines rejected for Italy HICP MoM",()=>{
 const titles=["EUR/USD Price Forecast: Shrugs off weak Eurozone HICP data to extend recovery","EUR/USD Price Forecast: Soft Eurozone HICP data fails to halt recovery","EUR/USD Price Forecast: Extends recovery despite soft Eurozone HICP data","Euro steadies below 1.0900 as traders await Eurozone HICP inflation data","The role of refining costs and margins in HICP energy inflation"];
 const x=select(event(),titles.map((t,i)=>a(t,i)));assert.equal(x.direct.length+x.context.length,0);
});
test("Country and indicator both mandatory; valid Italy article survives",()=>{
 assert.equal(accepted(event(),"Italy HICP rises month on month"),1);
 assert.equal(accepted(event(),"Italian harmonized index of consumer prices rises"),1);
 for(const t of ["Eurozone HICP rises month on month","Germany HICP rises","Italy bond yields rise","Italy CPI rises","HICP rises","IT HICP rises","Italy and Germany HICP rise","Italy HICP energy inflation falls"])assert.equal(accepted(event(),t),0,t);
});
test("Frequency conflicts rejected; unknown frequency separated",()=>{
 const x=select(event(),[a("Italy HICP rises year over year",1),a("Italy HICP rises MoM",2),a("Italian harmonised inflation falls",3),a("Italy HICP rises MoM and YoY",4)]);
 assert.equal(x.direct.length,1);assert.equal(x.context.length,1);
 assert.equal(accepted(event("US","GDP (QoQ)"),"US GDP rises year on year"),0);
 assert.equal(accepted(event("US","GDP (QoQ)"),"US GDP rises quarter over quarter"),1);
});
test("Distinct indicators and subseries",()=>{
 for(const [code,name,yes,no] of [
 ["US","Core CPI (MoM)","US core CPI rises MoM","US CPI rises MoM"],
 ["US","CPI (MoM)","US consumer price index rises MoM","US core CPI rises MoM"],
 ["US","PPI (MoM)","US producer prices rise MoM","US CPI rises MoM"],
 ["US","PPI Final (MoM)","US final PPI rises MoM","US flash PPI rises MoM"],
 ["IN","WPI Food (YoY)","Indian WPI food rises YoY","India WPI rises YoY"],
 ["DE","Industrial Production (MoM)","German industrial output rises MoM","German manufacturing production rises MoM"],
 ["GB","Manufacturing PMI","British manufacturing PMI rises","British services PMI rises"],
 ["JP","Tankan Small Manufacturing","Japan Tankan small manufacturing rises","Japan Tankan large manufacturing rises"],
 ["CA","Wholesale Trade (MoM)","Canadian wholesale sales rise MoM","Canadian retail sales rise MoM"],
 ["PL","Balance of Trade","Polish trade balance improves","Polish current account improves"]
 ]){assert.equal(accepted(event(code,name),yes),1,yes);assert.equal(accepted(event(code,name),no),0,no);}
});
test("Country aliases, regions and ambiguous raw country codes",()=>{
 for(const [code,name,title] of [["UK","CPI","British CPI rises"],["EU","HICP","Eurozone HICP rises"],["FI","Inflation Rate","Finnish inflation rate slows"],["BR","Retail Sales","Brazilian retail sales rise"],["AU","GDP","Australian GDP expands"],["KR","GDP","South Korean GDP expands"],["US","CPI","U.S. CPI rises"]])assert.equal(accepted(event(code,name),title),1,title);
 assert.equal(accepted(event("EU","HICP"),"Italy HICP rises"),0);
 assert.equal(accepted(event("IN","CPI"),"Markets wait in CPI report"),0);
 assert.equal(accepted(event("IT","HICP"),"Will it move HICP?"),0);
});
test("Publication window, reference period, date-only event",()=>{
 const e=event();for(const date of ["2026-11-01T10:00:00Z","2026-12-24T00:00:00Z","2026-12-17T00:00:00Z","bad",null,"2026-02-30"])assert.equal(select(e,[a("Italy HICP rises MoM",1,{published_at:date})]).direct.length,0,date);
 assert.equal(accepted(e,"Italy HICP for October 2026 rises MoM"),0);
 assert.equal(accepted(e,"Italy HICP for November 2026 rises MoM"),1);
 assert.equal(select(event("IT","HICP (MoM)",{scheduled_at:null,day:"2026-12-15"}),[a("Italy HICP rises MoM")]).direct.length,1);
 assert.equal(C.context(event("IT","HICP",{scheduled_at:"bad"})),null);
});
test("Unsafe links and missing identity fail closed",()=>{
 for(const url of ["javascript:alert(1)","data:text/html,x","//example.test/a","https://user:pass@example.test/a",""])assert.equal(select(event(),[a("Italy HICP rises MoM",1,{url})]).direct.length,0);
 assert.equal(C.context(event("ZZ","HICP")),null);assert.equal(C.context(event("IT","Speech")),null);
});
test("Dedup and bounded display",()=>{
 const rows=[a("Italy HICP rises MoM sharply",1,{url:"https://www.example.test/a?utm_source=x"}),a("Italy HICP rises MoM sharply",2,{url:"https://example.test/a"}),a("Italy HICP rises MoM sharply",3),a("Italy HICP falls MoM unexpectedly",4)];
 assert.equal(select(event(),rows).direct.length,2);
 assert.equal(select(event(),Array.from({length:10},(_,i)=>a("Italy HICP MoM "+["apple","banana","cherry","date","fig","grape","kiwi","lemon","mango","pear"][i],i))).direct.length,5);
});
test("Bounded country/indicator queries; no category-only filler",()=>{
 const q=C.queryPlan(C.context(event()));assert.ok(q[0].includes("Italy")&&q[0].includes("HICP"));assert.ok(q.length<=4);assert.ok(!q.some(x=>x==="Inflation & Prices"));
});
test("Integration and preserved baseline anchors",()=>{
 assert.ok(html.includes('calendar-indicator-news.js?v=4'));assert.ok(html.includes('engine.search(ctx,'));
 assert.ok(html.includes('cancelIndicatorNews();'));assert.ok(!html.includes('const fallbackTerms='));assert.ok(!html.includes('rows=rows.slice(0,5)'));
 for(const s of ["calendar_event_reminders","forecast-ytd-0","ec-accuracy-cell","fetchEventHistory","loadMarketReaction","calendarCsvRows","reconcileCalendarRows"])assert.ok(html.includes(s),s);
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))if(m[1].trim()&&!/application\/ld\+json/i.test(m[0].split(">")[0]))new Function(m[1]);
});

test("Contabo country-first and release relevance regressions",()=>{
 for(const [code,name,title,expected,extra] of [
 ["GB","BoE Interest Rate Decision","BoE holds Bank Rate steady",1,{}],
 ["GB","Retail Sales (MoM)","UK retail sale rises month on month",1,{}],
 ["EU","HICP (YoY)","EUR/USD Price Forecast: Eurozone HICP rises year on year",0,{}],
 ["US","GDP (QoQ)","US GDP grows in Q2 2026 quarter over quarter",0,{reference:"2026-Q3"}],
 ["US","Retail Sales SA (MoM)","US retail sales NSA rise month on month",0,{}],
 ["US","Retail Sales SA (MoM)","US seasonally adjusted retail sales rise MoM",1,{}],
 ["US","GDP (QoQ)","US GDP rises quarter over quarter",1,{}],
 ["CH","SNB Interest Rate Decision","SNB Interest Rate Decision Holds at 0%, CHF Pairs in Focus",1,{}],
 ["EU","ECB Interest Rate Decision","ECB Rate Decision: What to Expect on Dec. 17",0,{}],
 ["EU","ECB Interest Rate Decision","Euro area bank interest rate statistics: October 2026",0,{}],
 ["CA","CPI (YoY)","Breaking: Canada headline CPI rose by 2.4% YoY in November",1,{}],
 ["CA","CPI (YoY)","Canada November CPI 2.4% y/y vs 2.6% expected",1,{}],
 ["JP","Tankan Large Manufacturers Index","BOJ SEPT TANKAN: large manufacturers index rises",0,{reference:"2026-Q4"}],
 ["MX","CPI","New Mexico CPI rises",0,{}],
 ["FR","CPI","Dawn French CPI rises",0,{}],
 ["US","Nonfarm Payrolls","US ADP private nonfarm payrolls rise",0,{}]
 ])assert.equal(accepted(event(code,name,extra),title),expected,title);
});
test("Country-bound queries and archive metadata do not override geography",()=>{
 const e=event("CA","CPI (YoY)");
 const q=C.queryPlan(C.context(e));
 assert.ok(q.every(x=>/Canada|Canadian|Bank of Canada|BoC/.test(x)));
 assert.equal(select(e,[a("US CPI rises YoY",1,{markets:["macro"],instruments:["CPI / Inflation"],relevance_score:10})]).direct.length,0);
 assert.equal(select(e,[a("Canada CPI rises YoY",1,{markets:["general"],instruments:["General Market"],relevance_score:0})]).direct.length,1);
});


test("Real Canadian CPI headlines remain visible for NSA MoM without false exact match",()=>{
 const e=event("CA","CPI (NSA) (MoM)",{scheduled_at:"2026-12-14T13:30:00Z"});
 const rows=[a("Canada November CPI 2.4% y/y vs 2.6% expected",1,{markets:["macro"],instruments:["General Market"],relevance_score:3}),a("Breaking: Canada headline CPI rose by 2.4% YoY in November",2,{markets:["macro"]}),a("US CPI rises MoM",3,{markets:["macro"]}),a("Canadian Stock Market Today: TSX Futures Edge Up As Traders Focus On CPI Data",4,{markets:["macro","stocks"]})];
 const r=select(e,rows);assert.equal(r.direct.length,0);assert.equal(r.context.length,0);assert.equal(r.related.length,2);assert.equal(r.country.length,0);
});
test("Italian HICP has separate economic context but never Eurozone substitution",()=>{
 const rows=[a("Italy Unemployment Rate (Oct) Rises to 6.5%, EUR Pairs in Focus",1,{published_at:"2026-12-02T10:00:00Z",markets:["macro"]}),a("Eurozone HICP rises YoY",2,{markets:["macro"]}),a("Italian stock market today: stocks rally",3,{markets:["stocks"]})];
 const r=select(event("IT","HICP (YoY)"),rows);
 assert.equal(r.direct.length+r.context.length+r.related.length,0);assert.equal(r.country.length,1);
 assert.ok(r.country[0].title.startsWith("Italy"));
});
test("Conflicting reporting period, trading commentary and wrong country remain excluded from related",()=>{
 const r=select(event("IT","HICP (YoY)"),[a("German HICP rises YoY",1),a("Italy HICP falls in October 2026 YoY",2),a("EUR/USD Price Forecast: Italy HICP falls YoY",3)]);
 assert.equal(r.direct.length+r.context.length+r.related.length+r.country.length,0);
});


test("Actual UK Retail Price identity and archived inflation context",()=>{
 const e=event("UK","Retail Price (YoY)",{scheduled_at:"2026-12-16T07:00:00Z",reference:"2026-11"});
 const ctx=C.context(e);assert.equal(ctx.known[0],"RPI");
 const q=C.queryPlan(ctx);assert.ok(q.includes("UK RPI"));assert.ok(q.includes("UK inflation"));
 const rows=[a("UK inflation forecast to hit 4.5% next year but OECD's economic growth outlook upgraded",1,{published_at:"2026-12-04T12:00:00Z",markets:["macro"]}),a("UK card spending rises 2.6% in November but trails 3.6% inflation as shoppers retreat",2,{published_at:"2026-12-08T12:00:00Z",markets:["macro"]}),a("France inflation eases in November",3,{markets:["macro"]})];
 const r=select(e,rows);assert.equal(r.direct.length,0);assert.equal(r.related.length,2);assert.equal(r.country.length,0);
 assert.equal(accepted(e,"UK RPI rises YoY"),1);assert.equal(accepted(e,"UK retail price index rises YoY"),1);
});

(async()=>{
 let calls=[];const ctx=C.context(event());
 const result=await C.search(ctx,async body=>{calls.push(body);return [a("Eurozone HICP rises"),a("Italy HICP rises MoM",2)];},new AbortController().signal,now);
 assert.equal(result.direct.length,1);assert.ok(calls.length<=4);assert.ok(calls.every(x=>x.limit===40&&x.action==="news"));count++;console.log("PASS bounded retrieval and reranking");
 const partial=await C.search(ctx,async body=>{if(body.query.includes("Italy"))throw Error("mock outage");return [a("Italy HICP rises MoM")];},null,now);
 assert.equal(partial.partial,true);assert.equal(partial.direct.length,1);count++;console.log("PASS partial archive failure");
 await assert.rejects(C.search(ctx,async()=>{throw Error("mock outage");},null,now));count++;console.log("PASS all archive failures");
 const controller=new AbortController();controller.abort();await assert.rejects(C.search(ctx,async()=>[],controller.signal,now));count++;console.log("PASS cancelled search");
 const fallback=await C.search(C.context(event("IT","HICP (YoY)")),async body=>{if(body.market==="macro")return [a("Italy Unemployment Rate Rises",9,{markets:["macro"]})];return [];},null,now);
 assert.equal(fallback.country.length,1);assert.equal(fallback.direct.length,0);count++;console.log("PASS bounded same-country fallback");
 const ukCalls=[];await C.search(C.context(event("UK","Retail Price (YoY)")),async body=>{ukCalls.push(body);return [];},null,now);assert.ok(ukCalls.some(b=>b.market==="macro"&&b.query==="UK"));count++;console.log("PASS UK abbreviation in macro fallback");
 console.log(count+" indicator news regression groups PASS (mocked archive, no live network).");
})().catch(err=>{console.error(err);throw err;});

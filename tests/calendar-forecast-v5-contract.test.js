"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,"..");
const source=fs.readFileSync(path.join(root,"calendar-data-v5.js"),"utf8");
const html=fs.readFileSync(path.join(root,"economic-calendar.html"),"utf8");
const watch=fs.readFileSync(path.join(root,"watchlist-economic-events.js"),"utf8");
const panel=fs.readFileSync(path.join(root,"watchlist.html"),"utf8");
const sandbox={window:{}};vm.runInNewContext(source,sandbox);
const C=sandbox.window.PSDCalendarData;
const release=new Date(Date.now()+2*86400000).toISOString();
const cutoff=new Date(Date.now()-3600000).toISOString();
const event={psdid:"US6017",name:"Payrolls",country:"US",unit:"K",frequency:"Monthly",
 importance:"3",category:"Employment & Labor",day:release.slice(0,10),
 scheduled_at:release,received_at:null,reference:"2026-11",previous:"3",
 forecast:null,actual:null,revised_actual:null,event_id:"a".repeat(64),
 status:"Scheduled",ai_prediction:null,time_mode:"exact",relevant_assets:null};
const prediction={event_id:event.event_id,psdid:event.psdid,period:event.reference,
 scheduled_at:release,unit:"K",modeled_unit:"K",value:12.5,
 status:"EXPERIMENTAL",source:"KAGGLE_V5_RESEARCH",
 source_snapshot_sha256:"b".repeat(64),snapshot_cutoff_utc:cutoff};
const payload=(e=event,ps=[prediction],extra={})=>({delivery_contract:"psdid-compact-v3",
 events:[e],complete:true,experimental_forecast_contract:"psd-kaggle-v5-research/1",
 experimental_forecasts:ps,...extra});
const read=(...args)=>C.normalizeEnvelope(payload(...args)).events[0];
const val=(...args)=>C.experimentalAiPrediction(read(...args));
let n=0;function test(label,fn){fn();n++;console.log("PASS",label);}
test("exact event/PSDID/period/units can display research",()=>assert.equal(val(),12.5));
test("official fields remain unmodified",()=>{const e=read();assert.equal(e.actual,null);
 assert.equal(e.previous,"3");assert.equal(e.forecast,null);assert.equal(C.aiPrediction(e),null);});
test("no explicit preview contract means no display",()=>assert.equal(val(event,[prediction],{experimental_forecast_contract:null}),null));
test("existing actual zero prevents experimental display",()=>assert.equal(val({...event,actual:0}),null));
test("existing verified forecast zero takes precedence",()=>assert.equal(val({...event,ai_prediction:0}),null));
test("different PSDID rejects match",()=>assert.equal(val({...event,psdid:"US6001"}),null));
test("different event time rejects match",()=>assert.equal(val({...event,scheduled_at:new Date(Date.now()+86400000).toISOString()}),null));
test("different period rejects match",()=>assert.equal(val({...event,reference:"2026-10"}),null));
test("different unit rejects match",()=>assert.equal(val({...event,unit:"%"}),null));
test("null native unit only matches explicit null",()=>assert.equal(val({...event,unit:null}),null));
test("withheld result never displayed",()=>assert.equal(val(event,[{...prediction,status:"WITHHELD"}]),null));
test("duplicate research results for an event are withheld",()=>assert.equal(val(event,[prediction,prediction]),null));
test("duplicate native occurrences are not displayed",()=>{const d=payload();d.events=[event,{...event}];
 assert.ok(C.normalizeEnvelope(d).events.every(e=>C.experimentalAiPrediction(e)===null));});
test("stale snapshot cannot display",()=>assert.equal(val(event,[{...prediction,snapshot_cutoff_utc:new Date(Date.now()-10*86400000).toISOString()}]),null));
test("future snapshot cannot display",()=>assert.equal(val(event,[{...prediction,snapshot_cutoff_utc:new Date(Date.now()+86400000).toISOString()}]),null));
test("nonfinite estimate cannot display",()=>assert.equal(val(event,[{...prediction,value:Infinity}]),null));
test("research never changes native exported evidence",()=>{const raw=C.rawRecord(read());assert.equal(Object.prototype.hasOwnProperty.call(raw,"experimental_ai_prediction"),false);});
test("conditional refresh requires forecast-aware version",()=>{const d={...payload(),conditional_refresh:{supported:true,version:"x"}};
 assert.equal(C.conditionalVersion(d),null);d.experimental_forecast_included_in_version=true;assert.equal(C.conditionalVersion(d),"x");});
test("existing Calendar 15-column layout preserved",()=>assert.equal((html.match(/<thead>[\s\S]*?<\/thead>/)[0].match(/<th(?:\s|>)/g)||[]).length,15));
test("clean forecast display retains research disclosure",()=>{assert.ok(!html.includes("ec-experimental-indicator"));assert.ok(html.includes("Research AI Forecast"));assert.ok(watch.includes("Research AI Forecast"));assert.ok(html.includes("accuracy and source vintage are not certified"));assert.ok(watch.includes("accuracy is not certified"));});
 test("forecast display uses three decimals without modifying source values",()=>{for(const [v,out] of [[5.2016,"5.202"],[0.4132,"0.413"],[0,"0.000"],[-1.2349,"-1.235"],["3.6","3.600"],[1398000,"1398000.000"],[null,"—"],[undefined,"—"],["","—"]])assert.equal(C.formatAiForecast(v),out);const e=read();assert.equal(C.formatAiForecast(C.experimentalAiPrediction(e)),"12.500");assert.equal(C.experimentalAiPrediction(e),12.5);assert.equal(C.aiPrediction(e),null);});
test("versioned assets invalidate prior JavaScript cache",()=>{assert.ok(html.includes("calendar-data-v5.js?v=6-forecast-display"));
 assert.ok(panel.includes("calendar-data-v5.js?v=6-forecast-display"));assert.ok(panel.includes("watchlist-economic-events.js?v=8-forecast-display"));});
test("standalone and inline JavaScript parses",()=>{new vm.Script(source);new vm.Script(watch);
 for(const s of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))
  if(s[1].trim()&&!/application\/ld\+json/i.test(s[0].split(">")[0]))new vm.Script(s[1]);
});
console.log(n+" Kaggle V5 forecast integration tests PASS (offline only).");

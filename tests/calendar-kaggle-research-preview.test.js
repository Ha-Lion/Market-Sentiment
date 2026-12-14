"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,"..");
const source=fs.readFileSync(path.join(root,"calendar-data-v5.js"),"utf8");
const html=fs.readFileSync(path.join(root,"economic-calendar.html"),"utf8");
const watch=fs.readFileSync(path.join(root,"watchlist-economic-events.js"),"utf8");
const context={window:{}};vm.runInNewContext(source,context);
const C=context.window.PSDCalendarData;
const future=new Date(Date.now()+2*86400000).toISOString(),cutoff=new Date(Date.now()-86400000).toISOString();
const row={psdid:"US6017",name:"NFP",country:"US",unit:"K",frequency:"Monthly",importance:"3",
 category:"Employment & Labor",day:future.slice(0,10),scheduled_at:future,received_at:null,reference:"2026-11",
 previous:"1",forecast:null,actual:null,revised_actual:null,event_id:"a".repeat(64),status:"Scheduled",
 ai_prediction:null,time_mode:"exact",relevant_assets:null};
const predicted={event_id:row.event_id,psdid:row.psdid,period:row.reference,scheduled_at:row.scheduled_at,
 unit:row.unit,value:12.5,status:"EXPERIMENTAL",source:"KAGGLE_V5_RESEARCH",
 source_snapshot_sha256:"b".repeat(64),snapshot_cutoff_utc:cutoff};
const envelope=(events=[row],forecasts=[predicted],opts={})=>({delivery_contract:"psdid-compact-v3",complete:true,
 experimental_forecast_contract:"psd-kaggle-v5-research/1",experimental_forecasts:forecasts,events,...opts});
const value=v=>C.experimentalAiPrediction(C.normalizeEnvelope(v).events[0]);
let n=0;function test(name,fn){fn();console.log("PASS "+name);n++;}
test("accept exact event / unit / period / time",()=>assert.equal(value(envelope()),12.5));
test("official values unchanged",()=>{const r=C.normalizeEnvelope(envelope()).events[0];assert.equal(r.ai_prediction,null);assert.equal(r.actual,null);assert.equal(r.forecast,null);});
test("no opt-in contract means no preview",()=>assert.equal(value(envelope([row],[predicted],{experimental_forecast_contract:null})),null));
test("partial response cannot preview",()=>assert.equal(value(envelope([row],[predicted],{partial:true})),null));
test("verified AI result takes precedence",()=>assert.equal(value(envelope([{...row,ai_prediction:9}])),null));
test("actual result prevents research preview",()=>assert.equal(value(envelope([{...row,actual:9}])),null));
test("different unit rejected",()=>assert.equal(value(envelope([{...row,unit:"percent"}])),null));
test("different reference period rejected",()=>assert.equal(value(envelope([{...row,reference:"2026-10"}])),null));
test("different PSDID rejected",()=>assert.equal(value(envelope([row],[{...predicted,psdid:"CA085"}])),null));
test("different release timestamp rejected",()=>assert.equal(value(envelope([row],[{...predicted,scheduled_at:cutoff}])),null));
test("duplicate event IDs rejected",()=>assert.equal(value(envelope([row],[predicted,predicted])),null));
test("wrong source rejected",()=>assert.equal(value(envelope([row],[{...predicted,source:"OTHER"}])),null));
test("withheld result rejected",()=>assert.equal(value(envelope([row],[{...predicted,status:"WITHHELD"}])),null));
test("future cutoff rejected",()=>assert.equal(value(envelope([row],[{...predicted,snapshot_cutoff_utc:new Date(Date.now()+86400000).toISOString()}])),null));
test("research field not exported as native source",()=>assert.ok(!Object.hasOwn(C.rawRecord(C.normalizeEnvelope(envelope()).events[0]),"experimental_ai_prediction")));
test("do not cache opt-in preview without version coverage",()=>assert.equal(C.conditionalVersion({...envelope(),conditional_refresh:{supported:true,version:"x"}}),null));
test("can cache preview when version explicitly covers forecasts",()=>assert.equal(C.conditionalVersion({...envelope(),experimental_forecast_included_in_version:true,conditional_refresh:{supported:true,version:"x"}}),"x"));
test("unchanged heading count",()=>assert.equal((html.match(/<thead>[\s\S]*?<\/thead>/)[0].match(/<th(?:\s|>)/g)||[]).length,15));
test("experimental labels present",()=>{assert.ok(html.includes("ec-experimental-label"));assert.ok(watch.includes("Experimental AI Forecast"));});
test("all JavaScript parses",()=>{new vm.Script(source);new vm.Script(watch);for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)){if(m[1].trim()&&!/application\/ld\+json/i.test(m[0].split(">")[0]))new vm.Script(m[1]);}});
console.log(n+" compatibility tests passed; not a live backend test.");

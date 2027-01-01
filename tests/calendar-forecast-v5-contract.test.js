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
test("Calendar has 17 aligned columns in the requested order",()=>{
 const headers=[...html.match(/<thead>[\s\S]*?<\/thead>/)[0].matchAll(/<th(?:\s[^>]*)?>([\s\S]*?)<\/th>/g)].map(m=>m[1].replace(/<br\s*\/?\s*>/gi," "));
 assert.equal(headers.length,17);
 assert.deepEqual(headers,["PSD ID","CTRY","Time","Impact","Event","Frequency","Unit","Previous","Other Forecasts","Release Final","Revised Actual","PSD AI Forecast","PSD Forecast Accuracy","Category","Relevant Assets","Historical Data","Actions"]);
 const cols=[...html.match(/<colgroup>[\s\S]*?<\/colgroup>/)[0].matchAll(/<col class="([^"]+)">/g)].map(m=>m[1]);
 assert.equal(cols.length,17);
 assert.deepEqual(cols,["ec-col-psdid","ec-col-country","ec-col-time","ec-col-impact","ec-col-event","ec-col-frequency","ec-col-unit","ec-col-previous","ec-col-api-forecast","ec-col-actual","ec-col-revised","ec-col-ai-forecast","ec-col-forecast-accuracy","ec-col-category","ec-col-assets","ec-col-history","ec-col-actions"]);
 assert.equal([...html.matchAll(/colspan="17"/g)].length,3);assert.ok(!html.includes('colspan="16"'));
 const row=html.slice(html.indexOf('<tr class="${d && !eventUpcoming'),html.indexOf('</tr>`;',html.indexOf('<tr class="${d && !eventUpcoming')));
 assert.equal([...row.matchAll(/<td(?:\s|>)/g)].length,17);
 const order=["formatValue(e.psdid)","ec-country-cell","eventTimeText(e)","impactLabel(e)","ec-event-link","formatValue(e.frequency)","ec-unit-cell","formatValue(e.previous)","CalendarData.apiForecast(e)","actualClass(e)","CalendarData.revisedActual(e)","formatAiForecast(aiValue)","CalendarData.formatForecastAccuracy(e,retainedAi)","ec-category-cell","ec-assets-cell"].map(x=>row.indexOf(x));
 assert.ok(order.every((x,i)=>x>=0&&(i===0||x>order[i-1])));
});
test("clean forecast display retains research disclosure",()=>{assert.ok(!html.includes("ec-experimental-indicator"));assert.ok(html.includes("Research AI Forecast"));assert.ok(watch.includes("Research AI Forecast"));assert.ok(html.includes("accuracy and source vintage are not certified"));assert.ok(watch.includes("accuracy is not certified"));});
test("Watchlist uses the Calendar saved timezone for week and event time",()=>{assert.ok(watch.includes("psd-economic-calendar-settings-v1"));assert.ok(watch.includes("calendar_settings?.timezone"));assert.ok(watch.includes('timeZone:watchlistTimezone'));assert.ok(watch.includes("await watchlistTimezoneReady"));assert.match(watch,/function addDays\(d,n\)\{\s*const x=new Date\(d\);\s*x\.setUTCDate\(x\.getUTCDate\(\)\+n\)/);});
 test("forecast display uses three decimals without modifying source values",()=>{for(const [v,out] of [[5.2016,"5.202"],[0.4132,"0.413"],[0,"0.000"],[-1.2349,"-1.235"],["3.6","3.600"],[1398000,"1398000.000"],[null,"—"],[undefined,"—"],["","—"]])assert.equal(C.formatAiForecast(v),out);const e=read();assert.equal(C.formatAiForecast(C.experimentalAiPrediction(e)),"12.500");assert.equal(C.experimentalAiPrediction(e),12.5);assert.equal(C.aiPrediction(e),null);});
test("versioned assets invalidate prior JavaScript cache",()=>{assert.ok(html.includes("calendar-data-v5.js?v=11-archive-match"));
 assert.ok(panel.includes("calendar-data-v5.js?v=9-live-refresh"));assert.ok(panel.includes("watchlist-economic-events.js?v=9-calendar-timezone"));});
test("standalone and inline JavaScript parses",()=>{new vm.Script(source);new vm.Script(watch);
 for(const s of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))
  if(s[1].trim()&&!/application\/ld\+json/i.test(s[0].split(">")[0]))new vm.Script(s[1]);
});

function extract(name){
 const found=html.match(new RegExp("    function "+name+"\\([^\\n]*?\\)\\{[\\s\\S]*?\\n    \\}"));
 assert.ok(found,"Missing "+name);return found[0];
}
const csvContext={CalendarData:C,eventDayKey:e=>e.day,forecastAccuracyPairs:new Map()};
vm.runInNewContext(["feedText","suppliedAssets","relevantAssets","rawScheduledTime","psdidDateOnly","csvEscape","calendarCsvRows"].map(name=>{
 // Single-line helpers are extracted separately.
 if(name==="psdidDateOnly")return 'function psdidDateOnly(e){return e?.time_mode==="date_only";}';
 return extract(name);
}).join("\n")+"\nthis.csv=calendarCsvRows;this.escape=csvEscape;",csvContext);
const csv=rows=>JSON.parse(JSON.stringify(csvContext.csv(rows)));
test("CSV exports the displayed research forecast at full precision and blank accuracy",()=>{
 const e=read({...event,relevant_assets:["USD","Gold"]},[{...prediction,value:12.54321}]);
 const [headers,row]=csv([e]);const fields=Object.fromEntries(headers.map((k,i)=>[k,row[i]]));
 assert.deepEqual(headers.slice(12,18),["Other Forecasts","Release Final","Revised Actual","PSD AI Forecast","Forecast Accuracy","Relevant Assets"]);
 assert.equal(fields["PSD AI Forecast"],"12.54321");
 assert.equal(fields["Forecast Accuracy"],"");
 assert.equal(fields["Relevant Assets"],"USD; Gold");
 assert.equal(fields["Experimental AI Forecast"],"12.54321");
 assert.equal(JSON.parse(fields["Raw Feed Record"]).ai_prediction,null);
 assert.equal(row.length,headers.length);
});
test("CSV official zero has precedence, missing forecasts and accuracy remain empty",()=>{
 const [headers,...rows]=csv([{...read(),ai_prediction:0},read(event,[]),read(event,[{...prediction,value:0}]),read({...event,actual:"2"})]);
 const f=headers.indexOf("PSD AI Forecast"),a=headers.indexOf("Forecast Accuracy");
 assert.deepEqual(rows.map(r=>r[f]),["0","","0",""]);
 assert.ok(rows.every(r=>r[a]===""&&r.length===headers.length));
});
test("CSV handles commas, quotes and newlines without changing the original record",()=>{
 const [headers,row]=csv([read({...event,name:'Payrolls, "final"\nrelease'})]);
 const i=headers.indexOf("Name");assert.equal(csvContext.escape(row[i]),'"Payrolls, ""final""\nrelease"');
 assert.equal(csvContext.escape(""),"");
});


test("published accuracy uses Release Final, not consensus, revised or research",()=>{
 const e={actual:100,ai_prediction:94,forecast:100,revised_actual:94,experimental_ai_prediction:100};
 assert.equal(C.formatForecastAccuracy(e),"94.00%");assert.equal(C.forecastAccuracy(e).band,0);
 assert.equal(C.forecastAccuracy({...e,ai_prediction:null}),null);
});
test("exact accuracy thresholds, negative and zero values",()=>{
 for(const [actual,ai_prediction,accuracy,band] of [[100,100,100,0],[100,90,90,0],[100,89,89,1],[100,80,80,1],[100,79,79,2],[100,70,70,2],[100,69,69,3],[100,60,60,3],[100,59,59,4],[100,50,50,4],[100,49,49,-1],[-100,-95,95,0],[0,0,100,0],[0,1,0,-1],[1,-100,0,-1]]){
  const r=C.forecastAccuracy({actual,ai_prediction});assert.equal(r.accuracy,accuracy);assert.equal(r.band,band);
 }
 for(const actual of [null,undefined,""," ","—","2%",true,Infinity])assert.equal(C.forecastAccuracy({actual,ai_prediction:2}),null);
 assert.equal(C.formatForecastAccuracy({actual:"1.00",ai_prediction:"0.95"}),"95.00%");
});
test("YTD bands are exclusive, date bounded, deduplicated and reject conflicts",()=>{
 const e={...event,day:"2026-02-01",actual:100,ai_prediction:95};
 const row=(id,forecast,day=e.day)=>({...e,event_id:id.repeat(64),ai_prediction:forecast,day});
 const data=[e,{...e},row("b",85),row("c",75),row("d",65),row("e",55),row("4",45),row("f",null),row("1",100,"2025-12-31"),row("2",100,"2027-01-01"),row("3",100),row("3",99)];
 const s=C.forecastYtdSummary(data,"2026-01-01","2026-12-31");
 assert.deepEqual(JSON.parse(JSON.stringify(s)),{bands:[1,1,1,1,1],total:6,below:1,unscored:2,conflicts:1});
 assert.equal(C.forecastYtdSummary([e],"2026-01-01","2026-12-31").bands[0],1);
 assert.equal(C.forecastYtdSummary([{...e,ai_prediction:81}],"2026-01-01","2026-12-31").bands[1],1);
});
test("CSV includes the same published accuracy as the cell",()=>{
 const [headers,row]=csv([{...event,actual:100,ai_prediction:95,revised_actual:80}]);
 assert.equal(row[headers.indexOf("Forecast Accuracy")],"95.00%");
});
test("ribbon has seven compact matching boxes; full-year retrieval is separate",()=>{
 for(let i=0;i<5;i++){assert.ok(html.includes('id="forecast-ytd-'+i+'"'));assert.ok(html.includes("ec-accuracy-"+i));}
 assert.ok(html.includes('PSD Forecasting Accuracy YTD'));
 const ribbon=html.match(/<section class="ec-accuracy-ribbon"[\s\S]*?<\/section>/)[0];
 assert.equal([...ribbon.matchAll(/class="ec-accuracy-count /g)].length,7);
 const labels={};const context={document:{getElementById:id=>labels[id]??=({}),querySelector:()=>null}};
 vm.runInNewContext(extract("paintForecastYtd")+"\nthis.paint=paintForecastYtd;",context);
 const ids=["0","1","2","3","4","below","total"];
 for(const id of ids)assert.ok(ribbon.includes('id="forecast-ytd-'+id+'"'));
 context.paint({bands:[19,10,9,5,10],below:30,total:83},"ready");
 assert.deepEqual(ids.map(k=>labels["forecast-ytd-"+k].textContent),[
  "22.9% / QTY:19",
  "12.0% / QTY:10",
  "10.8% / QTY:9",
  "6.0% / QTY:5",
  "12.0% / QTY:10",
  "36.1% / QTY:30",
  "100.0% / QTY:83"
 ]);
 context.paint({bands:[0,0,0,0,0],below:0,total:0},"empty");
 assert.equal(labels["forecast-ytd-total"].textContent,"— / QTY:0");
 context.paint(null,"unavailable");
 assert.ok(ids.every(k=>labels["forecast-ytd-"+k].textContent==="— / QTY:—"));
 assert.ok(html.includes('flex-wrap:nowrap;overflow-x:auto'));
 assert.ok(html.includes('height:42px;line-height:1.1'));
 assert.ok(html.includes('ec-heading-forecast-narrow ec-forecast-column'));
 assert.ok(html.includes('accuracy.band:"ec-accuracy-below"'));
 assert.ok(html.includes('action:"psd_forecast_accuracy_v1"'));
 assert.ok(!html.includes("exactNativeRange?range:feedDateWindow(range)"));
 assert.ok(html.includes("void refreshForecastYtd()"));
});


test("retained archive matches exact event, period, schedule and unit; CSV uses retained prediction",()=>{
 const scheduled="2026-12-10T13:30:00Z",day="2026-12-10";
 const e={...event,scheduled_at:scheduled,day,actual:100,ai_prediction:null};
 const p={...e,kind:"RETAINED_RESEARCH",actual:100,ai_prediction:95,stored_at:"2026-12-09T12:00:00Z",snapshot_cutoff_utc:"2026-12-09T11:00:00Z"};
 const d={contract:"psd-forecast-accuracy/1",year:"2026",complete:true,as_of:"2026-12-14T13:30:00Z",pairs:[p]};
 const pairs=C.readAccuracyArchive(d,"2026");assert.equal(C.retainedForecast(e,pairs),95);
 assert.equal(C.retainedForecast({...e,reference:"different"},pairs),null);
 assert.equal(C.retainedForecast({...e,unit:"%"},pairs),null);
 assert.equal(C.retainedForecast({...e,scheduled_at:"2026-12-10T14:30:00Z"},pairs),null);
 assert.equal(C.retainedForecast({...e,actual:null},pairs),null);
 assert.equal(C.retainedForecast({...e,actual:101},pairs),null);
 assert.equal(C.retainedForecast({...e,ai_prediction:0},pairs),null);
 const published=C.readAccuracyArchive({...d,pairs:[{...p,kind:"PUBLISHED"}]},"2026");
 assert.equal(C.retainedForecast(e,published),95);
 assert.equal(C.retainedForecast({...e,unit:"%"},published),null);
 assert.equal(C.formatForecastAccuracy({...e,ai_prediction:""},C.retainedForecast({...e,ai_prediction:""},published)),"95.00%");
 assert.equal(C.retainedForecast({...e,scheduled_at:null},published),null);
 assert.throws(()=>C.readAccuracyArchive({...d,pairs:[p,p]},"2026"));
 assert.throws(()=>C.readAccuracyArchive({...d,pairs:[{...p,stored_at:scheduled}]},"2026"));
 assert.throws(()=>C.readAccuracyArchive({...d,complete:false},"2026"));
 csvContext.forecastAccuracyPairs=pairs;
 try{const [headers,row]=csv([e]);assert.equal(row[headers.indexOf("PSD AI Forecast")],"95");assert.equal(row[headers.indexOf("Forecast Accuracy")],"95.00%");assert.equal(JSON.parse(row[headers.indexOf("Raw Feed Record")]).ai_prediction,null);}
 finally{csvContext.forecastAccuracyPairs=new Map();}
});

test("late PUBLISHED and RETAINED_RESEARCH forecasts are rejected",()=>{
 const scheduled="2026-12-10T13:30:00Z",eventDay="2026-12-10";
 const p={...event,day:eventDay,scheduled_at:scheduled,actual:100,ai_prediction:95,
  stored_at:"2026-12-09T12:00:00Z",snapshot_cutoff_utc:"2026-12-09T11:00:00Z"};
 const d={contract:"psd-forecast-accuracy/1",year:"2026",complete:true,as_of:"2026-12-14T13:30:00Z",pairs:[p]};
 for(const kind of ["PUBLISHED","RETAINED_RESEARCH"]){
  for(const stored_at of [scheduled,"2026-12-10T13:30:01Z"]){
   assert.throws(()=>C.readAccuracyArchive({...d,pairs:[{...p,kind,stored_at}]},"2026"));
  }
 }
});

console.log(n+" Kaggle V5 forecast integration tests PASS (offline only).");

(async()=>{
 const region=html.slice(html.indexOf("    const FORECAST_YTD_REFRESH_MS="),html.indexOf("    // A single, coherent snapshot controller."));
 assert.ok(region.includes("refreshForecastYtd"));
 const yearPair=(year,monthDay,id)=>({
  psdid:"US6017",event_id:id.repeat(64),day:year+"-"+monthDay,reference:"2026-11",unit:"K",
  scheduled_at:year+"-"+monthDay+"T13:30:00Z",actual:100,ai_prediction:95,
  kind:"RETAINED_RESEARCH",stored_at:year+"-01-01T00:00:00Z",snapshot_cutoff_utc:year+"-01-01T00:00:00Z"
 });
 const dec=yearPair("2026","12-31","a"),jan=yearPair("2027","01-01","b");
 const records={"2026":[dec],"2027":[]};
 const archive=year=>({contract:"psd-forecast-accuracy/1",year,complete:true,as_of:"2027-01-01T18:00:00Z",pairs:records[year]});
 const row=p=>({...p,ai_prediction:null,native_day:p.day});
 const labels={},calls=[],errors=new Set();
 let clock=Date.parse("2027-01-01T18:00:00Z"), deferred=null;
 class FakeDate extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
 const ctx={calendarStopped:false,document:{hidden:false,getElementById:id=>labels[id]??={},querySelector:()=>null},navigator:{onLine:true},Date:FakeDate,allEvents:[row(dec),row(jan)],AbortController,setTimeout,clearTimeout,FEED_URL:"fixture",CalendarData:C,render:()=>{},console:{warn:()=>{}},
  fetch:async(_,options)=>{const {year}=JSON.parse(options.body);calls.push(year);
    if(deferred&&year==="2026"){await deferred.promise;}
    if(errors.has(year))throw Error("fixture failure");
    return {ok:true,json:async()=>archive(year)};}
 };
 vm.runInNewContext(region+"\nthis.refresh=refreshForecastYtd;this.pairs=()=>forecastAccuracyPairs;this.cache=()=>forecastArchives;this.result=()=>forecastYtdResult;",ctx);
 await ctx.refresh();
 assert.deepEqual(calls,["2027","2026"]);
 assert.equal(C.retainedForecast(row(dec),ctx.pairs()),95);
 assert.equal(ctx.result().total,0);
 assert.equal(labels["forecast-ytd-year"].textContent,"2027");
 console.log("PASS Dec 2026 row retained while 2027 YTD is zero");
 await ctx.refresh();assert.equal(calls.length,2);
 console.log("PASS individual archive refresh throttling");
 records["2027"]=[jan];errors.add("2026");await ctx.refresh(true);
 assert.equal(ctx.result().total,1);assert.equal(C.retainedForecast(row(dec),ctx.pairs()),95);
 assert.equal(C.retainedForecast(row(jan),ctx.pairs()),95);
 console.log("PASS historical failure preserves cached forecast and current YTD");
 errors.clear();errors.add("2027");await ctx.refresh(true);
 assert.equal(ctx.result().total,1);assert.equal(C.retainedForecast(row(dec),ctx.pairs()),95);
 assert.match(labels["forecast-ytd-note"].textContent,/previous counts/);
 console.log("PASS current-year failure preserves previous YTD and historical forecast");
 errors.clear();ctx.allEvents=[row(jan)];await ctx.refresh();
 assert.equal(ctx.cache().size,1);assert.equal(C.retainedForecast(row(dec),ctx.pairs()),null);
 console.log("PASS navigating away drops unneeded historical archive");
 ctx.allEvents=[row(dec)];let resolve;deferred={promise:new Promise(r=>resolve=r)};
 const older=ctx.refresh();ctx.allEvents=[row(jan)];await ctx.refresh();resolve();await older;
 assert.equal(ctx.cache().size,1);assert.equal(C.retainedForecast(row(dec),ctx.pairs()),null);
 console.log("PASS superseded historical response cannot repopulate current view");
 deferred=null;ctx.allEvents=[row(dec)];await ctx.refresh();
 assert.equal(C.retainedForecast(row(dec),ctx.pairs()),95);assert.equal(ctx.result().total,1);
 console.log("PASS navigating back requests historical year independently of YTD throttle");
 clock=Date.parse("2028-01-01T18:00:00Z");records["2028"]=[];ctx.allEvents=[row(jan)];
 await ctx.refresh();assert.equal(ctx.result().total,0);assert.equal(labels["forecast-ytd-year"].textContent,"2028");
 assert.equal(C.retainedForecast(row(jan),ctx.pairs()),95);
 console.log("PASS next year rollover works without hardcoded years");
 console.log("8 year-transition runtime checks PASS.");
})().catch(err=>{console.error(err);process.exitCode=1;});

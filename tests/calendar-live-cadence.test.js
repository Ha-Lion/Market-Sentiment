"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,".."),html=fs.readFileSync(path.join(root,"economic-calendar.html"),"utf8"),dataSource=fs.readFileSync(path.join(root,"calendar-data-v5.js"),"utf8");
const ctx={window:{}};vm.runInNewContext(dataSource,ctx);const C=ctx.window.PSDCalendarData;
const code=html.slice(html.indexOf("    function clearCalendarPoll()"),html.indexOf("    async function loadAccountSettings("));
const runner=new Function("CalendarData",`
let elapsed=0,now=0,refreshTimer=null,lastCalendarRequestStartedAt=null,refreshFailures=0,calendarStopped=false,activeCalendarRequest=null,activeSnapshot=null,activeViewKey=null,calendarRequestSequence=0,allEvents=[];
const currentRange="week",AUTO_REFRESH_MS=5000,QUIET_RANGE_REFRESH_MS=30000,FEED_REQUEST_TIMEOUT_MS=23000,performance={now:()=>now},Date={now:()=>now},document={hidden:false},navigator={onLine:true};
let range={start:"2026-12-20",end:"2026-12-26"},pending=null,filterCount=0,starts=[],status=[],timers=new Map(),seq=0,committed=[];
const getRange=r=>r==="today"?{start:"2026-12-20"}:range,shiftCalendarDay=()=>"2027-01-03",calendarView=()=>({key:range.start+":"+range.end,range,countries:["US"]}),calendarRequestContext=()=>calendarView().key;
const setTimeout=(f,ms)=>{const id=++seq;timers.set(id,{f,at:now+ms});return id},clearTimeout=id=>timers.delete(id);
const displayRangeLabel=()=>{},render=()=>{},restoreCalendarSnapshot=()=>null,calendarStatus=x=>status.push(x),console={warn(){},error(){},debug(){}};
const calendarFeedPartial=d=>!d.complete,calendarSnapshotDecision=()=>"apply",commitCalendarSnapshot=s=>{activeSnapshot=s;allEvents=s?.rows||[];committed.push(s)},rememberCalendarSnapshot=()=>{},scheduleSparklineHydration=()=>{},pumpSparklineQueue=()=>{},refreshForecastYtd=()=>{},resetForecastYtdRequest=()=>{};
const fetchFeedRange=(_r,_c,_s,_t,conditional)=>{assertPending();starts.push({now,conditional});return new Promise((resolve,reject)=>pending={resolve,reject})},assertPending=()=>{if(pending)throw Error("Concurrent feed requests")};
const filterEventsToDateRange=rows=>{filterCount++;return rows.slice()};
`+code+`
return {loadFeed,pauseCalendarPolling,resumeCalendarPolling,hidden:x=>document.hidden=x,range:x=>range=x,online:x=>navigator.onLine=x,
  clock:t=>now=t,resolve(data){const p=pending;pending=null;p.resolve(data)},reject(){const p=pending;pending=null;p.reject(Error("network"))},
  stats:()=>({starts,status,filterCount,timers:[...timers.values()].map(t=>t.at),committed,active:!!activeCalendarRequest}),
  fire(){let [id,t]=[...timers.entries()][0];timers.delete(id);now=t.at;t.f();return activeCalendarRequest?.promise;}
};`);
const version={complete:true,conditional_refresh:{supported:true,version:"v1"}};
(async()=>{
 const r=runner(C),p=r.loadFeed(false,true);assert.equal(r.loadFeed(false,true),p);r.clock(4000);r.resolve({...version,events:[{actual:null}]});await p;
 assert.deepEqual(r.stats().timers,[5000]);const second=r.fire();assert.equal(r.stats().starts[1].now,5000);assert.equal(r.stats().starts[1].conditional.version,"v1");
 r.clock(9000);const rows=r.stats().committed.at(-1).rows;r.resolve({...version,not_modified:true,events:rows});await second;
 assert.equal(r.stats().filterCount,1);assert.equal(r.stats().committed.at(-1).rows,rows);
 const third=r.fire();r.clock(14500);r.reject();await third;
 assert.deepEqual(r.stats().timers,[24500]);assert.equal(r.stats().committed.at(-1).rows,rows);
 r.hidden(true);r.pauseCalendarPolling();assert.equal(r.stats().timers.length,0);r.resumeCalendarPolling();assert.equal(r.stats().starts.length,3);
 r.hidden(false);r.clock(15000);r.resumeCalendarPolling();assert.equal(r.stats().starts.length,4);r.resolve({...version,events:[{actual:100}]});await Promise.resolve();await Promise.resolve();assert.equal(r.stats().committed.at(-1).rows[0].actual,100);
 console.log("PASS actual controller: 5-second cadence, single request, conditional reuse, failure backoff, hidden pause, visible resume, changed actual");
 const historical=runner(C);historical.range({start:"2026-10-01",end:"2026-10-07"});const h=historical.loadFeed(false,true);historical.clock(4000);historical.resolve({...version,events:[{actual:0}]});await h;assert.deepEqual(historical.stats().timers,[30000]);
 console.log("PASS historical cadence remains 30 seconds from request start");
 const future=runner(C);future.range({start:"2026-12-27",end:"2027-01-02"});const f=future.loadFeed(false,true);future.clock(4000);future.resolve({...version,events:[{actual:null}]});await f;assert.deepEqual(future.stats().timers,[5000]);console.log("PASS next-week active cadence");
})().catch(err=>{console.error(err);process.exitCode=1});

"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");

const source=fs.readFileSync(path.join(__dirname,"..","data-access-v2.js"),"utf8");
const base="https://public-sentiment-r2-live.yehuda-kohen.workers.dev/";

function response(data,status=200){
  return{
    ok:status>=200&&status<300,
    status,
    url:"",
    headers:{get:()=>null},
    json:async()=>data
  };
}

function adapter(fetch){
  const sandbox={window:{},fetch,AbortController,setTimeout,clearTimeout};
  vm.runInNewContext(source,sandbox);
  return sandbox.window.PSDDataV2;
}

async function test(name,fn){
  await fn();
  console.log("PASS "+name);
}

(async()=>{
  await test("recent history loads the light same-origin payload",async()=>{
    const calls=[];
    const recent={history_layer:{type:"recent"},records:[{date:"2026-12-27"}]};
    const api=adapter(async(url,options)=>{
      calls.push({url,options});
      return response(recent);
    });
    const data=await api.loadRecentInstrumentHistory();
    assert.equal(data.records.length,1);
    assert.equal(calls.length,1);
    assert.equal(calls[0].url,"instrument_history_recent.json");
    assert.equal(calls[0].options.cache,"no-cache");
  });

  await test("missing recent payload falls back to the full compatible feed",async()=>{
    const calls=[];
    const full={records:[{date:"2026-12-27"}]};
    const api=adapter(async(url,options)=>{
      calls.push({url,options});
      if(url==="instrument_history_recent.json") return response(null,404);
      return response(full);
    });
    const data=await api.loadRecentInstrumentHistory();
    assert.equal(data.records.length,1);
    assert.equal(calls.length,2);
    assert.equal(calls[0].url,"instrument_history_recent.json");
    assert.equal(calls[1].url,base+"instrument_history_compact.json");
  });

  await test("malformed recent payload surfaces an error instead of hiding corruption",async()=>{
    const calls=[];
    const api=adapter(async(url)=>{
      calls.push(url);
      return response({history_layer:{type:"recent"},records:[]});
    });
    await assert.rejects(api.loadRecentInstrumentHistory(),/recent instrument history payload is malformed/);
    assert.deepEqual(calls,["instrument_history_recent.json"]);
  });

  await test("full history remains available through the existing versioned feed",async()=>{
    const calls=[];
    const full={records:[{date:"2026-06-30"},{date:"2026-12-27"}]};
    const api=adapter(async(url,options)=>{
      calls.push({url,options});
      return response(full);
    });
    const data=await api.loadFullInstrumentHistory();
    assert.equal(data.records.length,2);
    assert.equal(calls.length,1);
    assert.equal(calls[0].url,base+"instrument_history_compact.json");
    assert.equal(calls[0].options.cache,"no-cache");
  });

  console.log("4 data-access history tests passed.");
})().catch(error=>{
  console.error(error);
  process.exitCode=1;
});

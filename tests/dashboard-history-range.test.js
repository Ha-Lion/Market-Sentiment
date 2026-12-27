"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const test=require("node:test");
const vm=require("node:vm");

const dashboard=fs.readFileSync(path.join(__dirname,"..","dashboard.html"),"utf8");
const helperStart=dashboard.indexOf("    async function ensureFullHistoryForPeriod(");
const helperEnd=dashboard.indexOf("\n\n    function ensureNewsLatestData",helperStart);
assert.notEqual(helperStart,-1,"full-history range loader exists");
assert.notEqual(helperEnd,-1,"full-history range loader ends before news loader");
const helperSource=dashboard.slice(helperStart,helperEnd);

function createRangeLoader({fail=false}={}){
  const state={instrumentHistoryFull:false,loads:0,messages:[],errors:[]};
  const context={
    instrumentHistoryFull:state.instrumentHistoryFull,
    ensureFullInstrumentHistory:async()=>{
      state.loads++;
      if(fail) throw new Error("offline");
      context.instrumentHistoryFull=true;
    },
    showDeepToast:message=>state.messages.push(message),
    console:{error:(...args)=>state.errors.push(args)}
  };
  vm.runInNewContext(helperSource,context);
  return{load:context.ensureFullHistoryForPeriod,state};
}

test("weekly and monthly views load full history before applying the range",async()=>{
  for(const period of ["weekly","monthly"]){
    const{load,state}=createRangeLoader();
    const button={disabled:false};
    assert.equal(await load(period,button),true);
    assert.equal(state.loads,1);
    assert.equal(button.disabled,false);
  }
});

test("daily view does not load full history",async()=>{
  const{load,state}=createRangeLoader();
  assert.equal(await load("daily",{disabled:false}),true);
  assert.equal(state.loads,0);
});

test("a full-history failure keeps the selected range from proceeding",async()=>{
  const{load,state}=createRangeLoader({fail:true});
  const button={disabled:false};
  assert.equal(await load("weekly",button),false);
  assert.equal(state.loads,1);
  assert.equal(button.disabled,false);
  assert.deepEqual(state.messages,["Full history unavailable. Please try again."]);
  assert.equal(state.errors.length,1);
});

test("both dashboard range controls use the full-history gate",()=>{
  assert.match(dashboard,/ensureFullHistoryForPeriod\(btn\.dataset\.period,btn\)/);
  assert.match(dashboard,/ensureFullHistoryForPeriod\(button\.dataset\.svmPeriod,button\)/);
});

"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const test=require("node:test");
const vm=require("node:vm");

const page=fs.readFileSync(path.join(__dirname,"..","sentiment-history.html"),"utf8");
const start=page.indexOf("    function xxSetHistoryModalRange(");
const end=page.indexOf("\n\n    function xxCloseHistoryModal",start);
assert.notEqual(start,-1,"history range selector exists");
assert.notEqual(end,-1,"history range selector ends before modal close");
const rangeFunction=page.slice(start,end);

function runRangeAction(initial,mode){
  const state={...initial};
  let renders=0;
  const context={
    xxHistoryModalState:state,
    xxRenderHistoryModal:()=>{renders++;}
  };
  vm.runInNewContext(rangeFunction,context);
  context.xxSetHistoryModalRange(mode);
  return{state,renders};
}

test("All history fits every saved point in the expanded chart",()=>{
  const{state,renders}=runRangeAction({
    full:Array.from({length:149},(_,index)=>index),
    recentCount:20,
    start:129,
    end:149
  },"all");
  assert.equal(state.start,0);
  assert.equal(state.end,149);
  assert.equal(renders,1);
});

test("Recent window restores the chart's initial latest-point range",()=>{
  const{state,renders}=runRangeAction({
    full:Array.from({length:176},(_,index)=>index),
    recentCount:8,
    start:0,
    end:176
  },"recent");
  assert.equal(state.start,168);
  assert.equal(state.end,176);
  assert.equal(renders,1);
});

test("unknown history range actions do not alter the chart",()=>{
  const{state,renders}=runRangeAction({
    full:[1,2,3,4],
    recentCount:2,
    start:2,
    end:4
  },"unknown");
  assert.equal(state.start,2);
  assert.equal(state.end,4);
  assert.equal(renders,0);
});

test("expanded chart exposes all-history and recent-window controls",()=>{
  assert.match(page,/data-xx-modal-history-range="all">All history/);
  assert.match(page,/data-xx-modal-history-range="recent">Recent window/);
});

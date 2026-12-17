import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const tick=()=>new Promise(r=>setTimeout(r,0));
class Element{
 constructor(tag='div'){this.tag=tag;this.children=[];this.listeners={};this.hidden=false;this.disabled=false;this.value='';this.checked=false;this._text='';this.classList={contains:()=>false};}
 get textContent(){return this._text+this.children.map(c=>c.textContent??String(c)).join('');}
 set textContent(v){this._text=String(v);this.children=[];}
 append(...c){this.children.push(...c);}
 addEventListener(t,f){(this.listeners[t]||=[]).push(f);}
 async fire(t,e={preventDefault(){}}){for(const f of this.listeners[t]||[])await f(e);await tick();}
 click(){if(!this.disabled)return this.fire('click');}
 reportValidity(){return true;}
 querySelectorAll(){let out=[];for(const c of this.children){if(c.tag==='button'||c.tag==='input')out.push(c);if(c.querySelectorAll)out.push(...c.querySelectorAll());}return out;}
 focus(){}select(){}
}
function sandbox(html,js,extra={}){
 const ids=Object.fromEntries([...readFileSync(html,'utf8').matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
 for(const m of readFileSync(html,'utf8').matchAll(/<([\w-]+)[^>]*\bid="([^"]+)"[^>]*>/g)){
   const el=ids[m[2]];el.tag=m[1];el.hidden=/\bhidden\b/.test(m[0]);el.disabled=/\bdisabled\b/.test(m[0]);const v=m[0].match(/\bvalue="([^"]+)"/);if(v)el.value=v[1];}
 const window={confirm:()=>true,addEventListener(){},...extra};
 const ctx={window,document:{getElementById:id=>ids[id]??null,createElement:t=>new Element(t),body:new Element('body')},URL,AbortSignal,Date,setTimeout,navigator:{clipboard:{writeText:async()=>{}}},...extra};
 vm.runInNewContext(readFileSync(js,'utf8'),ctx);
 return ids;
}
const ownerClient=(owner,rpc,events)=>({auth:{getUser:async()=>({data:{user:{id:'u',email_confirmed_at:'x'}}}),onAuthStateChange:f=>events.cb=f},from:()=>({select:()=>({eq:()=>({single:async()=>({data:{is_admin:owner}})})})}),rpc});
let calls=[],events={};
let admin=sandbox('calendar-api-admin.html','calendar-developer-admin.js',{psdSupabase:ownerClient(false,async(...a)=>calls.push(a),events)});
await tick();assert.equal(admin['psd-developer-admin'].hidden,true);assert.equal(calls.length,0);
let available=false;
const scenario={delivery:{api_verified:false,api_enabled:false,widget_verified:false,widget_enabled:false},api_accounts:[],widgets:[],blocked_origins:[]};
admin=sandbox('calendar-api-admin.html','calendar-developer-admin.js',{psdSupabase:ownerClient(true,async(n,a)=>{calls.push([n,a]);return available?{data:n==='psd_developer_admin_v2'?scenario:{updated:true}}:{error:'unavailable'}},events)});
await tick();assert.match(admin['psd-dev-admin-state'].textContent,/not installed/);assert.equal(admin['psd-dev-admin-refresh'].disabled,false);
available=true;await admin['psd-dev-admin-refresh'].click();assert.equal(admin['psd-dev-api-toggle'].disabled,true);
scenario.delivery.api_verified=true;scenario.api_accounts=[{id:1,full_name:'Alice <script>',email:'a@x.com',daily_requests:500,enabled:false,daily_limit:500,minute_limit:20}];
scenario.widgets=[{id:'a',origin:'https://example.com',enabled:true,loads:3,terms_version:'2026-12-15'}];
await admin['psd-dev-admin-refresh'].click();assert.equal(admin['psd-dev-api-toggle'].disabled,false);assert.equal(admin['psd-dev-widget-toggle'].disabled,true);assert.match(admin['psd-dev-api-accounts'].textContent,/Alice <script>/);
const find=(e,t)=>e.querySelectorAll().find(x=>x.textContent===t);
await find(admin['psd-dev-api-accounts'],'Authorize access').click();assert(calls.some(c=>c[0]==='psd_developer_admin_access_v2'&&c[1].p_daily===500));
await find(admin['psd-dev-widget-installs'],'Disable installation').click();assert(calls.some(c=>c[0]==='psd_developer_admin_widget_v2'&&c[1].p_enabled===false));
admin['psd-dev-block-origin'].value='https://example.com';await admin['psd-dev-block-form'].fire('submit');assert(calls.some(c=>c[0]==='psd_developer_admin_origin_v2'));
events.cb('SIGNED_OUT');assert.equal(admin['psd-developer-admin'].hidden,true);assert.equal(admin['psd-dev-api-accounts'].textContent,'');
available=false;const secret='psd_live_'+'a'.repeat(64);
const model={api_enabled:false,application:{status:'approved'},entitlement:{enabled:true,daily_limit:1000,minute_limit:30,today_used:7,key_prefix:null}};
let acct=sandbox('account.html','calendar-developer-account.js',{psdSupabase:ownerClient(true,async(n,a)=>{
 if(n==='psd_developer_account_v2')return available?{data:model}:{error:'missing'};
 if(n==='psd_api_intake_status_v1')return {data:{open:false,application:{status:'pending'}}};
 if(n==='psd_developer_key_v2'){if(a.p_action==='generate'){model.entitlement.key_prefix=secret.slice(0,17);return {data:{key:secret}};}model.entitlement.key_prefix=null;return {data:{revoked:true}};}throw Error(n);
},events)});
await tick();assert.match(acct['psd-developer-account-details'].textContent,/pending/);assert.equal(acct['psd-developer-key-actions'].hidden,true);
available=true;events.cb('SIGNED_IN');await tick();await tick();assert.match(acct['psd-developer-account-details'].textContent,/7 \/ 1000/);assert.equal(acct['psd-developer-generate'].disabled,true);
model.api_enabled=true;events.cb('SIGNED_IN');await tick();await tick();await acct['psd-developer-generate'].click();
assert.equal(acct['psd-developer-key-box'].hidden,false);assert.equal(acct['psd-developer-key-value'].value,secret);
await acct['psd-developer-dismiss'].click();assert.equal(acct['psd-developer-key-value'].value,'');
await acct['psd-developer-revoke'].click();assert.match(acct['psd-developer-account-status'].textContent,/revoked/);events.cb('SIGNED_OUT');assert.equal(acct['psd-developer-account-details'].hidden,true);
let enabled=false,registered=[];
const widgetMock=async(url,opt)=>({ok:true,json:async()=>{if(url==='calendar-widget-release.json')return {enabled,terms_version:'2026-12-15',endpoint:'/widget/calendar.html'};registered.push(JSON.parse(opt.body));return {origin:'https://example.com',id:'11111111-1111-4111-8111-111111111111'};}});
let widget=sandbox('calendar-widget.html','calendar-widget-install.js',{fetch:widgetMock});await tick();
widget['widget-accept-terms'].checked=true;widget['widget-origin'].value='https://example.com';await widget['widget-origin'].fire('input');assert.equal(widget['widget-generate-code'].disabled,true);
enabled=true;widget=sandbox('calendar-widget.html','calendar-widget-install.js',{fetch:widgetMock});await tick();
widget['widget-origin'].value='https://example.com';await widget['widget-origin'].fire('input');assert.equal(widget['widget-generate-code'].disabled,true);
widget['widget-accept-terms'].checked=true;widget['widget-origin'].value='https://example.com/path';await widget['widget-origin'].fire('input');assert.equal(widget['widget-generate-code'].disabled,true);
widget['widget-origin'].value='https://example.com';await widget['widget-origin'].fire('input');await widget['widget-generate-code'].click();
assert.equal(widget['widget-code-wrap'].hidden,false);assert.match(widget['widget-embed-code'].value,/installation=11111111-1111-4111-8111-111111111111/);assert.equal(registered[0].accepted,true);
widget['widget-accept-terms'].checked=false;await widget['widget-accept-terms'].fire('change');assert.equal(widget['widget-code-wrap'].hidden,true);assert.equal(widget['widget-embed-code'].value,'');
console.log('PASS: 10 isolated UI state groups (mock DOM, no production network)');

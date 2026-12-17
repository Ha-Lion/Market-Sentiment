(function(){
"use strict";
const $=id=>document.getElementById(id),root=$("psd-developer-admin"),state=$("psd-dev-admin-state"),
 access=$("psd-dev-admin-access"),client=window.psdSupabase;
if(!root||!client)return;
let data=null,busy=false,owner=false,sequence=0;
const rpc=async(name,args={})=>{const r=await client.rpc(name,args);if(r.error)throw Error("Request not confirmed");return r.data;};
function line(parent,label,value){const p=document.createElement("p");p.textContent=label+": "+String(value??"—");parent.append(p);}
function button(title,fn){const b=document.createElement("button");b.type="button";b.className="psd-dev-button";b.textContent=title;b.addEventListener("click",fn);return b;}
function card(parent,title){const c=document.createElement("article");c.className="psd-api-review";const h=document.createElement("h3");h.textContent=title;c.append(h);parent.append(c);return c;}
function empty(parent,title){const p=document.createElement("p");p.textContent=title;parent.append(p);}
function setDisabled(value){for(const el of access.querySelectorAll("button,input"))el.disabled=value;}
function clear(){sequence++;data=null;access.hidden=true;["psd-dev-api-accounts","psd-dev-widget-installs","psd-dev-widget-blocks"].forEach(id=>$(id).textContent="");setDisabled(true);}
async function mutate(name,args,msg){
 if(!owner||!data||busy||!window.confirm(msg))return;
 busy=true;setDisabled(true);const seq=sequence;
 try{await rpc(name,args);if(sequence===seq)await load();}
 catch{if(sequence===seq){clear();state.textContent="Change not confirmed. Refresh delivery controls before trying again.";}}
 finally{busy=false;if(owner)$("psd-dev-admin-refresh").disabled=false;}
}
function field(parent,label,value,min,max){
 const l=document.createElement("label");l.textContent=label;const input=document.createElement("input");input.type="number";input.min=min;input.max=max;input.step=1;input.required=true;input.value=value;l.append(input);parent.append(l);return input;
}
function render(d){
 data=d;access.hidden=false;setDisabled(false);
 for(const service of ["api","widget"]){
  const enabled=d.delivery[service+"_enabled"]===true,verified=d.delivery[service+"_verified"]===true;
  $(`psd-dev-${service}-state`).textContent=enabled?"Enabled":verified?"Disabled — verified":"Disabled — server verification required";
  const t=$(`psd-dev-${service}-toggle`);t.textContent=(enabled?"Disable ":"Enable ")+service.toUpperCase()+" delivery";t.disabled=!enabled&&!verified;
 }
 const accounts=$("psd-dev-api-accounts"),installs=$("psd-dev-widget-installs"),blocks=$("psd-dev-widget-blocks");
 for(const el of [accounts,installs,blocks])el.textContent="";
 if(!d.api_accounts.length)empty(accounts,"No approved accounts.");
 for(const a of d.api_accounts){
  const c=card(accounts,a.full_name??"Approved account");
  line(c,"Verified email",a.email);line(c,"Application",a.id);line(c,"Requested daily volume",a.daily_requests);
  line(c,"Access",a.enabled===true?"Authorized":a.enabled===false?"Suspended":"Not authorized");
  line(c,"Key",a.key_prefix?a.key_prefix+"…":"No active key");
  line(c,"Requests today (UTC)",a.today_used);line(c,"Total allowed / quota denied",(a.total_requests??0)+" / "+(a.denied_requests??0));line(c,"Last request",a.last_used);
  const grid=document.createElement("div");grid.className="psd-dev-grid";c.append(grid);
  const daily=field(grid,"Daily limit",a.daily_limit??Math.max(1,Math.min(1000,a.daily_requests||1000)),1,1000000);
  const minute=field(grid,"Per-minute limit",a.minute_limit??Math.min(30,Number(daily.value)),1,10000);
  const save=(enabled,revoked)=>{
   if(!daily.reportValidity()||!minute.reportValidity()||Number(minute.value)>Number(daily.value)){state.textContent="Limits must be valid; minute limit cannot exceed daily limit.";return;}
   mutate("psd_developer_admin_access_v2",{p_id:a.id,p_enabled:enabled,p_daily:Number(daily.value),p_minute:Number(minute.value),p_revoke:revoked},revoked?"Revoke this key?":enabled?"Authorize access with these limits?":"Suspend API access?");
  };
  c.append(button(a.enabled?"Save limits":"Authorize access",()=>save(true,false)));
  if(a.enabled)c.append(button("Suspend",()=>save(false,false)));
  if(a.key_prefix)c.append(button("Revoke key",()=>save(a.enabled===true,true)));
 }
 if(!d.widgets.length)empty(installs,"No widget installations.");
 if(!d.blocked_origins.length)empty(blocks,"No blocked origins.");
 for(const b of d.blocked_origins){
  const c=card(blocks,b.origin);line(c,"Blocked",b.blocked_at);c.append(button("Unblock",()=>mutate("psd_developer_admin_origin_v2",{p_origin:b.origin,p_blocked:false},"Unblock this origin?")));
 }
 for(const w of d.widgets){
  const c=card(installs,w.origin);line(c,"Installation",w.id);line(c,"Status",w.enabled?"Enabled":"Disabled");line(c,"Accepted terms",w.terms_version);line(c,"Accepted at",w.accepted_at);line(c,"Authorized loads",w.loads);line(c,"Last loaded",w.last_loaded);
  c.append(button(w.enabled?"Disable installation":"Enable installation",()=>mutate("psd_developer_admin_widget_v2",{p_id:w.id,p_enabled:!w.enabled},"Change installation status?")));
 }
 state.textContent="Delivery controls loaded. Lists show up to 200 recent records in each category.";
}
async function load(){
 if(!owner)return;const seq=++sequence;state.textContent="Loading delivery controls…";
 try{const d=await rpc("psd_developer_admin_v2");if(seq!==sequence||!owner)return;
  if(!d?.delivery||!Array.isArray(d.api_accounts)||!Array.isArray(d.widgets)||!Array.isArray(d.blocked_origins))throw Error("Invalid response");
  render(d);
 }catch{if(seq===sequence){clear();state.textContent="Delivery management backend is not installed or access is not authorized.";}}
}
$("psd-dev-admin-refresh").addEventListener("click",load);
for(const svc of ["api","widget"]){
 $(`psd-dev-${svc}-toggle`).addEventListener("click",()=>{if(!data)return;const enabled=!data.delivery[svc+"_enabled"];mutate("psd_developer_admin_switch_v2",{p_service:svc,p_enabled:enabled},(enabled?"Enable ":"Disable ")+svc+" delivery?");});
}
$("psd-dev-block-form").addEventListener("submit",e=>{
 e.preventDefault();let origin;
 try{const u=new URL($("psd-dev-block-origin").value);if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash||!u.hostname.includes("."))throw Error();origin=u.origin;}
 catch{state.textContent="Enter an HTTPS origin only, for example https://example.com.";return;}
 mutate("psd_developer_admin_origin_v2",{p_origin:origin,p_blocked:true},"Block all widget installations for this origin?");
});
client.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){owner=false;clear();root.hidden=true;}});
(async()=>{
 try{const u=await client.auth.getUser();if(u.error||!u.data?.user)return;
  const p=await client.from("profiles").select("is_admin").eq("id",u.data.user.id).single();
  if(p.error||p.data?.is_admin!==true)return;
  owner=true;root.hidden=false;await load();
 }catch{root.hidden=true;}
})();
})();

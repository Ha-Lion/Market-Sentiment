(function(){
"use strict";
const $=id=>document.getElementById(id),client=window.psdSupabase;
async function rpc(name,args={}){const result=await client.rpc(name,args);if(result.error)throw Error("Request unavailable");return result.data;}
async function user(){const r=await client?.auth.getUser();return r?.error?null:r?.data?.user;}
function button(text,fn){const b=document.createElement("button");b.type="button";b.className="psd-dev-button";b.textContent=text;b.addEventListener("click",()=>{if(!b.disabled)fn(b);});return b;}
function info(parent,label,value){const p=document.createElement("p");p.textContent=label+": "+String(value??"—");parent.append(p);}
async function initKeys(){
 const status=$("psd-key-status"),issue=$("psd-key-issue"),revoke=$("psd-key-revoke"),reveal=$("psd-key-reveal"),value=$("psd-key-value"),infoNode=$("psd-key-info");
 let state=null,busy=false;
 function clear(){value.value="";reveal.hidden=true;}
 async function load(){
  issue.disabled=true;revoke.disabled=true;state=null;
  const data=await rpc("psd_api_key_status_v2");
  if(typeof data?.open!=="boolean"||typeof data.approved!=="boolean")throw Error("Invalid key status");
  state=data;infoNode.textContent=data.key?"Key ending "+data.key.hint+" · "+(data.key.active?"Active":"Revoked")+" · "+data.key.daily_limit+"/day · "+data.key.minute_limit+"/minute":"No key issued.";
  issue.disabled=busy||!data.open||!data.approved||data.key?.active===false;revoke.disabled=busy||data.key?.active!==true;
  status.textContent=!data.approved?"An approved API application is required.":!data.open?"API delivery is closed.":data.key?.active===false?"Key revoked. Contact PSD to request reinstatement.":"Approved access confirmed.";
 }
 issue.addEventListener("click",async()=>{
  if(issue.disabled||busy||!state?.approved||!state.open)return;
  if(state.key?.active&&!window.confirm("Rotate this key? The current key will stop working."))return;
  clear();busy=true;issue.disabled=true;revoke.disabled=true;
  try{const r=await rpc("psd_api_key_issue_v2");if(!/^psd_api_[a-f0-9]{64}$/.test(r?.key||""))throw Error("Unconfirmed key");
   // Do not store credentials in URLs, analytics, logs, browser storage or history.
   value.value=r.key;reveal.hidden=false;status.textContent="New key issued. Copy it now.";
   busy=false;try{await load();}catch{status.textContent="Key issued; status refresh unavailable. Copy it before leaving.";}
  }catch{busy=false;clear();status.textContent="Key issuance not confirmed. Reload to check status before retrying.";}
 });
 revoke.addEventListener("click",async()=>{
  if(revoke.disabled||busy||!window.confirm("Revoke your key? This disables API access until PSD reinstates it."))return;
  clear();busy=true;issue.disabled=true;revoke.disabled=true;
  try{const r=await rpc("psd_api_key_revoke_v2");if(r?.active!==false)throw Error("Unconfirmed");busy=false;await load();status.textContent="API key revoked.";}catch{busy=false;status.textContent="Revocation not confirmed. Reload to check the current state.";}
 });
 $("psd-key-hide").addEventListener("click",clear);
 $("psd-key-copy").addEventListener("click",async()=>{if(reveal.hidden||!value.value)return;try{await navigator.clipboard.writeText(value.value);status.textContent="Key copied.";}catch{value.focus();value.select();status.textContent="Copy the selected key manually.";}});
 window.addEventListener("pagehide",clear);
 try{const u=await user();if(!u?.email_confirmed_at){status.textContent="Sign in with a verified account.";return;}await load();}catch{status.textContent="Credential service is not installed or verified.";}
}
async function initAdmin(){
 const status=$("psd-service-admin-status"),controls=$("psd-service-admin-controls"),list=$("psd-service-admin-list"),toggle=$("psd-service-toggle"),refresh=$("psd-service-refresh"),service=status.dataset.service==="widget"?"widget":"api";
 let state=null,busy=false;
 async function load(){
  state=null;toggle.disabled=true;list.textContent="";
  const data=await rpc(service==="api"?"psd_api_admin_keys_v2":"psd_widget_admin_list_v2");
  const entries=service==="api"?data?.keys:data?.widgets;
  if(typeof data?.open!=="boolean"||typeof data.verified!=="boolean"||!Array.isArray(entries)||data.open&&!data.verified)throw Error("Invalid delivery state");
  state=data;toggle.textContent=data.open?"Close "+service+" delivery":"Open "+service+" delivery";toggle.disabled=busy||(!data.verified&&!data.open);
  status.textContent=data.open?"Delivery open.":data.verified?"Delivery closed.":"Delivery closed pending operator verification.";
  for(const x of entries){
   const card=document.createElement("article");card.className="psd-api-review";info(card,"Verified account",x.email);
   if(service==="api"){
    info(card,"Key ending",x.key_hint);info(card,"State",x.active?"Active":"Revoked");info(card,"Last request",x.last_used_at);info(card,"Current UTC-day bucket requests",x.day_used);
    const daily=document.createElement("input"),minute=document.createElement("input");
    for(const [label,input,val,max] of [["Daily limit",daily,x.daily_limit,1000000],["Minute limit",minute,x.minute_limit,10000]]){
     const lab=document.createElement("label");lab.textContent=label;input.type="number";input.min=1;input.max=max;input.step=1;input.value=val;lab.append(input);card.append(lab);
    }
    const save=async(b,rev)=>{if(!daily.reportValidity()||!minute.reportValidity()||!window.confirm(rev?"Revoke this API key?":"Update these request limits?"))return;b.disabled=true;try{const r=await rpc("psd_api_admin_key_set_v2",{p_user_id:x.user_id,p_revoke:rev,p_daily:Number(daily.value),p_minute:Number(minute.value)});if(r?.updated!==true)throw Error("Unconfirmed");await load();}catch{status.textContent="Action not confirmed; refresh before retrying.";b.disabled=false;}};
    card.append(button("Save limits",b=>save(b,false)));if(x.active)card.append(button("Revoke key",b=>save(b,true)));else card.append(button("Reinstate (new key required)",async b=>{if(!window.confirm("Reinstate access? The previous key remains invalid; the member must issue a new key."))return;b.disabled=true;try{const r=await rpc("psd_api_admin_reinstate_v2",{p_user_id:x.user_id});if(r?.updated!==true)throw Error("Unconfirmed");await load();}catch{status.textContent="Reinstatement not confirmed; refresh before retrying.";b.disabled=false;}}));
   }else{
    info(card,"Registered website",x.origin);info(card,"Status",x.status);info(card,"Terms version",x.terms_version);info(card,"Accepted",x.accepted_at);
    if(x.status==="active"||x.status==="suspended"){const next=x.status==="active"?"suspended":"active";
     card.append(button(next==="suspended"?"Suspend":"Reinstate",async b=>{if(!window.confirm("Change Widget status to "+next+"?"))return;b.disabled=true;try{const r=await rpc("psd_widget_admin_set_v2",{p_id:x.id,p_status:next});if(r?.status!==next)throw Error("Unconfirmed");await load();}catch{status.textContent="Action not confirmed; refresh before retrying.";b.disabled=false;}}));
    }
   }
   list.append(card);
  }
  if(!entries.length)list.textContent="No registered credentials.";
 }
 async function safeLoad(){try{await load();}catch{state=null;toggle.disabled=true;status.textContent="Delivery backend not installed or verified.";}}
 try{const u=await user();if(!u?.email_confirmed_at){status.textContent="Verified owner login required.";return;}const p=await client.from("profiles").select("is_admin").eq("id",u.id).single();if(p.error||p.data?.is_admin!==true){status.textContent="Owner access required.";return;}
  controls.hidden=false;
  refresh.addEventListener("click",safeLoad);toggle.addEventListener("click",async()=>{
   if(toggle.disabled||busy||!state||!window.confirm((state.open?"Close":"Open")+" "+service+" delivery?"))return;
   const next=!state.open;busy=true;toggle.disabled=true;
   try{const r=await rpc("psd_developer_admin_set_delivery_v2",{p_service:service,p_open:next});if(r?.open!==next)throw Error("Unconfirmed");busy=false;await safeLoad();}catch{busy=false;state=null;status.textContent="Delivery change not confirmed. Refresh to check status.";}
  });await safeLoad();
 }catch{status.textContent="Owner access could not be verified.";}
}
if($("psd-key-panel"))initKeys();if($("psd-service-admin-status"))initAdmin();
})();

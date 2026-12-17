(function(){
"use strict";
const $=id=>document.getElementById(id);
const root=$("developer-services"),status=$("psd-developer-account-status"),details=$("psd-developer-account-details"),
 actions=$("psd-developer-key-actions"),gen=$("psd-developer-generate"),revoke=$("psd-developer-revoke"),
 box=$("psd-developer-key-box"),key=$("psd-developer-key-value"),copy=$("psd-developer-copy"),dismiss=$("psd-developer-dismiss"),client=window.psdSupabase;
if(!root||!client)return;
let current=null,busy=false,generation=0;
const rpc=async(name,args={})=>{const r=await client.rpc(name,args);if(r.error)throw Error("Request not confirmed");return r.data;};
function hideKey(){key.value="";box.hidden=true;}
function lock(){current=null;gen.disabled=true;revoke.disabled=true;actions.hidden=true;details.hidden=true;details.textContent="";hideKey();}
function line(label,value){const p=document.createElement("p");p.className="psd-help";p.textContent=label+": "+String(value??"—");details.append(p);}
function showControls(){
 const e=current?.entitlement;
 actions.hidden=!e;
 gen.disabled=busy||current?.api_enabled!==true||e?.enabled!==true;
 revoke.disabled=busy||!e?.key_prefix;
 gen.textContent=e?.key_prefix?"Rotate API key":"Generate API key";
}
function show(d){
 current=d;details.textContent="";details.hidden=false;
 line("Application",d.application?.status??"Not submitted");
 if(d.application?.review_note)line("Review note",d.application.review_note);
 const e=d.entitlement;
 if(e){
  line("Access",e.enabled?"Authorized — "+(d.api_enabled?"delivery enabled":"delivery not open"):"Suspended");
  line("Daily requests",e.today_used+" / "+e.daily_limit+" (UTC)");
  line("Requests per minute",e.minute_limit);
  line("Key",e.key_prefix?e.key_prefix+"…":"Not generated");
  if(e.last_used)line("Last request",new Date(e.last_used).toLocaleString());
 }
 status.textContent=d.application?.status==="approved"&&!e?"Application approved; waiting for access authorization.":d.api_enabled?"API delivery available to approved accounts.":"API delivery is not open yet.";
 showControls();
}
async function load(){
 const seq=++generation;
 try{
  const u=await client.auth.getUser();
  if(seq!==generation)return false;
  if(u.error||!u.data?.user?.email_confirmed_at){lock();status.textContent="A verified PSD account is required for API access.";return false;}
  let d;
  try{d=await rpc("psd_developer_account_v2");}
  catch{
   const intake=await rpc("psd_api_intake_status_v1");
   d={api_enabled:false,application:intake?.application??null,entitlement:null};
  }
  if(seq!==generation)return false;
  if(!d||typeof d.api_enabled!=="boolean")throw Error("Unavailable");
  show(d);return true;
 }catch{if(seq===generation){lock();status.textContent="Developer service status is not available yet.";}return false;}
}
async function change(action){
 if(busy||!current?.entitlement||(action==="generate"?gen.disabled:revoke.disabled))return;
 const msg=action==="generate"?(current.entitlement.key_prefix?"Rotate your key? The previous key will stop working.":"Generate your confidential API key?"):"Revoke this key immediately?";
 if(!window.confirm(msg))return;
 busy=true;hideKey();showControls();const seq=generation;
 try{
  const reply=await rpc("psd_developer_key_v2",{p_action:action});
  if(seq!==generation)return;
  if(action==="generate"&&!/^psd_live_[a-f0-9]{64}$/.test(reply?.key??""))throw Error("No confirmed key");
  if(action==="revoke"&&reply?.revoked!==true)throw Error("No confirmation");
  const ok=await load();
  if(ok&&action==="generate"&&current?.entitlement?.key_prefix&&reply.key.startsWith(current.entitlement.key_prefix)){
   key.value=reply.key;box.hidden=false;status.textContent="API key generated. Copy it now.";
  }else if(ok&&action==="revoke")status.textContent="API key revoked.";
 }catch{if(seq===generation){status.textContent="Key operation was not confirmed. Refresh before trying again.";lock();}}
 finally{busy=false;showControls();}
}
gen.addEventListener("click",()=>change("generate"));
revoke.addEventListener("click",()=>change("revoke"));
dismiss.addEventListener("click",hideKey);
copy.addEventListener("click",async()=>{if(box.hidden||!key.value)return;try{await navigator.clipboard.writeText(key.value);status.textContent="API key copied.";}catch{key.focus();key.select();status.textContent="Copy the selected key manually.";}});
window.addEventListener("pagehide",hideKey);
client.auth.onAuthStateChange((event)=>{if(event==="SIGNED_OUT"){generation++;lock();status.textContent="Sign in to manage API access.";}else if(event==="SIGNED_IN"){hideKey();setTimeout(load,0);}});
load();
})();

(function(){
"use strict";
const $=id=>document.getElementById(id),client=window.psdSupabase;
const accept=$("widget-accept-terms"),generate=$("widget-generate-code"),copy=$("widget-copy-code"),status=$("widget-install-status"),wrap=$("widget-code-wrap"),code=$("widget-embed-code"),origin=$("widget-origin"),account=$("widget-account-status"),registrations=$("widget-registrations");
if(!accept||!generate||!copy||!status||!wrap||!code||!origin||!account||!registrations)return;
const termsVersion="2026-12-15",uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
let release=null,verified=false,open=false,busy=false;
function clearCode(){code.value="";wrap.hidden=true;copy.disabled=true;}
function normalizedOrigin(){
 try{const u=new URL(origin.value.trim());if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash||u.hostname.includes("..")||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(u.hostname)||u.origin.length>253)return "";return u.origin;}catch{return "";}
}
function sync(){
 clearCode();origin.disabled=!verified||!release||!open||busy;accept.disabled=origin.disabled;
 generate.disabled=origin.disabled||!accept.checked||!normalizedOrigin();
 status.textContent=!verified?"Sign in with a verified PSD account to register a Widget.":!release||!open?"External embedding is not open yet. No code will be issued until the authorized service is launched.":busy?"Registering…":!accept.checked?"Accept the Widget Terms & Conditions to generate your code.":!normalizedOrigin()?"Enter a valid HTTPS website origin.":"Ready to register and generate your embed code.";
}
function bound(value,low,high,fallback){const n=Number(value);return Number.isFinite(n)&&n>0?Math.min(high,Math.max(low,Math.round(n))):fallback;}
function getTheme(){const value=$("widget-theme").value;return value==="dark"||value==="light"?value:document.body.classList.contains("dark-mode")?"dark":"light";}
async function rpc(n,p={}){const r=await client.rpc(n,p);if(r.error)throw Error("Request unavailable");return r.data;}
async function loadRegistrations(){
 const d=await rpc("psd_widget_status_v2");if(typeof d?.open!=="boolean"||!Array.isArray(d.widgets))throw Error("Invalid status");
 open=d.open;registrations.textContent="";
 for(const item of d.widgets){
  const row=document.createElement("p");row.textContent=item.origin+" — "+item.status;
  if(item.status==="active"&&uuid.test(item.id)){
   const select=document.createElement("button");select.type="button";select.className="psd-dev-button";select.textContent="Use this website";select.addEventListener("click",()=>{origin.value=item.origin;accept.checked=false;sync();});row.append(select);
   const revoke=document.createElement("button");revoke.type="button";revoke.className="psd-dev-button";revoke.textContent="Revoke";revoke.addEventListener("click",async()=>{if(revoke.disabled||!window.confirm("Revoke this Widget? Its existing embed code will stop working."))return;revoke.disabled=true;clearCode();try{const r=await rpc("psd_widget_revoke_v2",{p_id:item.id});if(r?.status!=="revoked")throw Error("Unconfirmed");await loadRegistrations();sync();account.textContent="Widget revoked.";}catch{account.textContent="Revocation could not be confirmed. Refresh to check status.";revoke.disabled=false;}});row.append(revoke);
  }
  registrations.append(row);
 }
 if(!d.widgets.length)registrations.textContent="No registered widgets.";
}
async function generateCode(){
 if(generate.disabled||busy||!verified||!open||!release||!accept.checked)return;
 const website=normalizedOrigin();if(!website)return;busy=true;sync();
 try{
  const reg=await rpc("psd_widget_register_v2",{p_origin:website,p_accepted:true,p_terms_version:termsVersion});
  if(!uuid.test(reg?.id)||reg.origin!==website||reg.status!=="active"||reg.terms_version!==termsVersion)throw Error("Unconfirmed registration");
  // Public identifier only: the gateway must enforce active registration and frame-ancestors.
  const url=new URL(release.endpoint,"https://publicsentimentdash.com");url.searchParams.set("id",reg.id);url.searchParams.set("theme",getTheme());
  const width=bound($("widget-width").value,320,1920,1920),height=bound($("widget-height").value,400,1200,760);
  await loadRegistrations();busy=false;sync();
  if(!open||!verified||!release||!accept.checked||normalizedOrigin()!==website)return;
  code.value='<iframe src="'+url.href.replace(/&/g,"&amp;")+'" title="PSD Economic Calendar" width="100%" height="'+height+'" style="width:100%;max-width:'+width+'px;border:0;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>\n<p>Powered by <a href="https://publicsentimentdash.com/economic-calendar.html" target="_blank" rel="noopener noreferrer">Public Sentiment Dash</a></p>';
  wrap.hidden=false;copy.disabled=false;status.textContent="Registration confirmed. Copy the code into the registered website.";
 }catch{busy=false;sync();status.textContent="Registration could not be confirmed. Refresh to check your registered widgets.";generate.disabled=true;}
}
async function copyCode(){if(!release||!verified||!open||!accept.checked||copy.disabled||!code.value)return;try{await navigator.clipboard.writeText(code.value);status.textContent="Embed code copied.";}catch{code.focus();code.select();status.textContent="Copy the selected code manually.";}}
accept.checked=false;accept.addEventListener("change",sync);origin.addEventListener("input",sync);for(const id of ["widget-theme","widget-width","widget-height"])$(id)?.addEventListener("change",sync);
window.addEventListener("psd-theme-change",sync);generate.addEventListener("click",generateCode);copy.addEventListener("click",copyCode);sync();
(async()=>{
 try{const r=await client?.auth.getUser();const u=r?.error?null:r?.data?.user;
  if(!u||!u.email_confirmed_at){account.textContent=u?"Verify your PSD email first.":"A verified PSD account is required.";if(!u)$("widget-login").hidden=false;return;}
  verified=true;account.textContent="Verified PSD account confirmed.";
  try{const res=await fetch("calendar-widget-release.json",{cache:"no-store",credentials:"same-origin"});const d=res.ok?await res.json():null;if(d?.enabled===true&&d.terms_version===termsVersion&&d.endpoint==="/widget/calendar.html")release=d;}catch{}
  await loadRegistrations();
 }catch{account.textContent="Registration service is unavailable. No registration has been submitted.";open=false;}
 finally{sync();}
})();
})();

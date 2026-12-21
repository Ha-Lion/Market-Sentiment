(function(){
"use strict";
const $=id=>document.getElementById(id),client=window.psdSupabase;
const accept=$("widget-accept-terms"),generate=$("widget-generate-code"),copy=$("widget-copy-code"),status=$("widget-install-status"),wrap=$("widget-code-wrap"),code=$("widget-embed-code"),origin=$("widget-origin"),registered=$("widget-registration-list");
const TERMS="2026-12-15",ENDPOINT="https://api-contabo.publicsentimentdash.com/widget/calendar.html";
let available=false,busy=false;
const rpc=async(name,args={})=>{const r=await client.rpc(name,args);if(r.error)throw Error("Request denied");return r.data;};
function clear(){code.value="";wrap.hidden=true;copy.disabled=true;}
function sync(){clear();generate.disabled=!available||busy||!accept.checked||!origin.validity.valid||!origin.value;}
function exactOrigin(raw){const u=new URL(raw.trim());if(u.protocol!=="https:"||u.origin!==raw.trim()||!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z][a-z0-9-]*$/.test(u.origin)||u.origin.includes(".."))throw Error("HTTPS origin required");return u.origin;}
function bound(x,min,max,fallback){const v=Number(x);return Number.isFinite(v)&&v>0?Math.min(max,Math.max(min,Math.round(v))):fallback;}
function theme(){const v=$("widget-theme").value;return v==="dark"||v==="light"?v:document.body.classList.contains("dark-mode")?"dark":"light";}
async function refresh(){
 const res=await rpc("psd_widget_status_v2");if(!res||typeof res.open!=="boolean"||!Array.isArray(res.widgets))throw Error("Unavailable");
 const manifest=await fetch("calendar-widget-release.json",{cache:"no-store",credentials:"same-origin"}).then(r=>{if(!r.ok)throw Error("Unavailable");return r.json();});
 available=res.open===true&&manifest.enabled===true&&manifest.terms_version===TERMS&&manifest.endpoint===ENDPOINT;
 registered.replaceChildren();
 for(const w of res.widgets){
  const row=document.createElement("p");row.append(document.createTextNode(w.origin+" — "+w.status+" "));
  if(w.status==="active"){
   const revoke=document.createElement("button");revoke.type="button";revoke.className="psd-dev-button";revoke.textContent="Revoke";
   revoke.addEventListener("click",async()=>{if(!confirm("Revoke this widget registration?"))return;revoke.disabled=true;try{await rpc("psd_widget_revoke_v2",{p_id:w.id});await refresh();status.textContent="Widget revoked.";}catch{status.textContent="Revocation could not be confirmed.";revoke.disabled=false;}});
   row.append(revoke);
  }
  registered.append(row);
 }
 status.textContent=available?"Enter the exact HTTPS website origin and accept the terms.":"External embedding remains closed.";
 sync();
}
generate.addEventListener("click",async()=>{
 if(generate.disabled)return;
 busy=true;sync();
 try{
  const site=exactOrigin(origin.value);
  const result=await rpc("psd_widget_register_v2",{p_origin:site,p_accepted:accept.checked,p_terms_version:TERMS});
  if(!result||result.origin!==site||result.status!=="active"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(result.id))throw Error("Invalid registration");
  const url=new URL(ENDPOINT);url.searchParams.set("id",result.id);url.searchParams.set("theme",theme());
  const h=bound($("widget-height").value,400,1200,760),w=bound($("widget-width").value,320,1920,1920);
  await refresh();if(!available)throw Error("Closed");
  code.value='<iframe src="'+url.href.replaceAll("&","&amp;")+'" title="PSD Economic Calendar" width="100%" height="'+h+'" style="width:100%;max-width:'+w+'px;border:0;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>\n<p>Powered by <a href="https://publicsentimentdash.com/economic-calendar.html" target="_blank" rel="noopener noreferrer">Public Sentiment Dash</a></p>';
  wrap.hidden=false;copy.disabled=false;status.textContent="Registered embed code ready for "+site+".";
 }catch{clear();status.textContent="Registration not confirmed. Check the origin and service status.";}
 finally{busy=false;generate.disabled=!available||!accept.checked||!origin.validity.valid||!origin.value;}
});
copy.addEventListener("click",async()=>{if(copy.disabled||!code.value)return;try{await navigator.clipboard.writeText(code.value);status.textContent="Embed code copied.";}catch{code.focus();code.select();}});
for(const id of ["widget-origin","widget-theme","widget-width","widget-height","widget-accept-terms"])$(id).addEventListener("input",sync);
window.addEventListener("psd-theme-change",sync);
accept.checked=false;sync();
(async()=>{try{if(!client)throw Error();const r=await client.auth.getUser();if(r.error||!r.data.user?.email_confirmed_at){status.textContent="Sign in with a verified PSD account to register a widget.";return;}await refresh();client.auth.onAuthStateChange((event)=>{if(event==="SIGNED_OUT"){available=false;registered.replaceChildren();sync();status.textContent="Sign in to register a widget.";}});}catch{status.textContent="Widget registration is unavailable; no code issued.";}})();
})();

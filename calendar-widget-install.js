(function(){
"use strict";
const $=id=>document.getElementById(id);
const accept=$("widget-accept-terms"),originField=$("widget-origin"),generate=$("widget-generate-code"),copy=$("widget-copy-code"),status=$("widget-install-status"),wrap=$("widget-code-wrap"),code=$("widget-embed-code");
if(!accept||!originField||!generate||!copy||!status||!wrap||!code)return;
const configFields=["widget-theme","widget-width","widget-height","widget-origin"];
const termsVersion="2026-12-15";
let release=null,busy=false,revision=0;
const closedMessage="External embedding is not open yet. No code will be issued until the authorized widget service is launched.";
function validOrigin(){
 try{
  const u=new URL(originField.value.trim());
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash||u.origin.length>253||!u.hostname.includes(".")||!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(u.hostname))return null;
  return u.origin;
 }catch{return null;}
}
function clearCode(){code.value="";wrap.hidden=true;copy.disabled=true;}
function sync(){
 revision++;clearCode();
 generate.disabled=busy||!release||!accept.checked||!validOrigin();
 status.textContent=!release?closedMessage:!accept.checked?"Accept the Widget Terms & Conditions to generate your code.":!validOrigin()?"Enter a valid HTTPS website origin.":"Ready to generate your embed code.";
}
function bound(value,low,high,fallback){const n=Number(value);return Number.isFinite(n)&&n>0?Math.min(high,Math.max(low,Math.round(n))):fallback;}
function getTheme(){const value=$("widget-theme").value;return value==="dark"||value==="light"?value:document.body.classList.contains("dark-mode")?"dark":"light";}
async function generateCode(){
 const origin=validOrigin();if(!release||!accept.checked||generate.disabled||!origin||busy)return;
 const seq=revision;busy=true;generate.disabled=true;status.textContent="Registering your widget installation…";
 try{
  const res=await fetch("/widget/register",{method:"POST",credentials:"omit",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({origin,accepted:true,terms_version:termsVersion}),signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error();const d=await res.json();
  if(!d||d.origin!==origin||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(d.id??""))throw Error();
  if(seq!==revision||!accept.checked)return;
  const width=bound($("widget-width").value,320,1920,1920),height=bound($("widget-height").value,400,1200,760);
  const url=new URL(release.endpoint,"https://publicsentimentdash.com");
  url.searchParams.set("installation",d.id);url.searchParams.set("theme",getTheme());
  code.value='<iframe src="'+url.href.replace(/&/g,"&amp;")+'" title="PSD Economic Calendar" width="100%" height="'+height+'" style="width:100%;max-width:'+width+'px;border:0;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>\n<p>Powered by <a href="https://publicsentimentdash.com/economic-calendar.html" target="_blank" rel="noopener noreferrer">Public Sentiment Dash</a></p>';
  wrap.hidden=false;copy.disabled=false;status.textContent="Your embed code is ready. Copy it into your website’s HTML block.";
 }catch{if(seq===revision)status.textContent="Widget registration could not be confirmed. No embed code was issued.";}
 finally{busy=false;generate.disabled=!release||!accept.checked||!validOrigin();}
}
async function copyCode(){
 if(!release||!accept.checked||copy.disabled||!code.value)return;
 try{await navigator.clipboard.writeText(code.value);status.textContent="Embed code copied.";}
 catch{code.focus();code.select();status.textContent="Select and copy the code manually (Ctrl+C or Command+C).";}
}
accept.checked=false;
accept.addEventListener("change",sync);
for(const id of configFields)$(id)?.addEventListener(id==="widget-origin"?"input":"change",sync);
window.addEventListener("psd-theme-change",sync);
generate.addEventListener("click",generateCode);copy.addEventListener("click",copyCode);sync();
(async()=>{
 try{
  const res=await fetch("calendar-widget-release.json",{cache:"no-store",credentials:"same-origin"});
  if(!res.ok)return;
  const data=await res.json();
  if(data.enabled===true&&data.terms_version===termsVersion&&data.endpoint==="/widget/calendar.html")release=data;
 }catch{release=null;}
 sync();
})();
})();

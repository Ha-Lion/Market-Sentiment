(function(){
"use strict";
const $=id=>document.getElementById(id);
const accept=$("widget-accept-terms"),generate=$("widget-generate-code"),copy=$("widget-copy-code"),status=$("widget-install-status"),wrap=$("widget-code-wrap"),code=$("widget-embed-code");
if(!accept||!generate||!copy||!status||!wrap||!code)return;
const configFields=["widget-theme","widget-width","widget-height"];
const termsVersion="2026-12-15";
let release=null;
const closedMessage="External embedding is not open yet. No code will be issued until the authorized widget service is launched.";
function clearCode(){code.value="";wrap.hidden=true;copy.disabled=true;}
function sync(){
 clearCode();
 generate.disabled=!release||!accept.checked;
 status.textContent=!release?closedMessage:!accept.checked?"Accept the Widget Terms & Conditions to generate your code.":"Ready to generate your embed code.";
}
function bound(value,low,high,fallback){const n=Number(value);return Number.isFinite(n)&&n>0?Math.min(high,Math.max(low,Math.round(n))):fallback;}
function getTheme(){const value=$("widget-theme").value;return value==="dark"||value==="light"?value:document.body.classList.contains("dark-mode")?"dark":"light";}
function generateCode(){
 if(!release||!accept.checked||generate.disabled)return;
 const width=bound($("widget-width").value,320,1920,1920),height=bound($("widget-height").value,400,1200,760);
 const url=new URL(release.endpoint,"https://publicsentimentdash.com");
 url.searchParams.set("theme",getTheme());
 // Numeric bounds and fixed-origin endpoint prevent arbitrary HTML injection.
 code.value='<iframe src="'+url.href+'" title="PSD Economic Calendar" width="100%" height="'+height+'" style="width:100%;max-width:'+width+'px;border:0;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>\n<p>Powered by <a href="https://publicsentimentdash.com/economic-calendar.html" target="_blank" rel="noopener noreferrer">Public Sentiment Dash</a></p>';
 wrap.hidden=false;copy.disabled=false;status.textContent="Your embed code is ready. Copy it into your website’s HTML block.";
}
async function copyCode(){
 if(!release||!accept.checked||copy.disabled||!code.value)return;
 try{await navigator.clipboard.writeText(code.value);status.textContent="Embed code copied.";}
 catch{code.focus();code.select();status.textContent="Select and copy the code manually (Ctrl+C or Command+C).";}
}
accept.checked=false;
accept.addEventListener("change",sync);
for(const id of configFields)$(id)?.addEventListener("change",sync);
window.addEventListener("psd-theme-change",sync);
generate.addEventListener("click",generateCode);
copy.addEventListener("click",copyCode);
sync();
// This manifest controls only the installation UI. The future dedicated
// widget endpoint must independently enforce launch, framing, and access policy.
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
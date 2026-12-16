(function(){
"use strict";
const $=id=>document.getElementById(id);
const frame=$("widget-calendar-frame"),preview=$("widget-preview"),status=$("widget-preview-status");
const original=new URL("economic-calendar.html",location.href);
function dimensions(){
 preview.style.width=Math.min(1920,Math.max(320,Number($("widget-width").value)||1920))+"px";
 frame.style.height=Math.min(1200,Math.max(400,Number($("widget-height").value)||760))+"px";
}
function selectedTheme(){const choice=$("widget-theme").value;return choice==="site"?(document.body.classList.contains("dark-mode")?"dark":"light"):choice;}
function apply(){
 dimensions();
 const theme=selectedTheme();preview.dataset.theme=theme;
 try{
  const win=frame.contentWindow,doc=frame.contentDocument;
  if(!doc||win.location.origin!==original.origin||win.location.pathname!==original.pathname)return;
  if(!doc.querySelector(".ec-page .ec-table")||!win.PSDTheme)return;
  // Keep the entire original calendar DOM, styles, data loading and event
  // handlers. Only remove duplicate surrounding navigation inside this frame.
  if(!doc.getElementById("psd-widget-preview-navigation")){
   const style=doc.createElement("style");style.id="psd-widget-preview-navigation";
   style.textContent="#site-header,.psd-shared-header,.ec-developer-links{display:none!important;}";
   doc.head.append(style);
  }
  win.PSDTheme.applyTheme(theme,false);
  status.textContent="Original Economic Calendar loaded. All data and controls use the calendar’s existing application.";
 }catch{status.textContent="Preview cannot be accessed. Use Open full calendar.";}
}
frame.addEventListener("load",()=>{
 try{
  if(frame.contentWindow.location.origin!==original.origin||frame.contentWindow.location.pathname!==original.pathname){
   status.textContent="The preview navigated away from the calendar. Open the full calendar or reload the widget page.";return;
  }
  if(!frame.contentDocument?.querySelector(".ec-page .ec-table")){
   status.textContent="The original calendar did not load. Use Open full calendar.";return;
  }
 }catch{status.textContent="The original calendar could not be framed. Use Open full calendar.";return;}
 apply();
});
for(const id of ["widget-theme","widget-width","widget-height"])$(id).addEventListener("change",apply);
window.addEventListener("psd-theme-change",apply);
dimensions();apply();
})();
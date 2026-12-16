(function(){
"use strict";
const $=id=>document.getElementById(id),NS="http://www.w3.org/2000/svg";
const rows=[
 {date:"2030-01-08T13:30:00Z",country:"US",flag:"🇺🇸",frequency:"Monthly",category:"Inflation & Prices",impact:"High",event:"Consumer Price Index (YoY)",unit:"%",previous:"2.8",forecast:"2.7",actual:"2.7",revised:"—",ai:"2.6",accuracy:"96.3%",band:"0",assets:["USD","S&P 500","Gold"],history:[3.1,3,2.9,2.8,2.7]},
 {date:"2030-01-08T07:00:00Z",country:"UK",filter:"GB",flag:"🇬🇧",frequency:"Monthly",category:"Inflation & Prices",impact:"Medium",event:"Retail Price (YoY)",unit:"%",previous:"4.2",forecast:"4.1",actual:"4.0",revised:"—",ai:"4.2",accuracy:"95.0%",band:"0",assets:["GBP","FTSE 100"],history:[4.5,4.4,4.2,4.1,4]},
 {date:"2030-01-08T23:50:00Z",country:"JP",flag:"🇯🇵",frequency:"Monthly",category:"Economic Growth & Production",impact:"Medium",event:"Industrial Production (MoM)",unit:"%",previous:"−0.4",forecast:"0.5",actual:"—",revised:"—",ai:"—",accuracy:"—",band:null,assets:["JPY","Nikkei 225"],history:[-.5,.7,-.2,.3,-.4]}
];
const calendarURL=new URL("economic-calendar.html",location.href);
const frame=$("widget-calendar-frame"),status=$("widget-preview-status");
let source=null;
const allowedStyles=new Set(["/site.css","/site-theme.css","/mobile/ribbon.css"]);
function readDesign(html){
 const doc=new DOMParser().parseFromString(html,"text/html");
 const table=doc.querySelector(".ec-table");
 if(!table||table.querySelectorAll("thead th").length!==16||!table.querySelector("tbody"))throw Error("Calendar table contract unavailable");
 // Use original styles in original cascade order. No scripts, network feeds,
 // account widgets, forms, or calendar application code are copied.
 const styles=[];
 for(const node of doc.head.querySelectorAll('style,link[rel="stylesheet"]')){
  if(node.tagName==="STYLE"){styles.push(node.outerHTML);continue;}
  const url=new URL(node.getAttribute("href"),calendarURL);
  if(url.origin!==calendarURL.origin||!allowedStyles.has(url.pathname))continue;
  const link=document.createElement("link");link.rel="stylesheet";link.href=url.href;
  if(node.media)link.media=node.media;styles.push(link.outerHTML);
 }
 if(!styles.some(x=>x.includes("ec-accuracy-cell"))||!styles.some(x=>x.includes("site-theme.css")))throw Error("Original calendar styling unavailable");
 // Clone only the column definitions and header, excluding any application rows.
 const clean=document.createElement("table");clean.className=table.className;
 for(const selector of ["colgroup","thead"]){const part=table.querySelector(selector);if(!part)throw Error("Missing "+selector);clean.append(document.importNode(part,true));}
 clean.append(document.createElement("tbody"));
 return {styles:styles.join("\n"),table:clean.outerHTML};
}
function node(doc,tag,text="",className=""){const el=doc.createElement(tag);if(text)el.textContent=text;if(className)el.className=className;return el;}
function chart(doc,values){
 const svg=doc.createElementNS(NS,"svg");svg.setAttribute("viewBox","0 0 112 28");svg.setAttribute("preserveAspectRatio","none");svg.setAttribute("class","ec-spark");svg.setAttribute("role","img");svg.setAttribute("aria-label","Illustrative history: "+values.join(", "));
 const lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
 const points=values.map((v,i)=>[3+i*106/(values.length-1),25-(v-lo)*22/span]);
 const line=doc.createElementNS(NS,"polyline");line.setAttribute("points",points.map(p=>p.join(",")).join(" "));line.setAttribute("fill","none");line.setAttribute("stroke","#5368e8");line.setAttribute("stroke-width","1.5");line.setAttribute("vector-effect","non-scaling-stroke");svg.append(line);
 for(const [x,y] of points){const dot=doc.createElementNS(NS,"circle");dot.setAttribute("cx",x);dot.setAttribute("cy",y);dot.setAttribute("r","1.4");dot.setAttribute("fill","#5368e8");svg.append(dot);}return svg;
}
function link(doc,label,cls,title){const a=node(doc,"a",label,cls);a.href=calendarURL.href;a.target="_blank";a.rel="noopener noreferrer";a.title=title||"Open the full Economic Calendar";a.setAttribute("aria-label",a.title);return a;}
function populate(){
 const doc=frame.contentDocument;if(!doc||!doc.querySelector(".ec-table tbody"))return;
 const theme=$("widget-theme").value==="dark"?"dark":"light";doc.body.classList.toggle("dark-mode",theme==="dark");doc.body.classList.toggle("light-mode",theme==="light");doc.body.dataset.theme=theme;doc.documentElement.dataset.theme=theme;doc.documentElement.style.colorScheme=theme;
 const country=$("widget-country").value,zone=$("widget-zone").value;
 const fmt=new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const dateFmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"long",month:"long",day:"numeric"});
 const body=doc.querySelector(".ec-table tbody");body.textContent="";let previousDay="";
 for(const row of [...rows].sort((a,b)=>a.date.localeCompare(b.date))){
  if(country!=="all"&&country!==(row.filter||row.country))continue;
  const date=new Date(row.date),day=dateFmt.format(date);
  if(day!==previousDay){const tr=node(doc,"tr","","ec-day-row"),td=node(doc,"td",day+" · Sample");td.colSpan=16;tr.append(td);body.append(tr);previousDay=day;}
  const tr=node(doc,"tr","","ec-past-row");
  const td=(value,cls="")=>{const cell=node(doc,"td",value,cls);tr.append(cell);return cell;};
  td(fmt.format(date),"ec-time");td(row.frequency,"ec-meta-cell");
  const countryCell=td("","ec-country-cell"),c=node(doc,"span","","ec-country");c.append(node(doc,"span",row.flag),node(doc,"strong",row.country));countryCell.append(c);
  td(row.category,"ec-meta-cell");td("").append(node(doc,"span",row.impact,"impact "+row.impact.toLowerCase()));
  const event=td("","ec-event");event.append(link(doc,row.event,"ec-event-link"),node(doc,"span","i","psd-glossary-info"));
  td(row.unit,"ec-meta-cell");td(row.previous,"value muted");td(row.forecast,"value");td(row.actual,"value");td(row.revised,"value");td(row.ai,"value muted ec-forecast-pending");
  td(row.accuracy,"value ec-accuracy-cell "+(row.band===null?"muted":"ec-accuracy-"+row.band));
  const assets=node(doc,"div","","ec-assets");for(const value of row.assets)assets.append(node(doc,"span",value,"ec-chip"));td("","ec-assets-cell").append(assets);
  td("","ec-history-cell").append(chart(doc,row.history));
  const actions=node(doc,"div","","ec-event-actions");for(const [symbol,label] of [["📅","Calendar"],["✉","Email reminder"],["📱","Text reminder"],["🔔","Desktop notification"]])actions.append(link(doc,symbol,"ec-icon-btn",label+" — open full calendar"));td("","ec-actions-cell").append(actions);body.append(tr);
 }
 fit();
}
function fit(){
 const doc=frame.contentDocument,wrap=doc?.querySelector(".ec-table-wrap");if(!wrap)return;
 // Only override the embedding viewport dimensions, never the table's
 // original colors, typography, column rules or row decoration.
 frame.style.height=Math.max(120,Math.ceil(wrap.scrollHeight+18))+"px";
}
function render(){
 const preview=$("widget-preview");preview.dataset.theme=$("widget-theme").value;
 preview.style.width=Math.min(1800,Math.max(320,Number($("widget-width").value)||1800))+"px";
 if(source)populate();
}
async function init(){
 try{
  const response=await fetch(calendarURL.href,{credentials:"same-origin",cache:"no-cache"});
  if(!response.ok)throw Error("Calendar unavailable");
  source=readDesign(await response.text());
  frame.addEventListener("load",()=>{try{populate();status.hidden=true;requestAnimationFrame(fit);}catch{status.hidden=false;status.textContent="Preview unavailable. Open the full Economic Calendar."; }});
  frame.srcdoc='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\' '+calendarURL.origin+'; img-src data: '+calendarURL.origin+'; font-src '+calendarURL.origin+'; script-src \'none\'; connect-src \'none\'; form-action \'none\'; base-uri \'none\'">'+source.styles+'<style>html,body{height:auto!important;min-height:0!important;overflow:visible!important;}body{display:block!important;margin:0!important;background:var(--ec-card)!important;}.ec-page{display:block!important;width:100%!important;max-width:none!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;overflow:visible!important;}.ec-shell{display:block!important;height:auto!important;min-height:0!important;overflow:visible!important;border:0!important;border-radius:0!important;}.ec-page .ec-table-wrap{display:block!important;height:auto!important;max-height:none!important;overflow-x:auto!important;overflow-y:hidden!important;scrollbar-gutter:auto!important;}.ec-page .ec-table thead th{position:static;} .ec-event-link,.ec-icon-btn{text-decoration:none;}</style></head><body><main class="ec-page"><section class="ec-shell"><div class="ec-table-wrap" tabindex="0" role="region" aria-label="Calendar table, scroll horizontally if needed">'+source.table+'</div></section></main></body></html>';
  render();
 }catch{status.hidden=false;status.textContent="The original calendar design could not be loaded. Open the full Economic Calendar and try again.";frame.hidden=true;}
}
for(const id of ["widget-theme","widget-width","widget-country","widget-zone"])$(id).addEventListener("change",render);
window.addEventListener("resize",fit);render();init();
})();
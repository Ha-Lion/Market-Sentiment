(function(){
"use strict";
const $=id=>document.getElementById(id),NS="http://www.w3.org/2000/svg";
// Entirely fictitious example rows. No requests to the live feed.
const rows=[
 {date:"2030-01-08T13:30:00Z",country:"US",frequency:"Monthly",category:"Inflation & Prices",impact:"High",event:"Consumer Price Index (YoY)",unit:"%",previous:"2.8",forecast:"2.7",actual:"2.7",revised:"—",ai:"2.6",accuracy:"96.3%",band:"0",assets:"USD · S&P 500 · Gold",history:[3.1,3,2.9,2.8,2.7]},
 {date:"2030-01-08T07:00:00Z",country:"GB",frequency:"Monthly",category:"Inflation & Prices",impact:"Medium",event:"Retail Price (YoY)",unit:"%",previous:"4.2",forecast:"4.1",actual:"4.0",revised:"—",ai:"4.2",accuracy:"95.0%",band:"0",assets:"GBP · FTSE 100",history:[4.5,4.4,4.2,4.1,4]},
 {date:"2030-01-08T23:50:00Z",country:"JP",frequency:"Monthly",category:"Economic Growth & Production",impact:"Medium",event:"Industrial Production (MoM)",unit:"%",previous:"−0.4",forecast:"0.5",actual:"—",revised:"—",ai:"—",accuracy:"—",band:null,assets:"JPY · Nikkei 225",history:[-.5,.7,-.2,.3,-.4]}
];
function chart(values){
 const svg=document.createElementNS(NS,"svg");svg.setAttribute("viewBox","0 0 112 28");svg.setAttribute("class","psd-widget-history");svg.setAttribute("role","img");svg.setAttribute("aria-label","Illustrative history: "+values.join(", "));
 const lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
 const points=values.map((v,i)=>(3+i*106/(values.length-1))+","+(25-(v-lo)*22/span)).join(" ");
 const line=document.createElementNS(NS,"polyline");line.setAttribute("points",points);line.setAttribute("fill","none");line.setAttribute("stroke","currentColor");line.setAttribute("stroke-width","1.8");svg.append(line);return svg;
}
function render(){
 const preview=$("widget-preview"),country=$("widget-country").value,zone=$("widget-zone").value;
 preview.dataset.theme=$("widget-theme").value;
 preview.style.width=Math.min(1800,Math.max(320,Number($("widget-width").value)||1800))+"px";
 const fmt=new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const dateFmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"long",year:"numeric",month:"long",day:"numeric"});
 const body=$("widget-rows");body.textContent="";let previousDay="";
 for(const row of [...rows].sort((a,b)=>a.date.localeCompare(b.date))){
  if(country!=="all"&&country!==row.country)continue;
  const date=new Date(row.date),day=dateFmt.format(date);
  if(day!==previousDay){const tr=document.createElement("tr"),td=document.createElement("td");tr.className="widget-day";td.colSpan=16;td.textContent=day+" · Sample";tr.append(td);body.append(tr);previousDay=day;}
  const tr=document.createElement("tr");
  const values=[fmt.format(date),row.frequency,row.country,row.category,row.impact,row.event,row.unit,row.previous,row.forecast,row.actual,row.revised,row.ai,row.accuracy,row.assets,chart(row.history)];
  for(const [i,value] of values.entries()){
   const td=document.createElement("td");if(typeof value==="string")td.textContent=value;else td.append(value);
   if(i===4)td.dataset.impact=row.impact;if(i===12&&row.band!==null)td.dataset.accuracy=row.band;tr.append(td);
  }
  const actions=document.createElement("td"),link=document.createElement("a");link.href="https://publicsentimentdash.com/economic-calendar.html";link.target="_blank";link.rel="noopener noreferrer";link.textContent="View calendar";actions.append(link);tr.append(actions);body.append(tr);
 }
}
for(const id of ["widget-theme","widget-width","widget-country","widget-zone"])$(id).addEventListener("change",render);render();
})();
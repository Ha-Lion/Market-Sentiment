(function(){
  "use strict";

  const CalendarData=window.PSDCalendarData;
  if(!CalendarData)throw Error("Calendar data module unavailable");
  const FEED_URL=CalendarData.FEED_URL;
  const MAJOR_COUNTRIES=["US","EU","GB","JP","CA","CN","AU","CH","NZ","DE","FR","IT","ES"];

  const grid=document.getElementById("watchlist-grid");
  const modal=document.getElementById("watchlist-modal");
  const modalTitle=document.getElementById("watchlist-modal-title");
  const modalBody=document.getElementById("watchlist-modal-body");

  if(!grid||!modal||!modalTitle||!modalBody)return;

  let weeklyFeedPromise=null,weeklyCache=null,weeklyKey=null,modalSequence=0;
  const WEEKLY_TTL=60000;
  const CALENDAR_SETTINGS_CACHE_KEY="psd-economic-calendar-settings-v1";
  const DEFAULT_WATCHLIST_TIMEZONE="America/New_York";
  let watchlistTimezone=DEFAULT_WATCHLIST_TIMEZONE;

  function validTimezone(timezone){
    if(typeof timezone!=="string")return false;
    try{Intl.DateTimeFormat("en-US",{timeZone:timezone}).format(new Date());return true;}catch(_err){return false;}
  }

  function readCachedWatchlistTimezone(){
    try{
      const cached=JSON.parse(localStorage.getItem(CALENDAR_SETTINGS_CACHE_KEY)||"null");
      const timezone=cached?.settings?.timezone;
      if(validTimezone(timezone))watchlistTimezone=timezone;
    }catch(_err){}
  }
  readCachedWatchlistTimezone();

  async function resolveWatchlistTimezone(){
    const client=window.psdSupabase;
    if(!client?.auth||!client.from)return watchlistTimezone;
    try{
      const sessionResult=await client.auth.getSession();
      const session=sessionResult?.data?.session;
      if(!session)return watchlistTimezone;
      const result=await client.from("user_preferences").select("dashboard_layout").eq("user_id",session.user.id).maybeSingle();
      if(!result.error){
        const timezone=result.data?.dashboard_layout?.calendar_settings?.timezone;
        if(validTimezone(timezone)){
          watchlistTimezone=timezone;
          try{
            const cached=JSON.parse(localStorage.getItem(CALENDAR_SETTINGS_CACHE_KEY)||"null");
            localStorage.setItem(CALENDAR_SETTINGS_CACHE_KEY,JSON.stringify({
              ...(cached&&typeof cached==="object"?cached:{}),
              saved_at:cached?.saved_at||Date.now(),
              settings:{...(cached?.settings&&typeof cached.settings==="object"?cached.settings:{}),timezone}
            }));
          }catch(_err){}
        }
      }
    }catch(_err){}
    return watchlistTimezone;
  }
  const watchlistTimezoneReady=resolveWatchlistTimezone();

  function esc(v){
    return String(v??"").replace(/[&<>"']/g,c=>({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
    }[c]));
  }

  function pad(n){return String(n).padStart(2,"0");}
  function ymd(d){
    if(!(d instanceof Date)||Number.isNaN(d.getTime()))return "";
    const parts=new Intl.DateTimeFormat("en-US",{timeZone:watchlistTimezone,year:"numeric",month:"2-digit",day:"2-digit"})
      .formatToParts(d);
    const get=type=>parts.find(part=>part.type===type)?.value||"";
    return `${get("year")}-${get("month")}-${get("day")}`;
  }

  function startOfWeek(d){
    const iso=ymd(d);
    if(!iso)return new Date();
    const noon=new Date(iso+"T12:00:00Z");
    const weekday=noon.getUTCDay();
    noon.setUTCDate(noon.getUTCDate()-(weekday===0?6:weekday-1));
    return noon;
  }

  function addDays(d,n){
    const x=new Date(d);
    x.setUTCDate(x.getUTCDate()+n);
    return x;
  }

  function normalizedCountry(e){
    let c=String(e?.country_code||e?.countryCode||"").toUpperCase().trim();
    if(c==="UK")c="GB";
    if(c==="EA"||c==="EMU")c="EU";
    return c;
  }

  function impactName(e){
    const v=String(e?.importance??"").trim().toLowerCase();
    if(v==="3"||v==="high")return "High";
    if(v==="2"||v==="medium")return "Medium";
    if(v==="1"||v==="low")return "Low";
    return "Not supplied";
  }
  function impactClass(e){const v=impactName(e);return ["High","Medium","Low"].includes(v)?v.toLowerCase():"";}
  function eventCategory(e){return typeof e?.category==="string"?e.category.trim():"";}
  // Profile categories are relevance configuration, not inferred classifications.
  const categoryProfiles={
    "Inflation":["Inflation & Prices"],"Labor":["Employment & Labor","Employement"],
    "Central Bank":["Central Banks & Monetary Policy","Central Banks"],"Consumer":["Consumer Spending & Retail","Business & Consumer Surveys","Confidence Index"],
    "Growth":["Economic Growth & Production","Business & Consumer Surveys"],
    "Energy":["Energy"],"Housing":["Real Estate & Housing"],"Trade":["International Trade"]
  };
  function isMappedCategory(category){return Object.values(categoryProfiles).some(labels=>labels.includes(category));}
  function categoryAllowed(category,profile){return !isMappedCategory(category)||!profile.categories.length||profile.categories.some(k=>categoryProfiles[k]?.includes(category));}
  function categoryWeight(category,profile){return category?Math.max(0,...Object.entries(profile.categoryWeights||{}).filter(([k])=>categoryProfiles[k]?.includes(category)).map(([,v])=>Number(v)||0)):0;}

  function eventTime(e){
    if(e?.time_mode==="date_only"||/^\d{4}-\d{2}-\d{2}$/.test(e?.date||""))return (e.native_day||e.day||e.date)+" · TBA";
    const d=new Date(e?.scheduled_at||e?.date||"");
    if(Number.isNaN(d.getTime()))return "—";
    return new Intl.DateTimeFormat("en-US",{
      weekday:"short",
      month:"short",
      day:"numeric",
      hour:"numeric",
      minute:"2-digit",
      timeZone:watchlistTimezone
    }).format(d);
  }

  function countryName(code){
    const names={
      US:"US",EU:"Eurozone",GB:"UK",JP:"Japan",CA:"CA",
      CN:"China",AU:"Australia",CH:"Switzerland",NZ:"New Zealand"
    };
    return names[code]||code||"Global";
  }

  function minImpactAllows(e,profile){
    const impact=impactName(e);
    if(profile.minImpact==="medium" && !["High","Medium"].includes(impact))return false;
    if(profile.minImpact==="high" && impact!=="High")return false;
    return true;
  }

  function instrumentProfile(name,symbol){
    const n=String(name||"").trim();
    const s=String(symbol||"").replace(/\s+/g,"").toUpperCase();
    const text=`${n} ${s}`.toLowerCase();

    const currencyCountry={
      USD:"US",EUR:"EU",GBP:"GB",JPY:"JP",CAD:"CA",
      AUD:"AU",CHF:"CH",NZD:"NZ",CNY:"CN"
    };

    const makeFx=(a,b)=>({
      kind:"fx",
      countries:[currencyCountry[a],currencyCountry[b]].filter(Boolean),
      categories:[],
      minImpact:"low",
      maxEvents:8,
      categoryWeights:{
        "Central Bank":6,"Inflation":5,"Labor":4,"Growth":3,
        "Consumer":2,"Trade":2,"Housing":1,"Energy":1,"Other":1
      },
      reason:`Events affecting ${a} or ${b}`
    });

    /* Forex pairs: events from both currencies. */
    const compact=s.replace(/[^A-Z]/g,"");
    if(/^[A-Z]{6}$/.test(compact)){
      return makeFx(compact.slice(0,3),compact.slice(3,6));
    }

    const pairMatch=n.toUpperCase().match(/\b(USD|EUR|GBP|JPY|CAD|AUD|CHF|NZD|CNY)\s*\/\s*(USD|EUR|GBP|JPY|CAD|AUD|CHF|NZD|CNY)\b/);
    if(pairMatch) return makeFx(pairMatch[1],pairMatch[2]);

    if(/\b(bitcoin|btc|ethereum|eth|crypto)\b/i.test(text)){
      return {
        kind:"crypto",
        countries:["US"],
        categories:["Inflation","Labor","Central Bank","Growth"],
        minImpact:"medium",
        maxEvents:4,
        categoryWeights:{"Central Bank":6,"Inflation":6,"Labor":3,"Growth":2},
        reason:"Top U.S. liquidity, rate and inflation releases most relevant to crypto"
      };
    }

    if(/\b(gold|gld|precious|real yields|gold etf|gold flows)\b/i.test(text)){
      return {
        kind:"gold",
        countries:["US"],
        categories:["Inflation","Labor","Central Bank","Growth"],
        minImpact:"medium",
        maxEvents:4,
        categoryWeights:{"Inflation":7,"Central Bank":6,"Labor":4,"Growth":1},
        reason:"Top U.S. inflation, rate and real-yield drivers most relevant to gold"
      };
    }

    if(/\b(crude|wti|brent|oil|energy|natural gas)\b/i.test(text)){
      return {
        kind:"energy",
        countries:["US"],
        categories:["Energy","Growth","Central Bank"],
        minImpact:"medium",
        maxEvents:4,
        categoryWeights:{"Energy":8,"Growth":4,"Central Bank":2},
        reason:"Energy inventories and demand-sensitive macro releases most relevant to this asset"
      };
    }

    if(/\b(pltr|palantir|dow|ym|s&p|spy|nasdaq|nq|russell|rty|mstr|coin|djt|lmt)\b/i.test(text)){
      return {
        kind:"us-equity",
        countries:["US"],
        categories:["Inflation","Labor","Central Bank","Consumer","Growth","Housing"],
        minImpact:"medium",
        maxEvents:5,
        categoryWeights:{
          "Central Bank":6,"Growth":5,"Labor":4,"Consumer":4,"Inflation":3,"Housing":2
        },
        reason:"Highest-impact U.S. macro releases most relevant to this equity asset"
      };
    }

    const regional=(countries,reason)=>({
      kind:"regional",
      countries,
      categories:[],
      minImpact:"medium",
      maxEvents:6,
      categoryWeights:{
        "Central Bank":6,"Inflation":5,"Labor":4,"Growth":4,
        "Consumer":3,"Trade":2,"Housing":2,"Energy":1,"Other":1
      },
      reason
    });

    if(/\b(dax|euro|eur|stoxx)\b/i.test(text)) return regional(["EU","DE","FR","IT","ES"],"Euro-area economic releases most relevant to this asset");
    if(/\b(ftse|gbp|uk)\b/i.test(text)) return regional(["GB"],"UK economic releases most relevant to this asset");
    if(/\b(nikkei|jpy|japan)\b/i.test(text)) return regional(["JP"],"Japan economic releases most relevant to this asset");
    if(/\b(cad|canada|tsx)\b/i.test(text)) return regional(["CA"],"Canadian economic releases most relevant to this asset");
    if(/\b(aud|australia|asx)\b/i.test(text)) return regional(["AU"],"Australian economic releases most relevant to this asset");
    if(/\b(chf|swiss|switzerland|smi)\b/i.test(text)) return regional(["CH"],"Swiss economic releases most relevant to this asset");
    if(/\b(nzd|new zealand)\b/i.test(text)) return regional(["NZ"],"New Zealand economic releases most relevant to this asset");

    return {
      kind:"default",
      countries:[],
      categories:["Inflation","Labor","Central Bank","Growth"],
      minImpact:"high",
      maxEvents:4,
      categoryWeights:{"Central Bank":6,"Inflation":5,"Labor":4,"Growth":3},
      reason:"Major high-impact macro releases most likely to affect this asset"
    };
  }

  function eventRelevanceScore(e,profile){
    if(!minImpactAllows(e,profile))return -1;
    const country=normalizedCountry(e),category=eventCategory(e),impact=impactName(e);
    if(profile.countries.length&&!profile.countries.includes(country))return -1;
    if(!categoryAllowed(category,profile))return -1;
    return (impact==="High"?30:impact==="Medium"?18:impact==="Low"?7:0)+(profile.countries.includes(country)?20:0)+categoryWeight(category,profile)*10;
  }

  async function getWeeklyFeed(){
    await watchlistTimezoneReady;
    const start=startOfWeek(new Date()),end=addDays(start,6),key=ymd(start)+"/"+ymd(end);
    if(weeklyCache?.key===key&&Date.now()-weeklyCache.at<WEEKLY_TTL)return weeklyCache.data;
    if(weeklyFeedPromise&&weeklyKey===key)return weeklyFeedPromise;
    weeklyKey=key;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    const request=(async()=>{
      const res=await fetch(FEED_URL,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({start:ymd(addDays(start,-1)),end:ymd(addDays(end,1)),countries:MAJOR_COUNTRIES,...CalendarData.BROWSER_REQUEST}),cache:"no-store",signal:controller.signal});
      if(!res.ok)throw Error("Economic calendar feed unavailable.");
      const data=CalendarData.normalizeEnvelope(await res.json());
      const events=data.events.filter(e=>{
        const d=e.time_mode==="date_only"||/^\d{4}-\d{2}-\d{2}$/.test(e.date||"")?(e.native_day||e.day||e.date):(()=>{const t=new Date(e.scheduled_at||e.date||"");return Number.isFinite(t.getTime())?ymd(t):""})();
        return d&&d>=ymd(start)&&d<=ymd(end);
      });
      const result={events,partial:data.complete!==true||data.partial===true||Boolean(data.provider_error)};
      if(!result.partial&&weeklyKey===key)weeklyCache={key,at:Date.now(),data:result};
      return result;
    })();
    weeklyFeedPromise=request;
    try{return await request;}finally{clearTimeout(timer);if(weeklyFeedPromise===request)weeklyFeedPromise=null;}
  }

  function renderEvents(name,profile,events,partial=false){
    modalBody.textContent="";

    const style=document.getElementById("watchlist-card-economic-style")||document.createElement("style");
    if(!style.id){
      style.id="watchlist-card-economic-style";
      style.textContent=`
        .watchlist-economic-note{margin:0 0 10px;color:var(--muted);font-size:11px}
        .watchlist-economic-list{display:grid;gap:7px}
        .watchlist-economic-row{
          display:grid;
          grid-template-columns:140px 70px 75px minmax(180px,1fr) repeat(4,minmax(85px,auto)) 55px;
          gap:8px;align-items:center;border:1px solid var(--line);border-radius:10px;
          padding:8px 9px;background:var(--card)
        }
        .watchlist-economic-row strong{font-size:11px}
        .watchlist-economic-row small{display:block;color:var(--muted);font-size:9px;margin-top:2px}
        .watchlist-economic-impact{font-size:10px;font-weight:900}
        .watchlist-economic-impact.high{color:#d83b38}
        .watchlist-economic-impact.medium{color:#c77b13}
        .watchlist-economic-impact.low{color:#248b4d}
        .watchlist-economic-number{font-size:10px;font-weight:800;white-space:nowrap}
        .watchlist-economic-link{
          justify-self:end;text-decoration:none;border:1px solid #9a6500;border-radius:999px;
          padding:5px 8px;background:#fff7df;color:#563800;font-size:9px;font-weight:900
        }
        body.dark-mode .watchlist-economic-link{background:#33280d;color:#ffe4a3;border-color:#b88a24}
        @media(max-width:900px){
          .watchlist-economic-row{grid-template-columns:1fr 1fr}
          .watchlist-economic-row > div:nth-child(4){grid-column:1/-1}
          .watchlist-economic-link{justify-self:start}
        }
      `;
      document.head.appendChild(style);
    }

    const note=document.createElement("div");
    note.className="watchlist-economic-note";
    note.textContent=profile.reason+" · Ranked by supplied country, impact and category · Current week"+(events.some(x=>!isMappedCategory(eventCategory(x.event)))?" · Unmapped releases ranked by country and impact only":"")+(partial?" · Partial feed":"");
    modalBody.appendChild(note);

    if(!events.length){
      const empty=document.createElement("div");
      empty.className="watchlist-popup-empty";
      empty.textContent="No closely related economic releases are scheduled for this asset this week.";
      modalBody.appendChild(empty);
      return;
    }

    const list=document.createElement("div");
    list.className="watchlist-economic-list";

    events.forEach(item=>{
      const e=item.event;
      const country=normalizedCountry(e);
      const q=encodeURIComponent(e.event||e.category||"");
      const row=document.createElement("article");
      row.className="watchlist-economic-row";
      row.innerHTML=`
        <div><strong>${esc(eventTime(e))}</strong></div>
        <div class="watchlist-economic-impact ${impactClass(e)}">${esc(impactName(e))}</div>
        <div><strong>${esc(countryName(country))}</strong><small>${esc(country)}</small></div>
        <div>
          <strong>${esc(e.event||e.category||"Economic event")}</strong>
          <small>${esc(eventCategory(e)||"Category not supplied")} · relevance ${esc(item.score)}</small>
        </div>
        <div class="watchlist-economic-number">Release Final: ${esc(e.actual??"—")}</div>
        <div class="watchlist-economic-number">Other Forecasts: ${esc(CalendarData.apiForecast(e)??"—")}</div>
        <div class="watchlist-economic-number"${CalendarData.aiPrediction(e)==null&&CalendarData.experimentalAiPrediction(e)!=null?' title="Kaggle V5 research estimate; accuracy is not certified; not an official forecast"':""}>${CalendarData.aiPrediction(e)==null&&CalendarData.experimentalAiPrediction(e)!=null?"Research AI Forecast":"PSD AI Forecast"}: ${esc(CalendarData.formatAiForecast(CalendarData.aiPrediction(e)??CalendarData.experimentalAiPrediction(e)))}</div>
        <div class="watchlist-economic-number">Previous: ${esc(e.previous??"—")}</div>
        <a class="watchlist-economic-link" href="economic-calendar.html?range=week&q=${q}">View</a>
      `;
      list.appendChild(row);
    });

    modalBody.appendChild(list);
  }

  async function openEconomicCalendarForCard(card){
    const titleNode=card.querySelector("h2");
    const symbolNode=card.querySelector(".watchlist-symbol");
    const name=titleNode?titleNode.textContent.trim():"Selected Asset";
    const symbol=symbolNode?symbolNode.textContent.trim():"";
    const profile=instrumentProfile(name,symbol);

    const sequence=++modalSequence,title=name+" — Economic Calendar This Week";
    const stillCurrent=()=>sequence===modalSequence&&modal.classList.contains("open")&&modalTitle.textContent===title;
    modalTitle.textContent=title;
    modalBody.innerHTML='<div class="watchlist-popup-empty">Loading relevant economic releases…</div>';
    modal.classList.add("open");
    document.body.style.overflow="hidden";

    try{
      const feed=await getWeeklyFeed();
      if(!stillCurrent())return;
      const allEvents=feed.events;

      const relevant=allEvents
        .map(event=>({event,score:eventRelevanceScore(event,profile)}))
        .filter(item=>item.score>=0)
        .sort((a,b)=>b.score-a.score || new Date(a.event.date)-new Date(b.event.date))
        .slice(0,profile.maxEvents||5);

      renderEvents(name,profile,relevant,feed.partial);
    }catch(err){
      console.error("Asset economic-calendar load failed",err);
      if(stillCurrent()){
        modalBody.innerHTML='<div class="watchlist-popup-empty">Economic releases could not be loaded right now.</div>';
      }
    }
  }

  function installButtons(){
    grid.querySelectorAll(".watchlist-card").forEach(card=>{
      const actions=card.querySelector(".watchlist-card-actions");
      if(!actions)return;
      if(actions.querySelector(".watchlist-economic-button"))return;

      const button=document.createElement("button");
      button.type="button";
      button.className="watchlist-economic-button";
      button.textContent="Economic Calendar";
      button.addEventListener("click",()=>openEconomicCalendarForCard(card));
      actions.appendChild(button);
    });
  }

  installButtons();

  const observer=new MutationObserver(()=>installButtons());
  observer.observe(grid,{childList:true,subtree:true});

  window.addEventListener("beforeunload",()=>observer.disconnect());
})();

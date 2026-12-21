(function(){
"use strict";
const $=id=>document.getElementById(id),client=window.psdSupabase;
const rpc=async(name,args={})=>{const r=await client.rpc(name,args);if(r.error)throw Error("Request denied");return r.data;};
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};
function button(title,fn,disabled=false){const b=node("button",title);b.type="button";b.className="psd-dev-button";b.disabled=disabled;b.addEventListener("click",async()=>{b.disabled=true;try{await fn();}catch{b.disabled=false;alert("Request was not confirmed. Refresh to check its status.");}});return b;}
function line(parent,label,value){const p=node("p");p.append(node("strong",label+": "),document.createTextNode(String(value??"—")));parent.append(p);}
async function keyUI(host){
 const refresh=async()=>{const v=await rpc("psd_api_key_status_v2");host.replaceChildren();
 line(host,"Delivery",v.open?"Open":"Closed");line(host,"Approved",v.approved?"Yes":"No");
 if(v.key){line(host,"Key",v.key.active?"Active ••••"+v.key.hint:"Revoked or suspended");line(host,"Daily quota",v.key.daily_limit);line(host,"Minute quota",v.key.minute_limit);}
 if(v.open&&v.approved&&(!v.key||v.key.active))host.append(button(v.key?"Rotate API key":"Issue API key",async()=>{
  if(v.key&&!confirm("Rotate the key? The old key will stop working.")){await refresh();return;}
  const r=await rpc("psd_api_key_issue_v2");if(!/^psd_api_[a-f0-9]{64}$/.test(r?.key||""))throw Error("Invalid key");
  await refresh();const p=node("p","Copy this key now. It will not be displayed again.");const input=node("input");input.type="text";input.readOnly=true;input.autocomplete="off";input.value=r.key;host.append(p,input,button("Hide key",async()=>{input.value="";await refresh();}));input.focus();input.select();
 }));
 if(v.key?.active)host.append(button("Revoke key",async()=>{if(confirm("Revoke this key?"))await rpc("psd_api_key_revoke_v2");await refresh();}));
 };await refresh();
}
async function adminUI(host){
 const refresh=async()=>{const [api,widget]=await Promise.all([rpc("psd_api_admin_keys_v2"),rpc("psd_widget_admin_list_v2")]);host.replaceChildren();
 for(const [service,d] of [["api",api],["widget",widget]]){
  host.append(node("h2",service==="api"?"API delivery":"Widget delivery"));line(host,"Verification",d.verified?"Verified":"Not verified");line(host,"Delivery",d.open?"Open":"Closed");
  host.append(button(d.open?"Close "+service:"Open "+service,async()=>{if(confirm("Change "+service+" delivery state?"))await rpc("psd_developer_admin_set_delivery_v2",{p_service:service,p_open:!d.open});await refresh();},!d.open&&!d.verified));
 }
 host.append(node("h2","API keys"));
 for(const k of api.keys||[]){const card=node("article");line(card,"Account",k.email);line(card,"Key",k.active?"Active ••••"+k.key_hint:"Inactive");
  const daily=node("input"),minute=node("input");for(const [e,v,max,label] of [[daily,k.daily_limit,1000000,"Daily quota"],[minute,k.minute_limit,10000,"Minute quota"]]){e.type="number";e.min=1;e.max=max;e.value=v;e.required=true;const l=node("label",label+" ");l.append(e);card.append(l);}
  card.append(button("Save quotas",async()=>{if(!daily.reportValidity()||!minute.reportValidity())throw Error();await rpc("psd_api_admin_key_set_v2",{p_user_id:k.user_id,p_revoke:false,p_daily:Number(daily.value),p_minute:Number(minute.value)});await refresh();}));
  if(k.active)card.append(button("Revoke",async()=>{if(confirm("Revoke key?"))await rpc("psd_api_admin_key_set_v2",{p_user_id:k.user_id,p_revoke:true,p_daily:Number(daily.value),p_minute:Number(minute.value)});await refresh();}));
  else card.append(button("Reinstate",async()=>{if(confirm("Reinstate approved account?"))await rpc("psd_api_admin_reinstate_v2",{p_user_id:k.user_id});await refresh();}));
  host.append(card);
 }
 host.append(node("h2","Widget registrations"));
 for(const w of widget.widgets||[]){const card=node("article");line(card,"Origin",w.origin);line(card,"Account",w.email);line(card,"Status",w.status);
 if(w.status!=="revoked")card.append(button(w.status==="active"?"Suspend":"Activate",async()=>{await rpc("psd_widget_admin_set_v2",{p_id:w.id,p_status:w.status==="active"?"suspended":"active"});await refresh();}));host.append(card);}
 };await refresh();
}
(async()=>{const host=$("psd-delivery-key-controls")||$("psd-delivery-admin-controls");if(!host||!client)return;
 try{const r=await client.auth.getUser();if(r.error||!r.data.user?.email_confirmed_at){host.textContent="Verified account required.";return;}
 if(host.id==="psd-delivery-admin-controls")await adminUI(host);else await keyUI(host);
 client.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")host.textContent="Sign in to continue.";});
 }catch{host.textContent="Delivery controls unavailable or not authorized.";}
})();
})();

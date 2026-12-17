(function(){
"use strict";
const $=id=>document.getElementById(id),client=window.psdSupabase;
const status=$("psd-api-status"),admin=$("psd-api-admin-status");
const rpc=async(name,args={})=>{const result=await client.rpc(name,args);if(result.error)throw Error("Service unavailable or request not authorized.");return result.data;};
function line(parent,label,value){const p=document.createElement("p");const b=document.createElement("strong");b.textContent=label+": ";p.append(b,document.createTextNode(String(value??"—")));parent.append(p);}
async function user(){if(!client)throw Error("Account unavailable.");const r=await client.auth.getUser();return r.error?null:r.data.user;}
async function initApplication(){
 const form=$("psd-api-form"),fields=$("psd-api-fields"),result=$("psd-api-submit-status"),submit=$("psd-api-submit"),draft=$("psd-api-draft-note");
 let allowed=false;
 form.addEventListener("submit",async e=>{
  e.preventDefault();if(!allowed||submit.disabled||fields.disabled||!form.reportValidity())return;
  const f=new FormData(form);submit.disabled=true;fields.disabled=true;result.textContent="Submitting…";
  try{
   const response=await rpc("psd_api_apply_v1",{p_full_name:f.get("full_name"),p_contact_email:String(f.get("contact_email")||"").trim(),p_country:f.get("country"),p_organization:f.get("organization"),p_website:f.get("website"),p_use_type:f.get("use_type"),p_daily_requests:Number(f.get("daily_requests")),p_purpose:f.get("purpose"),p_accepted:f.get("accepted")==="on",p_terms_version:"2026-12-15"});
   if(response?.status!=="pending")throw Error("Application receipt not confirmed");
   allowed=false;form.reset();result.textContent="Application submitted for manual review. No API key has been issued.";status.textContent="Application received.";$("psd-api-history").textContent="Pending review.";
  }catch{result.textContent="Application receipt could not be confirmed. Refresh to check your application status before retrying.";allowed=false;fields.disabled=false;submit.disabled=true;draft.hidden=false;}
 });
 try{
  const u=await user();if(!u){status.textContent="Log in with a verified PSD account to request access."; $("psd-api-login").hidden=false;return;}
  $("psd-api-account-state").textContent=u.email_confirmed_at?"Verified PSD account confirmed. Enter an optional contact email or leave it blank to use your account email.":"Please verify your PSD account email before applying.";
  if(!u.email_confirmed_at){status.textContent="Confirm your account email before applying.";return;}
  fields.disabled=false;draft.hidden=false;
  const data=await rpc("psd_api_intake_status_v1");
  if(!data||typeof data.open!=="boolean")throw Error("Intake unavailable.");
  const history=$("psd-api-history");history.textContent="";
  if(data.application){line(history,"Status",data.application.status);line(history,"Submitted",data.application.created_at);line(history,"Review note",data.application.review_note);}
  else history.textContent="No application submitted.";
  if(data.application&&["pending","approved"].includes(data.application.status)){status.textContent="An application already exists for your account.";fields.disabled=true;draft.hidden=true;return;}
  if(!data.open){status.textContent="Applications are not open yet. You can prepare a temporary draft.";return;}
  status.textContent="Applications are open. Complete the form below.";allowed=true;submit.disabled=false;draft.hidden=true;
 }catch{status.textContent="Application submission is not available yet. No information has been submitted.";}
}
async function initAdmin(){
 const controls=$("psd-api-admin-controls"),toggle=$("psd-api-intake-toggle"),list=$("psd-api-admin-list");let open=false;
 const load=async()=>{
  const data=await rpc("psd_api_admin_list_v1");if(!data||typeof data.open!=="boolean"||!Array.isArray(data.applications))throw Error("Invalid response");
  open=data.open;toggle.textContent=open?"Close application intake":"Open application intake";toggle.disabled=false;list.textContent="";
  admin.textContent=(open?"Application intake open.":"Application intake closed.")+" "+data.applications.filter(a=>a.status==="pending").length+" pending review in this list. Delivery is managed separately below.";
  for(const app of data.applications){
   const card=document.createElement("article");card.className="psd-api-review";
   for(const [key,label] of [["full_name","Name"],["email","Verified account email"],["contact_email","Contact email (applicant-provided)"],["country","Country"],["organization","Organization"],["website","Website"],["use_type","Use"],["daily_requests","Requested daily volume"],["purpose","Purpose"],["created_at","Submitted"],["status","Status"],["review_note","Review note"]])line(card,label,app[key]);
   if(app.status==="pending"){
    const label=document.createElement("label"),note=document.createElement("textarea");label.textContent="Review note (visible to applicant)";note.maxLength=1000;label.append(note);card.append(label);
    for(const [decision,title] of [["approved","Approve application only"],["rejected","Reject application"]]){
     const button=document.createElement("button");button.type="button";button.className="psd-dev-button";button.textContent=title;button.addEventListener("click",async()=>{if(!window.confirm(title+"? This does not issue a key."))return;button.disabled=true;try{await rpc("psd_api_admin_review_v1",{p_id:app.id,p_decision:decision,p_note:note.value});await load();}catch{admin.textContent="Review not completed.";button.disabled=false;}});card.append(button);
    }
   }
   list.append(card);
  }
  if(!data.applications.length)list.textContent="No applications.";
 };
 try{
  const u=await user();if(!u){admin.textContent="Owner login required.";return;}
  const profile=await client.from("profiles").select("is_admin").eq("id",u.id).single();
  if(profile.error||profile.data?.is_admin!==true){admin.textContent="Owner access is required.";return;}
  controls.hidden=false;
  try{await load();}catch{admin.textContent="Application backend is not installed or verified.";}
  toggle.addEventListener("click",async()=>{if(!window.confirm(open?"Close intake?":"Open intake? Only proceed after server-side verification."))return;toggle.disabled=true;try{await rpc("psd_api_admin_set_intake_v1",{p_open:!open});await load();}catch{admin.textContent="Intake setting was not changed.";toggle.disabled=false;}});
  $("psd-api-refresh").addEventListener("click",()=>load().catch(()=>{toggle.disabled=true;list.textContent="";admin.textContent="Refresh unavailable.";}));
 }catch{admin.textContent="Owner access could not be verified.";}
}
if(status)initApplication();if(admin)initAdmin();
})();

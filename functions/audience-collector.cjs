'use strict';
// Inactive backend core. No HTTP endpoint or browser invocation is exported.
// An adapter must verify independent consent/legal eligibility, server-side app
// attestation, origin and abuse limits before invoking recordPublicView.
const MAX_DAILY=1000, SOURCES=new Set(['linkedin','facebook','whatsapp','instagram','google','newsletter','direct','other']);
function validate(event,allowedArticles){
 if(!event||typeof event!=='object'||Array.isArray(event)||Object.keys(event).sort().join(',')!=='page,source')return null;
 if(typeof event.page!=='string'||typeof event.source!=='string'||!SOURCES.has(event.source))return null;
 if(event.page!=='insights'&&(!/^veille-20\d{2}-w(?:0[1-9]|[1-4][0-9]|5[0-3])$/.test(event.page)||!allowedArticles.has(event.page)))return null;
 return {page:event.page,source:event.source};
}
async function recordPublicView({store,event,allowedArticles,authorized=false,now=Date.now(),timestamp}){
 if(authorized!==true)return {accepted:false,reason:'disabled'};
 const v=validate(event,allowedArticles);if(!v)return {accepted:false,reason:'invalid'};
 const date=new Date(now).toISOString().slice(0,10),ref=store.doc('analyticsDaily/'+date);
 return store.runTransaction(async tx=>{
  const snap=await tx.get(ref),old=snap.exists?snap.data():null,n=old?.firstPartyViews??0;
  if(!Number.isSafeInteger(n)||n<0||n>=MAX_DAILY)return {accepted:false,reason:'limit'};
  // Only the trusted server may increment. Preserve manually entered external totals.
  if(old)tx.update(ref,{firstPartyViews:n+1,updatedAt:timestamp});
  else tx.set(ref,{date,linkedinClicks:null,facebookClicks:null,whatsappClicks:null,gaViews:null,firstPartyViews:1,updatedAt:timestamp});
  // No identity, raw URL, referrer, IP, user-agent or event records are retained.
  return {accepted:true};
 });
}
module.exports={validate,recordPublicView,MAX_DAILY};

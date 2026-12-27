'use strict';
(function(root){
 const kinds=['article','course','security'];
 const defaults=()=>({articles:true,courses:true,security:true,email:false,language:'fr'});
 const keyFor=k=>({article:'articles',course:'courses',security:'security'})[k];
 const validId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(v);
 const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().replace('.000','')===v;
 const validText=v=>typeof v==='string'&&v.trim().length>0&&v.length<=240&&!/[\r\n]/.test(v);
 function validEvent(e){
  if(!e||!validId(e.id)||!kinds.includes(e.kind)||!validDate(e.publishedAt)||!validText(e.title?.fr)||!validText(e.title?.en))return false;
  if(e.kind==='article')return /^insights\/[a-z0-9-]+\/$/.test(e.path)&&e.id==='article-'+e.path.split('/')[1];
  if(e.kind==='course')return /^#\/formation\/[a-z0-9-]+$/.test(e.path)&&e.id==='course-'+e.path.split('/').pop();
  return e.id.startsWith('security-')&&e.path==='#/aide';
 }
 function validate(feed){
  if(!feed||!Array.isArray(feed.events)||!Array.isArray(feed.baseline?.articles)||!Array.isArray(feed.baseline?.courses))throw Error('Invalid notification feed');
  for(const list of [feed.baseline.articles,feed.baseline.courses])if(list.some(x=>!validId(x))||new Set(list).size!==list.length)throw Error('Invalid baseline');
  if(feed.events.some(e=>!validEvent(e))||new Set(feed.events.map(e=>e.id)).size!==feed.events.length)throw Error('Invalid or duplicate publication');
  return feed;
 }
 function visible(events,prefs){return events.filter(e=>prefs[keyFor(e.kind)]&&Date.parse(e.publishedAt)<=Date.now()).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)||a.id.localeCompare(b.id)).slice(0,100)}
 function eligible(event,prefs,startAt,now=Date.now()){
  const at=Date.parse(event.publishedAt),since=prefs.emailSince?.toMillis?.()??NaN;
  return validEvent(event)&&prefs.email===true&&prefs[keyFor(event.kind)]===true&&Number.isFinite(since)&&Number.isFinite(startAt)&&at>since&&at>=startAt&&at<=now;
 }
 const api={defaults,keyFor,validEvent,validate,visible,eligible};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CyberNotificationModel=api;
})(typeof window!=='undefined'?window:globalThis);

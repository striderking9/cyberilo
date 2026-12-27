'use strict';
window.CyberNotifications=(()=>{
 const model=window.CyberNotificationModel;
 let generation=0,session=null,feed=null,prefs=model.defaults(),read=new Set(),readyPrefs=false,readyRead=false,error=false,feedError=false,stops=[];
 const t=(fr,en)=>document.documentElement.lang==='en'?en:fr;
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const bell='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>';
 const items=()=>model.visible(feed?.events||[],prefs);
 const unread=()=>items().filter(e=>!read.has(e.id));
 function updateBadge(){document.querySelectorAll('[data-notify-link]').forEach(a=>{const n=readyRead&&readyPrefs?unread().length:0;a.setAttribute('aria-label',t('Notifications','Notifications')+(n?' ('+n+')':''));const badge=a.querySelector('[data-notify-count]');badge.hidden=!n;badge.textContent=n>99?'99+':String(n)})}
 function mount(){
  if(!user)return;
  const host=document.querySelector('.workspace-top-actions')||document.querySelector('.site-nav')||document.querySelector('.course-top');
  if(host&&!host.querySelector('[data-notify-link]')){
   const a=document.createElement('a');a.href='#/notifications';a.className='cy-notify-link';a.dataset.notifyLink='';a.innerHTML=bell+'<span data-notify-count hidden></span>';
   const account=host.querySelector('[data-user-menu], [data-account], .account-btn');host.insertBefore(a,account||null);
  }updateBadge();
 }
 async function connect(u,app){
  const g=++generation;stops.forEach(fn=>fn());stops=[];session=null;feed=null;prefs=model.defaults();read=new Set();readyPrefs=false;readyRead=false;error=false;feedError=false;
  if(!u||!app)return;
  try{const response=await fetch('./notifications.json',{cache:'no-cache'});if(!response.ok)throw Error();const result=model.validate(await response.json());if(g!==generation)return;feed=result}catch{if(g!==generation)return;feedError=true}refresh();
  try{
   const f=await import('https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js');if(g!==generation)return;
   const db=f.getFirestore(app),p=f.doc(db,'notificationPreferences',u.uid),r=f.doc(db,'notificationReads',u.uid);
   const s=session={f,db,p,r,uid:u.uid};
   const fail=()=>{if(session!==s)return;error=true;refresh()};
   stops.push(f.onSnapshot(p,{includeMetadataChanges:true},snap=>{if(session!==s||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;prefs={...model.defaults(),...snap.data()};readyPrefs=true;refresh()},fail));
   stops.push(f.onSnapshot(r,{includeMetadataChanges:true},snap=>{if(session!==s||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;read=new Set(snap.data()?.ids||[]);readyRead=true;refresh()},fail));
  }catch{if(g===generation){error=true;refresh()}}
 }
 function refresh(){mount();const box=document.querySelector('#cy-notification-feed');if(box)drawFeed(box);const form=document.querySelector('#cy-notification-settings');if(form&&!form.dataset.edited&&!form.dataset.saving)drawSettings(form)}
 function label(kind){return kind==='article'?t('Article','Article'):kind==='course'?t('Formation','Course'):t('Alerte de sécurité','Security alert')}
 function drawFeed(box){
  const list=items(),lang=document.documentElement.lang==='en'?'en':'fr';
  box.innerHTML=(feedError?'<p role="status">'+t('Les publications sont temporairement indisponibles.','Publications are temporarily unavailable.')+'</p>':!feed?'<p role="status">'+t('Chargement…','Loading…')+'</p>':'')+
   (error?'<p class="inline-notice">'+t('La synchronisation est indisponible. Les préférences et lectures ne peuvent pas être confirmées.','Sync is unavailable. Preferences and read status cannot be confirmed.')+'</p>':'')+
   (feed&&!list.length?'<div class="empty-state"><h3>'+t('Aucune nouvelle notification','No new notifications')+'</h3><p>'+t('Les prochaines publications apparaîtront ici.','Future publications will appear here.')+'</p></div>':'')+
   (list.length?'<div class="cy-notify-toolbar"><span>'+ (readyRead&&readyPrefs?unread().length+' '+t('non lues','unread'):t('Publications','Publications'))+'</span><button type="button" class="link-btn" data-notify-all '+(!readyRead||error||!unread().length?'disabled':'')+'>'+t('Tout marquer comme lu','Mark all as read')+'</button></div><ul class="cy-notify-list">'+list.map(e=>'<li class="'+(readyRead&&!read.has(e.id)?'is-unread':'')+'"><div><span class="small">'+esc(label(e.kind))+' · '+esc(new Date(e.publishedAt).toLocaleDateString(lang==='en'?'en-GB':'fr-FR'))+'</span><h3><a href="'+esc(e.path.startsWith('#')?e.path:'./'+e.path)+'" data-event-open="'+esc(e.id)+'">'+esc(e.title[lang])+'</a></h3></div><button type="button" class="link-btn" data-event-read="'+esc(e.id)+'" '+(!readyRead||error||read.has(e.id)?'disabled':'')+'>'+ (read.has(e.id)?t('Lu','Read'):t('Marquer comme lu','Mark as read'))+'</button></li>').join('')+'</ul>':'');
  box.querySelector('[data-notify-all]')?.addEventListener('click',()=>mark(unread().map(e=>e.id)));
  box.querySelectorAll('[data-event-read]').forEach(b=>b.onclick=()=>mark([b.dataset.eventRead]));
  box.querySelectorAll('[data-event-open]').forEach(a=>a.onclick=async e=>{if(!readyRead||error||read.has(a.dataset.eventOpen)||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();const href=a.href;await mark([a.dataset.eventOpen]);if(user&&session&&location.hash==='#/notifications')location.href=href});
 }
 async function mark(ids){const s=session;if(!s||!readyRead||error)return;try{await s.f.runTransaction(s.db,async tx=>{const snap=await tx.get(s.r);if(session!==s)throw Error();const set=new Set([...(snap.data()?.ids||[]),...ids]);const retained=(feed?.events||[]).slice().sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).filter(e=>set.has(e.id)).slice(0,200).map(e=>e.id);tx.set(s.r,{ids:retained,updatedAt:s.f.serverTimestamp()})})}catch{if(session===s)notify(t('Lecture non enregistrée. Réessayez.','Read status not saved. Try again.'))}}
 function drawSettings(form){
  const disabled=!readyPrefs||error?' disabled':'';
  const check=(name,fr,en)=>'<label class="cy-notify-choice"><input name="'+name+'" type="checkbox" '+(prefs[name]?'checked':'')+disabled+'><span>'+t(fr,en)+'</span></label>';
  form.innerHTML='<h2>'+t('Mes préférences','My preferences')+'</h2><p class="small">'+t('Choisissez les sujets et le canal. Les courriels sont facultatifs et restent désactivés tant que le service n’est pas validé.','Choose topics and channel. Emails are optional and delivery remains disabled until the service is approved.')+'</p>'+check('articles','Articles Insights','Insights articles')+check('courses','Nouvelles formations','New courses')+check('security','Alertes de sécurité','Security alerts')+'<hr>'+check('email','Recevoir ces nouveautés par e-mail','Receive these updates by email')+'<label class="editor-field">'+t('Langue des e-mails','Email language')+'<select name="language"'+disabled+'><option value="fr" '+(prefs.language==='fr'?'selected':'')+'>Français</option><option value="en" '+(prefs.language==='en'?'selected':'')+'>English</option></select></label><p class="small">'+t('Vous pouvez retirer votre accord ici à tout moment. Aucun mot de passe ni code ne vous sera demandé par e-mail.','You can opt out here at any time. We will never ask for passwords or codes by email.')+'</p><button class="btn" type="submit"'+disabled+'>'+t('Enregistrer','Save')+'</button><p role="status" data-notify-status>'+(!readyPrefs?t('Préférences en attente de synchronisation.','Preferences awaiting sync.'):'')+'</p>';
  form.onchange=()=>{form.dataset.edited='1'};
  form.onsubmit=async e=>{e.preventDefault();const s=session;if(!s||!readyPrefs||error)return;const value={};for(const k of ['articles','courses','security','email'])value[k]=form.elements[k].checked;value.language=form.elements.language.value;form.dataset.saving='1';const button=form.querySelector('button');button.disabled=true;const status=form.querySelector('[data-notify-status]');status.textContent=t('Enregistrement…','Saving…');try{await s.f.setDoc(s.p,{...value,emailSince:s.f.serverTimestamp(),updatedAt:s.f.serverTimestamp()});if(session!==s)return;prefs={...prefs,...value};delete form.dataset.edited;status.textContent=t('Préférences enregistrées.','Preferences saved.');updateBadge();const box=document.querySelector('#cy-notification-feed');if(box)drawFeed(box)}catch{if(session===s)status.textContent=t('Échec de l’enregistrement. Réessayez.','Could not save. Try again.')}finally{delete form.dataset.saving;button.disabled=false}};
 }
 function page(shell){shell(t('Notifications','Notifications'),'<div class="cy-notify-layout"><section class="panel" id="cy-notification-feed" aria-live="polite"></section><form class="panel" id="cy-notification-settings"></form></div>');refresh()}
 return{connect,mount,page};
})();

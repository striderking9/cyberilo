'use strict';
const model=require('../public/notifications-model.js');
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function message(event,lang){
 if(!model.validEvent(event))throw Error('Invalid publication');
 const en=lang==='en',title=event.title[en?'en':'fr'];
 const label=({article:en?'New Insights article':'Nouvel article Insights',course:en?'New course':'Nouvelle formation',security:en?'Security alert':'Alerte de sécurité'})[event.kind];
 const url='https://cyberilo.com/'+event.path;
 const settings='https://cyberilo.com/#/notifications';
 const call=en?'Open on Cyberilo':'Découvrir sur Cyberilo';
 const safety=en?'Cyberilo never asks for your password or verification code by email. If in doubt, open cyberilo.com directly.':'Cyberilo ne demande jamais votre mot de passe ni votre code de vérification par e-mail. En cas de doute, ouvrez directement cyberilo.com.';
 const opt=en?'Manage preferences or unsubscribe':'Gérer mes préférences ou me désabonner';
 const intro=en?'You receive this email because you opted in to Cyberilo updates.':'Vous recevez cet e-mail car vous avez choisi les notifications Cyberilo.';
 return{subject:label+' | '+title,text:label+'\n'+title+'\n'+url+'\n\n'+safety+'\n'+intro+'\n'+opt+': '+settings+'\nCyberilo',html:'<!doctype html><html lang="'+(en?'en':'fr')+'"><body style="margin:0;background:#f5f7f9;font-family:Segoe UI,Arial,sans-serif;color:#273c4a"><main style="max-width:560px;margin:24px auto;background:white;padding:28px;border-radius:12px"><p style="font-size:22px;font-weight:bold;color:#2f5d7c">Cyberilo</p><p>'+escape(label)+'</p><h1 style="font-size:25px">'+escape(title)+'</h1><p><a style="background:#2f5d7c;color:white;padding:12px 18px;border-radius:6px;text-decoration:none;display:inline-block" href="'+escape(url)+'">'+escape(call)+'</a></p><p style="font-size:14px">'+escape(safety)+'</p><hr style="border:0;border-top:1px solid #d8e0e6"><p style="font-size:13px">'+escape(intro)+' <a href="'+settings+'">'+escape(opt)+'</a>.</p></main></body></html>'};
}
function liveAllowed(env){return env.CYBERILO_SEND_EMAILS==='approved'&&Number.isFinite(Date.parse(env.CYBERILO_EMAIL_START_AT||''))&&!!env.FIREBASE_ADMIN_JSON&&!!env.SMTP_HOST&&!!env.SMTP_USER&&!!env.SMTP_PASSWORD&&/^[-.\w+]+@cyberilo\.com$/i.test(env.EMAIL_FROM||'')&&['465','587'].includes(env.SMTP_PORT)}
module.exports={message,liveAllowed};

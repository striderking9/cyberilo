'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const model=require('../public/notifications-model.js'),{message,liveAllowed}=require('./notification-mail.cjs');
const feed=model.validate(JSON.parse(fs.readFileSync('public/notifications.json','utf8')));
async function main(){
 if(process.env.CYBERILO_SEND_EMAILS!=='approved'){
  const demo={id:'security-preview',kind:'security',path:'#/aide',publishedAt:'2026-12-27T00:00:00Z',title:{fr:'Exemple de notification',en:'Notification example'}};
  for(const lang of ['fr','en'])for(const event of [demo,...feed.events])if(!message(event,lang).html)throw Error('Template invalid');
  console.log('DRY RUN — bilingual templates checked; no Firebase access and no email sent. Publication count: '+feed.events.length);return;
 }
 if(!liveAllowed(process.env))throw Error('Live mode blocked: activation date or credentials missing');
 const backendRequire=require('node:module').createRequire(require('node:path').resolve('functions/package.json'));
 const {initializeApp,cert}=backendRequire('firebase-admin/app');
 const {getFirestore,FieldValue}=backendRequire('firebase-admin/firestore');
 const {getAuth}=backendRequire('firebase-admin/auth');
 const mailer=backendRequire('nodemailer');
 const app=initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_ADMIN_JSON))}),db=getFirestore(app),auth=getAuth(app);
 const start=Date.parse(process.env.CYBERILO_EMAIL_START_AT),now=Date.now();
 const events=feed.events.filter(e=>Date.parse(e.publishedAt)>=Math.max(start,now-7*86400000)&&Date.parse(e.publishedAt)<=now);
 const transport=mailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT),secure:process.env.SMTP_PORT==='465',requireTLS:true,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD},connectionTimeout:15000,socketTimeout:30000});
 let attempted=0,sent=0,failed=0;
 try{
  if(!events.length){console.log('No eligible publication.');return}
  // Only explicit opt-ins. Page through the private preference collection.
  const query=db.collection('notificationPreferences').where('email','==',true).orderBy('__name__');
  let cursor=null;
  while(attempted<100){
   const batch=await (cursor?query.startAfter(cursor):query).limit(100).get();
   if(batch.empty)break;
   for(const pref of batch.docs){
    if(attempted>=100)break;
    let user;try{user=await auth.getUser(pref.id)}catch(e){if(e.code==='auth/user-not-found')continue;throw e}
    if(user.disabled||!user.emailVerified||!user.email||!user.providerData.some(p=>p.providerId==='google.com'))continue;
    for(const event of events){
     if(attempted>=100)break;
     const key=crypto.createHash('sha256').update(pref.id+'\0'+event.id).digest('hex');
     const log=db.collection('notificationDeliveries').doc(key);
     const claimed=await db.runTransaction(async tx=>{
      const [current,prior]=await Promise.all([tx.get(pref.ref),tx.get(log)]);
      if(prior.exists||!current.exists||!model.eligible(event,current.data(),start))return null;
      tx.create(log,{eventId:event.id,status:'claimed',at:FieldValue.serverTimestamp()});return current.data().language;
     });
     if(!claimed)continue;
     attempted++;
     try{
      const latest=await pref.ref.get();
      if(!latest.exists||!model.eligible(event,latest.data(),start)){await log.update({status:'cancelled'});continue}
      const content=message(event,latest.data().language);
      const result=await transport.sendMail({from:{name:'Cyberilo',address:process.env.EMAIL_FROM},to:user.email,...content});
      if(!result.accepted?.length)throw Error('Not accepted');
      await log.update({status:'accepted',finishedAt:FieldValue.serverTimestamp()});sent++;
     }catch{failed++;await log.update({status:'uncertain',finishedAt:FieldValue.serverTimestamp()}).catch(()=>{});}
    }
   }
   cursor=batch.docs.at(-1);if(batch.size<100)break;
  }
 }finally{transport.close()}
 console.log('Email delivery: '+sent+' accepted, '+failed+' uncertain; no automatic retry of claimed messages.');
 if(failed)process.exitCode=1;
}
main().catch(()=>{console.error('Notification job failed; inspect configuration without exposing secrets.');process.exitCode=1});

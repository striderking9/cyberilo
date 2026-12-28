'use strict';
// Run only on a trusted administrator machine using existing ADC. Never package credentials.
const model=require('../public/admin-analytics-model.js');
const PROJECT='cyber-reflexe-452a9',LIMIT=5000;
const fallback={'securite-numerique':8,'proteger-ses-comptes':6,'proteger-son-telephone':6};
function touched(p){return !!p&&['completed','read','revealed'].some(k=>Array.isArray(p[k])&&p[k].length>0)||!!p&&['answers','lessonSteps','practiceAnswers'].some(k=>p[k]&&typeof p[k]==='object'&&Object.keys(p[k]).length>0);}
function aggregate(users,progress,modules,now=Date.now()){
 const date=model.day(now),start=Date.parse(date+'T00:00:00Z')-29*86400000;
 const roster=new Map(users.filter(u=>u.providerData?.some(p=>p.providerId==='google.com')).map(u=>[u.uid,u]));
 const counts=model.courses.map(id=>({id,modules:modules[id],started:0,completed:0}));
 const seen=new Set();
 for(const {uid,id,progress:p} of progress){const c=counts.find(x=>x.id===id);if(!c||!roster.has(uid)||!touched(p)||seen.has(uid+'|'+id))continue;seen.add(uid+'|'+id);c.started++;if(model.hasCompleted(p,c.modules))c.completed++;}
 const snapshot=model.snapshot({schema:1,date,accounts:roster.size,newAccounts30:[...roster.values()].filter(u=>{const created=Date.parse(u.metadata?.creationTime);return created>=start&&created<=now;}).length,courses:counts});
 if(!snapshot)throw Error('Invalid aggregate');return snapshot;
}
async function run(mode){
 if(!['--read','--publish'].includes(mode)||process.argv.length!==3)throw Error('Use --read or --publish explicitly; neither is run by GitHub Pages.');
 // Avoid accidental connection to an emulator or another project during production operation.
 if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Production command refuses emulator endpoints');
 const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore}=require('firebase-admin/firestore');
 const app=initializeApp({credential:applicationDefault(),projectId:PROJECT}),auth=getAuth(app),db=getFirestore(app);
 let users=[],token;do{const res=await auth.listUsers(1000,token);users.push(...res.users);if(users.length>LIMIT)throw Error('Bounded account scan exceeded; no snapshot published');token=res.pageToken;}while(token);
 const roster=users.filter(u=>u.providerData?.some(p=>p.providerId==='google.com')),modules={...fallback};
 const content=await db.getAll(...model.courses.map(id=>db.doc('content/'+(id===model.courses[0]?'catalog':id))));
 content.forEach((snap,i)=>{if(snap.exists){const d=snap.data();if(!Array.isArray(d.fr)||!Array.isArray(d.en)||d.fr.length!==d.en.length||d.fr.length<1||d.fr.length>24)throw Error('Invalid published catalog');modules[model.courses[i]]=d.fr.length;}});
 const progress=[];
 for(let i=0;i<roster.length;i+=100){const refs=roster.slice(i,i+100).flatMap(u=>model.courses.map(id=>db.doc('progress/'+u.uid+(id===model.courses[0]?'':'/courses/'+id))));if(!refs.length)continue;
  const docs=await db.getAll(...refs,{fieldMask:['progress.completed','progress.read','progress.revealed','progress.answers','progress.lessonSteps','progress.practiceAnswers']});
  for(const snap of docs){if(!snap.exists)continue;const parts=snap.ref.path.split('/');progress.push({uid:parts[1],id:parts.length===2?model.courses[0]:parts[3],progress:snap.data()?.progress});}}
 const summary=aggregate(users,progress,modules);if(mode==='--publish')await db.doc('analyticsSnapshots/current').set(summary);
 console.log(JSON.stringify({mode,snapshot:summary},null,2));
}
if(require.main===module)run(process.argv[2]).catch(()=>{console.error('Aggregation failed. Verify explicit mode, credentials, catalog and quota. No personal data logged.');process.exitCode=1;});
module.exports={aggregate,touched};

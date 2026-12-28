'use strict';
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc,getDocs,collection,serverTimestamp}=require('firebase/firestore');
const fs=require('node:fs');
(async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-cyberilo',firestore:{host:'127.0.0.1',port:8089,rules:fs.readFileSync(require('node:path').join(__dirname,'../../firestore.rules'),'utf8')}});
 try {
  await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'admins/admin'),{enabled:true});await setDoc(doc(c.firestore(),'analyticsSnapshots/current'),{schema:1,accounts:2});});
  const google=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore();
  const admin=google('admin'),member=google('member'),guest=env.unauthenticatedContext().firestore();
  const payload=()=>({date:'2026-12-28',linkedinClicks:4,facebookClicks:0,whatsappClicks:null,gaViews:3,firstPartyViews:null,updatedAt:serverTimestamp()});
  const path='analyticsDaily/2026-12-28';
  await assertSucceeds(setDoc(doc(admin,path),payload()));
  await assertSucceeds(getDocs(collection(admin,'analyticsDaily')));
  await assertSucceeds(getDoc(doc(admin,'analyticsSnapshots/current')));
  for(const db of [guest,member]){await assertFails(getDoc(doc(db,path)));await assertFails(setDoc(doc(db,path),payload()));await assertFails(getDoc(doc(db,'analyticsSnapshots/current')));}
  await assertFails(setDoc(doc(admin,path),{...payload(),email:'x@example.test'}));
  await assertFails(setDoc(doc(admin,path),{...payload(),gaViews:-1}));
  await assertFails(setDoc(doc(admin,path),{...payload(),firstPartyViews:12}));
  await assertFails(setDoc(doc(admin,'analyticsSnapshots/current'),{accounts:100}));
  await assertFails(getDocs(collection(admin,'progress')));
  console.log('Aggregate rules: admin-only, snapshot server-only, no public writes or raw progress lists.');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});

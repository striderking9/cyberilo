'use strict';
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc,deleteDoc,serverTimestamp,collection,getDocs}=require('firebase/firestore');
const fs=require('node:fs');
(async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-cyberilo',firestore:{host:'127.0.0.1',port:8089,rules:fs.readFileSync(require('node:path').join(__dirname,'../../firestore.rules'),'utf8')}});
 try{
  const db=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore();
  const a=db('alice'),b=db('bob'),guest=env.unauthenticatedContext().firestore();
  const pref=()=>({articles:true,courses:true,security:true,email:false,language:'fr',emailSince:serverTimestamp(),updatedAt:serverTimestamp()});
  await assertSucceeds(setDoc(doc(a,'notificationPreferences/alice'),pref()));
  await assertSucceeds(getDoc(doc(a,'notificationPreferences/alice')));
  await assertFails(getDoc(doc(b,'notificationPreferences/alice')));
  await assertFails(getDoc(doc(guest,'notificationPreferences/alice')));
  await assertFails(getDocs(collection(a,'notificationPreferences')));
  await assertFails(setDoc(doc(b,'notificationPreferences/alice'),pref()));
  await assertFails(setDoc(doc(a,'notificationPreferences/alice'),{...pref(),email:'yes'}));
  await assertFails(setDoc(doc(a,'notificationPreferences/alice'),{...pref(),emailSince:new Date(0)}));
  await assertFails(setDoc(doc(a,'notificationPreferences/alice'),{...pref(),address:'unverified@example.org'}));
  await assertSucceeds(setDoc(doc(a,'notificationReads/alice'),{ids:['article-test'],updatedAt:serverTimestamp()}));
  await assertFails(getDoc(doc(b,'notificationReads/alice')));
  await assertFails(setDoc(doc(a,'notificationReads/alice'),{ids:Array(201).fill('x'),updatedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(a,'notificationDeliveries/test'),{status:'accepted'}));
  await assertSucceeds(deleteDoc(doc(a,'notificationPreferences/alice')));
  await assertSucceeds(deleteDoc(doc(a,'notificationReads/alice')));
  console.log('Notification rules: owner isolation, consent validation, server-only delivery ledger OK.');
 }finally{await env.cleanup()}
})().catch(e=>{console.error(e);process.exitCode=1});

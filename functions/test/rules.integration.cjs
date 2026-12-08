const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc}=require('firebase/firestore');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-cyberilo',firestore:{host:'127.0.0.1',port:8089,rules:fs.readFileSync(require('node:path').join(__dirname,'../../firestore.rules'),'utf8')}});
 try{
  await env.withSecurityRulesDisabled(async c=>{for(const [path,data] of [['progress/alice',{uid:'alice',private:true}],['admins/alice',{enabled:true}],['contentDrafts/draft',{private:true}],['authFactors/alice',{enabled:true,secret:'private'}]])await setDoc(doc(c.firestore(),path),data);});
  const context=claims=>env.authenticatedContext('alice',claims).firestore();
  const password=context({email_verified:true,firebase:{sign_in_provider:'password'}});
  await assertFails(getDoc(doc(password,'progress/alice')));await assertFails(getDoc(doc(password,'contentDrafts/draft')));
  const bare=context({email_verified:true,firebase:{sign_in_provider:'custom'}});await assertFails(getDoc(doc(bare,'progress/alice')));
  const google=context({firebase:{sign_in_provider:'google.com'}});await assertSucceeds(getDoc(doc(google,'progress/alice')));await assertSucceeds(getDoc(doc(google,'contentDrafts/draft')));
  for(const factor of ['email','totp']){const db=context({email_verified:true,cyberilo_second_factor:factor,firebase:{sign_in_provider:'custom'}});await assertSucceeds(getDoc(doc(db,'progress/alice')));await assertSucceeds(getDoc(doc(db,'contentDrafts/draft')));await assertFails(getDoc(doc(db,'progress/bob')));await assertFails(getDoc(doc(db,'authFactors/alice')));await assertFails(setDoc(doc(db,'authFactors/alice'),{enabled:false}));}
  const unverified=context({email_verified:false,cyberilo_second_factor:'email',firebase:{sign_in_provider:'custom'}});await assertFails(getDoc(doc(unverified,'progress/alice')));await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'progress/alice')));
  console.log('Firestore emulator: password-only bypass denied; Google/email/TOTP allowed; account and factor isolation OK.');
  process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9098';
  const {initializeApp}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth');
  const app=initializeApp({projectId:'demo-cyberilo'}),auth=getAuth(app);const u=await auth.createUser({email:'fixture@example.org',password:'a unique test password'});assert(u.providerData.some(p=>p.providerId==='password'));await auth.updateUser(u.uid,{emailVerified:true});
  const token=await auth.createCustomToken(u.uid,{cyberilo_second_factor:'email'});
  const response=await fetch('http://127.0.0.1:9098/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-key',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token,returnSecureToken:true})});const body=await response.json();assert(response.ok,JSON.stringify(body));const claims=JSON.parse(Buffer.from(body.idToken.split('.')[1],'base64url'));assert.equal(claims.email_verified,true);assert.equal(claims.firebase.sign_in_provider,'custom');assert.equal(claims.cyberilo_second_factor,'email');
  const response2=await fetch('http://127.0.0.1:9098/securetoken.googleapis.com/v1/token?key=fake-key',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:body.refreshToken})});const refreshed=await response2.json();assert(response2.ok,JSON.stringify(refreshed));const renewed=JSON.parse(Buffer.from(refreshed.id_token.split('.')[1],'base64url'));assert.equal(renewed.cyberilo_second_factor,'email');assert.equal(renewed.firebase.sign_in_provider,'custom');await auth.deleteUser(u.uid);
  console.log('Auth emulator: password provider, verified email, custom factor claims and refresh retention OK.');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});

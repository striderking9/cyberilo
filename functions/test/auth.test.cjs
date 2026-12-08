'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createSecurity,identity,trusted}=require('../security.cjs');
const {createService}=require('../service.cjs');
function fixture(){
 let time=1800000000000,tail=Promise.resolve(),failMail=false;
 const map=new Map(),deliveries=[],issued=[];
 const store={doc(path){return {path,async get(){return {data:()=>structuredClone(map.get(path))};},async set(v){map.set(path,structuredClone(v));},async update(v){map.set(path,{...map.get(path),...structuredClone(v)});},async delete(){map.delete(path);}};},runTransaction(fn){const op=tail.then(async()=>{const writes=[];const result=await fn({get:r=>r.get(),set:(r,v)=>writes.push(()=>r.set(v)),update:(r,v)=>writes.push(()=>r.update(v)),delete:r=>writes.push(()=>r.delete())});for(const w of writes)await w();return result;});tail=op.catch(()=>{});return op;}};
 const security=createSecurity(crypto.randomBytes(32).toString('base64'));
 const account={uid:'alice',email:'alice@example.org',emailVerified:false,providerData:[{providerId:'password'}],tokensValidAfterTime:'initial'};
 const accounts={async password(input){assert.equal(input.password,'a long unique password');return {...account};},async get(uid){assert.equal(uid,account.uid);return {...account};},async verifyEmail(){account.emailVerified=true;},async token(uid,claims){issued.push({uid,claims});return 'signed-token';},async delete(){account.disabled=true;}};
 const service=createService({store,security,accounts,now:()=>time,qr:async()=>'data:image/png;base64,test',mail:async(email,code)=>{if(failMail)throw Error('SMTP');deliveries.push({email,code});}});
 const auth=(factor='email')=>({uid:'alice',token:{firebase:{sign_in_provider:'custom'},email_verified:true,cyberilo_second_factor:factor,auth_time:Math.floor(time/1000)}});
 return {service,security,map,deliveries,issued,account,auth,now:()=>time,advance:n=>{time+=n;},mailFails:()=>{failMail=true;},input:{mode:'login',email:'alice@example.org',password:'a long unique password',method:'email'},body:c=>({challengeId:c.challengeId,challengeSecret:c.challengeSecret}),code:()=>deliveries.at(-1).code};
}
const rejected=(fn,code)=>assert.rejects(fn,e=>e.code===code);
test('input validation and password-only session rejection',()=>{
 assert.throws(()=>identity({mode:'signup',email:'x@example.org',password:'short'}));
 for(const email of ['x,y@example.org','x@example.org,b@example.net','x<y>@example.org','a..b@example.org','a@example.org\r\nBcc:x@example.net'])assert.throws(()=>identity({mode:'login',email,password:'password'}));
 assert.throws(()=>identity({mode:'signup',email:'x@example.org',password:'long enough password',method:'totp'}));
 assert.equal(identity({mode:'login',email:' X@Example.org ',password:'password'}).email,'x@example.org');
 assert.equal(trusted({firebase:{sign_in_provider:'password'},email_verified:true}),false);
 assert.equal(trusted({firebase:{sign_in_provider:'custom'},email_verified:true}),false);
 assert.equal(trusted({firebase:{sign_in_provider:'custom'},email_verified:false,cyberilo_second_factor:'email'}),false);
 assert.equal(trusted({firebase:{sign_in_provider:'google.com'}}),true);
});
test('email signup issues no token before verification, and rejects replay',async()=>{
 const f=fixture(),c=await f.service.begin({...f.input,mode:'signup'},'ip');assert.equal(f.issued.length,0);assert.equal(f.account.emailVerified,false);
 await f.service.verify({...f.body(c),code:f.code()},'ip');assert.equal(f.account.emailVerified,true);assert.deepEqual(f.issued,[{uid:'alice',claims:{cyberilo_second_factor:'email'}}]);
 await rejected(()=>f.service.verify({...f.body(c),code:f.code()},'ip'),'deadline-exceeded');
});
test('binding, expiry and five failed attempts block session creation',async()=>{
 const f=fixture(),c=await f.service.begin(f.input,'ip');
 await rejected(()=>f.service.verify({...f.body(c),challengeSecret:'0'.repeat(64),code:f.code()},'ip'),'unauthenticated');
 const wrong=f.code()==='000000'?'000001':'000000';for(let i=0;i<5;i++)await rejected(()=>f.service.verify({...f.body(c),code:wrong},'ip'),'unauthenticated');
 await rejected(()=>f.service.verify({...f.body(c),code:f.code()},'ip'),'deadline-exceeded');assert.equal(f.issued.length,0);
 const next=await f.service.begin(f.input,'ip');f.advance(600001);await rejected(()=>f.service.verify({...f.body(next),code:f.code()},'ip'),'deadline-exceeded');
});
test('resend cooldown, previous code invalidation and unchanged expiry',async()=>{
 const f=fixture(),c=await f.service.begin(f.input,'ip'),old=f.code();await rejected(()=>f.service.resend(f.body(c),'ip'),'resource-exhausted');
 f.advance(60001);await f.service.resend(f.body(c),'ip');if(old!==f.code())await rejected(()=>f.service.verify({...f.body(c),code:old},'ip'),'unauthenticated');
 assert.equal(f.map.get('authChallenges/'+c.challengeId).expires,c.expiresAt);await f.service.verify({...f.body(c),code:f.code()},'ip');assert.equal(f.issued.length,1);
});
test('superseded challenge and simultaneous verification cannot create two sessions',async()=>{
 const f=fixture(),first=await f.service.begin(f.input,'ip'),old=f.code(),second=await f.service.begin(f.input,'ip');
 await rejected(()=>f.service.verify({...f.body(first),code:old},'ip'),'deadline-exceeded');
 const results=await Promise.allSettled([1,2].map(()=>f.service.verify({...f.body(second),code:f.code()},'ip')));assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.issued.length,1);
});
test('changed password and disabled account invalidate pending authentication',async()=>{
 const f=fixture(),c=await f.service.begin(f.input,'ip');f.account.tokensValidAfterTime='changed';await rejected(()=>f.service.verify({...f.body(c),code:f.code()},'ip'),'unauthenticated');assert.equal(f.issued.length,0);
 const d=await f.service.begin(f.input,'ip');f.account.disabled=true;await rejected(()=>f.service.verify({...f.body(d),code:f.code()},'ip'),'unauthenticated');
});
test('SMTP failure never grants session, requests are capped per email',async()=>{
 const f=fixture();f.mailFails();await rejected(()=>f.service.begin(f.input,'ip'),'unavailable');assert.equal(f.issued.length,0);
 for(let i=0;i<7;i++)await rejected(()=>f.service.begin(f.input,'ip'),'unavailable');await rejected(()=>f.service.begin(f.input,'another-ip'),'resource-exhausted');
});
test('verified address, encrypted account-bound secret, enrollment proof, TOTP replay and removal',async()=>{
 const f=fixture();await rejected(()=>f.service.begin({...f.input,method:'totp'},'ip'),'failed-precondition');await rejected(()=>f.service.enroll(f.auth()),'failed-precondition');f.account.emailVerified=true;
 const setup=await f.service.enroll(f.auth()),pending=f.map.get('authPendingFactors/alice');assert.equal(JSON.stringify(pending).includes(setup.secret),false);assert.throws(()=>f.security.decrypt(pending.secret,'bob'));
 await f.service.confirmEnrollment(f.auth(),{code:f.security.totp(setup.secret,'').generate({timestamp:f.now()})});assert.equal((await f.service.status(f.auth())).totpEnabled,true);await rejected(()=>f.service.enroll(f.auth()),'already-exists');
 f.advance(30000);const c=await f.service.begin({...f.input,method:'totp'},'ip'),code=f.security.totp(setup.secret,'').generate({timestamp:f.now()});await f.service.verify({...f.body(c),code},'ip');assert.equal(f.issued.at(-1).claims.cyberilo_second_factor,'totp');
 const d=await f.service.begin({...f.input,method:'totp'},'ip');await rejected(()=>f.service.verify({...f.body(d),code},'ip'),'unauthenticated');
 f.advance(30000);await f.service.remove(f.auth(),{code:f.security.totp(setup.secret,'').generate({timestamp:f.now()})});assert.equal((await f.service.status(f.auth())).totpEnabled,false);
});
test('factor changes require recent sign-in, and enrollment attempts are limited',async()=>{
 const f=fixture();f.account.emailVerified=true;await f.service.enroll(f.auth());assert.equal((await f.service.status(f.auth())).totpEnabled,false);
 const old=f.auth();f.advance(301000);await rejected(()=>f.service.enroll(old),'failed-precondition');await rejected(()=>f.service.enroll({uid:'alice',token:{firebase:{sign_in_provider:'password'},auth_time:f.now()/1000}}),'unauthenticated');
 const pending=f.map.get('authPendingFactors/alice'),code=f.security.totp(f.security.decrypt(pending.secret,'alice'),'').generate({timestamp:f.now()}),wrong=code==='000000'?'000001':'000000';
 for(let i=0;i<5;i++)await rejected(()=>f.service.confirmEnrollment(f.auth(),{code:wrong}),'unauthenticated');await rejected(()=>f.service.confirmEnrollment(f.auth(),{code}),'deadline-exceeded');
});

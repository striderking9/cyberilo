/* Cyberilo V1.6 — aggregate-only administration contracts. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CyberAdminAnalyticsModel=api;})(typeof window!=='undefined'?window:null,function(){
'use strict';
const fields=['linkedinClicks','facebookClicks','whatsappClicks','gaViews','firstPartyViews'];
const courses=['securite-numerique','proteger-ses-comptes','proteger-son-telephone'];
const MAX=100000000;
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX;
const isoDay=s=>typeof s==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const day=d=>new Date(d).toISOString().slice(0,10);
function windowDays(n,now=Date.now()){if(![7,30].includes(n))throw Error('Invalid window');return Array.from({length:n},(_,i)=>day(now-(n-1-i)*86400000));}
function row(data){if(!data||!isoDay(data.date)||!fields.every(k=>data[k]===null||count(data[k])))return null;return {date:data.date,...Object.fromEntries(fields.map(k=>[k,data[k]]))};}
function input(date,values){const out={date};for(const key of fields){const raw=values[key];out[key]=raw===''||raw===null?null:typeof raw==='string'&&/^\d{1,9}$/.test(raw)?Number(raw):raw;}const clean=row(out);if(!clean)throw Error('Invalid aggregate');return clean;}
function summarize(rows,dates){
 const allowed=new Set(dates),byDay=new Map();
 for(const raw of rows){const r=row(raw);if(r&&allowed.has(r.date))byDay.set(r.date,r);}
 return Object.fromEntries(fields.map(k=>{const present=[...byDay.values()].filter(r=>r[k]!==null);return[k,{total:present.length?present.reduce((a,r)=>a+r[k],0):null,days:present.length,series:dates.map(date=>({date,value:byDay.get(date)?.[k]??null}))}]}));
}
function snapshot(data){if(!data||data.schema!==1||!isoDay(data.date)||!count(data.accounts)||!count(data.newAccounts30)||data.newAccounts30>data.accounts||!Array.isArray(data.courses)||data.courses.length!==courses.length)return null;const ids=new Set();for(const c of data.courses){if(!courses.includes(c.id)||ids.has(c.id)||!count(c.started)||!count(c.completed)||c.completed>c.started||c.started>data.accounts||!Number.isInteger(c.modules)||c.modules<1||c.modules>24)return null;ids.add(c.id);}return{schema:1,date:data.date,accounts:data.accounts,newAccounts30:data.newAccounts30,courses:data.courses.map(({id,started,completed,modules})=>({id,started,completed,modules}))};}
function hasCompleted(progress,modules){if(!Array.isArray(progress?.completed)||!Number.isInteger(modules)||modules<1||modules>24)return false;const completed=new Set(progress.completed.filter(Number.isInteger));return Array.from({length:modules},(_,i)=>i).every(i=>completed.has(i));}
return {fields,courses,isoDay,day,windowDays,row,input,summarize,snapshot,hasCompleted};
});

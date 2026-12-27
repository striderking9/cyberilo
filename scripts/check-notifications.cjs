'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const model=require('../public/notifications-model.js');
const feed=model.validate(JSON.parse(fs.readFileSync('public/notifications.json','utf8')));
const ctx=vm.createContext({window:{},structuredClone});
for(const file of ['course.js','learning-data.js','course-en.js','account-course.js','phone-course.js','platform.js'])vm.runInContext(fs.readFileSync('public/'+file,'utf8'),ctx,{filename:file});
const courses=ctx.window.CyberPlatform.courses().map(c=>c.id).sort();
const articles=fs.readdirSync('public/insights',{withFileTypes:true}).filter(d=>d.isDirectory()&&fs.existsSync('public/insights/'+d.name+'/index.html')).map(d=>d.name).sort();
for(const [kind,actual,baseline] of [['article',articles,feed.baseline.articles],['course',courses,feed.baseline.courses]]){
 const announced=feed.events.filter(e=>e.kind===kind).map(e=>e.id.slice(kind.length+1));
 assert.equal(new Set([...baseline,...announced]).size,baseline.length+announced.length,'Duplicate baseline publication');
 assert.deepEqual(Array.from([...baseline,...announced]).sort(),Array.from(actual),'Publication missing or stale: '+kind+' — update public/notifications.json');
}
for(const e of feed.events)assert(Date.parse(e.publishedAt)<=Date.now(),'Future publication: '+e.id);
console.log('Notification catalog: validated, complete and bilingual.');

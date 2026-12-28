const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ID,KEY,pageInfo,mount}=require('../public/analytics.js');
const url='https://cyberilo.com/insights/veille-2026-w52/?lang=fr&utm_source=linkedin&utm_medium=social&utm_campaign=insights_002';
test('campaign and sanitized referrer, no fragment',()=>{
  const result=pageInfo(url+'#summary','https://www.linkedin.com/feed/?email=user@example.com','fr');
  assert.equal(result.page_location,url);
  assert.equal(result.page_referrer,'https://www.linkedin.com/');
  assert.equal(result.language,'fr');
  assert.equal(result.page_title,'Cyberilo Insights — veille-2026-w52');
});
test('reject private, test, unexpected and invalid campaign URLs',()=>{
  for(const u of ['https://cyberilo.com/#/compte','https://cyberilo.com/#/reussite?nom=Alice','https://cyberilo.com/','http://localhost/insights/',url+'&email=a@example.com',url.replace('linkedin','a@example.com'),url.replace('insights_002','secret')])assert.equal(pageInfo(u,'','fr'),null,u);
  assert.equal(pageInfo('https://cyberilo.com/#/reussite?nom=Alice','','fr',true),null);
  assert.ok(pageInfo('https://cyberilo.com/#/catalogue','','fr',true));
});
function mock(href=url,saved=null){
  const listeners={},storage=new Map(saved?[[KEY,saved]]:[]);
  function node(tag){
    return {tag,children:[],events:{},hidden:false,appendChild(v){this.children.push(v);},addEventListener(k,v){this.events[k]=v;},setAttribute(){},focus(){}};
  }
  const body=node('body'),head=node('head'),footer=node('footer');
  const win={location:{href,pathname:new URL(href).pathname},document:{readyState:'complete',documentElement:{lang:'fr'},body,head,cookie:'',referrer:'https://linkedin.com/',createElement:node,querySelector:()=>footer,addEventListener(){}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},MutationObserver:class{observe(){}},addEventListener:(k,v)=>listeners[k]=v};
  return {win,storage,body,head,footer,listeners};
}
test('no network tag or events before consent or after refusal; withdrawal disables measurement',()=>{
  const {win,body,head,storage}=mock();
  mount(win);
  assert.equal(win['ga-disable-'+ID],true);
  assert.equal(head.children.length,0);
  assert.equal(win.dataLayer,undefined);
  const panel=body.children[0];assert.equal(panel.hidden,false);
  const [refuse,accept]=panel.children[3].children;
  refuse.events.click();
  assert.equal(storage.get(KEY),'denied');
  assert.equal(head.children.length,0);
  win.CyberiloAnalytics.open();accept.events.click();
  assert.equal(storage.get(KEY),'granted');
  assert.equal(head.children.length,1);
  assert.equal(head.children[0].src,'https://www.googletagmanager.com/gtag/js?id='+ID);
  const commands=win.dataLayer.map(x=>Array.from(x));
  assert.equal(commands[0][0],'consent');
  assert.equal(commands[0][2].analytics_storage,'denied');
  assert.equal(commands[1][2].ad_storage,'denied');
  assert.equal(commands.filter(x=>x[0]==='event'&&x[1]==='page_view').length,1);
  assert.equal(commands.find(x=>x[0]==='config')[2].send_page_view,false);
  refuse.events.click();
  assert.equal(win['ga-disable-'+ID],true);
  assert.equal(storage.get(KEY),'denied');
  assert.equal(Array.from(win.dataLayer.at(-1))[2].analytics_storage,'denied');
});
test('stored choice and no duplicate tag, private SPA never loads',()=>{
  const {win,head,listeners}=mock(url,'granted');
  mount(win);listeners.hashchange();assert.equal(head.children.length,1);
  assert.equal(win.dataLayer.filter(x=>x[0]==='event').length,1);
  const priv=mock('https://cyberilo.com/#/compte','granted');mount(priv.win);
  assert.equal(priv.head.children.length,0);
  const denied=mock(url,'denied');mount(denied.win);
  assert.equal(denied.head.children.length,0);
});

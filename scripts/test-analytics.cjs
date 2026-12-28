const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ID,KEY,pageInfo,mount}=require('../public/analytics.js');
const url='https://cyberilo.com/insights/veille-2026-w52/?lang=fr&utm_source=linkedin&utm_medium=social&utm_campaign=insights_002';
const fbUrl=url.replace('linkedin','facebook');
const decorated=fbUrl+'&fbclid=SIMULATED';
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
  const replacements=[];
  win.history={state:{fixture:true},replaceState(state,title,next){
    // Verify the click ID is discarded prior to any tag insertion/event.
    assert.equal(head.children.length,0);
    assert.equal(win.dataLayer,undefined);
    assert.equal(win['ga-disable-'+ID],true);
    replacements.push({state,next});
    win.location.href=new URL(next,win.location.href).href;
    win.location.pathname=new URL(win.location.href).pathname;
  }};
  return {win,storage,body,head,footer,listeners,replacements};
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

test('Facebook click ID is removed before consent, preserves campaign fields, language and article fragment',()=>{
  const clean=fbUrl.replace('lang=fr','lang=en')+'#summary';
  const dirty=clean.replace('#summary','&fbclid=FIRST&fbclid=SECOND#summary');
  const {win,body,head,replacements,storage}=mock(dirty);
  assert.equal(pageInfo(dirty,'','en'),null); // Unsanitized URL stays blocked.
  win.document.documentElement.lang='en';
  mount(win);
  assert.equal(win.location.href,clean);
  assert.deepEqual(replacements,[{state:{fixture:true},next:clean}]);
  assert.equal(body.children[0].hidden,false);
  assert.equal(head.children.length,0);
  assert.equal(win.dataLayer,undefined);
  assert.equal(storage.size,0);
  const [refuse,accept]=body.children[0].children[3].children;
  refuse.events.click();
  assert.equal(head.children.length,0);
  assert.equal(win.dataLayer,undefined);
  assert.equal(storage.get(KEY),'denied');
  win.CyberiloAnalytics.open();
  accept.events.click();
  assert.equal(head.children.length,1);
  const commands=win.dataLayer.map(x=>Array.from(x));
  const events=commands.filter(x=>x[0]==='event'&&x[1]==='page_view');
  assert.equal(events.length,1);
  assert.equal(events[0][2].page_location,clean.replace('#summary',''));
  assert.equal(events[0][2].language,'en');
  assert.equal(commands.find(x=>x[0]==='config')[2].page_location,clean.replace('#summary',''));
  assert.doesNotMatch(JSON.stringify(commands),/fbclid|FIRST|SECOND/);
  assert.doesNotMatch(JSON.stringify([...storage]),/fbclid|FIRST|SECOND/);
  refuse.events.click();
  assert.equal(storage.get(KEY),'denied');
  assert.equal(win['ga-disable-'+ID],true);
});
test('Facebook link with saved consent or refusal, including upcoming editions',()=>{
  const next=fbUrl.replace('w52','w01').replace('2026','2027').replace('insights_002','insights_003');
  for (const choice of ['granted','denied']){
    const {win,body,head,listeners}=mock(next+'&fbclid=SIMULATED',choice);
    mount(win);
    assert.equal(win.location.href,next);
    assert.equal(body.children[0].hidden,true);
    assert.equal(head.children.length,choice==='granted'?1:0);
    listeners.hashchange();
    assert.equal(head.children.length,choice==='granted'?1:0);
    if(choice==='granted'){
      assert.equal(win.dataLayer.filter(x=>x[0]==='event').length,1);
      assert.doesNotMatch(JSON.stringify(win.dataLayer),/fbclid|SIMULATED/);
      assert.equal(Array.from(win.dataLayer.find(x=>x[0]==='event'))[2].page_location,next);
    } else assert.equal(win.dataLayer,undefined);
  }
});
test('unrelated URL parameters, invalid campaigns, non-Facebook and private routes still fail closed',()=>{
  for(const href of [
    decorated+'&email=private@example.com',decorated+'&utm_content=extra',
    decorated.replace('facebook','linkedin'),decorated.replace('social','referral'),
    decorated.replace('insights_002','secret'),decorated+'&utm_source=facebook',
    'https://cyberilo.com/#/compte?fbclid=SIMULATED',
    'https://cyberilo.com/?fbclid=SIMULATED#/catalogue',
    decorated.replace('cyberilo.com','example.com'),
  ]){
    const {win,body,head,replacements}=mock(href,'granted');
    mount(win);
    assert.equal(win.location.href,href);
    assert.equal(replacements.length,0);
    assert.equal(body.children[0].hidden,true);
    assert.equal(head.children.length,0);
    assert.equal(win.dataLayer,undefined);
    assert.equal(win['ga-disable-'+ID],true);
  }
});
test('failed history sanitization never activates analytics even with saved acceptance',()=>{
  for(const replaceState of [()=>{throw Error('blocked');},()=>{}]){
    const {win,body,head}=mock(decorated,'granted');
    win.history.replaceState=replaceState;
    mount(win);
    assert.equal(win.location.href,decorated);
    assert.equal(body.children[0].hidden,true);
    assert.equal(head.children.length,0);
    assert.equal(win.dataLayer,undefined);
    assert.equal(win['ga-disable-'+ID],true);
  }
});

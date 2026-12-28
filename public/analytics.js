/* Cyberilo — consent-first audience measurement (GA4). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else api.mount(root);
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  const ID = 'G-YL6SKHLN2Q';
  const KEY = 'cyberilo-analytics-consent-v1';
  // Keep the account/course SPA unmeasured until enhanced measurement is disabled
  // in the GA4 console and its hash route behaviour has been validated.
  const TRACK_SPA = false;
  const ADS_DENIED = {ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied'};
  const DENIED = {...ADS_DENIED, analytics_storage:'denied'};
  const GRANTED = {...ADS_DENIED, analytics_storage:'granted'};
  const sources = new Set(['linkedin','facebook','whatsapp','instagram','google','newsletter','cyberilo']);
  const mediums = new Set(['social','organic','email','referral']);
  const pathPattern = /^\/insights\/(?:veille-\d{4}-w\d{2}\/)?$/;
  const publicRoutes = new Set(['#/','#/catalogue','#/formations','#/a-propos','#/sources','#/aide','#/confidentialite']);
  function pageInfo(href, referrer, language, trackSpa = TRACK_SPA) {
    let u;
    try {u = new URL(href);} catch {return null;}
    if (u.origin !== 'https://cyberilo.com') return null;
    let path = u.pathname.replace(/index\.html$/, '');
    if (!path.endsWith('/')) path += '/';
    if (!pathPattern.test(path)) {
      if (!trackSpa || path !== '/' || (u.hash && !publicRoutes.has(u.hash))) return null;
    }
    const cleaned = new URL(u.origin + path);
    // Unknown query parameters are never forwarded; skip those visits altogether.
    if ([...u.searchParams.keys()].some(k=>!['lang','utm_source','utm_medium','utm_campaign'].includes(k))) return null;
    for (const [key, value] of u.searchParams) {
      if (key === 'lang' && ['fr','en'].includes(value)) cleaned.searchParams.set(key,value);
      else if (key === 'utm_source' && sources.has(value)) cleaned.searchParams.set(key,value);
      else if (key === 'utm_medium' && mediums.has(value)) cleaned.searchParams.set(key,value);
      else if (key === 'utm_campaign' && /^(?:insights_\d{3,6}|cyberilo_(?:launch|courses))$/.test(value)) cleaned.searchParams.set(key,value);
      else return null;
    }
    if (path === '/') cleaned.hash = u.hash || '#/';
    let safeReferrer = '';
    try { const r = new URL(referrer); if (['https:','http:'].includes(r.protocol)) safeReferrer = r.origin + '/'; } catch {}
    return {
      page_location: cleaned.href,
      page_referrer: safeReferrer,
      page_title: path === '/' ? 'Cyberilo — '+(u.hash||'#/').slice(2) : path === '/insights/' ? 'Cyberilo Insights' : 'Cyberilo Insights — '+path.split('/')[2],
      language: language === 'en' ? 'en' : 'fr'
    };
  }
  // Facebook can append its click ID to a campaign URL. Discard it locally,
  // only on an otherwise approved Insights campaign. Do not let pageInfo
  // accept an unsanitized URL: if history replacement fails, remain fail-closed.
  function discardFacebookClickId(w) {
    try {
      const u=new URL(w.location.href);
      if (u.origin!=='https://cyberilo.com'||!u.searchParams.has('fbclid')) return;
      const path=u.pathname.replace(/index\.html$/,'').replace(/\/?$/,'/');
      if (!pathPattern.test(path)) return;
      if (u.searchParams.getAll('utm_source').length!==1||
          u.searchParams.get('utm_source')!=='facebook'||
          u.searchParams.getAll('utm_medium').length!==1||
          u.searchParams.get('utm_medium')!=='social'||
          u.searchParams.getAll('utm_campaign').length!==1||
          !/^insights_\d{3,6}$/.test(u.searchParams.get('utm_campaign'))) return;
      u.searchParams.delete('fbclid');
      if (!pageInfo(u.href,'','fr',false)) return;
      w.history.replaceState(w.history.state,'',u.href);
    } catch { /* A blocked history update leaves pageInfo rejecting the URL. */ }
  }
  function mount(w) {
    if (!w || w.CyberiloAnalytics) return;
    const d=w.document, disable='ga-disable-'+ID;
    // Before checking consent or inserting any Google script, sanitize the
    // actual browser URL; cleaning only GA4's page_location is insufficient.
    w[disable]=true;
    discardFacebookClickId(w);
    let preference=null, loaded=false, lastPage='', panel, settings, title, description, accept, refuse, policy, linkText;
    try { preference=w.localStorage.getItem(KEY); } catch {}
    if (!['granted','denied'].includes(preference)) preference=null;
    const lang=()=>d.documentElement.lang==='en'?'en':'fr';
    const info=()=>pageInfo(w.location.href,d.referrer,lang());
    const isInsights=()=>pathPattern.test(w.location.pathname.replace(/index\.html$/,'').replace(/\/?$/,'/'));
    function measure() {
      const page=info();
      if (preference!=='granted'||!page) {w[disable]=true;return;}
      w[disable]=false;
      if (!loaded) {
        w.dataLayer=w.dataLayer||[];
        w.gtag=function(){w.dataLayer.push(arguments);};
        w.gtag('consent','default',DENIED);
        w.gtag('consent','update',GRANTED);
        w.gtag('set', {allow_google_signals:false,allow_ad_personalization_signals:false,ads_data_redaction:true,url_passthrough:false});
        w.gtag('js',new Date());
        w.gtag('config',ID,{...page,send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,cookie_expires:15552000,cookie_update:false});
        const script=d.createElement('script');
        script.async=true;script.referrerPolicy='origin';
        script.src='https://www.googletagmanager.com/gtag/js?id='+ID;
        d.head.appendChild(script);
        loaded=true;
      }
      if(lastPage===page.page_location)return;
      w.gtag('event','page_view',{...page,send_to:ID});
      lastPage=page.page_location;
    }
    function clearCookies() {
      for(const item of d.cookie.split(';')) {
        const name=item.split('=')[0].trim();
        if(!/^_ga(?:_[A-Za-z0-9]+)?$/.test(name))continue;
        for(const domain of ['', '; Domain=cyberilo.com', '; Domain=.cyberilo.com']) {
          d.cookie=name+'=; Max-Age=0; Path=/'+domain+'; SameSite=Lax; Secure';
        }
      }
    }
    function choose(value, persist=true) {
      preference=value;
      if(persist)try{w.localStorage.setItem(KEY,value);}catch{}
      if(value==='denied') {
        w[disable]=true;
        if(loaded)w.gtag('consent','update',DENIED);
        clearCookies();lastPage='';
      } else {
        if(loaded)w.gtag('consent','update',GRANTED);
        measure();
      }
      if(panel)panel.hidden=true;
      if(settings)settings.focus({preventScroll:true});
    }
    function element(tag, cls, parent) {
      const node=d.createElement(tag);if(cls)node.className=cls;parent.appendChild(node);return node;
    }
    function translate() {
      const en=lang()==='en';
      title.textContent=en?'Audience measurement':'Mesure d’audience';
      description.textContent=en?'With your consent, Google Analytics measures visits and campaign performance using analytics cookies. No advertising tracking. Refusing does not affect access.':'Avec votre accord, Google Analytics mesure les visites et les campagnes grâce à des cookies d’audience. Aucun suivi publicitaire. Le refus ne limite pas l’accès.';
      accept.textContent=en?'Accept':'Accepter';refuse.textContent=en?'Decline':'Refuser';
      linkText.textContent=en?'Privacy notice':'Confidentialité';
      if(settings)settings.textContent=en?'Analytics preferences':'Préférences de mesure d’audience';
      panel.setAttribute('aria-label',title.textContent);
    }
    function open() {panel.hidden=false;translate();title.focus();}
    function init() {
      panel=element('section','cyberilo-consent',d.body);panel.hidden=true;panel.setAttribute('role','region');
      title=element('h2','',panel);title.tabIndex=-1;
      description=element('p','',panel);
      policy=element('p','cyberilo-consent-policy',panel);
      linkText=element('a','',policy);
      linkText.href='/#/confidentialite';
      const actions=element('div','cyberilo-consent-actions',panel);
      refuse=element('button','',actions);refuse.type='button';refuse.addEventListener('click',()=>choose('denied'));
      accept=element('button','',actions);accept.type='button';accept.addEventListener('click',()=>choose('granted'));
      if(isInsights()) {
        const footer=d.querySelector('footer')||d.body;
        settings=element('button','cyberilo-consent-settings',footer);settings.type='button';settings.addEventListener('click',open);
      }
      d.addEventListener('click',e=>{if(e.target.closest('[data-cyberilo-analytics]'))open();});
      new w.MutationObserver(translate).observe(d.documentElement,{attributes:true,attributeFilter:['lang']});
      translate();
      if(info()&&preference===null)panel.hidden=false;
      measure();
    }
    w.CyberiloAnalytics={open:()=>panel&&open()};
    w.addEventListener('storage',e=>{if(e.key===KEY){if(e.newValue==='granted'||e.newValue==='denied')choose(e.newValue,false);else{choose('denied',false);preference=null;if(info()&&panel)panel.hidden=false;}}});
    w.addEventListener('hashchange',measure);
    if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',init,{once:true});else init();
  }
  return {ID,KEY,pageInfo,mount};
});

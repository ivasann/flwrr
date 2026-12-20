'use strict';
// The saved editor settings remain individually editable. A preset never overwrites
// the user's color mode, panel size, pencil settings or motion accessibility choice.
const Bundles=(()=>{
  const presets={
    apple:{name:'Apple',theme:'paper',appearance:7,text:2,panel:3,button:0,toggle:0,logo:0,appIcon:2,actions:3,delete:0,typing:0,caret:0,speed:350},
    tokyo:{name:'Tokyo Night',theme:'tokyo',appearance:11,text:3,panel:2,button:1,toggle:1,logo:4,appIcon:3,actions:4,delete:2,typing:2,caret:2,speed:240},
    solar:{name:'Solarized',theme:'solar',appearance:9,text:0,panel:0,button:2,toggle:0,logo:3,appIcon:1,actions:1,delete:1,typing:2,caret:1,speed:440},
    pine:{name:'Christmas',theme:'pine',appearance:13,text:1,panel:4,button:5,toggle:2,logo:1,appIcon:1,actions:5,delete:0,typing:3,caret:1,speed:530},
    midnight:{name:'New Year',theme:'midnight',appearance:12,text:0,panel:5,button:4,toggle:0,logo:5,appIcon:3,actions:3,delete:0,typing:3,caret:2,speed:390},
    mono:{name:'Monokai',theme:'mono',appearance:6,text:4,panel:6,button:3,toggle:1,logo:0,appIcon:0,actions:1,delete:3,typing:1,caret:0,speed:350}
  };
  const art={
    apple:['#e4ecda','#486451','#b85c51','<path d="M13 35 39 25 65 3 55 29 89 17 57 42 41 47 27 38Z" fill="currentColor"/><path d="m13 35 30 2 22-34-26 22z" fill="var(--spot)"/><path d="m43 37 12-8 2 13m-14-5-2 10m2-10-4-12" fill="none" stroke="var(--wash)" stroke-width="1.3"/>'],
    tokyo:['#e5e2f6','#625d89','#e99485','<circle cx="54" cy="23" r="17" fill="var(--spot)"/><path d="M1 48h98M8 47V34h10v13m6 0V24h8v23m5 0V36h11v11m5 0 9-33 9 33m-9-33V5m-6 26h12m-11-7h10M76 47V28h8v19m4 0V37h7v10" stroke="currentColor" stroke-width="2" fill="var(--wash)"/>'],
    solar:['#f8ebd4','#53817c','#df9463','<circle cx="50" cy="24" r="16" fill="var(--spot)"/><path d="M3 32q14-7 28 0t29 0t37 0v18H3" fill="var(--wash)"/><path d="M3 32q14-7 28 0t29 0t37 0M10 39q10-5 21 0t29 0t31 0M26 46q20 6 39 0" fill="none" stroke="currentColor" stroke-width="2.4"/>'],
    pine:['#d9ece2','#4c755f','#c56650','<path fill="currentColor" d="M50 7 36 25h7L29 40h42L57 25h7zM48 40h4v7h-4z"/><path d="m39 27 19 6m-13-14 12 4" stroke="var(--wash)" stroke-width="2"/><path fill="var(--spot)" d="m50 1 2 5 5 1-5 2-2 5-2-5-5-2 5-1z"/><path d="M22 16h3m-10 15h3m57-15h3m0 17h3M35 8h2" stroke="#fff" stroke-width="2"/>'],
    midnight:['#efe2ef','#947088','#d4964c','<path d="M44 4q1 22 20 22-19 2-20 23-1-21-21-23Q43 25 44 4" fill="var(--spot)"/><path d="M68 2q1 12 11 12-10 1-11 12-1-11-11-12Q67 14 68 2M69 32l4 6-4 6-4-6zM22 7l3 4-3 4-3-4z" fill="currentColor"/>'],
    mono:['#edeada','#727846','#c17c75','<path d="M35 13 21 25l14 12m30-24 14 12-14 12" fill="none" stroke="currentColor" stroke-width="4"/><path d="m55 7-10 36" stroke="var(--spot)" stroke-width="4"/>']
  };
  const fields=['appearance','text','panel','button','toggle','logo','appIcon','actions','delete','typing','caret','speed'];
  function tiles(){
    return Object.entries(presets).map(([key,p])=>{
      const [bg,ink,accent,graphic]=art[key];
      return `<button type="button" data-bundle="${key}" aria-pressed="false"><span style="--wash:${bg};--spot:${accent};color:${ink}"><svg aria-hidden="true" viewBox="0 0 100 52">${graphic}</svg></span>${p.name}</button>`;
    }).join('');
  }
  function install({settings,options,isPreview,colors,pulse,active,unlock,applyBundle,currentTheme,restore}){
    const controls=Object.fromEntries([...options.querySelectorAll('[data-setting]')].map(el=>[el.dataset.setting,el]));
    const label=k=>controls[k].closest('label').firstChild.textContent.trim();
    const value=(p,k)=>k==='speed'?p.speed+' ms':controls[k].options[p[k]].textContent;
    const summary=p=>[value(p,'appearance'),value(p,'panel'),p.typing===1?'Typing off':value(p,'typing')].join(' · ');
    function match(){
      return Object.keys(presets).find(key=>{
        const p=presets[key];
        return p.theme===currentTheme()&&fields.every(k=>Number(controls[k].value)===p[k]);
      });
    }
    let chosen='apple',checkout='';
    const group=document.createElement('div');
    group.className='bundle-bank';
    group.innerHTML='<div class="bundle-label">Writing bundles <small></small></div><div class="bundle-tiles">'+tiles()+'</div><p></p>';
    options.prepend(group);
    // Keep the individual controls accessible alongside one-click presets.
    const palette=options.querySelector('.theme-grid');
    const heading=document.createElement('h5');
    heading.textContent='Color palette';
    palette.before(heading);
    function refresh(){
      const key=match();
      group.querySelector('small').textContent=key?presets[key].name:'Custom';
      group.querySelector('p').textContent=key?summary(presets[key]):'Select a bundle to apply its colors and motion together.';
      for(const el of group.querySelectorAll('[data-bundle]'))el.setAttribute('aria-pressed',String(el.dataset.bundle===key));
    }
    function use(key){
      if(!active()||!Object.hasOwn(presets,key))return;
      applyBundle(presets[key]);
      refresh();
    }
    for(const button of group.querySelectorAll('button'))button.onclick=()=>use(button.dataset.bundle);
    options.addEventListener('change',refresh);
    options.addEventListener('input',refresh);
    palette.addEventListener('click',refresh);
    const dialog=document.createElement('dialog');
    dialog.id='pricing';
    dialog.setAttribute('aria-labelledby','plans-heading');
    document.body.append(dialog);
    const $=q=>dialog.querySelector(q);
    dialog.innerHTML=`
      <div class="plan-top"><span>flwr. <i> / </i> Pricing</span><button class="plans-close" aria-label="Close pricing">×</button></div>
      <div class="plan-body">
        <section class="plan-gallery">
          <h2 id="plans-heading">Your little <em>world.</em></h2>
          <p>Six writing bundles. One lifetime purchase.</p>
          <div class="bundle-tiles" role="group" aria-label="Explore writing bundles">${tiles()}</div>
          <div class="bundle-review">
            <div class="bundle-sample">
              <div class="sample-bar">
                <span>SUNDAY  ·  20 DEC<i class="sample-ink" aria-hidden="true"></i></span>
                <button type="button" class="sample-toggle"></button>
              </div>
              <div class="sample-line">
                <input aria-label="Try typing in this bundle" placeholder="The little things I love…" maxlength="120" autocomplete="off" spellcheck="false">
                <span class="sample-pal" aria-hidden="true"></span>
              </div>
            <button class="try-live">Try in my journal →</button></div>
            <div aria-live="polite"><h3></h3><p></p></div>
            <details><summary>Explore bundle details</summary><dl></dl></details>
          </div>
        </section>
        <section class="plan-cards" aria-label="Plans">
          <div class="plan-free"><h3>Free <span>$0</span></h3>
            <p>Unlimited writing, offline access, PDF notes and backups.</p>
            <button class="use-free">Continue for free →</button>
          </div>
          <div class="plan-paid">
            <div class="lake"><div class="pal-float" aria-hidden="true"></div></div><h3>Premium <span>$9 USD</span></h3>
            <p>One payment. No subscription.</p>
            <ul><li>Six themes, yours to mix and match</li><li>Custom paper, motion and typing</li><li>Animated pixel garden and desk pals</li></ul>
            <a class="plan-buy" hidden target="_blank" rel="noopener noreferrer">Unlock all six · $9</a>
            <button class="plan-try" hidden></button>
            <button class="plan-apply" hidden></button>
            <small class="plan-note"></small>
            <button hidden class="plan-restore">Already paid? Enter your license key</button>
          </div>
        </section>
      </div>`;
    const sample=$('.bundle-sample'),line=$('.sample-line input'),mode=$('.sample-toggle');
    const trace=$('.sample-ink'),motion=matchMedia('(prefers-reduced-motion: reduce)');
    let night=false,stroke;
    function cancelStroke(){stroke?.cancel();stroke=null}
    function play(){
      if(stroke?.playState==='running')return;
      const preset=presets[chosen];
      stroke=pulse(trace,preset.typing,preset.speed);
    }
    function paintSample(){
      const p=presets[chosen];
      const [paper,ink,muted,rule,nav,,,accent]=colors(p.theme,night);
      for(const [key,tone] of Object.entries({paper,ink,muted,rule,nav,poppy:accent})){
        sample.style.setProperty('--'+key,tone);
      }
      mode.innerHTML=(night?
        '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></svg>Light':
        '<svg viewBox="0 0 24 24"><path d="M20.6 14.1A9.2 9.2 0 0 1 9.9 3.4a8.9 8.9 0 1 0 10.7 10.7Z"/></svg>Dark');
      mode.setAttribute('aria-label',night?'Preview light palette':'Preview dark palette');
      sample.dataset.mode=night?'dark':'light';
      $('.sample-pal').innerHTML=Stationery.drawing(Stationery.defaultPal(p.theme));
      $('.pal-float').innerHTML=$('.sample-pal').innerHTML;cancelStroke();
      if(dialog.open)play();
    }
    mode.onclick=()=>{night=!night;paintSample()};
    line.addEventListener('input',e=>{if(!e.isComposing&&e.inputType==='insertText')play()});
    line.addEventListener('compositionstart',cancelStroke);
    motion.addEventListener('change',cancelStroke);
    dialog.addEventListener('close',()=>{cancelStroke();line.value=''});
    function showBundle(key){
      chosen=key;
      paintSample();
      const p=presets[key];
      for(const button of dialog.querySelectorAll('[data-bundle]'))button.setAttribute('aria-pressed',String(button.dataset.bundle===key));
      $('.bundle-review h3').textContent=p.name;
      $('.bundle-review p').textContent=summary(p);
      const list=$('dl');
      list.replaceChildren();
      for(const k of fields){
        const term=document.createElement('dt'),desc=document.createElement('dd');
        term.textContent=label(k);desc.textContent=value(p,k);
        list.append(term,desc);
      }
      $('.plan-apply').textContent='Apply '+p.name+' bundle';
      $('.plan-try').textContent='Unlock all six · $9';
    }
    for(const button of dialog.querySelectorAll('[data-bundle]'))button.onclick=()=>showBundle(button.dataset.bundle);
    function sync(url){
      checkout=url;
      const paid=active();
      $('.plan-buy').hidden=$('.plan-restore').hidden=isPreview||paid||!checkout;
      if(checkout&&!isPreview)$('.plan-buy').href=checkout;
      else $('.plan-buy').removeAttribute('href');
      $('.plan-try').hidden=!isPreview||paid;
      $('.plan-apply').hidden=!paid;
      $('.plan-note').textContent=paid?(isPreview?'Preview access · No payment taken':'Premium active in this browser'):
        isPreview?'Checkout preview · No charge':checkout?'Pay once through Polar. No subscription.':'Premium coming soon. Try every bundle here.';
      $('.use-free').textContent=paid?'Back to journal →':'Continue for free →';
      refresh();
    }
    function open(){
      night=document.documentElement.classList.contains('fm-night');
      showBundle(match()||chosen);
      sync(checkout);
      dialog.showModal();
      if(location.protocol.startsWith('http')&&!location.hash)history.replaceState(null,'','#pricing');
      dialog.scrollTop=0;
      play();
    }
    dialog.addEventListener('close',()=>{
      if(location.hash==='#pricing')history.replaceState(null,'',location.pathname+location.search);
    });
    const browse=document.createElement('button');
    const gear=document.getElementById('settings-btn');
    browse.type='button';
    browse.className=gear.className+' view-pricing';
    browse.id='pricing-btn';
    browse.setAttribute('aria-label','Pricing');
    browse.title='Pricing';
    browse.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" aria-hidden="true"><path d="M10 4Q10 13 2 13Q10 13 10 22Q10 13 18 13Q10 13 10 4ZM19 1V9M15 5H23"/></svg><span>Pricing</span><span class="badge">Premium</span>';
    gear.before(browse);
    browse.onclick=()=>{
      if(document.getElementById('mobile-menu-btn').getAttribute('aria-expanded')==='true')
        document.getElementById('close-sidebar-mobile').click();
      open();
    };
    const exit=()=>{
      dialog.close();
      if(document.querySelector('#fx-auth[open]'))document.getElementById('fx-enter').click();
      else if(!document.getElementById('settings-modal').classList.contains('hidden'))document.getElementById('close-settings-btn').click();
    };
    $('.use-free').onclick=exit;
    $('.plans-close').onclick=()=>dialog.close();
    $('.plan-restore').onclick=()=>{
      dialog.close();
      if(document.querySelector('#fx-auth[open]'))document.getElementById('cover-settings').click();
      restore();
    };
    $('.plan-apply').onclick=()=>{use(chosen);exit()};
    if(isPreview){
      const preview=document.createElement('dialog');
      preview.id='polar-preview';
      preview.setAttribute('aria-labelledby','checkout-heading');
      preview.innerHTML=`<small>POLAR · CHECKOUT PREVIEW</small>
        <h2 id="checkout-heading">FLWR Premium</h2>
        <p>$9 USD · One payment · All six bundles</p>
        <div class="receipt"><span>Starting bundle</span><strong></strong></div>
        <p class="demo-message">This is a demo. No payment details are collected and no charge will be made.</p>
        <button class="confirm-demo"></button><button class="go-back">Back to pricing</button>`;
      document.body.append(preview);
      $('.try-live').onclick=()=>{unlock();use(chosen);exit()};
      $('.plan-try').onclick=()=>{
        preview.querySelector('strong').textContent=presets[chosen].name;
        preview.querySelector('.confirm-demo').textContent='Try '+presets[chosen].name+' in my journal';
        preview.showModal();
      };
      preview.querySelector('.go-back').onclick=()=>preview.close();
      preview.querySelector('.confirm-demo').onclick=()=>{
        preview.close();unlock();use(chosen);exit();
      };
    }
    $('.plan-buy').onclick=()=>{try{sessionStorage.setItem('flwr_pending_bundle',chosen)}catch{}};
    function restorePurchase(){
      try{
        const key=sessionStorage.getItem('flwr_pending_bundle');
        sessionStorage.removeItem('flwr_pending_bundle');
        if(key)use(key);
      }catch{}
    }
    return {sync,open,restorePurchase};
  }
  return {install};
})();

'use strict';
// The saved editor settings remain individually editable. A preset never overwrites
// the user's color mode, panel size, pencil settings or motion accessibility choice.
const brandKeys=['yuki','nanten','akari','hatsu','kado','joya'];
function winterBrand(key){
 const i=brandKeys.indexOf(key);
 return '<span class="lockup" style="--brand:#'+["535a50", "995951", "806041", "565e75", "795941", "ffefd0"][i]+'"><img alt="" src="./icons/'+key+'.svg"><span>flwr.<small>'+["花・日記", "꽃, 일기", "దినచర్య", "दैनन्दिनी", "journaling app", "花・日記 • journal"][i]+'</small></span></span>';
}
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
  const winter={"yuki": ["pine", "Yuki & Momi", "雪・樅 • snow & christmas pine", "fffcf4 dbe5e1 426557 b34e42 333831", "426557", "<g transform=\"translate(50 26) rotate(0) scale(0.71)\"><g transform=\"translate(0 0) rotate(0) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(72) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(144) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(216) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(288) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><circle cx=\"0\" cy=\"0\" r=\"5\" fill=\"#426557\"/></g>"], "nanten": ["apple", "Nanten & Mochi", "南天・餅 • japanese new year", "fff8e9 f1d7d2 b5483c 85977d 453935", "b75a48", "<g transform=\"translate(50 26) rotate(0) scale(0.71)\"><path d=\"M10 -32A33 33 0 1 0 33 8A28 28 0 0 1 10 -32\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><g transform=\"translate(14 -12) rotate(0) scale(0.36)\"><g transform=\"translate(0 0) rotate(0) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(72) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(144) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(216) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(288) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><circle cx=\"0\" cy=\"0\" r=\"5\" fill=\"#b75a48\"/></g></g>"], "akari": ["solar", "Akari & Kane", "灯・鐘 • fairy lights & eve", "fffae9 efc46e b76a44 586a4b 49352b", "cf9540", "<g transform=\"translate(50 26) rotate(0) scale(0.71)\"><path d=\"M0 29L-32 -9L-10 -3Z\" fill=\"#fff9e9\" stroke=\"#cf9540\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M0 29L-10 -3L0 -28L10 -3Z\" fill=\"#fff9e9\" stroke=\"#cf9540\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M0 29L32 -9L10 -3Z\" fill=\"#fff9e9\" stroke=\"#cf9540\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>"], "hatsu": ["tokyo", "Hatsuhinode", "初日の出 • first sunrise", "fcfdfe f4b18e da8f92 667b92 2e3541", "586b85", "<g transform=\"translate(50 26) rotate(0) scale(0.71)\"><circle r=\"31\" fill=\"none\" stroke=\"#fff9e9\" stroke-width=\"2.2\"/><g transform=\"translate(0 17) rotate(-54) scale(0.83)\"><path d=\"M0 0Q-21 -20 0 -40Q21 -20 0 0\" fill=\"#fff9e9\" stroke=\"#586b85\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 17) rotate(54) scale(0.83)\"><path d=\"M0 0Q-21 -20 0 -40Q21 -20 0 0\" fill=\"#fff9e9\" stroke=\"#586b85\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 17) rotate(0) scale(0.83)\"><path d=\"M0 0Q-21 -20 0 -40Q21 -20 0 0\" fill=\"#fff9e9\" stroke=\"#586b85\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><circle cx=\"0\" cy=\"6\" r=\"5\" fill=\"#ffb58c\"/></g>"], "kado": ["pine", "Kadomatsu & Yuzu", "門松・柚子 • new year morning", "fffbed a0b08a e9b544 bb7253 414632", "829669", "<g transform=\"translate(50 26) rotate(0) scale(0.71)\"><g transform=\"translate(0 0) rotate(0) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(72) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(144) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(216) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(288) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><circle cx=\"0\" cy=\"0\" r=\"5\" fill=\"#edb745\"/></g>"], "joya": ["midnight", "Joya & Hoshi", "除夜・星 • cosy eve dark mode", "102a28 526970 f2c472 ce7a71 f9f5e8", "e7ad54", "<g transform=\"translate(50 26) rotate(0) scale(0.71)\"><g transform=\"translate(0 0) rotate(0) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(72) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(144) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(216) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><g transform=\"translate(0 0) rotate(288) scale(1)\"><path d=\"M0 2 Q-22 -14 -6 -27 L0 -23 L6 -27 Q22 -14 0 2\" fill=\"#fff9e9\" stroke=\"none\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g><circle cx=\"0\" cy=\"0\" r=\"5\" fill=\"#e7ad54\"/></g>"]};
  for(const [key,[base,name,sub,colors,accent,icon]] of Object.entries(winter)){
    presets[key]={...presets[base],name,theme:key,logo:6+brandKeys.indexOf(key),appIcon:4+brandKeys.indexOf(key)};
    art[key]=['#'+accent,'#fff','#fff',icon];
  }
  const fields=['appearance','text','panel','button','toggle','logo','appIcon','actions','delete','typing','caret','speed'];
  function tiles(core=false){
    return Object.entries(presets).filter(([key])=>!core||!winter[key]).map(([key,p])=>{
      if(winter[key])return `<button type="button" class="winter-choice" data-bundle="${key}" aria-pressed="false"><img alt="" src="./icons/${key}-tile.svg">${p.name}<i class="strips">${winter[key][3].split(' ').map(c=>'<b style="background:#'+c+'"></b>').join('')}</i></button>`;
      const [bg,ink,accent,graphic]=art[key];
      return `<button type="button" data-bundle="${key}" aria-pressed="false"><span style="--wash:${bg};--spot:${accent};color:${ink}"><svg aria-hidden="true" viewBox="0 0 100 52">${graphic}</svg></span>${p.name}${winter[key]?'<i class="strips">'+winter[key][3].split(' ').map(c=>'<b style="background:#'+c+'"></b>').join('')+'</i>':''}</button>`;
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
      if(Cloud.billing&&!Cloud.premium){open();return}
      if(!active()||!Object.hasOwn(presets,key))return;
      applyBundle(presets[key]);
      refresh();
    }
    for(const button of group.querySelectorAll('button'))button.onclick=()=>use(button.dataset.bundle);
    options.addEventListener('change',refresh);
    options.addEventListener('input',refresh);
    palette.addEventListener('click',refresh);
    refresh();
    const dialog=document.createElement('dialog');
    dialog.id='pricing';
    dialog.setAttribute('aria-labelledby','plans-heading');
    document.body.append(dialog);
    const $=q=>dialog.querySelector(q);
    dialog.innerHTML=`
      <div class="offer-top">
        <div class="offer-brand"></div>
        <button class="offer-close" aria-label="Close pricing">×</button>
      </div>
      <div class="offer-intro"><h2 id="plans-heading">Stop renting your thoughts.</h2><p>One simple payment. Yours forever.</p></div>
      <div class="offer-grid">
        <section class="offer-tier">
          <h3>Free forever</h3><strong data-free>$0</strong>
          <p>Everything you need to write.</p>
          <ul><li>Unlimited entries on this device</li><li>Classic light and dark themes</li><li>PDF notes and offline backups</li><li>Optional encrypted journal sync</li></ul>
          <button class="offer-action" data-start>Start writing free</button>
        </section>
        <section class="offer-tier offer-premium">
          <span class="offer-tag">Lifetime access</span>
          <div class="offer-art" role="img" aria-label="Writing by lamplight beside a moonlit lake"></div>
          <h3>Own flwr.</h3><div class="offer-amount"><strong data-price></strong> <span>once</span></div>
          <ul><li>All 12 writing themes</li><li>Animated pixel garden and desk pals</li><li>Custom paper, motion and typing sounds</li><li>One payment, no subscriptions</li></ul>
          <button class="offer-action" data-buy></button><small role="status" class="offer-status"></small>
        </section>
      </div>
      <p class="offer-foot"><svg width="15" height="17" viewBox="0 0 18 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="8" width="14" height="10" rx="2"/><path d="M5 8V5a4 4 0 0 1 8 0v3"/></svg> Your journal stays on this device unless you enable sync.</p>`;
    const quote=Cloud.price;
    function money(value){
      const currency=quote.currency.toUpperCase();
      return new Intl.NumberFormat(currency==='USD'?'en-US':currency==='INR'?'en-IN':navigator.language,
        {style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:2}).format(value/quote.scale);
    }
    const price=quote?money(quote.amount):'—',cta=$('[data-buy]'),note=$('.offer-status');
    $('[data-free]').textContent=quote?money(0):'0';
    $('[data-price]').textContent=price;
    cta.disabled=!Cloud.premium&&(!Cloud.billing||!quote);
    cta.textContent=Cloud.premium?'Premium unlocked':cta.disabled?'Checkout unavailable':'Unlock Lifetime — '+price+'  →';
    note.textContent=Cloud.premium?'Your purchase is linked to this account.':cta.disabled?
      (navigator.onLine?'Payments are not open yet.':'Reconnect to see your price.'):
      (Cloud.user?'Secure checkout with '+(Cloud.provider==='razorpay'?'Razorpay':'Dodo Payments'):'Sign in with Google to purchase')+' · Taxes may apply';
    function open(){
      $('.offer-brand').innerHTML='<img class="flwr-tagline-lockup" src="./brand/wordmark-tagline/flwr-tagline-dark.svg" alt="flwr — a space for notes">';
      if(!dialog.open)dialog.showModal();
      dialog.scrollTop=0;
      if(location.protocol.startsWith('http')&&!location.hash)history.replaceState(null,'','#pricing');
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
    $('[data-start]').onclick=exit;
    $('.offer-close').onclick=()=>dialog.close();
    cta.onclick=async()=>{
      if(Cloud.premium){exit();return}
      cta.disabled=true;
      // Razorpay renders its own overlay outside this native dialog. Close the
      // pricing dialog first so the browser's top layer cannot cover Checkout.
      const reopenPricing=dialog.open;
      if(reopenPricing)dialog.close();
      try{
        const completed=await Cloud.checkout();
        if(completed===false){if(!dialog.open)open();
          // Razorpay was dismissed by the customer. Leave pricing closed and
          // return to the journal instead of reopening the same static dialog.
          note.textContent='Payment cancelled.';
        }
        cta.disabled=false;
      }catch(e){
        if(!dialog.open)open();
        const message=typeof e?.message==='string'?e.message:'';
        const browserFailure=message==='Razorpay checkout could not load.'
          ?'Razorpay Checkout script could not load. Check whether the browser blocked checkout.razorpay.com.'
          :message==='Razorpay checkout is unavailable.'
            ?'Razorpay script loaded, but Checkout did not initialize. Reload and retry.'
            :/^(Razorpay|NetworkError|Failed to fetch|Load failed|Refused to)/i.test(message)
              ?'Razorpay could not open: '+message.slice(0,140)
              :'';
        const failure=e.stage==='api'||e.stage==='config'||e.stage==='verify'
          ?message
          :browserFailure;
        note.textContent=e.status===409?'Your price changed. Refresh to review it.':e.status===401||e.status===403?'Sign in again to continue.':e.status===402?'Payment failed. Please try again.':failure||'Checkout unavailable. Please try again later.';
        cta.disabled=false;
      }
    };
    try{
      if(Cloud.user&&sessionStorage.getItem('flwr-return-pricing')){
        sessionStorage.removeItem('flwr-return-pricing');
        queueMicrotask(open);
      }
    }catch{}
    window.addEventListener('hashchange',()=>{if(location.hash==='#pricing'&&!dialog.open)open()});
    return {refresh};
  }
  return {install};
})();

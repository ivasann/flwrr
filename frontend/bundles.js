'use strict';
// The saved editor settings remain individually editable. A preset never overwrites
// the user's color mode, panel size, pencil settings, brand logo, icon or motion choice.
const brandKeys=['yuki','nanten','akari','hatsu','kado','joya'];
function winterBrand(key){
 const i=brandKeys.indexOf(key);
 const subs=[
   "\u82b1\u30fb\u65e5\u8a18",
   "\uaf43, \uc77c\uae30",
   "\u0c26\u0c3f\u0c28\u0c1a\u0c30\u0c4d\u0c2f",
   "\u0926\u0948\u0928\u0928\u094d\u0926\u093f\u0928\u0940",
   "journaling app",
   "\u82b1\u30fb\u65e5\u8a18 \u2022 journal"
 ];
 return '<span class="lockup" style="--brand:#'+["535a50","995951","806041","565e75","795941","ffefd0"][i]+'"><img alt="" src="./icons/'+key+'.svg"><span>flwr.<small>'+subs[i]+'</small></span></span>';
}
const Bundles=(()=>{
  const presets={
    still:    {name:'Still',    theme:'still',    appearance:7, text:2,panel:3,button:0,toggle:0,actions:3,delete:0,typing:0,caret:0,speed:350},
    daily:    {name:'Daily',    theme:'daily',    appearance:10,text:0,panel:2,button:2,toggle:1,actions:0,delete:0,typing:2,caret:1,speed:300},
    beyond:   {name:'Beyond',   theme:'beyond',   appearance:9, text:0,panel:0,button:2,toggle:2,actions:1,delete:1,typing:2,caret:2,speed:420},
    quiet:    {name:'Quiet',    theme:'quiet',    appearance:11,text:3,panel:1,button:1,toggle:1,actions:4,delete:2,typing:1,caret:0,speed:220},
    inner:    {name:'Inner',    theme:'inner',    appearance:13,text:1,panel:4,button:5,toggle:2,actions:5,delete:0,typing:3,caret:1,speed:520},
    elsewhere:{name:'Elsewhere',theme:'elsewhere',appearance:6, text:4,panel:5,button:3,toggle:0,actions:3,delete:3,typing:1,caret:2,speed:340}
  };
  // [paper, nav, rule, ink, accent] — Elsewhere previews its signature dark edition
  const specimens={
    still:    ['#faf8f4','#f2eee7','#e6dfd6','#231f1d','#8a5a44'],
    daily:    ['#fbfbf9','#f1f3f0','#dce1dc','#1e2421','#2f5d50'],
    beyond:   ['#faf5eb','#f2ebd9','#e6dac5','#2b2118','#b06a2b'],
    quiet:    ['#f8fafc','#eff2f6','#dde3ea','#1e2630','#446282'],
    inner:    ['#f7f5ee','#eeece2','#dfddd0','#2a2c22','#637046'],
    elsewhere:['#0d0d0d','#080808','#242422','#efefec','#d9a452']
  };
  const fields=['appearance','text','panel','button','toggle','actions','delete','typing','caret','speed'];
  function tileSvg([paper,nav,rule,ink,accent]){
    return `<svg aria-hidden="true" viewBox="0 0 100 56" style="display:block;width:100%;height:auto;border-radius:6px;box-shadow:inset 0 0 0 1px ${rule}">`
      +`<rect width="100" height="56" fill="${paper}"/>`
      +`<rect width="22" height="56" fill="${nav}"/>`
      +`<line x1="22" y1="0" x2="22" y2="56" stroke="${rule}" stroke-width="1"/>`
      +`<circle cx="11" cy="12" r="2.4" fill="${accent}"/>`
      +`<rect x="6" y="21" width="10" height="1.6" rx="0.8" fill="${rule}"/>`
      +`<rect x="6" y="27" width="8" height="1.6" rx="0.8" fill="${rule}"/>`
      +`<rect x="33" y="13" width="26" height="3" rx="1.5" fill="${ink}" opacity="0.9"/>`
      +`<rect x="33" y="22" width="52" height="1.8" rx="0.9" fill="${ink}" opacity="0.22"/>`
      +`<rect x="33" y="29" width="46" height="1.8" rx="0.9" fill="${ink}" opacity="0.18"/>`
      +`<rect x="33" y="36" width="32" height="1.8" rx="0.9" fill="${accent}" opacity="0.72"/>`
      +`</svg>`;
  }
  function tiles(){
    return Object.entries(presets).map(([key,p])=>{
      const strip='<i class="strips">'+specimens[key].map(c=>'<b style="background:'+c+'"></b>').join('')+'</i>';
      return `<button type="button" class="winter-choice" data-bundle="${key}" aria-pressed="false">${tileSvg(specimens[key])}${p.name}${strip}</button>`;
    }).join('');
  }
  function install({settings,options,isPreview,colors,pulse,active,unlock,applyBundle,currentTheme,restore}){
    const controls=Object.fromEntries([...options.querySelectorAll('[data-setting]')].map(el=>[el.dataset.setting,el]));
    const value=(p,k)=>k==='speed'?p.speed+' ms':controls[k].options[p[k]].textContent;
    const summary=p=>[value(p,'appearance'),value(p,'panel'),p.typing===1?'Typing off':value(p,'typing')].join(' \u00b7 ');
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
    const palette=options.querySelector('.theme-grid');
    const heading=document.createElement('h5');
    heading.textContent='Color palette';
    palette.before(heading);
    function refresh(){
      const key=match();
      group.querySelector('small').textContent=key?presets[key].name:'Custom';
      group.querySelector('p').textContent=key?summary(presets[key]):'Select a bundle to apply its palette and motion together.';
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
    dialog.className='flwr-pricing-backdrop';
    dialog.setAttribute('aria-labelledby','flwr-pricing-heading');
    document.body.append(dialog);
    const $=q=>dialog.querySelector(q);
    dialog.innerHTML=`
      <div class="flwr-pricing-modal">
        <div class="flwr-pricing-brand" aria-hidden="true">
          <img class="flwr-brand-lockup flwr-brand-lockup--light" src="./brand/wordmark-tagline/flwr-tagline-dark.svg" alt="flwr — a space for notes">
          <img class="flwr-brand-lockup flwr-brand-lockup--dark" src="./brand/wordmark-tagline/flwr-tagline-light.svg" alt="flwr — a space for notes">
        </div>
        <button class="flwr-pricing-close" type="button" aria-label="Close pricing">\u00d7</button>

        <div class="flwr-pricing-header">
          <h2 id="flwr-pricing-heading" class="flwr-pricing-headline">Stop renting your thoughts.</h2>
          <p class="flwr-pricing-subtitle">One simple payment. Yours forever.</p>
        </div>

        <div class="flwr-pricing-grid">
          <div class="flwr-plan-card flwr-plan-card--free">
            <div class="flwr-plan-head">
              <h3 class="flwr-plan-title">Free forever</h3>
              <div class="flwr-plan-price">
                <span class="flwr-plan-currency" data-currency-symbol>\u20b9</span><span>0</span>
              </div>
              <p class="flwr-plan-desc">Everything you need to write.</p>
            </div>
            <hr class="flwr-plan-divider" />
            <ul class="flwr-plan-list">
              <li>Unlimited entries on this device</li>
              <li>Classic light and dark themes</li>
              <li>Local storage &amp; manual backups</li>
            </ul>
            <button class="flwr-plan-btn flwr-plan-btn--free" type="button" data-start>Start writing free</button>
          </div>

          <div class="flwr-plan-card flwr-plan-card--lifetime">
            <span class="flwr-plan-badge">Lifetime access</span>
            <img
              class="flwr-plan-sticker"
              src="./assets/keep-flwr-collage.png"
              alt=""
              aria-hidden="true"
            />

            <div class="flwr-plan-head flwr-plan-head--lifetime">
              <h3 class="flwr-plan-title"><span class="flwr-plan-title--keep">Keep flwr.</span></h3>
              <div class="flwr-plan-price">
                <span class="flwr-plan-currency" data-currency-symbol>\u20b9</span>
                <span data-lifetime-amount>399</span>
                <span class="flwr-plan-once">once</span>
              </div>
            </div>
            <hr class="flwr-plan-divider" />
            <ul class="flwr-plan-list">
              <li>6 quiet stationery editions</li>
              <li>Encrypted sync across devices</li>
              <li>Keepsake &amp; Year-Book PDF export</li>
              <li>One payment, all future updates</li>
            </ul>
            <button class="flwr-plan-btn flwr-plan-btn--lifetime" type="button" data-unlock-btn>
              Unlock Lifetime \u2014 \u20b9399 \u2192
            </button>
            <p class="flwr-plan-legal" role="status">Sign in with Google to purchase \u00b7 Taxes may apply</p>
          </div>
        </div>

        <p class="flwr-pricing-footer">
          <svg class="flwr-lock-icon" width="14" height="15" viewBox="0 0 18 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2.5" y="8.5" width="13" height="9.5" rx="2"/><path d="M5.5 8.5V5.5a3.5 3.5 0 0 1 7 0v3"/></svg>
          <span>Your journal stays on this device unless you enable sync.</span>
        </p>
      </div>`;
    const cta=$('[data-unlock-btn]'),note=$('.flwr-plan-legal');
    function applyPricing(cfg){
      const symbol=cfg?.symbol||(Cloud.price?.currency==='usd'?'$':'\u20b9');
      const amount=Number.isFinite(cfg?.amount)?cfg.amount:(Cloud.price?Math.round(Cloud.price.amount/Cloud.price.scale):399);
      const provider=cfg?.provider||Cloud.provider;
      for(const el of dialog.querySelectorAll('[data-currency-symbol]'))el.textContent=symbol;
      const amountEl=$('[data-lifetime-amount]');
      if(amountEl)amountEl.textContent=String(amount);
      cta.disabled=!Cloud.premium&&!Cloud.billing;
      cta.textContent=Cloud.premium?'Premium unlocked':'Unlock Lifetime \u2014 '+symbol+amount+' \u2192';
      note.textContent=Cloud.premium?'Your purchase is linked to this account.':
        (Cloud.user?'Secure checkout with '+(provider==='razorpay'?'Razorpay':'Dodo Payments'):'Sign in with Google to purchase')+' \u00b7 Taxes may apply';
    }
    applyPricing();
    async function refreshBillingConfig(){
      try{
        const res=await fetch('/api/billing/config',{credentials:'same-origin',cache:'no-store'});
        if(!res.ok)return;
        const cfg=await res.json();
        if(cfg&&typeof cfg.symbol==='string'&&Number.isFinite(cfg.amount)){
          applyPricing(cfg);
        }
      }catch{}
    }
    function open(){
      if(!dialog.open)dialog.showModal();
      dialog.scrollTop=0;
      refreshBillingConfig();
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
    $('.flwr-pricing-close').onclick=()=>dialog.close();
    cta.onclick=async()=>{
      if(Cloud.premium){exit();return}
      cta.disabled=true;
      const reopenPricing=dialog.open;
      if(reopenPricing)dialog.close();
      try{
        const completed=await Cloud.checkout();
        if(completed===false){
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
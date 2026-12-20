'use strict';
const Studio=(()=>{
  // Replaced only when exporting the review copy. No URL or stored flag can grant access.
  const isPreview=true;
  const root=document.documentElement;
  const names=['paper','ink','muted','rule','nav','list','picked','poppy'];
  const themes={
    paper:['Paper','fffdf8 42352f 776259 eadfd5 f6eee6 fbf6ef f1e2d6 9b5146','29232a f7ede3 ccbcb9 50434b 201b22 251f26 42333a f2bcae'],
    pine:['Christmas','fffdf6 34423c 5d6d64 dfe7da eaf1e6 f4f7ed d8e8db 8b4c48','21302e f8f1e4 bccfc5 445651 192725 1c2c29 354a40 f2b9a9'],
    midnight:['New Year','fffbf9 443b54 70667c e4deec f2ebf7 faf4f8 eee0f2 805776','2b283d f9f0e8 cfc1d9 4c455d 211e31 262236 433b59 ebc795'],
    tokyo:['Tokyo Night','fffcff 3b4059 676881 e0deed eceaf8 f5f3fc e0def2 68558d','27293e f5f1fc c4c2de 474762 1e2033 232539 3c405c c0bbf9'],
    mono:['Monokai','fffcf4 444033 6b6955 e7e3d3 f1f0de f9f7eb e7e9d0 71613f','302f2b fbf4de cfc9b7 514f44 24241f 2a2925 464538 cbd79f'],
    solar:['Solarized','fffdf6 334849 556d6d dbebe5 e3f0ef f1f7f3 d5e8e3 396a6b','21373a f1f5e9 b9d0cd 3b5657 172c30 1d3235 344e50 9bd9cc']
  };
  let entitled=false,theme='paper',quiet=false,meadow;
  try{
    const saved=localStorage.getItem('flwr_palette_v1');
    if(Object.hasOwn(themes,saved))theme=saved;
    quiet=localStorage.getItem('flwr_still_v1')==='true';
  }catch{}
  function persist(key,value){try{localStorage.setItem(key,value)}catch{}}
  // Preserve earlier customizations on disk while only applying the free defaults until verified.
  let bundles,stationery;
  const groups=[];
  function preferences(values,defaults,storage,keys=Object.keys(defaults)){
    groups.push({values,storage,keys});
    return new Proxy(values,{get(target,key){
      if(key==='toJSON')return ()=>target;
      return !entitled && keys.includes(key)?defaults[key]:target[key];
    }});
  }
  function colors(key,night){return themes[key][night?2:1].split(' ').map(x=>'#'+x)}
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  // Share one decorative trace between pricing and the editor. No glyph overlays.
  function pulse(trace,style,duration){
    if(style===1||quiet||motion.matches||!trace.animate)return null;
    trace.dataset.stroke=style;
    const trail=style===2?[
      {opacity:0,transform:'translateX(0)'},
      {opacity:1,transform:'translateX(12px)',offset:.3},
      {opacity:0,transform:'translateX(42px)'}
    ]:style===3?[
      {opacity:0,transform:'scale(.25) rotate(-30deg)'},
      {opacity:.95,transform:'scale(1)',offset:.45},
      {opacity:0,transform:'translateY(-4px) rotate(20deg)'}
    ]:[
      {opacity:0,transform:'scaleX(.05)'},
      {opacity:.85,transform:'scaleX(.56)',offset:.35},
      {opacity:0,transform:'scaleX(1)'}
    ];
    return trace.animate(trail,{duration,easing:'ease-out',id:'writing-pulse'});
  }
  function palette(){
    const dark=root.classList.contains('fm-night'),key=entitled?theme:'paper';
    const values=colors(key,dark);
    if(key==='paper')delete root.dataset.theme;
    else root.dataset.theme=key;
    root.toggleAttribute('data-code',['tokyo','mono','solar'].includes(key));
    names.forEach((name,i)=>{
      root.style.setProperty('--'+name,values[i]);
    });
    document.getElementById('flwr-theme-color').content=values[4];
    for(const button of document.querySelectorAll('[data-swatch]')){
      button.setAttribute('aria-pressed',String(key===button.dataset.swatch));
    }
    if(stationery)stationery.refresh(entitled,quiet,key);
    if(meadow)meadow.update(entitled,key,dark,quiet);
  }
  function swatch(key){
    const [paper,ink,,line,nav,list,picked,accent]=colors(key,key!=='paper');
    const special={
      pine:'<path d="M83 9l-7 10h4l-6 9h18l-6-9h4z" fill="#94c6a1"/><path d="M83 5v6m-3-3h6M62 27h3m11-15h2M97 16h3" stroke="#fff2ce" stroke-width="1.6"/><path d="M78 22l10 2m-8-7 5 1" stroke="#fa9b7c" stroke-width="2"/>',
      midnight:'<g fill="#ffdc85"><path d="M78 8q0 10 10 10-10 0-10 10 0-10-10-10 10 0 10-10M92 5q0 6 6 6-6 0-6 6 0-6-6-6 6 0 6-6M88 22l2 4-2 4-2-4z"/></g>',
      paper:'<path d="M74 29Q73 20 83 10M76 23Q64 22 65 14Q76 14 76 23M78 18Q89 21 91 12Q82 10 78 18" fill="none" stroke="#748b6c" stroke-width="1.7"/>'
    };
    return '<svg aria-hidden="true" viewBox="0 0 110 40"><rect width="110" height="40" fill="'+paper+'"/><path fill="'+nav+'" d="M0 0h18v40H0z"/><path fill="'+list+'" d="M18 0h26v40H18z"/><rect x="21" y="8" width="20" height="10" rx="2" fill="'+picked+'"/><circle cx="9" cy="10" r="3" fill="'+accent+'"/><path stroke="'+ink+'" stroke-width="2.3" d="M51 11h14"/><path stroke="'+line+'" stroke-width="2" d="M5 20h8m-8 6h8M22 24h19m-19 5h14"/><path stroke="'+accent+'" stroke-width="2" d="M51 17h8"/>'+(special[key]||'<path stroke="#c38fff" stroke-width="2" d="M62 17h21"/><path stroke="#f5b673" stroke-width="2" d="M58 23h30"/><path stroke="#89ccbb" stroke-width="2" d="M58 29h16"/>')+'</svg>';
  }
  function install(){
    const settings=document.getElementById('fm-settings');
    const rows=[...settings.querySelectorAll('label')];
    const mode=settings.querySelector('[aria-label="Color mode"]').parentElement;
    const release=settings.querySelector('.fx-release-link');
    const panel=document.createElement('div');
    panel.className='studio-block';
    panel.innerHTML=`
      <h4>Appearance &amp; motion <span>PREMIUM</span></h4>
      <div class="studio-actions">
        <button type="button" hidden class="studio-cta" id="try-premium">Try Premium</button>
        <button type="button" hidden class="restore-key">Enter license key</button>
      </div>
      <button type="button" class="restore-key forget" hidden>Remove Premium</button>
      <form hidden class="access-form">
        <p>Enter your Polar key. In tab mode, closing this tab clears access.</p>
        <input type="password" aria-label="Polar license key" autocomplete="off" required maxlength="256" spellcheck="false" placeholder="License key">
        <button type="submit" class="studio-cta">Activate Premium</button>
      </form>
      <p class="studio-info" role="status"></p>
      <fieldset class="studio-options" hidden disabled>
        <div class="theme-grid" role="group" aria-label="Journal theme"></div>
      </fieldset>`;
    const $=q=>panel.querySelector(q);
    const options=$('fieldset'),trial=$('#try-premium'),status=$('.studio-info'),restore=$('.restore-key'),form=$('form');
    const motion=document.createElement('label');
    motion.innerHTML='Writing animations <input type="checkbox" aria-label="Writing animations">';
    motion.firstElementChild.checked=!quiet;
    motion.firstElementChild.onchange=e=>{
      quiet=!e.target.checked;
      persist('flwr_still_v1',String(quiet));
      document.dispatchEvent(new Event('flwr:motion'));
      palette();
    };
    options.append(...rows.filter(r=>r!==mode));
    settings.replaceChildren(mode,motion,panel);
    if(release)settings.append(release);
    for(const [key,[label]] of Object.entries(themes)){
      const button=document.createElement('button');
      button.type='button';
      button.dataset.swatch=key;
      button.innerHTML=swatch(key)+label;
      button.onclick=()=>{
        if(!entitled)return;
        theme=key;
        persist('flwr_palette_v1',theme);
        palette();
      };
      $('.theme-grid').append(button);
    }
    meadow=mountMeadow(document.getElementById('meadow'));
    let checkout='';
    function applyBundle(preset){
      if(!entitled)return;
      for(const {values,keys,storage} of groups){
        for(const key of keys)values[key]=preset[key];
        persist(storage,JSON.stringify(values));
      }
      theme=preset.theme;
      persist('flwr_palette_v1',theme);
      document.dispatchEvent(new Event('flwr:premium'));
      palette();
    }
    bundles=Bundles.install({
      settings,options,isPreview,colors,pulse,active:()=>entitled,currentTheme:()=>theme,
      unlock:()=>{if(isPreview)apply(true)},applyBundle,
      restore:()=>{if(form.hidden)restore.click();else form.querySelector('input').focus()}
    });
    function apply(value){
      const changed=entitled!==value;
      entitled=value;
      options.hidden=options.disabled=!entitled;
      $('.studio-actions').hidden=entitled&&!isPreview;
      $('h4 span').textContent=entitled?(isPreview?'PREVIEW':'ACTIVE'):'PREMIUM';
      form.reset();form.hidden=true;
      $('.forget').hidden=!entitled||isPreview;
      trial.hidden=!isPreview;
      trial.textContent=entitled?'Return to free':'Try Premium';
      restore.hidden=!checkout||entitled||isPreview;
      panel.hidden=!entitled&&!isPreview&&!checkout;
      status.textContent=isPreview?
        (entitled?'Preview only. Premium resets on reload.':'One-time purchase through Polar. No payment in this preview.'):
        (entitled?(client?'Premium is active in this tab.':'Premium is active on this browser.'):checkout?'Enter your license key to restore Premium.':'Purchases are unavailable. Writing stays free.');
      if(changed)document.dispatchEvent(new Event('flwr:premium'));
      bundles.sync(checkout);
      palette();
    }
    if(isPreview)trial.onclick=()=>apply(!entitled);
    restore.onclick=()=>{
      form.hidden=!form.hidden;
      if(!form.hidden)form.querySelector('input').focus();
      else form.reset();
    };
    $('.forget').onclick=()=>access(null,true);
    let pending=false,client=null;
    const sessionKey='flwr.polar.session';
    async function validateClient(key,forget){
      if(forget){
        try{sessionStorage.removeItem(sessionKey)}catch{}
        apply(false);
        return;
      }
      let candidate=key;
      if(!candidate)try{candidate=sessionStorage.getItem(sessionKey)}catch{}
      if(!candidate)return;
      const response=await fetch('https://api.polar.sh/v1/customer-portal/license-keys/validate',{
        method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
        body:JSON.stringify({key:candidate,organization_id:client.organization_id,benefit_id:client.benefit_id})
      });
      if(!response.ok&&![400,403,404,422].includes(response.status))throw new Error();
      const license=response.ok?await response.json():null;
      if(license?.status!=='granted'||license.organization_id!==client.organization_id||
        license.benefit_id!==client.benefit_id||
        !(license.expires_at===null||Date.parse(license.expires_at)>Date.now())){
        try{sessionStorage.removeItem(sessionKey)}catch{}
        apply(false);
        if(key){form.hidden=false;form.querySelector('input').focus()}
        status.textContent='That license is invalid or expired.';
        return;
      }
      try{sessionStorage.setItem(sessionKey,candidate)}catch{}
      apply(true);
      if(key)bundles.restorePurchase();
    }
    async function access(key,forget=false){
      if(pending||isPreview||location.protocol==='file:')return;
      pending=true;
      const submit=form.querySelector('button');
      submit.disabled=true;
      try{
        if(client)return await validateClient(key,forget);
        const response=await fetch('./api/premium.json',{
          method:forget?'DELETE':key?'POST':'GET',credentials:'same-origin',cache:'no-store',
          ...(key?{headers:{'Content-Type':'application/json'},body:JSON.stringify({key})}:{}),
          signal:AbortSignal.timeout(12000)
        });
        if(!response.ok){
          status.textContent=response.status===403?'That license is invalid or expired.':'Could not verify access. Please try again.';
          return;
        }
        const result=await response.json();
        checkout=result.checkout||'';
        if(result.client?.organization_id&&result.client.benefit_id){
          client=result.client;
          apply(false);
          return await validateClient(key,forget);
        }
        apply(result.premium===true);
        if(key&&entitled)bundles.restorePurchase();
      }catch{status.textContent='Reconnect to verify Premium. You can keep writing offline.'}
      finally{pending=false;submit.disabled=false}
    }
    form.onsubmit=event=>{
      event.preventDefault();
      const input=form.querySelector('input');
      const key=input.value.trim();
      input.value='';
      if(key){status.textContent='Checking your license…';access(key)}
    };
    stationery=Stationery.install(options);
    apply(false);
    if(!isPreview){
      access();
      window.addEventListener('online',()=>access());
      setInterval(()=>{if(entitled&&!document.hidden)access()},60*60*1000);
      window.addEventListener('pageshow',event=>{if(event.persisted)access()});
    }
  }
  return {install,isPreview,palette,pulse,preferences,still:()=>quiet,openPricing:()=>bundles.open()};
})();

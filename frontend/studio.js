'use strict';
const Studio=(()=>{
  // Replaced only when exporting the review copy. No URL or stored flag can grant access.
  const isPreview=false;
  const root=document.documentElement;
  const names=['paper','ink','muted','rule','nav','list','picked','poppy'];
  const themes={...{"yuki": ["Yuki & Momi", "fffcf4 333831 655f58 ddd9cf f2f2e9 fffcf4 dbe5e1 426557", "1d302a fffcf4 c3cec5 405448 17251f 192c24 426557 f0a59b"], "nanten": ["Nanten & Mochi", "fff8e9 453935 655f58 ddd9cf f7eee4 fff8e9 f1d7d2 b75a48", "362728 fff8e9 f1d7d2 594044 2a2021 312526 684346 f4aea1"], "akari": ["Akari & Kane", "fffae9 49352b 655f58 ddd9cf f8f0dc fffae9 efc46e cf9540", "322922 fffae9 e5d0b1 594836 25221b 2a251e 60412e efc46e"], "hatsu": ["Hatsuhinode", "fcfdfe 2e3541 655f58 ddd9cf eff2f3 fcfdfe f4b18e 586b85", "242c39 fcfdfe ccd4df 48536a 1b2230 202937 495a74 f4b18e"], "kado": ["Kadomatsu & Yuzu", "fffbed 414632 655f58 ddd9cf f3f0df fffbed dfe6cd 829669", "292e22 fffbed dce6c9 484d38 20241b 242a1f 46563d e9b544"], "joya": ["Joya & Hoshi", "f9f5e8 102a28 526970 dbdfd8 e4eae4 f2f0e9 d9dfda 904846", "1b3935 f9f5e8 d3dfda 526970 102a28 15322f 31524d f2c472"]},
    paper:['Warm Paper','fdfcfa 2b2420 746b63 e5ddd3 f6f3ee f6f3ee ece4dc 8e5a4a','29232a f7ede3 ccbcb9 50434b 201b22 251f26 42333a f2bcae'],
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
    const panel=document.createElement('details');
    panel.className='studio-block';
    panel.innerHTML='<summary>Appearance &amp; motion</summary><fieldset class="studio-options"><div class="theme-grid" role="group" aria-label="Journal theme"></div></fieldset>';
    const $=q=>panel.querySelector(q),options=$('fieldset');
    if(PREMIUM_ENABLED) $('summary').append(' · Premium');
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
    if(typeof mountMeadow==='function')meadow=mountMeadow(document.getElementById('meadow'));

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
    stationery=Stationery.install(options);
    entitled=Cloud.premium;
    if(!entitled){
      options.disabled=true;
      const upgrade=document.createElement('button');
      upgrade.type='button';upgrade.textContent='View Premium themes →';
      upgrade.onclick=()=>document.getElementById('pricing-btn').click();
      options.before(upgrade);
    }
    bundles=Bundles.install({settings,options,isPreview,colors,pulse,active:()=>true,currentTheme:()=>theme,applyBundle});
    document.dispatchEvent(new Event('flwr:premium'));
    palette();
  }
  return {install,isPreview,palette,pulse,preferences,still:()=>quiet};
})();

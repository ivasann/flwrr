'use strict';
const Stationery=(()=>{
  const paths=[
    'M9 3h6m-5 0v6l-4 5v1h12v-1l-4-5V3m-2 12v6',
    'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3L7.5 14 3 9.6l6.2-.9Z',
    'm4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4',
    'M9 8h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2ZM3 15V5q0-2 2-2h10',
    'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
    'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
    'M5 12h.1m6.9 0h.1m6.9 0h.1'
  ];
  function icon(i){
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${i===6?3.7:1.65}" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[i]}"/></svg>`;
  }
  const pals={
    bunny:['Mochi','#fff8ec','<path d="M20 29C6 1 23-9 29 23M35 23C43-9 58 1 44 29"/><path d="M20 11l4 11m20-11-4 11" stroke="#f3b3ab" stroke-width="4"/>'],
    cat:['Miso','#ffdb9d','<path d="M12 33 12 13Q12 10 16 12L29 23M35 23l13-11q4-2 4 1v20"/><path fill="#f3a084" stroke="none" d="m15 26 1-10 8 7m25 3-1-10-8 7"/>'],
    bear:['Biscuit','#c38b63','<circle cx="15" cy="23" r="10"/><circle cx="49" cy="23" r="10"/><g fill="#edb599" stroke="none"><circle cx="15" cy="23" r="5"/><circle cx="49" cy="23" r="5"/></g>']
  };
  const defaultPal=theme=>({joya:'cat',nanten:'cat',akari:'bear',kado:'bear',paper:'bunny',pine:'bear',tokyo:'cat',mono:'cat',solar:'bear',midnight:'bunny'}[theme]||'bunny');
  function drawing(key){
    const [,coat,ears]=pals[key];
    return `<svg class="pal-art" viewBox="0 0 64 60" aria-hidden="true" stroke="#5a4038" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="${coat}">
      <g class="pal-head">${ears}
      <path d="M9 39q0-19 23-19t23 19q0 14-23 14T9 39Z"/>
      ${key==='cat'?'<path d="M26 22l2 5m4-6v6m6-5-2 5" stroke="#d48750" stroke-width="3"/><path d="m4 39 9 2m-8 5 8-2m38-3 9-2m-9 5 8 2" stroke-width="1.4"/>':''}
      ${key==='bear'?'<ellipse cx="32" cy="42" rx="8" ry="6" fill="#ffe6be" stroke="none"/>':''}
      <g stroke="none"><g fill="#e88880" opacity=".7"><ellipse cx="17" cy="42" rx="4" ry="2.6"/><ellipse cx="47" cy="42" rx="4" ry="2.6"/></g>
      <g class="pal-eyes" fill="#4a302a"><ellipse cx="22" cy="37" rx="2.1" ry="2.7"/><ellipse cx="42" cy="37" rx="2.1" ry="2.7"/></g></g>
      <path d="M30 39h4l-2 2Z" fill="#563628"/><path d="M28 42q2 3 4-1 2 4 4 1" fill="none" stroke-width="1.4"/>
      <g transform="translate(48 24)" stroke="none" fill="#d46d64"><circle cx="-4" cy="0" r="3.4"/><circle cx="4" cy="0" r="3.4"/><circle cy="-4" r="3.4"/><circle cy="4" r="3.4"/><circle r="2.7" fill="#ffe294"/></g>
      </g>
      <rect x="12" y="47" width="13" height="10" rx="5"/><rect x="39" y="47" width="13" height="10" rx="5"/>
    </svg>`;
  }
  function install(options){
    const pal=document.getElementById('journal-pal');
    let selected='bunny',custom=false,enabled=false,still=false;
    const reduce=matchMedia('(prefers-reduced-motion: reduce)');
    try{
      const saved=localStorage.getItem('flwr_pal_v1');
      if(saved==='off'||Object.hasOwn(pals,saved)){selected=saved;custom=true}
    }catch{}
    const picker=document.createElement('div');
    picker.className='pal-picker';
    picker.setAttribute('role','group');picker.setAttribute('aria-label','Desk pal');
    picker.innerHTML=Object.entries(pals).map(([key,[name]])=>
      `<button type="button" data-pal="${key}">${drawing(key)}${name}</button>`).join('')+
      '<button type="button" data-pal="off"><svg viewBox="0 0 48 48" aria-hidden="true" stroke="currentColor" stroke-width="1.5" fill="none"><circle cx="24" cy="24" r="14"/><path d="m14 34 20-20"/></svg>Off</button>';
    const title=document.createElement('h5');title.textContent='Desk pal';
    options.prepend(title,picker);
    for(const b of picker.children)b.onclick=()=>{
      if(!enabled)return;
      selected=b.dataset.pal;custom=true;
      try{localStorage.setItem('flwr_pal_v1',selected)}catch{}
      refresh(enabled,still);
    };
    const style=options.querySelector('[data-setting="button"]');
    const sample=document.createElement('div');
    sample.className='button-sample';
    sample.innerHTML='<span aria-hidden="true">＋</span>New entry';
    sample.setAttribute('aria-hidden','true');
    style.parentElement.after(sample);
    style.addEventListener('change',()=>sample.dataset.style=style.value);
    function bounce(){
      if(pal.hidden||still||reduce.matches)return;
      const art=pal.querySelector('svg'),heart=pal.querySelector('i');
      for(const el of [art,heart])el.getAnimations().forEach(a=>a.cancel());
      art.animate([{transform:'none'},{transform:'translateY(-7px) rotate(-9deg)'},{transform:'rotate(5deg)'},{transform:'none'}],{duration:510,easing:'ease-out'});
      heart.animate([{opacity:0,transform:'translateY(4px) scale(.4)'},{opacity:1,offset:.3},{opacity:0,transform:'translateY(-20px) rotate(-10deg)'}],{duration:850});
    }
    pal.onclick=bounce;
    for(const id of ['new-entry-btn','mobile-new-btn'])document.getElementById(id).addEventListener('click',bounce);
    function refresh(active,quiet,theme){
      if(!custom)selected=defaultPal(theme);
      enabled=active;still=quiet;
      pal.hidden=!active||selected==='off';
      pal.classList.toggle('still',quiet);
      sample.dataset.style=style.value;
      if(!pal.hidden&&pal.dataset.pal!==selected){
        pal.dataset.pal=selected;
        pal.innerHTML=drawing(selected)+'<i aria-hidden="true">♥</i>';
        pal.setAttribute('aria-label','Pet '+pals[selected][0]);
        pal.title='Pet '+pals[selected][0];
      }
      for(const b of picker.children)b.setAttribute('aria-pressed',String(b.dataset.pal===selected));
    }
    return {refresh};
  }
  return {icon,install,drawing,defaultPal};
})();

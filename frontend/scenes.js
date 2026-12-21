'use strict';
function mountScenes(parent){
  const videos=[...parent.querySelectorAll('video')];
  const buttons=[...parent.querySelectorAll('.picker button')];
  const pause=parent.querySelector('#pause');
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let index=0, playing=!motion.matches, disposed=false;
  function sync(){
    pause.classList.toggle('paused',!playing);
    pause.setAttribute('aria-label',playing?'Pause scene':'Play scene');
    videos.forEach((v,i)=>{
      const active=i===index;
      v.classList.toggle('visible',active);
      buttons[i].setAttribute('aria-pressed',String(active));
      if(!active||!playing||document.hidden){v.pause();return}
      v.play().catch(()=>{
        if(!disposed&&i===index&&!document.hidden&&v.paused&&playing){playing=false;sync()}
      });
    });
  }
  function choose(i){
    if(index!==i){index=i;videos[i].currentTime=0}
    sync();
  }
  videos.forEach((v,i)=>{
    v.muted=true;
    v.onended=()=>{if(playing&&index===i)choose((i+1)%videos.length)};
    buttons[i].onclick=()=>choose(i);
  });
  pause.onclick=()=>{playing=!playing;sync()};
  const changed=()=>{playing=!motion.matches;sync()};
  motion.addEventListener('change',changed);
  document.addEventListener('visibilitychange',sync);
  sync();
  return ()=>{
    disposed=true;
    motion.removeEventListener('change',changed);
    document.removeEventListener('visibilitychange',sync);
    for(const v of videos){v.onended=null;v.pause()}
  };
}

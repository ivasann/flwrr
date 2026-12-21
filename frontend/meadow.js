'use strict';
// Original pixel scene, drawn at native sprite resolution. Nothing runs behind a closed journal.
function mountMeadow(button){
  const canvas=button.querySelector('canvas'),ctx=canvas.getContext('2d');
  const caption=button.previousElementSibling;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let enabled=false,visible=false,night=false,season='paper',still=false,paused=false;
  let timer=0,tick=64;
  const {sin,cos,round}=Math;
  function rect(color,x,y,w=1,h=1){
    ctx.fillStyle=color;
    ctx.fillRect(round(x),round(y),w,h);
  }
  function runner(x,y){
    // Six poses alternate between contact, passing and flight.
    const pose=tick%6,feet=[[[-4,1],[2,3]],[[-3,2],[1,4]],[[-1,4],[2,2]],[[2,3],[-4,1]],[[1,4],[-3,2]],[[2,2],[-1,4]]][pose];
    const bob=[-1,0,0,-1,0,0][pose];
    const boot='#4a2635',skin='#ffca8b',hair='#492b30';
    rect('#26383680',x-4,y+4,8);
    y+=bob;
    for(const [dx,dy] of feet){
      rect(skin,x+dx*.45,y+1,2,2);rect(skin,x+dx,y+dy-1,2,2);
      rect(boot,x+dx,y+dy,3);
    }
    rect('#bd3930',x-5,y-2,8,3);rect('#ec5540',x-3,y-6,6,6);
    rect('#fea857',x-4,y-1,7);rect('#ffe6af',x-1,y-6,4,2);
    rect('#ffdfae',x,y-11,4,5);rect(hair,x+3,y-9);
    rect('#fa9979',x+2,y-8);
    rect(hair,x-2,y-12,5,3);rect(hair,x-3,y-11,4,5);
    rect('#884336',x-1,y-12,3);rect(hair,x-5,y-10,3,3);
    rect(hair,x-8,y-10+(pose%3===0?1:0),4,2);rect('#c33337',x-4,y-10,1,3);
    rect('#f54a39',x-2,y-6,5);rect('#c53229',x-7,y-7,5);
    rect('#ef4535',x-11,y-7+sin(.7*tick),4);
    rect('#753244',x+2,y-5,3,4);rect('#ffe9bd',x+3,y-5,2);
    rect(skin,x+1,y-3,4);
  }
  function paint(){
    if(!enabled||!ctx)return;
    const snow=['pine','yuki','nanten','akari','hatsu','kado','joya'].includes(season),newYear=['midnight','joya','hatsu'].includes(season);
    const sky=night?(newYear?'#1e2147':'#18304c'):snow?'#abcade':'#96c9d7';
    const glow=night?'#69567c':snow?'#e8edef':'#fae6b7';
    const back=night?'#324363':snow?'#93adb5':'#8fb2a3';
    const front=night?'#173540':snow?'#406e68':'#57866c';
    const field=night?(snow?'#668298':'#245452'):snow?'#f0f4ee':'#9ebc62';
    rect(sky,0,0,152,47);
    rect(night?'#384669':'#bddee0',0,13,152,15);
    rect(glow,0,21,152,10);
    for(let i=0;i<3;i++){
      let x=(i*61+tick/7)%193-36,y=i===1?7:14;
      for(let j=0;j<18;j++)rect(night?'#454e78':'#fff9e3',x+j*2,y,2,1+round(4*Math.abs(cos(j*.46+i))*(1-Math.abs(j-9)/11)));
    }
    for(let i=-4;i<=4;i++)rect(night?'#ffecb0':'#fff5ca',113-Math.floor(Math.sqrt(20-i*i)),11+i,1+2*Math.floor(Math.sqrt(20-i*i)));
    if(night||newYear)for(let i=0;i<16;i++)rect(sin(i*3+tick*.21)>.56?'#fff4be':'#fbe4b785',i*23%149,3+i*31%16);
    if(newYear)for(let i=0;i<3;i++){
      const t=(tick+i*12)%40;
      if(t<11)for(let j=0;j<8;j++)rect(i===1?'#faad8c':'#ffe897',24+i*42+cos(j*.785)*t,12+i%2*4+sin(j*.785)*t);
    }
    for(let x=0;x<152;x++){
      const y=round(23+sin(x*.06)*3+cos(x*.136)*2);
      rect(back,x,y,1,30);
      rect(front,x,round(30+cos(x*.1)*1.5),1,22);
    }
    for(const [x,y] of [[5,26],[13,31],[24,33],[141,29],[148,34],[103,33]]){
      for(let n=0;n<11;n++){
        const w=Math.floor(n*.42);
        rect(snow&&n%4===0?'#bbd3d8':front,x-w,y-10+n,2*w+1);
      }
    }
    rect(night?'#ab765e':'#f5daab',117,25,17,9);
    rect('#803638',130,17,2,5);
    for(let j=0;j<8;j++)rect(snow&&j<3?'#fbf5d9':'#a34638',124-j*1.3,18+j,4+2*j);
    for(const x of [119,128])rect(night?'#ffce65':'#6c5343',x,27,3,3);
    if(snow)for(let j=0;j<7;j++)rect(j%2?'#eb5b3e':'#fff37e',116+j*3,25);
    rect(field,0,34,152,13);
    for(let i=0;i<80;i++){
      const x=i*47%152,y=32+i%13;
      rect(i%2?front:back,x,y,2);
      if(i%3===0)rect(night?'#94bea7':'#d0da88',x-1,y+1,3);
    }
    runner(((tick/2+67)%177)-12,36);
    for(let i=0;i<99;i++){
      const x=i*41%152,y=43+i%6,h=3+i%5,sway=sin(tick*.22+i*41*.08);
      const shade=snow?(night?'#acbed2':'#a0bdc7'):night?(i%2?'#1c4341':'#518268'):(i%2?'#63843f':'#87a344');
      for(let j=0;j<h;j++)rect(shade,x+j*sway*.43,y-j);
      if(i%5===0)rect(i%10?'#ffdaa1':'#fc6951',x+h*sway*.43,y-h,2,2);
    }
    if(snow)for(let i=0;i<28;i++)rect('#ffffffcd',(i*71+tick/4)%152,(i*107+tick/2)%47);
    else if(night)for(let i=0;i<14;i++)if(sin(tick*.19+i)>0)rect('#ffe490',i*37%152,30+sin(i+tick*.13)*4);
  }
  function sync(){
    clearInterval(timer);
    const stopped=paused||motion.matches||still;
    button.dataset.paused=String(stopped);
    button.disabled=motion.matches||still;
    button.setAttribute('aria-label',button.disabled?'Meadow, motion off':paused?'Play meadow':'Pause meadow');
    paint();
    if(enabled && visible && !stopped && !document.hidden &&
       !document.querySelector('#fx-auth[open]') && document.getElementById('settings-modal').classList.contains('hidden')){
      timer=setInterval(()=>{tick++;paint()},100);
    }
  }
  button.onclick=()=>{paused=!paused;sync()};
  new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync()}).observe(button);
  const watcher=new MutationObserver(sync);
  watcher.observe(document.getElementById('settings-modal'),{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',sync);
  document.addEventListener('flwr:close-journal',()=>clearInterval(timer));
  document.addEventListener('flwr:journal-opened',sync);
  motion.addEventListener('change',sync);
  return {update(active,key,dark,quiet){
    enabled=active;season=key;night=dark;still=quiet;
    button.hidden=!active;caption.hidden=active;
    sync();
  }};
}

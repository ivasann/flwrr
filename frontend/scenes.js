'use strict';
function mountScenes(parent){
const $=q=>parent.querySelector(q);
const canvas=$('canvas'),ctx=canvas.getContext('2d'),pause=$('#pause'),motion=matchMedia('(prefers-reduced-motion: reduce)');
let playing=!motion.matches,elapsed=0,frame,last;
const {PI,sin,cos}=Math;
let scene=0;
ctx.scale(.5,.5);
const views=[...parent.querySelectorAll('.view')],choices=[...parent.querySelectorAll('.picker button')];
choices.forEach((button,i)=>button.onclick=()=>{
 scene=i;try{localStorage.setItem('flwr_scene',String(i))}catch{} views.forEach((v,j)=>{v.setAttribute('aria-hidden',String(j!==i));choices[j].setAttribute('aria-pressed',String(j===i))});paint(elapsed)
});
function paint(ms){
 ctx.clearRect(0,0,1122,1402);
 const t=ms*PI/6000;
 ctx.save();ctx.globalCompositeOperation='lighter';
 if(scene<2){
 const dock=scene===1,x=dock?181:972,y=dock?900:692;
 const glow=ctx.createRadialGradient(x,y,0,x,y,165+13*sin(t*3));
 glow.addColorStop(0,'rgba(255,169,60,'+(.27+.07*sin(t*3)+.035*cos(t*7))+')');glow.addColorStop(1,'rgba(255,152,50,0)');
 ctx.fillStyle=glow;ctx.fillRect(x-200,y-200,400,400);
 for(let i=0;i<28;i++){
 const f=(i*.618+ms/12000)%1;
 if(dock){
 const x=872+sin(4*t+i)*13+cos(i*28)*20,y=645+i*8+sin(t*3+i)*2;
 ctx.fillStyle='rgba(255,183,62,'+(.43*(.5+.5*sin(5*t+i*2))**2)+')';ctx.fillRect(x,y,6+17*cos(i+t*3)**2,2.6)
 }else{
 const x=520+(i*137%560)+31*sin(t+i),y=1180-280*f-90*cos(i);
 ctx.fillStyle='rgba(255,215,112,'+(.9*sin(f*PI)**2)+')';ctx.beginPath();ctx.arc(x,y,2+1.8*sin(4*t+i),0,PI*2);ctx.fill()
 }
 }
 }else{
 const lamp=ctx.createRadialGradient(164,868,0,164,868,236+16*sin(t*3));
 lamp.addColorStop(0,'rgba(255,193,93,'+(.21+.056*sin(t*3)+.02*sin(t*7))+')');lamp.addColorStop(1,'rgba(255,150,50,0)');
 ctx.fillStyle=lamp;ctx.fillRect(0,580,470,600);
 for(let i=0;i<22;i++){
  const u=(i*.618+ms/12000)%1,x=85+(i*197%504)+22*sin(t*2+i),y=1020-360*u-40*cos(t+i);
  ctx.fillStyle='rgba(255,216,135,'+(.8*sin(PI*u)**2)+')';ctx.beginPath();ctx.arc(x,y,1.4+i%3*.67,0,2*PI);ctx.fill()
 }
 }ctx.restore();
 for(const [i,[x,y]] of (scene<2?[[749,77],[902,165],[471,229],[135,286],[540,130],[651,301],[357,364]]:[[649,139],[560,297],[442,231],[242,332],[555,87],[680,286],[365,392]]).entries()){
 let r=2+1.5*sin(ms*PI/2000+i*4);ctx.fillStyle='#fff3c2';ctx.shadowColor='#ffe4ad';ctx.shadowBlur=6;ctx.beginPath();ctx.arc(x,y,r,0,2*PI);ctx.fill()}
} 
function tick(now){
 if(last==null||now-last>31){if(last!=null)elapsed=(elapsed+Math.min(100,now-last))%12000;last=now;paint(elapsed)}
 frame=requestAnimationFrame(tick)
}
function sync(){
 cancelAnimationFrame(frame);last=null;
 pause.classList.toggle('paused',!playing);
 pause.title=playing?'Pause scene':'Play scene';pause.setAttribute('aria-label',pause.title);
 if(playing&&!document.hidden&&visible&&document.documentElement.classList.contains('fm-night'))frame=requestAnimationFrame(tick)
}
pause.onclick=()=>{playing=!playing;sync()};
const onMotion=()=>{playing=!motion.matches;sync()};
const observer=new MutationObserver(sync);
observer.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
let visible=true;
const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()});
visibility.observe(parent);
motion.addEventListener('change',onMotion);
document.addEventListener('visibilitychange',sync);
try{const i=Number(localStorage.getItem('flwr_scene'));if(i)choices[i]?.click()}catch{}
paint(0);sync();
return ()=>{
  cancelAnimationFrame(frame);
  motion.removeEventListener('change',onMotion);
  document.removeEventListener('visibilitychange',sync);
  visibility.disconnect();
  observer.disconnect();
};
}

/* AXEL spatial layer — turns #productsDesigns into a 3D carousel. Safe: falls back to the normal rail if anything is missing. */
(function(){
const rail=document.getElementById('productsDesigns');if(!rail)return;
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
const host=rail.closest('.section');host&&host.classList.add('ax-host');
let cards=[],pos=0,target=0,drag=false,sx=0,sp=0,moved=0,vel=0,lt=0,lp=0,raf=0,tx=0,ty=0,cx=0,cy=0,step=170,on=false,dots;
const clamp=v=>Math.max(0,Math.min(cards.length-1,v));
function layout(){const w=rail.clientWidth||innerWidth;const cw=Math.min(250,w*.6);rail.style.setProperty('--cw',cw+'px');step=cw*.68}
function render(){
  cx+=(tx-cx)*.08;cy+=(ty-cy)*.08;
  rail.style.transform=reduced?'':`rotateX(${-cy*4}deg) rotateY(${cx*6}deg)`;
  const near=Math.round(pos);
  cards.forEach((c,i)=>{const o=i-pos,a=Math.abs(o),s=Math.max(.6,1-a*.16);
    c.style.transform=`translate(-50%,-50%) translateX(${-o*step}px) translateZ(${-a*150}px) rotateY(${o*20}deg) scale(${s})`;
    c.style.opacity=Math.max(0,1-a*.3);
    c.style.filter=a<.5?'none':`blur(${Math.min(a,3)*1.3}px)`;
    c.style.zIndex=50-Math.round(a*10);
    c.classList.toggle('ax-active',i===near);
  });
  if(dots)[...dots.children].forEach((d,i)=>d.classList.toggle('on',i===near));
}
function loop(){
  if(!drag)pos+=(target-pos)*(reduced?1:.12);
  render();
  const busy=drag||Math.abs(target-pos)>.002||Math.abs(tx-cx)>.002||Math.abs(ty-cy)>.002;
  raf=busy?requestAnimationFrame(loop):0;
}
function kick(){if(!raf)raf=requestAnimationFrame(loop)}
function go(i){target=clamp(Math.round(i));kick()}
function setup(){
  cards=[...rail.querySelectorAll('.product-card')];
  if(cards.length<3){teardown();return}
  on=true;rail.classList.add('ax-spatial');layout();
  pos=target=Math.min(target,cards.length-1);
  if(!dots){dots=document.createElement('div');dots.className='ax-dots';rail.after(dots)}
  dots.innerHTML=cards.map(()=>'<i></i>').join('');
  kick();
}
function teardown(){on=false;rail.classList.remove('ax-spatial');rail.style.transform='';cards.forEach(c=>{c.style.cssText=''});dots&&dots.remove();dots=null}
let t;new MutationObserver(()=>{clearTimeout(t);t=setTimeout(()=>{if(!rail.querySelector('.product-card'))return;const n=[...rail.querySelectorAll('.product-card')];if(on&&n.length===cards.length&&n.every((c,i)=>c===cards[i]))return;setup()},60)}).observe(rail,{childList:true});
addEventListener('resize',()=>{if(on){layout();kick()}});
// drag / touch
rail.addEventListener('pointerdown',e=>{if(!on)return;drag=true;sx=e.clientX;sp=pos;moved=0;vel=0;lt=performance.now();lp=pos;rail.classList.add('ax-dragging');kick()});
addEventListener('pointermove',e=>{
  if(on){tx=e.clientX/innerWidth*2-1;ty=(e.clientY/innerHeight*2-1)*.6;kick()}
  if(!drag)return;const dx=e.clientX-sx;moved=Math.max(moved,Math.abs(dx));
  pos=Math.max(-.4,Math.min(cards.length-.6,sp+dx/step));
  const n=performance.now();if(n-lt>30){vel=(pos-lp)/(n-lt);lt=n;lp=pos}
});
addEventListener('pointerup',()=>{if(!drag)return;drag=false;rail.classList.remove('ax-dragging');target=clamp(Math.round(pos+vel*160));kick()});
// wheel: horizontal gestures only, so normal page scrolling is never hijacked
rail.addEventListener('wheel',e=>{if(!on||Math.abs(e.deltaX)<=Math.abs(e.deltaY))return;e.preventDefault();go(Math.round(target)+Math.sign(e.deltaX)*-1*-1)},{passive:false});
rail.addEventListener('keydown',e=>{if(!on)return;if(e.key==='ArrowLeft'){go(Math.round(target)+1);e.preventDefault()}if(e.key==='ArrowRight'){go(Math.round(target)-1);e.preventDefault()}});
// existing arrow buttons drive the carousel
document.querySelectorAll('[data-slider="designs"]').forEach(b=>b.addEventListener('click',e=>{if(!on)return;e.stopImmediatePropagation();e.preventDefault();go(Math.round(target)+(b.dataset.dir==='next'?1:-1))},true));
// click: side card -> bring forward, active card -> cinematic transition
rail.addEventListener('click',e=>{
  const a=e.target.closest('.product-card');if(!on||!a)return;
  if(moved>6){e.preventDefault();return}
  const i=cards.indexOf(a);
  if(i!==Math.round(target)){e.preventDefault();go(i);return}
  if(reduced||e.metaKey||e.ctrlKey)return;
  const img=a.querySelector('img');if(!img)return;
  e.preventDefault();flyTo(img,a.href);
});
function flyTo(img,href){
  const r=img.getBoundingClientRect();
  const veil=document.createElement('div');veil.className='ax-veil';
  const f=img.cloneNode();f.className='ax-fly';
  Object.assign(f.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
  document.body.append(veil,f);
  const s=Math.min(innerWidth*.9/r.width,innerHeight*.8/r.height);
  const dx=innerWidth/2-(r.left+r.width/2),dy=innerHeight/2-(r.top+r.height/2);
  requestAnimationFrame(()=>{veil.classList.add('on');f.style.transform=`translate(${dx}px,${dy}px) scale(${s})`});
  setTimeout(()=>{location.href=href},640);
}
addEventListener('pageshow',e=>{if(e.persisted)document.querySelectorAll('.ax-veil,.ax-fly').forEach(n=>n.remove())});
if(rail.querySelector('.product-card'))setup();
})();

/* AXEL 3D viewer - lightweight CSS-3D, drag + slider, no libraries */
(function(w,d){
var css='.v3d-tabs{display:flex;gap:6px;margin:0 0 12px;padding:4px;border-radius:14px;background:#ffffff0d;border:1px solid var(--line,#ffffff1c);width:fit-content}'
+'.v3d-tabs button{border:0;background:transparent;color:var(--muted,#a5a5a0);font:inherit;font-size:14px;padding:8px 16px;border-radius:10px;cursor:pointer;transition:.25s}'
+'.v3d-tabs button.on{background:var(--blue,#3caeb8);color:#111}'
+'.v3d{position:relative;aspect-ratio:4/5;width:100%;border-radius:20px;background:radial-gradient(circle at 50% 35%,#ffffff14,#11110f 72%);border:1px solid var(--line,#ffffff1c);overflow:hidden;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:grab;animation:v3dIn .5s ease}'
+'.v3d.grab{cursor:grabbing}.v3d:after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(105deg,transparent calc(var(--sh,50%) - 18%),#ffffff12 var(--sh,50%),transparent calc(var(--sh,50%) + 18%))}'
+'.v3d-scene{position:absolute;inset:6% 12% 17%;perspective:1100px}.v3d-card{position:absolute;inset:0;transform-style:preserve-3d;will-change:transform}'
+'.v3d-f,.v3d-b,.v3d-sl{position:absolute;inset:0;display:block;background-size:contain;background-position:center;background-repeat:no-repeat}'
+'.v3d-f{transform:translateZ(1px);backface-visibility:hidden}.v3d-b{transform:rotateY(180deg) translateZ(9px);backface-visibility:hidden}.v3d-b.mirror{filter:brightness(.72)}.v3d-sl{filter:brightness(.5)}'
+'.v3d-shadow{position:absolute;left:50%;bottom:-2%;width:46%;height:16px;border-radius:50%;background:#000b;filter:blur(12px);transform:translateX(-50%)}'
+'.v3d-range{position:absolute;left:8%;width:84%;bottom:34px;accent-color:#3caeb8;cursor:pointer;z-index:2}'
+'.v3d-hint{position:absolute;left:0;right:0;bottom:9px;margin:0;text-align:center;font-size:12px;color:var(--muted,#a5a5a0);z-index:2}'
+'@keyframes v3dIn{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}';
function init(){
  var img=d.getElementById('pimage');if(!img||img.dataset.v3d)return;img.dataset.v3d=1;
  var st=d.createElement('style');st.textContent=css;d.head.appendChild(st);
  var gal=d.getElementById('gallery'),tabs=d.createElement('div'),stage=d.createElement('div'),sl='';
  for(var i=1;i<=6;i++)sl+='<i class="v3d-sl" style="transform:translateZ('+(-i*1.4)+'px)"></i>';
  tabs.className='v3d-tabs';tabs.innerHTML='<button type="button" class="on" data-m="img">صورة</button><button type="button" data-m="3d">عرض 3D ↻</button>';
  stage.className='v3d';stage.style.display='none';
  stage.innerHTML='<div class="v3d-scene"><div class="v3d-card"><i class="v3d-f"></i>'+sl+'<i class="v3d-b"></i></div><div class="v3d-shadow"></div></div><input class="v3d-range" type="range" min="0" max="360" value="0" aria-label="تدوير التيشيرت"><p class="v3d-hint">اسحب التيشيرت أو حرّك الشريط لتشوفه من كل ناحية</p>';
  img.parentNode.insertBefore(tabs,img);img.parentNode.insertBefore(stage,img.nextSibling);
  var card=stage.querySelector('.v3d-card'),f=stage.querySelector('.v3d-f'),b=stage.querySelector('.v3d-b'),sls=stage.querySelectorAll('.v3d-sl'),range=stage.querySelector('.v3d-range'),sh=stage.querySelector('.v3d-shadow');
  function abs(u){try{return new URL(u,location.href).href}catch(e){return u}}
  function paint(){
    var front=img.currentSrc||img.src;if(!front)return;var back='';
    var th=gal?[].slice.call(gal.querySelectorAll('[data-img-url]')):[];
    for(var i=0;i<th.length;i++){var u=abs(th[i].getAttribute('data-img-url'));if(u&&u!==abs(front)){back=u;break}}
    var fu='url("'+front+'")';f.style.backgroundImage=fu;[].forEach.call(sls,function(e){e.style.backgroundImage=fu});
    b.style.backgroundImage=back?'url("'+back+'")':fu;b.classList.toggle('mirror',!back);
  }
  var ry=0,rx=-4,vel=0,drag=false,lx=0,on=false,raf=0,auto=!(w.matchMedia&&w.matchMedia('(prefers-reduced-motion:reduce)').matches);
  function apply(){var a=((ry%360)+360)%360,r=ry*Math.PI/180;card.style.transform='rotateX('+rx+'deg) rotateY('+ry+'deg)';range.value=a;stage.style.setProperty('--sh',(Math.sin(r)*50+50)+'%');sh.style.transform='translateX(-50%) scaleX('+(.55+.45*Math.abs(Math.cos(r)))+')'}
  function loop(){raf=0;if(!on)return;if(!drag){if(Math.abs(vel)>.02){ry+=vel;vel*=.95}else if(auto)ry+=.35}apply();raf=requestAnimationFrame(loop)}
  function run(){if(!raf&&on)raf=requestAnimationFrame(loop)}
  stage.addEventListener('pointerdown',function(e){if(e.target===range)return;drag=true;auto=false;vel=0;lx=e.clientX;try{stage.setPointerCapture(e.pointerId)}catch(x){}stage.classList.add('grab')});
  stage.addEventListener('pointermove',function(e){if(!drag)return;var dx=e.clientX-lx;lx=e.clientX;ry+=dx*.6;vel=dx*.6});
  function up(){drag=false;stage.classList.remove('grab')}
  stage.addEventListener('pointerup',up);stage.addEventListener('pointercancel',up);
  range.addEventListener('input',function(){auto=false;vel=0;ry=Number(range.value);apply()});
  tabs.addEventListener('click',function(e){var bt=e.target.closest('button');if(!bt)return;
    [].forEach.call(tabs.children,function(x){x.classList.toggle('on',x===bt)});
    on=bt.dataset.m==='3d';img.style.display=on?'none':'';stage.style.display=on?'':'none';if(on){paint();apply();run()}
    try{if(on&&w.axelMeta)w.axelMeta.track('CustomizeProduct',{content_name:'3D View'})}catch(x){}});
  new MutationObserver(function(){if(on)paint()}).observe(img,{attributes:true,attributeFilter:['src']});
}
if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',init);else init();
})(window,document);

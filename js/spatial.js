/* AXEL spatial layer — 3D carousels for every product grid on the home page. */
(function(){
var reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
var CFG={productsDesigns:{big:true,auto:true},productsMixed:{},productsAnime:{},productsCustomers:{}};
Object.keys(CFG).forEach(function(id){var r=document.getElementById(id);if(r)make(r,CFG[id])});
addEventListener('pageshow',function(e){if(e.persisted)document.querySelectorAll('.ax-veil,.ax-fly').forEach(function(n){n.remove()})});
function make(rail,cfg){
  var inited=false,downCard=null,downT=0,wAcc=0,wT=0,wStep=0,cards=[],pos=0,target=0,drag=false,sx=0,sp=0,moved=0,vel=0,lt=0,lp=0,raf=0,tx=0,ty=0,cx=0,cy=0,step=170,on=false,dots=null,vis=false,hover=false,lastUser=0;
  var host=rail.closest('.section');if(host)host.classList.add('ax-host');
  rail.tabIndex=0;
  var n=function(){return cards.length};
  var clamp=function(v){return Math.max(0,Math.min(n()-1,v))};
  var put=function(el,k,v){el.style.setProperty(k,v,'important')};
  function layout(){var w=rail.clientWidth||innerWidth,cw=Math.min(cfg.big?300:235,w*(cfg.big?.62:.56));rail.style.setProperty('--cw',cw+'px');rail.style.setProperty('--rh',Math.round(cw*1.25+(cfg.big?170:150))+'px');step=cw*.68}
  function paintDots(near){
    if(!dots)return;
    if(n()>12){dots.textContent=(near+1)+' / '+n();return}
    var k=dots.children;for(var i=0;i<k.length;i++)k[i].classList.toggle('on',i===near)
  }
  function render(){
    cx+=(tx-cx)*.08;cy+=(ty-cy)*.08;
    rail.style.transform=reduced?'':'rotateX('+(-cy*4)+'deg) rotateY('+(cx*6)+'deg)';
    var near=Math.round(pos);
    for(var i=0;i<cards.length;i++){
      var c=cards[i],o=i-pos,a=Math.abs(o),s=Math.max(.6,1-a*.16);
      if(a>4.2){put(c,'visibility','hidden');put(c,'opacity','0');continue}
      put(c,'visibility','visible');
      put(c,'transform','translate(-50%,-50%) translateX('+(-o*step)+'px) translateZ('+(-a*150)+'px) rotateY('+(o*20)+'deg) scale('+s+')');
      put(c,'opacity',String(Math.max(0,1-a*.3)));
      put(c,'filter',a<.5?'none':'blur('+(Math.min(a,3)*1.3)+'px)');
      put(c,'z-index',String(50-Math.round(a*10)));
      c.classList.toggle('ax-active',i===near);
      c.tabIndex=i===near?0:-1;
    }
    paintDots(near);
  }
  function loop(){
    if(!drag)pos+=(target-pos)*(reduced?1:.12);
    render();
    var busy=drag||Math.abs(target-pos)>.002||Math.abs(tx-cx)>.002||Math.abs(ty-cy)>.002;
    raf=busy?requestAnimationFrame(loop):0;
  }
  function kick(){if(on&&!raf)raf=requestAnimationFrame(loop)}
  function go(i,user){target=clamp(Math.round(i));if(user)lastUser=Date.now();kick()}
  function setup(){
    cards=[].slice.call(rail.children).filter(function(c){return c.classList&&c.classList.contains('product-card')});
    if(cards.length<1){teardown();return}
    on=true;rail.classList.add('ax-spatial');layout();
    if(!inited){inited=true;pos=target=Math.floor((n()-1)/2)}else{target=Math.min(target,n()-1);pos=Math.min(pos,n()-1)}
    if(!dots){dots=document.createElement('div');dots.className='ax-dots';rail.after(dots);
      dots.addEventListener('click',function(e){var k=[].indexOf.call(dots.children,e.target);if(k>=0)go(k,true)})}
    dots.innerHTML=n()>12?'':cards.map(function(){return'<i></i>'}).join('');
    cards.forEach(function(c){c.setAttribute('draggable','false')});
    kick();
  }
  function teardown(){on=false;rail.classList.remove('ax-spatial');rail.style.transform='';cards.forEach(function(c){c.style.cssText=''});if(dots){dots.remove();dots=null}cards=[]}
  var t;new MutationObserver(function(){clearTimeout(t);t=setTimeout(function(){
    var now=[].slice.call(rail.children).filter(function(c){return c.classList&&c.classList.contains('product-card')});
    if(on&&now.length===cards.length&&now.every(function(c,i){return c===cards[i]}))return;
    setup()},60)}).observe(rail,{childList:true});
  addEventListener('resize',function(){if(on){layout();kick()}});
  if('IntersectionObserver' in window)new IntersectionObserver(function(es){vis=es[0].isIntersecting}).observe(rail);else vis=true;
  rail.addEventListener('dragstart',function(e){e.preventDefault()});
  rail.addEventListener('pointerdown',function(e){if(!on||e.button>0)return;downCard=e.target.closest?e.target.closest('.product-card'):null;downT=Date.now();drag=true;sx=e.clientX;sp=pos;moved=0;vel=0;lt=performance.now();lp=pos;rail.classList.add('ax-dragging');lastUser=Date.now();kick()});
  addEventListener('pointermove',function(e){
    if(on&&vis){tx=e.clientX/innerWidth*2-1;ty=(e.clientY/innerHeight*2-1)*.6;kick()}
    if(!drag)return;
    var dx=e.clientX-sx;moved=Math.max(moved,Math.abs(dx));
    pos=Math.max(-.4,Math.min(n()-.6,sp+dx/step));
    var t2=performance.now();if(t2-lt>30){vel=(pos-lp)/(t2-lt);lt=t2;lp=pos}
  });
  function release(e){
    if(!drag)return;drag=false;rail.classList.remove('ax-dragging');lastUser=Date.now();
    var tap=e&&e.type==='pointerup'&&moved<10&&downCard&&Date.now()-downT<700&&e.target.closest&&e.target.closest('.product-card')===downCard;
    if(tap){var c=downCard;downCard=null;pos=sp;kick();openCard(c);return}
    downCard=null;
    var tg=Math.round(pos+vel*160),from=Math.round(sp);
    if(tg===from&&Math.abs(pos-sp)>.15)tg=from+(pos>sp?1:-1);
    target=clamp(tg);kick();
  }
  function openCard(c){var img=c.querySelector('img');if(reduced||!img){location.href=c.href;return}fly(img,c.href)}
  addEventListener('pointerup',release);addEventListener('pointercancel',release);
  rail.addEventListener('wheel',function(e){
    if(!on||Math.abs(e.deltaX)<=Math.abs(e.deltaY))return;e.preventDefault();
    var now=Date.now();if(now-wT>220)wAcc=0;wT=now;wAcc+=e.deltaX;
    if(Math.abs(wAcc)>40&&now-wStep>280){go(Math.round(target)+(wAcc>0?1:-1),true);wStep=now;wAcc=0}
  },{passive:false});
  rail.addEventListener('keydown',function(e){if(!on)return;if(e.key==='ArrowLeft'){go(Math.round(target)+1,true);e.preventDefault()}else if(e.key==='ArrowRight'){go(Math.round(target)-1,true);e.preventDefault()}});
  rail.addEventListener('mouseenter',function(){hover=true});rail.addEventListener('mouseleave',function(){hover=false});
  document.querySelectorAll('[data-slider="'+rail.id+'"]').forEach(function(b){b.addEventListener('click',function(e){if(!on)return;e.preventDefault();go(Math.round(target)+(b.dataset.dir==='next'?1:-1),true)})});
  rail.addEventListener('click',function(e){
    var a=e.target.closest&&e.target.closest('.product-card');if(!on||!a)return;
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.button>0)return;
    e.preventDefault();
    if(e.detail===0){var i=cards.indexOf(a);if(i!==Math.round(target)){go(i,true)}else openCard(a)}
  });
  if(cfg.auto&&!reduced)setInterval(function(){
    if(!on||!vis||drag||hover||document.visibilityState!=='visible'||Date.now()-lastUser<6000)return;
    go(Math.round(target)>=n()-1?0:Math.round(target)+1,false);
  },4500);
  if(rail.querySelector('.product-card'))setup();
}
function fly(img,href){
  if(document.documentElement.style && 'startViewTransition' in document && CSS.supports('view-transition-name: ax-product-image')){img.style.viewTransitionName='ax-product-image';setTimeout(function(){location.href=href},45);return}
  var r=img.getBoundingClientRect(),veil=document.createElement('div');veil.className='ax-veil';
  var f=img.cloneNode();f.removeAttribute('loading');f.className='ax-fly';
  f.style.left=r.left+'px';f.style.top=r.top+'px';f.style.width=r.width+'px';f.style.height=r.height+'px';
  document.body.appendChild(veil);document.body.appendChild(f);
  var s=Math.min(innerWidth*.9/r.width,innerHeight*.8/r.height),dx=innerWidth/2-(r.left+r.width/2),dy=innerHeight/2-(r.top+r.height/2);
  requestAnimationFrame(function(){veil.classList.add('on');f.style.transform='translate('+dx+'px,'+dy+'px) scale('+s+')'});
  setTimeout(function(){location.href=href},420);
}
})();

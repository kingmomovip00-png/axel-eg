/* AXEL Toast - stacked, animated notifications (no dependencies) */
(function(w,d){
  if(w.axelToast)return;
  var css='#axToasts{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:9999;display:flex;flex-direction:column-reverse;gap:10px;width:min(92vw,400px);pointer-events:none;direction:rtl}'
  +'.ax-toast{pointer-events:auto;position:relative;overflow:hidden;display:flex;align-items:center;gap:12px;padding:13px 16px;border-radius:16px;background:rgba(37,37,37,.94);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,.11);box-shadow:0 14px 40px rgba(0,0,0,.45);color:#f3f3f0;font:inherit;font-size:15px;line-height:1.5;cursor:pointer;opacity:0;transform:translateY(24px) scale(.96);transition:opacity .35s cubic-bezier(.2,.8,.2,1),transform .35s cubic-bezier(.2,.8,.2,1)}'
  +'.ax-toast.in{opacity:1;transform:none}.ax-toast.out{opacity:0;transform:translateY(12px) scale(.97)}'
  +'.ax-ico{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:rgba(60,174,184,.16);color:#3caeb8}'
  +'.ax-toast.error .ax-ico{background:rgba(216,93,98,.16);color:#d85d62}'
  +'.ax-ico svg{width:17px;height:17px;stroke:currentColor;fill:none;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}'
  +'.ax-ico path{stroke-dasharray:30;stroke-dashoffset:30;animation:axDraw .5s .15s ease forwards}'
  +'.ax-txt{flex:1;min-width:0}'
  +'.ax-bar{position:absolute;inset:auto 0 0 0;height:3px;background:#3caeb8;transform-origin:right;animation:axBar linear forwards}'
  +'.ax-toast.error .ax-bar{background:#d85d62}'
  +'@keyframes axDraw{to{stroke-dashoffset:0}}@keyframes axBar{from{transform:scaleX(1)}to{transform:scaleX(0)}}'
  +'@media(prefers-reduced-motion:reduce){.ax-toast,.ax-ico path{transition:none;animation:none;stroke-dashoffset:0}}';
  var st=d.createElement('style');st.textContent=css;d.head.appendChild(st);
  var box;
  function root(){if(!box){box=d.createElement('div');box.id='axToasts';box.setAttribute('aria-live','polite');d.body.appendChild(box)}return box}
  var ICON={success:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',error:'<path d="M6 6l12 12M18 6L6 18"/>',info:'<path d="M12 8h.01M11 12h1v5h1"/>'};
  function close(el){if(el._c)return;el._c=1;el.classList.remove('in');el.classList.add('out');setTimeout(function(){el.remove()},350)}
  w.axelToast=function(text,type,ms){
    if(!text)return;
    type=type==='error'||type===true?'error':(type==='info'?'info':'success');
    ms=ms||(type==='error'?5000:3200);
    var r=root();
    var last=r.lastElementChild;
    if(last&&last.dataset.t===text+type){close(last)}
    while(r.children.length>=3)close(r.firstElementChild);
    var el=d.createElement('div');
    el.className='ax-toast '+(type==='error'?'error':'');
    el.dataset.t=text+type;el.setAttribute('role',type==='error'?'alert':'status');
    el.innerHTML='<span class="ax-ico"><svg viewBox="0 0 24 24">'+ICON[type]+'</svg></span><span class="ax-txt"></span><span class="ax-bar" style="animation-duration:'+ms+'ms"></span>';
    el.querySelector('.ax-txt').textContent=String(text).replace(/\s*✓\s*$/,'');
    el.onclick=function(){close(el)};
    r.appendChild(el);
    requestAnimationFrame(function(){requestAnimationFrame(function(){el.classList.add('in')})});
    setTimeout(function(){close(el)},ms);
    try{if(type==='success'&&navigator.vibrate)navigator.vibrate(12)}catch(e){}
  };
})(window,document);

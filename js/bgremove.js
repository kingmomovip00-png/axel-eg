/* AXEL — remove image background in the browser (no upload, no external service).
   Flood-fills from the image edges over pixels close to the dominant border colour. */
(function(root){
function dist(d,i,r,g,b){var dr=d[i]-r,dg=d[i+1]-g,db=d[i+2]-b;return Math.sqrt(dr*dr+dg*dg+db*db)/1.7321}
function border(W,H){var a=[],x,y;for(x=0;x<W;x++){a.push(x);a.push((H-1)*W+x)}for(y=1;y<H-1;y++){a.push(y*W);a.push(y*W+W-1)}return a}
// returns {data, removed(0..1), already, empty}
function process(src,W,H,tol,inner){
  var d=new Uint8ClampedArray(src),N=W*H,i,transparent=0;
  for(i=0;i<N;i++)if(d[i*4+3]<250)transparent++;
  if(transparent/N>.02)return{already:true,data:d,removed:transparent/N};
  var bp=border(W,H),hist={},best=0,bk=null,k;
  for(i=0;i<bp.length;i++){var p=bp[i]*4;k=(d[p]>>3)+','+(d[p+1]>>3)+','+(d[p+2]>>3);var h=hist[k]||(hist[k]={n:0,r:0,g:0,b:0});h.n++;h.r+=d[p];h.g+=d[p+1];h.b+=d[p+2];if(h.n>best){best=h.n;bk=k}}
  var H0=hist[bk],R=H0.r/H0.n,G=H0.g/H0.n,B=H0.b/H0.n;
  var rm=new Uint8Array(N),st=new Int32Array(N),sp=0;
  for(i=0;i<bp.length;i++){var q=bp[i];if(!rm[q]&&dist(d,q*4,R,G,B)<=tol){rm[q]=1;st[sp++]=q}}
  while(sp){var c=st[--sp],x=c%W,y=(c-x)/W,nb=[x>0?c-1:-1,x<W-1?c+1:-1,y>0?c-W:-1,y<H-1?c+W:-1];
    for(var j=0;j<4;j++){var m=nb[j];if(m>=0&&!rm[m]&&dist(d,m*4,R,G,B)<=tol){rm[m]=1;st[sp++]=m}}}
  if(inner)for(i=0;i<N;i++)if(!rm[i]&&dist(d,i*4,R,G,B)<=tol)rm[i]=1;
  // cut the 1px halo next to removed areas (only pixels still fairly close to the background colour)
  var halo=[];
  for(i=0;i<N;i++){if(rm[i])continue;var xx=i%W,yy=(i-xx)/W;
    if((xx>0&&rm[i-1])||(xx<W-1&&rm[i+1])||(yy>0&&rm[i-W])||(yy<H-1&&rm[i+W])){if(dist(d,i*4,R,G,B)<=tol*1.8)halo.push(i)}}
  for(i=0;i<halo.length;i++)rm[halo[i]]=1;
  // soft edge: average alpha of 3x3 on boundary pixels
  var A=new Uint8Array(N),cnt=0;
  for(i=0;i<N;i++){A[i]=rm[i]?0:255;if(rm[i])cnt++}
  var upd=[];
  for(i=0;i<N;i++){if(rm[i])continue;var x2=i%W,y2=(i-x2)/W,edge=false,sum=0,c2=0;
    for(var oy=-1;oy<=1;oy++)for(var ox=-1;ox<=1;ox++){var X=x2+ox,Y=y2+oy;if(X<0||Y<0||X>=W||Y>=H){sum+=255;c2++;continue}var v=A[Y*W+X];if(!v)edge=true;sum+=v;c2++}
    if(edge)upd.push(i,Math.round(sum/c2))}
  for(i=0;i<upd.length;i+=2)A[upd[i]]=upd[i+1];
  for(i=0;i<N;i++)d[i*4+3]=A[i];
  return{data:d,removed:cnt/N}
}
function bbox(d,W,H){var x0=W,y0=H,x1=-1,y1=-1,x,y;for(y=0;y<H;y++)for(x=0;x<W;x++)if(d[(y*W+x)*4+3]>8){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}return x1<0?null:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1}}
root.AxelBgCore={process:process,bbox:bbox};
if(typeof module!=='undefined')module.exports=root.AxelBgCore;
if(typeof document==='undefined')return;
// ---------- UI: Canva-style editor ----------
var d=document,$=function(x){return d.querySelector(x)},orig=null,edited=false;
var MAX=1500;
function toast(m,t){if(root.axelToast)root.axelToast(m,t)}
function msg(t,err){var m=$('#dzBgMsg');if(m){m.textContent=t;m.style.color=err?'#ff9ba0':'var(--muted)'}}
function loadImg(file){return new Promise(function(res,rej){var u=URL.createObjectURL(file),im=new Image();im.onload=function(){URL.revokeObjectURL(u);res(im)};im.onerror=function(){URL.revokeObjectURL(u);rej(Error('تعذر قراءة الصورة'))};im.src=u})}
function css(){
  if($('#axbgCss'))return;var st=d.createElement('style');st.id='axbgCss';
  st.textContent='.axbg{position:fixed;inset:0;z-index:10000;background:#101114;display:flex;flex-direction:column;font-family:inherit;color:#f4f4f6;direction:rtl}.axbg *{box-sizing:border-box}'+
  '.axbg-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 10px;border-bottom:1px solid #ffffff1c}.axbg-top b{font-size:16px}'+
  '.axbg button{font:inherit;color:inherit;border:1px solid #ffffff2a;background:#ffffff0d;border-radius:11px;padding:9px 12px;cursor:pointer;transition:all .2s;white-space:nowrap}.axbg button:hover{border-color:#3caeb8}.axbg button.on{background:#3caeb8;color:#111;border-color:#3caeb8;font-weight:700}.axbg button.primary{background:#3caeb8;color:#111;border-color:#3caeb8;font-weight:700}.axbg button:disabled{opacity:.4;cursor:default}'+
  '.axbg-stage{flex:1;min-height:0;display:grid;place-items:center;padding:12px;overflow:hidden}.axbg-wrap{position:relative;line-height:0;border-radius:10px;overflow:hidden;background:conic-gradient(#2a2c31 25%,#383b41 0 50%,#2a2c31 0 75%,#383b41 0) 0 0/20px 20px;box-shadow:0 20px 60px #000a}'+
  '.axbg-wrap canvas{display:block;max-width:calc(100vw - 24px);max-height:calc(100vh - 250px);touch-action:none;cursor:crosshair}.axbg-ring{position:absolute;border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 1px #000a;pointer-events:none;transform:translate(-50%,-50%);display:none}'+
  '.axbg-tools{padding:10px 14px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid #ffffff1c;background:#16181c}.axbg-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px}.axbg-row label{display:flex;align-items:center;gap:8px;font-size:13px;color:#b9bcc6;flex:1;min-width:150px}.axbg-row input[type=range]{flex:1;accent-color:#3caeb8;padding:0;margin:0;width:auto}.axbg-row input[type=checkbox]{width:auto;margin:0;padding:0}.axbg small{color:#9a9aa6;display:block}';
  d.head.appendChild(st)
}
function openEditor(){
  css();
  var ov=d.createElement('div');ov.className='axbg';
  ov.innerHTML='<div class="axbg-top"><button type="button" data-a="cancel">✕ إلغاء</button><b>إزالة الخلفية</b><button type="button" class="primary" data-a="done">تم ✓</button></div>'+
  '<div class="axbg-stage"><div class="axbg-wrap"><canvas></canvas><i class="axbg-ring"></i></div></div>'+
  '<div class="axbg-tools"><div class="axbg-row"><button type="button" data-t="auto">✨ تلقائي</button><button type="button" data-t="wand" class="on">🪄 اضغط على اللون</button><button type="button" data-t="erase">🧽 ممحاة</button><button type="button" data-t="restore">🖌 استرجاع</button><button type="button" data-a="undo" title="تراجع">↶</button><button type="button" data-a="redo" title="إعادة">↷</button></div>'+
  '<div class="axbg-row"><label id="axTolL">الحساسية <input id="axTol" type="range" min="4" max="90" value="28"></label><label id="axSizeL">حجم الفرشاة <input id="axSize" type="range" min="4" max="140" value="36"></label><label id="axGlobL"><input id="axGlob" type="checkbox"> كل المناطق المشابهة</label></div>'+
  '<small id="axHint"></small></div>';
  d.body.appendChild(ov);d.documentElement.style.overflow='hidden';
  var cv=ov.querySelector('canvas'),ring=ov.querySelector('.axbg-ring'),ctx=cv.getContext('2d',{willReadFrequently:true});
  var W=0,H=0,base=null,baseA=null,alpha=null,disp=null,hist=[],redo=[],tool='wand',busy=true,drawing=false,last=null,closed=false;
  var $o=function(x){return ov.querySelector(x)};
  var hints={auto:'بيشيل الخلفية السادة لوحده. لو فضل حاجة، كمّل بالعصا أو الممحاة.',wand:'اضغط على أي لون (الخلفية، الزوايا، جزء محاصر) وهيتمسح. زوّد الحساسية لو فضل منه حاجة.',erase:'امسح بالفرشاة أي حتة عايز تشيلها. اضبط الحجم من الشريط.',restore:'لو مسحت حاجة غلط، ارسم عليها بالفرشاة وترجع.'};
  function setTool(t){tool=t;ov.querySelectorAll('[data-t]').forEach(function(b){b.classList.toggle('on',b.dataset.t===t)});
    $o('#axTolL').style.display=(t==='wand'||t==='auto')?'':'none';$o('#axGlobL').style.display=t==='wand'?'':'none';$o('#axSizeL').style.display=(t==='erase'||t==='restore')?'':'none';
    $o('#axHint').textContent=hints[t];cv.style.cursor=(t==='erase'||t==='restore')?'none':'crosshair';if(t!=='erase'&&t!=='restore')ring.style.display='none'}
  function snap(){hist.push(new Uint8Array(alpha));if(hist.length>20)hist.shift();redo.length=0;btns()}
  function btns(){var u=$o('[data-a="undo"]'),r=$o('[data-a="redo"]');u.disabled=!hist.length;r.disabled=!redo.length}
  function paintAll(){var p=disp.data;for(var i=0;i<alpha.length;i++)p[i*4+3]=alpha[i];ctx.putImageData(disp,0,0)}
  function pt(e){var r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height,k:W/r.width}}
  function colorDist(i,r,g,b){var p=base.data,a=p[i]-r,c=p[i+1]-g,e=p[i+2]-b;return Math.sqrt(a*a+c*c+e*e)/1.7321}
  function wand(x,y){
    x=Math.floor(x);y=Math.floor(y);if(x<0||y<0||x>=W||y>=H)return;var s=y*W+x;
    if(alpha[s]===0){$o('#axHint').textContent='المكان ده ممسوح بالفعل.';return}
    var tol=Number($o('#axTol').value),r=base.data[s*4],g=base.data[s*4+1],b=base.data[s*4+2],glob=$o('#axGlob').checked,N=W*H,i,changed=[];
    snap();
    if(glob){for(i=0;i<N;i++)if(alpha[i]&&colorDist(i*4,r,g,b)<=tol){alpha[i]=0;changed.push(i)}}
    else{var seen=new Uint8Array(N),st=new Int32Array(N),sp=0;seen[s]=1;st[sp++]=s;
      while(sp){var c=st[--sp];alpha[c]=0;changed.push(c);var cx=c%W,nb=[cx>0?c-1:-1,cx<W-1?c+1:-1,c>=W?c-W:-1,c<N-W?c+W:-1];
        for(var j=0;j<4;j++){var m=nb[j];if(m>=0&&!seen[m]&&alpha[m]&&colorDist(m*4,r,g,b)<=tol){seen[m]=1;st[sp++]=m}}}}
    // soft edge: only fully-opaque neighbours of the removed pixels
    for(i=0;i<changed.length;i++){var q=changed[i],qx=q%W,qy=(q-qx)/W;for(var oy=-1;oy<=1;oy++)for(var ox=-1;ox<=1;ox++){var X=qx+ox,Y=qy+oy;if(X<0||Y<0||X>=W||Y>=H)continue;var n=Y*W+X;if(alpha[n]===baseA[n]&&alpha[n]>170)alpha[n]=170}}
    paintAll()
  }
  function brush(x,y,rad,erase){
    var x0=Math.max(0,Math.floor(x-rad-1)),y0=Math.max(0,Math.floor(y-rad-1)),x1=Math.min(W,Math.ceil(x+rad+1)),y1=Math.min(H,Math.ceil(y+rad+1)),p=disp.data;
    for(var yy=y0;yy<y1;yy++)for(var xx=x0;xx<x1;xx++){var dd=Math.hypot(xx+.5-x,yy+.5-y);if(dd>rad)continue;var sT=Math.min(1,(rad-dd)/(rad*.3+.5)),i=yy*W+xx;
      if(erase){var na=Math.round(alpha[i]*(1-sT));if(na<alpha[i])alpha[i]=na}else{var ra=Math.round(baseA[i]*sT);if(ra>alpha[i])alpha[i]=ra}p[i*4+3]=alpha[i]}
    ctx.putImageData(disp,0,0,x0,y0,x1-x0,y1-y0)
  }
  function stroke(a,b,rad,erase){var dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),n=Math.max(1,Math.ceil(len/Math.max(1,rad*.3)));for(var i=1;i<=n;i++)brush(a.x+dx*i/n,a.y+dy*i/n,rad,erase)}
  function auto(){
    var tol=Number($o('#axTol').value),res=process(base.data,W,H,tol,false);
    if(res.already){$o('#axHint').textContent='الصورة دي أصلاً فيها شفافية.';return}
    if(res.removed<.005){$o('#axHint').textContent='مالقيتش خلفية سادة. استخدم 🪄 واضغط على الخلفية.';return}
    if(res.removed>.97){$o('#axHint').textContent='الحساسية عالية ومسحت كل الصورة. قلّلها.';return}
    snap();for(var i=0;i<alpha.length;i++)alpha[i]=Math.min(baseA[i],res.data[i*4+3]);paintAll();$o('#axHint').textContent='تمت الإزالة التلقائية. كمّل بالأدوات لو محتاج.'
  }
  function ringAt(e){if(tool!=='erase'&&tool!=='restore')return;var r=cv.getBoundingClientRect(),wr=cv.parentNode.getBoundingClientRect(),sz=Number($o('#axSize').value)*2;ring.style.display='block';ring.style.width=ring.style.height=sz+'px';ring.style.left=(e.clientX-wr.left)+'px';ring.style.top=(e.clientY-wr.top)+'px'}
  cv.addEventListener('pointerdown',function(e){if(busy)return;e.preventDefault();cv.setPointerCapture(e.pointerId);var p=pt(e);
    if(tool==='wand'){wand(p.x,p.y);return}
    if(tool==='auto')return;
    snap();drawing=true;last=p;var rad=Number($o('#axSize').value)*p.k;brush(p.x,p.y,rad,tool==='erase');ringAt(e)});
  cv.addEventListener('pointermove',function(e){ringAt(e);if(!drawing)return;var p=pt(e),rad=Number($o('#axSize').value)*p.k;stroke(last,p,rad,tool==='erase');last=p});
  ['pointerup','pointercancel'].forEach(function(t){cv.addEventListener(t,function(){drawing=false})});
  cv.addEventListener('pointerleave',function(){ring.style.display='none'});
  function undo(){if(!hist.length)return;redo.push(new Uint8Array(alpha));alpha=hist.pop();paintAll();btns()}
  function redoF(){if(!redo.length)return;hist.push(new Uint8Array(alpha));alpha=redo.pop();paintAll();btns()}
  function close(){if(closed)return;closed=true;d.removeEventListener('keydown',key);ov.remove();d.documentElement.style.overflow=''}
  function key(e){if(e.key==='Escape')close();else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redoF():undo()}}
  d.addEventListener('keydown',key);
  async function done(){
    var x0=W,y0=H,x1=-1,y1=-1,x,y;for(y=0;y<H;y++)for(x=0;x<W;x++)if(alpha[y*W+x]>8){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
    if(x1<0){$o('#axHint').textContent='الصورة كلها اتمسحت! استخدم ↶ للتراجع.';return}
    var pad=2;x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(W-1,x1+pad);y1=Math.min(H-1,y1+pad);
    var w=x1-x0+1,h=y1-y0+1,src=d.createElement('canvas');src.width=W;src.height=H;src.getContext('2d').putImageData(disp,0,0);
    var out=d.createElement('canvas');out.width=w;out.height=h;out.getContext('2d').drawImage(src,x0,y0,w,h,0,0,w,h);
    var blob=await new Promise(function(r){out.toBlob(r,'image/png')}),k=0;
    while(blob&&blob.size>5*1024*1024&&k<6){var o2=d.createElement('canvas');o2.width=Math.round(out.width*.8);o2.height=Math.round(out.height*.8);o2.getContext('2d').drawImage(out,0,0,o2.width,o2.height);out=o2;blob=await new Promise(function(r){out.toBlob(r,'image/png')});k++}
    if(!blob||blob.size>5*1024*1024){$o('#axHint').textContent='الصورة بعد الإزالة أكبر من 5 ميجا.';return}
    root.__dz.set(new File([blob],'design-nobg.png',{type:'image/png'}),URL.createObjectURL(blob));
    edited=true;var u=$('#dzBgUndo');if(u)u.hidden=false;var b=$('#dzBgBtn');if(b)b.textContent='✂️ تعديل الخلفية';msg('تمت إزالة الخلفية ✓ تقدر تعدّلها تاني من نفس الزرار.');toast('تمت إزالة الخلفية','success');close()
  }
  ov.addEventListener('click',function(e){var t=e.target.closest('[data-t]'),a=e.target.closest('[data-a]');
    if(t){if(busy)return;if(t.dataset.t==='auto'){setTool('wand');auto()}else setTool(t.dataset.t);return}
    if(!a)return;var k=a.dataset.a;if(k==='cancel')close();else if(k==='undo')undo();else if(k==='redo')redoF();else if(k==='done'&&!busy)done()});
  setTool('wand');btns();
  (async function(){
    try{
      var im=await loadImg(orig),s=Math.min(1,MAX/Math.max(im.naturalWidth,im.naturalHeight));W=Math.max(1,Math.round(im.naturalWidth*s));H=Math.max(1,Math.round(im.naturalHeight*s));
      cv.width=W;cv.height=H;ctx.drawImage(im,0,0,W,H);base=ctx.getImageData(0,0,W,H);disp=ctx.createImageData(W,H);disp.data.set(base.data);
      baseA=new Uint8Array(W*H);for(var i=0;i<W*H;i++)baseA[i]=base.data[i*4+3];alpha=new Uint8Array(baseA);busy=false;
      auto();if(!hist.length)$o('#axHint').textContent=hints.wand;
    }catch(e){busy=false;$o('#axHint').textContent=e.message||'حصل خطأ';toast(e.message||'حصل خطأ','error')}
  })();
}
root.AxelBg={
  reset:function(file){orig=file;edited=false;var s=$('#dzBg');if(s)s.hidden=false;var u=$('#dzBgUndo');if(u)u.hidden=true;var b=$('#dzBgBtn');if(b)b.textContent='✂️ إزالة الخلفية';msg('لو التصميم ليه خلفية، اضغط الزرار وعدّلها بسهولة.')},
  hide:function(){orig=null;edited=false;var b=$('#dzBg');if(b)b.hidden=true}
};
d.addEventListener('DOMContentLoaded',function(){
  var b=$('#dzBgBtn');if(!b)return;
  b.onclick=function(){if(orig)openEditor()};
  var u=$('#dzBgUndo');if(u)u.onclick=function(){if(!orig)return;root.__dz.set(orig,URL.createObjectURL(orig));edited=false;u.hidden=true;b.textContent='✂️ إزالة الخلفية';msg('رجعت الصورة الأصلية.')}
});
})(typeof window!=='undefined'?window:globalThis);

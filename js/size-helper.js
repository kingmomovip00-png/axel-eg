/* AXEL size suggestion - height/weight/fit -> best available size */
(function(w,d){
var ORDER=['S','M','L','XL','2XL','3XL','4XL'];
function norm(s){s=String(s||'').toUpperCase().replace(/\s/g,'');return s==='XXL'?'2XL':s==='XXXL'?'3XL':s==='XXXXL'?'4XL':s}
function ideal(h,wt,fit){var i=wt<=62?0:wt<=72?1:wt<=82?2:wt<=92?3:wt<=102?4:wt<=112?5:6;if(h>=186)i++;else if(h<=164)i--;if(fit==='loose')i++;if(fit==='snug')i--;return Math.max(0,Math.min(ORDER.length-1,i))}
function init(){
  var sizes=d.getElementById('sizes');if(!sizes||d.getElementById('szBox'))return;
  var st=d.createElement('style');st.textContent='.sz-link{background:none;border:0;color:var(--blue,#3caeb8);font:inherit;font-size:14px;cursor:pointer;padding:6px 0;text-decoration:underline}.sz-box{margin:8px 0 14px;padding:14px;border-radius:16px;background:#ffffff08;border:1px solid var(--line,#ffffff1c);animation:axUp .35s ease}.sz-row{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}.sz-box label{font-size:13px;color:var(--muted,#a5a5a0);display:block}.sz-box input,.sz-box select{width:100%;margin-top:4px}.sz-res{margin:10px 0 0;font-size:15px}';
  d.head.appendChild(st);
  var wrap=d.createElement('div');wrap.id='szBox';
  wrap.innerHTML='<button type="button" class="sz-link">مش عارف مقاسك؟ اعرفه من طولك ووزنك</button><div class="sz-box" hidden><div class="sz-row"><label>الطول (سم)<input id="szH" type="number" inputmode="numeric" min="130" max="220" placeholder="175"></label><label>الوزن (كجم)<input id="szW" type="number" inputmode="numeric" min="35" max="200" placeholder="70"></label></div><label>الفيت المفضل<select id="szF"><option value="reg">عادي</option><option value="loose">واسع (أوفر سايز)</option><option value="snug">ضيق على الجسم</option></select></label><button type="button" class="btn checkout-submit" id="szGo" style="margin-top:12px;width:100%">اقترح المقاس</button><p class="sz-res" id="szRes" aria-live="polite"></p></div>';
  sizes.parentNode.insertBefore(wrap,sizes.nextSibling);
  var box=wrap.querySelector('.sz-box');
  try{var sv=JSON.parse(localStorage.getItem('axelSz')||'{}');if(sv.h)d.getElementById('szH').value=sv.h;if(sv.w)d.getElementById('szW').value=sv.w;if(sv.f)d.getElementById('szF').value=sv.f}catch(e){}
  wrap.querySelector('.sz-link').onclick=function(){box.hidden=!box.hidden};
  d.getElementById('szGo').onclick=function(){
    var h=Number(d.getElementById('szH').value),wt=Number(d.getElementById('szW').value),f=d.getElementById('szF').value,res=d.getElementById('szRes');
    if(h<130||h>220||wt<35||wt>200){res.textContent='اكتب طول ووزن صحيحين.';if(w.axelToast)w.axelToast('اكتب طول ووزن صحيحين','error');return}
    try{localStorage.setItem('axelSz',JSON.stringify({h:h,w:wt,f:f}))}catch(e){}
    var i=ideal(h,wt,f),btns=[].slice.call(sizes.querySelectorAll('[data-size]')).filter(function(b){return !b.disabled}),best=null,bd=99;
    btns.forEach(function(b){var k=ORDER.indexOf(norm(b.dataset.size));if(k<0)return;var dist=Math.abs(k-i)+(k<i?.1:0);if(dist<bd){bd=dist;best=b}});
    if(!best){res.textContent='المقاس المناسب تقريبًا: '+ORDER[i]+' (اختار أقرب مقاس متاح).';return}
    best.click();
    var exact=norm(best.dataset.size)===ORDER[i];
    res.innerHTML='مقاسك المناسب غالبًا: <b>'+best.dataset.size+'</b>'+(exact?'':' <small>(أقرب مقاس متاح — '+ORDER[i]+' مش متوفر)</small>');
    if(w.axelToast)w.axelToast('تم اختيار مقاس '+best.dataset.size+' ليك','success');
  };
}
if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',init);else init();
})(window,document);

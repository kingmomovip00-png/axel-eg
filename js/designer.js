(function(w,d){
var API=(w.AXEL_BACKEND_URL||'')+'/api',$=function(s){return d.querySelector(s)};
var S={designs:[],products:[],p:null,color:'',size:'',side:'front',x:50,y:36,s:40,file:null,designId:'',artUrl:''};
var MINE='axelMyDesigns';
function mineIds(){try{var a=JSON.parse(localStorage.getItem(MINE)||'[]');return Array.isArray(a)?a:[]}catch(e){return[]}}
function saveMine(id){try{var a=mineIds().filter(function(x){return x!==id});a.unshift(id);localStorage.setItem(MINE,JSON.stringify(a.slice(0,40)))}catch(e){}}
function toast(m,t){if(w.axelToast)w.axelToast(m,t)}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function stock(c,z){return Number(S.p&&S.p.stock&&S.p.stock[c]&&S.p.stock[c][z]||0)}
function colors(){var p=S.p;return p.colors&&p.colors.length?p.colors:p.images.map(function(i){return i.color}).filter(function(v,i,a){return v&&a.indexOf(v)===i})}
function imgs(){var im=S.p.images||[],c=im.filter(function(i){return i.color===S.color});return c.length?c:im}
function paintBase(){var l=imgs(),front=l.filter(function(i){return i.view==='front'})[0]||l.filter(function(i){return i.view==='model-front'})[0]||l[0],back=l.filter(function(i){return i.view==='back'})[0]||l.filter(function(i){return i.view==='model-back'})[0]||l[1],u=(S.side==='back'?(back||front):front)&&((S.side==='back'?(back||front):front).url),approx=S.side==='back'&&!back;var b=$('#dzBase');b.src=u||'';b.style.filter=approx?'brightness(.82)':'';$('#dzNote').hidden=!approx}
function paintArt(){var a=$('#dzArt');if(!S.artUrl){a.hidden=true;$('#dzEmpty').hidden=false;return}a.hidden=false;$('#dzEmpty').hidden=true;$('#dzArtImg').src=S.artUrl;a.style.left=S.x+'%';a.style.top=S.y+'%';a.style.width=S.s+'%';$('#dzScale').value=S.s}
function paintOpts(){
  $('#dzColors').innerHTML=colors().map(function(c){return'<button type="button" class="option '+(c===S.color?'active':'')+'" data-c="'+esc(c)+'">'+esc(c)+'</button>'}).join('');
  $('#dzSizes').innerHTML=(S.p.sizes||[]).map(function(z){var ok=stock(S.color,z)>0;return'<button type="button" class="option '+(z===S.size?'active':'')+'" data-z="'+esc(z)+'"'+(ok?'':' disabled')+'>'+esc(z)+'</button>'}).join('');
}
function paintTees(){var t=$('#dzTees');t.innerHTML=S.products.map(function(p,i){var pics=p.images||[],im=((pics.filter(function(x){return x.view==='front'})[0]||pics.filter(function(x){return x.view==='model-front'})[0]||pics[0])||{}).url||'';return'<button type="button" class="dz-tee'+(p===S.p?' on':'')+'" data-i="'+i+'"><img loading="lazy" src="'+esc(im)+'" alt=""><b>'+esc(p.name)+'</b><small>'+esc(p.salePrice||'')+' ج.م</small></button>'}).join('')}
function markSel(id){d.querySelectorAll('.dz-pick').forEach(function(b){b.classList.toggle('on',!!id&&b.dataset.id===id)})}
function pickDesign(id,url){S.designId=id;S.file=null;if(S.artUrl&&S.artUrl.indexOf('blob:')===0)URL.revokeObjectURL(S.artUrl);S.artUrl=url;if(w.AxelBg)w.AxelBg.hide();markSel(id);paintArt()}
function pick(p){S.p=p;S.color=colors().find(function(c){return(p.sizes||[]).some(function(z){return stock(c,z)>0})})||colors()[0]||'';S.size=(p.sizes||[]).find(function(z){return stock(S.color,z)>0})||'';paintOpts();paintBase();paintTees()}
function load(){
  fetch(API+'/products').then(function(r){return r.json()}).then(function(j){
    S.products=(j.products||j||[]).filter(function(p){return p&&p.active!==false&&(p.images||[]).length});
    var wantP=new URLSearchParams(location.search).get('p');
    if(S.products.length)pick(S.products.filter(function(p){return wantP&&(p._id===wantP||p.id===wantP)})[0]||S.products[0]);
  }).catch(function(){toast('تعذر تحميل المنتجات','error')});
  fetch(API+'/designs').then(function(r){return r.json()}).then(function(j){
    var l=j.designs||[];S.designs=l;
    $('#dzGallery').innerHTML=l.length?l.map(function(x){return'<button type="button" class="dz-pick" data-id="'+esc(x.id)+'" data-u="'+esc(x.imageUrl)+'"><img loading="lazy" src="'+esc(x.imageUrl)+'" alt=""><b>'+esc(x.name)+'</b></button>'}).join(''):'<p style="color:var(--muted);grid-column:1/-1">لسه مفيش تصميمات منشورة. كن أول واحد!</p>';
    var wantD=new URLSearchParams(location.search).get('d'),hit=l.filter(function(x){return x.id===wantD})[0];
    if(hit){srcTab('gal');pickDesign(hit.id,hit.imageUrl)}
    else if(wantD&&mineIds().indexOf(wantD)>-1){fetch(API+'/designs/mine',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:[wantD]})}).then(function(r){return r.json()}).then(function(m){var x=(m.designs||[])[0];if(x)pickDesign(x.id,x.imageUrl)}).catch(function(){})}
  }).catch(function(){});
}
// interactions
w.__dz={set:function(f,u){markSel('');S.file=f;S.designId='';if(S.artUrl&&S.artUrl.indexOf('blob:')===0)URL.revokeObjectURL(S.artUrl);S.artUrl=u;paintArt()}};
$('#dzTees').onclick=function(e){var b=e.target.closest('[data-i]');if(!b)return;pick(S.products[Number(b.dataset.i)]);var on=d.querySelector('.dz-tee.on');if(on&&on.scrollIntoView)on.scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'})};
function srcTab(k){d.querySelectorAll('.dz-seg button').forEach(function(b){b.classList.toggle('on',b.dataset.src===k)});$('#dzSrcUp').hidden=k!=='up';$('#dzSrcGal').hidden=k!=='gal'}
d.querySelectorAll('.dz-seg button').forEach(function(b){b.onclick=function(){srcTab(b.dataset.src)}});
$('#dzClear').onclick=function(){S.file=null;S.designId='';if(S.artUrl&&S.artUrl.indexOf('blob:')===0)URL.revokeObjectURL(S.artUrl);S.artUrl='';$('#dzFile').value='';if(w.AxelBg)w.AxelBg.hide();markSel('');paintArt()};
$('#dzColors').onclick=function(e){var b=e.target.closest('[data-c]');if(!b)return;S.color=b.dataset.c;S.size=(S.p.sizes||[]).find(function(z){return stock(S.color,z)>0})||'';paintOpts();paintBase()};
$('#dzSizes').onclick=function(e){var b=e.target.closest('[data-z]');if(!b||b.disabled)return;S.size=b.dataset.z;paintOpts()};
d.querySelectorAll('.dz-tabs button').forEach(function(b){b.onclick=function(){S.side=b.dataset.side;d.querySelectorAll('.dz-tabs button').forEach(function(x){x.classList.toggle('on',x===b)});paintBase()}});
d.querySelectorAll('.dz-presets button').forEach(function(b){b.onclick=function(){S.x=+b.dataset.x;S.y=+b.dataset.y;S.s=+b.dataset.s;paintArt()}});
$('#dzScale').oninput=function(){S.s=Number(this.value);paintArt()};
$('#dzFile').onchange=function(){var f=this.files[0];if(!f)return;if(!/^image\/(png|jpe?g|webp)$/.test(f.type)){toast('ارفع PNG أو JPG أو WEBP','error');return}if(f.size>5*1024*1024){toast('الصورة أكبر من 5 ميجا','error');return}markSel('');S.file=f;S.designId='';if(S.artUrl&&S.artUrl.indexOf('blob:')===0)URL.revokeObjectURL(S.artUrl);S.artUrl=URL.createObjectURL(f);paintArt();if(w.AxelBg)w.AxelBg.reset(f);toast('تم رفع التصميم — حرّكه واضبط مكانه','success')};
$('#dzGallery').onclick=function(e){var b=e.target.closest('button[data-id]');if(!b)return;pickDesign(b.dataset.id,b.dataset.u);if(innerWidth<860)$('#dzStage').scrollIntoView({behavior:'smooth',block:'center'});toast('اتحمّل التصميم على التيشيرت','success')};
$('#dzPub').onchange=function(){$('#dzPubBox').hidden=!this.checked};
var drag=false;
$('#dzArt').addEventListener('pointerdown',function(e){drag=true;this.setPointerCapture(e.pointerId);e.preventDefault()});
$('#dzArt').addEventListener('pointermove',function(e){if(!drag)return;var r=$('#dzStage').getBoundingClientRect();S.x=Math.max(8,Math.min(92,(e.clientX-r.left)/r.width*100));S.y=Math.max(8,Math.min(92,(e.clientY-r.top)/r.height*100));paintArt()});
['pointerup','pointercancel'].forEach(function(t){$('#dzArt').addEventListener(t,function(){drag=false})});
async function submit(mode){
  if(!S.artUrl)return toast('ارفع تصميمك الأول','error');
  var pub=mode==='publish'||$('#dzPub').checked;
  if(mode==='order'&&!S.size)return toast('اختار المقاس المتاح','error');
  var id=S.designId,btn=$(mode==='order'?'#dzOrder':'#dzPublish');
  if(!id){
    if(pub&&(!$('#dzName').value.trim()||!$('#dzDesigner').value.trim()||!$('#dzPhone').value.trim()||!$('#dzRights').checked))return toast('كمّل اسم التصميم واسمك وموبايلك ووافق على الإقرار','error');
    var fd=new FormData();fd.append('file',S.file);fd.append('visibility',pub?'public':'private');
    if(pub){fd.append('name',$('#dzName').value.trim());fd.append('designerName',$('#dzDesigner').value.trim());fd.append('designerPhone',$('#dzPhone').value.trim());fd.append('rights','1')}
    btn.disabled=true;
    try{var r=await fetch(API+'/designs',{method:'POST',body:fd}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'تعذر رفع التصميم');id=j.id}
    catch(err){toast(err.message,'error');btn.disabled=false;return}
    btn.disabled=false;S.designId=id;saveMine(id);
    if(mode==='publish'){toast('التصميم اتبعت للمراجعة وهينزل على الموقع بعد الموافقة ✓','success',5000);setTimeout(function(){location.href='my-designs.html?new=1'},1400);return}
  }else if(mode==='publish'){return toast('التصميم ده منشور بالفعل','info')}
  var q=new URLSearchParams({id:S.p._id||S.p.id,color:S.color,size:S.size,quantity:'1',designId:id,side:S.side,x:S.x.toFixed(1),y:S.y.toFixed(1),s:S.s.toFixed(1)});
  location.href='checkout.html?'+q.toString();
}
$('#dzOrder').onclick=function(){submit('order')};$('#dzPublish').onclick=function(){submit('publish')};
load();
})(window,document);

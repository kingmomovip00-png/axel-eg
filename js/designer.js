(function(w,d){
var API=(w.AXEL_BACKEND_URL||'')+'/api',$=function(s){return d.querySelector(s)};
var S={products:[],p:null,color:'',size:'',side:'front',x:50,y:36,s:40,file:null,designId:'',artUrl:''};
function toast(m,t){if(w.axelToast)w.axelToast(m,t)}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function stock(c,z){return Number(S.p&&S.p.stock&&S.p.stock[c]&&S.p.stock[c][z]||0)}
function colors(){var p=S.p;return p.colors&&p.colors.length?p.colors:p.images.map(function(i){return i.color}).filter(function(v,i,a){return v&&a.indexOf(v)===i})}
function imgs(){var im=S.p.images||[],c=im.filter(function(i){return i.color===S.color});return c.length?c:im}
function paintBase(){var l=imgs(),u=l[0]&&l[0].url,approx=false;if(S.side==='back'){if(l[1])u=l[1].url;else approx=true}var b=$('#dzBase');b.src=u||'';b.style.filter=approx?'brightness(.82)':'';$('#dzNote').hidden=!approx}
function paintArt(){var a=$('#dzArt');if(!S.artUrl){a.hidden=true;$('#dzEmpty').hidden=false;return}a.hidden=false;$('#dzEmpty').hidden=true;$('#dzArtImg').src=S.artUrl;a.style.left=S.x+'%';a.style.top=S.y+'%';a.style.width=S.s+'%';$('#dzScale').value=S.s}
function paintOpts(){
  $('#dzColors').innerHTML=colors().map(function(c){return'<button type="button" class="option '+(c===S.color?'active':'')+'" data-c="'+esc(c)+'">'+esc(c)+'</button>'}).join('');
  $('#dzSizes').innerHTML=(S.p.sizes||[]).map(function(z){var ok=stock(S.color,z)>0;return'<button type="button" class="option '+(z===S.size?'active':'')+'" data-z="'+esc(z)+'"'+(ok?'':' disabled')+'>'+esc(z)+'</button>'}).join('');
}
function pick(p){S.p=p;S.color=colors().find(function(c){return(p.sizes||[]).some(function(z){return stock(c,z)>0})})||colors()[0]||'';S.size=(p.sizes||[]).find(function(z){return stock(S.color,z)>0})||'';paintOpts();paintBase()}
function load(){
  fetch(API+'/products').then(function(r){return r.json()}).then(function(j){
    S.products=(j.products||j||[]).filter(function(p){return p&&p.active!==false&&(p.images||[]).length});
    $('#dzProduct').innerHTML=S.products.map(function(p,i){return'<option value="'+i+'">'+esc(p.name)+'</option>'}).join('');
    if(S.products.length)pick(S.products[0]);
  }).catch(function(){toast('تعذر تحميل المنتجات','error')});
  fetch(API+'/designs').then(function(r){return r.json()}).then(function(j){
    var l=j.designs||[];$('#dzGallery').innerHTML=l.length?l.map(function(x){return'<article class="dz-card"><img loading="lazy" src="'+esc(x.imageUrl)+'" alt=""><b>'+esc(x.name)+'</b><small>تصميم: '+esc(x.designerName||'AXEL')+'</small><button type="button" class="btn secondary" data-id="'+esc(x.id)+'" data-u="'+esc(x.imageUrl)+'">جرّبه على تيشيرت</button></article>'}).join(''):'<p style="color:var(--muted)">لسه مفيش تصميمات منشورة. كن أول واحد!</p>';
  }).catch(function(){});
}
// interactions
w.__dz={set:function(f,u){S.file=f;S.designId='';if(S.artUrl&&S.artUrl.indexOf('blob:')===0)URL.revokeObjectURL(S.artUrl);S.artUrl=u;paintArt()}};
$('#dzProduct').onchange=function(){pick(S.products[Number(this.value)])};
$('#dzColors').onclick=function(e){var b=e.target.closest('[data-c]');if(!b)return;S.color=b.dataset.c;S.size=(S.p.sizes||[]).find(function(z){return stock(S.color,z)>0})||'';paintOpts();paintBase()};
$('#dzSizes').onclick=function(e){var b=e.target.closest('[data-z]');if(!b||b.disabled)return;S.size=b.dataset.z;paintOpts()};
d.querySelectorAll('.dz-tabs button').forEach(function(b){b.onclick=function(){S.side=b.dataset.side;d.querySelectorAll('.dz-tabs button').forEach(function(x){x.classList.toggle('on',x===b)});paintBase()}});
d.querySelectorAll('.dz-presets button').forEach(function(b){b.onclick=function(){S.x=+b.dataset.x;S.y=+b.dataset.y;S.s=+b.dataset.s;paintArt()}});
$('#dzScale').oninput=function(){S.s=Number(this.value);paintArt()};
$('#dzFile').onchange=function(){var f=this.files[0];if(!f)return;if(!/^image\/(png|jpe?g|webp)$/.test(f.type)){toast('ارفع PNG أو JPG أو WEBP','error');return}if(f.size>5*1024*1024){toast('الصورة أكبر من 5 ميجا','error');return}S.file=f;S.designId='';if(S.artUrl&&S.artUrl.indexOf('blob:')===0)URL.revokeObjectURL(S.artUrl);S.artUrl=URL.createObjectURL(f);paintArt();if(w.AxelBg)w.AxelBg.reset(f);toast('تم رفع التصميم — حرّكه واضبط مكانه','success')};
$('#dzGallery').onclick=function(e){var b=e.target.closest('button[data-id]');if(!b)return;S.designId=b.dataset.id;S.file=null;S.artUrl=b.dataset.u;if(w.AxelBg)w.AxelBg.hide();paintArt();$('#dzStage').scrollIntoView({behavior:'smooth',block:'center'});toast('اتحمّل التصميم على التيشيرت','success')};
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
    btn.disabled=false;S.designId=id;
    if(mode==='publish'){toast('التصميم اتبعت للمراجعة وهينزل على الموقع بعد الموافقة ✓','success',5000);return}
  }else if(mode==='publish'){return toast('التصميم ده منشور بالفعل','info')}
  var q=new URLSearchParams({id:S.p._id||S.p.id,color:S.color,size:S.size,quantity:'1',designId:id,side:S.side,x:S.x.toFixed(1),y:S.y.toFixed(1),s:S.s.toFixed(1)});
  location.href='checkout.html?'+q.toString();
}
$('#dzOrder').onclick=function(){submit('order')};$('#dzPublish').onclick=function(){submit('publish')};
load();
})(window,document);

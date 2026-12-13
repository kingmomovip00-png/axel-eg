import { auth } from './firebase.js';
import { ADMIN_EMAIL, API_URL } from './config.js';
import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';

const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const state = { user:null, products:[], banners:[], coupons:[], images:[], editingId:null };

const el = {
  notice:$('#notice'), adminEmail:$('#adminEmail'), logout:$('#logout'), refreshAll:$('#refreshAll'),
  statProducts:$('#statProducts'), statActiveProducts:$('#statActiveProducts'), statOutOfStock:$('#statOutOfStock'), statStockPieces:$('#statStockPieces'), statOrders:$('#statOrders'), statPaidOrders:$('#statPaidOrders'), statPendingOrders:$('#statPendingOrders'), statCancelledOrders:$('#statCancelledOrders'), statSales:$('#statSales'), statPaidSales:$('#statPaidSales'), statTodaySales:$('#statTodaySales'), statTodayOrders:$('#statTodayOrders'), statAvgOrder:$('#statAvgOrder'), statVisits:$('#statVisits'), statCoupons:$('#statCoupons'), statCouponUses:$('#statCouponUses'),
  form:$('#productForm'), categoryOptions:$('#categoryOptions'), productTitle:$('#productTitle'), colorOptions:$('#colorOptions'), sizeOptions:$('#sizeOptions'), extraColors:$('#extraColors'), stockBox:$('#stockBox'),
  imageColor:$('#imageColor'), photoInputs:{front:$('#photoFront'),back:$('#photoBack'),'model-front':$('#photoModelFront'),'model-back':$('#photoModelBack')}, selectedPreview:$('#selectedPreview'), uploadImages:$('#uploadImages'), imageProgress:$('#imageProgress'), imageMessage:$('#imageMessage'), uploadedImages:$('#uploadedImages'),
  saveProduct:$('#saveProduct'), cancelEdit:$('#cancelEdit'), clearProduct:$('#clearProduct'), refreshProducts:$('#refreshProducts'), productsList:$('#productsList'), archiveSummerProducts:$('#archiveSummerProducts'),
  refreshOrders:$('#refreshOrders'), ordersList:$('#ordersList'),
  bannerFile:$('#bannerFile'), bannerMediaType:$('#bannerMediaType'), bannerPreview:$('#bannerPreview'), uploadBanner:$('#uploadBanner'), bannerProgress:$('#bannerProgress'), bannerMessage:$('#bannerMessage'), refreshBanners:$('#refreshBanners'), bannersList:$('#bannersList'), bannerProduct:$('#bannerProduct'), bannerOfferPrice:$('#bannerOfferPrice'), bannerOfferColor:$('#bannerOfferColor'), couponForm:$('#couponForm'), couponProducts:$('#couponProducts'), couponCode:$('#couponCode'), couponType:$('#couponType'), couponValue:$('#couponValue'), couponMin:$('#couponMin'), couponMinQty:$('#couponMinQty'), couponMax:$('#couponMax'), couponLimit:$('#couponLimit'), couponExpiry:$('#couponExpiry'), couponPromoTitle:$('#couponPromoTitle'), couponPromoText:$('#couponPromoText'), couponShowHome:$('#couponShowHome'), couponActive:$('#couponActive'), couponsList:$('#couponsList'), refreshQrClaims:$('#refreshQrClaims'), qrClaimsList:$('#qrClaimsList')
};

function esc(v=''){return String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}
function money(v){return `${Number(v||0).toLocaleString('ar-EG')} ج`;}
function message(text,type='info',sticky=false){ el.notice.textContent=text; el.notice.className=`ax-notice ${type}`; clearTimeout(message.t); if(!sticky) message.t=setTimeout(()=>el.notice.classList.add('hidden'),6000); }
function inline(target,text,type=''){ target.textContent=text||''; target.className=`ax-inline-message ${type}`; }
function busy(btn,on,text='جاري التنفيذ...'){ if(on){btn.dataset.t=btn.textContent;btn.disabled=true;btn.textContent=text;} else {btn.disabled=false;btn.textContent=btn.dataset.t||btn.textContent;} }

async function token(){ const u=auth.currentUser; if(!u) throw new Error('جلسة الإدارة غير موجودة. سجّل الدخول مرة أخرى.'); return u.getIdToken(true); }
async function api(path,{method='GET',body,form=false}={}){
  const headers={Authorization:`Bearer ${await token()}`};
  let payload=body;
  if(body && !form){headers['Content-Type']='application/json';payload=JSON.stringify(body);}
  let res;
  try{res=await fetch(`${API_URL}${path}`,{method,headers,body:payload});}catch{throw new Error('تعذر الاتصال بالسيرفر. تأكد أن التطبيق يعمل ثم أعد المحاولة.');}
  const data=await res.json().catch(()=>({}));
  if(!res.ok || data.ok===false){
    if(res.status===401) throw new Error('جلسة الدخول انتهت. سجّل الدخول مرة أخرى.');
    if(res.status===403) throw new Error('ليس لديك صلاحية الإدارة لهذا الحساب.');
    throw new Error(data.error||`حدث خطأ من السيرفر (${res.status}).`);
  }
  return data;
}
function colors(){const base=$$('input:checked',el.colorOptions).map(x=>x.value.trim());const extra=el.extraColors.value.split(/[،,]/).map(x=>x.trim()).filter(Boolean);return [...new Set([...base,...extra])];}
function categories(){return $$('input:checked',el.categoryOptions).map(x=>x.value);}
function sizes(){return $$('input:checked',el.sizeOptions).map(x=>x.value);}
function renderOptions(){
  const c=colors(), s=sizes(); const old=new Map($$('input[data-stock]',el.stockBox).map(x=>[x.dataset.stock,x.value]));
  el.imageColor.innerHTML=c.length?c.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join(''):'<option value="">اختر لونًا أولاً</option>';
  if(!c.length||!s.length){el.stockBox.innerHTML='<p class="ax-help">اختر لونًا ومقاسًا واحدًا على الأقل لتظهر خانات الكمية.</p>';return;}
  el.stockBox.innerHTML=`<h3>الكمية المتاحة لكل لون ومقاس</h3><div class="ax-stock-grid">${c.map(color=>`<div class="ax-stock-row"><b>${esc(color)}</b>${s.map(size=>{const key=`${color}|||${size}`;return `<label>${esc(size)}<input type="number" min="0" inputmode="numeric" data-stock="${esc(key)}" value="${esc(old.get(key)??10)}"></label>`}).join('')}</div>`).join('')}</div>`;
}
function stock(){const out={};$$('input[data-stock]',el.stockBox).forEach(i=>{const [c,s]=i.dataset.stock.split('|||');out[c]??={};out[c][s]=Math.max(0,Number(i.value||0));});return out;}
function preview(files,target){target.innerHTML='';[...files].forEach(file=>{const url=URL.createObjectURL(file); if(file.type.startsWith('video/')){const v=document.createElement('video');v.src=url;v.controls=true;v.muted=true;v.playsInline=true;v.className='admin-media-preview';target.append(v);v.onloadeddata=()=>URL.revokeObjectURL(url);} else {const img=new Image();img.src=url;img.alt=file.name;img.onload=()=>URL.revokeObjectURL(url);target.append(img);}});}
function renderImages(){el.uploadedImages.innerHTML=state.images.length?state.images.map((img,i)=>`<article><img src="${esc(img.url)}" alt="صورة"><div><b>${esc(img.color)} · ${esc(({front:'الوش',back:'الظهر','model-front':'الوش بالموديل','model-back':'الظهر بالموديل'}[img.view]||'صورة'))}</b><button type="button" data-remove-image="${i}" class="ax-mini-danger">حذف الصورة</button></div></article>`).join(''):'<p class="ax-help">لم يتم رفع صور للمنتج حتى الآن.</p>';}

async function upload(files,folder){
  const list=[...files];
  if(!list.length) throw new Error('لم يتم اختيار أي ملف.');
  const uploadOne = async (file) => {
    // ImageKit tokens are one-time; obtain fresh auth for every file.
    const authData = await api('/imagekit/auth');
    return new Promise((resolve,reject) => {
      const fd = new FormData();
      const ext = (file.name||'').split('.').pop() || 'bin';
      const base = (file.name||'file').replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9._-]/g,'_').replace(/_+/g,'_') || 'file';
      const safeName = `${base}.${ext.toLowerCase()}`;
      fd.append('file', file, safeName);
      fd.append('fileName', safeName);
      fd.append('publicKey', authData.publicKey);
      fd.append('signature', authData.signature);
      fd.append('expire', String(authData.expire));
      fd.append('token', authData.token);
      fd.append('folder', folder);
      fd.append('useUniqueFileName', 'true');
      fd.append('tags', 'axel');
      const xhr=new XMLHttpRequest();
      xhr.open('POST',authData.uploadUrl,true);xhr.responseType='text';xhr.timeout=180000;
      xhr.upload.onprogress=e=>{if(e.lengthComputable){const pct=Math.round(e.loaded/e.total*80)+10;const target=folder.includes('videos')?el.bannerProgress:el.imageProgress;if(target)target.style.width=`${Math.min(90,pct)}%`;}};
      xhr.onerror=()=>reject(new Error('تعذر الاتصال بخدمة ImageKit. تأكد من الإنترنت وحاول مرة أخرى.'));
      xhr.ontimeout=()=>reject(new Error('انتهت مهلة الرفع. جرّب ملفًا أصغر أو اتصالًا أفضل.'));
      xhr.onload=()=>{let data={};try{data=JSON.parse(xhr.responseText||'{}')}catch{};if(xhr.status>=200&&xhr.status<300&&data.url)resolve({url:data.url,fileId:data.fileId,name:data.name,thumbnailUrl:data.thumbnailUrl||data.url});else reject(new Error(`ImageKit رفض الملف ${file.name}: ${data.message||data.error||`HTTP ${xhr.status}`}`));};
      xhr.send(fd);
    });
  };
  const out=[];
  for(const file of list) out.push(await uploadOne(file));
  return {ok:true,files:out};
}

async function uploadProductImages(){
  const color=el.imageColor.value;
  const roles=[['front','وش التيشيرت'],['back','ظهر التيشيرت'],['model-front','الوش بالموديل'],['model-back','الظهر بالموديل']];
  const selected=roles.map(([view,label])=>({view,label,file:el.photoInputs[view]?.files?.[0]})).filter(x=>x.file);
  if(!colors().length)return message('اختر لونًا واحدًا على الأقل أولاً.','error');
  if(!color)return message('حدد لون الصور من القائمة.','error');
  if(selected.length!==4)return message('اختار الصور الأربع: الوش، الظهر، الوش بالموديل، والظهر بالموديل.','error');
  if(selected.some(x=>!x.file.type.startsWith('image/')))return message('كل الملفات لازم تكون صور.','error');
  try{
    busy(el.uploadImages,true,'جاري رفع الصور...');el.imageProgress.style.width='10%';inline(el.imageMessage,'جاري رفع الصور وربط كل صورة بمكانها...');
    const added=[];
    for(let i=0;i<selected.length;i++){
      const item=selected[i],data=await upload([item.file],'/axel/products');
      const file=data.files?.[0];if(!file?.url)throw new Error(`فشل رفع: ${item.label}`);
      added.push({url:file.url,fileId:file.fileId,color,view:item.view});
      el.imageProgress.style.width=`${Math.round((i+1)/selected.length*100)}%`;
    }
    state.images=state.images.filter(old=>!(old.color===color&&roles.some(([view])=>view===old.view)));state.images.push(...added);Object.values(el.photoInputs).forEach(input=>{if(input)input.value=''});el.selectedPreview.innerHTML='';renderImages();inline(el.imageMessage,`تم رفع ${added.length} صورة وربطها باللون ${color}.`,'success');message('تم رفع الصور بنجاح.','success');
  }catch(e){inline(el.imageMessage,e.message,'error');message(`فشل رفع الصور: ${e.message}`,'error',true)}finally{busy(el.uploadImages,false);}
}

function resetProduct(){state.editingId=null;state.images=[];el.form.reset();$$('input',el.categoryOptions).forEach(x=>x.checked=x.value==='تصميمات');$$('input',el.colorOptions).forEach(x=>x.checked=x.value==='أبيض');$$('input',el.sizeOptions).forEach(x=>x.checked=['M','L','XL','XXL'].includes(x.value));el.extraColors.value='';Object.values(el.photoInputs).forEach(input=>{if(input)input.value=''});el.selectedPreview.innerHTML='';el.imageProgress.style.width='0';inline(el.imageMessage,'');el.productTitle.textContent='إضافة منتج جديد';el.saveProduct.textContent='حفظ المنتج';el.cancelEdit.classList.add('hidden');renderOptions();renderImages();}
async function saveProduct(e){
  e.preventDefault(); const fd=new FormData(el.form); const c=colors(),s=sizes(); const name=String(fd.get('name')||'').trim();const price=Number(fd.get('salePrice')||0);
  if(!name) return message('الخطأ: اكتب اسم المنتج.','error');
  if(price<=0) return message('الخطأ: أدخل سعر بيع صحيح أكبر من صفر.','error');
  if(!c.length) return message('الخطأ: اختر لونًا واحدًا على الأقل.','error');
  if(!s.length) return message('الخطأ: اختر مقاسًا واحدًا على الأقل.','error');
  const cats=categories(); if(!cats.length) return message('الخطأ: اختر تصنيفًا واحدًا على الأقل.','error');
  if(!state.images.length) return message('الخطأ: اختر الصور ثم اضغط زر رفع الصور أولاً.','error');
  const quantities=stock();c.forEach(color=>{quantities[color]??={};s.forEach(size=>{if(quantities[color][size]===undefined)quantities[color][size]=10;});});const payload={name,category:cats[0],categories:cats,salePrice:price,oldPrice:Number(fd.get('oldPrice')||0),description:String(fd.get('description')||''),colors:c,sizes:s,stock:quantities,images:state.images,active:true};
  try{busy(el.saveProduct,true,state.editingId?'جاري حفظ التعديل...':'جاري حفظ المنتج...');if(state.editingId) await api(`/admin/products/${encodeURIComponent(state.editingId)}`,{method:'PATCH',body:payload});else await api('/admin/products',{method:'POST',body:payload});message(state.editingId?'تم تعديل المنتج بنجاح.':'تم حفظ المنتج بنجاح وسيظهر في المتجر.','success');resetProduct();await Promise.all([loadProducts(),loadStats()]);}
  catch(e){message(`فشل حفظ المنتج: ${e.message}`,'error',true);}finally{busy(el.saveProduct,false);}
}
async function loadProducts(){
  el.productsList.innerHTML='<p class="ax-help">جاري تحميل المنتجات...</p>';
  try{const d=await api('/admin/products');state.products=d.products||[];if(el.archiveSummerProducts){el.archiveSummerProducts.disabled=!!d.summerArchiveMigrated;el.archiveSummerProducts.textContent=d.summerArchiveMigrated?'تم نقل المنتجات إلى الأرشيف':'نقل المنتجات الحالية لأرشيف الصيف';}if(el.bannerProduct) el.bannerProduct.innerHTML='<option value="">بدون منتج</option>'+state.products.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} — ${money(p.salePrice)}</option>`).join(''); if(el.couponProducts) el.couponProducts.innerHTML=state.products.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  el.productsList.innerHTML=state.products.length?state.products.map(p=>`<article class="ax-manager"><img src="${esc(p.images?.[0]?.url||'')}" alt=""><div class="ax-manager-info"><b>${esc(p.name)}</b><span>${money(p.salePrice)} • ${(p.active===false)?'مخفي':'ظاهر'}</span><small>${esc((p.colors||[]).join(' • '))}</small></div><div class="ax-manager-actions"><button type="button" class="ax-btn ax-btn-light" data-edit="${esc(p.id)}">تعديل / استبدال</button><button type="button" class="ax-btn ax-btn-danger" data-delete="${esc(p.id)}">حذف</button></div></article>`).join(''):'<p class="ax-help">لا توجد منتجات حتى الآن.</p>';}
  catch(e){el.productsList.innerHTML=`<p class="ax-error">${esc(e.message)}</p>`;}
}
function editProduct(p){
  if(!p)return;state.editingId=p.id;state.images=(p.images||[]).map(x=>({...x}));el.form.elements.name.value=p.name||'';{const pc=(Array.isArray(p.categories)&&p.categories.length?p.categories:[p.category||'تصميمات']);$$('input',el.categoryOptions).forEach(x=>x.checked=pc.includes(x.value));}el.form.elements.salePrice.value=p.salePrice??'';el.form.elements.oldPrice.value=p.oldPrice??'';el.form.elements.description.value=p.description||'';
  const preset=$$('input',el.colorOptions).map(x=>x.value);$$('input',el.colorOptions).forEach(x=>x.checked=(p.colors||[]).includes(x.value));el.extraColors.value=(p.colors||[]).filter(x=>!preset.includes(x)).join('، ');$$('input',el.sizeOptions).forEach(x=>x.checked=(p.sizes||[]).includes(x.value));renderOptions();Object.entries(p.stock||{}).forEach(([c,ss])=>Object.entries(ss||{}).forEach(([s,q])=>{const i=$$('input[data-stock]',el.stockBox).find(x=>x.dataset.stock===`${c}|||${s}`);if(i)i.value=q;}));renderImages();el.productTitle.textContent=`تعديل المنتج: ${p.name}`;el.saveProduct.textContent='حفظ التعديل';el.cancelEdit.classList.remove('hidden');show('products');window.scrollTo({top:0,behavior:'smooth'});
}
async function deleteProduct(id){if(!confirm('حذف المنتج نهائيًا؟'))return;try{await api(`/admin/products/${encodeURIComponent(id)}`,{method:'DELETE'});message('تم حذف المنتج.','success');await Promise.all([loadProducts(),loadStats()]);}catch(e){message(`فشل الحذف: ${e.message}`,'error',true);}}

async function loadOrders(){
  el.ordersList.innerHTML='<p class="ax-help">جاري تحميل الطلبات...</p>';
  try{const d=await api('/admin/orders');const statuses=['جديد','قيد التجهيز','تم الشحن','تم التوصيل','ملغي','مرتجع'];const pays=['pending','paid','failed','refunded'];el.ordersList.innerHTML=(d.orders||[]).length?(d.orders||[]).map(o=>`<article class="ax-order"><div class="ax-order-head"><b>${esc(o.orderCode||o.id)}</b><span>${esc(o.customerName||'')} • ${esc(o.phone||'')}</span></div><div class="ax-order-product">${esc(o.productName||'')} — ${esc(o.color||'')} — ${esc(o.size||'')} × ${Number(o.quantity||1)} <strong>${money(o.total)}</strong></div><div class="ax-order-grid"><label>حالة الطلب<select data-order-status="${esc(o.id)}">${statuses.map(v=>`<option ${v===o.status?'selected':''}>${esc(v)}</option>`).join('')}</select></label><label>حالة الدفع<select data-pay-status="${esc(o.id)}">${pays.map(v=>`<option ${v===o.paymentStatus?'selected':''}>${esc(v)}</option>`).join('')}</select></label><button class="ax-btn ax-btn-primary" type="button" data-save-order="${esc(o.id)}">حفظ الحالة</button></div></article>`).join(''):'<p class="ax-help">لا توجد طلبات حتى الآن.</p>';}
  catch(e){el.ordersList.innerHTML=`<p class="ax-error">${esc(e.message)}</p>`;}
}
async function saveOrder(id,btn){const status=el.ordersList.querySelector(`[data-order-status="${CSS.escape(id)}"]`)?.value;const paymentStatus=el.ordersList.querySelector(`[data-pay-status="${CSS.escape(id)}"]`)?.value;try{busy(btn,true,'جاري الحفظ...');await api(`/admin/orders/${encodeURIComponent(id)}`,{method:'PATCH',body:{status,paymentStatus}});message('تم تحديث حالة الطلب.','success');await loadStats();}catch(e){message(`فشل التحديث: ${e.message}`,'error',true);}finally{busy(btn,false);}}

async function loadBanners(){el.bannersList.innerHTML='<p class="ax-help">جاري تحميل الفيديوهات...</p>';try{const d=await api('/admin/banners');state.banners=d.banners||[];el.bannersList.innerHTML=state.banners.length?state.banners.map(b=>{const url=b.mediaUrl||b.videoUrl||b.imageUrl||'';const media=(b.mediaType==='video'||b.videoUrl)?`<video src="${esc(url)}" muted controls playsinline></video>`:`<img src="${esc(url)}" alt="عرض">`;return `<article class="ax-manager">${media}<div class="ax-manager-info"><b>${b.mediaType==='video'||b.videoUrl?'فيديو':'عرض'}</b><span>${b.productId?`عرض: ${money(b.offerPrice)}`:'بدون منتج'} • ${b.active===false?'مخفي':'ظاهر'}</span></div><div class="ax-manager-actions"><button class="ax-btn ax-btn-light" type="button" data-edit-banner="${esc(b.id)}">تعديل المظهر</button><button class="ax-btn ax-btn-light" type="button" data-toggle-banner="${esc(b.id)}" data-active="${b.active===true}">${b.active===false?'إظهار':'إخفاء'}</button><button class="ax-btn ax-btn-danger" type="button" data-delete-banner="${esc(b.id)}">حذف</button></div></article>`}).join(''):'<p class="ax-help">لا توجد فيديوهات حتى الآن.</p>';}catch(e){el.bannersList.innerHTML=`<p class="ax-error">${esc(e.message)}</p>`;}}
async function uploadBanner(){const file=el.bannerFile.files?.[0],type=el.bannerMediaType?.value||'video';if(!file)return message(type==='video'?'اختر فيديو أولاً.':'اختر صورة أو فيديو أولاً.','error');const isVideo=file.type.startsWith('video/');if(type==='video'&&!isVideo)return message('هذا القسم مخصص للفيديوهات الرئيسية فقط. اختر فيديو MP4 أو WebM أو MOV.','error');if(type==='image'&&!isVideo&&!file.type.startsWith('image/'))return message('اختر صورة أو فيديو صحيح.','error');if(file.size>100*1024*1024)return message('الملف أكبر من 100MB. اختر ملفًا أصغر.','error');try{busy(el.uploadBanner,true,'جاري رفع الملف...');el.bannerProgress.style.width='10%';inline(el.bannerMessage,'جاري الرفع مباشرة إلى ImageKit...');const folder=isVideo?'/axel/videos':'/axel/banners';const d=await upload([file],folder);const media=d.files?.[0];if(!media?.url)throw new Error('تم الرفع لكن لم تصل بيانات الملف من ImageKit.');el.bannerProgress.style.width='75%';const actualType=isVideo?'video':'image';await api('/admin/banners',{method:'POST',body:{mediaUrl:media.url,videoUrl:actualType==='video'?media.url:'',imageUrl:actualType==='image'?media.url:'',mediaType:actualType,fileId:media.fileId,productId:el.bannerProduct?.value||'',offerPrice:Number(el.bannerOfferPrice?.value||0),offerColor:el.bannerOfferColor?.value?.trim()||'',slot:bdRead().slot,design:bdRead().design}});el.bannerProgress.style.width='100%';inline(el.bannerMessage,'تم رفع الملف وإضافته للموقع بنجاح.','success');el.bannerFile.value='';el.bannerPreview.innerHTML='';bdReset();await loadBanners();message('تمت الإضافة بنجاح.','success');}catch(e){el.bannerProgress.style.width='0';inline(el.bannerMessage,e.message,'error');message(`فشل الرفع: ${e.message}`,'error',true)}finally{busy(el.uploadBanner,false);}}

async function loadCoupons(){if(!el.couponsList)return;el.couponsList.innerHTML='<p class="ax-help">جاري تحميل الكوبونات...</p>';try{const d=await api('/admin/coupons');state.coupons=d.coupons||[];el.couponsList.innerHTML=state.coupons.length?state.coupons.map(c=>`<article class="ax-manager"><div class="ax-manager-info"><b>${esc(c.code)}</b><span>${c.type==='fixed'?money(c.value):`${Number(c.value||0)}%`} • ${Number(c.usageLimit||0)?`المتبقي ${Math.max(0,Number(c.usageLimit)-Number(c.usedCount||0))} من ${Number(c.usageLimit)}`:`استخدام ${Number(c.usedCount||0)}`}</span><small>${c.active===false?'موقوف':'فعال'}${c.minOrder?` • حد أدنى ${money(c.minOrder)}`:''} • أقل ${Number(c.minQuantity||1)} قطعة${c.showOnHome?' • ظاهر في الرئيسية':''}</small></div><div class="ax-manager-actions"><button class="ax-btn ax-btn-light" type="button" data-edit-coupon="${esc(c.code)}">تعديل</button><button class="ax-btn ax-btn-light" type="button" data-toggle-coupon="${esc(c.code)}" data-active="${c.active!==false}">${c.active===false?'تفعيل':'إيقاف'}</button><button class="ax-btn ax-btn-danger" type="button" data-delete-coupon="${esc(c.code)}">حذف</button></div></article>`).join(''):'<p class="ax-help">لا توجد كوبونات.</p>';}catch(e){el.couponsList.innerHTML=`<p class="ax-error">${esc(e.message)}</p>`;}}
async function saveCoupon(e){e.preventDefault();if(!el.couponForm)return;const body={code:el.couponCode.value.trim().toUpperCase(),type:el.couponType.value,value:Number(el.couponValue.value||0),minOrder:Number(el.couponMin.value||0),minQuantity:Number(el.couponMinQty.value||1),maxDiscount:Number(el.couponMax.value||0),usageLimit:Number(el.couponLimit.value||0),expiresAt:el.couponExpiry.value||null,promoTitle:el.couponPromoTitle.value.trim(),promoText:el.couponPromoText.value.trim(),showOnHome:el.couponShowHome.checked,active:el.couponActive.checked,productIds:[...(el.couponProducts?.selectedOptions||[])].map(o=>o.value).filter(Boolean)};try{await api('/admin/coupons',{method:'POST',body});message('تم إنشاء الكوبون بنجاح.','success');el.couponForm.reset();el.couponActive.checked=true;await loadCoupons();}catch(e){message(`فشل إنشاء الكوبون: ${e.message}`,'error',true);}}
async function loadQrClaims(){if(!el.qrClaimsList)return;el.qrClaimsList.innerHTML='<p class="ax-help">جاري تحميل تسجيلات QR...</p>';try{const d=await api('/admin/qr-coupons');const claims=d.claims||[];el.qrClaimsList.innerHTML=claims.length?claims.map(c=>`<article class="ax-manager"><div class="ax-manager-info"><b>${esc(c.code)}</b><span>${esc(c.email||'بدون بريد')}</span><small>${esc(c.createdAt?new Date(c.createdAt).toLocaleString('ar-EG'):'وقت غير متاح')} • UID: ${esc(c.uid||'—')}</small></div><button class="ax-btn ax-btn-light" type="button" data-copy-qr="${esc(c.code)}">نسخ الكوبون</button></article>`).join(''):'<p class="ax-help">لا توجد تسجيلات حتى الآن.</p>';}catch(e){el.qrClaimsList.innerHTML=`<p class="ax-error">${esc(e.message)}</p>`;}}
async function loadStats(){try{const d=await api('/admin/stats');const s=d.stats||{};const set=(k,v)=>{if(el[k])el[k].textContent=v};set('statProducts',s.products??0);set('statActiveProducts',s.activeProducts??0);set('statOutOfStock',s.outOfStock??0);set('statStockPieces',s.stockPieces??0);set('statOrders',s.orders??0);set('statPaidOrders',s.paidOrders??0);set('statPendingOrders',s.pendingOrders??0);set('statCancelledOrders',s.cancelledOrders??0);set('statSales',money(s.sales??0));set('statPaidSales',money(s.paidSales??0));set('statTodaySales',money(s.todaySales??0));set('statTodayOrders',s.todayOrders??0);set('statAvgOrder',money(s.avgOrder??0));set('statVisits',s.visits??0);set('statCoupons',s.coupons??0);set('statCouponUses',s.couponUses??0);}catch(e){console.warn(e);}}
function show(name){$$('[data-panel]').forEach(p=>p.classList.toggle('active',p.dataset.panel===name));$$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));}

$$('[data-view]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.view)));$$('[data-open-view]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.openView)));
el.colorOptions.addEventListener('change',renderOptions);el.sizeOptions.addEventListener('change',renderOptions);el.extraColors.addEventListener('input',renderOptions);Object.values(el.photoInputs).forEach(input=>input?.addEventListener('change',()=>{const files=Object.values(el.photoInputs).map(x=>x?.files?.[0]).filter(Boolean);preview(files,el.selectedPreview)}));el.uploadImages.addEventListener('click',uploadProductImages);el.uploadedImages.addEventListener('click',async e=>{const b=e.target.closest('[data-remove-image]');if(!b)return;const i=Number(b.dataset.removeImage),img=state.images[i];state.images.splice(i,1);renderImages();if(img?.fileId){api(`/upload/${encodeURIComponent(img.fileId)}`,{method:'DELETE'}).catch(()=>{});}});
el.archiveSummerProducts?.addEventListener('click',async()=>{
  let completed=false;
  if(!confirm('سيتم نقل كل المنتجات الموجودة حالياً إلى «أرشيف الصيف». لن تُحذف أي صور أو بيانات، ولن تنتقل المنتجات التي تضيفها لاحقاً تلقائياً. هل تريد المتابعة؟'))return;
  try{
    busy(el.archiveSummerProducts,true,'جاري نقل المنتجات...');
    const result=await api('/admin/products/archive-summer',{method:'POST',body:{}});
    completed=true;
    message(`تم نقل ${Number(result.moved||0)} منتج إلى أرشيف الصيف بنجاح.`,'success');
    await Promise.all([loadProducts(),loadStats()]);
  }catch(e){message(e.message,'error',true);await loadProducts();}
  finally{if(el.archiveSummerProducts){busy(el.archiveSummerProducts,false);if(completed){el.archiveSummerProducts.disabled=true;el.archiveSummerProducts.textContent='تم نقل المنتجات إلى الأرشيف';}}}
});
el.form.addEventListener('submit',saveProduct);el.clearProduct.addEventListener('click',resetProduct);el.cancelEdit.addEventListener('click',resetProduct);el.refreshProducts.addEventListener('click',loadProducts);el.productsList.addEventListener('click',e=>{const edit=e.target.closest('[data-edit]');const del=e.target.closest('[data-delete]');if(edit)editProduct(state.products.find(p=>p.id===edit.dataset.edit));if(del)deleteProduct(del.dataset.delete);});
el.refreshOrders.addEventListener('click',loadOrders);el.refreshQrClaims?.addEventListener('click',loadQrClaims);el.qrClaimsList?.addEventListener('click',e=>{const b=e.target.closest('[data-copy-qr]');if(b)navigator.clipboard.writeText(b.dataset.copyQr).then(()=>message('تم نسخ الكوبون.','success')).catch(()=>message('تعذر النسخ تلقائيًا.','error'));});el.ordersList.addEventListener('click',e=>{const b=e.target.closest('[data-save-order]');if(b)saveOrder(b.dataset.saveOrder,b);});
el.bannerFile.addEventListener('change',()=>{preview(el.bannerFile.files,el.bannerPreview);bdFromFile(el.bannerFile.files?.[0])});el.uploadBanner.addEventListener('click',uploadBanner);el.refreshBanners.addEventListener('click',loadBanners);el.bannersList.addEventListener('click',async e=>{const ed=e.target.closest('[data-edit-banner]');if(ed){bdEdit(ed.dataset.editBanner);return}const t=e.target.closest('[data-toggle-banner]'),d=e.target.closest('[data-delete-banner]');try{if(t)await api(`/admin/banners/${encodeURIComponent(t.dataset.toggleBanner)}`,{method:'PATCH',body:{active:t.dataset.active!=='true'}});if(d){if(!confirm('حذف البانر نهائيًا؟'))return;await api(`/admin/banners/${encodeURIComponent(d.dataset.deleteBanner)}`,{method:'DELETE'});}await loadBanners();message('تم تحديث البانرات.','success');}catch(err){message(err.message,'error',true);}});
el.couponForm?.addEventListener('submit',saveCoupon);el.couponsList?.addEventListener('click',async e=>{const ed=e.target.closest('[data-edit-coupon]'),t=e.target.closest('[data-toggle-coupon]'),d=e.target.closest('[data-delete-coupon]');try{if(ed){const c=state.coupons.find(x=>x.code===ed.dataset.editCoupon);if(c){const value=prompt('قيمة الخصم',c.value);if(value===null)return;const min=prompt('الحد الأدنى للطلب',c.minOrder||0);if(min===null)return;const max=prompt('أقصى خصم (0 بدون حد)',c.maxDiscount||0);if(max===null)return;const limit=prompt('حد الاستخدام (0 بدون حد)',c.usageLimit||0);if(limit===null)return;const minQty=prompt('أقل عدد قطع',c.minQuantity||1);if(minQty===null)return;const showHome=confirm('إظهار الكوبون في الصفحة الرئيسية؟');await api(`/admin/coupons/${encodeURIComponent(c.code)}`,{method:'PATCH',body:{value:Number(value),minOrder:Number(min),minQuantity:Number(minQty),maxDiscount:Number(max),usageLimit:Number(limit),showOnHome:showHome,productIds:Array.isArray(c.productIds)?c.productIds:[],promoTitle:c.promoTitle||'خصم خاص',promoText:c.promoText||'استخدم الكود عند الطلب'}})}}if(t)await api(`/admin/coupons/${encodeURIComponent(t.dataset.toggleCoupon)}`,{method:'PATCH',body:{active:t.dataset.active!=='true'}});if(d){if(!confirm('حذف الكوبون نهائيًا؟'))return;await api(`/admin/coupons/${encodeURIComponent(d.dataset.deleteCoupon)}`,{method:'DELETE'});}await loadCoupons();message('تم تحديث الكوبونات.','success')}catch(err){message(err.message,'error',true)}});
el.refreshAll.addEventListener('click',async()=>{busy(el.refreshAll,true,'جاري التحديث...');await Promise.all([loadStats(),loadProducts(),loadOrders(),loadBanners(),loadCoupons(),loadQrClaims()]);busy(el.refreshAll,false);message('تم تحديث البيانات.','success');});el.logout.addEventListener('click',()=>signOut(auth));

onAuthStateChanged(auth,async user=>{if(!user||(user.email||'').toLowerCase()!==ADMIN_EMAIL.toLowerCase()){location.href='login.html';return;}state.user=user;el.adminEmail.textContent=user.email;renderOptions();renderImages();await Promise.all([loadStats(),loadProducts(),loadOrders(),loadBanners(),loadCoupons(),loadQrClaims()]);});


/* ---- banner design controls (slot, fit, height, zoom, focal point) ---- */
const bd={editId:null,url:'',video:false,x:50,y:50,blob:null};
const bdq=id=>document.getElementById(id);
const BD_AR={auto:'2.35/1',std:'16/9',tall:'4/3',square:'1/1'};
function bdRead(){return{slot:bdq('bdSlot').value==='third'?'third':'second',design:{fit:bdq('bdFit').value,aspect:bdq('bdAspect').value,zoom:Number(bdq('bdZoom').value),x:Math.round(bd.x),y:Math.round(bd.y)}}}
function bdPaint(){
  const r=bdRead().design,st=bdq('bdStage'),box=bdq('bdMedia');
  st.style.aspectRatio=BD_AR[r.aspect]||BD_AR.auto;
  if(!bd.url){box.innerHTML='<div class="bd-empty">اختار صورة أو فيديو عشان تظهر المعاينة</div>'}
  else if(!box.firstChild||box.dataset.u!==bd.url){box.dataset.u=bd.url;box.innerHTML=bd.video?`<video src="${esc(bd.url)}" muted playsinline loop autoplay></video>`:`<img src="${esc(bd.url)}" alt="">`}
  const m=box.querySelector('img,video');
  if(m){m.style.objectFit=r.fit;m.style.objectPosition=`${r.x}% ${r.y}%`;m.style.transformOrigin=`${r.x}% ${r.y}%`;m.style.transform=r.zoom>100?`scale(${r.zoom/100})`:''}
  const dot=bdq('bdDot');dot.style.left=r.x+'%';dot.style.top=r.y+'%';
  bdq('bdSlotWrap').style.display=(el.bannerMediaType?.value==='video'||bd.video)?'none':'';
}
function bdFromFile(file){
  if(bd.blob){URL.revokeObjectURL(bd.blob);bd.blob=null}
  if(!file){bd.url='';bdPaint();return}
  bd.blob=URL.createObjectURL(file);bd.url=bd.blob;bd.video=file.type.startsWith('video/');bdPaint();
}
function bdReset(){bd.editId=null;bd.url='';bd.video=false;bd.x=50;bd.y=50;bdq('bdFit').value='cover';bdq('bdAspect').value='auto';bdq('bdZoom').value=100;bdq('bdSlot').value='second';bdq('bdMedia').dataset.u='';const b=bdq('bdEditBar');b.hidden=true;b.style.display='none';el.uploadBanner.style.display='';bdPaint()}
function bdEdit(id){
  const b=state.banners.find(x=>x.id===id);if(!b)return;
  const d=b.design||{};bd.editId=id;bd.url=b.mediaUrl||b.videoUrl||b.imageUrl||'';bd.video=b.mediaType==='video'||!!b.videoUrl;
  bd.x=Number.isFinite(+d.x)?+d.x:50;bd.y=Number.isFinite(+d.y)?+d.y:50;
  bdq('bdFit').value=d.fit==='contain'?'contain':'cover';bdq('bdAspect').value=['std','tall','square'].includes(d.aspect)?d.aspect:'auto';bdq('bdZoom').value=d.zoom||100;bdq('bdSlot').value=b.slot==='third'?'third':'second';
  bdq('bdMedia').dataset.u='';const bar=bdq('bdEditBar');bar.hidden=false;bar.style.display='flex';el.uploadBanner.style.display='none';bdPaint();
  bdq('bdBox').scrollIntoView({behavior:'smooth',block:'center'});message('بتعدّل مظهر بانر موجود — اضبط واضغط "حفظ المظهر".','success');
}
['bdFit','bdAspect','bdZoom','bdSlot'].forEach(i=>bdq(i).addEventListener('input',bdPaint));
el.bannerMediaType?.addEventListener('change',bdPaint);
(()=>{let down=false;const st=bdq('bdStage');const set=e=>{const r=st.getBoundingClientRect();bd.x=Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100));bd.y=Math.max(0,Math.min(100,(e.clientY-r.top)/r.height*100));bdPaint()};
st.addEventListener('pointerdown',e=>{down=true;st.setPointerCapture(e.pointerId);set(e)});st.addEventListener('pointermove',e=>{if(down)set(e)});['pointerup','pointercancel'].forEach(t=>st.addEventListener(t,()=>{down=false}))})();
bdq('bdSave').addEventListener('click',async()=>{if(!bd.editId)return;try{const r=bdRead();await api(`/admin/banners/${encodeURIComponent(bd.editId)}`,{method:'PATCH',body:{design:r.design,slot:r.slot}});bdReset();await loadBanners();message('تم حفظ المظهر.','success')}catch(e){message(e.message,'error',true)}});
bdq('bdCancel').addEventListener('click',bdReset);
bdPaint();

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
// ---------- UI ----------
var d=document,$=function(s){return d.querySelector(s)},orig=null,base=null,done=false,busy=false,timer;
var MAX=1600;
function toast(m,t){if(root.axelToast)root.axelToast(m,t)}
function msg(t,err){var m=$('#dzBgMsg');if(m){m.textContent=t;m.style.color=err?'#ff9ba0':'var(--muted)'}}
function load(file){return new Promise(function(res,rej){var u=URL.createObjectURL(file),im=new Image();im.onload=function(){URL.revokeObjectURL(u);res(im)};im.onerror=function(){URL.revokeObjectURL(u);rej(Error('تعذر قراءة الصورة'))};im.src=u})}
async function ensureBase(){
  if(base)return base;
  var im=await load(orig),s=Math.min(1,MAX/Math.max(im.naturalWidth,im.naturalHeight)),W=Math.max(1,Math.round(im.naturalWidth*s)),H=Math.max(1,Math.round(im.naturalHeight*s));
  var c=d.createElement('canvas');c.width=W;c.height=H;var x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0,W,H);
  base={W:W,H:H,data:x.getImageData(0,0,W,H).data};return base
}
function toBlob(c,q){return new Promise(function(r){c.toBlob(r,'image/png')})}
async function run(){
  if(!orig||busy)return;busy=true;var btn=$('#dzBgBtn');btn.disabled=true;msg('بشيل الخلفية...');
  try{
    var b=await ensureBase(),tol=Number($('#dzBgTol').value),res=process(b.data,b.W,b.H,tol,$('#dzBgInner').checked);
    if(res.already){msg('الصورة دي أصلاً شفافة ✓ مفيش خلفية تتشال.');return}
    if(res.removed<.005){msg('مالقيتش خلفية موحدة أشيلها. زوّد "قوة الإزالة" أو جرّب صورة بخلفية سادة.',true);return}
    if(res.removed>.97){msg('القوة عالية ومسحت الصورة كلها. قلّلها شوية.',true);return}
    var c=d.createElement('canvas');c.width=b.W;c.height=b.H;c.getContext('2d').putImageData(new ImageData(res.data,b.W,b.H),0,0);
    var bb=bbox(res.data,b.W,b.H);
    if(bb&&bb.w>4&&bb.h>4){var p=2,x0=Math.max(0,bb.x-p),y0=Math.max(0,bb.y-p),w=Math.min(b.W-x0,bb.w+2*p),h=Math.min(b.H-y0,bb.h+2*p),c2=d.createElement('canvas');c2.width=w;c2.height=h;c2.getContext('2d').drawImage(c,x0,y0,w,h,0,0,w,h);c=c2}
    var blob=await toBlob(c),k=0;
    while(blob&&blob.size>5*1024*1024&&k<5){var s=.8,c3=d.createElement('canvas');c3.width=Math.round(c.width*s);c3.height=Math.round(c.height*s);c3.getContext('2d').drawImage(c,0,0,c3.width,c3.height);c=c3;blob=await toBlob(c);k++}
    if(!blob||blob.size>5*1024*1024)throw Error('الصورة بعد الإزالة أكبر من 5 ميجا');
    var f=new File([blob],'design-nobg.png',{type:'image/png'});
    root.__dz.set(f,URL.createObjectURL(blob));
    done=true;$('#dzBgUndo').hidden=false;$('#dzBgOpts').hidden=false;
    msg('تمت إزالة الخلفية ✓ لو فضل جزء منها زوّد القوة، ولو اختفى جزء من التصميم قلّلها.');
    toast('تمت إزالة الخلفية','success')
  }catch(e){msg(e.message||'حصل خطأ',true);toast(e.message||'حصل خطأ','error')}
  finally{busy=false;btn.disabled=false}
}
root.AxelBg={
  reset:function(file){orig=file;base=null;done=false;$('#dzBg').hidden=false;$('#dzBgUndo').hidden=true;$('#dzBgOpts').hidden=true;msg('لو التصميم ليه خلفية، اضغط الزرار وهتتشال.')},
  hide:function(){orig=null;base=null;done=false;var b=$('#dzBg');if(b)b.hidden=true}
};
d.addEventListener('DOMContentLoaded',function(){
  var b=$('#dzBgBtn');if(!b)return;
  b.onclick=run;
  $('#dzBgTol').oninput=function(){if(!done)return;clearTimeout(timer);timer=setTimeout(run,260)};
  $('#dzBgInner').onchange=function(){if(done)run()};
  $('#dzBgUndo').onclick=function(){if(!orig)return;root.__dz.set(orig,URL.createObjectURL(orig));done=false;$('#dzBgUndo').hidden=true;$('#dzBgOpts').hidden=true;msg('رجعت الصورة الأصلية.')}
});
})(typeof window!=='undefined'?window:globalThis);

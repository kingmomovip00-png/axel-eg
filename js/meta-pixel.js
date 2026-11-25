/* AXEL Meta Pixel - browser events */
(function(w,d){
  if(w.fbq)return;
  var n=w.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};
  if(!w._fbq)w._fbq=n;n.push=n;n.loaded=true;n.version='2.0';n.queue=[];
  var t=d.createElement('script');t.async=true;t.src='https://connect.facebook.net/en_US/fbevents.js';
  var s=d.getElementsByTagName('script')[0];s.parentNode.insertBefore(t,s);
  n('init','1666203224961839');n('track','PageView');
  function eid(x){return x+'-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8)}
  function ck(k){var m=d.cookie.match('(?:^|; )'+k+'=([^;]*)');return m?decodeURIComponent(m[1]):''}
  function cap(name,params,id){try{fetch((w.AXEL_BACKEND_URL||'')+'/api/meta/event',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,body:JSON.stringify({event_name:name,event_id:id,url:location.href,fbp:ck('_fbp'),fbc:ck('_fbc'),order_id:params&&params.order_id,custom_data:params})}).catch(function(){})}catch(e){}}
  w.axelMeta={
    track:function(name,params,eventId){var id=eventId?String(eventId):eid(name);try{n('track',name,params||{},{eventID:id})}catch(e){}cap(name,params||{},id)},
    purchase:function(orderCode,value,items){
      if(!orderCode)return;
      var key='axelMetaPurchase:'+String(orderCode);
      try{if(localStorage.getItem(key))return;localStorage.setItem(key,'1')}catch(e){}
      var p={value:Number(value||0),currency:'EGP',order_id:String(orderCode),content_type:'product'};if(items&&items.length){p.content_ids=items.map(function(x){return String(x.productId)});p.contents=items.map(function(x){return{id:String(x.productId),quantity:Number(x.quantity||1)}});p.num_items=items.reduce(function(a,x){return a+Number(x.quantity||0)},0)}this.track('Purchase',p,'axel-'+String(orderCode));
    }
  };
})(window,document);

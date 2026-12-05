
'use strict';
/* Separate synthetic source records. Nothing here changes the existing Catalog totals. */
const ChannelData=(()=>{
 const configs=[
  {id:'red',name:'小红书',label:'内容与搜索',kind:'discovery',desc:'看笔记互动、收藏与站内搜索变化。'},
  {id:'tao',name:'淘宝',label:'货架与成交',kind:'trade',desc:'看商品详情、加购、订单及退款。'},
  {id:'jd',name:'京东',label:'货架与履约',kind:'trade',desc:'看成交质量、承诺时效及售后。'},
  {id:'crm',name:'企微／CRM',label:'触达与复购',kind:'retention',desc:'看活动触达、咨询、下单与成熟复购批次。'}
 ];
 const quant=(n)=>Math.max(0,Math.round(n));
 const rows=[], orders=[], refunds=[], cohorts=[], events=[];
 for(const [i,[sku]] of Catalog.skus.entries()){
  for(let day=1;day<=42;day++){
   const jit=((day*7+i*3)%11)-5, alert=day>=29&&day<=35, after=day>=36;
   const reading=i===3, listening=i===2, audio=i===0;
   const reach=quant(960-i*76+jit*15+(reading&&alert?370:reading&&after?310:0));
   const saves=quant(reach*(reading&&alert?.093:.056)+jit);
   const search=quant(89-i*4+jit*2+(reading&&alert?21:0));
   rows.push({source:'red',day,sku,reach,saves,search,click:quant(reach*.065),key:'RED-'+day+'-'+sku,topic:reading?'阅读理解怎么练':listening?'听力音频怎么领':audio?'同步训练怎么选':'日常英语练习'});
   for(const [j,source] of ['tao','jd'].entries()){
    const visitors=quant(205-i*9-j*27+jit*3+(reading&&alert?4:0));
    const carts=quant(visitors*(.23-j*.025)+jit/2);
    const cartPay=reading&&source==='tao'&&alert?.265:reading&&source==='tao'&&after?.405:.46-j*.035;
    const paid=quant(carts*cartPay+jit/3);
    const itemPrice=[59,39,69,55,29,45][i]+j*2;
    rows.push({source,day,sku,visitors,carts,paid,key:source.toUpperCase()+'-F-'+day+'-'+sku,lag:source==='jd'&&listening&&alert?2:0});
    for(let id=0;id<paid;id++){
     const key=source.toUpperCase()+'-O-'+day+'-'+sku+'-'+(id+1);
     const price=itemPrice-(source==='tao'&&reading&&day<29?8:source==='tao'&&reading&&after?8:0);
     orders.push({source,day,sku,key,price});
     const code=(id*11+day*13+i*7+j*9)%41;
     const elevated=reading&&source==='tao'&&alert || listening&&source==='jd'&&alert;
     if(code<(elevated?6:2)){
      const reason=source==='tao'&&reading&&alert?'优惠未达到预期':source==='jd'&&listening&&alert?'超出承诺送达时间':code%2?'选错规格':'个人原因';
      refunds.push({source,sku,day:day+1+(id+day)%5,payDay:day,key:key+'-R',order:key,amount:price,reason});
     }
    }
   }
   const sent=quant(550-i*37+jit*9+(reading&&alert?45:0)), clicks=quant(sent*(listening&&alert?.19:.12));
   const service=quant(14-i+jit+(listening&&alert?17:0));
   rows.push({source:'crm',day,sku,sent,clicks,service,paid:quant(clicks*(listening&&alert?.17:.25)),key:'CRM-'+day+'-'+sku,activity:listening?'音频领取提醒':reading?'阅读训练营回访':'已购家庭学习跟进'});
   if(day<=12){
    const size=quant(36-i*3+jit/2);
    const buyers=Array.from({length:size},(_,n)=>((n*7+day*3+i)%33<(listening?6:9)?3+(n*11+day+i)%28:null));
    cohorts.push({day,sku,size,buyers,key:'CRM-C-'+day+'-'+sku});
   }
  }
 }
 events.push(
  {source:'tao',sku:'SKU-315',day:29,type:'促销规则',title:'阅读理解分级册：店铺券从满 49 元改为满 69 元',note:'券满减面额仍为 8 元，单本价格未变。先核对这类订单的加购到支付与优惠咨询。',key:'TAO-E-29-READ'},
  {source:'tao',sku:'SKU-315',day:36,type:'复盘观察',title:'恢复原店铺券门槛',note:'观察样本保留，只有通过本轮人工复核才能查看。',key:'TAO-E-36-READ'},
  {source:'jd',sku:'SKU-209',day:29,type:'履约变更',title:'听力精练套装：部分订单发货预计延后 2 天',note:'和京东订单的售后原因一起核对。其他商品或平台不套用此记录。',key:'JD-E-29-LISTEN'},
  {source:'red',sku:'SKU-315',day:28,type:'内容发布',title:'发布「把阅读理解拆成三步」示范笔记',note:'对照站内搜索与收藏。笔记报告没有可用的淘宝或京东订单连接键。',key:'RED-E-28-READ'},
  {source:'crm',sku:'SKU-209',day:29,type:'服务触达',title:'发出听力精练套装音频领取提醒',note:'课程权益没变，提醒覆盖的是已购家庭。无法把提醒归作外部平台订单来源。',key:'CRM-E-29-LISTEN'}
 );
 return Object.freeze({configs,rows,orders,refunds,cohorts,events});
})();
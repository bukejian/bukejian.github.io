
/* One reproducible dataset drives every displayed metric. Money stored as integer yuan in this demo. */
const Catalog = (() => {
 const skus=[['SKU-042','英语同步训练套装'],['SKU-118','词汇闯关卡'],['SKU-209','听力精练套装'],['SKU-315','阅读理解分级册'],['SKU-427','语法口袋书'],['SKU-508','自然拼读练习包']];
 const chans=[['video','短视频投放'],['search','商城搜索'],['shop','店铺推荐']];
 const plans=Array.from({length:12},(_,i)=>({id:'P'+String(i+1).padStart(2,'0'), sku:skus[[0,0,1,2,3,4,5,1,2,3,4,5][i]][0],c:chans[[0,0,0,1,1,2,2,1,2,0,1,2][i]][0]}));
 const materials=plans.flatMap((p,i)=>Array.from({length:3},(_,j)=>({id:'M'+String(i*3+j+1).padStart(2,'0'),p:p.id,sku:p.sku,c:p.c,type:['口播 · 卖点版','实拍 · 使用演示','场景 · 体验版'][j],claims:i===0&&j===0?'包含进阶音频':'纸书附基础练习',j})));
 const dist=(total,ws)=>{const s=ws.reduce((a,b)=>a+b,0);const q=ws.map((v,i)=>({i,x:v*total/s}));let a=q.map(x=>Math.floor(x.x));let r=total-a.reduce((x,y)=>x+y,0);q.sort((x,y)=>(y.x%1)-(x.x%1)||x.i-y.i);for(let i=0;i<r;i++)a[q[i].i]++;return a};
 
 const sets={hist:[2600,7000,6950,18400],base:[3000,7000,8040,18760],alert:[6500,7600,5850,19107],watch:[5100,7880,5700,19700]};
 const days=[[1,'hist'],[8,'hist'],[15,'hist'],[22,'base'],[29,'alert'],[36,'watch']];
 const fact=[];
 days.forEach(([d,stage],week)=>{const [a,b,c,e]=sets[stage];
 const sp=dist(b,[16,9,12,10,11,7,8,8,6,7,6]), gm=dist(e,[19,7,11,11,9,7,9,8,6,8,5]);
 plans.forEach((p,i)=>{const mm=materials.filter(m=>m.p===p.id);const spend=dist(i?sp[i-1]:a,i?[5,3,2]:stage==='watch'?[0,6,4]:stage==='alert'?[7,2,1]:[5,3,2]);const gmv=dist(i?gm[i-1]:c,i?[5,3,2]:stage==='watch'?[0,6,4]:stage==='alert'?[2,5,3]:[5,3,2]);
 mm.forEach((m,j)=>{const w=Array.from({length:7},(_,k)=>14+((k*13+i*3+j*7+week*5)%8)-4);
 const money=dist(spend[j],w),sales=dist(gmv[j],w.map((x,k)=>x+(k+i+j)%5-2));
 w.forEach((_,k)=>{const day=d+k,views=money[k]?money[k]*37+((i+k)*13%21):0,clicks=Math.floor(views*(.025+(j*3+i)%9/300)),orders=Math.floor(sales[k]/(38+j*7));
 fact.push({...m,day,sp:money[k],gmv:sales[k],views,clicks,orders,version:p.sku==='SKU-042'&&day>=29?'V02':'V01',key:'AD-'+day+'-'+m.id,estimated:stage==='watch'&&k>=5});});});});});
 const tx=[];days.forEach(([d,stage])=>{const uv=dist(stage==='alert'?9820:stage==='watch'?10080:10000,[13,14,14,16,15,14,14]);const paid=dist(stage==='alert'?381:stage==='watch'?420:500,[13,14,14,16,15,14,14]);
 const weight=[10,7,9,5,4,4,6,8,5,2,3,9,9,5,6,3,3,3];
 for(let k=0;k<7;k++){const visit=dist(uv[k],weight),orders=dist(paid[k],stage==='alert'?[11,9,10,5,5,4,7,8,5,1,1,4,11,7,6,3,3,3]:weight);skus.forEach(([sku],i)=>chans.forEach(([c],j)=>{const index=i*3+j;const mix=(stage==='alert'||stage==='watch')&&sku==='SKU-209' ? 'V02':'V01';tx.push({day:d+k,sku,c,uv:visit[index],paid:orders[index],gmv:orders[index]*(39+i*6),version:mix,key:'TX-'+(d+k)+'-'+sku+'-'+c});}));}});
 const inventory=Array.from({length:42},(_,i)=>skus.map(([sku],j)=>({sku,day:i+1,units:sku==='SKU-118'&&i>=28?640+(34-i)*36:900+j*72+(41-i)*12,rate:sku==='SKU-118'?200:80+j*14,eta:sku==='SKU-118'?41:39+j%2,qty:sku==='SKU-118'?3000:700+j*60,key:'ST-'+(i+1)+'-'+sku}))).flat();
 const versions=[
 {id:'V042-01',sku:'SKU-042',version:'V01',day:1,benefit:'进阶音频 + 基础练习',note:'首批商品权益支持进阶音频。'},
 {id:'V042-02',sku:'SKU-042',version:'V02',day:29,benefit:'基础练习',note:'第 29 天替换落地版本，进阶音频不在权益列表。'},
 {id:'V209-01',sku:'SKU-209',version:'V01',day:1,benefit:'随书音频',note:'第一屏展示音频领取步骤。'},
 {id:'V209-02',sku:'SKU-209',version:'V02',day:29,benefit:'随书音频',note:'权益仍保留，新详情首屏没有领取说明。'}];
 const tickets=Array.from({length:42},(_,i)=>({sku:'SKU-209',day:i+1,kind:'音频领取咨询',count:i>=28&&i<35?12+(i%7):3+(i%4),key:'CS-'+(i+1)+'-209'}));
 const alerts=[
 {id:'roi',name:'投放回报下降',metric:'广告归因成交额 ÷ 花费',start:29,end:35,text:'核对花费增量、素材与商品版本',scope:'投放'},
 {id:'stock',name:'库存与到货间隔',metric:'可售量 ÷ 近 7 日日均销量',start:29,end:35,text:'SKU-118 · 下批到货预计第 41 天',scope:'库存'},
 {id:'cvr',name:'进店平稳，支付转化下降',metric:'去重支付访客 ÷ 去重访客',start:29,end:35,text:'对照访客、详情版本及咨询变化',scope:'转化'}];
 return {skus,chans,plans,materials,fact,tx,inventory,versions,tickets,alerts};
})();
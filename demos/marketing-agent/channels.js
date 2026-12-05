
'use strict';
const X=ChannelData;
const xs=()=>S.cross||=( {source:'all',sku:'SKU-315',start:29,end:35,step:'inspect',saved:[],openId:null,point:null,run:null,origin:'home'} );
const xSource=id=>X.configs.find(s=>s.id===id);
const xDate=(a,z)=>rangeName(a,z);
const xProd=id=>name(D.skus,id);
const xPrior=(a,z)=>[Math.max(1,a-(z-a+1)),a-1];
const xMoney=n=>n==null?'未成熟':money(n);
const xRate=(a,b)=>b?N(a/b*100,1)+'%':'无有效分母';
const xMetric=(r,key)=>Number.isFinite(r[key])?r[key]:null;
const xFirst={red:'reach',tao:'paid',jd:'paid',crm:'paid'};
const xRow=(source,sku,a,z)=>X.rows.filter(r=>r.source===source&&r.sku===sku&&between(r,a,z));
function xStats(source,sku,a,z,asOf=35){
 const rows=xRow(source,sku,a,z);
 if(!rows.length)return null;
 if(source==='red')return {reach:sum(rows,'reach'),saves:sum(rows,'saves'),search:sum(rows,'search'),click:sum(rows,'click'),rows};
 if(source==='crm')return {sent:sum(rows,'sent'),clicks:sum(rows,'clicks'),service:sum(rows,'service'),paid:sum(rows,'paid'),rows};
 const ord=X.orders.filter(r=>r.source===source&&r.sku===sku&&between(r,a,z));
 // Compare cohorts at identical 5-day age. Recent order batches stay pending instead of counting as zero.
 const mature=ord.filter(o=>o.day+5<=asOf), ready=new Set(mature.map(x=>x.key));
 const returns=[...new Map(X.refunds.filter(r=>ready.has(r.order)&&r.day<=Math.min(asOf,r.payDay+5)).map(r=>[r.key,r])).values()];
 return {visitors:sum(rows,'visitors'),carts:sum(rows,'carts'),paid:ord.length,gross:sum(ord,'price'),
  mature:mature.length,refund:returns.length,net:mature.length?sum(mature,'price')-sum(returns,'amount'):null,returns,rows};
}
const xKeyLabels={
 red:{reach:'笔记曝光',saves:'收藏量',search:'站内搜索量',click:'笔记点击'},
 tao:{paid:'支付订单',visitors:'详情访客',carts:'加购人数',gross:'支付金额'},
 jd:{paid:'支付订单',visitors:'详情访客',carts:'加购人数',gross:'支付金额'},
 crm:{sent:'触达人数次',clicks:'活动点击',service:'服务咨询',paid:'活动内首购'}
};
const xTrend={red:['saves','search'],tao:['visitors','carts','paid'],jd:['visitors','carts','paid'],crm:['clicks','service','paid']};
const xCaseLabel={'SKU-315':'阅读理解分级册 · 优惠与渠道','SKU-209':'听力精练套装 · 履约与服务'};
const xEsc=x=>html(x);
function xCohort(sku,asOf){
 const rows=X.cohorts.filter(x=>x.sku===sku);
 const agg=(a,z)=>{
  const cohort=rows.filter(r=>r.day>=a&&r.day<=z), matured=cohort.filter(r=>r.day+30<=asOf);
  return {days:matured.length,size:sum(matured,'size'),repeat:matured.reduce((v,c)=>v+c.buyers.filter(d=>d!=null&&d<=30).length,0),unfinished:cohort.length-matured.length};
 };
 return [{period:'第 1 至 6 天入组',...agg(1,6)},{period:'第 7 至 12 天入组',...agg(7,12)}];
}
const xScope=()=>{const {sku,source,start,end}=xs();return {sku,source,start,end};};
const xDelta=(a,b,key)=>Number.isFinite(a?.[key])&&Number.isFinite(b?.[key])?a[key]-b[key]:null;
function xEvaluate(sc){
 const {sku,start:a,end:z}=sc, [u,v]=xPrior(a,z);
 const slots=Object.fromEntries(X.configs.map(s=>[s.id,[xStats(s.id,sku,a,z),xStats(s.id,sku,u,v)]]));
 const trade=(id)=>{const [c,p]=slots[id];return {c,p, pp:c?.carts&&p?.carts?(c.paid/c.carts-p.paid/p.carts)*100:null, diff:xDelta(c,p,'paid')};};
 const tao=trade('tao'), jd=trade('jd'), [red,redPre]=slots.red, [crm,crmPre]=slots.crm;
 const ev=X.events.filter(r=>r.sku===sku&&r.day>=Math.max(1,a-1)&&r.day<=z&&r.day<=35);
 const validWindow=a===29&&z===35;
 const coupon=validWindow&&tao.pp!==null&&tao.pp<=-8&&tao.c.carts>=40&&tao.p.carts>=40&&ev.some(e=>e.source==='tao'&&e.type==='促销规则');
 const delays=jd.c?.returns.filter(r=>r.reason.includes('时'))??[];
 const logistics=validWindow&&jd.c?.mature>=25&&delays.length>=2&&ev.some(e=>e.source==='jd'&&e.type==='履约变更');
 const links=[
  {id:'red',title:'小红书 · 核对内容与需求',body:red&&redPre?'站内搜索 '+N(redPre.search)+' → '+N(red.search)+'，收藏 '+N(redPre.saves)+' → '+N(red.saves)+'。只用于对照需求，笔记报告没有外部订单键。':'缺少可比前期。内容与其他平台的订单无法逐笔关联。'},
  {id:'tao',title:'淘宝 · 加购到支付',body:tao.c&&tao.p?'加购到支付从 '+xRate(tao.p.paid,tao.p.carts)+' 到 '+xRate(tao.c.paid,tao.c.carts)+'；'+(coupon?'同期开启了更高的优惠门槛，优先核对券的适用订单。':'当前范围没有足够的券规则和下滑证据。'):'此范围缺少可比前期。'},
  {id:'jd',title:'京东 · 退款与履约',body:jd.c?N(jd.c.mature)+' 笔订单已过 5 天观察期，其中 '+N(delays.length)+' 笔退款记录指向发货或送达时效。'+(logistics?'同期有履约变更记录，建议核对交付。':'当前没有足够的匹配记录支持履约异常。'):'没有可用订单。'},
  {id:'crm',title:'企微／CRM · 核对服务与复购',body:crm&&crmPre?'服务咨询 '+N(crmPre.service)+' → '+N(crm.service)+'；触达和咨询只反映自有样本，30 天复购按成熟批次另算。':'没有可比的 CRM 前期，不能判断变化。'}
 ];
 const title=coupon?'优先核查淘宝优惠券门槛':logistics?'优先核查京东履约与退款':'证据不足，保留异常线索';
 const note=coupon?'淘宝在加购后流失，京东是同期对照，小红书和企微只补充需求、服务线索。可以复核券规则，不能把全部下滑归给优惠。':
  logistics?'有发货时效变更和直接的售后原因，可以先核对受影响订单。企微音频咨询属于另一类服务，不能归到京东履约。':'当前范围没有同时出现足量样本、明确业务变更和一致的结果。保留记录，补齐近一周的规则或履约证据再议。';
 const watchSource=coupon?'tao':logistics?'jd':null;
 return {scope:{...sc},title,note,links,events:ev,watchSource,eligible:!!watchSource};
}
function xEscapeNote(source){
 if(source==='red')return '搜索和笔记互动属于小红书样本，没有淘宝或京东订单关联。';
 if(source==='crm')return '活动触达可重复；复购按不同入组批次单独统计，不跨平台拼接用户。';
 return '退款按支付批次计算；订单满 5 天才进入净收入、退款率的比较。';
}
function xHeaderButtons(){
 const {sku,start,end}=xs();
 const options=D.skus.map(([id,label])=>'<option value="'+id+'"'+(id===sku?' selected':'')+'>'+xEsc(label)+'</option>').join('');
 const periods=[[29,35,'异常期'],[22,28,'异常前一周'],[15,28,'前两周'],[1,35,'截至异常期']];
 if(!periods.some(([a,z])=>a===start&&z===end))periods.push([start,end,xDate(start,end)]);
 return '<div class="cross-filters"><label>分析商品<select id="cross-sku">'+options+'</select></label><label>分析区间<select id="cross-period">'+periods.map(([a,z,t])=>'<option value="'+a+':'+z+'"'+(a===start&&z===end?' selected':'')+'>'+t+'</option>').join('')+'</select></label></div>';
}
function xReadTradePair(sku,a,z){
 const [u,v]=xPrior(a,z);
 return '<div class="cross-compare">'+['tao','jd'].map(id=>{
  const n=xStats(id,sku,a,z),p=xStats(id,sku,u,v);
  return '<div class="cross-compare-cell"><span>'+xSource(id).name+' · 加购到支付</span><strong>'+xRate(n?.paid,n?.carts)+'</strong><small>前期 '+(p?xRate(p.paid,p.carts):'无可比样本')+' · 支付 '+N(n?.paid??0)+' 笔</small></div>';
 }).join('')+'</div>';
}
function xOverview(s){
 const [u,v]=xPrior(s.start,s.end);
 return '<div class="cross-source-grid">'+X.configs.map(x=>{
  const cur=xStats(x.id,s.sku,s.start,s.end), p=xStats(x.id,s.sku,u,v), key=xFirst[x.id], delta=xDelta(cur,p,key);
  return '<button class="cross-source-card" '+attrs('crossSource',x.id)+'><span class="cross-card-index '+x.id+'">'+xEsc(x.label)+'</span><strong>'+xEsc(x.name)+'</strong><span class="cross-big">'+N(xMetric(cur,key))+'</span><small>'+xKeyLabels[x.id][key]+' · '+(delta==null?'无可比前期':diff(delta,0)+' 对比前期')+'</small><span class="cross-card-hint">'+xEsc(x.desc)+' '+icon('arrow')+'</span></button>';
 }).join('')+'</div>'+panel('同款商品对照','两个货架平台独立统计，仅比较同一商品和时间内的表现。',xReadTradePair(s.sku,s.start,s.end),'','cross-detail');
}
function xSpark(source,sku,a,z){
 const r=xRow(source,sku,a,z), series=xTrend[source], W=600,H=190,L=41, R=573,Y=21, B=150, colors=['#197b6d','#6d87a2','#a77336'];
 const max=Math.max(1,...r.flatMap(t=>series.map(k=>t[k])));
 const hi=Math.ceil(max/10)*10, xx=i=>r.length===1?(L+R)/2:L+i*(R-L)/(r.length-1), yy=n=>B-(B-Y)*n/hi;
 const selected=r.find(t=>t.day===xs().point)||r.at(-1);
 const grid=[0,.5,1].map(t=>'<line x1="'+L+'" x2="'+R+'" y1="'+yy(t*hi)+'" y2="'+yy(t*hi)+'" stroke="#b8cfc7" stroke-dasharray="3 5"/><text x="34" y="'+(yy(t*hi)+4)+'" text-anchor="end">'+Math.round(t*hi)+'</text>').join('');
 const paths=series.map((k,j)=>'<polyline fill="none" stroke="'+colors[j]+'" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="'+r.map((t,i)=>xx(i)+','+yy(t[k])).join(' ')+'"/>'+r.map((t,i)=>r.length<=12||t===selected?'<circle cx="'+xx(i)+'" cy="'+yy(t[k])+'" r="'+(t===selected?4.5:2.4)+'" fill="'+colors[j]+'"/>':'').join('')).join('');
 const n=r.length;const ticks=r.map((t,i)=>(i===0||i===n-1||n<=9||i===Math.floor(n/2))?'<text x="'+xx(i)+'" y="177" text-anchor="middle">'+t.day+'</text>':'').join('');
 const legend='<div class="cross-legend">'+series.map((k,j)=>'<span><i style="--accent-trend:'+colors[j]+'"></i>'+xKeyLabels[source][k]+'</span>').join('')+'</div>';
 return legend+'<svg class="cross-chart" role="img" aria-label="'+xEsc(xSource(source).name)+'日趋势" viewBox="0 0 '+W+' '+H+'">'+grid+paths+ticks+'</svg>'+
 '<div class="cross-spot"><label>查看当日<select id="cross-point">'+r.map(t=>'<option value="'+t.day+'"'+(t.day===selected?.day?' selected':'')+'>'+day(t.day)+'</option>').join('')+'</select></label><span>'+series.map(k=>xKeyLabels[source][k]+' '+N(selected?.[k])).join(' · ')+'</span></div>';
}
function xFunnel(now,prev){
 const stages=[['visitors','详情访客'],['carts','加购人数'],['paid','支付订单']], cap=Math.max(1,now.visitors,prev?.visitors||0);
 const bar=(r,k,cl)=>r?'<span class="xbar '+cl+'"><i style="--width:'+Math.max(0,r[k]/cap*100)+'%"></i><b>'+N(r[k])+'</b></span>':'';
 return '<div class="cross-funnel"><div class="cross-legend"><span><i style="--accent-trend:#b4cbc6"></i>前期</span><span><i style="--accent-trend:#318777"></i>本期</span></div>'+
  stages.map(([k,t])=>'<div class="cross-funnel-row"><strong>'+t+'</strong><div>'+bar(prev,k,'before')+bar(now,k,'now')+'</div></div>').join('')+
  (!prev?'<p class="notice">没有可比前期，显示本期的各环节数值。</p>':'')+'</div>';
}
function xSourceDetail(s){
 const [u,v]=xPrior(s.start,s.end), id=s.source, item=xSource(id), a=xStats(id,s.sku,s.start,s.end), p=xStats(id,s.sku,u,v);
 if(!item||!a)return '<p class="notice">这个范围没有可用来源记录。</p>';
 const cards=Object.entries(xKeyLabels[id]).map(([key,label])=>'<div class="cross-kpi"><span>'+label+'</span><strong>'+(key==='gross'?money(a[key]):N(a[key]))+'</strong><small>'+ (p?(key==='gross'?amount(a[key]-p[key]):diff(a[key]-p[key],0))+' 对比前期':'没有可比前期')+'</small></div>').join('');
 let sub='';
 if(item.kind==='trade'){
  const reasons=Object.entries(a.returns.reduce((m,r)=>(m[r.reason]=(m[r.reason]||0)+1,m),{})).sort((a,b)=>b[1]-a[1]);
  sub=panel('支付漏斗与售后','支付按订单计，加购到支付为同范围汇总比值。',xFunnel(a,p)+xReadTradePair(s.sku,s.start,s.end)+
   '<div class="cross-outcome"><div><strong>满 5 天订单 '+N(a.mature)+'</strong><span>退款率 '+(a.mature?xRate(a.refund,a.mature):'尚未成熟')+' · 净支付 '+xMoney(a.net)+'</span></div><div><strong>仍在观察 '+N(a.paid-a.mature)+'</strong><span>'+(reasons.length?xEsc(reasons.map(([t,n])=>t+' '+n+' 笔').join(' · ')):'成熟样本无退款记录')+'</span></div></div>','','cross-detail');
 }else if(item.kind==='retention'){
  const cohort=xCohort(s.sku,35);
  sub=panel('30 天复购批次','只统计够 30 天的入组家庭；批次覆盖独立于上方活动区间。','<div class="cross-compare">'+cohort.map(c=>'<div class="cross-compare-cell"><span>'+c.period+'</span><strong>'+(c.size?xRate(c.repeat,c.size):'尚未成熟')+'</strong><small>'+N(c.repeat)+' / '+N(c.size)+' 成熟家庭'+(c.unfinished?' · '+c.unfinished+' 天批次仍在观察':'')+'</small></div>').join('')+'</div>','','cross-detail');
 }
 const ev=X.events.filter(e=>e.source===id&&e.sku===s.sku&&e.day>=s.start-1&&e.day<=s.end&&e.day<=35);
 return '<div class="cross-kpis">'+cards+'</div>'+panel(item.name+' · '+item.label+'走势',xEscapeNote(id),xSpark(id,s.sku,s.start,s.end),'','cross-detail')+sub+
  panel('可核对的变更与依据','来源日表、场次和订单各自保留原始记录。','<div class="details">'+(ev.length?ev.map(e=>proof(e.key,e.title,day(e.day)+' · '+e.note)).join(''):'<p class="notice">这个时间和商品没有匹配的变更记录。可以查看下方的来源日表。</p>')+
  '<details class="cross-source-proof"><summary>查看来源日表 · '+a.rows.length+' 天</summary><p>'+xEsc(item.name+' · '+xProd(s.sku))+'</p><div class="table-wrap"><table><thead><tr><th>日期</th>'+xTrend[id].map(k=>'<th>'+xKeyLabels[id][k]+'</th>').join('')+'</tr></thead><tbody>'+a.rows.map(r=>'<tr><td>'+day(r.day)+'</td>'+xTrend[id].map(k=>'<td>'+N(r[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details>'+'</div>','','cross-detail');
}
function xProofs(r){
 return '<div class="details cross-proof-list">'+r.links.map(l=>{
  const scope=r.scope,[u,v]=xPrior(scope.start,scope.end), c=xStats(l.id,scope.sku,scope.start,scope.end), p=xStats(l.id,scope.sku,u,v);
  const event=r.events.filter(e=>e.source===l.id);
  const ids=[...event.map(e=>e.key),...(c?.rows||[]).slice(0,2).map(e=>e.key),...(p?.rows||[]).slice(0,1).map(e=>e.key),...(c?.returns||[]).slice(0,4).map(e=>e.key)];
  return proof(ids.join(' / '),xEsc(l.title),xEsc(l.body)+(event.length?' '+xEsc(event.map(e=>e.title).join('；')):''),xEsc(xEscapeNote(l.id)));
 }).join('')+'</div>';
}
function xRunPanel(){
 const s=xs(), r=s.run;
 if(!r||s.collapsed)return '';
 const scope=xProd(r.scope.sku)+' · '+xDate(r.scope.start,r.scope.end), status=({inspect:'调查结果',review:'人工审核',approved:'已批准核查',rejected:'已记录，未采取动作',more:'待补查',watch:'7 天经营回看'})[s.step];
 if(s.step==='watch'&&r.review==='approved'&&r.result.eligible){
  const id=r.result.watchSource, label=xSource(id).name;
  const periods=[[22,28,'异常前'],[29,35,'调查期'],[36,42,'观察期']];
  const groups=periods.map(([a,z,name])=>{const t=xStats(id,r.scope.sku,a,z,42);return {name,t};});
  return '<section id="cross-result" tabindex="-1">'+panel('7 天经营回看',scope+' · '+label,'<div class="cross-compare cross-watch">'+groups.map(({name,t})=>'<div class="cross-compare-cell"><span>'+name+'</span><strong>'+N(t.paid)+' 笔支付</strong><small>加购到支付 '+xRate(t.paid,t.carts)+'</small><small>成熟退款 '+t.refund+' / '+t.mature+' 笔'+(t.paid>t.mature?'，部分订单待成熟':'')+'</small></div>').join('')+'</div><p class="notice">本轮已批准的是模拟跟进。观察数据用于复盘，不能单凭前后对比认定跟进造成改善。</p><div class="buttons">'+b('回到结果','crossResult','','plain')+b('查看调查记录','history','','plain')+'</div>','','cross-detail')+'</section>';
 }
 const review=s.step==='review';
 const actionText=r.result.watchSource==='tao'?'复核淘宝店铺券门槛与受影响订单':r.result.watchSource==='jd'?'复核京东发货时效与退款订单':'核对缺失的规则、售后和样本';
 const actions=review?
  '<p class="notice">拟跟进：'+actionText+'。'+(!r.result.eligible?'当前证据不足，只有退回或结束本轮。':'此操作只保存人工决定。')+'</p><div class="buttons">'+
  (r.result.eligible?b('批准模拟跟进','crossDecision','approved','primary'):'')+b('退回补查','crossDecision','more','plain')+b('结束，不处理','crossDecision','rejected','plain')+b('返回调查结果','crossResult','','plain')+'</div>':
  s.step==='approved'?'<div class="buttons">'+b('查看 7 天回看','crossWatch','','primary')+b('再调查一次','crossRedo','','plain')+'</div>':
  s.step==='rejected'?'<div class="buttons">'+b('再调查一次','crossRedo','','plain')+'</div>':
  s.step==='more'?'<p class="notice">补查不会另起一轮。可展开来源，核对缺的券规则或售后记录。</p><div class="buttons">'+b('重新核对证据','crossSupplement','','primary')+'</div>':
  '<div class="buttons">'+b('提交人工审核','crossReview','','primary')+b('收起调查','crossHide','','plain')+'</div>';
 return '<section id="cross-result" class="surface diagnosis cross-run" tabindex="-1"><div class="diagnosis-top"><div><p class="diagnosis-tag">Agent 查证 · '+status+'</p><h2>'+xEsc(r.result.title)+'</h2><p>'+xEsc(scope)+'</p></div></div><p class="diagnosis-lead">'+xEsc(r.result.note)+'</p>'+xProofs(r.result)+(r.followup?'<details class="flow-scope" open><summary>补查结果</summary><p>'+xEsc(r.followup)+'</p></details>':'')+actions+b('在调查工作台打开证据图','crossGraph','','plain')+'</section>';
}
function xHistory(){
 const s=xs(), all=[...(s.run&&['inspect','review','more'].includes(s.step)?[{...s.run,phase:s.step}]:[]),...(Array.isArray(s.saved)?s.saved:[])];
 if(!all.length)return '';
 return panel('多源渠道调查','每次审核保留当时的商品、日期、依据和决定。','<div class="history-rows">'+all.map(r=>'<div><div><strong>'+xEsc(xProd(r.scope.sku))+'</strong><p>'+xEsc(r.result.title)+' · '+xDate(r.scope.start,r.scope.end)+' · '+({approved:'已批准模拟跟进',rejected:'已结束',more:'待补查',review:'待审核',inspect:'调查结果'})[r.review||r.phase]+'</p></div><div class="buttons">'+b('打开渠道调查','crossOpen',r.id,'plain')+'</div></div>').join('')+'</div>','','cross-detail');
}
function xWorkspace(){
 const s=xs(), source=xSource(s.source);
 const nav=[{id:'all',name:'渠道总览'},...X.configs].map(x=>b(x.name,'crossSource',x.id,'cross-tab','aria-pressed="'+(x.id===s.source)+'"')).join('');
 return '<div class="cross-work">'+crumb('多源渠道')+
  '<div class="cross-hero"><div class="cross-herocopy"><p class="diagnosis-tag"><span></span> 多源经营诊断 · 演示数据</p><h1>渠道对照</h1><p>把种草、货架成交和私域分开看，按同一商品和时间核对变化。原经营罗盘的统计不受影响。</p></div>'+xHeaderButtons()+'</div>'+
  '<nav class="cross-tabs" aria-label="数据来源">'+nav+'</nav>'+
  '<section class="cross-launch"><div><p class="diagnosis-tag">跨源调查</p><h2>这次异常，下一步该查哪里？</h2><p>以「'+xEsc(xProd(s.sku))+'」为范围，核对四个来源、变更记录及反证。'+(source?'当前查看的是'+source.name+'，调查会保留其余来源作对照。':'')+'</p></div>'+(s.run&&s.collapsed?b('继续本轮调查','crossShow','','primary')+b('重新调查','crossStart','','plain'):b(s.run?'按当前范围重新调查':'开始多源调查','crossStart','','primary'))+'</section>'+
  (s.source==='all'?xOverview(s):xSourceDetail(s))+
  xRunPanel()+'</div>';
}
function xEntry(v){
 const context=v==='cvr'?'结合商品和区间，查小红书需求、两家货架漏斗和私域服务。':v==='roi'?'用独立的订单、退款和渠道线索核对投放判断。':'小红书、淘宝、京东、企微／CRM · 看四个来源怎样相互印证';
 return '<section class="cross-entry" aria-label="多源渠道"><div><p class="diagnosis-tag"><span></span> 渠道对照</p><h2>多源渠道</h2><p>'+context+'</p></div>'+b('查看多源渠道 '+icon('arrow'),'crossEnter',v,'plain')+'</section>';
}
const xOldHome=home, xOldCvr=conversionView, xOldRoi=roiView, xOldHistory=historyView;
home=()=>xOldHome().replace('<section class="panel pad gel-table">',xEntry('home')+'<section class="panel pad gel-table">');
conversionView=()=>xOldCvr().replace('<section class="surface diagnosis"',xEntry('cvr')+'<section class="surface diagnosis"');
roiView=()=>xOldRoi()+xEntry('roi');
historyView=()=>xOldHistory()+xHistory();
const xDraw=draw, xAct=act;
draw=function(){
 if(S.view!=='channels'){xDraw();return;}
 const el=document.activeElement, id=el?.id, action=el?.dataset?.action, val=el?.dataset?.val;
 saveSession();root.dataset.screen='channels';root.innerHTML=xWorkspace();restoreDOM();
 document.querySelector('.mobile-filter').hidden=true;document.querySelectorAll('.shell nav [aria-current]').forEach(el=>el.removeAttribute('aria-current'));
 if(S.jump==='top'){S.jump=null;scrollTo(0,0);root.focus({preventScroll:true});return;}
 if(id)document.getElementById(id)?.focus({preventScroll:true});
 else if(action)[...root.querySelectorAll('[data-action]')].find(e=>e.dataset.action===action&&e.dataset.val===val)?.focus({preventScroll:true});
};
function xReveal(){draw();requestAnimationFrame(()=>{const r=document.querySelector('#cross-result');r?.focus({preventScroll:true});r?.scrollIntoView({block:'start'});});}
act=function(k,v=''){
 if(!k.startsWith('cross')){
  if(k==='freshConfirm'&&S.freshPrompt&&S.cross){
   const s=xs();
   if(s.run&&!s.run.review)s.saved=[{...s.run,phase:s.step},...s.saved.filter(x=>x.id!==s.run.id)];
   Object.assign(s,{source:'all',sku:'SKU-315',start:29,end:35,run:null,step:'inspect',point:null,collapsed:false});
  }
  return xAct(k,v);
 }
 const s=xs();
 switch(k){
  case 'crossEnter':{
   if(!['home','cvr','roi'].includes(S.view))return;
   s.origin=S.view;
   if(D.skus.some(([id])=>id===S.sku)&&S.sku!==s.sku){s.sku=S.sku;s.point=null;}
   s.start=S.start;s.end=Math.min(35,S.end);if(s.start>s.end){s.start=29;s.end=35;}
   S.view='channels';S.showFilters=false;S.jump='top';draw();return;}
  case 'crossSource':if(S.view==='channels'&&(v==='all'||xSource(v))){s.source=v;s.point=null;draw();}return;
  case 'crossStart':
   if(S.view!=='channels')return;
   if(s.run&&!s.run.review&&['review','more','inspect'].includes(s.step)){
    const old={...s.run,phase:s.step};s.saved=[old,...s.saved.filter(x=>x.id!==old.id)];
   }
   {const scope=xScope();s.run={id:'channel-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6),scope,result:xEvaluate(scope),createdAt:new Date().toISOString()};s.step='inspect';s.collapsed=false;xReveal();}return;
  case 'crossHide':s.collapsed=true;draw();return;
  case 'crossShow':s.collapsed=false;xReveal();return;
  case 'crossReview':if(s.run&&!s.run.review&&s.step==='inspect'){s.step='review';xReveal();}return;
  case 'crossResult':
   if(s.run){s.step=s.run.review||'inspect';xReveal();}return;
  case 'crossDecision':
   if(s.step!=='review'||!s.run||s.run.review)return;
   if(v==='more'){s.step='more';xReveal();return;}
   if(!['approved','rejected'].includes(v)||v==='approved'&&!s.run.result.eligible)return;
   s.run={...s.run,review:v,reviewedAt:new Date().toISOString()};
   s.saved=[s.run,...s.saved.filter(x=>x.id!==s.run.id)];s.step=v;xReveal();return;
  case 'crossSupplement':
   if(s.step==='more'&&s.run&&!s.run.review){
    const r=s.run, sc=r.scope,[u,z]=xPrior(sc.start,sc.end), curT=xStats('tao',sc.sku,sc.start,sc.end), curJ=xStats('jd',sc.sku,sc.start,sc.end);
    const preT=xStats('tao',sc.sku,u,z), preJ=xStats('jd',sc.sku,u,z);
    r.followup=preT&&preJ?'同款补查：淘宝加购到支付 '+xRate(preT.paid,preT.carts)+' → '+xRate(curT.paid,curT.carts)+'，京东 '+xRate(preJ.paid,preJ.carts)+' → '+xRate(curJ.paid,curJ.carts)+'。'+
     '按 5 天口径仍在观察的订单分别为 '+N(curT.paid-curT.mature)+' 笔和 '+N(curJ.paid-curJ.mature)+' 笔，暂不纳入退款比较。':'没有匹配的前期。仍缺同款对照，不能补出归因结论。';
    s.step='inspect';xReveal();
   }return;
  case 'crossWatch':
   if(s.run?.review==='approved'&&s.run.result.eligible){s.step='watch';xReveal();}return;
  case 'crossRedo':
   if(s.run){Object.assign(s,s.run.scope);s.run=null;s.step='inspect';S.jump='top';draw();}return;
  case 'crossOpen':{
   const r=s.run?.id===v?s.run:s.saved.find(x=>x.id===v);if(!r)return;
   if(s.run&&s.run.id!==r.id&&!s.run.review)s.saved=[{...s.run,phase:s.step},...s.saved.filter(x=>x.id!==s.run.id)];
   s.run=r;s.collapsed=false;s.step=r.review||r.phase||'inspect';Object.assign(s,r.scope);S.view='channels';xReveal();return;}
  default:return;
 }
};
document.addEventListener('change',e=>{
 const id=e.target.id, value=e.target.value;if(S.view!=='channels')return;
 const s=xs();
 if(id==='cross-sku'&&D.skus.some(([id])=>id===value)){s.sku=value;s.point=null;draw();}
 if(id==='cross-period'&&/^\d+:\d+$/.test(value)){
  const [lo,hi]=value.split(':').map(Number);if(lo>=1&&hi<=35&&lo<=hi){s.start=lo;s.end=hi;s.point=null;draw();}
 }
 if(id==='cross-point'){s.point=+value;draw();}
});
if(S.cross&&!Array.isArray(S.cross.saved))S.cross.saved=[];
if(S.view==='channels'||S.view==='home'||S.view==='roi'||S.view==='cvr'||S.view==='history')draw();
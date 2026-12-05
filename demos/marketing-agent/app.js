
'use strict';
const D=Catalog, root=document.querySelector('#app');
const seed={view:'home',start:29,end:35,c:'all',sku:'all',plan:null,material:null,case:null,side:null,progress:0,path:null,runPlan:null,decision:null,review:false,sort:'sp',survey:'sku',showPlans:false};
const S={...seed,records:[],drafts:[],mode:'normal',jump:null};
const N=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'无法计算';
const money=n=>Number.isFinite(n)?'¥'+N(n):'无法计算';
const diff=(n,d=1)=>Number.isFinite(n)?(n>=0?'+':'−')+N(Math.abs(n),d):'无法计算';
const pct=(n,d=1)=>Number.isFinite(n)?diff(n,d)+'%':'无法计算';
const ratio=(a,b)=>b>0?a/b:NaN, change=(a,b)=>b>0?(a/b-1)*100:NaN;
const day=n=>'第 '+n+' 天';
const rangeName=(a,z)=>a===z?day(a):'第 '+a+' 至 '+z+' 天';
const phaseName=(a,z)=>({'29:35':'异常期','22:28':'异常前一周','15:28':'前两周','1:35':'截至异常期','36:42':'处置后观察期'}[a+':'+z]||rangeName(a,z));
const lot=id=>{const p=D.plans.find(x=>x.id===id);return !p?'全部适用计划':name(D.skus,p.sku)+' · '+name(D.chans,p.c)+(id==='P01'?' · 主要增投组':id==='P02'?' · 对照':'');};
const asset=id=>{const m=D.materials.find(x=>x.id===id);return m?m.type.split(' · ')[0]+'：'+m.claims:'未锁定单条素材';};
const edition=(sku,ver)=>{const v=D.versions.find(x=>x.sku===sku&&x.version===ver);return v?(sku==='SKU-209'?(ver==='V02'?'音频仍可领取，首屏无领取说明':'首屏含音频领取说明'):'含'+v.benefit):(ver==='V01'?'初始商品版本（无权益明细）':ver==='V02'?'更新后版本（无权益明细）':'无适用版本记录');};
const name=(arr,id)=>arr.find(x=>x[0]===id)?.[1]||'全部';
const bad=key=>D.alerts.find(a=>a.id===key);
const sum=(arr,f)=>arr.reduce((a,b)=>a+b[f],0);
const attrs=(k,v)=>'data-action="'+k+'" data-val="'+v+'"';
const svgctl=(k,v,label)=>attrs(k,v)+' role="button" tabindex="0" aria-label="'+label+'"';
const b=(title,k,v='',cl='',extra='')=>'<button '+attrs(k,v)+' class="'+cl+'" '+extra+'>'+title+'</button>';
const fmatch=(x,c=S.c,sku=S.sku)=>(c==='all'||x.c===c)&&(sku==='all'||x.sku===sku);
const between=(x,a,z)=>x.day>=a&&x.day<=z;
const ads=(a,z,c=S.c,sku=S.sku)=>D.fact.filter(x=>fmatch(x,c,sku)&&between(x,a,z));
const tx=(a,z,c=S.c,sku=S.sku)=>D.tx.filter(x=>fmatch(x,c,sku)&&between(x,a,z));
const metrics=(a,z)=>{const r=ads(a,z),t=tx(a,z),sp=sum(r,'sp'),gmv=sum(r,'gmv'),uv=sum(t,'uv'),paid=sum(t,'paid');return {sp,gmv,roi:ratio(gmv,sp),uv,paid,cvr:ratio(paid,uv),est:r.some(x=>x.estimated)}};
const bounds=()=>[Math.max(1,S.start-(S.end-S.start+1)),S.start-1];
const compare=()=>[metrics(S.start,S.end),metrics(...bounds())];
const alertsIn=()=>D.alerts.filter(x=>x.start<=S.end&&x.end>=S.start&&(x.id==='stock'?S.sku==='all'||S.sku==='SKU-118':x.id==='cvr'?S.sku==='all'||D.tx.some(r=>r.sku===S.sku&&r.day===35&&fmatch(r)):true));
function params(){return ['<label><span>分析区间</span><select aria-label="分析区间" id="period"><option value="29:35">异常期</option><option value="22:28">异常前一周</option><option value="15:28">历史 · 第 15 至 28 天</option><option value="1:35">截至异常期</option><option value="36:42" '+(canWatch()?'':'disabled')+'>'+(canWatch()?'观察期 · 第 36 至 42 天':'观察期 · 等待批准')+'</option>'+(!['29:35','22:28','15:28','1:35','36:42'].includes(S.start+':'+S.end)?'<option value="'+S.start+':'+S.end+'">'+rangeName(S.start,S.end)+'</option>':'')+'</select></label>',...[[D.chans,'channel','渠道'],[D.skus,'sku','商品']].map(([arr,id,label])=>'<label><span>'+label+'</span><select aria-label="'+label+'" id="'+id+'"><option value="all">全部'+label+'</option>'+arr.map(([k,n])=>'<option value="'+k+'">'+n+'</option>').join('')+'</select></label>'),b('重置筛选','reset','','plain')].join('')}
function panel(t,s,c,tag='',cl=''){return '<section class="panel pad '+cl+'"><div class="head"><div><h2>'+t+'</h2>'+(s?'<p>'+s+'</p>':'')+'</div>'+tag+'</div>'+c+'</section>'}
function hero(title,sub,kicker='01 / OPERATING MONITOR',f=true){return '<div class="hero"><div><div class="eyebrow">'+kicker+'</div><h1>'+title+'</h1><p>'+sub+'</p></div>'+(f?'<div class="filters">'+params()+'</div>':'')+'</div>'}
function kpis(){const [x,y]=compare();return '<section class="kpis" aria-label="关键指标">'+[['投放回报 ROI',N(x.roi,2),change(x.roi,y.roi),' ×'],['投放花费',money(x.sp),change(x.sp,y.sp),''],['归因成交额',money(x.gmv),change(x.gmv,y.gmv),''],['支付转化率',Number.isFinite(x.cvr)?N(x.cvr*100,2)+'%':'无法计算',change(x.cvr,y.cvr),'']].map(([t,n,c,u],i)=>'<div class="kpi"><div class="label">'+t+'</div><strong class="value">'+n+(n==='无法计算'?'':u)+'</strong><small><b class="'+((i===1?c>10:c< -10)?'down':'')+'">'+pct(c)+'</b> 对比前期'+(x.est&&i<3?' · 暂估':'')+'</small></div>').join('')+'</section>'}
const plotfmt=(v,type)=>type==='sp'?N(v):type==='cvr'?N(v*100,1)+'%':N(v,1);
function timeline(){
 const W=innerWidth<620?534:880,L=68,R=W-19,maxDay=canWatch()?42:35,xd=n=>L+(n-1)*(R-L)/(maxDay-1), tracks=[['roi','投放 ROI','#20594e'],['sp','日花费 / 元','#4a7970'],['cvr','支付转化率','#596b50']], v=Array.from({length:maxDay},(_,i)=>metrics(i+1,i+1));let out='';
 tracks.forEach(([k,label,col],j)=>{const Y=17+j*88,H=62,all=v.map(z=>z[k]).filter(Number.isFinite),hi=Math.max(.001,...all)*1.1,lo=Math.min(...all,hi*.75)*.85,yy=t=>Y+H-H*(t-lo)/(hi-lo), base=metrics(22,28),bv=k==='sp'?base.sp/7:base[k];
 out+='<text class="axis-cn" x="'+L+'" y="'+(Y-5)+'">'+label+'</text>';
 [0,.5,1].forEach(z=>{let y=Y+z*H;out+='<line x1="'+L+'" x2="'+R+'" y1="'+y+'" y2="'+y+'" stroke="#e6e7de"/><text class="axis" x="'+(L-8)+'" y="'+(y+4)+'" text-anchor="end">'+plotfmt(hi-z*(hi-lo),k)+'</text>'});
 if(S.start<=maxDay){const start=Math.max(1,S.start),end=Math.min(maxDay,S.end);out+='<rect x="'+xd(start)+'" y="'+Y+'" width="'+Math.max(2,xd(end)-xd(start))+'" height="'+H+'" fill="#e4eee6" opacity=".72"/>'}
 out+='<rect x="'+xd(29)+'" y="'+Y+'" width="'+(xd(35)-xd(29))+'" height="'+H+'" fill="#f3dfc6" opacity=".68"/>';
 if(bv>=lo&&bv<=hi)out+='<line x1="'+L+'" x2="'+R+'" y1="'+yy(bv)+'" y2="'+yy(bv)+'" stroke="#8c9786" stroke-dasharray="4 4"/>';
 v.slice(1).forEach((p,i)=>{const q=v[i];if(!Number.isFinite(p[k])||!Number.isFinite(q[k]))return;out+='<line x1="'+xd(i+1)+'" y1="'+yy(q[k])+'" x2="'+xd(i+2)+'" y2="'+yy(p[k])+'" stroke="'+col+'" stroke-width="2" '+((k!=='cvr'&&p.est)?'stroke-dasharray="4 4"':'')+'/>'});
 if(Number.isFinite(v[34][k]))out+='<circle cx="'+xd(35)+'" cy="'+yy(v[34][k])+'" r="4" fill="#a26128" stroke="white" stroke-width="1.7"/>';
 });
 [1,8,15,22,29,35,...(maxDay===42?[42]:[])].forEach(d=>out+='<text class="axis" x="'+xd(d)+'" y="276" text-anchor="'+(d===1?'start':d===maxDay?'end':'middle')+'">'+day(d)+'</text>');
 if(canWatch())out+='<line x1="'+xd(36)+'" y1="12" x2="'+xd(36)+'" y2="256" stroke="#215b51" stroke-dasharray="3 3"/><text class="axis-cn" x="'+(xd(36)+2)+'" y="11">处置</text>';
 out+='<rect x="'+L+'" y="19" width="'+(R-L)+'" height="238" fill="transparent" data-brush="true"/><line id="cursor" x1="0" x2="0" y1="17" y2="255" stroke="#667e6c" stroke-dasharray="3 3" visibility="hidden" pointer-events="none"/><rect id="brush" x="0" y="17" width="0" height="238" fill="#64947a" opacity=".22" visibility="hidden" pointer-events="none"/>';
 out+='<g '+svgctl('open','roi','打开投放回报异常')+'><rect x="'+Math.max(L,xd(29)-6)+'" y="0" width="66" height="18" rx="3" fill="#eee0ce"/><text class="axis-cn" x="'+Math.max(L+4,xd(29))+'" y="12" fill="#704623">异常区间</text></g>';
 return '<div class="plot" id="trendplot"><svg viewBox="0 0 '+W+' 286" data-l="'+L+'" data-r="'+R+'" data-max="'+maxDay+'" aria-label="同一时间轴上的 ROI、花费和支付转化率">'+out+'</svg><div class="tip" id="tip" hidden></div><div class="svg-hint">移动查看同日指标 · 拖选区间联动明细 · 点异常区间查看详情</div></div>';
}
function financialRows(scope='all'){
 const [ba,bz]=bounds(), base=ads(ba,bz), now=ads(S.start,S.end);return D.plans.map(p=>{const n=now.filter(x=>x.p===p.id),a=base.filter(x=>x.p===p.id),sp=sum(n,'sp'),gmv=sum(n,'gmv');return {...p,sp,gmv,roi:ratio(gmv,sp),base:sum(a,'sp'),delta:sp-sum(a,'sp'),orders:sum(n,'orders')};}).filter(p=>p.sp||p.base).sort((a,b)=>scope==='delta'?b.delta-a.delta:S.sort==='roi'?(b.roi||0)-(a.roi||0):b.sp-a.sp)
}
function operatingTable(){
 const group=S.survey==='sku'?D.skus:D.chans,key=S.survey==='sku'?'sku':'c';const a=ads(S.start,S.end),t=tx(S.start,S.end);
 let rows=group.map(([id,label])=>{const r=a.filter(x=>x[key]===id),q=t.filter(x=>x[key]===id);const sp=sum(r,'sp'),rv=sum(r,'gmv'),uv=sum(q,'uv');return {id,label,sp,rv,uv,cvr:ratio(sum(q,'paid'),uv)}}).filter(r=>r.sp||r.uv).sort((a,b)=>b.sp-a.sp);
 return '<div class="table-wrap"><table><thead><tr><th scope="col">'+(key==='sku'?'商品':'渠道')+'</th><th scope="col">投放花费</th><th scope="col">归因成交额</th><th scope="col">ROI</th><th scope="col">访客</th><th scope="col">支付转化率</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+b(r.label,key==='sku'?'filterSku':'filterChannel',r.id,'plain')+'</td><td>'+money(r.sp)+'</td><td>'+money(r.rv)+'</td><td>'+(r.sp?N(ratio(r.rv,r.sp),2):'无投放花费')+'</td><td>'+N(r.uv)+'</td><td>'+(r.uv?N(r.cvr*100,2)+'%':'无访客')+'</td></tr>').join('')+'</tbody></table></div>';
}
function anomalyRows(){
 const [x,y]=compare(), rr=x.roi,delta=change(x.cvr,y.cvr),vol=change(x.uv,y.uv);
 return '<div class="list">'+alertsIn().map(a=>'<button '+attrs('open',a.id)+' class="alarm"><span class="idx">'+({roi:'01',stock:'02',cvr:'03'}[a.id])+'</span><span><strong>'+a.name+'</strong><small>'+a.scope+' / '+day(a.start)+'–'+day(a.end)+'</small></span><span class="number">'+(a.id==='roi'?N(rr,2):a.id==='cvr'?pct(delta):'2.8 天')+' ›</span></button>').join('')+(!alertsIn().length?'<p class="empty">该区间没有已记录告警。</p>':'')+'</div>';
}
function sideEntry(){
 if(!S.side)return '';
 const a=bad(S.side),[x,y]=compare();
 return panel(a.name,rangeName(S.start,S.end)+' · '+a.metric,'<p class="notice">'+(a.id==='roi'?'当前范围 ROI '+N(y.roi,2)+' → '+N(x.roi,2)+'，花费 '+pct(change(x.sp,y.sp))+'。':a.id==='stock'?'当前可售 3.2 天，预计 6 天到货。':'当前范围访客 '+pct(change(x.uv,y.uv))+'，支付转化 '+pct(change(x.cvr,y.cvr))+'。')+'</p><p class="svg-hint">'+a.text+'</p><div class="buttons" style="margin-top:10px">'+b('查看分析','drill',a.id,'primary')+(a.id==='roi'?b('交给 Agent 调查','direct','roi'):'')+'</div>',b('关闭','closeSide','','plain'),'detail-case');
}
function home(){
 const [x,y]=compare();
 return hero('经营罗盘','监控经营趋势，对照异常背后的商品、渠道与投放。')+kpis()+
 '<div class="layout"><div class="stack">'+panel('经营趋势','逐日数据 · 指标共享时间轴，各自显示数值单位',timeline(),'<div class="legend"><span><i></i>实际</span><span><i class="lgBase"></i>基准周</span><span><i class="lgRisk"></i>异常</span></div>')+
 panel('渠道与商品表现','点一行筛选当前看板',operatingTable(),'<div class="buttons">'+b('按商品','group','sku',S.survey==='sku'?'primary':'')+b('按渠道','group','c',S.survey==='c'?'primary':'')+'</div>')+
 '</div><aside class="stack" id="sidebar">'+sideEntry()+panel('异常监测','按当前日期和对象显示',anomalyRows(),'<span class="badge risk">'+alertsIn().length+' 条信号</span>')+
 panel('库存风险窗口','SKU-118 · 预计缺口 2.8 天',stockRail(3.2,6)+b('查看库存明细','open','stock','plain'),'<span class="badge risk">待到货</span>')+
 panel('数据范围','经营数据集 / 42 天','<div class="details"><p><strong>28 天</strong> 历史趋势 <span class="chip">D01–28</span></p><p><strong>7 天</strong> 异常区间 <span class="chip">异常期 · 第 29 至 35 天</span></p><p><strong>7 天</strong> 处置观察 <span class="chip">'+(canWatch()?'D36–42':'审核后解锁')+'</span></p></div>')+'</aside></div>';
}
function stockRail(left,right){
 const end=Math.max(left,right,0.1),first=Math.min(left,right);return '<div class="rail" style="grid-template-columns:'+Math.max(first,.1)+'fr '+Math.max(.1,end-first)+'fr 1fr"><span>D0 今日</span><span>'+(left<=right?N(left,1)+' 天可售':N(right,1)+' 天到货')+'</span><span>'+(left<=right?N(right,1)+' 天到货':N(left,1)+' 天可售')+'</span></div><div class="rail-labels"><span>当前可售</span><span>'+(left<right?N(right-left,1)+' 天预计缺口':'覆盖补货间隔')+'</span><span>预计补货</span></div>';
}
function bars(){
 const r=financialRows('delta'), tot=r.reduce((a,x)=>a+x.delta,0), max=Math.max(1,...r.map(x=>Math.abs(x.delta))), share=r.find(x=>x.id==='P01')?.delta;
 const shown=S.showPlans||r.length<=5?r:(S.plan&&!r.slice(0,5).some(x=>x.id===S.plan)?[...r.slice(0,4),r.find(x=>x.id===S.plan)].filter(Boolean):r.slice(0,5));const rows=shown.map(x=>b('<span class="mono">'+x.id+'</span><span class="track"><span class="fill '+(x.id==='P01'?'highlight':'')+'" style="width:'+Math.max(1,Math.abs(x.delta)/max*100)+'%"></span></span><span class="number">'+diff(x.delta,0)+' 元</span>','plan',x.id,'bar-row','aria-pressed="'+(S.plan===x.id)+'"')).join('');
 return '<div class="panel-note" style="border-top:0;margin-bottom:7px">净增量 <strong>'+money(tot)+'</strong>'+(share>0&&tot>0?' · P01 占 '+N(share/tot*100,1)+'%':'')+' · 与前等长区间比</div><div class="horizontal">'+rows+'</div>'+(r.length>5?b(S.showPlans?'收起计划':'查看全部 '+r.length+' 条计划','showPlans','','plain'):'');
}
function materials(){
 const r=ads(S.start,S.end),groups=D.materials.filter(x=>!S.plan||x.p===S.plan).map(m=>{const q=r.filter(x=>x.id===m.id),sp=sum(q,'sp'),gmv=sum(q,'gmv');return {...m,sp,gmv,roi:ratio(gmv,sp),orders:sum(q,'orders'),version:q.at(-1)?.version??'无法计算',records:q};}).filter(m=>m.sp>0);
 return groups.sort((a,b)=>S.sort==='roi'?b.roi-a.roi:b.sp-a.sp);
}
function scatter(ms){
 const w=550,l=48,r=530,h=161,t=12, mx=Math.max(1,...ms.map(x=>x.sp))*1.12,my=Math.max(2,...ms.map(x=>x.roi))*1.08;
 const x=n=>l+(r-l)*n/mx,y=n=>h-(h-t)*n/my;
 let a='';
 [0,.25,.5,.75,1].forEach(k=>{a+='<path d="M'+l+','+y(my*k)+' H'+r+' M'+x(mx*k)+','+t+' V'+h+'" stroke="#e5e6dd" fill="none"/><text x="'+(l-6)+'" y="'+(y(my*k)+4)+'" text-anchor="end" class="axis">'+N(my*k,1)+'</text><text x="'+x(mx*k)+'" y="176" text-anchor="middle" class="axis">'+N(mx*k)+'</text>'});
 const area=ms.map(m=>{const c=m.roi<1.5?'#a2673a':'#598579';return '<circle '+svgctl('material',m.id,asset(m.id)+' · 花费 '+money(m.sp)+'，ROI '+N(m.roi,2))+' cx="'+x(m.sp)+'" cy="'+y(m.roi)+'" r="'+Math.max(5,Math.min(16,Math.sqrt(m.orders)*1.2))+'" fill="'+(m.sp<100?'none':c)+'" stroke="'+(S.material===m.id?'#16352d':c)+'" stroke-width="'+(S.material===m.id?3:1.5)+'" opacity=".82"><title>'+asset(m.id)+' · '+money(m.sp)+' / '+N(m.roi,2)+' / '+m.orders+' 单</title></circle>'+(S.material===m.id?'<text class="axis" x="'+Math.min(507,x(m.sp)+9)+'" y="'+Math.max(13,y(m.roi)-9)+'">'+asset(m.id).split('：')[0]+'</text>':'')}).join('');
 return '<div class="plot"><svg viewBox="0 0 '+w+' 198" aria-label="素材花费与 ROI 气泡图">'+a+area+'<text x="530" y="194" text-anchor="end" class="axis-cn">花费 / 元</text></svg></div><p class="svg-hint">横轴花费 · 纵轴 ROI · 气泡大小表示归因订单量 · 点一个素材核对版本</p>';
}
function materialTable(ms){
 return '<div class="table-wrap"><table><thead><tr><th>素材 / 计划</th><th>花费</th><th>归因成交额</th><th>ROI</th><th>落地版本</th></tr></thead><tbody>'+ms.map(m=>'<tr class="'+(S.material===m.id?'selected':'')+'"><td>'+b(asset(m.id),'material',m.id,'plain')+'<small>'+lot(m.p)+'</small></td><td>'+money(m.sp)+'</td><td>'+money(m.gmv)+'</td><td>'+N(m.roi,2)+'</td><td>'+edition(m.sku,m.version)+'</td></tr>').join('')+'</tbody></table></div>';
}
function materialEvidence(m){
 if(!m)return '';
 const versions=D.versions.filter(x=>x.sku===m.sku&&x.version===m.version), v=versions[0];
 return panel(m.id+' · 原始素材记录',m.p+' / '+m.sku,'<div class="details"><p>素材卖点：<strong>'+m.claims+'</strong></p><p>落地版本：<strong>'+m.version+'</strong> · '+(v?v.benefit:'未补充版本权益')+'</p><p class="panel-note">'+(m.records.slice(-3).map(x=>x.key+' · '+money(x.sp)).join(' ｜ '))+'</p></div>',b('清除选中','material','','plain'));
}
function roiView(){
 const ms=materials(),m=ms.find(q=>q.id===S.material);
 return '<div class="crumbs">'+b('← 返回经营罗盘','home','','plain')+'<span>/</span><strong>投放异常下钻</strong>'+(S.plan?'<span class="chip">'+S.plan+'</span>':'')+'</div>'+
 hero('投放 ROI 下钻','比较两个周期的计划贡献，再到素材和实际落地版本。','02 / PERFORMANCE DIAGNOSTICS')+kpis()+
 '<div class="layout"><div class="stack"><div class="analysis-grid">'+panel('计划花费增量贡献',rangeName(S.start,S.end)+' · 以计划为粒度',bars(),b('全部计划','plan','','plain'))+
 panel('素材效率分布',S.plan?'当前计划 '+S.plan:'当前范围 · 全部计划',scatter(ms))+'</div>'+
 panel('素材明细','与计划、气泡和筛选同步',materialTable(ms),'<div class="buttons">'+b('按花费','sort','sp',S.sort==='sp'?'primary':'')+b('按 ROI','sort','roi',S.sort==='roi'?'primary':'')+'</div>')+
 '</div><aside id="sidebar" class="stack">'+agentPanel()+materialEvidence(m)+'</aside></div>';
}
function investigation(){
 const prev=financialRows('delta'),top=prev[0],tot=prev.reduce((a,r)=>a+Math.max(0,r.delta),0);
 S.runPlan=S.plan||top?.id||null;S.runMaterial=S.material;
 const p=prev.find(x=>x.id===S.runPlan);
 S.path=!p||!p.sp||!p.base?'missing':p.id==='P01'&&S.runMaterial==='M01'&&S.start<=35&&S.end>=29&&p.delta>0&&p.delta/Math.max(1,tot)>.53?'material':'shared';
 S.progress=1;S.decision=null;S.review=false;S.runScope={start:S.start,end:S.end,c:S.c,sku:S.sku,plan:S.plan};
}
function proof(key,text,detail,tag=''){
 return '<details class="evidence"><summary>'+text+'</summary><p>'+detail+'</p>'+(tag?'<p>'+tag+'</p>':'')+(key&&key!=='无法计算'?'<details class="source-id"><summary>原始记录编号</summary><code>'+key+'</code></details>':'')+'</details>';
}
function agentPanel(){
 const [cur,base]=compare(), step=(i,title,sub)=>'<div class="step"><span class="dot">'+(S.progress>i?'✓':i)+'</span><div>'+title+'<small>'+sub+'</small></div></div>';
 let content='',ev='';
 if(!S.progress)content='<p class="notice">异常区间 '+rangeName(S.start,S.end)+' · ROI '+N(base.roi,2)+' → '+N(cur.roi,2)+'。</p><p class="svg-hint">调查会保留当前商品、渠道和计划。后续查询取决于第一步看到的分布。</p><div class="buttons" style="margin-top:9px">'+b('交给 Agent 调查','start','','primary')+'</div>';
 else{
 const p=financialRows('delta').find(x=>x.id===S.runPlan);
 const mode=S.path, isM=mode==='material', miss=mode==='missing';
 content='<div class="workflow">'+step(1,'定位花费增量','按计划比较基准周和异常周')+(S.progress>=2?step(2,isM?'核对素材与落地版本':miss?'检查归因完整性':'检查流量成本和支付变化',isM?'对照素材 M01 与 SKU-042 · V02':miss?'没有可比较的双周期样本':'对照点击成本、交易表现与其他计划'):'')+(S.progress>=3?step(3,'复核正常对照与证据缺口',isM?'同计划其他素材没有承诺进阶音频':miss?'证据不足，暂不建议处置':'检查正常参照，暂不认定单一素材为因'):'')+(S.progress>=4?step(4,'人工决定','批准、驳回，或者要求补查'):'')+'</div>';
 ev+=proof(p?p.id:'QUERY01','两期计划花费',p?money(p.base)+' → '+money(p.sp)+'，变化 '+diff(p.delta,0)+' 元。范围 '+rangeName(S.start,S.end)+'；按样本底表加总。':'该范围没有投放样本。');
 if(S.progress>=2){const now=ads(S.start,S.end),prev=ads(...bounds());
 ev+=isM?proof('V042-02 / '+(now.find(x=>x.id==='M01'&&x.day>=29)?.key??'M01'),'已核实：素材与商品权益不匹配','M01 承诺进阶音频；实际落至 SKU-042 版本 V02，权益只列基础练习。可在素材明细打开原始记录。'):miss?proof('QUERY02','双期样本不足','基准期或当前期缺少可比花费，不能计算足够稳健的增量。'):proof('QUERY02','流量与转化对比','点击成本 '+N(ratio(sum(prev,'sp'),sum(prev,'clicks')),2)+' → '+N(ratio(sum(now,'sp'),sum(now,'clicks')),2)+' 元；支付转化率 '+N(base.cvr*100,2)+'% → '+N(cur.cvr*100,2)+'%。均为当前筛选范围。');}
 if(S.progress>=3){const ms=materials(), inPlan=ms.filter(x=>x.p===S.runPlan);const a=inPlan.find(x=>x.id==='M02');ev+=isM?proof('M02 / V042-02','反例：同一落地版本也有正常素材','M02 只写基础练习，落地也为 V02。'+(a?'本期 ROI '+N(a.roi,2)+'。':'')+'版本错配属实，仍不足以解释全部 ROI 降幅。'):proof('QUERY03','待核实：没有足够证据归因','记录渠道、商品、时间范围，建议补看同类计划和归因回补；不把同期变化写成原因。');}
 content+='<div class="details">'+ev+'</div>';
 if(S.progress<3)content+='<div class="buttons" style="margin-top:12px">'+b('运行下一项查询','next','','primary')+'</div>';
 else if(!S.decision)content+='<p class="svg-hint" style="margin-top:11px">'+(isM?'建议：先在演示中停用权益错配素材 M01，再观察 7 天。':'建议：补充同类计划或等待归因成熟。')+'</p><div class="buttons" style="margin-top:9px">'+b(isM?'进入人工审核':'记录待核实','review','','primary')+b('重新调查','start','','plain')+'</div>';
 else content+='<div class="notice" style="margin-top:12px">'+(S.decision==='approved'?'已批准模拟处置。回到同一经营范围查看观察期。':S.decision==='rejected'?'已驳回。没有改变投放状态。':'已记录待核实，未改变投放状态。')+'</div><div class="buttons" style="margin-top:9px">'+(S.decision==='approved'?b('回罗盘看观察期','watch','','primary'):b('返回罗盘','home','','primary'))+b('重新调查','start','','plain')+'</div>';
 }
 return panel('Agent 调查','当前范围 · '+name(D.chans,S.c)+' / '+name(D.skus,S.sku),content,'<span class="badge">本地模拟</span>','detail-case');
}
function stockView(){
 const ed=Math.min(S.end,42),list=D.inventory.filter(x=>x.day===ed&&(S.sku==='all'||S.sku===x.sku)), sel=list.find(x=>x.sku===S.stockSku)||list.find(x=>x.sku==='SKU-118')||list[0];
 const show=sel?stockRail(ratio(sel.units,sel.rate),Math.max(0,sel.eta-ed))+'<p class="panel-note">'+name(D.skus,sel.sku)+' · 当前 '+N(sel.units)+' 件 / 近 7 日日均 '+N(sel.rate)+' 件；补货 '+N(sel.qty)+' 件，预计 '+day(sel.eta)+' 到仓。</p>':'<p class="empty">这个筛选范围没有库存记录。请选择其他商品或时间。</p>';
 return '<div class="crumbs">'+b('← 返回经营罗盘','home','','plain')+'</div>'+hero('库存风险下钻','对照可售时间和补货预计时间，定位断档风险。','03 / INVENTORY RISK')+
 '<div class="layout">'+panel('SKU 库存与补货',day(ed)+' 快照 · 库存以 SKU 汇总，不按渠道拆分','<div class="table-wrap"><table><thead><tr><th>商品</th><th>可售量</th><th>日均销量</th><th>可售天数</th><th>到货时间</th></tr></thead><tbody>'+list.map(x=>'<tr><td>'+b(name(D.skus,x.sku),'stockSku',x.sku,'plain')+'</td><td>'+N(x.units)+'</td><td>'+N(x.rate)+'</td><td>'+N(ratio(x.units,x.rate),1)+'</td><td>'+day(x.eta)+'</td></tr>').join('')+'</tbody></table></div>')+panel('风险窗口',sel?name(D.skus,sel.sku):'当前筛选范围',show,'<span class="badge risk">预计</span>')+'</div>';
}
function convPlot(a,z){
 const w=560,l=56,r=535,h=157;const old=tx(...bounds()),u=sum(old,'uv')/Math.max(1,S.start-bounds()[0]),q=ratio(sum(old,'paid'),sum(old,'uv'));const es=Array.from({length:z-a+1},(_,i)=>{const d=a+i,t=tx(d,d);return {d,uv:change(sum(t,'uv'),u),cv:change(ratio(sum(t,'paid'),sum(t,'uv')),q)}});
 const nums=es.flatMap(e=>[e.uv,e.cv]).filter(Number.isFinite), m=Math.max(25,...nums.map(Math.abs))*1.14,x=i=>l+(r-l)*i/Math.max(1,es.length-1),y=v=>h/2-v*(h/2-8)/m;
 const lines=[-m,-m/2,0,m/2,m].map(v=>'<line x1="'+l+'" x2="'+r+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#dfe2d8"/><text class="axis" text-anchor="end" x="'+(l-5)+'" y="'+(y(v)+4)+'">'+pct(v,0)+'</text>').join('');
 const pts=(key,col)=>'<polyline points="'+es.map((e,i)=>Number.isFinite(e[key])?x(i)+','+y(e[key]):'').filter(Boolean).join(' ')+'" stroke="'+col+'" stroke-width="2" fill="none"/>'+es.map((e,i)=>Number.isFinite(e[key])?'<circle '+svgctl('cvDay',e.d,'查看 '+day(e.d)+' 转化资料')+' cx="'+x(i)+'" cy="'+y(e[key])+'" r="'+(S.cvDay===e.d?5:3)+'" fill="'+col+'"><title>'+day(e.d)+' · '+pct(e[key])+'</title></circle>':'').join('');
 return '<div class="plot"><svg viewBox="0 0 '+w+' 184" aria-label="访客与支付转化率相对基期">'+lines+pts('uv','#39766a')+pts('cv','#aa6531')+es.map((e,i)=>es.length<11||i%7===0?'<text class="axis" x="'+x(i)+'" y="176" text-anchor="middle">'+day(e.d)+'</text>':'').join('')+'</svg></div><div class="legend"><span><i></i>访客变化</span><span><i class="lgRisk"></i>支付转化率变化</span></div>';
}
function conversionView(){
 const [x,y]=compare(),d=S.cvDay||S.end,v=D.versions.filter(x=>x.sku==='SKU-209'&&x.day<=d).at(-1), c=D.tickets.find(x=>x.day===d), allowed=S.sku==='all'||S.sku==='SKU-209';
 return '<div class="crumbs">'+b('← 返回经营罗盘','home','','plain')+'</div>'+hero('支付转化下钻','先看流量和转化是否一起变，再核对对应日期的业务记录。','04 / CONVERSION')+
 '<div class="layout">'+panel('访客与转化相对变化','访客 '+pct(change(x.uv,y.uv))+' · 支付转化率 '+pct(change(x.cvr,y.cvr))+' · 相对前等长区间',convPlot(S.start,S.end)+ '<p class="svg-hint">点击数据点查看当天线索 · 同一百分比坐标，原始数量见罗盘。</p>')+
 panel('变更线索',day(d)+' · 商品详情与客服',allowed?'<div class="details">'+proof(v?.id??'无法计算','听力精练套装 · '+edition('SKU-209',v?.version),v?.note??'没有版本记录。')+proof(c?.key??'无法计算','客服 · 音频领取咨询',c?c.count+' 件（商品维度，未按渠道拆分）。':'没有当日记录。')+'<p class="notice">这些记录可用于追查，单凭同期变化还不能确认原因。</p></div>':'<p class="empty">该商品没有记录到详情变更或音频领取咨询，可切换商品查看。</p>')+'</div>';
}
function historyView(){ return hero('调查记录','复查每次调查范围、处置决定与观察结果。','05 / INVESTIGATION LOG',false)+panel('本次演示记录','记录只写入此浏览器会话，不连接外部平台',S.records.length?'<div class="details">'+S.records.slice().reverse().map(r=>proof(r.id,({approved:'批准模拟处置',rejected:'驳回建议',more:'要求补查'}[r.status])+' · '+r.p,(r.status==='approved'?'M01 · V02 权益错配；观察 D36–42。':'未改变投放状态。')+' 调查范围 '+day(r.start)+'–'+day(r.end)+' / '+name(D.chans,r.c)+' / '+name(D.skus,r.sku))).join('')+'</div>':'<p class="empty">还没有审核记录。先到经营罗盘查看 ROI 异常。</p>',b('返回罗盘','home','','plain')); }
function watchNote(){if(!canWatch()||S.view!=='home'||S.start!==36)return '';const [v]=compare(),a=metrics(29,35);return '<section class="watch"><span class="badge">观察期 D36–42</span><b>处置已记录</b><span>同筛选范围：ROI '+N(a.roi,2)+' → '+N(v.roi,2)+' · 后两天归因暂估 · 改善不等于证实单一原因。</span>'+b('回看审核记录','history','','plain')+'</section>'}
function dialogFor(){
 if(!S.review)return '';
 const material=S.path==='material';
 return '<dialog id="review-dialog" aria-labelledby="review-title"><div class="eyebrow">REVIEW / 人工审核</div><h2 id="review-title" style="margin:8px 0 10px">'+(material?'确认模拟处置':'记录调查决定')+'</h2><p>'+(material?'拟停用 P01 的 M01 素材，保留其他计划和素材。审核后解锁 7 天样本观察。':'没有足够证据支持处置。可保留本次范围并要求补查。')+'</p><p class="svg-hint">仅演示，不影响账户和预算。</p><div class="buttons">'+(material?b('批准模拟处置','decide','approved','primary'):'')+b('驳回','decide','rejected')+b('要求补查','decide','more')+b('取消','cancelReview','','plain')+'</div></dialog>';
}
function restoreDOM(){
 for(const [id,v] of [['period',S.start+':'+S.end],['channel',S.c],['sku',S.sku]]){const e=document.getElementById(id);if(e)e.value=v;}
 document.querySelectorAll('nav [data-action]').forEach(e=>{if((e.dataset.action==='history')===(S.view==='history'))e.setAttribute('aria-current','page');else e.removeAttribute('aria-current');});
 document.querySelector('#historyCount').textContent=S.records.length?' '+S.records.length:'';
 const d=document.querySelector('#filter-dialog');if(d){d.addEventListener('cancel',e=>{e.preventDefault();act('closeFilter')});d.showModal();}document.querySelector('.mobile-filter').hidden=S.view==='history'||S.view==='review'||S.view==='agent'||S.view==='watch';
}
function draw(){
 if(typeof saveSession==='function')saveSession();
 const active=document.activeElement,focus=active?.dataset?.action||null,val=active?.dataset?.val||'',focusId=active?.id;
 root.innerHTML=({home,roi:roiView,agent:agentView,review:reviewView,watch:watchView,stock:stockView,cvr:conversionView,history:historyView}[S.view])()+filterFor();
 restoreDOM();
 if(!S.showFilters&&focus){const same=[...root.querySelectorAll('[data-action]')].find(e=>e.dataset.action===focus&&e.dataset.val===val);same?.focus({preventScroll:true});}
 else if(!S.showFilters&&focusId)document.getElementById(focusId)?.focus({preventScroll:true});
 brushHook();
 if(S.jump){let j=S.jump;S.jump=null;requestAnimationFrame(()=>{
   if(j==='top'){scrollTo(0,0);root.focus({preventScroll:true});}
   if(j==='side'){const el=document.querySelector('#sidebar .detail-case');if(el){const ctl=el.querySelector('button.primary');if(innerWidth<790)el.scrollIntoView({block:'nearest',behavior:'instant'});ctl?.focus({preventScroll:true});}}
 });}
}
function clearRun(){S.progress=0;S.path=null;S.runPlan=null;S.decision=null;S.review=false;S.material=null;}
function drill(v){if(!S.caseSaved){S.caseSaved={c:S.c,sku:S.sku,start:S.start,end:S.end,scroll:scrollY,side:S.side};}S.view=v;S.case=v;S.side=v;S.showPlans=false;S.stockSku=null;S.cvDay=null;clearRun();S.plan=null;S.jump='top';}
function act(k,v=''){
 switch(k){
 case 'filterSheet':S.showFilters=true;break;
 case 'closeFilter':S.showFilters=false;requestAnimationFrame(()=>document.querySelector('.mobile-filter')?.focus({preventScroll:true}));break;
 case 'home':{
 const s=S.caseSaved;if(s){Object.assign(S,{c:s.c,sku:s.sku,start:s.start,end:s.end,side:s.side,caseSaved:null});requestAnimationFrame(()=>window.scrollTo(0,s.scroll));}
 else if(S.view!=='home')S.jump='top';
 S.view='home';break;}
 case 'history':S.view='history';S.jump='top';break;
 case 'reset':{const old={records:S.records,showFilters:S.showFilters};Object.assign(S,seed,old,{caseSaved:null,cvDay:null,stockSku:null});break;}
 case 'group':S.survey=v;break;
 case 'filterSku':case 'filterChannel':S[k==='filterSku'?'sku':'c']=v;clearRun();S.plan=null;break;
 case 'open':{const a=bad(v);if(a.start>S.end||a.end<S.start){S.start=a.start;S.end=a.end;} if(v==='stock'&& !['all','SKU-118'].includes(S.sku))S.sku='SKU-118';S.side=v;S.jump='side';break;}
 case 'closeSide':S.side=null;requestAnimationFrame(()=>root.querySelector('.alarm')?.focus({preventScroll:true}));break;
 case 'gelDrill':{
 const a=bad(v); const homeScope={c:S.c,sku:S.sku,start:S.start,end:S.end,scroll:scrollY,side:null};
 if(!a)return;
 if(S.start<a.start||S.end>a.end){S.start=a.start;S.end=a.end;}
 drill(v);S.caseSaved=homeScope;S.showRaw=false;break;
 }
 case 'gelPlan':S.plan=v||null;clearRun();S.showRaw=false;S.showPlans=false;break;
 case 'drill':case 'direct':S.remember=null;drill(v);if(k==='direct'){investigation();S.jump=innerWidth<790?'side':'top';}break;
 case 'plan':S.plan=S.plan===v?null:v||null;clearRun();S.showRaw=false;break;
 case 'material':S.material=v||null;S.showRaw=false;if(v&&innerWidth<760)requestAnimationFrame(()=>document.querySelector('#chosen-material')?.scrollIntoView({block:'nearest'}));break;
 case 'toggleRaw':S.showRaw=!S.showRaw;break;
 case 'sort':S.sort=v;break;
 case 'showPlans':S.showPlans=!S.showPlans;break;
 case 'start':if(!S.material||!S.plan)return;S.roiScroll=scrollY;investigation();S.view='agent';S.jump='top';break;
 case 'returnEvent':S.view='roi';requestAnimationFrame(()=>window.scrollTo(0,S.roiScroll||0));break;
 case 'returnAgent':S.view='agent';S.review=false;S.jump='top';break;
 case 'next':S.progress=Math.min(S.progress+1,3);break;
 case 'review':if(S.progress<3)return;S.progress=4;S.review=true;S.view='review';S.jump='top';break;
 case 'cancelReview':S.review=false;requestAnimationFrame(()=>root.querySelector('[data-action="review"]')?.focus({preventScroll:true}));break;
 case 'decide':{
 if(!S.review||S.progress<4||(v==='approved'&&S.path!=='material'))return;
 S.review=false;S.decision=v;S.view='agent';S.jump='top';
 S.records.push({id:'INT-'+String(S.records.length+1).padStart(2,'0'),status:v,p:S.runPlan||'无法计算',...S.runScope});break;}
 case 'watch':if(!canWatch()||S.decision!=='approved')return;S.beforeWatch={start:S.start,end:S.end};S.view='watch';S.start=36;S.end=42;S.jump='top';break;
 case 'stockSku':S.stockSku=v;break;
 case 'cvDay':S.cvDay=+v;break;
 default:return;
 }
 draw();
 const ann=document.getElementById('ann');ann.textContent=({start:'已运行第一项查询。',next:'查询结果已更新。',decide:'审核结果已记录。',plan:S.plan?'已筛选计划 '+S.plan:'已恢复全部计划。',open:bad(v)?.name})[k]||'视图已更新。';
}
function brushHook(){
 const s=document.querySelector('#trendplot svg');if(!s)return;
 const tip=document.querySelector('#tip'),line=s.querySelector('#cursor'),brush=s.querySelector('#brush'),l=+s.dataset.l,r=+s.dataset.r,max=+s.dataset.max,min=+(s.dataset.min||1);
 const xd=d=>l+(r-l)*(d-min)/Math.max(1,max-min);
 const pos=e=>{const rc=s.getBoundingClientRect(),raw=(e.clientX-rc.left)*s.viewBox.baseVal.width/rc.width;return Math.max(min,Math.min(max,Math.round(min+(raw-l)*(max-min)/(r-l))))};
 let first=null;
 s.addEventListener('pointermove',e=>{if(e.pointerType==='touch'&&first==null)return;const d=pos(e),m=metrics(Math.max(1,d-6),d),x=xd(d);line.setAttribute('visibility','visible');line.setAttribute('x1',x);line.setAttribute('x2',x);tip.hidden=false;tip.textContent=day(d)+' · 7 日滚动 ROI '+N(m.roi,2)+' · 当日花费 '+money(metrics(d,d).sp);if(first!==null){brush.setAttribute('visibility','visible');brush.setAttribute('x',xd(Math.min(first,d)));brush.setAttribute('width',Math.max(1,Math.abs(xd(first)-x)));}});
 s.addEventListener('pointerleave',()=>{line.setAttribute('visibility','hidden');tip.hidden=true;});
 s.addEventListener('pointerdown',e=>{if(!e.target.hasAttribute('data-brush')||e.pointerType==='touch')return;first=pos(e);s.setPointerCapture(e.pointerId);});
 s.addEventListener('pointercancel',()=>{first=null;brush.setAttribute('visibility','hidden');});
 s.addEventListener('pointerup',e=>{if(first==null)return;const d=pos(e),a=Math.min(d,first),z=Math.max(d,first);first=null;brush.setAttribute('visibility','hidden');if(z>a&&S.view==='watch'&&canWatch()){S.inspectRange=[a,z];draw();}else if(z>a&&S.view==='home'){S.start=Math.min(a,35);S.end=Math.min(z,35);S.side=null;draw();}else if(a>=29&&a<=35&&S.view==='home'&&roiEligible()){act('gelDrill','roi');}});
}
document.addEventListener('click',e=>{const el=e.target.closest('[data-action]');if(el)act(el.dataset.action,el.dataset.val);});
document.addEventListener('keydown',e=>{const el=e.target.closest('svg [role=button]');if(el&&['Enter',' '].includes(e.key)){e.preventDefault();act(el.dataset.action,el.dataset.val);}});
document.addEventListener('change',e=>{
 const {id,value}=e.target;if(!['period','channel','sku'].includes(id))return;
 if(id==='period'){const [lo,hi]=value.split(':').map(Number);if(hi>35&&!canWatch())return;S.start=lo;S.end=hi;}else S[id==='channel'?'c':'sku']=value;
 if(S.sku!=='all'&&S.sku!=='SKU-118'&&S.side==='stock')S.side=null;
 clearRun();S.plan=null;S.targetPlan=null;S.only=null;S.cvDay=null;draw();
});
let narrow=innerWidth<690;addEventListener('resize',()=>{if(narrow!==(innerWidth<690)){narrow=!narrow;draw();}});
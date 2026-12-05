
'use strict';
/* Visual layouts · one decision per screen. Data and all state transitions are in data.js / app.js. */
const icon=(id)=>{
 const paths={carton:'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',audio:'M3 14v-2a9 9 0 1 1 18 0v2 M3 13h4v7H4a1 1 0 0 1-1-1z M21 13h-4v7h3a1 1 0 0 0 1-1z',arrow:'M4 12h15 M13 6l6 6-6 6',chev:'m9 5 7 7-7 7',check:'m4 12 5 5L20 6'};
 return '<svg class="glyph" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[id]+'" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>';
};
const scopeName=()=>rangeName(S.start,S.end);
const compactTitle=(title,aside='',sub='')=>'<header class="page-title"><div class="titlecopy"><h1>'+title+'</h1>'+sub+'</div>'+aside+'</header>';
const mainBack=(label='返回经营罗盘',action='home')=>b('<span class="backarrow">←</span> '+label,action,'','return');
const capFilters=()=>S.showFilters?'':'<div class="filters desktop-filters">'+params()+'</div>';
const crumb=(label)=>'<nav aria-label="返回路径" class="case-crumb">'+b('经营罗盘','home','','plain')+'<span>/</span><span>'+label+'</span></nav>';
const zpercent=(v,d=0)=>Number.isFinite(v)?diff(v,d)+'%':'无法计算';
function queryContext(plan=S.plan){return '<div class="case-context" aria-label="分析范围"><span class="scope">'+scopeName()+'</span><span class="scope">'+(plan?lot(plan):S.c==='all'?'全部渠道':name(D.chans,S.c))+'</span>'+(plan&&S.c!=='all'?'<span class="scope">'+name(D.chans,S.c)+'</span>':'')+(S.sku!=='all'?'<span class="scope">'+name(D.skus,S.sku)+'</span>':'')+'</div>'}
function gelTrend(){
 const small=innerWidth<690, w=small?380:1120, L=small?31:56, R=w-(small?17:28), T=small?18:22, H=small?159:249;
 const end=S.view==='watch'?42:S.end, start=S.view==='watch'?1:end>=S.start?Math.max(1,S.start-(S.end-S.start+1)):1, idx=Array.from({length:end-start+1},(_,i)=>i+start);
 const roll=d=>metrics(Math.max(1,d-6),d);
 const mm=idx.map(d=>({d,...roll(d)}));
 const bv=metrics(...bounds()).roi;
 const nums=[...mm.map(x=>x.roi),bv].filter(Number.isFinite);
 let lo=Math.min(1.5,...nums)*1, hi=Math.max(3,...nums);
 lo=Math.max(0,Math.floor(lo*2)/2);hi=Math.ceil(hi*2)/2;
 const x=d=>L+(R-L)*(d-start)/Math.max(1,end-start), y=v=>T+H-H*(v-lo)/Math.max(.1,hi-lo),axis=(n,d=0)=>N(n,d);
 const unit=(hi-lo)>2?.5:.25;
 const defs='';
 let o=defs+'<rect x="'+L+'" y="'+T+'" width="'+(R-L)+'" height="'+H+'" rx="9" fill="#edf8f8" opacity=".38"/>';
 const a=Math.max(29,start), z=Math.min(end,35);
 if(a<=z&&end>start){const left=x(a), bw=Math.max(3,x(z)-left+(z<end?(R-L)/Math.max(1,end-start)*.48:0));o+='<rect x="'+left+'" y="'+T+'" width="'+bw+'" height="'+H+'" rx="7" fill="#efe1d4"/><text class="axis alert-label" x="'+(left+bw-10)+'" y="'+(T+18)+'" text-anchor="end">异常期</text>'}
 const step=small?Math.max(.5,unit):unit;
 for(let v=lo;v<=hi+.00001;v+=step){o+='<path d="M'+L+','+y(v)+' H'+R+'" stroke="#91a9aa" opacity=".23" stroke-width=".65"/><text class="axis" x="'+(L-8)+'" y="'+(y(v)+4)+'" text-anchor="end">'+axis(v,v%1===0?1:v%0.5===0?1:2)+'</text>'}
 if(Number.isFinite(bv))o+='<path d="M'+L+','+y(bv)+' H'+R+'" stroke="#5e9695" stroke-dasharray="5 5" opacity=".8"/>';
 const pts=mm.filter(z=>Number.isFinite(z.roi)); const xy=pts.map(z=>x(z.d)+','+y(z.roi)).join(' ');
 if(pts.length>1){
  o+='<path d="M'+x(pts[0].d)+','+(T+H)+' L'+xy+' L'+x(pts.at(-1).d)+','+(T+H)+' Z" fill="#dce8da" fill-opacity=".55"/>';
  pts.slice(1).forEach((z,i)=>{const u=pts[i];if(z.d-u.d!==1)return;o+='<line x1="'+x(u.d)+'" y1="'+y(u.roi)+'" x2="'+x(z.d)+'" y2="'+y(z.roi)+'" stroke="#008c78" stroke-width="2.7" stroke-linecap="round" '+(z.est?'stroke-dasharray="5 4"':'')+'/>'});
 }
 const notices=small?[start,Math.round((start+end)/2),end]:[start,start+Math.round((end-start)*.28),Math.round((start+end)/2),start+Math.round((end-start)*.76),end];
 [...new Set(notices)].forEach((d,i,arr)=>{o+='<text class="axis dates" x="'+x(d)+'" y="'+(T+H+25)+'" text-anchor="'+(i===0?'start':i===arr.length-1?'end':'middle')+'">'+day(d).replaceAll(' ','')+'</text>'});
 function marker(px,yy,t,orange){
  const pw=t.length*(small?7.1:8.1)+15, left=Math.max(L,Math.min(px-pw/2,R-pw)), top=Math.max(2,yy-30);
  return '<g pointer-events="none"><circle cx="'+px+'" cy="'+yy+'" r="5" fill="'+(orange?'#df862d':'#13ab90')+'" stroke="#f1f9f6" stroke-width="1.3"/><rect x="'+left+'" y="'+top+'" rx="10" width="'+pw+'" height="21" fill="'+(orange?'#ffc271':'#c8eeea')+'"/><text class="axis tagtext" x="'+(left+pw/2)+'" y="'+(top+14)+'" text-anchor="middle">'+t+'</text></g>';
 }
 if(Number.isFinite(bv))o+=marker(L+3,y(bv),(small?'':'基准 ')+N(bv,2),false);
 if(pts.length)o+=marker(x(pts.at(-1).d)-1,y(pts.at(-1).roi),N(pts.at(-1).roi,2),true);
 if(S.view==='watch'){const tx=x(36);o+='<line x1="'+tx+'" x2="'+tx+'" y1="'+T+'" y2="'+(T+H)+'" stroke="#1b796b" stroke-dasharray="4 5"/><text class="axis" x="'+(tx+6)+'" y="'+(T+16)+'">处置</text>'}
 o+='<rect x="'+L+'" y="'+T+'" width="'+(R-L)+'" height="'+H+'" fill="transparent" data-brush="true"/><line id="cursor" x1="0" x2="0" y1="'+T+'" y2="'+(T+H)+'" stroke="#5e7a79" stroke-dasharray="3 4" visibility="hidden" pointer-events="none"/><rect id="brush" x="0" y="'+T+'" width="0" height="'+H+'" fill="#64947a" opacity=".22" visibility="hidden" pointer-events="none"/>';
 return '<div class="plot" id="trendplot"><svg viewBox="0 0 '+w+' '+(T+H+35)+'" data-l="'+L+'" data-r="'+R+'" data-min="'+start+'" data-max="'+end+'" aria-label="7 日滚动投放 ROI 趋势">'+o+'</svg><div class="tip" id="tip" hidden></div></div>';
}
function gelRoiPanel(){
 const [c,p]=compare(), changeR=change(c.roi,p.roi);
 return '<section class="surface roi-surface" aria-label="投放 ROI 主图"><div class="roi-head"><div class="headline"><span>投放 ROI</span><strong>'+N(c.roi,2)+'</strong><span class="mint-pill">较基准 '+pct(changeR)+'</span></div><div class="secondary-metrics"><span>消耗 <b>'+money(c.sp)+'</b></span><span>归因成交 <b>'+money(c.gmv)+'</b></span></div></div><div class="trend-legend"><i></i> 投放 ROI <small>7 日滚动</small></div>'+gelTrend()+'<div class="mobile-metrics">消耗 <b>'+money(c.sp)+'</b></div></section>';
}
function gelHome(){
 const [c,p]=compare();const hasEvent=S.start<=35&&S.end>=29;
 const showROI=hasEvent&&(S.sku==='all'||S.sku==='SKU-042')&&(S.c==='all'||S.c==='video');
 const showStock=hasEvent&&(S.sku==='all'||S.sku==='SKU-118'), showCv=hasEvent;
 const st=D.inventory.find(z=>z.sku==='SKU-118'&&z.day===S.end);
 const iconRow=(label,val,id)=>b('<span><strong>'+label+'</strong><span>'+val+'</span></span>'+icon('chev'),'gelDrill',id,'signal');
 return compactTitle('经营罗盘',capFilters(),'<span class="mobile-period scope">'+scopeName()+' · 对比前期</span>')+
 (showROI?'<section class="priority-strip" aria-label="当前优先异常"><span class="priority-words"><i></i><b>投放效率异常</b><span class="prior-detail"> · 消耗 '+pct(change(c.sp,p.sp),0)+'</span></span>'+b('查看 ROI 异常 '+icon('arrow'),'gelDrill','roi','primary')+'</section>':'')+
 gelRoiPanel()+'<div class="signals" aria-label="其他经营信号">'+
 (showStock?iconRow('库存风险',N(ratio(st.units,st.rate),1)+' / '+Math.max(0,st.eta-S.end)+' 天','stock'):'')+
 (showCv?iconRow('支付转化',pct(change(c.cvr,p.cvr)),'cvr'):'')+
 '</div>'+panel('渠道与商品明细','点一行筛选当前看板',operatingTable(),'<div class="buttons">'+b('按商品','group','sku',S.survey==='sku'?'primary':'')+b('按渠道','group','c',S.survey==='c'?'primary':'')+'</div>','gel-table');
}
function contribution(){
 const r=financialRows('delta'), chosen=S.plan?r.find(p=>p.id===S.plan):null, first=chosen||r[0], net=r.reduce((a,p)=>a+p.delta,0);
 const others=first?net-first.delta:0;
 const title='<div class="contrib-head"><h2>计划花费增量</h2><span class="scope">总增量 <b>'+diff(net,0).replace(/^([+−])/,'$1¥')+'</b></span>'+(first&&net>0&&first.delta>=0?'<span class="scope">'+first.id+' 占 <b>'+N(first.delta/net*100,1)+'%</b></span>':'')+'</div>';
 const ent=(z,rest=false)=>{const vv=rest?others:z.delta, width=Math.max(2,Math.abs(vv)/Math.max(1,Math.abs(first.delta),Math.abs(others))*100);const cls=rest?'other':'lead'; return '<button '+attrs(rest?'showPlans':'gelPlan',rest?'':z.id)+' class="contrib-row" '+(!rest?'aria-pressed="'+(S.plan===z.id)+'"':'')+'><span>'+ (rest?'其他计划':z.id)+'</span><span class="bar-line"><span class="bar '+cls+'" style="width:'+width+'%"></span><span class="bar-text '+cls+'">'+diff(vv,0).replace(/^([+−])/,'$1¥')+'</span></span></button>';};
 return title+(first?'<div class="contrib-rows">'+ent(first)+ent(first,true)+'</div>':'<p class="empty">当前范围暂无可比计划。可返回罗盘更改筛选。</p>')+
 (S.showPlans?'<div class="plan-chooser" aria-label="全部计划">'+r.map(p=>b(p.id+' · '+diff(p.delta,0)+' 元','gelPlan',p.id,S.plan===p.id?'mint-pill':'','aria-pressed="'+(S.plan===p.id)+'"')).join('')+'</div>':'');
}
function picked(ms){
 if(!S.plan)return '';
 if(!ms.length)return '<p class="empty">当前计划在该区间没有可看的素材。</p>';
 const m=ms.find(q=>q.id===S.material);
 if(!m)return '<section class="material-stage"><h3>选择素材查看来源</h3><div class="material-picks">'+ms.map(x=>b(x.id+' · '+x.type,'material',x.id)).join('')+'</div></section>';
 return '<section class="material-stage" id="chosen-material"><h3 class="sr">选中素材</h3><div class="selected-material"><button class="selected-name plain" '+attrs('material','')+' aria-label="取消选择 '+m.id+'"><span class="down-chevron">⌄</span><i></i>'+m.id+' · '+m.claims.replace(/^包含/,'')+'</button>'+b(S.showRaw?'收起原始记录':'查看原始记录','toggleRaw','','textlink','aria-expanded="'+!!S.showRaw+'"')+'</div>'+
 '<div class="source-list"><div><span class="source-icon">'+icon('audio')+'</span><strong>素材承诺</strong><span>· '+m.claims.replace(/^包含/,'')+'</span></div><div><span class="source-icon">'+icon('carton')+'</span><strong>实际落地</strong><span>· 商品 '+m.version+'</span></div></div>'+
 (S.showRaw?'<div class="raw-drawer"><h3>'+m.id+' · '+m.sku+' · '+m.version+'</h3><p>'+m.type+' / '+m.claims+'</p>'+m.records.map(x=>'<div><code>'+x.key+'</code><span>'+day(x.day)+' · '+money(x.sp)+' · ROI '+N(ratio(x.gmv,x.sp),2)+'</span></div>').join('')+'</div>':'')+
 '<details class="material-other"><summary>比较同计划其他素材</summary>'+scatter(ms)+materialTable(ms)+'</details></section>';
}
function gelEvent(){
 const [v,p]=compare(), ms=materials(),selected=ms.find(q=>q.id===S.material);
 return crumb('投放效率异常')+compactTitle('ROI 异常下钻',queryContext(),'<p class="case-metrics">ROI '+N(p.roi,2)+' → '+N(v.roi,2)+' <span>·</span> 消耗 '+pct(change(v.sp,p.sp),0)+'</p>')+
 '<section class="surface event-surface">'+contribution()+picked(ms)+'</section>'+
 '<div class="action-row">'+mainBack()+(selected?b('开始 Agent 调查 '+icon('arrow'),'start','','primary'):null||'')+'</div>';
}
function progressStrip(){
 const labels=['定位增量','核对证据','复核对照'];
 return '<div class="short-progress" aria-label="调查进度">'+labels.map((label,i)=>'<span class="'+((S.progress>=3||S.progress>i+1)?'complete-step':S.progress===i+1?'current-step':'')+'"><i>'+((S.progress>=3||S.progress>i+1)?'✓':i+1)+'</i>'+label+'</span>').join('')+'</div>';
}
function agentView(){
 return crumb('Agent 调查')+compactTitle('ROI 异常调查',queryContext(S.runPlan),'<p class="case-metrics">已选择 '+(S.runMaterial||'无法计算')+' <span>·</span> 当前模拟调查</p>')+
 progressStrip()+'<div class="agent-surface">'+agentPanel()+'</div><div class="action-row">'+mainBack('返回异常下钻','returnEvent')+'</div>';
}
function reviewView(){
 if(!S.review||S.progress<4)return agentView();
 const m=S.path==='material', n=S.runMaterial||'无法计算';
 return crumb('人工审核')+compactTitle('人工审核',queryContext(S.runPlan),'<p class="case-metrics">核对建议再决定，调查不会自动改变投放。</p>')+
 panel(m?'暂时停用素材 '+n:'记录待补查',m?'只处置该素材，保留其他计划和素材。':'当前证据还不能支撑处置。','<div class="review-content">'+
 '<p><span class="proof-label">处理对象</span> <strong>'+n+'</strong> · '+(S.runPlan||'无法计算')+' · '+scopeName()+'</p>'+
 '<div class="review-evidence"><span class="source-icon">'+icon('check')+'</span><div><b>已核实</b><p>'+(m?'素材 M01 承诺进阶音频；商品 V02 仅含基础练习。':'已核对该范围的现有数据，没有确认单一素材为因。')+'</p></div></div>'+
 '<p class="notice">证据缺口：'+(m?'确有权益错配，但不能据此确认 ROI 下跌原因。':'待补充同类计划和归因回补。')+'</p></div>',
 '<span class="scope">仅模拟</span>','review-surface')+
 '<div class="action-row review-actions">'+mainBack('返回调查','returnAgent')+'<div class="buttons">'+b('驳回建议','decide','rejected')+b('要求补查','decide','more')+(m?b('批准模拟处置 '+icon('arrow'),'decide','approved','primary'):'')+'</div></div>';
}
function watchView(){
 const a=metrics(S.beforeWatch?.start??29,S.beforeWatch?.end??35), v=metrics(S.start,S.end);
 return crumb('7 天回看')+compactTitle('7 天回看',queryContext(S.runPlan),'<p class="case-metrics">修改后观察同一批指标，区分变化和归因结论。</p>')+
 '<div class="priority-strip watch-strip"><span class="priority-words"><i></i><b>已记录模拟处置</b><span class="prior-detail"> · M01 观察期投放花费为 ¥0</span></span><span class="scope">D36–42 观察期</span></div>'+
 gelRoiPanel()+panel('处置前后对比','同一筛选范围；观察期末两天归因暂估。','<div class="review-content"><p>ROI <strong>'+N(a.roi,2)+' → '+N(v.roi,2)+'</strong></p><p class="notice">这段观察可用来决定下一步，不能单凭变化确认下跌的原因。</p></div>','','gel-table')+
 '<div class="action-row">'+mainBack()+b('查看调查记录','history','','plain')+'</div>';
}
function filterFor(){
 return !S.showFilters?'':'<dialog id="filter-dialog" aria-labelledby="filter-title"><div class="filter-dialog-head"><h2 id="filter-title">筛选经营数据</h2>'+b('关闭','closeFilter','','plain')+'</div><div class="filters sheet-filters">'+params()+'</div>'+b('查看结果','closeFilter','','primary')+'</dialog>';
}


'use strict';
/* Offline decision support on the current view. No write to investigation records. */
const diagNames={stock:'库存风险',cvr:'支付转化'};
const dv=n=>Number.isFinite(n)?N(n,1)+' 天':'没有可估算的天数';
const rateLabel=n=>Number.isFinite(n)?N(n*100,2)+'%':'没有访客，无法计算';
function stockDiagnosis(){
 const ed=Math.min(S.end,35), available=D.inventory.filter(r=>r.day===ed&&(S.sku==='all'||S.sku===r.sku));
 const row=available.find(r=>r.sku===S.stockSku)||available.find(r=>r.sku==='SKU-118')||available[0];
 if(!row)return {title:'这个范围没有库存快照',context:day(ed),lead:'换一个商品或时间再诊断。',cards:[],action:'查看库存明细'};
 const product=name(D.skus,row.sku), days=ratio(row.units,row.rate), wait=Math.max(0,row.eta-ed);
 const baseline=D.inventory.find(x=>x.sku===row.sku&&x.day===ed-7);
 const baselineDays=baseline?ratio(baseline.units,baseline.rate):NaN;
 const noCalc=!Number.isFinite(days), gap=noCalc?null:Math.max(0,wait-days);
 const past=row.eta<=ed;
 const title=noCalc?'缺少日均销量，暂不能判断':past?'到货日期已到，先核实是否入库':gap>0?'预计有 '+N(gap,1)+' 天库存缺口':'按当前销量，可覆盖到货前的窗口';
 const lead=noCalc?'先核对日均销量记录，再估算可售天数。':past?'计划到货日期已经到达。这份库存快照不能证明补货已入库。':gap>0?'现有库存预计可售 '+dv(days)+'，距离预计到货 '+dv(wait)+'。先确认能否提前补货，或是否有可调拨的库存。':'现有库存预计可售 '+dv(days)+'，距离预计到货 '+dv(wait)+'。继续跟踪销量和到货时间。';
 const history=Number.isFinite(baselineDays)?'七天前同一商品预计可售 '+dv(baselineDays)+'；本日为 '+dv(days)+'。':'未找到七天前可比较的库存快照。';
 const cards=[
  proof(row.key,'核对现货与日均销量',product+'当日可售 '+N(row.units)+' 件；近 7 日日均销量 '+N(row.rate)+' 件。'+(noCalc?'日均销量为零，无法换算可售天数。':'以现有库存除以日均销量，预计可售 '+dv(days)+'。')),
  proof(row.key,'比对补货时间与数量','预计 '+day(row.eta)+' 到仓 '+N(row.qty)+' 件。'+(past?'需查实际入库状态。':'以本次快照计算，距预计到货还有 '+dv(wait)+'。')),
  proof(baseline?.key||'','比较前一周库存',history,'按商品统计，不拆到渠道。估算沿用当前销量，未计入后续销量变化。')];
 return {title,context:product+' · '+day(ed),lead,cards,action:'查看库存和补货明细'};
}
function conversionDiagnosis(){
 const [curr,base]=compare(),[a,z]=bounds(),detail=Math.min(S.end,Math.max(S.start,S.cvDay||S.end));
 const nowRows=tx(S.start,S.end),baseRows=tx(a,z),daily=tx(detail,detail);
 const uvChange=change(curr.uv,base.uv),cvrChange=change(curr.cvr,base.cvr);
 const baseComparable=baseRows.length&&base.uv>0, currentComparable=nowRows.length&&curr.uv>0;
 const weak=!baseComparable||!currentComparable;
 const title=weak?'当前范围缺少可比较的转化样本':cvrChange<0&&Math.abs(uvChange)<=5?'访客变化不大，支付转化走低':cvrChange<0?'支付转化走低，访客也有变化':cvrChange>0?'支付转化比前期提高':'支付转化与前期持平';
 const lead=weak?'选择有访客数据、且有可比前期的范围再判断。':(cvrChange<0&&Math.abs(uvChange)<=5?'先查商品详情和支付环节，不能只把变化归到引流。':cvrChange<0?'分开排查流量和支付环节，先确定两者各自变化。':'目前没有显示支付转化下降，仍可核对单日线索。');
 const chosen=(S.sku==='all'||S.sku==='SKU-209');
 const v=chosen?D.versions.filter(x=>x.sku==='SKU-209'&&x.day<=detail).at(-1):null;
 const ticket=chosen?D.tickets.find(x=>x.day===detail&&x.sku==='SKU-209'):null;
 const compareText=weak?'当前或对照区间没有有效访客基数，无法计算变化。':'访客'+pctSentence(uvChange)+'；支付转化率'+pctSentence(cvrChange)+'（相对前期），相差 '+diff((curr.cvr-base.cvr)*100,2)+' 个百分点。';
 const cardLine=chosen?
 [(v?v.note:'当天没有可关联的详情版本。'),ticket?'当天记录 '+N(ticket.count)+' 件音频领取咨询。':'当天没有可关联的音频领取咨询记录。'].join(' '):
 '当前商品没有关联的详情变更或客服记录，不能把其他商品的线索套用在这里。';
 const cards=[
  proof([...nowRows.slice(0,2),...baseRows.slice(0,2)].map(r=>r.key).join(' / '),'区分访客和支付转化','访客 '+(baseRows.length?N(base.uv)+' → ':'没有可比较的前期；本期 ')+N(curr.uv)+'；支付 '+(baseRows.length?N(base.paid)+' → ':'本期 ')+N(curr.paid)+'。支付转化 '+rateLabel(base.cvr)+' → '+rateLabel(curr.cvr)+'。'+compareText,baseRows.length?'前期为 '+rangeName(a,z)+'；本期为 '+rangeName(S.start,S.end)+'。':'当前区间之前没有可比记录。'),
  proof(daily.slice(0,3).map(r=>r.key).join(' / '),'复核'+day(detail)+'的走势',daily.length?'当天访客 '+N(sum(daily,'uv'))+'；支付 '+N(sum(daily,'paid'))+'。可点趋势图的其他日期重新核对。':'当前筛选没有当天明细。'),
  proof([v?.id,ticket?.key].filter(Boolean).join(' / '),'核对详情改动与客服线索',cardLine,chosen?'客服与详情记录只适用于听力精练套装，按商品统计，不能拆到渠道，也不能单凭时间重合证明转化下降原因。':'可先切换到有业务记录的商品做对照。')];
 return {title,context:(S.sku==='all'?'全部商品':name(D.skus,S.sku))+' · '+(S.c==='all'?'全部渠道':name(D.chans,S.c))+' · '+rangeName(S.start,S.end),lead:weak?lead:'访客'+pctSentence(uvChange)+'，支付转化率'+pctSentence(cvrChange)+'。'+lead,cards,action:'查看转化趋势和线索'};
}
function diagnostic(kind){
 const opened=S.diagOpen?.[kind];
 const label=kind==='stock'?'让 AI 判断会不会缺货':'让 AI 区分流量和转化';
 const content=opened?(kind==='stock'?stockDiagnosis():conversionDiagnosis()):null;
 const toggle=b(opened?'收起 AI 诊断':label,'diagToggle',kind,opened?'plain':'primary','aria-expanded="'+!!opened+'" aria-controls="diagnosis-result"');
 const body=content?'<div id="diagnosis-result" class="diagnosis-result" aria-live="polite"><p class="diagnosis-context">'+html(content.context)+'</p><h3>'+html(content.title)+'</h3><p class="diagnosis-lead">'+html(content.lead)+'</p><div class="details">'+content.cards.join('')+'</div><div class="action-row">'+b(content.action,'diagSource',kind,'plain')+'</div></div>':'<div id="diagnosis-result" hidden></div>';
 return '<section class="surface diagnosis" aria-labelledby="diagnosis-heading"><div class="diagnosis-top"><div><p class="diagnosis-tag">AI 诊断 · 本地模拟</p><h2 id="diagnosis-heading">'+diagNames[kind]+'怎么判断？</h2><p>'+(kind==='stock'?'按当前选中的商品，核对库存、销量和到货时间。':'按当前筛选比较两期数据，再看选中日期的业务线索。')+'</p></div>'+toggle+'</div>'+body+'</section>';
}
function panelWithDiagnostic(page,kind){return page.replace('<div class="layout">',diagnostic(kind)+'<div class="layout" id="diagnosis-source" tabindex="-1">');}
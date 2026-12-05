
'use strict';

/* Evidence Dossier layer: keeps the current business datasets and decision flow,
   while restoring the original claim ↔ SVG graph ↔ evidence-ledger interaction. */

const INV_MEMBER_RECORDS = [
 {id:'M-101',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'无咨询，当天完成兑换并开始首学'},
 {id:'M-102',channel:'直播间成交',step:'兑换码未找到',activated:false,blocker:'redeem',ticket:'买了卡但找不到兑换码在哪里填'},
 {id:'M-103',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'次日激活并完成词汇体验'},
 {id:'M-104',channel:'直播间成交',step:'兑换码未找到',activated:false,blocker:'redeem',ticket:'短信兑换链接过期，重找入口太难'},
 {id:'M-105',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-106',channel:'直播间成交',step:'注册后未进课',activated:false,blocker:'onboard',ticket:'登录进首页不知道先点哪个模块'},
 {id:'M-107',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-108',channel:'直播间成交',step:'兑换码未找到',activated:false,blocker:'redeem',ticket:'下单后不知道还要下载独立 APP 绑定'},
 {id:'M-109',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-110',channel:'商品卡成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-111',channel:'直播间成交',step:'兑换码未找到',activated:false,blocker:'redeem',ticket:'客服发了三步说明，家长看晕搁置'},
 {id:'M-112',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-113',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-114',channel:'直播间成交',step:'注册后未进课',activated:false,blocker:'onboard',ticket:'绑定完卡后首页引导步骤过多'},
 {id:'M-115',channel:'商品卡成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-116',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-117',channel:'直播间成交',step:'兑换码未找到',activated:false,blocker:'redeem',ticket:'在订单页反复点不到兑换入口'},
 {id:'M-118',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-119',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-120',channel:'商品卡成交',step:'暂未空出时间',activated:false,blocker:'timing',ticket:'计划周末再陪孩子开始'},
 {id:'M-121',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-122',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-123',channel:'商品卡成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-124',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'},
 {id:'M-125',channel:'直播间成交',step:'首次学习完成',activated:true,blocker:'none',ticket:'正常激活'}
];

const INV_MEMBER_NODES = [
 {id:'funnel',x:24,y:30,w:270,h:78,tag:'01 · 确定性漏斗',title:'订单 → 兑换 → 首次学习',meta:'25 条脱敏样本',kind:'source'},
 {id:'inactive',x:406,y:30,w:270,h:78,tag:'02 · 未激活切片',title:'筛选 7 日内未首学样本',meta:'activated === false',kind:'signal'},
 {id:'redeem',x:24,y:230,w:270,h:82,tag:'03A · 客服归类',title:'兑换码入口与绑定卡点',meta:'5 条样本',kind:'evidence'},
 {id:'onboard',x:406,y:230,w:270,h:82,tag:'03B · 客服归类',title:'首次进课引导断层',meta:'2 条样本',kind:'evidence'},
 {id:'gate',x:205,y:470,w:290,h:76,tag:'05 · WAITPOINT',title:'人工签批：改写入口与首学引导',meta:'等待负责人决策',kind:'gate',isGate:true}
];
const INV_MEMBER_EDGES = [
 {from:'funnel',to:'inactive',label:'筛选'},
 {from:'inactive',to:'redeem',label:'卡点归类'},
 {from:'inactive',to:'onboard',label:'卡点归类'},
 {from:'redeem',to:'gate',label:'干预建议'},
 {from:'onboard',to:'gate',label:'干预建议'}
];
const INV_MEMBER_CLAIMS = [
 {id:'c1',code:'CLAIM 01',title:'未激活样本集中卡在兑换码入口',body:'未激活订单关联客服文本后，主要阻塞发生在找到兑换码并完成绑定这一前置步骤。',nodes:['funnel','inactive','redeem'],filter:r=>r.blocker==='redeem'},
 {id:'c2',code:'CLAIM 02',title:'少量用户绑定后停在首学引导',body:'已完成注册绑定的未激活样本中，反馈集中在首页模块过多、缺少直达首次学习的引导。',nodes:['inactive','onboard'],filter:r=>r.blocker==='onboard'},
 {id:'c3',code:'CLAIM 03',title:'先改入口与首学步数，再触发定向回访',body:'缩短兑换码直达路径与首学步骤，覆盖可干预卡点；自然延迟样本不强行打扰。',nodes:['funnel','inactive','redeem','onboard','gate'],filter:r=>['redeem','onboard'].includes(r.blocker)}
];
const INV_MEMBER_ACTIONS = [
 {id:'simplify-redeem',label:'简化直播间订单页兑换码直达入口',checked:true},
 {id:'shorten-onboard',label:'压缩绑定后进入首次学习的引导步数',checked:true}
];
const INV_FLOW_ARTIFACTS = [
 {id:'Q-01',node:'trigger',title:'异常触发信号（规则阈值）',source:'经营监控',detail:'监控规则捕捉到投放消耗与后端转化走势出现背离，建立调查档案并挂起自动扩量动作。'},
 {id:'Q-02',node:'plan',title:'投放计划结构变更记录',source:'投放平台',detail:'核查新增计划与稳定计划的定向、预算和出价差异，避免模型盲目扫描全量数据。'},
 {id:'Q-03',node:'creative',title:'在投视频素材与口播抽检',source:'素材库',detail:'将高消耗素材与对照素材并列，检查口播卖点、商品权益和落地页承诺是否一致。'},
 {id:'Q-04',node:'version',title:'商品权益版本快照',source:'商品中心',detail:'核对异常期实际承接的商品版本、权益清单和版本生效时间。'},
 {id:'Q-05',node:'cross',title:'跨系统归因交叉印证单',source:'证据归因',detail:'把计划日志、素材语义和商品权益版本关联，区分直接证据、反证和仍待核验的解释。'},
 {id:'WP-01',node:'gate',title:'人工预算与停投审批关口',source:'WAITPOINT',detail:'涉及预算调整与计划启停，Agent 只形成处置建议；执行前必须由负责人签批。'}
];

const invEsc = value => html(String(value ?? ''));
const invArtifactNote = id => INV_FLOW_ARTIFACTS.find(a=>a.id===id)?.detail||'';
const invNewGraphState = () => ({activeClaimId:'c3',filterClaim:false,selectedNodeId:null,selectedEvidenceId:null,evidenceFilter:'all',zoom:100,search:'',rawOpen:false,actions:{}});
const invState = () => {
 if(!S.invGraph){S.invGraphByCase||={};S.invGraph=S.invGraphByCase[S.invCase||'campaign-workflow']||invNewGraphState();}
 return S.invGraph;
};
function invSetCase(next){
 S.invGraphByCase||={};
 const current=S.invCase||'campaign-workflow';
 if(S.invGraph)S.invGraphByCase[current]=S.invGraph;
 S.invCase=next;
 S.invGraph=S.invGraphByCase[next]||invNewGraphState();
 S.invGraphByCase[next]=S.invGraph;
}
const invMemberState = () => S.invMemberState ||= {caseId:'MEMBER-ACTIVATION-01',activeClaimId:'c3',filterClaim:false,selectedNodeId:null,selectedEvidenceId:null,approved:false,decision:null,reviewChoice:'approved',actions:Object.fromEntries(INV_MEMBER_ACTIONS.map(a=>[a.id,a.checked])),history:[]};
const invDefaultActions = kind => kind==='member'
 ? Object.fromEntries(INV_MEMBER_ACTIONS.map(a=>[a.id,a.checked]))
 : kind==='channel'
 ? {'review-source':true,'retain-evidence':true}
 : {'pause-drift':true,'keep-log':true};
const invCampaignActions = () => {
 const g=invState();
 if(!g.actions || !Object.keys(g.actions).length)g.actions=invDefaultActions('campaign');
 return g.actions;
};
const invIsMember = () => S.invCase==='member-activation';
const invIsChannel = () => S.invCase==='channel';
const invMemberStats = () => {
 const total=INV_MEMBER_RECORDS.length, active=INV_MEMBER_RECORDS.filter(r=>r.activated).length;
 const inactive=INV_MEMBER_RECORDS.filter(r=>!r.activated);
 return {total,active,inactive:inactive.length,redeem:inactive.filter(r=>r.blocker==='redeem').length,onboard:inactive.filter(r=>r.blocker==='onboard').length,timing:inactive.filter(r=>r.blocker==='timing').length,rate:Math.round(active/total*100)};
};
const invApproved = () => invIsMember()
 ? !!invMemberState().approved
 : invIsChannel()
 ? xs().run?.review==='approved'
 : S.decision==='approved'||S.records?.some(r=>r.caseId===S.caseId&&r.status==='approved');
const invCampaignModel = () => {
 const a=S.analysis;
 if(!a)return null;
 const bad=a.bad, version=bad?D.versions.find(v=>v.sku===bad.sku&&v.version===bad.version):null;
 const ref=a.ref, chosen=a.chosen, approved=invApproved();
 const planTitle=chosen?chosen.id+' · '+lot(chosen.id):S.runPlan||'当前筛选范围';
 const delta=a.spend-a.prior;
 const materialMismatch=a.mode==='material'&&!!bad;
 const nodes=[
  {id:'trigger',x:225,y:18,w:250,h:72,tag:'01 · 异常信号',title:'投放与后端转化背离',meta:'经营监控 · '+rangeName(S.start,S.end),kind:'signal'},
  {id:'plan',x:18,y:150,w:282,h:78,tag:'02A · 计划核查',title:'计划日志 · '+(chosen?.id||S.runPlan||'当前计划'),meta:'预算、定向与花费变化 · '+(chosen?.id||S.runPlan||'当前计划'),kind:'business'},
  {id:'creative',x:400,y:150,w:282,h:78,tag:'02B · 素材核查',title:bad?'素材抽检 · '+bad.id:'抽检口播卖点与落地页',meta:bad?asset(bad.id)+' · 已抽检':'等待素材核查',kind:'business'},
  {id:'budget',x:18,y:294,w:282,h:78,tag:'SOURCE · 投放日志',title:'花费增量 '+(Number.isFinite(delta)?money(delta):'待核算'),meta:a.mainKeys?.length?a.mainKeys.slice(0,2).join(' / '):'暂无原始记录',kind:'evidence'},
  {id:'version',x:400,y:294,w:282,h:78,tag:'SOURCE · 商品中心',title:version?'商品权益版本 · '+bad.version:'商品权益版本对照',meta:version?bad.sku+' · '+version.benefit:'当前没有已确认的版本错配',kind:'evidence'},
  {id:'cross',x:200,y:432,w:300,h:78,tag:'04 · 交叉验证',title:materialMismatch?'素材承诺与商品权益交叉验证':'归因完整性与对照核查',meta:ref?'对照素材 '+ref.id+' · '+(a.refROI==null?'ROI 待计算':N(a.refROI,2)):'尚无直接对照素材',kind:'diagnosis'},
  {id:'gate',x:200,y:550,w:300,h:70,tag:'05 · WAITPOINT',title:'人工签批 · 处置建议',meta:approved?'已批准并归档':'等待负责人决策',kind:'gate',isGate:true}
 ];
 const edges=[
  {from:'trigger',to:'plan',label:'核查'},
  {from:'trigger',to:'creative',label:'核查'},
  {from:'plan',to:'budget',label:'记录'},
  {from:'creative',to:'version',label:'比对'},
  {from:'budget',to:'cross',label:'交叉印证'},
  {from:'version',to:'cross',label:'待确认',pending:!materialMismatch},
  {from:'cross',to:'gate',label:'人工决策'}
 ];
 const claims=[
  {id:'c1',code:'CLAIM 01',title:'计划花费增量已定位',body:'按同一计划比较基准区间与异常区间，定位本轮主要花费变化及其原始记录。',nodes:['trigger','plan','budget'],evidence:['Q-01','Q-02']},
  {id:'c2',code:'CLAIM 02',title:materialMismatch?'素材承诺与商品权益版本不一致':'素材权益错配尚未得到确认',body:materialMismatch?'素材口播引用的权益与实际承接版本不一致；商品版本记录可回查。':'当前调查没有确认素材承诺与商品权益存在错配，不把同期变化直接写成原因。',nodes:['creative','version'],evidence:['Q-03','Q-04']},
  {id:'c3',code:'CLAIM 03',title:materialMismatch?'对照素材完成交叉验证':'当前证据不足以支持单一原因归因',body:materialMismatch?(ref?'对照素材使用相同商品版本但未出现相同权益承诺；该错配成立，但不能解释全部 ROI 变化。':'当前范围未找到直接对照素材，仍需补充证据。'):'保留异常线索，继续核对同类计划、归因回补与成熟样本。',nodes:['trigger','plan','creative','budget','version','cross','gate'],evidence:['Q-05','WP-01']}
 ];
 const evidence=[
  {id:'Q-01',node:'trigger',claimIds:['c1'],title:'异常触发信号',source:'经营监控',record:'ALERT-ROI-D29-D35',status:'support',detail:'异常区间 '+rangeName(S.start,S.end)+'。当前 ROI '+N(compare()[0].roi,2)+'，前一等长区间 '+N(compare()[1].roi,2)+'；系统据此建立调查档案。'+invArtifactNote('Q-01')},
  {id:'Q-02',node:'plan',claimIds:['c1'],title:'投放计划结构变更记录',source:'投放平台',record:(a.mainKeys||[]).slice(0,3).join(' / ')||'PLAN-'+(S.runPlan||'UNKNOWN'),status:'support',detail:'计划 '+planTitle+'：基准期花费 '+money(a.prior)+'，异常期花费 '+money(a.spend)+'，变化 '+money(delta)+'。原始样本键 '+(a.mainKeys||[]).join(' / ')+'。'+invArtifactNote('Q-02')},
  {id:'Q-03',node:'creative',claimIds:['c2'],title:'在投视频素材与口播抽检',source:'素材库',record:bad?.key||'CREATIVE-'+(S.runMaterial||'PENDING'),status:bad?'support':'pending',detail:bad?'素材 '+bad.id+' 的口播承诺为「'+bad.claims+'」，商品 '+bad.sku+'，落地版本 '+bad.version+'。'+invArtifactNote('Q-03'):'当前没有确认的权益错配素材，需继续抽检口播和落地页。'+invArtifactNote('Q-03')},
  {id:'Q-04',node:'version',claimIds:['c2'],title:'商品权益版本快照',source:'商品中心',record:version?.id||'VERSION-PENDING',status:'pending',detail:version?'版本 '+version.version+' 于第 '+version.day+' 天生效，权益为「'+version.benefit+'」。'+version.note:'当前没有与异常素材匹配的商品版本证据。'},
  {id:'Q-05',node:'cross',claimIds:['c3'],title:'跨系统归因交叉印证单',source:'证据归因',record:(a.refKeys||[]).slice(0,3).join(' / ')||'CROSS-CHECK-PENDING',status:materialMismatch&&ref?'support':'pending',detail:materialMismatch?(ref?'对照素材 '+ref.id+' 的卖点为「'+ref.claims+'」，商品版本一致。对照 ROI '+(a.refROI==null?'待计算':N(a.refROI,2))+'。该证据支持错配存在，但不代表它解释全部回报变化。':'缺少同版本对照素材，不能完成排除性验证。'):'当前证据尚不足以形成单一原因归因。'+invArtifactNote('Q-05')},
  {id:'WP-01',node:'gate',claimIds:['c3'],title:'人工预算与停投审批关口',source:'WAITPOINT',record:S.caseId||'WAITPOINT',status:approved?'support':'pending',detail:'拟处置动作：暂停口径漂移的异常消耗组；留存本次证据链并同步素材复盘清单。所有外部动作均等待人工批准。'}
 ];
 const actions=invCampaignActions();
 const exclusions=[
  {ok:!!ref,text:ref?'已找到同商品版本对照素材':'尚无直接对照素材，不能排除其他原因'},
  {ok:!!a.mainKeys?.length,text:a.mainKeys?.length?'计划判断挂接原始投放记录':'计划原始记录不足'},
  {ok:materialMismatch,text:materialMismatch?'商品权益版本差异已定位，待人工复核':'素材权益错配仍待核验'}
 ];
 const status=S.view==='result'?(S.decision==='approved'?'已签批归档':'已结束，未采取动作'):S.view==='review'?'待人工签批':S.needsFollowup?'待补查':S.progress>=3?'待人工复核':'调查中';
 const phase=S.view==='review'?5:S.view==='result'?5:S.progress>=3?4:S.progress>=2?3:2;
 return {kind:'campaign',caseId:S.caseId||'CAMPAIGN-ROI',title:'投放 ROI 异常调查',subtitle:'消耗与后端转化走势出现背离',scope:'异常期 D'+S.start+'—D'+S.end,status,headerStatus:S.view==='agent'?'调查中':status,phase,approved,nodes,edges,claims,evidence,actions,judgement:materialMismatch?'素材承诺与商品权益口径存在不一致，已通过商品版本和对照素材交叉核验；是否暂停异常消耗组仍由负责人决定。':a.mode==='missing'?'双期投放样本不足，当前无法建立可靠对照。建议补齐同口径数据后再形成处置建议。':'计划与成本变化已经定位，但尚无证据支持单一素材为原因。保留异常线索，继续补查。',exclusions,memberStats:null};
};
const invMemberModel = () => {
 const m=invMemberState(), stats=invMemberStats(), approved=m.approved;
 const claims=INV_MEMBER_CLAIMS.map(c=>({...c,evidence:INV_MEMBER_RECORDS.filter(c.filter).map(r=>r.id)}));
 const evidence=INV_MEMBER_RECORDS.map(r=>({
  id:r.id,node:r.activated?'funnel':r.blocker==='redeem'?'redeem':r.blocker==='onboard'?'onboard':'inactive',
  claimIds:r.blocker==='redeem'?['c1','c3']:r.blocker==='onboard'?['c2','c3']:[],
  title:r.step,source:r.channel,record:r.id,status:['redeem','onboard'].includes(r.blocker)?'support':r.blocker==='timing'?'pending':'normal',
  detail:r.ticket,member:r
 }));
 const actions=m.actions||invDefaultActions('member');
 const phase=approved||S.view==='result'||S.view==='review'?5:4;
 return {kind:'member',caseId:'MEMBER-ACTIVATION-01',title:'会员 7 日激活断层调查',subtitle:'订单、兑换、APP 首次学习 · 25 条脱敏样本',scope:'会员激活 · 购买后 7 日',status:approved?'已签批归档':m.decision==='rejected'?'已驳回建议':m.decision==='more'?'待补查':S.view==='review'?'待人工签批':'待人工复核',phase,approved,nodes:INV_MEMBER_NODES,edges:INV_MEMBER_EDGES,claims,evidence,actions,judgement:'25 条样本中有 '+stats.inactive+' 条未激活，其中 '+stats.redeem+' 条卡在兑换码入口、'+stats.onboard+' 条卡在首次进课引导、'+stats.timing+' 条属于自然延迟。建议优先处理可干预卡点。',exclusions:[{ok:true,text:'自然延迟样本不纳入强制回访'},{ok:true,text:'未激活状态与客服反馈逐条关联'},{ok:approved,text:approved?'入口与首学引导方案已签批':'入口与首学引导方案待签批'}],memberStats:stats};
};
const invChannelModel = () => {
 const c=xs(), r=c.run;
 if(!r)return null;
 const sc=r.scope, result=r.result, configs=X.configs;
 const nodes=[
  {id:'trigger',x:225,y:18,w:250,h:72,tag:'01 · 异常信号',title:'多源经营数据出现背离',meta:xProd(sc.sku)+' · '+xDate(sc.start,sc.end),kind:'signal'},
  {id:'red',x:18,y:150,w:282,h:78,tag:'02A · 内容需求',title:'小红书 · 触达与搜索',meta:'收藏、搜索、笔记点击',kind:'business'},
  {id:'tao',x:400,y:150,w:282,h:78,tag:'02B · 货架成交',title:'淘宝 · 加购到支付',meta:'访客、加购、支付与优惠规则',kind:'business'},
  {id:'jd',x:18,y:294,w:282,h:78,tag:'02C · 履约售后',title:'京东 · 退款与履约',meta:'成熟订单、退款原因、时效变更',kind:'evidence'},
  {id:'crm',x:400,y:294,w:282,h:78,tag:'02D · 私域服务',title:'企微／CRM · 服务与复购',meta:'触达、咨询、成熟复购批次',kind:'evidence'},
  {id:'cross',x:200,y:432,w:300,h:78,tag:'04 · 跨源印证',title:result.title,meta:'保持平台口径独立，不跨平台拼接用户',kind:'diagnosis'},
  {id:'gate',x:200,y:550,w:300,h:70,tag:'05 · WAITPOINT',title:'人工签批 · 来源级处置',meta:r.review==='approved'?'已批准模拟跟进':'等待负责人决策',kind:'gate',isGate:true}
 ];
 const edges=[
  {from:'trigger',to:'red',label:'查需求'},
  {from:'trigger',to:'tao',label:'查成交'},
  {from:'red',to:'jd',label:'对照'},
  {from:'tao',to:'crm',label:'补充'},
  {from:'jd',to:'cross',label:'售后印证'},
  {from:'crm',to:'cross',label:'服务线索'},
  {from:'red',to:'cross',label:'需求背景'},
  {from:'tao',to:'cross',label:'漏斗核验'},
  {from:'cross',to:'gate',label:'人工决策'}
 ];
 const claims=[
  {id:'c1',code:'CLAIM 01',title:'四源数据按同一商品与时间窗口核对',body:'小红书、淘宝、京东和企微 CRM 各自保留原始口径，不把内容互动、货架订单和私域触达拼成同一用户链路。',nodes:['trigger','red','tao','jd','crm'],evidence:configs.map(x=>'CH-'+x.id)},
  {id:'c2',code:'CLAIM 02',title:result.title,body:result.note,nodes:['tao','jd','cross'],evidence:['CH-tao','CH-jd','CH-CROSS']},
  {id:'c3',code:'CLAIM 03',title:'处置只针对有直接证据的来源',body:'没有同时出现足量样本、明确业务变更和一致结果的来源，只保留异常线索，不输出确定性归因。',nodes:['red','crm','cross','gate'],evidence:['CH-red','CH-crm','CH-CROSS','WP-01']}
 ];
 const evidence= result.links.map(l=>{
  const st=xStats(l.id,sc.sku,sc.start,sc.end), events=(result.events||[]).filter(e=>e.source===l.id);
  const keys=[...events.map(e=>e.key),...(st?.rows||[]).slice(0,2).map(e=>e.key),...(st?.returns||[]).slice(0,2).map(e=>e.key)].filter(Boolean);
  const direct=result.watchSource===l.id;
  return {id:'CH-'+l.id,node:l.id,claimIds:['c1',...(direct?['c2']:[])],title:l.title,source:xSource(l.id).name,record:keys.join(' / ')||'当前范围无原始行',status:direct?'support':'pending',detail:l.body+(events.length?' '+events.map(e=>e.title).join('；'):'')+' '+xEscapeNote(l.id)};
 });
 evidence.push({id:'CH-CROSS',node:'cross',claimIds:['c2','c3'],title:'跨源调查结论',source:'Agent 调查',record:'CHANNEL-CROSS-'+r.id,status:result.eligible?'support':'pending',detail:result.note});
 evidence.push({id:'WP-01',node:'gate',claimIds:['c3'],title:'人工来源级处置关口',source:'WAITPOINT',record:r.id,status:r.review==='approved'?'support':'pending',detail:'仅批准当前来源的模拟跟进，不改变外部平台数据。'});
 const actions={'review-source':true,'retain-evidence':true};
 const status=({inspect:'待人工复核',review:'待人工签批',approved:'已批准模拟跟进',rejected:'已结束，未采取动作',more:'待补查',watch:'7 天经营回看'})[c.step]||'调查中';
 const phase=c.step==='watch'||c.step==='approved'||c.step==='rejected'?5:c.step==='review'?5:4;
 return {kind:'channel',caseId:r.id,title:'多源渠道异常调查',subtitle:result.title+' · '+xProd(sc.sku),scope:xDate(sc.start,sc.end),status,headerStatus:c.step==='inspect'?'调查中':status,phase,approved:r.review==='approved',nodes,edges,claims,evidence,actions,judgement:result.note,exclusions:[{ok:true,text:'各平台数据保持独立统计口径'},{ok:true,text:'退款仅比较已成熟观察批次'},{ok:!!result.watchSource,text:result.watchSource?'已定位可核验的来源级跟进':'没有足够证据支持来源级处置'}],memberStats:null};
};
function invModel(){
 if(invIsMember())return invMemberModel();
 if(invIsChannel())return invChannelModel();
 return invCampaignModel();
}
function invGraphStateFor(model){
 const g=invState();
 if(g.selectedNodeId&&!model.nodes.some(n=>n.id===g.selectedNodeId))g.selectedNodeId=null;
 if(g.selectedEvidenceId&&!model.evidence.some(e=>e.id===g.selectedEvidenceId))g.selectedEvidenceId=null;
 if(g.activeClaimId&&!model.claims.some(c=>c.id===g.activeClaimId))g.activeClaimId=model.claims.at(-1)?.id||null;
 return g;
}
function invProgress(model){
 const labels=model.kind==='member'?['激活漏斗','未激活筛选','卡点归类','干预方案','人工签批']:model.kind==='channel'?['异常定位','内容核查','货架核查','跨源印证','人工签批']:['异常定位','计划核查','素材核查','交叉验证','人工签批'];
 const current=model.phase||4;
 return '<div class="short-progress inv-progress" role="list" aria-label="调查阶段">'+labels.map((label,i)=>{
  const n=i+1,done=n<current||model.approved,active=n===current&&!model.approved;
  return '<div class="inv-step '+(done?'is-done':active?'is-current':'')+'" role="listitem"><span class="inv-step-no">'+(done?'✓':n)+'</span><span>'+label+'</span></div>';
 }).join('')+'</div>';
}
function invClaimMarkup(model,g){
 return model.claims.map((c,i)=>{
  const active=g.activeClaimId===c.id, linked=c.nodes.length;
  const badge=model.kind==='member'?'已统计':model.kind==='channel'?(i===1?'调查结论':'已核查'):i===1&&model.evidence.find(e=>e.id==='Q-03')?.status==='pending'?'待核验':'已核实';
  return '<button type="button" class="inv-claim '+(active?'is-active':'')+'" data-action="invClaim" data-val="'+c.id+'" aria-pressed="'+active+'">'+
   '<span class="inv-claim-top"><span>'+c.code+'</span><span>联动 '+linked+' 节点</span></span>'+
   '<span class="inv-claim-main"><span class="inv-claim-index">0'+(i+1)+'</span><span class="inv-claim-copy"><strong>'+invEsc(c.title)+'</strong><small>'+invEsc(c.body)+'</small></span><span class="inv-claim-status '+(badge==='待核验'?'is-pending':'')+'">'+badge+'</span></span></button>';
 }).join('');
}
function invActionMarkup(model){
 const entries=model.kind==='member'?INV_MEMBER_ACTIONS:model.kind==='channel'?
  [{id:'review-source',label:'只对有直接证据的来源提出跟进'},{id:'retain-evidence',label:'留存四源原始记录与调查结论'}]:
  [{id:'pause-drift',label:'暂停口径漂移的异常消耗组'},{id:'keep-log',label:'留存本次证据链并同步素材复盘清单'}];
 return '<div class="inv-action-checks">'+entries.map(a=>'<label><input type="checkbox" data-inv-action="'+a.id+'" '+(model.actions[a.id]?'checked':'')+' '+(model.approved?'disabled':'')+'><span>'+invEsc(a.label)+'</span></label>').join('')+'</div>';
}
function invLeftColumn(model,g){
 const stats=model.memberStats;
 const summary=stats?
  '<div class="inv-metric-pair"><div><small>当前 7 日激活率</small><strong class="'+(model.approved?'is-success':'is-warning')+'">'+(model.approved?'81':String(stats.rate))+'%</strong><span>'+(model.approved?'项目复盘结果':'样本基线')+' · '+stats.active+'/'+stats.total+'</span></div><div><small>未激活可干预卡点</small><strong>'+ (stats.redeem+stats.onboard)+'</strong><span>兑换码 '+stats.redeem+' · 首学 '+stats.onboard+'</span></div></div>':
  '<div class="inv-current-judgement"><span class="inv-judgement-mark">AI</span><p>'+invEsc(model.judgement)+'</p></div>';
 return '<aside class="inv-column inv-claims-column"><div class="inv-pane-heading"><div><h2>调查判断</h2><small>CLAIMS · '+String(model.claims.length).padStart(2,'0')+'</small></div><button class="inv-text-button" data-action="invShowAll">全部路径</button></div>'+
  '<div class="inv-claims-list">'+invClaimMarkup(model,g)+'</div>'+
  '<section class="inv-subsection"><div class="inv-subhead"><strong>Agent 当前判断</strong><span class="inv-agent-dot">●</span></div>'+summary+'</section>'+
  '<section class="inv-subsection"><div class="inv-subhead"><strong>排除项与边界</strong></div><ul class="inv-exclusions">'+model.exclusions.map(x=>'<li class="'+(x.ok?'is-ok':'is-pending')+'"><span>'+(x.ok?'✓':'!')+'</span>'+invEsc(x.text)+'</li>').join('')+'</ul></section>'+
  '<section class="inv-subsection"><div class="inv-subhead"><strong>拟处置动作</strong><small>WAITPOINT</small></div>'+invActionMarkup(model)+'</section></aside>';
}
function invNodePath(a,b){
 const sameRow=Math.abs(a.y-b.y)<24;
 const sx=sameRow?a.x+a.w:a.x+a.w/2, sy=sameRow?a.y+a.h/2:a.y+a.h;
 const ex=sameRow?b.x:b.x+b.w/2, ey=sameRow?b.y+b.h/2:b.y;
 return sameRow?'M '+sx+' '+sy+' C '+(sx+40)+' '+sy+', '+(ex-40)+' '+ey+', '+(ex-6)+' '+ey:
  'M '+sx+' '+sy+' C '+sx+' '+(sy+Math.max(24,(ey-sy)*.46))+', '+ex+' '+(ey-Math.max(24,(ey-sy)*.46))+', '+ex+' '+(ey-6);
}
function invGraphMarkup(model,g){
 const nodeMap=new Map(model.nodes.map(n=>[n.id,n]));
 const linked=new Set();
 if(g.selectedNodeId){
  linked.add(g.selectedNodeId);
  model.edges.forEach(e=>{if(e.from===g.selectedNodeId)linked.add(e.to);if(e.to===g.selectedNodeId)linked.add(e.from);});
 }else if(g.activeClaimId){
  const claim=model.claims.find(c=>c.id===g.activeClaimId);(claim?.nodes||[]).forEach(id=>linked.add(id));
 }
 const zoom=Math.max(85,Math.min(120,g.zoom||100))/100;
 let svg='<defs><pattern id="inv-dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#d9ddd3"/></pattern>'+
  '<marker id="inv-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L9 5 L0 9Z" fill="#9eac9f"/></marker>'+
  '<marker id="inv-arrow-hot" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1 L9 5 L0 9Z" fill="#c28b45"/></marker></defs>'+
  '<rect width="700" height="650" fill="url(#inv-dots)" opacity=".55"/>';
 for(const e of model.edges){
  const a=nodeMap.get(e.from),b=nodeMap.get(e.to);if(!a||!b)continue;
  let hot=linked.has(e.from)&&linked.has(e.to);
  if(!g.selectedNodeId&&g.activeClaimId==='c3')hot=model.kind==='member'?e.to==='gate':e.to==='cross'||e.to==='gate';
  const dim=linked.size>0&&!(linked.has(e.from)&&linked.has(e.to));
  const d=invNodePath(a,b),mx=(a.x+a.w/2+b.x+b.w/2)/2,my=(a.y+a.h+b.y)/2;
  svg+='<g class="inv-edge '+(hot?'is-hot':'')+(dim?' is-dim':'')+(e.pending?' is-pending':'')+'"><path d="'+d+'" marker-end="url(#'+(hot?'inv-arrow-hot':'inv-arrow')+')"/>'+
   (e.label?'<text x="'+mx+'" y="'+(my-5)+'">'+invEsc(e.label)+'</text>':'')+'</g>';
 }
 for(const n of model.nodes){
  const selected=g.selectedNodeId===n.id,hot=linked.has(n.id),dim=linked.size>0&&!hot;
  const gate=!!n.isGate,approved=gate&&model.approved;
  const cls='inv-node '+(gate?'is-gate ':'')+(approved?'is-approved ':'')+(selected?'is-selected ':'')+(!selected&&hot?'is-linked ':'')+(dim?'is-dim ':'')+(n.kind==='signal'?'is-signal ':'')+(n.kind==='diagnosis'?'is-diagnosis':'');
  const main=gate?'#ffffff':'#25312b',sub=gate?'#d7e7da':n.kind==='signal'?'#a56b25':'#68806f';
  svg+='<g class="'+cls+'" data-action="invNode" data-val="'+n.id+'" role="button" tabindex="0" aria-label="'+invEsc(n.title)+'">'+
   '<rect class="inv-node-rect" x="'+n.x+'" y="'+n.y+'" width="'+n.w+'" height="'+n.h+'" rx="9"/>'+
   '<circle class="inv-node-dot" cx="'+(n.x+18)+'" cy="'+(n.y+20)+'" r="4"/>'+
   '<text class="inv-node-tag" x="'+(n.x+30)+'" y="'+(n.y+24)+'" fill="'+sub+'">'+invEsc(n.tag)+'</text>'+
   '<text class="inv-node-title" x="'+(n.x+17)+'" y="'+(n.y+49)+'" fill="'+main+'">'+invEsc(n.title)+'</text>'+
   '<text class="inv-node-meta" x="'+(n.x+17)+'" y="'+(n.y+n.h-10)+'" fill="'+(gate?'#d8e7da':'#6c766d')+'">'+invEsc(n.meta||'')+'</text>'+
   (gate?'<text class="inv-gate-state" x="'+(n.x+n.w-17)+'" y="'+(n.y+23)+'" text-anchor="end">'+(approved?'已批准':'待签批')+'</text>':'')+
   '</g>';
 }
 return '<div class="inv-graph-stage"><div class="inv-svg-wrap" style="--inv-zoom:'+zoom+'"><svg id="invGraphSvg" class="inv-graph-svg" viewBox="0 0 700 650" role="group" aria-label="可交互证据关系图">'+svg+'</svg></div></div>';
}
function invVisibleEvidence(model,g){
 let rows=model.evidence.slice();
 if(g.selectedNodeId)rows=rows.filter(e=>e.node===g.selectedNodeId);
 else if(g.filterClaim&&g.activeClaimId)rows=rows.filter(e=>e.claimIds?.includes(g.activeClaimId));
 if(g.evidenceFilter==='support')rows=rows.filter(e=>e.status==='support');
 if(g.evidenceFilter==='pending')rows=rows.filter(e=>e.status==='pending');
 const q=(g.search||'').trim().toLowerCase();
 if(q)rows=rows.filter(e=>(e.title+' '+e.source+' '+e.record+' '+e.detail).toLowerCase().includes(q));
 return rows;
}
function invPreferredEvidence(model,g){
 const rows=invVisibleEvidence(model,g);
 return rows.find(x=>x.id===g.selectedEvidenceId)||
  (g.activeClaimId?rows.find(x=>x.claimIds?.includes(g.activeClaimId)):null)||
  rows[0]||null;
}
function invEvidenceRow(e,g,model){
 const active=invPreferredEvidence(model,g)?.id===e.id;
 if(model.kind==='member'){
  const r=e.member;
  return '<button class="inv-evidence-row inv-member-row '+(active?'is-selected':'')+'" data-action="invEvidence" data-val="'+e.id+'"><span class="inv-evidence-icon">'+(r.activated?'✓':'!')+'</span><span class="inv-evidence-copy"><strong>'+e.id+' · '+invEsc(r.step)+'</strong><small>'+invEsc(r.channel)+' · '+invEsc(r.ticket)+'</small></span><span class="inv-evidence-status '+(e.status==='pending'?'is-pending':e.status==='support'?'is-support':'')+'">'+(r.activated?'已激活':r.blocker==='timing'?'自然延迟':r.blocker==='redeem'?'兑换码':'首学引导')+'</span></button>';
 }
 return '<button class="inv-evidence-row '+(active?'is-selected':'')+'" data-action="invEvidence" data-val="'+e.id+'"><span class="inv-evidence-icon">'+({support:'▣',pending:'◷',normal:'✓'}[e.status]||'▣')+'</span><span class="inv-evidence-copy"><strong>'+invEsc(e.title)+'</strong><small>'+invEsc(e.source)+' · '+invEsc(e.record)+'</small></span><span class="inv-evidence-status '+(e.status==='pending'?'is-pending':'is-support')+'">'+(e.status==='pending'?'待核验':'已关联')+'</span><span class="inv-evidence-arrow">›</span></button>';
}
function invSelectedEvidence(model,g){
 const e=invPreferredEvidence(model,g);
 if(!e)return '<div class="inv-evidence-empty">当前筛选没有匹配的证据记录。</div>';
 const isMember=!!e.member;
 return '<section class="inv-evidence-detail"><div class="inv-detail-title"><div><small>SELECTED EVIDENCE · '+invEsc(e.id)+'</small><strong>'+invEsc(isMember?e.member.id+' · '+e.member.step:e.title)+'</strong></div><span class="inv-detail-status '+(e.status==='pending'?'is-pending':'')+'">'+(e.status==='pending'?'待核验':e.status==='normal'?'正常样本':'已关联')+'</span></div>'+
  '<div class="inv-detail-meta"><span>来源</span><b>'+invEsc(isMember?e.member.channel:e.source)+'</b><span>关联节点</span><b>'+invEsc(e.node)+'</b></div>'+
  '<p>'+invEsc(e.detail)+'</p>'+
  '<details class="inv-raw-record" '+(g.rawOpen?'open':'')+'><summary>查看原始记录</summary><code>'+invEsc(isMember?e.member.id:e.record)+'</code><span>'+invEsc(e.source||'样本记录')+'</span></details></section>';
}
function invLedger(model,g){
 const rows=invVisibleEvidence(model,g);
 const all=model.evidence.length,support=model.evidence.filter(e=>e.status==='support').length,pending=model.evidence.filter(e=>e.status==='pending').length;
 const filters=model.kind==='member'?
  [['all','全部样本',all],['support','可干预',support],['pending','自然延迟',pending]]:
  [['all','全部',all],['support','支持',support],['pending','待核验',pending]];
 return '<aside class="inv-column inv-ledger-column"><div class="inv-pane-heading"><div><h2>证据台账</h2><small>已关联 '+String(rows.length).padStart(2,'0')+' 条</small></div><button class="inv-text-button" data-action="invShowAll">清除筛选</button></div>'+
  '<div class="inv-evidence-filters">'+filters.map(([id,label,count])=>'<button class="'+(g.evidenceFilter===id?'is-active':'')+'" data-action="invEvidenceFilter" data-val="'+id+'">'+label+' <b>('+count+')</b></button>').join('')+'</div>'+
  '<label class="inv-search"><span>⌕</span><input id="inv-ledger-search" type="search" value="'+invEsc(g.search)+'" placeholder="搜索证据、来源或记录编号" aria-label="搜索证据"></label>'+
  '<div class="inv-evidence-list">'+(rows.length?rows.map(e=>invEvidenceRow(e,g,model)).join(''):'<div class="inv-evidence-empty">没有匹配的证据。</div>')+'</div>'+
  invSelectedEvidence(model,g)+
  (S.view==='review'||model.kind==='channel'&&xs().step==='review'?invReviewPanel(model):'')+
  '</aside>';
}
function invReviewPanel(model){
 if(model.kind==='channel'){
  const c=xs(),eligible=!!c.run?.result?.eligible;
  return '<section class="inv-review-panel"><div class="inv-subhead"><strong>人工签批</strong><span>WAITPOINT</span></div><p>'+invEsc(c.run?.result?.note||'复核当前证据与拟跟进来源。')+'</p><div class="inv-review-options">'+
   (eligible?'<button data-action="crossDecision" data-val="approved" class="is-primary">批准模拟跟进</button>':'')+
   '<button data-action="crossDecision" data-val="more">退回补查</button><button data-action="crossDecision" data-val="rejected">结束，不处理</button></div></section>';
 }
 if(model.kind==='member'){
  const m=invMemberState(),opts=[['approved','批准入口与首学优化方案'],['more','退回补充客服样本'],['rejected','驳回当前建议']];
  return '<section class="inv-review-panel"><div class="inv-subhead"><strong>人工签批</strong><span>WAITPOINT</span></div><div class="inv-review-options">'+opts.map(([v,t])=>'<label><input type="radio" name="inv-member-choice" value="'+v+'" '+(m.reviewChoice===v?'checked':'')+'><span>'+t+'</span></label>').join('')+'</div></section>';
 }
 const a=S.analysis,opts=[...(a?.mode==='material'?[['approved','批准模拟处置']]:[]),['more','退回补查'],['rejected','驳回建议']];
 return '<section class="inv-review-panel"><div class="inv-subhead"><strong>人工签批</strong><span>WAITPOINT</span></div><div class="inv-review-options">'+opts.map(([v,t])=>'<label><input type="radio" name="review-choice" value="'+v+'" '+(S.reviewChoice===v?'checked':'')+'><span>'+t+'</span></label>').join('')+'</div><p>批准只记录模拟决策，不会修改外部投放账户或预算。</p></section>';
}
function invGraphColumn(model,g){
 const selected=model.claims.find(c=>c.id===g.activeClaimId);
 return '<section class="inv-column inv-graph-column"><div class="inv-graph-heading"><div><h2>证据关系图</h2><small>LINEAGE GRAPH · '+model.nodes.length+' NODES / '+model.edges.length+' LINKS</small></div><div class="inv-graph-tools"><button data-action="invShowAll">全部路径</button><button data-action="invClaimOnly">仅看当前结论</button><button data-action="invZoom" data-val="-10" aria-label="缩小">−</button><span>'+Math.max(85,Math.min(120,g.zoom||100))+'%</span><button data-action="invZoom" data-val="10" aria-label="放大">＋</button></div></div>'+
  invGraphMarkup(model,g)+
  '<div class="inv-graph-caption"><span>'+(g.selectedNodeId?'已选节点 · '+invEsc(g.selectedNodeId):selected?'当前结论 · '+invEsc(selected.code):'点击结论或节点，联动筛选右侧证据')+'</span><div class="inv-legend"><span><i class="is-signal"></i>异常信号</span><span><i class="is-object"></i>业务对象</span><span><i class="is-proof"></i>原始证据</span><span><i class="is-claim"></i>诊断结论</span><span><i class="is-gate"></i>人工决策</span></div></div></section>';
}
function invFooter(model){
 const isReview=S.view==='review'||model.kind==='channel'&&xs().step==='review';
 let left='<div class="inv-footer-state"><span class="inv-footer-dot '+(model.approved?'is-approved':'')+'"></span><strong>当前调查：'+invEsc(model.status)+'</strong><span>关键处置动作需人工批准</span></div>',buttons='';
 if(model.kind==='channel'){
  const c=xs();
  if(c.step==='review')buttons='<button data-action="crossResult">返回调查结果</button><button class="primary" data-action="crossDecision" data-val="'+(c.run?.result?.eligible?'approved':'more')+'">'+(c.run?.result?.eligible?'确认并批准':'退回补查')+'</button>';
  else if(c.step==='approved')buttons='<button data-action="crossRedo">重新调查</button><button class="primary" data-action="crossWatch">查看 7 天回看</button>';
  else if(c.step==='rejected')buttons='<button class="primary" data-action="crossRedo">重新调查</button>';
  else if(c.step==='more')buttons='<button class="primary" data-action="crossSupplement">重新核对证据</button>';
  else buttons='<button data-action="invSave">保存调查</button><button class="primary" data-action="crossReview">提交人工审核</button>';
 }else if(model.kind==='member'){
  const m=invMemberState();
  if(S.view==='review')buttons='<button data-action="invMemberReturn">返回调查</button><button class="primary" data-action="invMemberDecision" data-val="'+m.reviewChoice+'">确认并记录</button>';
  else if(model.approved)buttons='<button data-action="invExport">导出调查档案</button><button class="primary" data-action="wbNavigate" data-val="history">查看调查记录</button>';
  else if(m.decision==='more')buttons='<button data-action="invMemberSupplement">继续补查</button><button class="primary" data-action="invMemberReview">重新提交审核</button>';
  else if(m.decision==='rejected')buttons='<button data-action="invExport">导出调查档案</button><button class="primary" data-action="invReset">重新调查</button>';
  else buttons='<button data-action="invSave">保存调查</button><button class="primary" data-action="invMemberReview">提交人工审核</button>';
 }else if(S.view==='review'){
  buttons='<button data-action="returnAgent">返回调查</button><button data-action="invSave">保存调查</button><button class="primary" data-action="decide" data-val="'+(S.reviewChoice||'more')+'">确认并记录</button>';
 }else if(S.view==='result'){
  const rec=S.records?.find(r=>r.caseId===S.caseId);
  buttons=(S.decision==='approved'?'<button data-action="invReset">重置签批</button><button data-action="invExport">导出档案</button><button class="primary" data-action="watch">查看 7 天经营回看</button>':'<button data-action="redo" data-val="'+(rec?.caseId||S.caseId)+'">重新调查</button><button data-action="wbNavigate" data-val="history">调查记录</button>');
 }else if(S.needsFollowup){
  buttons='<button data-action="invSave">保存调查</button><button class="primary" data-action="followup">执行补查</button>';
 }else if(S.progress>=3){
  buttons='<button data-action="invSave">保存调查</button><button class="primary" data-action="review">提交人工审核</button>';
 }else{
  buttons='<button data-action="invSave">保存调查</button><button class="primary" data-action="next">继续核查</button>';
 }
 return '<div class="action-row inv-footer-actions">'+left+'<div class="inv-footer-buttons">'+buttons+'</div></div>';
}
function invCaseOptions(){
 const current=S.invCase||'campaign-workflow';
 return '<select id="inv-case-select" aria-label="切换调查案件">'+
  '<option value="campaign-workflow" '+(current==='campaign-workflow'?'selected':'')+'>投放 ROI 异常</option>'+
  '<option value="member-activation" '+(current==='member-activation'?'selected':'')+'>会员 7 日激活断层</option>'+
  (xs().run?'<option value="channel" '+(current==='channel'?'selected':'')+'>多源渠道异常</option>':'')+
  '</select>';
}
function invPageTitle(model){
 const route=model.kind==='member'?'会员激活':model.kind==='channel'?'多源渠道':'投放异常';
 return '<div class="page-title inv-page-title"><div class="inv-topline"><div class="inv-breadcrumb"><span class="inv-brand-mark">M</span><strong>MARKETING AGENT</strong><i></i><span>调查工作台</span><b>/</b><span>'+route+'</span></div><div class="inv-top-actions"><button data-action="invExport" title="导出调查档案">⇧ <span>导出档案</span></button><button data-action="invReset" title="重置本轮选择或签批">↻</button><button data-action="invHelp" title="查看调查工作台说明">?</button><span class="inv-avatar">M</span></div></div>'+
  '<div class="inv-heading-row"><div class="inv-heading-copy"><h1>'+invEsc(model.title)+' <span class="inv-status '+(model.approved?'is-approved':S.view==='review'?'is-review':'')+'">'+invEsc(model.headerStatus||model.status)+'</span></h1><p>'+invEsc(model.subtitle)+' · 调查档案 '+invEsc(model.caseId)+'</p></div><div class="inv-scope-box"><span>'+invEsc(model.scope)+'</span>'+invCaseOptions()+'</div></div></div>';
}
function invHelpPopover(){
 return '<div class="inv-help-popover" id="inv-help-popover" '+(S.invHelpOpen?'':'hidden')+'><strong>调查工作台</strong><p>左侧选择判断，中间查看证据关系，右侧核对原始记录。人工签批前，所有处置动作保持待执行。</p></div>';
}
function invRenderPage(){
 const model=invModel();
 if(!model)return '<div class="page-title"><h1>调查工作台</h1></div><section class="investigation-desk"><p>当前没有可恢复的调查。先从投放分析或多源渠道启动调查。</p><button class="primary" data-action="wbNavigate" data-val="roi">打开投放分析</button></section>';
 const g=invGraphStateFor(model);
 const review=S.view==='review';
 const pageTitle=invPageTitle(model);
 const stepper=invProgress(model);
 const desk='<section class="agent-surface investigation-desk '+(review?'is-review':'')+'">'+
  invLeftColumn(model,g)+invGraphColumn(model,g)+invLedger(model,g)+'</section>';
 return pageTitle+stepper+desk+invHelpPopover()+invFooter(model);
}
function invMemberHistory(){
 const rows=(S.invMemberDossiers||[]);
 if(!rows.length)return '';
 return '<section class="panel pad inv-member-history"><div class="head"><div><h2>会员激活调查档案</h2><p>保留样本口径、签批动作与处理时间。</p></div></div><div class="history-rows">'+rows.slice().reverse().map(r=>'<div><div><strong>'+invEsc(r.caseId)+'</strong><p>'+invEsc(r.status)+' · '+invEsc(r.decidedAt||'未记录')+' · '+invEsc((r.authorizedActions||[]).join('、'))+'</p></div><div class="buttons"><button data-action="invOpenMember">查看档案</button></div></div>').join('')+'</div></section>';
}
function invSwitchCase(value){
 if(value==='member-activation'){
  if(S.invCase!=='member-activation'){
   if(S.analysis&&S.caseId){
    keepRun();
    S.invCampaignBackup={start:S.start,end:S.end,c:S.c,sku:S.sku,plan:S.plan,material:S.material,runPlan:S.runPlan,runMaterial:S.runMaterial,analysis:S.analysis,steps:S.steps,progress:S.progress,reviewChoice:S.reviewChoice,caseId:S.caseId,needsFollowup:S.needsFollowup,followupReason:S.followupReason,decision:S.decision,startedAt:S.startedAt};
   }
   clearTimeout(tick);
   invSetCase('member-activation');S.analysis=null;S.caseId=null;S.progress=0;S.needsFollowup=false;S.review=false;S.decision=null;S.view='agent';
   invMemberState();invState();draw();return;
  }
 }
 if(value==='channel'&&xs().run){
  if(S.analysis&&S.caseId){keepRun();S.invCampaignBackup={start:S.start,end:S.end,c:S.c,sku:S.sku,plan:S.plan,material:S.material,runPlan:S.runPlan,runMaterial:S.runMaterial,analysis:S.analysis,steps:S.steps,progress:S.progress,reviewChoice:S.reviewChoice,caseId:S.caseId,needsFollowup:S.needsFollowup,followupReason:S.followupReason,decision:S.decision,startedAt:S.startedAt};}
  invSetCase('channel');S.analysis=null;S.caseId=null;S.view='agent';invState();draw();return;
 }
 if(value==='campaign-workflow'){
  if(S.invCampaignBackup){
   Object.assign(S,S.invCampaignBackup,{view:'agent',review:false,jump:'top'});delete S.invCampaignBackup;
   invSetCase('campaign-workflow');invState();draw();return;
  }
  if(S.analysis&&S.caseId){invSetCase('campaign-workflow');S.view='agent';draw();return;}
  invSetCase('campaign-workflow');S.view='roi';draw();return;
 }
}
function invExport(){
 const model=invModel();if(!model)return;
 const payload={
  dossier:'Marketing Agent · Evidence Dossier',
  exportedAt:new Date().toISOString(),
  case:{kind:model.kind,id:model.caseId,title:model.title,scope:model.scope,status:model.status},
  claims:model.claims.map(c=>({id:c.id,code:c.code,title:c.title,body:c.body,nodes:c.nodes})),
  graph:{nodes:model.nodes,edges:model.edges},
  evidence:model.evidence.map(e=>({id:e.id,node:e.node,title:e.title,source:e.source,record:e.record,status:e.status,detail:e.detail})),
  judgement:model.judgement,actions:model.actions,approved:model.approved,
  analysis:invIsMember()?{stats:model.memberStats,records:INV_MEMBER_RECORDS}:invIsChannel()?xs().run: S.analysis,
  decision:invIsMember()?invMemberState():invIsChannel()?xs().run?.review:S.decision
 };
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='marketing-agent-'+model.kind+'-evidence-dossier.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500);
}
function invSave(){
 if(['agent','review'].includes(S.view)&&S.analysis&&S.caseId)keepRun();
 saveSession();
 const ann=document.getElementById('ann');if(ann)ann.textContent='调查档案已保存。';
}
function invReset(){
 if(invIsChannel()&&xs().step==='approved'){act('crossRedo');return;}
 if(invIsMember()){
  const m=invMemberState();
  if(m.approved){
   S.invMemberDossiers=[...(S.invMemberDossiers||[]),{caseId:m.caseId,status:'已重置签批，重新调查',decidedAt:new Date().toISOString(),authorizedActions:[],baseline:invMemberStats()}];
   m.approved=false;m.decision=null;m.decidedAt=null;m.reviewChoice='approved';S.view='agent';
  }
  m.activeClaimId='c3';m.filterClaim=false;m.selectedNodeId=null;m.selectedEvidenceId=null;m.reviewChoice='approved';m.actions=invDefaultActions('member');
 }else if(S.decision==='approved'){
  S.invSignatureResets=[...(S.invSignatureResets||[]),{previousCaseId:S.caseId,resetAt:new Date().toISOString()}];
  S.caseId='case-'+Date.now().toString(36);S.decision=null;S.reviewChoice=null;S.review=false;S.needsFollowup=false;S.progress=3;S.startedAt=new Date().toISOString();S.view='agent';
 }else{
  const g=invState();g.activeClaimId='c3';g.filterClaim=false;g.selectedNodeId=null;g.selectedEvidenceId=null;g.evidenceFilter='all';g.rawOpen=false;g.actions=invDefaultActions(invIsChannel()?'channel':'campaign');
 }
 saveSession();draw();
}
function invSelectClaim(id){
 const g=invState();g.activeClaimId=id;g.filterClaim=true;g.selectedNodeId=null;g.selectedEvidenceId=null;g.rawOpen=false;draw();
}
function invSelectNode(id){
 const g=invState();g.selectedNodeId=g.selectedNodeId===id?null:id;g.filterClaim=false;g.activeClaimId=null;g.selectedEvidenceId=null;g.rawOpen=false;draw();
}
function invSelectEvidence(id){
 const model=invModel(),e=model?.evidence.find(x=>x.id===id),g=invState();if(!e)return;
 g.selectedEvidenceId=id;g.selectedNodeId=e.node;g.activeClaimId=e.claimIds?.[0]||null;g.filterClaim=false;g.rawOpen=false;draw();
}
function invMemberReview(){
 const m=invMemberState();if(m.approved)return;
 m.reviewChoice='approved';S.view='review';S.review=true;draw();
}
function invMemberDecision(value){
 const m=invMemberState();if(S.view!=='review'||!['approved','more','rejected'].includes(value))return;
 if(value==='more'){
  m.review=false;m.decision='more';m.followupAt=new Date().toISOString();S.view='agent';S.review=false;draw();return;
 }
 const actions=INV_MEMBER_ACTIONS.filter(a=>m.actions[a.id]).map(a=>a.label);
 m.approved=value==='approved';m.decision=value;m.review=false;m.decidedAt=new Date().toISOString();
 S.invMemberDossiers=[...(S.invMemberDossiers||[]).filter(r=>r.caseId!==m.caseId),{caseId:'MEMBER-ACTIVATION-01',status:value==='approved'?'已批准模拟方案':'已驳回建议',decidedAt:m.decidedAt,authorizedActions:actions,baseline:invMemberStats()}];
 S.view='result';S.review=false;draw();
}
function invMemberReturn(){S.view='agent';S.review=false;invMemberState().review=false;draw();}
function invRoute(value){
 if(value==='roi'){
  if(S.view!=='home')act('home');
  act('gelDrill','roi');return true;
 }
 if(value==='agent'){
  if(invIsMember()||invIsChannel()&&xs().run){S.view='agent';draw();return true;}
  const draft=S.drafts?.find(r=>r.caseId===S.activeDraftId)||S.drafts?.[0];
  if(draft){act('resume',draft.caseId);invSetCase('campaign-workflow');draw();return true;}
  if(S.analysis&&S.caseId&&!S.decision){invSetCase('campaign-workflow');S.view='agent';draw();return true;}
  if(S.view!=='home')act('home');
  act('gelDrill','roi');return true;
 }
 if(value==='watch'){
  if(invIsChannel()&&xs().run){S.view='channels';act('crossWatch');return true;}
  const approved=(S.records||[]).filter(r=>r.status==='approved').sort((a,b)=>String(b.reviewedAt||'').localeCompare(String(a.reviewedAt||'')))[0];
  if(approved){act('recordWatch',approved.caseId);return true;}
  if(invIsMember()&&invMemberState().approved){S.view='result';draw();return true;}
  act('history');return true;
 }
 return false;
}
const invBaseAgentView=agentView, invBaseReviewView=reviewView, invBaseResultView=resultView, invBaseHistoryView=historyView;
agentView=function(){return invRenderPage();};
reviewView=function(){return invRenderPage();};
resultView=function(){return invRenderPage();};
historyView=function(){return invBaseHistoryView()+invMemberHistory();};
const invBaseAct=act, invBaseDraw=draw;
act=function(k,v=''){
 if(k==='wbNavigate'&&['roi','agent','watch'].includes(v)){invRoute(v);return;}
 if(k==='start'){
  invBaseAct(k,v);if(S.view==='agent'&&S.analysis){invSetCase('campaign-workflow');invState();draw();}return;
 }
 if(k==='resume'){
  invBaseAct(k,v);if(S.view==='agent'||S.view==='review'){invSetCase('campaign-workflow');invState();draw();}return;
 }
 if(k==='crossGraph'){
  if(xs().run){invSetCase('channel');S.view='agent';S.jump='top';invState();draw();}return;
 }
 if(invIsChannel()&&['crossWatch','crossRedo','crossResult','crossSupplement'].includes(k)){
  S.view='channels';invBaseAct(k,v);return;
 }
 if(k==='invClaim'){invSelectClaim(v);return;}
 if(k==='invNode'){invSelectNode(v);return;}
 if(k==='invEvidence'){invSelectEvidence(v);return;}
 if(k==='invEvidenceFilter'){const g=invState();g.evidenceFilter=v;draw();return;}
 if(k==='invShowAll'){const g=invState();g.activeClaimId=null;g.filterClaim=false;g.selectedNodeId=null;g.selectedEvidenceId=null;g.evidenceFilter='all';g.search='';g.rawOpen=false;draw();return;}
 if(k==='invClaimOnly'){const g=invState();if(!g.activeClaimId)g.activeClaimId='c3';g.filterClaim=true;g.selectedNodeId=null;g.selectedEvidenceId=null;draw();return;}
 if(k==='invZoom'){const g=invState();g.zoom=Math.max(85,Math.min(120,(g.zoom||100)+Number(v||0)));draw();return;}
 if(k==='invExport'){invExport();return;}
 if(k==='invSave'){invSave();return;}
 if(k==='invReset'){invReset();return;}
 if(k==='invHelp'){S.invHelpOpen=!S.invHelpOpen;draw();return;}
 if(k==='invMemberReview'){invMemberReview();return;}
 if(k==='invMemberReturn'){invMemberReturn();return;}
 if(k==='invMemberDecision'){invMemberDecision(v);return;}
 if(k==='invMemberSupplement'){const m=invMemberState();m.decision=null;m.followupAt=null;m.reviewChoice='approved';S.view='agent';draw();return;}
 if(k==='invOpenMember'){invSetCase('member-activation');S.analysis=null;S.caseId=null;S.view='agent';draw();return;}
 return invBaseAct(k,v);
};
draw=function(){
 document.body.classList.toggle('evidence-desk-active',['agent','review','result'].includes(S.view));
 invBaseDraw();
};
document.addEventListener('change',e=>{
 if(e.target.id==='inv-case-select'){invSwitchCase(e.target.value);return;}
 if(e.target.name==='inv-member-choice'){
  invMemberState().reviewChoice=e.target.value;
  const submit=document.querySelector('.inv-footer-buttons [data-action="invMemberDecision"]');
  if(submit)submit.dataset.val=e.target.value;
  saveSession();return;
 }
 if(e.target.hasAttribute('data-inv-action')){
  const id=e.target.getAttribute('data-inv-action'),target=invIsMember()?invMemberState():invIsChannel()?invState():invState();
  target.actions||={};target.actions[id]=e.target.checked;saveSession();
 }
});
document.addEventListener('input',e=>{
 if(e.target.id!=='inv-ledger-search')return;
 const g=invState();g.search=e.target.value;
 const q=g.search.trim().toLowerCase();
 document.querySelectorAll('.inv-evidence-row').forEach(row=>{row.hidden=!!q&&!row.textContent.toLowerCase().includes(q);});
});

\n
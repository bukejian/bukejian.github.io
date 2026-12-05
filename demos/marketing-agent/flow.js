
'use strict';
/* Interaction layer. Internal IDs and Catalog remain unchanged. */
const stateKey='rizet-marketing-glass-v5', previousStateKey='rizet-marketing-glass-v4', oldStateKey='rizet-marketing-glass-v3';
const readState=key=>{try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
const restored=readState(stateKey)||readState(previousStateKey)||readState(oldStateKey);
const validRun=r=>r&&typeof r.caseId==='string'&&r.analysis&&r.scope&&Number.isInteger(r.scope.start)&&Number.isInteger(r.scope.end);
const byId=(items)=>Array.from(new Map(items.filter(validRun).map(x=>[x.caseId,x])).values());
let scrollSave;
function saveSession(){
 try{
  const {showFilters,jump,pending,observed,freshPrompt,...rest}=S;
  localStorage.setItem(stateKey,JSON.stringify(rest));
 }catch{}
}
if(restored&&Array.isArray(restored.records)&&Number.isInteger(restored.start)){
 Object.assign(S,restored,{showFilters:false,jump:null,freshPrompt:false});
 S.records=byId(restored.records).filter(r=>['approved','rejected'].includes(r.status));
 S.drafts=byId([...(Array.isArray(restored.drafts)?restored.drafts:[]),(restored.pending?{...restored.pending,followupReason:restored.pending.followupReason||restored.followupReason}:null)]).filter(r=>!S.records.some(x=>x.caseId===r.caseId));
 if(!S.activeDraftId&&restored.pending?.caseId)S.activeDraftId=restored.pending.caseId;
 if(['agent','review'].includes(S.view)){
  S.view='home';
  if(S.caseSaved){const {start,end,sku,c}=S.caseSaved;Object.assign(S,{start,end,sku,c});}
 }
 const approved=S.records.find(x=>x.caseId===(S.watchRunId||restored.caseId)&&x.status==='approved');
 S.watchRunId=S.view==='watch'&&approved?approved.caseId:null;
 if(S.view==='result'&&!S.records.some(x=>x.caseId===restored.caseId))S.view='home';
 if(!S.watchRunId&&(S.view==='watch'||S.end>35)){S.start=29;S.end=35;if(S.view==='watch')S.view='home';}
 delete S.observed;delete S.pending;
}
S.drafts||=[];S.records||=[];
const getDraft=id=>S.drafts.find(r=>r.caseId===id);
const findRecord=(id)=>S.records.find(r=>r.caseId===id);
const homeDraft=()=>S.suppressResume?null:getDraft(S.activeDraftId)||S.drafts[0]||null;
const canWatch=()=>S.view==='watch'&&findRecord(S.watchRunId)?.status==='approved';
const html=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roiEligible=()=>S.start<=35&&S.end>=29&&(S.sku==='all'||S.sku==='SKU-042')&&(S.c==='all'||S.c==='video');
const eligibleRows=()=>financialRows('delta');
const recommendation=()=>eligibleRows().find(p=>p.delta>0)||null;
const targetPlan=()=>S.targetPlan||recommendation()?.id||null;
const sameScope=(x)=>x?.scope?.start===S.start&&x.scope.end===S.end&&x.scope.sku===S.sku&&x.scope.c===S.c;
const readyLabel=r=>r?.phase==='review'?'继续审核':r?.phase==='more'?'继续补充调查':'继续调查';
const setOf=(list,f)=>Array.from(new Set(list.map(f)));
const amount=(n)=>n<0?'−'+money(-n):n>0?'+'+money(n):money(0);
const pctSentence=v=>Number.isFinite(v)?(v>0?'增加 '+N(v,1)+'%':v<0?'减少 '+N(-v,1)+'%':'持平'):'没有可比基准';
const focusedRange=()=>({start:S.start,end:S.end,c:S.c,sku:S.sku,plan:S.runPlan||null});
const liveState=()=>({scope:focusedRange(),caseSaved:S.caseSaved,runPlan:S.runPlan,runMaterial:S.runMaterial,analysis:S.analysis,steps:S.steps,progress:S.progress,reviewChoice:S.reviewChoice,phase:S.view==='review'?'review':S.needsFollowup?'more':'agent',caseId:S.caseId,plan:S.plan,material:S.material,targetPlan:S.targetPlan,only:S.only,sort:S.sort,roiScroll:S.roiScroll,scroll:scrollY,needsFollowup:S.needsFollowup,followupReason:S.followupReason,startedAt:S.startedAt,updatedAt:new Date().toISOString()});
const keepRun=()=>{
 if(!S.analysis||!S.caseId||S.decision||findRecord(S.caseId)||!['agent','review'].includes(S.view))return;
 const r=liveState();S.drafts=[r,...S.drafts.filter(x=>x.caseId!==r.caseId)];S.activeDraftId=r.caseId;S.suppressResume=false;
};
const matchDraft=(target,only)=>S.suppressResume||S.redoFrom?null:S.drafts.find(x=>sameScope(x)&&x.runPlan===target&&(x.only||null)===(only||null));
const applyRun=(run,view)=>{Object.assign(S,run.scope,{caseSaved:run.caseSaved,runPlan:run.runPlan,runMaterial:run.runMaterial,analysis:run.analysis,steps:run.steps,progress:run.progress,reviewChoice:run.reviewChoice,caseId:run.caseId,plan:run.plan,material:run.material,targetPlan:run.targetPlan,only:run.only,sort:run.sort,roiScroll:run.roiScroll,needsFollowup:run.needsFollowup,followupReason:run.followupReason,startedAt:run.startedAt,decision:null,view,review:view==='review',jump:'top'});};
let tick=null;
function scheduleStep(){clearTimeout(tick);if(S.view==='agent'&&S.analysis&&!S.needsFollowup&&!S.decision&&S.progress<3)tick=setTimeout(()=>{if(S.view==='agent'&&!S.needsFollowup&&!S.decision){S.progress++;keepRun();draw();scheduleStep();}},760);}
function calcAnalysis(planId,only){
 const all=ads(S.start,S.end), earlier=ads(...bounds()), rows=eligibleRows();
 const chosen=rows.find(p=>p.id===planId);
 const main=planId?all.filter(x=>x.p===planId):all, base=planId?earlier.filter(x=>x.p===planId):earlier;
 const candidates=main.filter(x=>x.sp>0&&(!only||x.id===only));
 const bad=candidates.find(x=>x.claims==='包含进阶音频'&&D.versions.some(v=>v.sku===x.sku&&v.version===x.version&&!v.benefit.includes('进阶音频')));
 const ref=bad&&main.find(x=>x.id!==bad.id&&x.version===bad.version&&x.sp>0&&x.claims!=='包含进阶音频');
 const lack=!sum(main,'sp')||!sum(base,'sp');
 const mode=lack?'missing':bad?'material':'shared';
 const [curr,pre]=compare();
 const spend=sum(main,'sp'), prior=sum(base,'sp');
 const same=ref?main.filter(x=>x.id===ref.id):[];
 return {chosen,mode,spend,prior,bad:bad||null,ref:ref||null,refROI:ratio(sum(same,'gmv'),sum(same,'sp'))||null,
   mainKeys:setOf(main,x=>x.key).slice(0,9), refKeys:setOf(same,x=>x.key).slice(0,9), newCost:ratio(spend,sum(main,'clicks'))||null,oldCost:ratio(prior,sum(base,'clicks'))||null,
   uvDiff:Number.isFinite(change(curr.uv,pre.uv))?change(curr.uv,pre.uv):null,
   cvrDiff:Number.isFinite(change(curr.cvr,pre.cvr))?change(curr.cvr,pre.cvr):null,
   inspected:setOf(candidates,x=>x.id), drawScope:rangeName(S.start,S.end)};
}
function createRun(){
 if(S.view!=='roi')return;
 S.watchRunId=null;S.inspectRange=null;S.redoFrom=null;S.startedAt=new Date().toISOString();
 S.targetPlan=targetPlan();
 S.runPlan=S.targetPlan;
 S.analysis=calcAnalysis(S.runPlan,S.only);
 S.runMaterial=S.analysis.bad?.id||null;
 S.caseId='case-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6);
 S.progress=1; S.steps=[];S.followupReason=null;S.needsFollowup=false;S.reviewChoice=null;S.decision=null;S.roiScroll=scrollY;S.view='agent';S.review=false;S.jump='top';keepRun();draw();scheduleStep();
}
function runCards(){
 const a=S.analysis;
 if(!a)return '<p class="notice">从异常详情开始调查，以当前经营范围生成证据。</p>';
 const bctx=S.runPlan?lot(S.runPlan):'当前筛选范围';
 let out=proof(a.mainKeys.join(' / '),'花费变化：'+bctx,'异常前 '+money(a.prior)+'，调查期 '+money(a.spend)+'，差额 '+amount(a.spend-a.prior)+'。');
 if(S.progress>=2){
  if(a.mode==='material'){
   const v=D.versions.find(v=>v.sku===a.bad.sku&&v.version===a.bad.version);
   out+=proof([a.bad.key,v?.id].filter(Boolean).join(' / '),'已确认：素材卖点与商品权益不一致','素材原文「'+a.bad.claims+'」，'+name(D.skus,a.bad.sku)+'的实际权益为「'+v.benefit+'」。',v.note);
  }else if(a.mode==='missing'){
   out+=proof('','两个周期缺少可比的投放样本','基准期或当前范围没有投放花费。尝试扩大时间或切换计划。');
  }else{
   out+=proof(a.mainKeys.join(' / '),'流量与转化对比','该计划点击成本：'+(a.oldCost==null?'基准期无有效点击':money(a.oldCost))+' → '+(a.newCost==null?'当前没有点击记录':money(a.newCost))+'。现有素材没有查到相同权益问题。','当前筛选范围：访客'+(a.uvDiff==null?'没有可比基准':pctSentence(a.uvDiff))+'；支付转化率'+(a.cvrDiff==null?'没有可比基准':pctSentence(a.cvrDiff))+'。');
  }
 }
 if(S.progress>=3){
  if(a.mode==='material')out+=proof(a.refKeys.join(' / '),'正常对照：同一商品版本的其他素材',a.ref?'「'+asset(a.ref.id)+'」与商品权益一致。'+(a.refROI==null?'':'该素材每投入 1 元，归因成交额为 '+N(a.refROI,2)+' 元。'):'当前范围没有找到可直接对照的素材。','权益不一致已经核实；仅凭这些证据，无法解释全部投放回报下滑。');
  else out+=proof('','证据还不足以支持处置','可以核对同类计划的点击成本，或扩大区间等归因数据补齐。目前不建议停用任何素材。');
 }
 for(const step of S.steps||[])out+=proof(step.keys,step.title,step.description);
 return out;
}
function finishReview(v){
 if(S.view!=='review'||S.decision||findRecord(S.caseId)||!['approved','more','rejected'].includes(v)||(v==='approved'&&S.analysis?.mode!=='material'))return;
 if(v==='more'){
  S.view='agent';S.review=false;S.reviewChoice=null;S.needsFollowup=true;S.jump='top';S.followupReason=document.querySelector('#followup-direction')?.value||'对照同一范围内的其他计划与素材';
  keepRun();draw();return;
 }
 const run=liveState();
 S.records=[...S.records.filter(x=>x.caseId!==S.caseId),{...run,status:v,reviewedAt:new Date().toISOString()}];
 S.drafts=S.drafts.filter(x=>x.caseId!==S.caseId);if(S.activeDraftId===S.caseId)S.activeDraftId=null;
 S.review=false;S.decision=v;S.needsFollowup=false;S.watchRunId=null;
 S.view='result';S.jump='top';draw();
}
const oldAct=act; const oldDraw=draw;
const homeContext=()=>S.view==='home'?{start:S.start,end:S.end,sku:S.sku,c:S.c,scroll:scrollY}:S.caseSaved||{start:29,end:35,sku:'all',c:'all',scroll:0};
function openWatch(rec){
 if(rec?.status!=='approved')return;
 const back=homeContext();applyRun(rec,'watch');S.caseSaved=back;S.watchRunId=rec.caseId;
 S.inspectRange=null;S.decision='approved';S.beforeWatch={start:rec.scope.start,end:rec.scope.end};S.start=36;S.end=42;draw();
}
function newExperience(){
 if(['agent','review'].includes(S.view))keepRun();
 const {records,drafts}=S;
 Object.assign(S,seed,{records,drafts,view:'home',jump:'top',caseSaved:null,cvDay:null,stockSku:null,activeDraftId:null,
  suppressResume:true,freshPrompt:false,reviewChoice:null,analysis:null,caseId:null,runPlan:null,runMaterial:null,followupReason:null,startedAt:null,
  plan:null,targetPlan:null,only:null,redoFrom:null,watchRunId:null,inspectRange:null,archive:null,beforeWatch:null,scopeOpen:false,explore:false,diagOpen:{},steps:[],needsFollowup:false});
 draw();
}
act=function(k,v=''){
 if(k==='start'&&S.view!=='roi')return;
 if(S.view==='agent'&&['home','history','returnEvent'].includes(k))keepRun();
 if(S.view==='review'&&['home','history','returnAgent'].includes(k))keepRun();
 clearTimeout(tick);
 switch(k){
  case 'gelDrill':
   if(v==='stock'||v==='cvr'){drill(v);draw();break;}
   if(v==='roi'){S.targetPlan=null;S.only=null;S.showPlans=false;S.redoFrom=null;}
   oldAct(k,v);break;
  case 'applyCustom':{
   const form=document.querySelector('#custom-period');if(!form||!form.reportValidity())break;
   const lo=+form.elements.fromDay.value,hi=+form.elements.toDay.value;
   if(lo>hi){form.querySelector('.notice').textContent='开始天数不能晚于结束天数，请修改后再应用。';break;}
   S.start=lo;S.end=hi;S.cvDay=null;S.showFilters=false;clearRun();S.plan=null;S.targetPlan=null;S.only=null;draw();break;}
  case 'home':
   if(S.view==='watch'&&!S.caseSaved){Object.assign(S,{start:29,end:35});}
   S.watchRunId=null;S.inspectRange=null;S.freshPrompt=false;oldAct(k,v);break;
  case 'history':
   if(S.view==='watch'){const back=homeContext();Object.assign(S,{start:back.start,end:back.end,c:back.c,sku:back.sku});}
   S.watchRunId=null;S.inspectRange=null;S.freshPrompt=false;oldAct(k,v);break;
  case 'reset':
   if(S.view==='roi'){Object.assign(S,{start:29,end:35,c:'all',sku:'all',plan:null,material:null,targetPlan:null,only:null});draw();}
   else oldAct(k,v);break;
  case 'redo':{
   const r=findRecord(v);if(!r)break;
   const back=homeContext();Object.assign(S,r.scope,{view:'roi',case:'roi',caseSaved:back,redoFrom:r.caseId,watchRunId:null,inspectRange:null,
    plan:r.runPlan||null,targetPlan:r.runPlan||null,only:r.only||null,material:r.only||null,analysis:null,
    decision:null,caseId:null,runPlan:null,runMaterial:null,progress:0,steps:[],needsFollowup:false,review:false,reviewChoice:null,scopeOpen:false,explore:false,showPlans:false,showRaw:false,jump:'top'});
   draw();break;}
  case 'resetDemo':if(S.view==='home'){S.freshPrompt=true;draw();requestAnimationFrame(()=>document.querySelector('#fresh-confirm')?.focus());}break;
  case 'diagToggle':
   if(v===S.view&&Object.hasOwn(diagNames,v)){
    S.diagOpen={...S.diagOpen,[v]:!S.diagOpen?.[v]};draw();
   }break;
  case 'diagSource':
   if(v===S.view){const el=document.querySelector('#diagnosis-source');el?.focus({preventScroll:true});el?.scrollIntoView({block:'start'});}break;
  case 'fresh': if(S.drafts.length){S.freshPrompt=true;draw();requestAnimationFrame(()=>document.querySelector('#fresh-confirm')?.scrollIntoView({block:'nearest'}));}else newExperience();break;
  case 'freshCancel':S.freshPrompt=false;draw();requestAnimationFrame(()=>document.querySelector('[data-action="'+(S.view==='home'?'resetDemo':'fresh')+'"]')?.focus({preventScroll:true}));break;
  case 'freshConfirm':if(S.freshPrompt)newExperience();break;
  case 'gelPlan':S.plan=v||null;S.material=null;S.showRaw=false;draw();break;
  case 'targetPlan':S.targetPlan=v||null;S.plan=v||null;S.only=null;S.material=null;S.showRaw=false;draw();break;
  case 'only':S.only=v||null;if(v){const m=D.materials.find(x=>x.id===v);if(m)S.targetPlan=m.p;}draw();break;
  case 'showPlans':S.showPlans=!S.showPlans;draw();break;
  case 'start':createRun();return;
  case 'next':if(S.view==='agent'&&S.progress<3){S.progress++;keepRun();draw();}break;
  case 'review':if(S.progress>=3&&!S.decision&&!S.needsFollowup){S.view='review';S.review=true;S.jump='top';keepRun();draw();}break;
  case 'returnAgent':S.view='agent';S.review=false;S.jump='top';keepRun();draw();break;
  case 'reviewChoice':S.reviewChoice=v;keepRun();draw();requestAnimationFrame(()=>document.querySelector('[name="review-choice"]:checked')?.focus({preventScroll:true}));break;
  case 'decide':finishReview(v);break;
  case 'followup':{
   if(!S.needsFollowup)break;
   const peers=eligibleRows().filter(x=>x.id!==S.runPlan&&x.c===S.c).slice(0,3);
   const comparison=peers.length?peers:eligibleRows().filter(x=>x.id!==S.runPlan).slice(0,3);
   const sam=S.analysis.ref?asset(S.analysis.ref.id):'在当前范围未找到同版本、可直接对照的素材';
   const dir=S.followupReason||'对照同一范围内的其他计划与素材';
   const isCost=dir.startsWith('复核');
   const findings=comparison.map(r=>{const f=ads(S.start,S.end).filter(x=>x.p===r.id);const clicks=sum(f,'clicks');return lot(r.id)+'：'+(isCost?(clicks?'点击成本 '+money(r.sp/clicks):'没有点击记录'):'花费差额 '+amount(r.delta));});
   S.steps=[...(S.steps||[]),{title:'补查：'+dir,description:(findings.length?findings.join('；')+'。':'当前筛选范围没有其他可比计划。')+(isCost?'点击成本仅供对照，归因仍待验证。':sam+'。仍不能确认回报下降的全部原因。'),keys:S.analysis.mainKeys.join(' / ')}];
   S.needsFollowup=false;S.progress=3;keepRun();draw();break;}
  case 'resume':{
   const run=v?getDraft(v):homeDraft();if(!run)break;
   S.activeDraftId=run.caseId;S.suppressResume=false;S.watchRunId=null;S.redoFrom=null;
   applyRun(run,run.phase==='review'?'review':'agent');draw();
   if(run.scroll)requestAnimationFrame(()=>scrollTo(0,run.scroll));break;}
  case 'watch':if(S.view==='result')openWatch(findRecord(S.caseId));break;
  case 'recordWatch':openWatch(findRecord(v));break;
  case 'recordRead':{const rec=S.records.find(x=>x.caseId===v);if(rec){S.archive=v;S.view='history';draw();requestAnimationFrame(()=>document.querySelector('#record-read')?.scrollIntoView({block:'start'}));}break;}
  default:oldAct(k,v);
 }
 scheduleStep();
};
addEventListener('pagehide',()=>{if(['agent','review'].includes(S.view))keepRun();saveSession();});
document.addEventListener('change',e=>{if(e.target.name==='review-choice')act('reviewChoice',e.target.value);if(e.target.id==='followup-direction'){S.followupReason=e.target.value;keepRun();saveSession();}});
function spendTrend(){
 const from=S.view==='watch'?1:Math.max(1,S.start-(S.end-S.start+1)),to=S.view==='watch'?42:S.end;
 const p=Array.from({length:to-from+1},(_,i)=>({day:from+i,...metrics(from+i,from+i)})), m=Math.max(1,...p.map(x=>x.sp));
 const bars=p.map((x,i)=>{const h=x.sp/m*56,b=580/p.length, px=10+i*b+1,cl=x.est?' est':x.day>=29&&x.day<=35?' anomalous':'';return '<rect class="day-bar'+cl+'" x="'+px.toFixed(2)+'" y="'+(66-h).toFixed(2)+'" width="'+Math.max(1,b-2).toFixed(2)+'" height="'+h.toFixed(2)+'" rx="2"><title>'+day(x.day)+' · 花费 '+money(x.sp)+(x.est?' · 含暂估':'')+'</title></rect>';}).join('');
 return '<div class="spend-trend"><div><strong>每日投放花费</strong><span>'+phaseName(from,to)+'</span></div><svg viewBox="0 0 600 70" role="img" preserveAspectRatio="none" aria-label="每日花费条形图">'+bars+'</svg></div>';
}
const oldRoiPanel=gelRoiPanel;
gelRoiPanel=function(){
 let s=oldRoiPanel();s=s.replace(' · 暂估','').replace('</section>',spendTrend()+'</section>');
 return s.replace('较基准 无法计算','没有可比基准').replace('>无法计算</strong>','>无投放花费</strong>');
};
function resumeButton(run){return run?b(readyLabel(run),'resume',run.caseId,'primary') : ''}
home=function(){
 const [x,y]=compare(), d=change(x.sp,y.sp), event=roiEligible(), draft=homeDraft();
 const desc=Number.isFinite(d)&&Number.isFinite(x.roi)&&Number.isFinite(y.roi)?'花费'+pctSentence(d)+'，每投入 1 元，归因成交额从 '+N(y.roi,2)+' 元变为 '+N(x.roi,2)+' 元。':'先查看两期花费和归因成交额。当前范围没有可比较的投放回报。';
 const st=D.inventory.find(z=>z.sku==='SKU-118'&&z.day===S.end), c=change(x.cvr,y.cvr);
 return compactTitle('经营罗盘','<div class="home-tools">'+capFilters()+b('重置演示','resetDemo','','plain','aria-expanded="'+!!S.freshPrompt+'"')+'</div>','<span class="mobile-period scope">'+phaseName(S.start,S.end)+' · 对比前期</span>')+
 (S.freshPrompt?'<section class="panel pad fresh-confirm" id="fresh-confirm" tabindex="-1" aria-label="确认重置演示"><h2>重置到演示起点？</h2><p>恢复默认时间、渠道和商品，收起诊断。已完成的调查、草稿和已批准的历史回看都保留。</p><div class="buttons">'+b('取消','freshCancel','','plain')+b('确认重置演示','freshConfirm','','primary')+'</div></section>':'')+
 (draft||event?'<section class="priority-strip guided" aria-label="当前优先事项"><div class="priority-words"><i></i><div><b>'+(draft?'上次调查尚未完成':'投放回报下降')+'</b><p class="prior-detail">'+(draft?'可接着看已查证据和审核进度。':desc)+'</p></div></div><div class="buttons">'+(draft?resumeButton(draft)+(event?b('查看投放异常','gelDrill','roi','plain'):''):b('查看投放异常 '+icon('arrow'),'gelDrill','roi','primary'))+'</div></section>':'<p class="notice">这个时间或筛选范围没有待调查的投放异常。可继续看趋势，或在筛选中切到异常期。</p>')+
 gelRoiPanel()+'<div class="signals" aria-label="其他经营信号">'+
 b('<span><strong>库存与到货</strong><span>'+(st&&(S.sku==='all'||S.sku===st.sku)?'可售 '+N(ratio(st.units,st.rate),1)+' 天 / '+Math.max(0,st.eta-S.end)+' 天到货':'查看当前商品库存和补货')+'</span></span>'+icon('chev'),'gelDrill','stock','signal')+
 b('<span><strong>支付转化</strong><span>'+pctSentence(c)+'</span></span>'+icon('chev'),'gelDrill','cvr','signal')+'</div>'+
 panel('渠道与商品明细','点一行筛选当前看板',operatingTable(),'<div class="buttons">'+b('按商品','group','sku',S.survey==='sku'?'primary':'')+b('按渠道','group','c',S.survey==='sku'?'':'primary')+'</div>','gel-table')+
 '<p class="panel-note">'+(S.records.some(x=>x.status==='approved')?'已批准的调查可从调查记录回看。新一轮仍需单独审核。':'共 42 天。最后 7 天在本轮批准模拟处置后开放。')+'</p>';
};
function scopeControls(rows,ms){
 return '<details class="flow-scope"'+(S.scopeOpen?' open':'')+'><summary>调整调查范围</summary>'+
 (!S.showFilters?'<div class="filters flow-inline-filters">'+params()+'</div>':'') +
 (rows.length?'<div class="plan-chooser" aria-label="选择调查计划">'+rows.map(p=>b(lot(p.id)+' · '+amount(p.delta),'targetPlan',p.id,targetPlan()===p.id?'mint-pill':'','aria-pressed="'+(targetPlan()===p.id)+'"')).join('')+'</div>':'<p>当前范围暂无投放计划可选，可返回经营罗盘修改筛选。</p>')+
 (ms.length?'<p class="panel-note">如只想核查某条素材，请在素材明细选中它，再点「仅调查这条素材」。</p>':'')+
 b('恢复系统推荐','targetPlan','','plain')+'</details>';
}
function plansBlock(rows){
 const first=rows[0], net=rows.reduce((a,r)=>a+r.delta,0);
 if(!first)return '<h2>计划花费增量</h2><p>这个范围没有可比较的投放计划。可返回罗盘调整时间或商品。</p>';
 const meter=(label,v,k,id,cl='lead')=>'<button '+attrs(k,id)+' class="contrib-row"><span>'+label+'</span><span class="bar-line"><span class="bar '+cl+'" style="width:'+Math.min(100,Math.max(2,Math.abs(v)/Math.max(1,Math.abs(first.delta),Math.abs(net-first.delta))*100))+'%"></span><span class="bar-text '+cl+'">'+amount(v)+'</span></span></button>';
 return '<div class="contrib-head"><h2>计划花费增量</h2><span class="scope">合计 '+amount(net)+'</span>'+(net>0?'<span class="scope">增量最高的计划占 '+N(first.delta/net*100,1)+'%</span>':'')+'</div><div class="contrib-rows">'+meter(lot(first.id),first.delta,'gelPlan',first.id)+meter('其他计划合计',net-first.delta,'showPlans','','other')+'</div>'+
 (S.showPlans?'<div class="plan-chooser">'+rows.map(p=>b(lot(p.id)+' · '+amount(p.delta),'gelPlan',p.id,S.plan===p.id?'mint-pill':'')).join('')+'</div>':'');
}
function chosenAsset(ms){
 const m=ms.find(x=>x.id===S.material);
 if(!m)return '';
 return '<section class="material-stage" id="chosen-material"><div class="selected-material"><strong>正在查看：'+asset(m.id)+'</strong>'+b('清除查看','material','','plain')+'</div>'+
 '<div class="source-list"><div><span class="source-icon">'+icon('audio')+'</span><strong>素材原文</strong><span>'+m.claims+'</span></div><div><span class="source-icon">'+icon('carton')+'</span><strong>落地商品权益</strong><span>'+edition(m.sku,m.version)+'</span></div></div>'+
 '<div class="action-row">'+b(S.showRaw?'收起原始记录':'查看原始记录','toggleRaw','','plain','aria-expanded="'+!!S.showRaw+'"')+b(S.only===m.id?'恢复整组调查':'仅调查这条素材','only',S.only===m.id?'':m.id,'plain')+'</div>'+
 (S.showRaw?'<div class="raw-drawer"><h3>原始素材记录</h3><p>'+asset(m.id)+' · '+m.id+' / '+m.sku+' / '+m.version+'</p>'+m.records.map(x=>'<div><code>'+x.key+'</code><span>'+day(x.day)+' · '+money(x.sp)+' · ROI '+(x.sp?N(ratio(x.gmv,x.sp),2):'无投放花费')+'</span></div>').join('')+'</div>':'')+'</section>';
}
roiView=function(){
 const [v,p]=compare(), rows=eligibleRows(), rec=recommendation(), target=targetPlan(), ms=materials();
 const summary='<p class="case-metrics">投放回报 '+(p.sp?N(p.roi,2):'无基期花费')+' → '+(v.sp?N(v.roi,2):'无本期花费')+' · 花费 '+money(p.sp)+' → '+money(v.sp)+' · 归因成交额 '+money(p.gmv)+' → '+money(v.gmv)+'</p>';
 const why=rec?'该计划比上期多花 '+money(rec.delta)+(rows.reduce((a,x)=>a+x.delta,0)>0?'，占整体新增花费 '+N(rec.delta/rows.reduce((a,x)=>a+x.delta,0)*100,1)+'%。':'。'):'当前没有发现花费增加的计划。可以在当前范围核对样本，或先调整筛选。';
 return crumb('投放异常')+compactTitle('投放异常详情',queryContext(null),summary)+
 '<section class="surface event-surface"><div class="flow-start"><div><h2>'+(S.redoFrom?'沿用上次调查范围':S.targetPlan?'本次调查范围':'建议先查')+'</h2><strong>'+(target?lot(target):'当前筛选范围')+'</strong><p>'+(S.only?'只核查「'+asset(S.only)+'」。':S.targetPlan&&S.targetPlan!==rec?.id?'已使用你选择的计划。Agent 会核对该计划的变化。':why)+'</p></div>'+(matchDraft(target,S.only)?resumeButton(matchDraft(target,S.only)):b('开始 Agent 调查 '+icon('arrow'),'start','','primary'))+'</div>'+
 scopeControls(rows,ms)+plansBlock(rows)+
 '<details class="flow-scope" id="asset-explore"'+(S.material||S.explore?' open':'')+'><summary>查看素材分析'+(S.plan?' · '+lot(S.plan):'')+'</summary>'+
 (ms.length?'<div class="buttons">'+b('按花费','sort','sp',S.sort==='sp'?'mint-pill':'')+b('按投放回报','sort','roi',S.sort==='roi'?'mint-pill':'')+'</div>'+scatter(ms)+materialTable(ms)+chosenAsset(ms):'<p>当前计划和时间范围内没有在投素材。可选择其他计划或调整时间。</p>')+'</details></section>'+
 '<div class="action-row">'+mainBack()+'</div>';
};
agentView=function(){
 const a=S.analysis, waiting=S.needsFollowup, status=waiting?'证据已保留，等待继续补查':S.progress<3?(S.progress===1?'正在核对素材和流量表现':'正在比较正常对照'):'调查已完成，可以查看处置建议';
 const current=S.runPlan?lot(S.runPlan):'当前筛选范围';
 return crumb('Agent 调查')+compactTitle('投放异常调查',queryContext(S.runPlan),'<p class="case-metrics">'+status+'</p>')+
 progressStrip()+'<div class="agent-surface">'+panel('调查证据',a?.inspected?.length?'当前范围有 '+a.inspected.length+' 条素材可核查。':'先比较前后两期是否有可用样本。','<div class="details">'+runCards()+'</div>'+
 (waiting?'<div class="notice">补查方向：'+html(S.followupReason||'对照同一范围内的其他计划与素材')+'</div>':S.progress>=3?'<p class="notice">'+(a?.mode==='material'?'已核实宣传权益不一致。是否造成回报下降，仍待验证。':'现有证据不足以建议暂停投放。')+'</p>':''),'<span class="scope">本地模拟</span>')+'</div>'+
 '<div class="action-row">'+mainBack('返回异常详情','returnEvent')+
 (waiting?b('继续补充调查','followup','','primary'):S.progress>=3?b('查看调查结论与处置建议','review','','primary'):b('立即核查下一项','next','','plain'))+'</div>';
};
reviewView=function(){
 const a=S.analysis;if(!a||!S.review)return agentView();
 const options=[...(a.mode==='material'?[['approved','批准模拟暂停','暂停「'+asset(a.bad.id)+'」，保留其他计划和素材。']]:[]),['more','退回补充调查','保留已有证据，按选定方向补查。'],['rejected',a.mode==='material'?'驳回处置建议':'结束调查，不作处置','保留调查记录，返回经营罗盘。']];
 const choice=options.find(x=>x[0]===S.reviewChoice);
 return crumb('人工审核')+compactTitle('调查结论与人工审核',queryContext(S.runPlan),'<p class="case-metrics">根据已经核实的事实作决定。</p>')+
 panel(a.mode==='material'?'建议暂停存在权益错配的素材':'没有足够证据支持暂停投放',a.mode==='material'?'影响范围：'+asset(a.bad.id)+'。本次只改变演示状态。':'可以退回补查，也可以结束并保留记录。','<div class="review-content"><div class="details">'+runCards()+'</div><fieldset class="decisions"><legend>你打算怎么处理？</legend>'+options.map(([v,title,note])=>'<label><input type="radio" name="review-choice" value="'+v+'" '+(S.reviewChoice===v?'checked':'')+'><span><b>'+title+'</b><small>'+note+'</small></span></label>').join('')+'</fieldset>'+
 (S.reviewChoice==='more'?'<label class="flow-select">补查方向<select id="followup-direction"><option>对照同一范围内的其他计划与素材</option><option '+(S.followupReason?.startsWith('复核')?'selected':'')+'>复核同类计划的点击成本</option></select></label>':'' )+'</div>','<span class="scope">人工决定</span>','review-surface')+
 '<div class="action-row">'+mainBack('返回调查','returnAgent')+(choice?b(choice[0]==='rejected'?'确认结束，不作处置':choice[1],'decide',choice[0],'primary'):'')+'</div>';
};
function resultView(){
 const r=findRecord(S.caseId);
 if(!r)return '';
 const ok=r.status==='approved';
 return crumb(ok?'模拟处置已生效':'调查已结束')+compactTitle(ok?'已批准模拟暂停':'调查结束，未处置',queryContext(S.runPlan))+
 panel(ok?'已暂停「'+asset(S.runMaterial)+'」':'本轮未改变投放状态',ok?'其他投放未更改。可以比较本轮处置前后的经营数据。':'证据和审核决定已保存；本轮不会开放 7 天回看。','<div class="buttons">'+
  (ok?b('查看 7 天回看','watch','','primary'):b('返回经营罗盘','home','','primary'))+b('再调查一次','redo',r.caseId,'plain')+'</div>','','review-surface')+
 '<div class="action-row">'+(ok?mainBack():'')+b('查看调查记录','history','','plain')+'</div>';
}
watchView=function(){
 if(!canWatch())return '<p>这轮尚未批准模拟处置，无法查看观察期。</p>'+mainBack();
 const prev=S.beforeWatch||{start:29,end:35}, [a,v]=[metrics(prev.start,prev.end),metrics(36,42)];
 const b0=metrics(Math.max(1,prev.start-(prev.end-prev.start+1)),prev.start-1);
 const observed=ads(36,42).filter(x=>x.id===S.runMaterial).reduce((s,x)=>s+x.sp,0);
 
 return crumb('7 天回看')+compactTitle('7 天经营回看',queryContext(S.runPlan),'<p class="case-metrics">处置后观察 · 第 36 至 42 天；末两天归因暂估。</p>')+
 '<div class="priority-strip watch-strip"><span class="priority-words"><i></i><span>「'+asset(S.runMaterial)+'」处置后投放花费为 '+money(observed)+'</span></span></div>'+gelRoiPanel()+
 (S.inspectRange?panel('选中时段',rangeName(...S.inspectRange),'<p>花费 '+money(metrics(...S.inspectRange).sp)+' · 归因成交额 '+money(metrics(...S.inspectRange).gmv)+'</p>'):'')+panel('处置前后对比','同一时间口径与筛选范围','<div class="table-wrap"><table><thead><tr><th>经营指标</th><th>异常前</th><th>调查期</th><th>处置后观察</th></tr></thead><tbody>'+[
 ['投放花费','sp',money],['归因成交额','gmv',money],['投放回报','roi',n=>Number.isFinite(n)?N(n,2):'无投放花费'],['访客','uv',N],['支付转化率','cvr',n=>Number.isFinite(n)?N(n*100,2)+'%':'无访客']].map(([label,key,fmt])=>'<tr><th scope="row">'+label+'</th>'+[b0,a,v].map(x=>'<td>'+fmt(x[key])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p class="notice">前后变化只能用于观察，不能单凭这组数据确认回报变化由该素材造成。</p><details class="flow-scope"><summary>查看本次调查证据与人工决定</summary><div class="details">'+runCards()+'</div><p>人工决定：批准模拟暂停。</p></details>','','gel-table')+
 '<div class="action-row">'+b('再调查一次','redo',S.watchRunId,'plain')+b('查看调查记录','history','','plain')+b('返回经营罗盘','home','','primary')+'</div>';
};
historyView=function(){
 const rec=findRecord(S.archive), date=x=>{const time=x.reviewedAt||x.updatedAt||x.startedAt;return time?' · '+new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(time)):'';};
 const title=x=>x.runPlan?lot(x.runPlan):'投放异常';
 const scope=x=>rangeName(x.scope.start,x.scope.end)+(x.only?' · '+asset(x.only):'')+date(x);
 const rows=(data,actions,status)=>'<div class="history-rows">'+data.map(x=>'<div><div><strong>'+title(x)+'</strong><p>'+scope(x)+' · '+status(x)+'</p></div><div class="buttons">'+actions(x)+'</div></div>').join('')+'</div>';
 return compactTitle('调查记录',b('重新体验','fresh','','plain'),'<p class="case-metrics">继续未完成的调查，或复查之前的审核和观察结果。</p>')+
 (S.freshPrompt?'<section class="panel pad fresh-confirm" id="fresh-confirm" aria-label="确认重新体验"><h2>从默认经营罗盘重新开始？</h2><p>当前模拟状态将恢复初始值。已有历史和 '+S.drafts.length+' 条未完成调查仍保留在调查记录中。</p><div class="buttons">'+b('取消','freshCancel','','plain')+b('确认重新体验','freshConfirm','','primary')+'</div></section>':'')+
 (S.drafts.length?panel('未完成的调查','各轮独立保存证据和审核进度。',rows(S.drafts,x=>resumeButton(x),x=>x.phase==='review'?'待审核':x.phase==='more'?'待补查':'调查中')):'')+
 panel('已结束的调查','',S.records.length?rows(S.records,x=>b('查看调查详情','recordRead',x.caseId,'plain')+(x.status==='approved'?b('查看 7 天回看','recordWatch',x.caseId,'plain'):'')+b('再调查一次','redo',x.caseId,'plain'),x=>x.status==='approved'?'已批准模拟暂停':'已结束，未处置'):'<p>还没有审核过的调查。可从经营罗盘查看投放异常。</p>')+
 (rec?'<section id="record-read">'+panel('调查详情',title(rec)+' · '+scope(rec),(()=>{const orig={analysis:S.analysis,progress:S.progress,steps:S.steps,runPlan:S.runPlan};Object.assign(S,{analysis:rec.analysis,progress:3,steps:rec.steps,runPlan:rec.runPlan});const out=runCards();Object.assign(S,orig);return '<div class="details">'+out+'</div><p class="notice">人工决定：'+(rec.status==='approved'?'批准模拟暂停':'结束调查，未改变投放状态')+'。</p>';})())+'</section>':'')+
 '<div class="action-row">'+mainBack()+'</div>';
};
const priorStock=stockView, priorCvr=conversionView;
stockView=function(){return panelWithDiagnostic(priorStock().replaceAll('SKU 库存与补货','商品库存与补货').replaceAll('以 SKU 汇总','按商品汇总').replaceAll(/SKU-\d+ · /g,''),'stock');};
conversionView=function(){return panelWithDiagnostic(priorCvr(),'cvr');};

document.addEventListener('toggle',e=>{if(e.target.id==='asset-explore')S.explore=e.target.open;if(e.target.classList?.contains('flow-scope')&&e.target.textContent.startsWith('调整调查范围'))S.scopeOpen=e.target.open;},true);
const priorFilter=filterFor;
filterFor=function(){const d=priorFilter();return d?d.replace('</dialog>','<form id="custom-period" class="flow-scope"><strong>自定义分析时间</strong><div class="custom-days"><label>从第几天<input name="fromDay" type="number" required min="1" max="'+(canWatch()?42:35)+'" value="'+S.start+'"></label><label>到第几天<input name="toDay" type="number" required min="1" max="'+(canWatch()?42:35)+'" value="'+S.end+'"></label></div><p class="notice" aria-live="polite">'+(canWatch()?'可选择第 1 至 42 天。':'可选择第 1 至 35 天，后续观察数据尚未开放。')+'</p>'+b('应用自定义时间','applyCustom','','plain','type="button"')+'</form></dialog>'):'';};
document.addEventListener('submit',e=>{if(e.target.id==='custom-period'){e.preventDefault();act('applyCustom');}});
const stableDraw=oldDraw;
draw=function(){
 root.dataset.screen=S.view;
 if(S.view==='result'){
  saveSession();root.innerHTML=resultView(); restoreDOM();document.querySelector('.mobile-filter').hidden=true;
  if(S.jump){S.jump=null;requestAnimationFrame(()=>{scrollTo(0,0);root.focus({preventScroll:true});});}
 }else{stableDraw();}
};
if(S.view!=='channels')draw();
scheduleStep();
addEventListener('scroll',()=>{clearTimeout(scrollSave);scrollSave=setTimeout(()=>{if(['agent','review'].includes(S.view))keepRun();saveSession();},160);},{passive:true});

'use strict';
/* Presentation adapter. Existing app owns all datasets, actions and saved investigation state. */
let wbRoute=null, wbSource=null, wbChoice=null;
const wbScrolls=new Map();
const wbOrigDraw=draw, wbOrigAct=act;
const wbDispose=()=>{const p=root.querySelector('.wb-pane:not([hidden])');if(p)wbScrolls.set(p.getAttribute('data-pane-key'),p.scrollTop);};
const wbNode=(tag,cl,txt)=>{const n=document.createElement(tag);n.className=cl||'';if(txt)n.textContent=txt;return n;};
function wbMove(parent,...items){parent.append(...items.flat().filter(Boolean));return parent;}
function wbLink(label,action,v,cl='plain'){
 const n=wbNode('button',cl,label);n.type='button';n.dataset.action=action;n.dataset.val=v;return n;
}
function wbGroup(title,...items){
 const n=wbNode('section','wb-group');if(title)n.append(wbNode('h2','wb-section-label',title));return wbMove(n,...items);
}
function wbTitle(o){
 const title=o.find(x=>x.matches('.page-title,.hero,.cross-hero')); 
 const crumb=o.find(x=>x.matches('.case-crumb,.crumbs'));const header=wbNode('header','wb-toolbar');
 if(crumb){crumb.classList.add('wb-return');header.append(crumb);}
 if(title)header.append(title);
 return header;
}
function wbPartition(){
 if(root.querySelector('.wb-shell'))return;
 const view=S.view, focus=document.activeElement;
 const all=[...root.children];if(!all.length)return;
 const channel=all.find(x=>x.matches('.cross-work'));
 const elements=channel?[...channel.children]:all;
 const sel=(q)=>elements.find(n=>n.matches(q));
 const many=q=>elements.filter(n=>n.matches(q));
 const h=wbTitle(elements), entries=[];
 const tab=(key,label,...items)=>entries.push({key,label,items:items.flat().filter(Boolean)});
 const toolbar=wbNode('div','wb-context'), foot=wbNode('footer','wb-actions');
 const addfoot=(...items)=>wbMove(foot,...items);
 const row=sel('.action-row');
 const title=sel('.page-title,.hero,.cross-hero');
 if(view==='home'){
  const chart=sel('.roi-surface'), signals=sel('.signals'), cross=sel('.cross-entry');
  const overview=wbNode('div','wb-homegrid');
  const side=wbGroup('监控分项',signals);
  const status=wbNode('p','wb-aside-kicker','来源与范围');side.append(status,cross);
  if(matchMedia('(max-width:760px) and (max-height:735px)').matches){
   const spending=chart.querySelector('.spend-trend');
   if(spending)spending.remove();
   wbMove(overview,chart);
   tab('overview','趋势总览',overview);
   tab('signals','其他监控',side,...(spending?[wbGroup('',spending)]:[]));
  }else{
   wbMove(overview,chart,side);
   tab('overview','趋势总览',overview);
  }
  tab('details','渠道与商品明细',sel('.gel-table'),sel('.panel-note'));
  const priorities=sel('.priority-strip,.notice');if(priorities)toolbar.append(priorities);
  const reset=sel('.fresh-confirm');if(reset)toolbar.append(reset);
 }else if(view==='roi'){
  const box=sel('.event-surface');
  if(box){
   const children=[...box.children], start=children.find(x=>x.matches('.flow-start')), assets=children.find(x=>x.id==='asset-explore');
   const other=children.filter(x=>x!==start&&x!==assets);
   if(start)toolbar.append(start);
   tab('plans','计划与范围',wbGroup('',other));
   if(assets){assets.open=true;tab('assets','素材与证据',wbGroup('',assets));}
  }
  const next=sel('.cross-entry');if(next)tab('channels','跨渠道证据',next);
  addfoot(row);
 }else if(view==='agent'){
  if(sel('.short-progress'))toolbar.append(sel('.short-progress'));
  tab('investigation','调查工作台',sel('.investigation-desk')||sel('.agent-surface'));addfoot(row);
 }else if(view==='review'){
  if(sel('.short-progress'))toolbar.append(sel('.short-progress'));
  tab('review','人工签批',sel('.investigation-desk')||sel('.review-surface'));addfoot(row);
 }else if(view==='result'){
  if(sel('.short-progress'))toolbar.append(sel('.short-progress'));
  tab('result','处置归档',sel('.investigation-desk')||sel('.review-surface'));addfoot(row);
 }else if(view==='stock'||view==='cvr'){
  const layout=sel('#diagnosis-source'), [data,other]=layout?[...layout.children]:[];
  if(layout&&data)layout.replaceChildren(data);
  tab('overview',view==='stock'?'库存清单':'转化趋势',layout);
  tab('clues',view==='stock'?'风险窗口':S.cvDay?'第 '+S.cvDay+' 天线索':'当天线索',other);
  tab('diagnosis','AI 诊断',sel('.diagnosis'));
  if(sel('.cross-entry'))tab('channels','跨渠道证据',sel('.cross-entry'));
  // The two operational views already contain filters; keep them persistent above the work area.
 }else if(view==='watch'){
  tab('trend','走势',sel('.priority-strip'),sel('.roi-surface'),...many('.panel:not(.gel-table)'));
  tab('table','三期对比与证据',sel('.gel-table'));addfoot(row);
 }else if(view==='result'){
  tab('result','处置结果',sel('.review-surface'));addfoot(row);
 }else if(view==='history'){
  const sections=many('.panel:not(.fresh-confirm)'), base=sections.filter(n=>!n.matches('.cross-detail'));
  tab('history','投放调查',base);
  const read=sel('#record-read');if(read)tab('record','本轮详情',read);
  const cross=sections.find(n=>n.matches('.cross-detail'));
  tab('cross-history','多源调查',cross||wbGroup('多源调查',wbNode('p','wb-empty','当前没有多源调查记录。可从多源渠道开始查证。'),wbLink('打开多源渠道','wbNavigate','channels')));
  const reset=sel('.fresh-confirm');if(reset)toolbar.append(reset);
  addfoot(row);
 }else if(view==='channels'){
  const bar=sel('.cross-tabs');if(bar)toolbar.append(bar);
  const main=sel('.cross-launch');if(main){
   const actions=[...main.querySelectorAll('button')];
   const slot=wbNode('div','wb-channel-actions');
   wbMove(slot,actions);toolbar.append(slot);
  }
  const summaries=many('.panel.cross-detail');
  if(xs().source==='all'){
   tab('overview','四源概况',sel('.cross-source-grid'),summaries[0]);
  }else{
   tab('overview','指标与趋势',sel('.cross-kpis'),summaries[0]);
   const deep=summaries.slice(1,-1);
   if(deep.length)tab('funnel',xs().source==='crm'?'30 天复购':'成交与售后',deep);
   if(summaries.length>1)tab('sources','来源明细',summaries.at(-1));
  }
  const result=sel('#cross-result');
  if(result)tab('investigation','本轮调查',result);
 }else tab('other','任务',elements.filter(e=>!e.matches('dialog,.page-title,.hero,.case-crumb,.crumbs')));
 const unused=elements.filter(e=>!e.closest('.wb-toolbar,.wb-context,.wb-actions')&&!entries.some(t=>t.items.some(i=>i===e||i.contains(e)))&&e!==title&&!e.matches('dialog,.case-crumb,.crumbs')&&e.parentNode);
 if(!['roi','channels'].includes(view)&&entries[0])entries[0].items.push(...unused);
 const usable=entries.filter(t=>t.items.length);
 if(!usable.length)usable.push({key:'empty',label:'任务',items:[wbNode('p','wb-empty','此任务暂无可查看的内容。')]});
 if(!usable.some(t=>t.key===wbChoice))wbChoice=usable[0].key;
 const shell=wbNode('div','wb-shell'+(view==='channels'?' cross-work':''));shell.dataset.workView=view;
 const nav=wbNode('div','wb-tabs');
 if(usable.length>1)nav.setAttribute('aria-label','当前任务视图');
 nav.setAttribute('role','tablist');
 const deck=wbNode('div','wb-deck');
 for(const t of usable){
  const key=view+'-'+(view==='channels'?xs().source+'-':'')+t.key, btn=wbLink(t.label,'wbTab',t.key,'wb-tab');
  btn.id='tab-'+key;btn.setAttribute('role','tab');btn.setAttribute('aria-selected',String(t.key===wbChoice));btn.setAttribute('aria-controls','pane-'+key);btn.tabIndex=t.key===wbChoice?0:-1;
  nav.append(btn);
  const pane=wbNode('section','wb-pane');pane.dataset.paneKey=key;pane.id='pane-'+key;pane.hidden=t.key!==wbChoice;
  pane.setAttribute('role','tabpanel');pane.setAttribute('aria-labelledby',btn.id);pane.tabIndex=0;
  wbMove(pane,t.items);deck.append(pane);
  if(!pane.hidden)pane.scrollTop=wbScrolls.get(key)||0;
 }
 if(usable.length<2)nav.classList.add('wb-one');
 const dialogs=all.filter(x=>x.matches('dialog'));
 wbMove(shell,h,toolbar,nav,deck,foot.children.length?foot:null);
 root.prepend(shell);
 for(const old of [...root.children])if(old!==shell&&!dialogs.includes(old))old.remove();
 const active=deck.querySelector('.wb-pane:not([hidden])');
 if(active)active.scrollTop=wbScrolls.get(active.dataset.paneKey)||0;
 if(focus&&focus!==document.body&&focus.isConnected&&!focus.closest('[hidden]')&&!S.showFilters)focus.focus({preventScroll:true});
 document.querySelectorAll('nav [aria-current="page"]').forEach(n=>n.removeAttribute('aria-current'));
 const rootArea=['agent','review','result'].includes(view)?'agent':view;
 document.querySelector('[data-wb-route="'+rootArea+'"]')?.setAttribute('aria-current','page');
}
function wbShow(key,putFocus=false){
 const nav=root.querySelector('.wb-tabs'), tab=nav?.querySelector('[data-val="'+key+'"]');if(!tab)return;
 wbDispose();
 wbChoice=key;
 for(const ctl of nav.querySelectorAll('[role=tab]')){
  const chosen=ctl===tab;ctl.tabIndex=chosen?0:-1;ctl.setAttribute('aria-selected',String(chosen));
  const pane=document.getElementById(ctl.getAttribute('aria-controls'));pane.hidden=!chosen;
  if(chosen)pane.scrollTop=wbScrolls.get(pane.dataset.paneKey)||0;
 }
 if(putFocus)tab.focus({preventScroll:true});
}
draw=function(){
 const v=S.view,c=v==='channels'?xs().source:null;
 if(v!==wbRoute||c!==wbSource){
  wbChoice=v==='channels'&&xs().run&&!xs().collapsed&&['watch','review'].includes(xs().step)?'investigation':null;
  wbRoute=v;wbSource=c;
 }
 wbDispose();wbOrigDraw();wbPartition();
};
function wbPreferred(action){
 const m={diagSource:'overview',diagToggle:'diagnosis',recordRead:'record',crossStart:'investigation',crossShow:'investigation',crossOpen:'investigation',crossResult:'investigation',crossReview:'investigation',crossDecision:'investigation',crossSupplement:'investigation',crossWatch:'investigation',crossHide:'overview',crossRedo:'overview'};
 return m[action];
}
act=function(k,v=''){
 if(k==='wbTab'){wbShow(v,true);return;}
 if(k==='wbNavigate'){
  if(!['home','channels','stock','cvr','history'].includes(v))return;
  if(v===S.view)return;
  if(v==='home'||v==='history'){wbOrigAct(v);return;}
  if(S.view!=='home')wbOrigAct('home');
  if(v==='channels')wbOrigAct('crossEnter','home');else wbOrigAct('gelDrill',v);
  return;
 }
 if(k==='diagSource')wbShow('overview');
 wbOrigAct(k,v);
 const chosen=wbPreferred(k);
 if(chosen&&k!=='diagSource')wbShow(chosen);
 if(k==='cvDay'&&S.view==='cvr'){
  const t=root.querySelector('.wb-tab[data-val="clues"]');
  if(t){t.textContent='第 '+S.cvDay+' 天线索';t.classList.add('wb-tab-notice');wbShow('clues',true);}
 }
};
document.addEventListener('keydown',e=>{
 const tab=e.target.closest('.wb-tabs [role=tab]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
 const tabs=[...tab.closest('[role=tablist]').querySelectorAll('[role=tab]')], i=tabs.indexOf(tab);
 const next=e.key==='Home'?tabs[0]:e.key==='End'?tabs.at(-1):tabs[(i+(e.key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length];
 e.preventDefault();wbShow(next.dataset.val,true);
});
matchMedia('(max-width:760px) and (max-height:735px)').addEventListener('change',()=>{if(S.view==='home')draw();});
document.body.classList.add('workbench-active');
draw();
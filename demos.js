/* rizet ngan. — Lab 真实可交互在线 Demo 模块（纯前端本地运行，零后端依赖） */
window.RIZET_DEMOS = (() => {
  'use strict';

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /* Demo 1：锚点式引导阅读原型（点击句段 → 选择不同思考脚手架 → 原地生成引导式追问） */
  function renderGuidedReadingDemo(host) {
    const passages = [
      {
        id: 'p1',
        text: '当用户真正想读懂一篇复杂长文时，一键生成的三行摘要往往让人产生“我已经懂了”的错觉，却抹掉了作者最宝贵的推理过程。',
        scaffolds: {
          premise: '这句话隐含了一个前提：摘要消解了思考摩擦力。反过来问——在什么阅读场景下（例如快速筛选 20 篇论文），摘要反而是必要的前置滤网？',
          counter: '反例观察：许多高频使用 AI 摘要的读者，会先看三行结论再决定是否跳回原文精读。真正的问题或许不是摘要本身，而是“缺少从摘要跳回原文证据的锚点”。',
          structure: '论证结构：对比「三行摘要带来的理解错觉」与「保留推理过程的真实收益」，核心张力在于效率与内化深度。',
        },
      },
      {
        id: 'p2',
        text: '如果 AI 不急着替人给出标准答案，而是在你停顿或划线的那一句旁边抛出一个尖锐追问，阅读就会重新变成一场双向对话。',
        scaffolds: {
          premise: '前提假设：读者在划线那一刻处于“愿意停下来思考”的状态。若用户只是在碎片时间浏览，追问会不会反而显得说教？',
          counter: '产品对照：Readwise Reader 把 AI 放在显式呼出的快捷键后，而不是自动弹窗打断阅读，正是为了保护这种脆弱的注意力流。',
          structure: '方案主张：将 AI 定位从「答案生成器」转为「锚点式思考脚手架」，触发时机绑定在用户的显式停留或划线行为上。',
        },
      },
      {
        id: 'p3',
        text: '判断一个 AI 阅读工具好不好用，最终不是看它能多快把一万字压缩成两百字，而是看读完一周后，你还能用自己的话复述出几个真正改变判断的观点。',
        scaffolds: {
          premise: '这里提出了一个新衡量指标：「一周后的可复述观点数」。它比传统的“日均摘要生成次数”更贴近长期学习价值，但也更难被产品直接埋点度量。',
          counter: '商业现实张力：能够明显提升留存指标的功能，有时和长期认知收益并不完全同步，产品经理需要在即时爽感与长期复利之间做取舍。',
          structure: '收束升华：用可观察的长期结果指标重新定义产品北极星，把讨论拉回真实用户价值。',
        },
      },
    ];

    let activeId = passages[0].id;
    let activeMode = 'premise';

    const wrap = el('div', 'demo-stage');
    const head = el('div', 'demo-head');
    head.append(
      el('span', 'demo-badge', '可交互原型 · 本地运行'),
      el('span', 'demo-tip', '点击下方任意段落，再切换右侧思考脚手架体验引导阅读')
    );

    const grid = el('div', 'demo-reading-grid');
    const left = el('div', 'demo-passage-col');
    const right = el('div', 'demo-scaffold-col');

    const tabs = [
      { key: 'premise', label: '追问前提' },
      { key: 'counter', label: '联系反例' },
      { key: 'structure', label: '拆解论证' },
    ];

    const tabRow = el('div', 'demo-tab-row');
    const outBox = el('div', 'demo-scaffold-out');
    const noteInput = el('textarea', 'demo-note-input');
    noteInput.rows = 2;
    noteInput.placeholder = '记一句你自己的反驳或延伸想法…';
    const savedHint = el('div', 'demo-saved-hint');
    noteInput.addEventListener('input', () => {
      savedHint.textContent = noteInput.value.trim() ? '已记录到当前锚点笔记（本地临时状态）' : '';
    });

    function sync() {
      left.querySelectorAll('.demo-passage').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.id === activeId);
      });
      tabRow.querySelectorAll('button').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.mode === activeMode);
      });
      const current = passages.find(p => p.id === activeId);
      outBox.textContent = current.scaffolds[activeMode];
    }

    for (const p of passages) {
      const btn = el('button', 'demo-passage', p.text);
      btn.type = 'button';
      btn.dataset.id = p.id;
      btn.onclick = () => { activeId = p.id; sync(); };
      left.append(btn);
    }

    for (const t of tabs) {
      const b = el('button', 'demo-tab', t.label);
      b.type = 'button';
      b.dataset.mode = t.key;
      b.onclick = () => { activeMode = t.key; sync(); };
      tabRow.append(b);
    }

    right.append(tabRow, outBox, noteInput, savedHint);
    grid.append(left, right);
    wrap.append(head, grid);
    host.append(wrap);
    sync();
  }

  /* Demo 2：表达结构与节奏练习镜（本地实时分析口水词、模糊词与结论结构） */
  function renderExpressionMirrorDemo(host) {
    const sampleText = '我觉得这个功能其实还挺不错的，就是目前可能稍微有点复杂，大家用起来大概会觉得不太顺手。所以我建议我们可以先保留最核心的三个步骤，把高级设置收进二级抽屉，这样新用户在第一分钟就能跑通主流程。';
    const fillers = ['我觉得', '其实', '还挺', '就是', '可能', '稍微', '大概', '有点', '不太'];
    const strongMarkers = ['建议', '保留', '收进', '第一分钟', '核心', '验证', '结论', '因此', '所以'];

    const wrap = el('div', 'demo-stage');
    const head = el('div', 'demo-head');
    head.append(
      el('span', 'demo-badge', '本地即时诊断 · 零上传'),
      el('span', 'demo-tip', '输入或编辑一段产品观点/汇报草稿，即时查看冗余词高亮与表达结构')
    );

    const textarea = el('textarea', 'demo-mirror-input');
    textarea.rows = 4;
    textarea.value = sampleText;

    const metricsRow = el('div', 'demo-metrics');
    const previewBox = el('div', 'demo-highlight-box');

    function analyze() {
      const raw = textarea.value.trim();
      const chars = raw.length;
      const sentences = raw ? raw.split(/[。！？!?]+/).filter(Boolean) : [];
      let fillerHits = 0;
      let strongHits = 0;

      for (const f of fillers) {
        const m = raw.match(new RegExp(f, 'g'));
        if (m) fillerHits += m.length;
      }
      for (const s of strongMarkers) {
        const m = raw.match(new RegExp(s, 'g'));
        if (m) strongHits += m.length;
      }

      const clarity = chars === 0 ? '—' : fillerHits <= 2 && strongHits >= 2 ? '清晰克制' : fillerHits >= 5 ? '建议收紧修饰词' : '基本清晰';
      metricsRow.replaceChildren(
        makeMetric('字数 / 句数', `${chars} 字 · ${sentences.length} 句`),
        makeMetric('模糊/口水词', `${fillerHits} 处`),
        makeMetric('行动与判断锚点', `${strongHits} 处`),
        makeMetric('结构体感', clarity)
      );

      // 高亮渲染
      previewBox.replaceChildren();
      if (!raw) {
        previewBox.textContent = '输入文字后将自动标注可精简的模糊修饰词与核心判断词。';
        return;
      }
      const pattern = new RegExp(`(${[...fillers, ...strongMarkers].join('|')})`, 'g');
      const parts = raw.split(pattern);
      for (const part of parts) {
        if (!part) continue;
        if (fillers.includes(part)) {
          previewBox.append(el('mark', 'mark-filler', part));
        } else if (strongMarkers.includes(part)) {
          previewBox.append(el('mark', 'mark-strong', part));
        } else {
          previewBox.append(document.createTextNode(part));
        }
      }
    }

    function makeMetric(k, v) {
      const box = el('div', 'demo-metric');
      box.append(el('span', 'demo-metric-k', k), el('strong', 'demo-metric-v', v));
      return box;
    }

    textarea.addEventListener('input', analyze);
    const legend = el('div', 'demo-legend');
    legend.innerHTML = '<span><mark class="mark-filler">暖赭高亮</mark> 可尝试删减的模糊/填充词</span><span><mark class="mark-strong">橄榄高亮</mark> 明确的判断与行动锚点</span>';

    wrap.append(head, textarea, metricsRow, previewBox, legend);
    host.append(wrap);
    analyze();
  }

  /* Demo 3：人机交接边界沙盒（切换自动化策略并模拟执行一条 4 步任务流） */
  function renderWorkflowSandboxDemo(host) {
    const stepsData = [
      { name: '读取本周用户反馈记录', risk: 'low', reversible: true, detail: '只读扫描本地 18 条反馈文本，无外部副作用。' },
      { name: '聚类高频体验摩擦并生成草稿', risk: 'low', reversible: true, detail: '在本地工作区输出 3 类问题归因与优先级建议。' },
      { name: '按标签归档本地素材文件夹', risk: 'mid', reversible: true, detail: '修改本地目录结构，支持一键撤销还原。' },
      { name: '向团队频道发送本周结论摘要', risk: 'high', reversible: false, detail: '涉及外部可见消息，发后不可撤回。' },
    ];

    let policy = 'balanced'; // auto | balanced | manual
    let runState = stepsData.map(() => 'idle'); // idle | done | paused

    const wrap = el('div', 'demo-stage');
    const head = el('div', 'demo-head');
    head.append(
      el('span', 'demo-badge', 'Agent 授权策略沙盒'),
      el('span', 'demo-tip', '切换授权策略并点击模拟运行，对比不同交接边界的体感')
    );

    const policyRow = el('div', 'demo-tab-row');
    const policies = [
      { id: 'auto', label: '全自动黑箱（不暂停）' },
      { id: 'balanced', label: '分级授权（推荐 · 外部动作停顿确认）' },
      { id: 'manual', label: '逐步审批（每步均确认）' },
    ];

    const list = el('div', 'demo-steps-list');
    const actionRow = el('div', 'demo-action-row');
    const runBtn = el('button', 'demo-primary-btn', '模拟运行工作流');
    const summaryText = el('span', 'demo-saved-hint');

    function renderList() {
      policyRow.querySelectorAll('button').forEach(b => b.classList.toggle('is-active', b.dataset.p === policy));
      list.replaceChildren();
      stepsData.forEach((st, idx) => {
        const row = el('div', `demo-step-row is-${runState[idx]}`);
        const badgeText = st.risk === 'high' ? '不可逆 · 外部影响' : st.risk === 'mid' ? '本地变更 · 可撤销' : '只读/草稿 · 安全';
        const statusText = runState[idx] === 'done' ? '已执行' : runState[idx] === 'paused' ? '等待人工确认' : '待运行';

        const top = el('div', 'demo-step-top');
        top.append(
          el('strong', '', `${idx + 1}. ${st.name}`),
          el('span', `demo-risk risk-${st.risk}`, badgeText),
          el('span', 'demo-step-status', statusText)
        );
        row.append(top, el('p', 'demo-step-desc', st.detail));

        if (runState[idx] === 'paused') {
          const confirmBtn = el('button', 'demo-confirm-btn', '审阅摘要并授权继续');
          confirmBtn.type = 'button';
          confirmBtn.onclick = () => {
            runState[idx] = 'done';
            advanceFrom(idx + 1);
          };
          row.append(confirmBtn);
        }
        list.append(row);
      });
    }

    function advanceFrom(startIdx) {
      for (let i = startIdx; i < stepsData.length; i++) {
        const st = stepsData[i];
        const mustPause = policy === 'manual' || (policy === 'balanced' && st.risk === 'high');
        if (mustPause) {
          runState[i] = 'paused';
          summaryText.textContent = `已在第 ${i + 1} 步停顿：向你请求确认后再执行关键动作。`;
          renderList();
          return;
        }
        runState[i] = 'done';
      }
      summaryText.textContent = policy === 'auto'
        ? '全部 4 步已静默完成——效率最高，但第 4 步对外消息未经你最后一眼复核。'
        : '工作流已完成：安全步骤静默加速，关键不可逆节点始终由你把关。';
      renderList();
    }

    for (const p of policies) {
      const b = el('button', 'demo-tab', p.label);
      b.type = 'button';
      b.dataset.p = p.id;
      b.onclick = () => {
        policy = p.id;
        runState = stepsData.map(() => 'idle');
        summaryText.textContent = '';
        renderList();
      };
      policyRow.append(b);
    }

    runBtn.type = 'button';
    runBtn.onclick = () => {
      runState = stepsData.map(() => 'idle');
      advanceFrom(0);
    };

    actionRow.append(runBtn, summaryText);
    wrap.append(head, policyRow, list, actionRow);
    host.append(wrap);
    renderList();
  }

  function mount(demoId, container) {
    container.replaceChildren();
    if (demoId === 'guided-reading') renderGuidedReadingDemo(container);
    else if (demoId === 'expression-mirror') renderExpressionMirrorDemo(container);
    else if (demoId === 'workflow-sandbox') renderWorkflowSandboxDemo(container);
  }

  return { mount };
})();

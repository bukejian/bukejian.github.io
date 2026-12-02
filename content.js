/* rizet ngan. — Spatial Experience 2.3 三层解耦内容数据模型（单一数据源）
 * 架构：Room（空间定义）→ Content（统一内容索引）→ Detail（结构化详情与按需文章/Demo）
 * 原则：三维物件、房间索引列表、统一阅读器与直达 URL 严格共用同一 Content ID；
 *       新增文章、实验或案例仅需更新本数据层与独立文章/Demo 文件，无需改动三维模型或核心渲染逻辑。
 */
(() => {
  'use strict';

  const BRAND = {
    name: 'Rizet Ngan',
    logoText: 'Rizet Ngan',
    role: 'AI Product Manager',
    roleZh: 'AI 产品经理',
    subtitle: 'AI 产品实践 · 产品判断 · 经营思考',
    headline: '把想法，做成产品。',
    email: 'hello@rizetngan.com',
    github: 'https://github.com/rizetngan',
  };

  /* ==================== 第一层：Room（2.9 四维精简空间定义 · 100% 对齐 nihao 分栏，零跨室重复） ==================== */
  const ROOMS = [
    {
      id: 'lab',
      num: '01',
      code: 'LAB & WORKS',
      label: 'Lab & Works',
      zh: '造物工坊',
      subEn: 'Products & Experiments',
      shortDesc: '亲手做出来的桌面产品（Actape / Snug / 工作流框架）与在线可玩 AI 交互原型',
      shortPreview: '自研产品档案与可交互 AI 原型',
      approachHint: '自研产品与在线可玩交互原型',
      anchor: { x: -4.75, y: 2.55, z: -7.0, side: -1 },
      z: -10,
      side: -1,
      cover: 'assets/doors/v29-lab.jpg',
      doorImg: 'assets/doors/v29-lab.jpg',
      cutaway: 'assets/spaces/cutaway-lab-v34.png',
      contentType: 'lab-works',
      contentIds: [
        'actape', 'snug', 'ai-workflow-delivery',
        'guided-reading', 'expression-mirror', 'workflow-sandbox',
      ],
    },
    {
      id: 'courtyard',
      num: '02',
      code: 'THINKING',
      label: 'Thinking',
      zh: '思考庭院',
      subEn: 'Essays & Reflections',
      shortDesc: '陈列原创长文与「正在思考」命题的露天庭院',
      shortPreview: '原创长文与「正在思考」命题',
      approachHint: '读长文，浏览「正在思考」',
      anchor: { x: 4.15, y: 1.65, z: -16, side: 1 },
      z: -16,
      side: 1,
      cover: 'assets/doors/v332-courtyard.jpg',
      doorImg: 'assets/doors/v332-courtyard.jpg',
      cutaway: 'assets/spaces/cutaway-courtyard-v34.png',
      contentType: 'writing',
      contentIds: [
        'essay-chat-to-workbench', 'essay-agent-trust', 'research-vibe-coding',
        'thought-01', 'thought-02', 'thought-03', 'thought-04', 'thought-05', 'thought-06',
      ],
    },
    {
      id: 'notes',
      num: '03',
      code: 'RESEARCH',
      label: 'Research',
      zh: '产品研究室',
      subEn: 'AI Product Teardowns & Reviews',
      shortDesc: '围绕标杆 AI 产品的拆解与实测',
      shortPreview: '标杆 AI 产品的拆解与体验测评',
      approachHint: '浏览 AI 产品研究',
      anchor: { x: -4.75, y: 2.55, z: -22, side: -1 },
      z: -22,
      side: -1,
      cover: 'assets/doors/v332-notes.jpg',
      doorImg: 'assets/doors/v332-notes.jpg',
      cutaway: 'assets/spaces/cutaway-notes-v34.png',
      contentType: 'note',
      contentIds: [
        'note-readwise-breakdown',
        'note-granola-review',
        'note-cursor-workflow',
        'note-ima-breakdown',
        'note-notebooklm-breakdown',
        'note-perplexity-review',
      ],
    },
    {
      id: 'about',
      num: '04',
      code: 'ABOUT',
      label: 'About',
      zh: '关于我',
      subEn: 'Personal Archive & Growth',
      shortDesc: '个人简介、12 年 AI 成长编年史与联系方式',
      shortPreview: '个人档案海报与 12 年 AI 成长年谱',
      approachHint: '个人自述与 2014—现在成长记录',
      anchor: { x: -4.75, y: 2.55, z: -28, side: -1 },
      z: -28,
      side: -1,
      cover: 'assets/doors/v29-about.jpg',
      doorImg: 'assets/doors/v29-about.jpg',
      cutaway: 'assets/spaces/cutaway-about-v34.png',
      contentType: 'about',
      contentIds: ['about-me'],
    },
  ];

  // 非正式直达点：Entrance 玄关仅限地图与入场直达；Corridor 纳入地图与底栏
  const MAP_WAYPOINTS = {
    entrance: {
      id: 'entrance',
      label: 'Entrance',
      zh: '迎宾玄关',
      shortDesc: '推开正门双扇拱门步入的 6 米纯净石灰岩玄关',
      z: -1.55,
      inBottomIsland: false,
    },
    corridor: {
      id: 'corridor',
      label: 'Corridor',
      zh: '无限长廊',
      shortDesc: '地中海暖石拱廊，串联四个零重叠主题空间',
      doorImg: 'assets/doors/v34-corridor.jpg',
      z: -10.5,
      inBottomIsland: true,
    },
  };

  /* ==================== 第二层：Content（统一内容索引表，全局唯一 Content ID） ==================== */
  const CONTENTS = [
    // --- LAB · Experiments（兼容 nihao 扩展实验结构：wip / tag / link / repo / points / art） ---
    {
      id: 'guided-reading',
      type: 'experiment',
      subtype: 'ai-reading',
      title: '锚点式引导阅读原型',
      subtitle: '把 AI 阅读助手从“全文总结”拉回“带着问题精读原文”',
      summary: '不生成一键 TL;DR 替你读完，而是在你选中某句原文时，提供“追问前提 / 联系反例 / 拆解论证”三种轻脚手架。',
      cover: 'assets/rooms-v24/lab-screen-guided-reading.png',
      coverText: 'Guided Reading',
      tag: 'AI 阅读',
      tags: ['AI 阅读', '交互原型', '在线 Demo'],
      date: '2026-10',
      status: '在线可玩',
      wip: false,
      link: 'demos/guided-reading/index.html',
      repo: '',
      art: 'film',
      points: [
        { k: '核心思路', v: '选中原文段落触发局部追问，先引用原文前提再发问，保持读者主动思考。' },
        { k: '运行方式', v: '纯前端零后端本地演示，支持页内放大试玩与独立窗口打开。' },
      ],
      roomId: 'lab',
      featured: true,
      order: 1,
      objectId: 'guided-reading',
      hasDemo: true,
    },
    {
      id: 'expression-mirror',
      type: 'experiment',
      subtype: 'expression-tool',
      title: '表达结构与节奏练习镜',
      subtitle: '面向产品评审与跨部门汇报的本地实时文本诊断实验',
      summary: '纯本地运行的表达诊断镜：输入一段汇报草稿，即时标出填充词、空泛黑话、句长节奏与首句结论前置度。',
      cover: 'assets/rooms-v24/lab-screen-expression-mirror.png',
      coverText: 'Expression Mirror',
      tag: 'AI 互动',
      tags: ['产品表达', '本地实时诊断', '在线 Demo'],
      date: '2026-09',
      status: '在线可玩',
      wip: false,
      link: 'demos/expression-mirror/index.html',
      repo: '',
      art: 'dots',
      points: [
        { k: '核心思路', v: '用赤陶色高亮口水词、橄榄绿高亮结论锚点，原地激发改写而非替你一键改写。' },
        { k: '隐私边界', v: '100% 本地实时规则引擎运算，零网络上传、零延迟反馈。' },
      ],
      roomId: 'lab',
      featured: true,
      order: 2,
      objectId: 'expression-mirror',
      hasDemo: true,
    },
    {
      id: 'workflow-sandbox',
      type: 'experiment',
      subtype: 'agent-boundary',
      title: '人机交接边界沙盒',
      subtitle: '模拟 Agent 多步自动执行与关键人工检查点的交互沙盒',
      summary: '交互式策略沙盒：切换“全自动黑箱 / 关键节点确认 / 逐步确认”，亲身感受不同授权边界下的效率与安心感。',
      cover: 'assets/rooms-v24/lab-board-workflow-sandbox.png',
      coverText: 'Workflow Sandbox',
      tag: 'Agent 边界',
      tags: ['Agent 边界', '人机协同', '在线 Demo'],
      date: '2026-11',
      status: '进行中',
      wip: true,
      link: 'demos/workflow-sandbox/index.html',
      repo: '',
      art: 'film',
      points: [
        { k: '验证假设', v: '按“可逆性 × 影响半径”分级授权，只在对外不可逆关口暂停 3 秒请人拍板。' },
        { k: '关联沉淀', v: '与 Actape 安全机制及《Agent 产品的信任边界》深度文章互相印证。' },
      ],
      roomId: 'lab',
      featured: true,
      order: 3,
      objectId: 'workflow-sandbox',
      hasDemo: true,
    },

    // --- LAB & WORKS · Projects（2.9 并入 01 造物工坊北半区深度案例墙，彻底消除 Work / Garden 重复） ---
    {
      id: 'actape',
      type: 'project',
      kindGroup: 'product',
      subtype: 'desktop-automation',
      title: 'Actape',
      subtitle: '把高频重复桌面操作沉淀为可编排、可审阅工作流的轻量化自动化产品',
      summary: '面向知识工作者与高频多软件操作者的桌面自动化工具，重点解决“录制门槛高、执行黑箱不可信”的体验痛点。',
      cover: 'assets/actape-windows-preview.png',
      tags: ['Windows Desktop', '桌面自动化', '独立主导'],
      date: '2026',
      status: '进行中',
      roomId: 'lab',
      featured: true,
      order: 1,
      objectId: 'actape',
      hasDemo: false,
    },
    {
      id: 'snug',
      type: 'project',
      kindGroup: 'product',
      subtype: 'companion-tool',
      title: 'Snug for Windows',
      subtitle: '克制而直觉的桌面应用运行态管理与个人数字空间伴侣工具',
      summary: '聚焦多任务环境下的高频窗口切换与运行态收纳，用极度安静的列表秩序替代嘈杂的任务栏与系统监控噪音。',
      cover: 'assets/snug-phone-running.png',
      tags: ['Windows', '注意力管理', '克制设计'],
      date: '2026',
      status: '已验证',
      roomId: 'lab',
      featured: true,
      order: 2,
      objectId: 'snug',
      hasDemo: false,
    },
    {
      id: 'ai-workflow-delivery',
      type: 'project',
      kindGroup: 'product',
      subtype: 'methodology-delivery',
      title: '商业内容与产品协作的 AI 工作流方法论',
      subtitle: '源自多行业商业实践的 AI 场景评估、跨部门推进与交付风控框架',
      summary: '结合在省广集团、广东新华集团、希扬集团等机构的真实商业与产品实践，沉淀面向真实业务而非概念演示的 AI 产品推进框架。',
      cover: 'assets/lab-art/arch-sketch-main.jpg',
      tags: ['团队管理', 'AI 工作流', '商业交付'],
      date: '2025–2026',
      status: '已验证',
      roomId: 'lab',
      featured: true,
      order: 3,
      objectId: 'ai-workflow-delivery',
      hasDemo: false,
    },

    // --- GARDEN · Thoughts ---
    {
      id: 'thought-01',
      type: 'thought',
      subtype: 'observations',
      title: '为什么越像“全能聊天机器人”，用户越不知从何开口？',
      subtitle: 'Observations · 行业观察',
      summary: '空白输入框把拆解问题的认知负担全部推给了用户；好用的 AI 产品先给上下文脚手架，再保留对话逃生通道。',
      cover: 'assets/doors/v332-courtyard.jpg',
      tags: ['人机交互', 'Observations'],
      date: '2026-11',
      status: '持续观察',
      roomId: 'courtyard',
      featured: true,
      order: 1,
      objectId: 'garden-observations',
    },
    {
      id: 'thought-02',
      type: 'thought',
      subtype: 'perspectives',
      title: '基础模型每半年跃迁一次，应用层真正的壁垒在哪里？',
      subtitle: 'Perspectives · 产品判断',
      summary: '不是藏在后台的一段复杂 Prompt，而是业务上下文流入、结果无缝进入下一步与低成本回退的编排信任积累。',
      cover: 'assets/doors/v332-courtyard.jpg',
      tags: ['产品壁垒', 'Perspectives'],
      date: '2026-11',
      status: '观点沉淀',
      roomId: 'courtyard',
      featured: true,
      order: 2,
      objectId: 'garden-perspectives',
    },
    {
      id: 'thought-03',
      type: 'thought',
      subtype: 'questions',
      title: '“越快越好”真的是所有 AI 体验的唯一目标吗？',
      subtitle: 'Questions · 开放问题',
      summary: '思考型任务里，恰当的停顿、引用与留白反而帮助人保持主导感，而不被瀑布流式生成文本淹没。',
      cover: 'assets/doors/v332-courtyard.jpg',
      tags: ['体验节奏', 'Questions'],
      date: '2026-10',
      status: '推敲中',
      roomId: 'courtyard',
      featured: true,
      order: 3,
      objectId: 'garden-questions',
    },
    {
      id: 'thought-04',
      type: 'thought',
      subtype: 'perspectives',
      title: '个人用 AI 变快后，为什么很多团队整体交付并未变快？',
      subtitle: 'Perspectives · 产品判断',
      summary: '零散个人技巧没有沉淀为团队可评审、可验收的共享流程时，单点加速往往把瓶颈推向返工核查与跨部门对齐。',
      cover: 'assets/doors/v332-courtyard.jpg',
      tags: ['团队协作', 'Perspectives'],
      date: '2026-10',
      status: '观点沉淀',
      roomId: 'courtyard',
      featured: false,
      order: 4,
      objectId: 'garden-perspectives',
    },
    {
      id: 'thought-05',
      type: 'thought',
      subtype: 'questions',
      title: '产品经理能直接写出可运行原型后，PRD 的不可替代价值是什么？',
      subtitle: 'Questions · 开放问题',
      summary: '文档不再费力描述按钮点了会怎样，而应聚焦业务目标、边界条件、风控红线与“为什么否决另外三个方案”。',
      cover: 'assets/doors/v332-courtyard.jpg',
      tags: ['Vibe Coding', 'Questions'],
      date: '2026-10',
      status: '推敲中',
      roomId: 'courtyard',
      featured: false,
      order: 5,
      objectId: 'garden-questions',
    },
    {
      id: 'thought-06',
      type: 'thought',
      subtype: 'observations',
      title: '安静克制的界面与高信息密度一定矛盾吗？',
      subtitle: 'Observations · 行业观察',
      summary: '只要空间秩序稳定、层次清晰、留白有章法，人在安静界面里反而能更从容地消化高密度深度内容。',
      cover: 'assets/doors/v332-courtyard.jpg',
      tags: ['信息美学', 'Observations'],
      date: '2026-09',
      status: '持续观察',
      roomId: 'courtyard',
      featured: false,
      order: 6,
      objectId: 'garden-observations',
    },

    // --- 02 WRITING · 思考庭院（深度原创文章，2.9 由旧 Notes 迁入阳光思考庭院，与产品拆解室彻底解耦） ---
    {
      id: 'essay-chat-to-workbench',
      type: 'essay',
      subtype: 'essays',
      title: '从“对话框”到“工作台”：AI 产品为什么正在离开单一聊天窗口',
      subtitle: 'Thinking · 深度文章 · 6 分钟阅读',
      summary: '聊天窗口适合发散探索，却天然不擅长承接反复局部修订、版本对比与多对象协作。真正成熟的 AI 工具正在回到对象本身。',
      cover: 'assets/rooms-v29/writing-essay-workbench.png',
      tags: ['AI 范式', '工作台', '深度文章'],
      date: '2026-11-12',
      status: '已发布',
      roomId: 'courtyard',
      featured: true,
      order: 1,
      objectId: 'essay-chat-to-workbench',
    },
    {
      id: 'essay-agent-trust',
      type: 'essay',
      subtype: 'essays',
      title: 'Agent 产品的信任边界：什么时候该自动执行，什么时候必须停下来问人',
      subtitle: 'Thinking · 深度文章 · 7 分钟阅读',
      summary: '自动化程度并不是越高越好。基于“可逆性”与“影响半径”两个维度，可以把 Agent 动作清晰划分为三层授权边界。',
      cover: 'assets/rooms-v29/writing-essay-trust.png',
      tags: ['Agent', '信任边界', '深度文章'],
      date: '2026-10-24',
      status: '已发布',
      roomId: 'courtyard',
      featured: true,
      order: 2,
      objectId: 'essay-agent-trust',
    },
    // --- 03 NOTES · 产品拆解室（100% 专职外部 AI 产品拆解 + 体验测评，对齐 nihao 产品笔记板块） ---
    {
      id: 'note-readwise-breakdown',
      type: 'product-note',
      subtype: 'breakdown',
      title: 'Readwise Reader × AI 阅读流产品拆解',
      subtitle: 'Research · 产品拆解',
      summary: '从“稍后阅读吃灰”到“高质量知识消化”，拆解 Reader 如何用统一收件箱与轻量 AI 能力平衡信息摄入与深度思考。',
      cover: 'assets/rooms-v24/mag-note-readwise-breakdown.png',
      tags: ['产品拆解', 'Readwise Reader', 'AI 阅读'],
      date: '2026-10-08',
      status: '产品拆解',
      roomId: 'notes',
      featured: true,
      order: 1,
      objectId: 'note-readwise-breakdown',
    },
    {
      id: 'note-granola-review',
      type: 'product-note',
      subtype: 'review',
      title: 'Granola：不入侵会议室的无感 AI 笔记体验测评',
      subtitle: 'Research · 产品测评',
      summary: '为什么“不派机器人进会议室 + 尊重人类亲手记下的关键词”反而造就了极高口碑的 AI 会议产品？',
      cover: 'assets/rooms-v24/mag-note-granola-review.png',
      tags: ['产品测评', 'Granola', '克制 AI'],
      date: '2026-09-26',
      status: '产品测评',
      roomId: 'notes',
      featured: true,
      order: 2,
      objectId: 'note-granola-review',
    },
    {
      id: 'note-cursor-workflow',
      type: 'product-note',
      subtype: 'breakdown',
      title: 'AI 编程工作台交互拆解：Tab 预测、局部 Diff 与多步 Agent 的分工',
      subtitle: 'Research · 产品拆解',
      summary: '拆解新一代 AI IDE 如何按意图颗粒度拆分三种交互入口，而不把所有操作粗暴塞进侧边聊天栏。',
      cover: 'assets/rooms-v24/mag-note-cursor-workflow.png',
      tags: ['产品拆解', 'AI IDE', '工作流'],
      date: '2026-09-14',
      status: '产品拆解',
      roomId: 'notes',
      featured: true,
      order: 3,
      objectId: 'note-cursor-workflow',
    },
    {
      id: 'note-ima-breakdown',
      type: 'product-note',
      subtype: 'breakdown',
      title: 'ima 个人知识库产品拆解：微信入口便利与“存过≠读过”的边界',
      subtitle: 'Research · 产品拆解',
      summary: '围绕公众号与聊天文件沉淀场景，拆解 ima 如何降低入库摩擦，以及个人知识库如何跨越“收藏吃灰”断层。',
      cover: 'assets/rooms-v29/mag-note-ima-breakdown.png',
      tags: ['产品拆解', '个人知识库', '微信生态'],
      date: '2026-08-28',
      status: '产品拆解',
      roomId: 'notes',
      featured: false,
      order: 4,
      objectId: 'note-ima-breakdown',
    },
    {
      id: 'note-notebooklm-breakdown',
      type: 'product-note',
      subtype: 'breakdown',
      title: 'NotebookLM 资料源工作台拆解：有界上下文如何换取高信任度',
      subtitle: 'Research · 产品拆解',
      summary: '不拼全网开放问答，而是严格把回答锁死在用户上传的资料源内并附可点跳转引文，成为最被低估的 AI 学习范式。',
      cover: 'assets/rooms-v29/mag-note-notebooklm-breakdown.png',
      tags: ['产品拆解', 'NotebookLM', '源内溯源'],
      date: '2026-08-12',
      status: '产品拆解',
      roomId: 'notes',
      featured: false,
      order: 5,
      objectId: 'note-notebooklm-breakdown',
    },
    {
      id: 'note-perplexity-review',
      type: 'product-note',
      subtype: 'review',
      title: 'Perplexity 答案引擎体验测评：信息检索变快之后，信任瓶颈移去了哪？',
      subtitle: 'Research · 产品测评',
      summary: '高频调研场景实测：把“十条蓝色链接”压成带角标引用的结构化回答，显著提速初筛，但也放大了二手信源失真风险。',
      cover: 'assets/rooms-v29/mag-note-perplexity-review.png',
      tags: ['产品测评', 'AI 搜索', '信源核查'],
      date: '2026-07-30',
      status: '产品测评',
      roomId: 'notes',
      featured: false,
      order: 6,
      objectId: 'note-perplexity-review',
    },
    {
      id: 'research-vibe-coding',
      type: 'essay',
      subtype: 'research',
      title: 'Vibe Coding 如何重塑 AI 产品经理从判断到验证的闭环',
      subtitle: 'Thinking · 研究长文',
      summary: '结合亲手用代码验证交互假设的真实实践，记录原型验证成本下降后，产品经理在定义价值、收敛边界与跨部门协同上的角色演进。',
      cover: 'assets/rooms-v29/writing-essay-vibe.png',
      tags: ['Research', 'Vibe Coding', '产品闭环'],
      date: '2026-09-02',
      status: '研究记录',
      roomId: 'courtyard',
      featured: true,
      order: 3,
      objectId: 'research-vibe-coding',
    },

    // --- ABOUT ---
    {
      id: 'about-me',
      type: 'about',
      subtype: 'profile',
      title: 'Rizet Ngan',
      subtitle: 'AI Product Manager · Product Builder',
      summary: '关注 AI 产品、Agent、智能交互与软件创作。喜欢研究新技术如何变成真正好用的产品，从真实业务和用户场景中探索技术背后的“真需求”，也喜欢亲自动手验证自己的想法。',
      cover: 'assets/rooms-v33/about-portrait-v33.png',
      tags: ['AI 产品', 'Agent', '智能交互', '软件创作'],
      date: '2014 — 现在',
      status: '持续更新',
      roomId: 'about',
      featured: true,
      order: 1,
      objectId: 'about-archive',
    },
  ];

  /* ==================== 第三层：Detail（五类阅读器专属完整结构） ==================== */
  const DETAILS = {
    /* ---------- Work · Project（10 维完整结构） ---------- */
    actape: {
      platform: 'Windows Desktop',
      role: '产品定义 · 架构设计 · 独立落地与迭代',
      keyJudgment: '放弃复杂的节点连线画布，收敛为“线性步骤列表 + 单步可控抽屉 + 全局急停热键”，优先保障 60 秒内跑通首个宏。',
      gardenHighlights: {
        lead: '面向高频多软件操作者的轻量可控桌面自动化工作台：把安全边界与可解释性放在自动化长度之上。',
        pillars: [
          { label: '交互减法', text: '舍弃复杂节点连线画布，改为一眼可读的线性步骤列表与单步属性抽屉。' },
          { label: '安全可控', text: '内置录制去抖、速度倍率与 F6/F7 全局热键急停，彻底打消黑箱失控焦虑。' },
          { label: '渐进 AI', text: '确定性本地键鼠执行引擎优先，自然语言仅辅助生成可逐条审阅的步骤草稿。' },
        ],
        metricNote: '实测单条常用宏从录制、编辑到稳定回放闭环压缩至 60 秒内完成（自用与小范围试用阶段）。',
      },
      sections: [
        { heading: '背景', body: '在高频跨软件办公与日常测试场景里，大量固定重复的桌面点击与表单流转消耗了知识工作者的注意力，但传统 RPA 平台学习曲线过陡、轻量脚本工具又缺乏可视化透明反馈。' },
        { heading: '用户问题', body: '非研发用户看不懂脚本语法；老旧按键录制工具容易误触、缺少清晰步骤预览与全局急停保护，导致用户不敢把真实工作流交给自动化执行。' },
        { heading: '业务问题', body: '桌面效率工具普遍存在“首次配置门槛高 → 试用 3 分钟即流失”的断层，如果不能在 1 分钟内建立可控感与首次成功体验，后续高级功能根本无从谈起。' },
        { heading: '产品判断', body: '克制地放弃“全能节点连线画布”与强绑云端账号，明确聚焦个人桌面的轻量可控工作流器：把 80% 高频场景收敛为一眼可读的线性步骤，把安全边界和可解释性放在自动化长度之上。' },
        { heading: '解决方案', body: '构建单屏低噪主工作台：左侧宏集合目录 + 右侧清晰步骤列表与单步属性抽屉，内置录制去抖、速度倍率、循环次数与 F6/F7 全局热键急停机制，支持托盘静默常驻与本地持久化。' },
        { heading: '我的职责', body: '作为项目发起人与产品负责人，独立完成问题定义、交互减法决策、四层客户端架构设计、原型迭代与真实桌面回归验收。' },
        { heading: 'AI 技术方案', body: '采取“100% 确定性本地键鼠执行引擎优先 + AI 语义步骤草稿渐进辅助”的务实路线：先确保底层执行零幻觉、零延迟，再探索自然语言描述任务生成“可逐条人工审阅修改”的步骤草稿。' },
        { heading: '验证过程', body: '按周设定单目标里程碑（W1 录制回放闭环 → W2 步骤编辑持久化 → W3 误触保护与热键稳定），全部基于真实 Windows 日常高频任务验收，持续修复热键冲突与长循环中断延迟问题。' },
        { heading: '真实成果', body: '已产出可稳定日常自用与小范围试用的 Windows 桌面客户端（坚持事实原则，不编造大规模商业营收或虚构用户量）；实测单条常用宏从录制到验证运行闭环可压缩在 60 秒内完成。' },
        { heading: '后续迭代', body: '下一阶段优先推进：① 执行前高风险步骤高亮与单步断点调试；② 引入轻量自然语言到步骤草稿的 AI 辅助生成，在保留完全可控感的前提下继续降低编排成本。' },
      ],
      links: [
        { label: 'GitHub · Actape ↗', url: 'https://github.com/rizetngan/Actape', external: true },
        { label: '体验人机边界沙盒 Demo', action: 'openDemo', demoId: 'workflow-sandbox' },
      ],
    },

    snug: {
      platform: 'Windows / Companion UI',
      role: '产品定位 · 信息架构 · 体验设计',
      keyJudgment: '把“窗口管理”重新定义为“注意力管理”：砍掉 CPU/内存仪表盘焦虑，收敛为运行中/全部双视角与两项最高频直接动作。',
      gardenHighlights: {
        lead: '多任务 AI 协作时代的安静桌面伴侣：3 秒扫清全部活跃应用，用低噪秩序替代拥挤任务栏。',
        pillars: [
          { label: '克制减法', text: '经两周真实工作流自测，果断删掉所有制造焦虑的 CPU/内存仪表盘曲线。' },
          { label: '直觉高频', text: '收敛为“运行中 / 全部”双视图 + 即时搜索 + 置顶 / 关闭两项最高频直接动作。' },
          { label: '不滥用 AI', text: '窗口枚举与检索坚持 100% 本地毫秒级原生实现，绝不为贴标签硬塞大模型。' },
        ],
        metricNote: '已完成 Windows 运行态实时聚合、瞬时搜索与高频多任务切换稳定性自测。',
      },
      sections: [
        { heading: '背景', body: 'AI 协作时代，知识工作者同时开启浏览器、编辑器、多个 Agent 工具与文档窗口成为常态，Windows 原生任务栏在窗口超过十个后迅速变得拥挤难辨。' },
        { heading: '用户问题', body: '用户在高频切换任务时很难在 3 秒内扫清“当前到底有哪些活跃应用”，想快速置顶或关闭某几个窗口往往需要在任务栏反复悬停翻找。' },
        { heading: '业务问题', body: '市面效率启动器大多偏向极客快捷键或塞满 CPU/内存监控曲线，普通多任务用户需要的是安静的秩序感，而不是另一块制造焦虑的监控仪表盘。' },
        { heading: '产品判断', body: '拒绝堆砌系统监控参数，把核心价值锁定在“3 秒扫清运行态 + 一键置顶/关闭”，让工具本身保持低噪隐形、不抢夺主工作区注意力。' },
        { heading: '解决方案', body: '顶层仅保留“运行中 / 全部”双视图与单一即时搜索框；每条应用仅展示图标、名称、窗口数与“置顶 / 关闭”两个直接按钮，支持桌面侧边停靠与轻伴侣视图。' },
        { heading: '我的职责', body: '独立负责场景洞察、连续两周自用后的功能减法决策、视觉秩序规范与 Windows 窗口运行态采集原型落地。' },
        { heading: 'AI 技术方案', body: '克制评估 AI 必要性：窗口枚举、进程聚合与模糊匹配完全采用本地原生毫秒级实现，绝不为贴标签强行塞入大模型；仅在未来“按工作上下文自动归类应用工作区”时评估轻量语义能力。' },
        { heading: '验证过程', body: '以“两周真实工作流自测”作为删减门禁：凡是两周内从未点击的指标（如内存百分比进度条）全部果断移除，换取更高的列表扫描清晰度。' },
        { heading: '真实成果', body: '完成 Windows 运行态实时识别、瞬时搜索、窗口计数与一键置顶/关闭核心闭环，已通过高频多任务切换稳定性自测（处于自用打磨阶段，不虚构外部商业指标）。' },
        { heading: '后续迭代', body: '计划围绕“场景化工作区快照”（一键切入深度写作态或产品评审态、只保留关联窗口）开展下一轮轻量验证。' },
      ],
      links: [
        { label: 'GitHub · Snug for Windows ↗', url: 'https://github.com/rizetngan/snug-for-windows', external: true },
      ],
    },

    'ai-workflow-delivery': {
      platform: '组织协作 · 产品方法论与管理交付',
      role: '产品负责人 · 跨部门推进 · 业务架构',
      keyJudgment: '团队用 AI 提效的关键不是给每个人发聊天账号，而是把业务经验拆解为可验收的中间产物、清晰人机交接点和可复用的团队工作流。',
      gardenHighlights: {
        lead: '沉淀自省广集团、广东新华集团、希扬集团等真实商业与产品现场的 AI 协作推进方法论。',
        pillars: [
          { label: '综合成本口径', text: '计算“生成 + 核验 + 返工 + 跨部门沟通”全链路成本，拒绝为概念演示买单。' },
          { label: '四段式架构', text: '输入结构化 → 模型多案草拟 → 风险项显性标注 → 人工审定回流团队规则库。' },
          { label: '原型先行', text: '先以可运行小切口原型跑通 2 周小团队真实试点，验证有效耗时后再扩研发投入。' },
        ],
        metricNote: '已多次应用于跨部门方案评审与业务试点推进（严守保密边界，不虚构财务数字）。',
      },
      sections: [
        { heading: '背景', body: '结合在省广集团、广东新华集团、希扬集团等机构的真实商业、内容与产品实践，持续观察各类业务团队引入 AI 工具时的真实落地阻力与组织协同规律。' },
        { heading: '用户问题', body: '一线业务与内容同事面对通用聊天框时，往往出现“会写提示词的少数人偶发提效，大多数人产出不稳定、返工比手写还累”的断层。' },
        { heading: '业务问题', body: '企业在评估 AI 投入时容易被炫酷演示误导，忽略了核验、返工、版权合规与审批流衔接的隐性综合成本，导致试点难规模化复用。' },
        { heading: '产品判断', body: '坚持“业务综合成本优先于技术炫技”：先算清每条有效交付物的全链路成本（生成 + 核验 + 返工 + 跨部门沟通），再决定做工作台、半自动助手还是保持人工环节。' },
        { heading: '解决方案', body: '建立四段式业务工作流框架：输入结构化（统一参考素材与约束）→ 模型多案草拟对比 → 风险与事实项显性标注 → 人工审定并将修正经验回流团队规则库。' },
        { heading: '我的职责', body: '主导业务现场调研、AI 场景优先级排序、跨部门（业务/设计/研发）边界拉齐、小切口原型试点推进与交付风险清单管控。' },
        { heading: 'AI 技术方案', body: '拒绝把复杂业务塞进一条巨型黑箱 Prompt，拆解为模块化上下文组装 + 可独立替换底层模型的标准步骤 + 分层质量校验门禁。' },
        { heading: '验证过程', body: '推行“可运行原型先行 → 2 周小团队真实任务试点 → 复盘返工率与有效耗时 → 再决定研发投入规模”的务实推进节奏。' },
        { heading: '真实成果', body: '沉淀出一套在跨部门评审、业务试点及本个人产品工坊中反复验证有效的推进方法论（严守事实与保密边界，不编造或泄露企业内部具体财务数据）。' },
        { heading: '后续迭代', body: '持续把组织协作中验证过的共性模式反哺到个人工具与 Lab 原型（人机边界沙盒、表达练习镜），实现商业判断与一线动手能力双向校准。' },
      ],
      links: [
        { label: '阅读《从对话框到工作台》', action: 'openContent', contentId: 'essay-chat-to-workbench' },
        { label: '查看个人背景与联系', action: 'openContent', contentId: 'about-me' },
      ],
    },

    /* ---------- Lab · Experiment（9 维完整结构 + 独立 Demo） ---------- */
    'guided-reading': {
      demoId: 'guided-reading',
      demoUrl: 'demos/guided-reading/index.html',
      sections: [
        { heading: '实验目标', body: '验证一种克制的 AI 阅读交互范式：不替代读者看完文章，而是帮助读者在精读高密度长文时保持主动思考与独立判断。' },
        { heading: '假设', body: '如果 AI 不输出全文 TL;DR 摘要，而是在用户选中的原文锚点旁只提出 2–3 句启发式追问（追问前提 / 联系反例 / 拆解论证），读者主动批注与一周后复述留存率会明显更高。' },
        { heading: '技术和模型选择', body: '原型验证期优先采用零后端依赖纯前端可控脚手架数据，剥离网络延迟与生成随机性干扰，先精准验证“锚点触发 + 三模式对照”交互心智本身是否成立；后续生产态拟配轻量长上下文模型。' },
        { heading: '提示词与工具', body: '强制三条结构化约束：① 必须先原样引用选中段落中的关键前提；② 输出严格控制在 2–3 句内禁止长篇说教；③ 明确按“反例 / 边界条件 / 论证链”单维度发问。' },
        { heading: '原型', body: '构建独立暖纸阅读工作台（支持嵌入主站 iframe 与独立新窗口运行），左侧原文段落锚点可切换，右侧提供三类思考脚手架实时对照与本地批注留存。' },
        { heading: '验证', body: '使用真实行业深度长文进行对照自测，分别体验“先看一键摘要”与“带锚点追问精读”两种流程下的思考停顿与复述完整度。' },
        { heading: '结果', body: '克制的 2–3 句局部追问显著降低了信息过载与说教感，且先引用原文再发问让读者更容易回到作者的真实论证上下文。' },
        { heading: '复盘', body: '单一“精读追问”模式并不适合所有阅读时刻——当用户只是带着明确目的快速查资料时，主动追问反而构成打扰。下一步需区分“速查检索”与“深度精读”两种显式心智模式。' },
      ],
      links: [
        { label: '对照阅读：Readwise Reader 拆解', action: 'openContent', contentId: 'note-readwise-breakdown' },
      ],
    },

    'expression-mirror': {
      demoId: 'expression-mirror',
      demoUrl: 'demos/expression-mirror/index.html',
      sections: [
        { heading: '实验目标', body: '帮助产品经理在跨部门方案评审与汇报前，用 1 分钟发现草稿里的口水填充词、空泛修饰与结论后置问题，快速收紧表达。' },
        { heading: '假设', body: '比起给一段表达打一个模糊的“82 分”，直接把原文里的空话（赤陶色）与逻辑锚点（橄榄绿）原地双色高亮对照，能立刻激发使用者亲手改写。' },
        { heading: '技术和模型选择', body: '先用零延迟本地规则引擎完成高频填充词、黑话词表、平均句长与首句结论前置度分析，保证 0ms 即时输入反馈与 100% 本地隐私；仅在后续需要识别“无实证断言”时评估接入小参数语义模型。' },
        { heading: '提示词与工具', body: '梳理产品评审高频口头冗余词库（如“其实、然后、赋能、抓手、大概、基本上”）与结论引导锚点词（如“建议、结论、核心原因、因为”），建立透明可解释的诊断口径。' },
        { heading: '原型', body: '纯前端独立页面支持实时编辑、草稿与收紧稿一键对照、四项结构指标实时刷新与双色原文高亮，支持手机与桌面无缝使用。' },
        { heading: '验证', body: '在日常产品需求评审提纲与个人文章初稿自查中高频使用，观察从看见高亮到完成压缩改写的真实耗时与体感阻力。' },
        { heading: '结果', body: '原地定位到具体词句的改写转化率远高于综合打分或 AI 一键润色（一键重写常丢失个人语气，而高亮提示让人自己瞬间删掉 30% 废话）。' },
        { heading: '复盘', body: '纯词表规则还无法捕捉“句子很短但缺少实证依据的空泛承诺”，下一版计划加入“数据/案例依据缺失提醒”。' },
      ],
      links: [],
    },

    'workflow-sandbox': {
      demoId: 'workflow-sandbox',
      demoUrl: 'demos/workflow-sandbox/index.html',
      sections: [
        { heading: '实验目标', body: '把抽象的“Agent 授权边界”讨论具象成可亲手操作的交互沙盒，让产品与研发在 30 秒内直观体感不同自动执行策略的差异。' },
        { heading: '假设', body: '按“可逆性 × 影响半径”把多步任务分级，只对高风险不可逆步骤暂停展示 3 秒可读摘要请人拍板，比“全自动黑箱”更让人安心，又比“每步弹窗”高效得多。' },
        { heading: '技术和模型选择', body: '采用确定性状态机模拟 4 步典型办公 Agent 流水线（只读扫描 → 本地草稿 → 团队看板更新 → 外部客户发信），把注意力完全聚焦在人机交接的交互节奏与心理预期上。' },
        { heading: '提示词与工具', body: '围绕三层风险标签（只读可逆 / 团队可见变更 / 外部不可逆）设计清晰的状态色标与暂停确认摘要模板，避免技术日志式报错轰炸。' },
        { heading: '原型', body: '独立交互沙盒支持自由切换“全自动黑箱 / 关键节点确认 / 逐步确认”三种策略，实时运行任务流并触发人工审批暂停与继续执行。' },
        { heading: '验证', body: '作为 Actape 自动化安全机制与《Agent 产品的信任边界》深度文章的配套验证工具，用于演示与内部评审拉齐共识。' },
        { heading: '结果', body: '亲手点过三种策略后，团队很快达成共识：用户担心的不是多停顿 2 秒，而是系统在未打招呼的情况下改写了外部不可逆状态。' },
        { heading: '复盘', body: '下一步拟为高风险确认节点补齐“变更差异清单（Diff）”与“影响对象抽样预览”，让人工拍板真正具备判断依据而非形式化点确定。' },
      ],
      links: [
        { label: '阅读《Agent 产品的信任边界》', action: 'openContent', contentId: 'essay-agent-trust' },
      ],
    },

    /* ---------- Notes · Essays（独立长文文件按需加载） ---------- */
    'essay-chat-to-workbench': {
      category: 'AI 交互范式',
      readTime: '6 分钟阅读',
      articleFile: 'assets/articles/essay-chat-to-workbench.js',
      quote: '当用户需要把 40% 的精力花在“向 AI 解释我现在正指着哪里”时，交互形态本身就该从聊天框升级为对象工作台了。',
      links: [
        { label: '对照体验：锚点式引导阅读原型', action: 'openDemo', demoId: 'guided-reading' },
      ],
    },

    'essay-agent-trust': {
      category: 'Agent 产品设计',
      readTime: '7 分钟阅读',
      articleFile: 'assets/articles/essay-agent-trust.js',
      quote: '真正的自动化体验不是消灭人的存在，而是让人只在“影响不可逆”的关口出现，并用 3 秒做出有把握的决定。',
      links: [
        { label: '亲手试玩：人机交接边界沙盒', action: 'openDemo', demoId: 'workflow-sandbox' },
      ],
    },

    'research-vibe-coding': {
      category: '产品方法论研究',
      readTime: '研究记录',
      articleFile: 'assets/articles/research-vibe-coding.js',
      quote: '当“做出可运行原型”的门槛下降了一个数量级，产品经理最稀缺的能力不再是画线框图，而是分辨什么值得做与何时该克制。',
      links: [
        { label: '查看 AI 工作流交付框架', action: 'openContent', contentId: 'ai-workflow-delivery' },
      ],
    },

    /* ---------- Notes · Product Notes（完整兼容 nihao 拆解/测评双结构 + 保留 7 维 sections） ---------- */
    'note-readwise-breakdown': {
      targetProduct: 'Readwise Reader',
      noteKind: '拆解',
      period: '2026.10',
      link: 'https://readwise.io/read',
      question: '它在读前、读中、读后各放了什么 AI 功能？哪一层最值得迁移到“锚点式引导阅读”？',
      problem: '经常阅读行业长文、论文、PDF 和 Newsletter 的知识工作者，资料散落在各处，收藏后很难系统阅读、批注与回找；Reader 试图用统一收件箱把“摄入—精读—划线沉淀”串成闭环。',
      highlight: '全键盘流顺滑、排版接近独立出版物；Ghostreader AI 严格附着在段落与选中文本上按需唤起，不强行弹出聊天气泡打断阅读心流。',
      improve: '为新用户提供更轻量的默认两级队列模板以降低上手配置成本；在精读模式引入可开关的“章节锚点反向追问”，把收藏进一步转化为可复述的理解。',
      body: '【目标用户与场景】Reader 明显服务于高频重度阅读者，而不是偶尔收藏几篇文章的轻度用户。它通过 Feed → Inbox → Later/Archive 三级漏斗解决信息过载，但高自由度的过滤视图也拉高了新人的首次配置门槛。\n\n【克制的 AI 站位】它证明了专业向 AI 产品不必把聊天框摆在画面正中央——先把阅读对象本身和标注流做到极致，再让 AI 附着在具体段落上按需补位，反而能释放更高的长期留存价值。',
      sections: [
        { heading: '产品背景', body: '信息摄入渠道高度碎片化（长文、PDF、Newsletter、字幕、社交长帖），传统稍后阅读工具只解决了“一键存下来”，普遍沦为永不打开的吃灰收藏夹。' },
        { heading: '核心场景', body: '每日高频摄入行业长文与英文资料的知识工作者，在通勤筛选订阅源、晚间沉浸精读、原地划线批注与跨篇检索回顾的全链路阅读场景。' },
        { heading: '产品逻辑', body: '构建“Feed（信息流初筛）→ Inbox（待读队列）→ Later / Archive（归档沉淀）”三级漏斗；把高亮划线结构化沉淀，Ghostreader AI 严格附着在段落与文档上按需唤起。' },
        { heading: '体验分析', body: '全键盘流操作极其顺滑；把网页、PDF、邮件统一渲染成安静克制的出版物排版；AI 退居阅读对象之后，不强行弹窗打断心流。' },
        { heading: '问题', body: '三级队列与过滤视图对新用户存在明显心智与配置门槛；中文生态导入链路偏折腾；读前摘要好用但缺少“读完后反向追问检验理解”的内化机制。' },
        { heading: '改进建议', body: '为新用户提供更轻量的默认两级队列起步模板；在精读模式引入可开关的“章节锚点追问”与“关联过往相左笔记”轻提示。' },
        { heading: '个人判断', body: 'Readwise Reader 证明了专业向 AI 产品不需要把聊天框摆在画面中央——先把阅读秩序与工作流打磨到极致，轻量 AI 反而能释放更高留存价值。' },
      ],
      links: [
        { label: '体验我的对应原型：锚点式引导阅读', action: 'openDemo', demoId: 'guided-reading' },
      ],
    },

    'note-granola-review': {
      targetProduct: 'Granola',
      noteKind: '测评',
      period: '2026.09',
      link: 'https://www.granola.ai',
      question: '“不派机器人进会议室”的克制设计为什么能赢下口碑？它与传统会议纪要工具的边界在哪？',
      verdict: '极具启发的克制型 AI 会议笔记：把人类亲手记下的关键词当作优先级信号，比全自动流水账纪要贴心得多。',
      feeling: '持续深度使用约 6 周，覆盖跨部门评审、1v1 访谈与需求同步会。本机静默采集音频转写彻底消解了客户会议里突然冒出录制 Bot 的社交尴尬；会后 AI 基于我的手记要点补全上下文与待办，读起来很像我自己整理的笔记。不过中文专有名词与多人插话区分偶有偏差，且不长留原始录音，核对争议数字时需更依赖人工复核。',
      rating: '★★★★☆',
      tags: ['克制 AI', '会议工作流', '个人笔记'],
      image: '',
      body: '【为什么“不入会”成了核心卖点】许多外部客户沟通或临时讨论并不适合突然多出一个“AI 录音助手”参会席位。Granola 精准切中了真实会议里的社交心理，让工具退到用户桌面一角静默辅助。\n\n【产品启发】与其让模型把整场一小时对话一视同仁压缩成平淡总结，不如让使用者随手记下 5 行真正关心的关键词，再由 AI 围绕人的意图补齐论据与行动项——这才是高信任感的人机协作。',
      sections: [
        { heading: '产品背景', body: '市面上大多数 AI 会议纪要工具选择派一个“虚拟 Bot”进入 Zoom / 腾讯会议录制，虽实现简单，却在客户沟通与敏感讨论中频繁造成社交尴尬与抵触。' },
        { heading: '核心场景', body: '持续深度使用约 6 周，覆盖线上跨部门评审、1v1 访谈与需求同步会——既需要专注倾听当下对话，又不想会后遗漏关键结论、责任人与待核验事项。' },
        { heading: '产品逻辑', body: '在本机系统层静默采集音频转写，同时给用户一块极简手记白纸；会后以用户亲手记下的只言片语为最高权重信号，由 AI 结合转写补齐完整上下文与行动项。' },
        { heading: '体验分析', body: '不入侵会议室彻底消解了社交顾虑；把人类手记作为优先级锚点，使生成的纪要真正贴合“我最关心的事”，而不是机械冗长的逐字流水账。' },
        { heading: '问题', body: '中文复杂专有名词与多人插话时的说话人区分偶有偏差；不长期保留原始音频回放在核对争议数字或原话时依赖转写准确度；团队级协作分发偏弱。' },
        { heading: '改进建议', body: '为关键数字、日期与承诺句段提供 10 秒局部音频核验回放能力，并增强中文混合英文术语表的用户自定义词典。' },
        { heading: '个人判断', body: '极具启发的“克制型 AI 产品”范本：它的壁垒不在 ASR 识别率本身，而在于洞察会议里的真实社交心理，让 AI 围绕人的意图补位而非抢麦。' },
      ],
      links: [],
    },

    'note-cursor-workflow': {
      targetProduct: '新一代 AI 编程工作台',
      noteKind: '拆解',
      period: '2026.09',
      link: '',
      question: '面对高密度对象工作流，AI IDE 如何按任务颗粒度拆解三种入口而不塞进同一个聊天框？',
      problem: '代码编辑高度结构化且需要频繁局部修改，单一侧边聊天窗口会导致大量复制粘贴损耗与上下文丢失，无法匹配毫秒级补全到跨文件重构的多尺度任务。',
      highlight: '精准分层设计：行级即时 Tab 预测（零打断）→ 选中区原地局部 Diff 改写（可控半径）→ 跨文件多步 Agent 编排（明确变更清单与检查点）。',
      improve: '在长对话多步执行前强化“变更范围清单预审”与自动最小回归测试绑定，降低 Agent 顺手误改范围外代码的隐性漂移风险。',
      body: '【可迁移的通用架构原则】“按修改半径和任务颗粒度分层设计 AI 入口”不仅适用于编程工具，也同样适用于文档编辑、表格分析、内容生产与企业工作台——永远不要试图用一个自由聊天框硬套全部任务。',
      sections: [
        { heading: '产品背景', body: '代码编辑是天然高密度、强结构化的对象工作流，最早也最彻底地暴露了单一侧边聊天框的效率瓶颈。' },
        { heading: '核心场景', body: '开发者与动手型产品经理在日常编码、局部重构、跨文件联调与原型探索中的连续操作流。' },
        { heading: '产品逻辑', body: '按修改半径把 AI 交互精准切分为三层：行级即时 Tab 预测（零中断）→ 选中区原地局部改写 Diff（可控范围）→ 跨文件多步 Agent 编排（带明确检查点）。' },
        { heading: '体验分析', body: '每一层交互的触发成本与等待预期高度匹配：小改动无需切出光标，大改动自动展示清晰红绿差异并支持单块采纳或回退。' },
        { heading: '问题', body: '在长对话多轮上下文累积后，Agent 容易产生隐性假设漂移或顺手改动范围外代码，需要用户具备清晰的验收门禁意识。' },
        { heading: '改进建议', body: '在跨文件执行前强化“变更范围清单确认”与自动最小回归测试绑定，把不可预期副作用锁在局部边界内。' },
        { heading: '个人判断', body: '“按任务颗粒度分层设计 AI 入口”是所有复杂工具产品最值得迁移的架构原则——永远不要用一种交互去硬套所有任务。' },
      ],
      links: [
        { label: '延伸阅读：《从对话框到工作台》', action: 'openContent', contentId: 'essay-chat-to-workbench' },
      ],
    },

    'note-ima-breakdown': {
      targetProduct: 'ima 个人知识库',
      noteKind: '拆解',
      period: '2026.08',
      link: 'https://ima.qq.com',
      question: '背靠微信内容生态的个人知识库，护城河究竟在哪？把文章存进库里，真的等于读过吗？',
      problem: '公众号文章、微信聊天文件和 PDF 资料越积越多，知识工作者常记得“看过”，却难以在需要写方案时迅速找出原文证据。',
      highlight: '通过微信分享与小程序直接把公众号文章和聊天文件沉淀入库，极大压缩了从“看到”到“可检索”的转移摩擦，并支持基于私域资料的带引文问答。',
      improve: '在“已收藏”与“真正理解”之间加入阅读目标与个人复述笔记区，将原文、AI 归纳与个人判断分栏呈现，减少只扫摘要带来的理解幻觉。',
      body: '【入口便利不等于护城河】低摩擦导入是极佳的冷启动优势，但个人知识库的长期留存取决于入库后的“二次加工与回看频率”。\n\n【产品启发】比起堆砌更高容量的收藏夹，帮助用户在问答后沉淀 3 句自己的判断与反例，更能把资料转化为工作中真正能调用的认知资产。',
      sections: [
        { heading: '解决什么问题', body: '解决微信生态内碎片化资料分散在收藏夹与群聊里、事后难以统一检索与追溯出处的问题。' },
        { heading: '体验亮点', body: '依托微信分享链路实现极低门槛入库，私域知识问答可溯源至原段落。' },
        { heading: '我会怎么改', body: '增加跨文章观点对照与“原文 / AI 提炼 / 个人结论”三层分离记录，避免收藏吃灰。' },
      ],
      links: [],
    },

    'note-notebooklm-breakdown': {
      targetProduct: 'NotebookLM',
      noteKind: '拆解',
      period: '2026.08',
      link: 'https://notebooklm.google.com',
      question: '为什么严格把模型锁死在用户上传的资料源内，反而造就了极高信任感的学习工作台？',
      problem: '通用大模型回答常混杂外部编造信息，在研读财报、论文、访谈逐字稿等严肃研究场景下，用户核查幻觉的成本远高于自己翻文档。',
      highlight: '强制“有界上下文（Grounded Sources）”：左侧源文档列表 + 中间带行内精确跳页角标的对话 + 右侧笔记与音频概览 Studio，每一句结论都能一键高亮定位原文。',
      improve: '增强跨多个 Notebook 的主题索引与结构化表格对比导出能力，方便产品经理把多份竞品访谈直接整理为评审矩阵。',
      body: '【做减法换取确定性】NotebookLM 的成功说明：当产品主动放弃“无所不知”的野心，转而把“只基于你给的证据回答”做到极致时，用户对 AI 的信任阈值会被瞬间拉高。',
      sections: [
        { heading: '解决什么问题', body: '降低复杂多文档研究场景下模型幻觉与逐句核查出处的综合认知成本。' },
        { heading: '体验亮点', body: '有界资料源机制配合可点击原文跳转角标，加上把枯燥长文转成双人播客的低门槛听觉入口。' },
        { heading: '我会怎么改', body: '补齐跨笔记本的实体关联检索与结构化评审矩阵导出能力。' },
      ],
      links: [],
    },

    'note-perplexity-review': {
      targetProduct: 'Perplexity',
      noteKind: '测评',
      period: '2026.07',
      link: 'https://www.perplexity.ai',
      question: '把十条蓝色链接压成带角标的结构化答案后，信息调研真正的瓶颈转移去了哪里？',
      verdict: '极高效的行业初筛与概念扫盲引擎，但在涉及关键业务数字和政策口径时，仍必须把角标当“起点”而非“终点”。',
      feeling: '在竞品初筛、技术概念速查和英文资料追踪中几乎替代了传统搜索引擎，单次调研前 15 分钟的整理效率提升显著。不过当遇到一手文档较少的细分主题时，二手媒体和 SEO 农场容易混入引文列表，导致表面权威但细节失真。',
      rating: '★★★★☆',
      tags: ['AI 搜索', '信源溯源', '调研效率'],
      image: '',
      body: '【从“找链接”到“验信源”】答案引擎消灭了点击 10 个广告页的机械体力劳动，但同时把用户的注意力从“信源权威度判断”转移到了流畅正文上。\n\n【产品启发】未来高价值研究工具的胜负手，在于显性标示一手官方来源 vs 二手转述媒体，让用户一眼看清证据权重。',
      sections: [
        { heading: '一句话评价', body: '行业初筛效率极高，但严肃决策仍需以引文角标回溯一手信源。' },
        { heading: '使用感受', body: '英文资料与产品动态汇总非常顺手；中文长尾主题偶见低质二手聚合页污染引文。' },
      ],
      links: [],
    },

    /* ---------- Garden · Thoughts ---------- */
    'thought-01': {
      categoryLabel: 'Observations · 观察',
      question: '为什么很多 AI 功能做得越像“全能聊天机器人”，用户反而越不知道第一句该说什么？',
      view: '空白输入框把“拆解问题”的认知负担全部推给了用户。真正好用的 AI 产品往往先给出贴近当前对象的上下文脚手架与可点选起点，再保留自然语言作为逃生通道。',
      openBranch: '持续观察：在桌面效率工具里，结构化动作按钮与自由输入框的最佳比例。',
    },
    'thought-02': {
      categoryLabel: 'Perspectives · 判断',
      question: '当基础模型每半年跃迁一次，应用层产品真正能沉淀下来的护城河是什么？',
      view: '不是藏在后台的一段复杂 Prompt，而是对具体工作流里“业务上下文如何自然流入、结果如何无缝进入下一步、出错后如何低成本回退”的深度编排与信任积累。',
      openBranch: '对照领域：笔记、会议记录与代码编辑器三个赛道在上下文沉淀上的分化。',
    },
    'thought-03': {
      categoryLabel: 'Questions · 问题',
      question: '“越快越好”真的是所有 AI 体验的唯一目标吗？',
      view: '机械执行类任务追求零延迟，但阅读、写作、商业判断这类思考型任务，恰当的“停顿、引用与留白”反而帮助人保持主导感，而不被瀑布流式生成文本淹没。',
      openBranch: '对应验证：Lab 中的《锚点式引导阅读原型》。',
    },
    'thought-04': {
      categoryLabel: 'Perspectives · 判断',
      question: '个人用 AI 变快之后，为什么很多团队的整体交付节奏并没有明显变快？',
      view: '因为个人零散摸索出来的提示词和工作习惯没有沉淀为团队可复用、可评审、可验收的共享流程；单点生成变快反而可能把瓶颈转移到返工核查与跨部门对齐上。',
      openBranch: '延伸思考：如何在业务团队建立轻量、低负担的 AI 经验共享规范。',
    },
    'thought-05': {
      categoryLabel: 'Questions · 问题',
      question: '当产品经理可以直接用代码做出可运行原型，PRD 真正不可替代的价值变成了什么？',
      view: '文档不再用来费力描述“按钮点完之后大概会怎样”，而应该聚焦于业务目标、边界条件、数据验证口径、风控红线，以及“为什么否决了另外三个方案”。',
      openBranch: '延伸阅读：思考庭院的《Vibe Coding 如何重塑 AI 产品经理从判断到验证的闭环》。',
    },
    'thought-06': {
      categoryLabel: 'Observations · 观察',
      question: '安静克制的界面与高信息密度一定矛盾吗？',
      view: '优秀的建筑空间与独立出版物证明了两者完全可以共存：只要空间秩序稳定、层次清晰、留白有章法，人在安静的界面里反而能更从容地消化高密度深度内容。',
      openBranch: '这正是本空间 2.3 坚持建筑编辑式克制美学的出发点。',
    },

    /* ---------- About（个人档案 × 五章 17 条 AI 成长编年史，无简历堆砌） ---------- */
    'about-me': {
      role: 'AI Product Manager · Product Builder',
      headline: '关注 AI 产品、Agent、智能交互与软件创作。',
      paragraphs: [
        '关注 AI 产品、Agent、智能交互与软件创作。',
        '喜欢研究新技术如何变成真正好用的产品，从真实业务和用户场景中探索技术背后的“真需求”，也喜欢亲自动手验证自己的想法。从 AI 应用设计到软件开发，始终对新的产品形态保持好奇。',
      ],
      tags: ['AI 产品', 'Agent', '智能交互', '软件创作'],
      eras: [
        {
          id: 'era-2026',
          num: '05',
          code: 'FROM TOOLS TO AGENTS',
          range: '2026 — 现在',
          shortRange: '2026—NOW',
          title: '从 AI 助手走向 Agent',
          summary: '持续研究 AI 产品、Agent 的执行方式，以及 Personal Agent 的交互形态。',
          entries: [
            {
              id: 'growth-now',
              date: '现在',
              title: '持续从用户、场景、需求的角度研究 AI 产品，也尝试把自己的产品想法做出来',
              desc: '平时会体验不同的 AI 产品，研究它们的交互方式、应用场景和商业模式。遇到感兴趣的产品方向，也会尝试用 AI 做一些可交互的原型，最近在交互式学习和一些不起眼却能解决痛点的小工具。',
              milestone: true,
            },
            {
              id: 'growth-2026-09',
              date: '2026.09',
              title: 'Muse 走红后，开始思考 Personal Agent',
              desc: '又是一个继小龙虾之后“贾维斯”时刻，像个贴身助理一样包办一切，但在黑盒里自动路由不同级别的模型，对新手来说需求澄清的难度只会更大，不过Personal Agent的场景和用户需求也启发了我对Agent框架设计的思考——这个Agent能不能做得更“personal”？',
              milestone: false,
            },
            {
              id: 'growth-2026-04',
              date: '2026.04',
              title: '开始探索 Agent 如何从回答问题走向实际执行任务',
              desc: '尝试将 Agent 引入需要跨系统查询信息、分析问题的工作场景。相比此前设计相对固定的 AI 工作流，这次更多考虑如何让 AI 根据不同任务自主选择工具、获取信息做Agent编排协助用户完成多种工作。',
              milestone: false,
            },
            {
              id: 'growth-2026-01',
              date: '2026.01',
              title: 'OpenClaw 的流行，让我开始关注能够长期运行的 AI 助手',
              desc: '此前接触的 AI 助手大多需要用户主动打开产品、发起对话。OpenClaw 带来的持续运行、定时任务和消息入口，且自动沉淀skills和记忆，让我开始关注 AI 助手如何融入用户原有的工作和生活习惯，也逐渐对 Agent Harness 产生了兴趣。',
              milestone: false,
            },
          ],
        },
        {
          id: 'era-2025',
          num: '04',
          code: 'FROM PROMPTS TO PRODUCTS',
          range: '2025',
          shortRange: '2025',
          title: '从使用 AI 到亲手创造产品',
          summary: 'AI 不再只是内容生成工具，也开始改变产品设计、任务执行和软件创造的方式。',
          entries: [
            {
              id: 'growth-2025-10',
              date: '2025.10',
              title: '从文本生成走向多模态，开始尝试让 AI 理解视频内容',
              desc: '尝试结合视频画面、语音和文本，让 AI 识别视频中的人物、场景和内容结构，并将这些信息用于检索、分析和内容创作。也逐渐接触到多模态能力在实际业务中的应用。',
              milestone: false,
            },
            {
              id: 'growth-2025',
              date: '2025',
              title: 'Vibe Coding 流行起来后，开始借助 AI 编程验证自己的产品想法',
              desc: '以前设计产品，主要通过需求文档和交互原型表达想法。陆续使用 Cursor、Claude Code 等 AI 编程工具后，可以直接体验一些可运行的产品原型，对交互细节、技术实现和产品可行性的理解也比以前深入了不少。',
              milestone: true,
            },
            {
              id: 'growth-2025-03',
              date: '2025.03',
              title: 'Manus 的出现，让我对 AI 应用有了新的想象',
              desc: '之前设计 AI 应用时，习惯把任务拆成相对明确的步骤。关注 Manus 这类通用 Agent 后，开始尝试从用户最终想完成的事情出发，重新思考产品功能和交互流程应该怎样设计。',
              milestone: false,
            },
            {
              id: 'growth-2025-01',
              date: '2025.01',
              title: 'DeepSeek-R1 带来了中国自己的AI时刻——deepseek时刻',
              desc: '身边越来越多原本不太关注 AI 的人开始使用大模型，也让我重新关注 AI 产品或许不再受限于门槛和成本，可以用在更多的工作上，甚至很快就能普及起来。',
              milestone: false,
            },
          ],
        },
        {
          id: 'era-2024',
          num: '03',
          code: 'UNDERSTANDING CONTEXT',
          range: '2024',
          shortRange: '2024',
          title: 'AI 开始理解更复杂的内容',
          summary: '从长文本、知识学习到实时语音交互，AI 产品的交互方式开始变得更加丰富。',
          entries: [
            {
              id: 'growth-2024-09',
              date: '2024.09',
              title: 'NotebookLM 让我开始关注 AI 在知识学习中的交互方式',
              desc: '将资料转化为双人播客的形式很有意思，也让我开始思考，同样的知识内容是否可以根据用户的学习习惯，采用不同的呈现和交互方式。后来对交互式学习、个性化学习产品的探索，也延续了这个方向。',
              milestone: false,
            },
            {
              id: 'growth-2024',
              date: '2024',
              title: '开始参与 AI 语音交互产品的设计',
              desc: '从场景化对话、语音识别到个性化反馈，逐渐接触完整的 AI 语音交互流程。同年 GPT-4o 展示了更加自然的实时语音对话，也让我对 AI 产品的响应速度、反馈时机和多模态交互有了更多认识。',
              milestone: true,
            },
            {
              id: 'growth-2024-03',
              date: '2024.03',
              title: 'Kimi 的走红，让我开始关注长文本理解与知识应用',
              desc: '大模型开始能够处理更长的文档，阅读资料、整理信息和理解复杂内容的方式也发生了变化。逐渐开始思考如何将分散的业务资料和专业知识与 AI 结合，让模型能够处理更贴近实际需求的问题。',
              milestone: false,
            },
          ],
        },
        {
          id: 'era-2022',
          num: '02',
          code: 'AI ENTERS DAILY LIFE',
          range: '2022 — 2023',
          shortRange: '2022—23',
          title: 'AI 走进日常工作与创作',
          summary: '从对话问答到文本生产和图像创作，AI 开始进入更多实际工作场景。',
          entries: [
            {
              id: 'growth-2023-08',
              date: '2023.08',
              title: '开始尝试把大语言模型引入实际的内容生产流程',
              desc: '第一次将 GPT-3.5 用于内容构思和生成。速度提升很明显，但生成结果的准确性、可用性和人工核验成本，也让我开始认真考虑 AI 产品应该如何处理可信度问题。',
              milestone: false,
            },
            {
              id: 'growth-2023',
              date: '2023',
              title: '开始接触 AI 图像生成与视觉创作工具',
              desc: '陆续了解 Midjourney、Stable Diffusion 和 DALL·E 等产品，尝试通过自然语言控制画面内容和视觉风格，开始发现以往精工细做的复杂画面，将不再变得费时间，画面质量和工期的关系也会发现颠覆。',
              milestone: false,
            },
            {
              id: 'growth-2022-11',
              date: '2022.11',
              title: 'ChatGPT 出现后，AI 逐渐成为日常学习和工作的工具',
              desc: '开始频繁使用 AI 学习陌生知识、整理资料和讨论工作中的问题。很多以前需要花时间查阅资料的事情，现在可以先通过对话建立基本认识，再围绕感兴趣的部分继续深入。',
              milestone: true,
            },
          ],
        },
        {
          id: 'era-2014',
          num: '01',
          code: 'FIRST CONVERSATIONS',
          range: '2014 — 2021',
          shortRange: '2014—21',
          title: '从第一次与 AI 对话开始',
          summary: '从聊天机器人、语音助手到早期生成式 AI，逐渐形成与机器交互的习惯。',
          entries: [
            {
              id: 'growth-2021',
              date: '2021',
              title: '通过 GPT-3 Playground 接触生成式 AI',
              desc: '尝试通过不同的 Prompt 让模型完成文本续写、内容改写和信息整理。那时候更多是出于好奇，会反复调整输入内容，观察模型的回答有什么变化。',
              milestone: false,
            },
            {
              id: 'growth-2017',
              date: '2017',
              title: '开始习惯通过语音与智能设备交互',
              desc: '陆续使用 Siri、小爱同学和天猫精灵，也逐渐习惯用讯飞输入法口述长文本。语音慢慢成为自己获取信息、记录想法和操作设备的一种方式。',
              milestone: false,
            },
            {
              id: 'growth-2014-05',
              date: '2014.05',
              title: '第一次接触对话式 AI，从微软小冰开始',
              desc: '那时候经常在微信群里和微软小冰互动，偶尔也会尝试让它辅助写作。当时觉得机器能够像普通群成员一样参与聊天，是一件很有意思的事。',
              milestone: true,
            },
          ],
        },
      ],
      sections: [],
      contact: [
        { label: 'GitHub · rizetngan ↗', value: 'https://github.com/rizetngan', href: 'https://github.com/rizetngan', external: true },
        { label: '邮件交流 · hello@rizetngan.com', value: 'hello@rizetngan.com', href: 'mailto:hello@rizetngan.com', external: false },
      ],
    },
  };

  /* ==================== 2.9 四维纯净策展集合（与 ROOMS 一一对应，跨室零重复） ==================== */
  const COLLECTIONS = {
    lab: {
      id: 'lab',
      roomId: 'lab',
      label: 'Lab & Works · 造物工坊',
      subLabel: '主力自研产品与在线可玩交互原型（6 项）',
      itemIds: [
        'actape', 'snug', 'ai-workflow-delivery',
        'guided-reading', 'expression-mirror', 'workflow-sandbox',
      ],
    },
    courtyard: {
      id: 'courtyard',
      roomId: 'courtyard',
      label: 'Thinking · 思考庭院',
      subLabel: '公众号深度原创文章与「正在思考」命题（9 项）',
      itemIds: [
        'essay-chat-to-workbench', 'essay-agent-trust', 'research-vibe-coding',
        'thought-01', 'thought-02', 'thought-03', 'thought-04', 'thought-05', 'thought-06',
      ],
    },
    notes: {
      id: 'notes',
      roomId: 'notes',
      label: 'Research · 产品研究室',
      subLabel: '外部标杆 AI 产品拆解与体验测评（6 项）',
      itemIds: [
        'note-readwise-breakdown', 'note-granola-review', 'note-cursor-workflow',
        'note-ima-breakdown', 'note-notebooklm-breakdown', 'note-perplexity-review',
      ],
    },
    about: {
      id: 'about',
      roomId: 'about',
      label: 'About · 关于与成长',
      subLabel: '个人自述、一路走来成长时间轴与联系方式',
      itemIds: ['about-me'],
    },
  };

  /* ==================== 三维物件实例 ID → Content ID + Collection 稳定映射 ==================== */
  const OBJECT_BINDINGS = {
    // 01 Lab & Works 造物工坊（12m 双开间：北半区主力产品深度墙 + 南半区胡桃木实验桌）
    actape: {
      contentId: 'actape',
      collectionId: 'lab',
      roomId: 'lab',
      interactionType: 'poster',
      readerLayout: 'd3',
      category: '01 造物工坊 · 主力产品档案',
      action: '查看完整案例',
    },
    snug: {
      contentId: 'snug',
      collectionId: 'lab',
      roomId: 'lab',
      interactionType: 'poster',
      readerLayout: 'd3',
      category: '01 造物工坊 · 主力产品档案',
      action: '查看完整案例',
    },
    'ai-workflow-delivery': {
      contentId: 'ai-workflow-delivery',
      collectionId: 'lab',
      roomId: 'lab',
      interactionType: 'poster',
      readerLayout: 'd3',
      category: '01 造物工坊 · 方法论档案',
      action: '查看交付框架',
    },
    'guided-reading': {
      contentId: 'guided-reading',
      collectionId: 'lab',
      roomId: 'lab',
      interactionType: 'screen',
      readerLayout: 'd3',
      category: '01 造物工坊 · AI 阅读原型',
      action: '立即体验 Demo',
    },
    'expression-mirror': {
      contentId: 'expression-mirror',
      collectionId: 'lab',
      roomId: 'lab',
      interactionType: 'screen',
      readerLayout: 'd3',
      category: '01 造物工坊 · 表达练习镜',
      action: '立即体验 Demo',
    },
    'workflow-sandbox': {
      contentId: 'workflow-sandbox',
      collectionId: 'lab',
      roomId: 'lab',
      interactionType: 'poster',
      readerLayout: 'd3',
      category: '01 造物工坊 · 人机交接边界沙盒',
      action: '打开交互沙盒',
    },

    // 02 Writing 思考庭院（3 篇精选深度原创长文 + 6 块「正在思考」命题展牌，彻底撤除重复产品广告牌）
    'garden-essay-workbench': {
      contentId: 'essay-chat-to-workbench',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'poster',
      readerLayout: 'd3',
      coverOverride: 'assets/rooms-v29/writing-essay-workbench.png',
      category: 'Thinking 01/09 · 深度文章',
      action: '展开阅读全文',
    },
    'garden-essay-trust': {
      contentId: 'essay-agent-trust',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'poster',
      readerLayout: 'd3',
      coverOverride: 'assets/rooms-v29/writing-essay-trust.png',
      category: 'Thinking 02/09 · 深度文章',
      action: '展开阅读全文',
    },
    'garden-essay-vibe': {
      contentId: 'research-vibe-coding',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'poster',
      readerLayout: 'd3',
      coverOverride: 'assets/rooms-v29/writing-essay-vibe.png',
      category: 'Thinking 03/09 · 研究长文',
      action: '展开阅读全文',
    },
    // 兼容旧 Garden 网格名（过渡期映射到 3 篇深度文章，绝不回退重复产品）
    'garden-actape': {
      contentId: 'essay-chat-to-workbench',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'poster',
      readerLayout: 'd3',
      coverOverride: 'assets/rooms-v29/writing-essay-workbench.png',
      category: 'Thinking 01/09 · 深度文章',
      action: '展开阅读全文',
    },
    'garden-snug': {
      contentId: 'essay-agent-trust',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'poster',
      readerLayout: 'd3',
      coverOverride: 'assets/rooms-v29/writing-essay-trust.png',
      category: 'Thinking 02/09 · 深度文章',
      action: '展开阅读全文',
    },
    'garden-workflow': {
      contentId: 'research-vibe-coding',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'poster',
      readerLayout: 'd3',
      coverOverride: 'assets/rooms-v29/writing-essay-vibe.png',
      category: 'Thinking 03/09 · 研究长文',
      action: '展开阅读全文',
    },
    'thought-01': {
      contentId: 'thought-01',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'poster',
      readerLayout: 'd1',
      coverOverride: 'assets/posters-v24/poster-thought-01.png',
      category: 'Thinking 04/09 · 正在思考',
      action: '阅读思考笔记',
    },
    'thought-02': {
      contentId: 'thought-02',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'hanging',
      readerLayout: 'd1',
      coverOverride: 'assets/posters-v24/poster-thought-02.png',
      category: 'Thinking 05/09 · 正在思考',
      action: '展开悬挂纸页',
    },
    'thought-03': {
      contentId: 'thought-03',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'hanging',
      readerLayout: 'd1',
      coverOverride: 'assets/posters-v24/poster-thought-03.png',
      category: 'Thinking 06/09 · 正在思考',
      action: '展开悬挂纸页',
    },
    'thought-04': {
      contentId: 'thought-04',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'hanging',
      readerLayout: 'd1',
      coverOverride: 'assets/posters-v24/poster-thought-04.png',
      category: 'Thinking 07/09 · 正在思考',
      action: '展开悬挂纸页',
    },
    'thought-05': {
      contentId: 'thought-05',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'hanging',
      readerLayout: 'd1',
      coverOverride: 'assets/posters-v24/poster-thought-05.png',
      category: 'Thinking 08/09 · 正在思考',
      action: '展开悬挂纸页',
    },
    'thought-06': {
      contentId: 'thought-06',
      collectionId: 'courtyard',
      roomId: 'courtyard',
      interactionType: 'hanging',
      readerLayout: 'd1',
      coverOverride: 'assets/posters-v24/poster-thought-06.png',
      category: 'Thinking 09/09 · 正在思考',
      action: '展开悬挂纸页',
    },
    'garden-observations': { contentId: 'thought-01', collectionId: 'courtyard', roomId: 'courtyard', interactionType: 'poster', readerLayout: 'd1', category: 'Thinking · 观察', action: '阅读思考笔记' },
    'garden-questions': { contentId: 'thought-03', collectionId: 'courtyard', roomId: 'courtyard', interactionType: 'hanging', readerLayout: 'd1', category: 'Thinking · 问题', action: '阅读开放问题' },
    'garden-perspectives': { contentId: 'thought-02', collectionId: 'courtyard', roomId: 'courtyard', interactionType: 'hanging', readerLayout: 'd1', category: 'Thinking · 判断', action: '阅读产品判断' },

    // 03 Notes 产品拆解室（6 本封面朝外独立杂志全部对应外部标杆 AI 产品拆解与体验测评）
    'note-readwise-breakdown': {
      contentId: 'note-readwise-breakdown',
      collectionId: 'notes',
      roomId: 'notes',
      interactionType: 'book',
      readerLayout: 'd3',
      category: 'Research 01/06 · 产品拆解',
      action: '翻开拆解',
    },
    'note-granola-review': {
      contentId: 'note-granola-review',
      collectionId: 'notes',
      roomId: 'notes',
      interactionType: 'book',
      readerLayout: 'd3',
      category: 'Research 02/06 · 体验测评',
      action: '翻开测评',
    },
    'note-cursor-workflow': {
      contentId: 'note-cursor-workflow',
      collectionId: 'notes',
      roomId: 'notes',
      interactionType: 'book',
      readerLayout: 'd3',
      category: 'Research 03/06 · 产品拆解',
      action: '翻开拆解',
    },
    'note-ima-breakdown': {
      contentId: 'note-ima-breakdown',
      collectionId: 'notes',
      roomId: 'notes',
      interactionType: 'book',
      readerLayout: 'd3',
      category: 'Research 04/06 · 产品拆解',
      action: '翻开拆解',
    },
    'note-notebooklm-breakdown': {
      contentId: 'note-notebooklm-breakdown',
      collectionId: 'notes',
      roomId: 'notes',
      interactionType: 'book',
      readerLayout: 'd3',
      category: 'Research 05/06 · 产品拆解',
      action: '翻开拆解',
    },
    'note-perplexity-review': {
      contentId: 'note-perplexity-review',
      collectionId: 'notes',
      roomId: 'notes',
      interactionType: 'book',
      readerLayout: 'd3',
      category: 'Research 06/06 · 体验测评',
      action: '翻开测评',
    },
    // 兼容旧 Notes 网格名称，确保任何旧书名都无缝指向新对应产品笔记
    'essay-chat-to-workbench': { contentId: 'essay-chat-to-workbench', collectionId: 'courtyard', roomId: 'courtyard', interactionType: 'book', readerLayout: 'd3', category: 'Thinking · 深度文章', action: '翻开阅读' },
    'essay-agent-trust': { contentId: 'essay-agent-trust', collectionId: 'courtyard', roomId: 'courtyard', interactionType: 'book', readerLayout: 'd3', category: 'Thinking · 深度文章', action: '翻开阅读' },
    'research-vibe-coding': { contentId: 'research-vibe-coding', collectionId: 'courtyard', roomId: 'courtyard', interactionType: 'book', readerLayout: 'd3', category: 'Thinking · 研究长文', action: '翻开阅读' },

    // 04 About 关于与成长
    'about-archive': {
      contentId: 'about-me',
      collectionId: 'about',
      roomId: 'about',
      interactionType: 'poster',
      readerLayout: 'd1',
      entrySection: 'profile',
      category: '04 About · 个人档案海报',
      focusDim: 0,
      action: '侧边视角阅读 →',
      secAction: '专注阅读成长年谱',
      secLayout: 'd3',
      secSection: 'growth',
    },
    'about-growth': {
      contentId: 'about-me',
      collectionId: 'about',
      roomId: 'about',
      interactionType: 'book',
      readerLayout: 'd3',
      entrySection: 'growth',
      category: '04 About · 成长编年册 2014—NOW',
      focusDim: 1,
      action: '翻阅 12 年成长年谱 →',
      secAction: '侧边速览档案',
      secLayout: 'd1',
      secSection: 'profile',
    },
    'about-timeline': {
      contentId: 'about-me',
      collectionId: 'about',
      roomId: 'about',
      interactionType: 'poster',
      readerLayout: 'd3',
      entrySection: 'growth',
      category: 'About · 成长编年史',
      focusDim: 1,
      action: '翻阅 12 年成长年谱 →',
    },
    'about-contact': {
      contentId: 'about-me',
      collectionId: 'about',
      roomId: 'about',
      interactionType: 'plaque',
      readerLayout: 'd1',
      entrySection: 'colophon',
      category: 'About · 联系信函与古铜铭牌',
      focusDim: 3,
      action: '展开联系方式与外链',
    },
    'about-story': { contentId: 'about-me', collectionId: 'about', roomId: 'about', interactionType: 'poster', readerLayout: 'd1', entrySection: 'profile', category: 'About · 个人叙事', focusDim: 0, action: '侧边视角阅读 →' },
    'about-craft': { contentId: 'about-me', collectionId: 'about', roomId: 'about', interactionType: 'plaque', readerLayout: 'd3', entrySection: 'growth', category: 'About · 成长档案', focusDim: 1, action: '翻阅 12 年成长年谱 →' },

    // 空间功能载体热区
    'lab-research-notes': {
      contentId: 'guided-reading',
      collectionId: 'lab',
      roomId: 'lab',
      interactionType: 'poster',
      readerLayout: 'd3',
      category: '01 造物工坊 · 实验研究手稿',
      action: '展开实验记录',
      forceReader: true,
    },
    'work-process-desk': {
      contentId: 'actape',
      collectionId: 'lab',
      roomId: 'lab',
      interactionType: 'book',
      readerLayout: 'd3',
      category: '01 造物工坊 · 全量产品与实验目录台',
      action: '浏览全部作品与原型',
      openDrawerRoom: 'lab',
    },
    'notes-catalogue-desk': {
      contentId: 'note-readwise-breakdown',
      collectionId: 'notes',
      roomId: 'notes',
      interactionType: 'book',
      readerLayout: 'd3',
      category: '03 / RESEARCH · 产品研究室',
      action: '打开产品拆解与测评目录',
      openDrawerRoom: 'notes',
    },
  };

  const ROOM_MAP = Object.fromEntries(ROOMS.map(r => [r.id, r]));
  const CONTENT_MAP = Object.fromEntries(CONTENTS.map(c => [c.id, c]));

  /* ==================== 2.8 nihao 内容体系兼容工具：日期解析 / 待写检测 / 自动文字封面 ==================== */
  const textCoverCache = new Map();

  function isPendingText(val) {
    if (val === null || val === undefined) return true;
    const s = String(val).trim();
    return !s || /^(待写|待填写)/.test(s);
  }

  function parseDateKey(dateStr) {
    const s = String(dateStr || '').trim();
    if (!s || isPendingText(s)) return -1;
    const m = s.match(/(\d{4})(?:\D+(\d{1,2}))?(?:\D+(\d{1,2}))?/);
    if (!m) return 0;
    const y = Number(m[1]);
    const mo = Number(m[2] || 1);
    const d = Number(m[3] || 1);
    return y * 10000 + mo * 100 + d;
  }

  function escapeXml(str) {
    return String(str || '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  function generateEditorialTextCover(item) {
    const label = String(item?.coverText || item?.title || 'RIZET NOTE').replace(/^待填写[：:]?/, '').trim();
    const key = `${item?.type || 'note'}|${item?.date || ''}|${label}`;
    if (textCoverCache.has(key)) return textCoverCache.get(key);
    const shortTitle = label.length > 18 ? `${label.slice(0, 17)}…` : label;
    const kicker = item?.type === 'essay' ? 'ESSAY · 深度研究'
      : item?.type === 'product-note' ? `NOTE · ${item?.noteKind || '产品笔记'}`
      : item?.type === 'experiment' ? 'LAB · 原型实验'
      : 'RIZET NGAN · ARCHIVE';
    const accent = item?.type === 'essay' ? '#A04D3E' : item?.type === 'product-note' ? '#778064' : '#AC8B5C';
    const lines = [];
    const perLine = /[A-Za-z0-9]/.test(shortTitle) && !/[\u4e00-\u9fa5]/.test(shortTitle) ? 14 : 7;
    for (let i = 0; i < shortTitle.length && lines.length < 3; i += perLine) {
      lines.push(shortTitle.slice(i, i + perLine));
    }
    const textNodes = lines.map((ln, idx) => (
      `<text x="48" y="${250 + idx * 54}" fill="#202321" font-family="Georgia, 'Noto Sans SC', serif" font-size="38" font-weight="600">${escapeXml(ln)}</text>`
    )).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600" viewBox="0 0 480 600">
      <rect width="480" height="600" fill="#EFECE4"/>
      <rect x="20" y="20" width="440" height="560" fill="#F7F5EF" stroke="#AC8B5C" stroke-width="2" stroke-opacity="0.65"/>
      <rect x="48" y="64" width="42" height="4" fill="${accent}"/>
      <text x="48" y="102" fill="${accent}" font-family="sans-serif" font-size="16" font-weight="600" letter-spacing="2">${escapeXml(kicker)}</text>
      ${textNodes}
      <line x1="48" y1="476" x2="432" y2="476" stroke="#8E715F" stroke-opacity="0.32" stroke-width="1.5"/>
      <text x="48" y="514" fill="#656159" font-family="sans-serif" font-size="16">${escapeXml(item?.date || item?.period || '2026')}</text>
      <text x="432" y="514" text-anchor="end" fill="#8E715F" font-family="Georgia, serif" font-size="16">Rizet Ngan</text>
    </svg>`;
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    textCoverCache.set(key, url);
    return url;
  }

  function resolveCover(item, coverOverride = '') {
    if (coverOverride) return coverOverride;
    if (item?.cover && String(item.cover).trim()) return item.cover;
    return generateEditorialTextCover(item);
  }

  /* ==================== 单一数据源 Store API（支持 Canonical + Collection + Entry Context + nihao 扩容） ==================== */
  const STORE = {
    brand: BRAND,
    rooms: ROOMS,
    collections: COLLECTIONS,
    waypoints: MAP_WAYPOINTS,
    contents: CONTENTS,
    details: DETAILS,
    objectBindings: OBJECT_BINDINGS,
    isPendingText,
    parseDateKey,
    generateEditorialTextCover,
    resolveCover,

    getRooms() { return ROOMS; },
    getRoom(roomId) { return ROOM_MAP[roomId] || null; },
    getContent(contentId) { return CONTENT_MAP[contentId] || null; },
    getDetail(contentId) { return DETAILS[contentId] || null; },
    getCollection(collectionId) { return COLLECTIONS[collectionId] || null; },
    getCollectionContents(collectionId) {
      const col = COLLECTIONS[collectionId];
      if (!col) return [];
      const baseIds = new Set(col.itemIds);
      const list = col.itemIds.map(id => CONTENT_MAP[id]).filter(Boolean);
      // 2.8 无限扩容兼容：任何运行时追加至 CONTENTS 且属于该房间的条目自动并入该集合，无需手动改 COLLECTIONS 列表
      for (const item of CONTENTS) {
        if (!baseIds.has(item.id) && item.roomId === collectionId) {
          list.push(item);
        }
      }
      return list;
    },
    // 支持运行时动态注册新增内容（如 nihao 风格的公众号多图长文、拆解/测评笔记、扩展小实验）
    registerContent(contentItem, detailObj = {}) {
      if (!contentItem || !contentItem.id) return null;
      const normalized = {
        status: contentItem.status || (contentItem.type === 'product-note' ? '产品笔记' : (contentItem.type === 'experiment' ? (contentItem.wip ? '进行中' : '在线可玩') : '已发布')),
        ...contentItem,
      };
      const existingIdx = CONTENTS.findIndex(c => c.id === normalized.id);
      if (existingIdx >= 0) {
        CONTENTS[existingIdx] = { ...CONTENTS[existingIdx], ...normalized };
        CONTENT_MAP[normalized.id] = CONTENTS[existingIdx];
      } else {
        CONTENTS.push(normalized);
        CONTENT_MAP[normalized.id] = normalized;
      }
      if (detailObj && Object.keys(detailObj).length) {
        DETAILS[normalized.id] = { ...(DETAILS[normalized.id] || {}), ...detailObj };
      }
      const col = COLLECTIONS[normalized.roomId];
      if (col && !col.itemIds.includes(normalized.id)) {
        col.itemIds.push(normalized.id);
      }
      return CONTENT_MAP[normalized.id];
    },
    getLabByFilter(filterKey = '全部') {
      const allLab = this.getRoomContents('lab');
      const enriched = allLab.map(item => ({
        item,
        detail: DETAILS[item.id] || {},
        normKind: item.type === 'project' ? '主力产品' : '交互实验',
      }));
      return filterKey === '全部' ? enriched : enriched.filter(x => x.normKind === filterKey);
    },
    getWritingByFilter(filterKey = '全部') {
      const allWriting = this.getRoomContents('courtyard');
      const enriched = allWriting.map(item => ({
        item,
        detail: DETAILS[item.id] || {},
        normKind: item.type === 'thought' ? '正在思考' : '深度文章',
        sortDate: parseDateKey(item.date),
      }));
      const filtered = filterKey === '全部' ? enriched : enriched.filter(x => x.normKind === filterKey);
      return filtered.sort((a, b) => {
        if (a.normKind !== b.normKind && filterKey === '全部') return a.normKind === '深度文章' ? -1 : 1;
        return b.sortDate - a.sortDate || (a.item.order || 99) - (b.item.order || 99);
      });
    },
    getNotesByFilter(filterKey = '全部') {
      const allNotes = this.getRoomContents('notes');
      const enriched = allNotes.map(item => {
        const d = DETAILS[item.id] || {};
        const normKind = item.type === 'essay'
          ? '文章'
          : (/测评/.test(d.noteKind || item.subtitle || '') ? '测评' : '拆解');
        const sortDate = parseDateKey(d.period || item.date);
        return { item, detail: d, normKind, sortDate };
      });
      const filtered = filterKey === '全部'
        ? enriched
        : enriched.filter(x => x.normKind === filterKey);
      return filtered.sort((a, b) => b.sortDate - a.sortDate || (a.item.order || 99) - (b.item.order || 99));
    },
    getDefaultCollectionForContent(contentId) {
      const c = CONTENT_MAP[contentId];
      if (!c) return 'lab';
      return COLLECTIONS[c.roomId] ? c.roomId : 'lab';
    },
    getPrevNextInCollection(collectionId, contentId) {
      const list = this.getCollectionContents(collectionId);
      const idx = list.findIndex(item => item.id === contentId);
      if (idx < 0) return { index: -1, total: list.length, prev: null, next: null };
      // 明确首尾停止，绝不默认循环！
      return {
        index: idx,
        total: list.length,
        prev: idx > 0 ? list[idx - 1] : null,
        next: idx < list.length - 1 ? list[idx + 1] : null,
      };
    },
    getFullEntry(contentId, collectionId = null) {
      const content = CONTENT_MAP[contentId];
      if (!content) return null;
      const colId = (collectionId && COLLECTIONS[collectionId]) ? collectionId : this.getDefaultCollectionForContent(contentId);
      return {
        content,
        detail: DETAILS[contentId] || {},
        room: ROOM_MAP[content.roomId] || null,
        collection: COLLECTIONS[colId] || null,
      };
    },
    getRoomContents(roomId) {
      if (COLLECTIONS[roomId]) return this.getCollectionContents(roomId);
      return CONTENTS.filter(c => c.roomId === roomId).sort((a, b) => a.order - b.order);
    },
    getRoomFeatured(roomId) {
      const list = this.getRoomContents(roomId);
      const feat = list.filter(c => c.featured);
      return feat.length ? feat : list.slice(0, 3);
    },
    getObjectBinding(objectId) {
      const bind = OBJECT_BINDINGS[objectId];
      if (!bind) return null;
      const content = CONTENT_MAP[bind.contentId] || null;
      const detail = DETAILS[bind.contentId] || null;
      const collection = COLLECTIONS[bind.collectionId || content?.roomId] || null;
      return { objectId, ...bind, content, detail, collection };
    },
    getThoughtsBySubtype(subtype) {
      return CONTENTS.filter(c => c.type === 'thought' && (!subtype || c.subtype === subtype))
        .sort((a, b) => a.order - b.order)
        .map(c => ({ ...c, ...(DETAILS[c.id] || {}) }));
    },
  };

  window.RIZET_STORE = STORE;

  // 向下兼容接口（确保 2.2 遗留脚本或探针安全读取）
  window.RIZET_CONTENT = {
    brand: BRAND,
    rooms: ROOMS,
    waypoints: MAP_WAYPOINTS,
    contents: CONTENTS,
    details: DETAILS,
    projects: CONTENTS.filter(c => c.type === 'project').map(c => ({ ...c, ...DETAILS[c.id] })),
    experiments: CONTENTS.filter(c => c.type === 'experiment').map(c => ({ ...c, ...DETAILS[c.id] })),
    thoughts: CONTENTS.filter(c => c.type === 'thought').map(c => ({ ...c, ...DETAILS[c.id] })),
    notes: CONTENTS.filter(c => c.type === 'essay' || c.type === 'product-note').map(c => ({ ...c, ...DETAILS[c.id] })),
    about: { ...CONTENT_MAP['about-me'], ...DETAILS['about-me'] },
  };
})();

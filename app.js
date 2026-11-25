/* rizet ngan. — Spatial Experience 2.2
 * AI Product Manager 个人品牌三维空间运行时
 * 涵盖：建筑编辑式全景与长引线导视、Guided/Explore 双模式与 8 态统一相机状态机、
 *       82° 实体门、六节点暖润灵动岛、五房间精选展品聚焦与差异化展陈层、
 *       独立长文出版物阅读器、页内大尺寸 iframe Demo、分级渲染与房间 Shader 预热。
 */
(() => {
  'use strict';

  const T = THREE;
  const DATA = window.RIZET_CONTENT;
  const DEMOS = window.RIZET_DEMOS;
  const canvas = document.querySelector('#view');
  const $ = s => document.querySelector(s);
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = T.MathUtils.clamp;
  const lerp = T.MathUtils.lerp;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isCompactOverview = () => innerWidth < 960;
  const bootStartMs = performance.now();
  let bootMs = 0;
  let warmupMs = 0;

  // 性能分级（借鉴 ITom PerformanceContext：HIGH / MEDIUM / LOW 动态匹配像素比与各向异性过滤）
  const perfTier = (() => {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 8;
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || innerWidth < 780;
    if (cores <= 2 || mem <= 2) return 'LOW';
    if (isMobile || cores <= 4 || mem <= 4) return 'MEDIUM';
    return 'HIGH';
  })();
  const PERF_CONFIG = {
    HIGH: { maxDpr: 1.75, aniso: 8, antialias: true },
    MEDIUM: { maxDpr: 1.35, aniso: 4, antialias: true },
    LOW: { maxDpr: 1.0, aniso: 1, antialias: false },
  }[perfTier];

  const PERIOD = 30;
  const ORIGIN = -0.35;
  const EYE = 1.54;
  const PLAYER_RADIUS = 0.22;
  const zones = DATA.rooms;

  /* ==================== 1. WebGL 渲染器与基础光照 ==================== */
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: PERF_CONFIG.antialias, powerPreference: 'high-performance' });
  } catch (err) {
    const fb = $('#fallback');
    fb.hidden = false;
    $('#loader').classList.add('done');
    $('#fallbackOpenIndex').onclick = () => {
      const links = [
        ...DATA.projects.map(p => `<li><strong>Work</strong> · ${p.title} — ${p.subtitle}</li>`),
        ...DATA.experiments.map(e => `<li><strong>Lab</strong> · <a href="${e.demoUrl}" target="_blank" rel="noopener">${e.title} ↗</a></li>`),
        ...DATA.notes.map(n => `<li><strong>Notes</strong> · ${n.title} (${n.date})</li>`),
      ].join('');
      fb.innerHTML = `<h2>rizet ngan. — AI Product Manager</h2><ul style="text-align:left;max-width:560px;line-height:1.9;">${links}</ul>`;
    };
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PERF_CONFIG.maxDpr));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.NoToneMapping; // Cycles 烘焙图已内置 AgX 电影级色彩管理
  renderer.shadowMap.enabled = false;

  const scene = new T.Scene();
  const corridorFogColor = new T.Color(0xe3d8c4).convertSRGBToLinear();
  const overviewFogColor = new T.Color(0xeae6dc).convertSRGBToLinear();
  const corridorFog = new T.Fog(corridorFogColor, 34, 118);
  const overviewFog = new T.Fog(overviewFogColor, 52, 126);
  scene.background = overviewFogColor;
  scene.fog = overviewFog;

  const camera = new T.PerspectiveCamera(44, innerWidth / innerHeight, 0.05, 260);

  const sunLight = new T.DirectionalLight(0xffebd0, 0.94);
  sunLight.position.set(22, 20, 12);
  const hemiLight = new T.HemisphereLight(0xf8f2e6, 0x8d7b66, 0.90);
  const fillLight = new T.DirectionalLight(0xdbe7f4, 0.30);
  fillLight.position.set(-18, 14, -10);
  scene.add(sunLight, hemiLight, fillLight);

  const texLoader = new T.TextureLoader();
  const maxAniso = Math.min(PERF_CONFIG.aniso, renderer.capabilities.getMaxAnisotropy());
  const loadTex = (url, flipY = false) => new Promise((resolve, reject) => {
    texLoader.load(url, t => {
      t.encoding = T.sRGBEncoding;
      t.flipY = flipY;
      t.anisotropy = maxAniso;
      resolve(t);
    }, undefined, reject);
  });
  const gltfLoader = new T.GLTFLoader();
  const loadGLB = url => new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

  async function tryFetchJson(url) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }

  /* ==================== 2. 360° 手绘天空穹顶 & 全景建筑模型台座 ==================== */
  const skyDome = new T.Mesh(
    new T.SphereGeometry(135, 48, 28),
    new T.MeshBasicMaterial({ color: 0xe6dac4, side: T.BackSide, fog: false, depthWrite: false })
  );
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // 全景专属建筑剖面台座与周边景观托盘（彻底告别漂浮火柴盒、Z-fighting 与背面穿帮！）
  const overviewStage = new T.Group();
  overviewStage.name = 'OverviewArchitecturalDiorama';
  {
    const plinthMat = new T.MeshLambertMaterial({ color: new T.Color(0xdfd9cc).convertSRGBToLinear() });
    const plinthRimMat = new T.MeshLambertMaterial({ color: new T.Color(0xc9c2b7).convertSRGBToLinear() });
    const studioGroundMat = new T.MeshLambertMaterial({ color: new T.Color(0xe4dfd4).convertSRGBToLinear() });
    const wallCapMat = new T.MeshLambertMaterial({ color: new T.Color(0xebe7de).convertSRGBToLinear(), side: T.DoubleSide });
    const sectionCapMat = new T.MeshLambertMaterial({ color: new T.Color(0xd7d0c4).convertSRGBToLinear() });

    // 宽阔柔暖建筑展台大地延伸层（远端平滑融进 overviewFog，消除任何地平硬切线）
    const groundDisc = new T.Mesh(new T.CylinderGeometry(148, 148, 0.2, 64), studioGroundMat);
    groundDisc.position.set(1.5, -0.98, -16);
    overviewStage.add(groundDisc);

    // 建筑实体石灰岩台基（顶面 Y = -0.30，与建筑草地 Y ≈ -0.08 彻底拉开高度差，100% 杜绝 Z-fighting！）
    const plinth = new T.Mesh(new T.BoxGeometry(24.6, 0.56, 31.8), plinthMat);
    plinth.position.set(4.1, -0.58, -16);
    overviewStage.add(plinth);

    const plinthStep = new T.Mesh(new T.BoxGeometry(25.8, 0.18, 33.0), plinthRimMat);
    plinthStep.position.set(4.1, -0.82, -16);
    overviewStage.add(plinthStep);

    // 柔和落地环境阴影渐变贴片
    const shCanvas = document.createElement('canvas');
    shCanvas.width = shCanvas.height = 256;
    const g = shCanvas.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 42, 128, 128, 126);
    gr.addColorStop(0, 'rgba(62, 49, 34, 0.28)');
    gr.addColorStop(0.65, 'rgba(62, 49, 34, 0.11)');
    gr.addColorStop(1, 'rgba(62, 49, 34, 0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    const shadowPlane = new T.Mesh(
      new T.PlaneGeometry(36, 44),
      new T.MeshBasicMaterial({ map: new T.CanvasTexture(shCanvas), transparent: true, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(3.8, -0.86, -16);
    overviewStage.add(shadowPlane);

    // 补齐房间西侧完整外立面（保证 360° 任意角度环绕绝无破洞穿帮！）
    const westExterior = new T.Mesh(new T.BoxGeometry(0.18, 3.66, 30.2), wallCapMat);
    westExterior.position.set(-7.34, 1.81, -16);
    overviewStage.add(westExterior);

    // 房间与长廊墙顶精致剖面压顶封边（温柔盖住所有剖切黑边，如高端博物馆级实体建筑模型！）
    const topCapWest = new T.Mesh(new T.BoxGeometry(0.42, 0.08, 30.24), sectionCapMat);
    topCapWest.position.set(-7.22, 3.67, -16);
    overviewStage.add(topCapWest);

    const topCapCorridorW = new T.Mesh(new T.BoxGeometry(0.50, 0.09, 30.24), sectionCapMat);
    topCapCorridorW.position.set(-2.22, 3.68, -16);
    overviewStage.add(topCapCorridorW);

    const topCapCorridorE = new T.Mesh(new T.BoxGeometry(0.50, 0.09, 30.24), sectionCapMat);
    topCapCorridorE.position.set(2.24, 3.68, -16);
    overviewStage.add(topCapCorridorE);

    for (const zDiv of [-1.05, -7.0, -13.0, -19.0, -25.0, -30.95]) {
      const divCap = new T.Mesh(new T.BoxGeometry(5.16, 0.08, 0.30), sectionCapMat);
      divCap.position.set(-4.75, 3.67, zDiv);
      overviewStage.add(divCap);
    }
  }
  scene.add(overviewStage);

  // 全景房间悬停柔和暖光指示框（鼠标移到建筑长引线时在对应房间上方温柔点亮）
  const roomHighlights = {};
  for (const z of zones) {
    const isGarden = z.id === 'courtyard';
    const geo = new T.EdgesGeometry(new T.BoxGeometry(isGarden ? 6.2 : 4.9, 0.14, isGarden ? 9.0 : 5.7));
    const mat = new T.LineBasicMaterial({
      color: new T.Color(0xa56f58).convertSRGBToLinear(),
      transparent: true,
      opacity: 0,
    });
    const frame = new T.LineSegments(geo, mat);
    frame.position.set(isGarden ? 6.2 : -4.75, isGarden ? 0.22 : 3.74, z.z);
    overviewStage.add(frame);
    roomHighlights[z.id] = { frame, mat, target: 0 };
  }

  /* ==================== 3. 动态镜面水池材质 ==================== */
  const waterUniforms = {
    uTime: { value: 0 },
    uSkyColor: { value: new T.Color(0xb6cde0).convertSRGBToLinear() },
    uDeepColor: { value: new T.Color(0x45635d).convertSRGBToLinear() },
    uSunColor: { value: new T.Color(0xfff1d2).convertSRGBToLinear() },
  };
  const waterMat = new T.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: true,
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSunColor;
      varying vec3 vWorld;
      void main() {
        float r1 = sin(vWorld.x * 11.0 + vWorld.z * 2.4 + uTime * 0.85);
        float r2 = sin(vWorld.x * 19.0 - vWorld.z * 4.8 - uTime * 0.62) * 0.5;
        float r3 = sin(vWorld.z * 9.5 + uTime * 0.45) * 0.35;
        float ripple = (r1 + r2 + r3) * 0.25 + 0.5;
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(0.0, viewDir.y), 2.2);
        vec3 col = mix(uDeepColor, uSkyColor, clamp(0.36 + fresnel * 0.52 + ripple * 0.06, 0.0, 1.0));
        float shimmer = smoothstep(0.76, 0.98, ripple) * 0.14 * (0.4 + fresnel);
        col += uSunColor * shimmer;
        gl_FragColor = vec4(col, 0.88);
      }
    `,
  });

  /* ==================== 4. 五房间精选三维热点元数据映射（每室 3 精选热点，隶属真实物件） ==================== */
  const exhibitMeta = {
    // 01 Lab · 实验工坊（3 热点：主显示器 / 手机立架 / 墙面草图与手稿）
    'guided-reading': {
      kind: 'experiment', category: 'Experiment · AI 阅读', status: '进行中',
      title: '锚点式引导阅读原型', desc: '把 AI 阅读助手从全文摘要拉回带着问题精读原文。',
      action: '体验 Demo', scope: 'lab', itemId: 'guided-reading', demoId: 'guided-reading',
    },
    'expression-mirror': {
      kind: 'experiment', category: 'Experiment · 移动交互', status: '已验证',
      title: '表达结构与节奏练习镜', desc: '纯本地实时诊断口语填充词、句长节奏与结论前置度。',
      action: '体验 Demo', scope: 'lab', itemId: 'expression-mirror', demoId: 'expression-mirror',
    },
    'workflow-sandbox': {
      kind: 'experiment', category: 'Experiment · 研究假设', status: '进行中',
      title: '人机交接边界沙盒', desc: '对比全自动黑箱与关键节点人工确认的信任边界实验。',
      action: '体验 Demo', scope: 'lab', itemId: 'workflow-sandbox', demoId: 'workflow-sandbox',
    },
    // 02 Work · 产品实践（3 热点：Actape 展框 / Snug 展框 / AI 工作流方法论展示台）
    actape: {
      kind: 'project', category: 'Project · Windows Desktop', status: '进行中',
      title: 'Actape', desc: '把重复桌面操作沉淀为可编排、可审阅工作流的轻量化自动化产品。',
      action: '查看案例', scope: 'work', itemId: 'actape',
    },
    snug: {
      kind: 'project', category: 'Project · Companion UI', status: '已验证',
      title: 'Snug for Windows', desc: '以注意力管理视角重构高频窗口切换与运行态收纳体验。',
      action: '查看案例', scope: 'work', itemId: 'snug',
    },
    'ai-workflow-delivery': {
      kind: 'project', category: 'Project · 组织协作与交付', status: '已验证',
      title: '商业内容与产品协作的 AI 工作流方法论', desc: '源自多行业商业实践的 AI 场景评估、团队分工与交付风控框架。',
      action: '查看案例', scope: 'work', itemId: 'ai-workflow-delivery',
    },
    // 03 Garden · 思考庭院（3 热点：Observations / Questions / Perspectives）
    'garden-observations': {
      kind: 'thought', category: 'Observations · 行业观察', status: '持续记录',
      title: 'AI 交互与信息美学观察', desc: '从聊天框到工作台，观察好产品如何让复杂能力安静落地。',
      action: '查看思考', scope: 'courtyard', itemId: 'thought-01', thoughtCategory: 'observations',
    },
    'garden-questions': {
      kind: 'thought', category: 'Questions · 开放问题', status: '推敲中',
      title: '正在追问的产品问题', desc: '关于体验节奏、“快”是否是唯一目标、Vibe Coding 时代的 PRD 价值。',
      action: '查看思考', scope: 'courtyard', itemId: 'thought-03', thoughtCategory: 'questions',
    },
    'garden-perspectives': {
      kind: 'thought', category: 'Perspectives · 产品判断', status: '观点沉淀',
      title: '应用层壁垒与团队提效判断', desc: '基础模型快速跃迁下，工作流编排与团队经验沉淀才是真正护城河。',
      action: '查看思考', scope: 'courtyard', itemId: 'thought-02', thoughtCategory: 'perspectives',
    },
    // 04 Notes · AI 与产品笔记（3 热点：Essays 展屏 / Product Notes 笔记卡 / Research 书架）
    'essay-chat-to-workbench': {
      kind: 'notes', category: 'Essays · 深度文章', status: '2 篇长文',
      title: '深度产品观点文章', desc: '关于工作台范式演进与 Agent 三层授权信任边界的系统阐述。',
      action: '阅读文章', scope: 'notes', itemId: 'essay-chat-to-workbench', noteGroup: 'essays',
    },
    'note-readwise-breakdown': {
      kind: 'notes', category: 'Product Notes · 拆解与测评', status: '2 份笔记',
      title: 'AI 产品拆解与体验测评', desc: 'Readwise Reader 7 维拆解与 Granola 6 维实测判断。',
      action: '查看研究笔记', scope: 'notes', itemId: 'note-readwise-breakdown', noteGroup: 'product-notes',
    },
    'research-vibe-coding': {
      kind: 'notes', category: 'Research · 研究记录', status: '长期专题',
      title: 'Vibe Coding 与产品闭环研究', desc: '记录原型验证成本大幅下降后，产品经理在价值定义与协作中的演进。',
      action: '查看研究笔记', scope: 'notes', itemId: 'research-vibe-coding', noteGroup: 'research',
    },
    // 05 About · 关于我（3 热点：个人档案展板 / 长凳收藏书册 / 展台理念立牌）
    'about-archive': {
      kind: 'about', category: 'About · 档案与联系', status: 'AI 产品经理',
      title: '个人档案、商业实践与联系方式', desc: '省广、广东新华、希扬等真实商业实践背景与 GitHub / 交流入口。',
      action: '查看详情', scope: 'about', itemId: 'about-me', focusDim: 3,
    },
    'about-craft': {
      kind: 'about', category: 'About · 判断与关注', status: '方法论',
      title: '产品判断如何形成与当前关注', desc: '一线业务算账、深度拆解标杆产品、亲手做原型三条互证回路。',
      action: '查看详情', scope: 'about', itemId: 'about-me', focusDim: 2,
    },
    'about-story': {
      kind: 'about', category: 'About · 个人叙事', status: '持续探索',
      title: '我是谁、为何做 AI 产品与未来计划', desc: '一座非简历式的个人产品工坊：把判断沉淀为真实可体验的产品。',
      action: '查看详情', scope: 'about', itemId: 'about-me', focusDim: 0,
    },
  };

  function centerMeshOrigin(meshObj) {
    meshObj.updateMatrixWorld(true);
    const geo = meshObj.geometry.clone();
    geo.computeBoundingBox();
    const c = geo.boundingBox.getCenter(new T.Vector3());
    geo.translate(-c.x, -c.y, -c.z);
    meshObj.geometry = geo;
    meshObj.position.add(c.clone().multiply(meshObj.scale).applyQuaternion(meshObj.quaternion));
  }

  async function loadBakedRoom(roomId, updatedAboutTex) {
    const manifest = await tryFetchJson(`scenes/${roomId}/manifest.json`);
    if (!manifest) return null;
    const bodyGrp = new T.Group();
    bodyGrp.name = `BakedRoom_${roomId}`;
    const roofGrp = new T.Group();
    roofGrp.name = `BakedRoomRoof_${roomId}`;

    for (const [key, entry] of Object.entries(manifest.groups || {})) {
      const [g, tex] = await Promise.all([
        loadGLB(`scenes/${roomId}/${entry.file}`),
        loadTex(`scenes/${roomId}/${entry.texture}`, false),
      ]);
      const mat = new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide });
      g.scene.traverse(o => { if (o.isMesh) o.material = mat; });
      if (key === 'roof') roofGrp.add(g.scene);
      else bodyGrp.add(g.scene);
    }

    if (manifest.direct) {
      const directG = await loadGLB(`scenes/${roomId}/${manifest.direct}`);
      directG.scene.traverse(o => {
        if (!o.isMesh) return;
        const nm = o.name || '';
        const old = o.material;
        const map = old?.map || null;
        if (map) {
          map.encoding = T.sRGBEncoding;
          map.anisotropy = maxAniso;
        }
        if (/Gobo/i.test(nm)) {
          o.visible = false;
        } else if (/OutGardenWall|OutTerraceFloor|OutOlive|OutTrunk/i.test(nm)) {
          // Lab 窗外假外景：仅在进入房间/长廊时显示，全景建筑剖面隐藏以保持建筑轮廓完整利落且不撞左侧文案！
          o.userData.overviewHide = true;
          if (/OutOlive/i.test(nm)) {
            o.material = new T.MeshLambertMaterial({
              map, alphaTest: 0.36, transparent: false, side: T.DoubleSide, color: 0xffffff,
            });
          } else if (map) {
            o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf6f0e4 });
          } else {
            o.material = new T.MeshLambertMaterial({ color: old?.color || 0x7a6550 });
          }
        } else if (/MonsteraLeaf|Olive|ShelfIvy|Foliage|PlantLeaf|Vine|Lav/i.test(nm)) {
          o.material = new T.MeshLambertMaterial({
            map, alphaTest: 0.36, transparent: false, side: T.DoubleSide, color: 0xffffff,
          });
        } else if (/SCREEN__actape/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'guided-reading';
          centerMeshOrigin(o);
        } else if (/SCREEN__snug/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'expression-mirror';
          centerMeshOrigin(o);
        } else if (/OpenSketchbook/i.test(nm)) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf8f3e8 });
          o.userData.exhibitId = 'workflow-sandbox';
          centerMeshOrigin(o);
        } else if (/WallArchMain/i.test(nm)) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf8f3e8 });
          o.userData.exhibitId = 'workflow-sandbox';
          centerMeshOrigin(o);
        } else if (/Exhibit__actape/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'actape';
          centerMeshOrigin(o);
        } else if (/Exhibit__snug/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'snug';
          centerMeshOrigin(o);
        } else if (/Exhibit__notes/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'essay-chat-to-workbench';
          centerMeshOrigin(o);
        } else if (/NotesShelfCard/i.test(nm)) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf8f3e8 });
          o.userData.exhibitId = 'note-readwise-breakdown';
          centerMeshOrigin(o);
        } else if (/Exhibit__about/i.test(nm)) {
          // 动态同步最新 AI Product Manager 个人档案展板贴图！
          o.material = new T.MeshBasicMaterial({ map: updatedAboutTex || map, side: T.DoubleSide });
          o.userData.exhibitId = 'about-archive';
          centerMeshOrigin(o);
        } else if (map) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf6f0e4 });
        } else {
          o.material = new T.MeshLambertMaterial({ color: old?.color || 0x7a6550 });
        }
      });
      bodyGrp.add(directG.scene);
    }

    // 坚持 100% 原生 Blender Cycles 烘焙美学：用精确隐形热区绑定在房间真实烘焙主角物件上，绝不塞入突兀程序化硬块！
    const hitMat = new T.MeshBasicMaterial({ visible: false });

    // Work 展馆第 3 个精选热点：绑定在中央烘焙石灰岩雕塑展台（与左右 Actape / Snug 展框形成三点博物馆策展三角）
    if (roomId === 'work') {
      const workMethodHit = new T.Mesh(new T.BoxGeometry(1.15, 1.35, 1.65), hitMat);
      workMethodHit.position.set(-6.05, 0.88, -10.05);
      workMethodHit.userData.exhibitId = 'ai-workflow-delivery';
      bodyGrp.add(workMethodHit);
    }

    // Garden 思考庭院 3 个精选热点：左树影与石岸（Observations）、中景陶盆橄榄树与水池（Questions）、右远景赤陶矮墙与地中海拱门（Perspectives）
    if (roomId === 'courtyard') {
      const obsHit = new T.Mesh(new T.BoxGeometry(1.4, 2.0, 1.4), hitMat);
      obsHit.position.set(6.20, 1.65, -17.15);
      obsHit.userData.exhibitId = 'garden-observations';
      bodyGrp.add(obsHit);

      const qHit = new T.Mesh(new T.BoxGeometry(1.4, 1.9, 1.4), hitMat);
      qHit.position.set(5.45, 1.48, -15.25);
      qHit.userData.exhibitId = 'garden-questions';
      bodyGrp.add(qHit);

      const pHit = new T.Mesh(new T.BoxGeometry(1.5, 2.0, 1.5), hitMat);
      pHit.position.set(7.80, 1.65, -14.55);
      pHit.userData.exhibitId = 'garden-perspectives';
      bodyGrp.add(pHit);
    }

    // Notes 书房第 2/3 个精选热点：藏书墙左右分区热区（Product Notes / Research），配合书桌展屏（Essays）
    if (roomId === 'notes') {
      const researchHit = new T.Mesh(new T.BoxGeometry(0.55, 1.9, 2.1), hitMat);
      researchHit.position.set(-6.55, 1.85, -23.15);
      researchHit.userData.exhibitId = 'research-vibe-coding';
      bodyGrp.add(researchHit);

      const notesHit = new T.Mesh(new T.BoxGeometry(0.55, 1.9, 2.1), hitMat);
      notesHit.position.set(-6.55, 1.85, -20.85);
      notesHit.userData.exhibitId = 'note-readwise-breakdown';
      bodyGrp.add(notesHit);
    }

    // About 个人档案室第 2/3 个精选热点：绑定在真实烘焙的左侧石膏展台雕塑（about-story）与下方深胡桃木长凳（about-craft）
    if (roomId === 'about') {
      const storyHit = new T.Mesh(new T.BoxGeometry(0.95, 1.85, 0.95), hitMat);
      storyHit.position.set(-6.40, 1.25, -26.80);
      storyHit.userData.exhibitId = 'about-story';
      bodyGrp.add(storyHit);

      const craftHit = new T.Mesh(new T.BoxGeometry(0.95, 0.90, 2.25), hitMat);
      craftHit.position.set(-6.40, 0.56, -28.45);
      craftHit.userData.exhibitId = 'about-craft';
      bodyGrp.add(craftHit);
    }

    return { body: bodyGrp, roof: roofGrp, manifest };
  }

  /* ==================== 5. 碰撞边界与 3 段动态池 ==================== */
  const solid = [];
  for (const z of [-4, -10, -22, -28]) {
    solid.push({ minX: -2.42, maxX: -1.98, minZ: z - 3.0, maxZ: z - 0.96 });
    solid.push({ minX: -2.42, maxX: -1.98, minZ: z + 0.96, maxZ: z + 3.0 });
    solid.push({ minX: -7.35, maxX: -7.02, minZ: z - 3.0, maxZ: z + 3.0 });
    solid.push({ minX: -7.25, maxX: -2.20, minZ: z - 3.02, maxZ: z - 2.80 });
    solid.push({ minX: -7.25, maxX: -2.20, minZ: z + 2.80, maxZ: z + 3.02 });
  }
  solid.push({ minX: -2.42, maxX: -1.98, minZ: -19.0, maxZ: -13.0 });
  for (const z of [-4, -10, -22, -28]) {
    solid.push({ minX: 1.98, maxX: 2.50, minZ: z - 3.0, maxZ: z + 3.0 });
  }
  solid.push({ minX: 1.98, maxX: 2.50, minZ: -19.0, maxZ: -17.6 });
  solid.push({ minX: 1.98, maxX: 2.50, minZ: -14.4, maxZ: -13.0 });
  solid.push({ minX: -5.52, maxX: -4.25, minZ: -5.32, maxZ: -2.52 });
  solid.push({ minX: 4.45, maxX: 9.35, minZ: -22.5, maxZ: -8.5 });

  const pool = [];
  const distantSegments = [];
  let activeIndex = null;
  let activeDoorPicks = [];
  let activeExhibitPicks = [];
  let recycles = 0;
  let assetsReady = false;
  const roomManifests = {};

  function periodIndex(z) { return Math.floor((-1 - z) / PERIOD); }
  function mod(x, n) { return ((x % n) + n) % n; }
  function localZ(z) { return -1 - mod(-1 - z, PERIOD); }
  function nearestWorldZ(z, ref) { return z + PERIOD * Math.round((ref - z) / PERIOD); }
  function nearestZone(z) {
    const ref = z - 2.4;
    return zones.reduce((a, b) =>
      Math.abs(nearestWorldZ(b.z, ref) - ref) < Math.abs(nearestWorldZ(a.z, ref) - ref) ? b : a
    );
  }

  function rebuildPicks() {
    activeDoorPicks = [];
    activeExhibitPicks = [];
    for (const seg of pool) {
      seg.body.traverse(o => {
        if (o.userData.doorId) activeDoorPicks.push(o);
        if (o.userData.exhibitId) activeExhibitPicks.push(o);
      });
    }
  }

  function syncSegments(z, showDioramaOnly = false) {
    if (!pool.length) return;
    const idx = showDioramaOnly ? 0 : periodIndex(z);
    if (idx !== activeIndex) {
      const need = [idx - 1, idx, idx + 1];
      for (const i of need) {
        if (pool.some(a => a.index === i)) continue;
        const slot = pool.find(a => !need.includes(a.index));
        slot.index = i;
        slot.group.position.z = -i * PERIOD;
        for (const d of slot.doors) {
          d.userData.angle = 0;
          d.userData.isOpen = false;
          d.rotation.y = d.userData.baseYaw;
        }
        recycles++;
      }
      activeIndex = idx;
      rebuildPicks();
    }

    for (const seg of pool) {
      seg.group.visible = !showDioramaOnly || seg.index === 0;
      seg.roof.visible = !showDioramaOnly;
      seg.body.traverse(o => {
        if (o.userData && o.userData.overviewHide) o.visible = !showDioramaOnly;
      });
      seg.group.updateMatrixWorld(true);
    }

    overviewStage.visible = showDioramaOnly;
    skyDome.visible = !showDioramaOnly;
    scene.background = showDioramaOnly ? overviewFogColor : corridorFogColor;
    scene.fog = showDioramaOnly ? overviewFog : corridorFog;

    if (showDioramaOnly) {
      for (const far of distantSegments) far.visible = false;
    } else {
      const zs = pool.map(a => a.group.position.z);
      const minZ = Math.min(...zs);
      const maxZ = Math.max(...zs);
      const farZs = [minZ - PERIOD, minZ - PERIOD * 2, maxZ + PERIOD, maxZ + PERIOD * 2];
      for (let i = 0; i < distantSegments.length; i++) {
        distantSegments[i].position.z = farZs[i];
        distantSegments[i].visible = true;
      }
    }
  }

  async function bootAssets() {
    const [skyTex, corManifest, updatedAboutTex] = await Promise.all([
      loadTex('assets/sky/mediterranean-sky-dome.jpg', true),
      tryFetchJson('scenes/corridor/manifest.json'),
      loadTex('assets/rooms/plate-about.jpg', false).catch(() => null),
    ]);
    skyDome.material.map = skyTex;
    skyDome.material.color.setHex(0xffffff);
    skyDome.material.needsUpdate = true;

    const unitBody = new T.Group();
    const unitRoof = new T.Group();
    const distantTemplate = new T.Group();

    if (corManifest) {
      const entries = await Promise.all(
        Object.entries(corManifest.groups).map(async ([key, e]) => {
          const [g, tex] = await Promise.all([
            loadGLB(`scenes/corridor/${e.file}`),
            loadTex(`scenes/corridor/${e.texture}`, false),
          ]);
          const mat = new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide });
          g.scene.traverse(o => { if (o.isMesh) o.material = mat; });
          return [key, g.scene];
        })
      );
      for (const [key, grp] of entries) {
        if (key === 'roof') unitRoof.add(grp);
        else unitBody.add(grp);
        distantTemplate.add(grp.clone(true));
      }

      const folG = await loadGLB(`scenes/corridor/${corManifest.foliage}`);
      folG.scene.traverse(o => {
        if (!o.isMesh) return;
        const map = o.material?.map || null;
        if (map) { map.encoding = T.sRGBEncoding; map.anisotropy = maxAniso; }
        o.material = new T.MeshLambertMaterial({
          map, alphaTest: 0.36, transparent: false, side: T.DoubleSide, color: 0xffffff,
        });
      });
      unitBody.add(folG.scene);
      distantTemplate.add(folG.scene.clone(true));

      const waterG = await loadGLB(`scenes/corridor/${corManifest.water}`);
      waterG.scene.traverse(o => { if (o.isMesh) o.material = waterMat; });
      unitBody.add(waterG.scene);
      distantTemplate.add(waterG.scene.clone(true));
    }

    // 加载 5 个已烘焙主题房间（体与屋顶严格分离，供全景剖面与室内探索共享）
    const roomIds = ['lab', 'work', 'courtyard', 'notes', 'about'];
    const loadedRooms = await Promise.all(roomIds.map(id => loadBakedRoom(id, updatedAboutTex)));
    for (let i = 0; i < roomIds.length; i++) {
      const res = loadedRooms[i];
      if (!res) continue;
      unitBody.add(res.body);
      unitRoof.add(res.roof);
      roomManifests[roomIds[i]] = res.manifest;
    }

    // 加载 5 扇精雕拱形实体门，并动态覆盖最新 Instrument Sans 门面贴图（实验工坊/产品实践/思考庭院/AI 与产品笔记/关于我）
    const doorTemplates = {};
    await Promise.all(
      zones.map(async z => {
        const [g, freshDoorTex] = await Promise.all([
          loadGLB(`scenes/doors/door_${z.id}.glb`),
          loadTex(`assets/doors/${z.id}.jpg`, false),
        ]);
        g.scene.traverse(o => {
          if (!o.isMesh) return;
          const nm = o.name || '';
          const old = o.material;
          const map = old?.map || null;
          if (/DoorArtFront|DoorArtBack/i.test(nm)) {
            o.material = new T.MeshLambertMaterial({
              map: freshDoorTex || map,
              color: 0xfbf6ec,
              side: T.DoubleSide,
            });
            o.userData.doorFace = true;
          } else if (/Handle|Hinge/i.test(nm)) {
            o.material = new T.MeshStandardMaterial({
              color: new T.Color(0xc8a15d).convertSRGBToLinear(),
              metalness: 0.82,
              roughness: 0.30,
            });
          } else {
            if (map) { map.encoding = T.sRGBEncoding; map.anisotropy = maxAniso; }
            o.material = new T.MeshLambertMaterial({
              map,
              color: new T.Color(0x523420).convertSRGBToLinear(),
            });
          }
          o.userData.doorId = z.id;
          o.userData.doorLeaf = true;
        });
        doorTemplates[z.id] = g.scene;
      })
    );

    // 实例化 3 段核心循环池 + 4 段远景视觉延展段
    for (let i = 0; i < 3; i++) {
      const group = new T.Group();
      const body = unitBody.clone(true);
      const roof = unitRoof.clone(true);
      const doors = [];

      for (const z of zones) {
        const pivot = new T.Group();
        const isWest = z.side < 0;
        pivot.position.set(isWest ? -2.06 : 2.06, 0.005, z.z - 0.95);
        pivot.userData = {
          door: true,
          doorId: z.id,
          side: z.side,
          stationZ: z.z,
          baseYaw: -Math.PI * 0.5,
          openSign: isWest ? 1 : -1,
          angle: 0,
          isOpen: false,
        };
        pivot.rotation.y = pivot.userData.baseYaw;
        pivot.add(doorTemplates[z.id].clone(true));
        body.add(pivot);
        doors.push(pivot);
      }

      group.add(body, roof);
      scene.add(group);
      pool.push({ group, body, roof, doors, index: null });
    }

    for (let i = 0; i < 4; i++) {
      const farSeg = distantTemplate.clone(true);
      farSeg.visible = false;
      scene.add(farSeg);
      distantSegments.push(farSeg);
    }

    // 房间材质与着色器预热（借鉴 ITom RoomWarmup）：隐藏加载幕前完成一次 GPU 编译，消除首次进房掉帧卡顿
    const warmStart = performance.now();
    syncSegments(ORIGIN, false);
    camera.position.set(0, 1.54, -14);
    camera.lookAt(-5, 1.4, -14);
    try {
      renderer.compile(scene, camera);
    } catch {}
    warmupMs = Math.round(performance.now() - warmStart);

    assetsReady = true;
    syncSegments(ORIGIN, true);
    applyOverviewCameraInstant();
    bootMs = Math.round(performance.now() - bootStartMs);
    $('#loader').classList.add('done');
    handleHashRoute();
  }

  /* ==================== 6. 统一 8 态相机状态机、双模式控制与单一转场交权 ==================== */
  // 严格枚举：Overview | GuidedCorridor | GuidedRoom | ExploreRoom | RoomTransition | ObjectFocus | ContentReader | DemoExperience
  let camState = 'Overview';
  let mode = 'overview'; // overview | guided | room | explore | reading（供 CSS data-mode 与兼容探针使用）
  let navMode = (() => {
    try { return localStorage.getItem('rizet_nav_mode') === 'explore' ? 'explore' : 'guided'; }
    catch { return 'guided'; }
  })();
  const exploreCtrl = new window.RizetExplore.ExploreController(scene, reduced);
  let p = 0;
  let targetP = 0;
  let enteredDeepCorridor = false; // 记录是否已深入无限长廊（防止在无限长廊后退时误触退回全景）
  let overviewExitAccum = 0;

  // 光学中心偏移比例（1 = 桌面首页建筑居中于右侧 ~70% 视域；0 = 长廊/房间标准居中）
  let viewOffsetWeight = 1;
  function applyCameraViewOffset(weight) {
    viewOffsetWeight = clamp(weight, 0, 1);
    const compact = isCompactOverview();
    if (!compact && viewOffsetWeight > 0.001) {
      const shiftX = -Math.round(innerWidth * 0.165 * viewOffsetWeight);
      const shiftY = -Math.round(innerHeight * 0.045 * viewOffsetWeight);
      camera.setViewOffset(innerWidth, innerHeight, shiftX, shiftY, innerWidth, innerHeight);
    } else {
      camera.clearViewOffset();
    }
  }

  function overviewDesktopRadius() {
    return innerWidth < 1360 ? 48.0 : 45.0;
  }

  // 全景轨道相机参数（默认 3/4 建筑模型黄金视角，留足上方纯净暖象牙画幅给建筑长引线）
  const orbitTarget = V(0.5, 0.8, -16.0);
  const orbit = {
    az: 0.62,
    el: 0.52,
    radius: overviewDesktopRadius(),
    targetAz: 0.62,
    targetEl: 0.52,
    targetRadius: overviewDesktopRadius(),
  };

  // Guided 长廊自由观察（鼠标移动即可阻尼观察，滚轮平滑回正并缓存回正期间的滚轮输入）
  let corridorLookYaw = 0;
  let corridorLookPitch = 0;
  let corridorTargetYaw = 0;
  let corridorTargetPitch = 0;
  let corridorManualHold = false; // 拖拽后保持观察角直至滚轮回正
  let recenteringLook = false;
  let queuedCorridorWheel = 0;
  let lastMouseExplore = null;

  // 兼容旧键盘状态集合（Explore 内部独立维护按键，统一在此清理）
  const pose = V(0, 0, ORIGIN);
  const vel = V(0, 0, 0);
  const keys = new Set();

  // 当前所在房间与返回记录
  let room = null;
  let roomReturnP = 0;

  // 相机实时状态
  const pos = camera.position;
  const look = V(0, 1.54, -16);
  const ray = new T.Raycaster();
  const pointerNDC = new T.Vector2();

  // 单一平滑转场控制器（防冲突、支持随时打断并从当前位置无缝接续）
  let transition = null;
  let transitionSeq = 0;

  // 展品聚焦与阅读前视角快照（确保关闭阅读器后 100% 精准还原！）
  let preReadSnapshot = null;

  // 首次引导状态（操作后即消隐，不再重复打扰）
  let overviewGuideDismissed = false;
  let corridorGuideShown = false;
  let corridorGuideTimer = 0;

  // 指针交互追踪（准确区分点击 vs 拖动观察）
  let pointerState = null;
  let activeDoorCue = null;
  let hoveredExhibit = null;

  function curvePoint(t) { return V(0, EYE, ORIGIN - PERIOD * t); }
  function progressFor(z) { return (ORIGIN - z) / PERIOD; }

  function getOrbitPos(az, el, rad) {
    return V(
      orbitTarget.x + rad * Math.cos(el) * Math.sin(az),
      orbitTarget.y + rad * Math.sin(el),
      orbitTarget.z + rad * Math.cos(el) * Math.cos(az)
    );
  }

  function applyOverviewCameraInstant() {
    const compact = isCompactOverview();
    orbit.radius = orbit.targetRadius = compact ? (innerWidth < 780 ? 52.0 : 48.0) : overviewDesktopRadius();
    orbit.el = orbit.targetEl = compact ? 0.62 : 0.52;
    pos.copy(getOrbitPos(orbit.az, orbit.el, orbit.radius));
    look.copy(orbitTarget);
    camera.fov = compact ? 44 : 36;
    applyCameraViewOffset(compact ? 0 : 1);
    camera.updateProjectionMatrix();
    camera.lookAt(look);
  }

  function easeInOutQuint(t) {
    return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
  }

  function evalQuadratic(a, b, c, t) {
    const u = 1 - t;
    return V(
      u * u * a.x + 2 * u * t * b.x + t * t * c.x,
      u * u * a.y + 2 * u * t * b.y + t * t * c.y,
      u * u * a.z + 2 * u * t * b.z + t * t * c.z
    );
  }

  function startTransition({ duration, fromPos, midPos, toPos, fromLook, toLook, fromFov, toFov, fromOffset, toOffset, stateDuring = 'RoomTransition', onProgress, onDone }) {
    transitionSeq++;
    const id = transitionSeq;
    const dur = reduced ? 0.01 : duration;
    camState = stateDuring;
    exploreCtrl.clearInput();
    transition = {
      id,
      elapsed: 0,
      duration: dur,
      fromPos: fromPos.clone(),
      midPos: (midPos || fromPos.clone().lerp(toPos, 0.5)).clone(),
      toPos: toPos.clone(),
      fromLook: fromLook.clone(),
      toLook: toLook.clone(),
      fromFov: fromFov ?? camera.fov,
      toFov: toFov ?? camera.fov,
      fromOffset: fromOffset ?? viewOffsetWeight,
      toOffset: toOffset ?? 0,
      onProgress,
      onDone,
    };
  }

  function cancelTransition() {
    transitionSeq++;
    transition = null;
  }

  function setNavModePreference(next, applyNow = false) {
    navMode = next === 'explore' ? 'explore' : 'guided';
    try { localStorage.setItem('rizet_nav_mode', navMode); } catch {}
    document.body.dataset.navMode = navMode;
    const gBtn = $('#modeGuided');
    const eBtn = $('#modeExplore');
    if (gBtn && eBtn) {
      gBtn.classList.toggle('is-active', navMode === 'guided');
      gBtn.setAttribute('aria-pressed', String(navMode === 'guided'));
      eBtn.classList.toggle('is-active', navMode === 'explore');
      eBtn.setAttribute('aria-pressed', String(navMode === 'explore'));
    }
    const primaryBtn = $('#heroPrimaryAction');
    if (primaryBtn) primaryBtn.textContent = navMode === 'explore' ? '开始探索' : '进入长廊';
    const hintText = $('#overviewHintText');
    if (hintText) {
      hintText.textContent = navMode === 'explore'
        ? '拖动环绕建筑 · 点击房间或「开始探索」进入室内'
        : '拖动环绕建筑 · 滚动进入长廊';
    }
    if (!applyNow || mode === 'reading' || isOverlayBlocking3D()) return;
    if (navMode === 'explore') {
      if (mode === 'room' && room) {
        activateExploreInCurrentRoom();
      } else if (mode === 'guided') {
        const nearest = nearestZone(curvePoint(p).z);
        enterRoom(nearest.id, { enterExploreAfter: true });
      }
    } else {
      if (mode === 'explore' && room) {
        exitExploreToGuidedRoom();
      }
    }
  }
  setNavModePreference(navMode, false);

  function activateExploreInCurrentRoom() {
    if (!room || transition) return;
    if (navMode !== 'explore') setNavModePreference('explore', false);
    const st = room.station;
    syncSegments(room.z, false);
    exploreCtrl.enter(st.id, room.z, pos, look);
    setModeUI('explore', st);
    camera.fov = innerWidth < 780 ? 60 : 54;
    camera.updateProjectionMatrix();
    updateExploreCueUI();
  }

  function exitExploreToGuidedRoom() {
    if (!room) return;
    const st = room.station;
    const dest = roomCameraPose(st, room.z);
    room.position.copy(dest.position);
    room.target.copy(dest.target);
    room.fov = dest.fov;
    exploreCtrl.leave();
    updateExploreCueUI();
    setModeUI('room', st);
    startTransition({
      duration: 0.62,
      fromPos: pos,
      midPos: pos.clone().lerp(dest.position, 0.5),
      toPos: dest.position,
      fromLook: look,
      toLook: dest.target,
      fromFov: camera.fov,
      toFov: dest.fov,
      onDone: () => {
        camState = 'GuidedRoom';
      },
    });
  }

  function updateExploreCueUI(stepInfo = null) {
    const cue = $('#exploreCue');
    const txt = $('#exploreCueText');
    const btn = $('#exploreCueAction');
    const pad = $('#mobilePad');
    if (!cue || !pad) return;

    const isExplore = mode === 'explore' && !transition;
    pad.hidden = !(isExplore && innerWidth < 780);
    if (!isExplore) {
      cue.hidden = true;
      return;
    }

    const b = exploreCtrl.getBounds();
    const curRoomId = exploreCtrl.roomId;
    if (stepInfo?.wallLift) {
      txt.textContent = `正在近赏 ${stepInfo.wallLift.title} · 按 Esc 或移动退出`;
      btn.textContent = '查看完整案例';
      btn.hidden = false;
      btn.onclick = () => {
        const id = stepInfo.wallLift.exhibitId;
        openReader({ scope: 'work', itemId: id });
      };
      cue.hidden = false;
    } else if (stepInfo?.surface === 'desk') {
      txt.textContent = '已跃上工作台 · 走到桌缘或点击可落回地面';
      btn.textContent = '落回地面';
      btn.hidden = false;
      btn.onclick = () => exploreCtrl.startAutoDismount(1, 0);
      cue.hidden = false;
    } else if (stepInfo?.nearExit) {
      txt.textContent = '已靠近房间门洞 · 继续前行或点击返回长廊';
      btn.textContent = '穿过门洞回长廊';
      btn.hidden = false;
      btn.onclick = () => leaveRoom(0);
      cue.hidden = false;
    } else if (curRoomId === 'lab' && b.autoMount) {
      const am = b.autoMount;
      const dz = exploreCtrl.charPos.z - exploreCtrl.roomZ;
      const nearDesk = exploreCtrl.charPos.x >= am.triggerMinX - 0.35 && exploreCtrl.charPos.x <= am.triggerMaxX + 0.35
        && dz >= am.triggerMinDz - 0.3 && dz <= am.triggerMaxDz + 0.3;
      if (nearDesk) {
        txt.textContent = '胡桃木工作台 · 持续朝桌面行走或点击跃上桌面';
        btn.textContent = '跃上桌面';
        btn.hidden = false;
        btn.onclick = () => exploreCtrl.startAutoMount();
        cue.hidden = false;
      } else {
        txt.textContent = 'WASD 移动 · 鼠标观察 · 滚轮调节距离 · F 切导览';
        btn.hidden = true;
        cue.hidden = false;
      }
    } else if (curRoomId === 'work' && b.wallLifts) {
      const nearWl = b.wallLifts.find(wl => Math.hypot(exploreCtrl.charPos.x - wl.triggerX, (exploreCtrl.charPos.z - exploreCtrl.roomZ) - wl.triggerDz) < 1.35);
      if (nearWl) {
        txt.textContent = `${nearWl.title} 展框 · 靠近墙面即可悬升近赏`;
        btn.textContent = '悬升近赏';
        btn.hidden = false;
        btn.onclick = () => exploreCtrl.startWallLift(nearWl);
        cue.hidden = false;
      } else {
        txt.textContent = 'WASD 移动 · 鼠标观察 · 滚轮调节距离 · F 切导览';
        btn.hidden = true;
        cue.hidden = false;
      }
    } else {
      txt.textContent = 'WASD 移动 · 鼠标观察 · 滚轮调节距离 · F 切导览';
      btn.hidden = true;
      cue.hidden = false;
    }
  }

  function dismissOverviewGuide() {
    if (overviewGuideDismissed) return;
    overviewGuideDismissed = true;
    const hint = $('#overviewHint');
    if (hint) hint.classList.add('is-dismissed');
  }

  function showCorridorGuideOnce() {
    if (corridorGuideShown) return;
    corridorGuideShown = true;
    const g = $('#corridorGuide');
    const txt = $('#corridorGuideText');
    if (txt) txt.textContent = innerWidth < 780 ? '上下滑动前进 · 左右拖动观察' : '滚动前进 · 移动鼠标观察';
    g.hidden = false;
    g.classList.remove('is-fading');
    clearTimeout(corridorGuideTimer);
    corridorGuideTimer = setTimeout(dismissCorridorGuide, 4200);
  }

  function dismissCorridorGuide() {
    const g = $('#corridorGuide');
    if (g.hidden) return;
    g.classList.add('is-fading');
    clearTimeout(corridorGuideTimer);
    corridorGuideTimer = setTimeout(() => { g.hidden = true; }, 460);
  }

  function setModeUI(newMode, activeRoom = null) {
    mode = newMode;
    if (!transition) {
      if (newMode === 'overview') camState = 'Overview';
      else if (newMode === 'guided') camState = 'GuidedCorridor';
      else if (newMode === 'room') camState = 'GuidedRoom';
      else if (newMode === 'explore') camState = 'ExploreRoom';
      else if (newMode === 'reading') camState = 'ContentReader';
    }
    document.body.dataset.mode = newMode;
    if ((newMode === 'room' || newMode === 'explore') && activeRoom) document.body.dataset.room = activeRoom.id;
    else delete document.body.dataset.room;

    const isOverview = newMode === 'overview';
    const inRoom = newMode === 'room' || newMode === 'explore';
    $('#overviewHero').classList.toggle('is-hidden', !isOverview);
    $('#overviewCallouts').classList.toggle('is-hidden', !isOverview);
    $('#calloutSvg').classList.toggle('is-hidden', !isOverview);
    $('#roomBar').hidden = !inRoom;
    // 任务书第六章：全景不显示灵动岛；长廊与房间显示；阅读器打开时隐藏
    const isl = $('#island');
    if (isl) isl.hidden = isOverview || newMode === 'reading';

    if (newMode !== 'guided') hideDoorAction();
    if (!inRoom) hideObjectTag();
    updateExploreCueUI();
    updateIslandState();
  }

  // 全景 → 长廊：连续平滑推拉降落穿入入口（零黑屏！）
  function enterCorridorFromOverview() {
    if (transition) return;
    if (mode !== 'overview') return;
    dismissOverviewGuide();
    collapseIsland(true);
    exploreCtrl.leave();
    p = targetP = 0;
    enteredDeepCorridor = false;
    overviewExitAccum = 0;
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;
    const targetPos = curvePoint(0);
    const targetLook = targetPos.clone().add(V(0, 0, -14));
    const midPos = V(0.5, 4.2, 5.2);
    const targetFov = innerWidth < 780 ? 58 : 44;

    setModeUI('guided');
    let switchedToCorridor = false;
    startTransition({
      duration: 1.12,
      fromPos: pos,
      midPos,
      toPos: targetPos,
      fromLook: look,
      toLook: targetLook,
      fromFov: camera.fov,
      toFov: targetFov,
      onProgress: t => {
        if (!switchedToCorridor && t > 0.56) {
          switchedToCorridor = true;
          syncSegments(ORIGIN, false);
        }
      },
      onDone: () => {
        camState = 'GuidedCorridor';
        syncSegments(ORIGIN, false);
        showCorridorGuideOnce();
      },
    });
  }

  // 长廊/房间 → 全景总览：平滑升空回到建筑剖面总览
  function returnToOverview() {
    if (mode === 'overview' && !transition && !isOverlayBlocking3D()) return;
    closeDemoExperience(true);
    if (!readerOverlay.hidden) closeReader(true);
    closeObjectDetail(true);
    cancelTransition();
    collapseIsland(true);
    exploreCtrl.leave();
    room = null;
    keys.clear();
    vel.set(0, 0, 0);
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;
    const compact = isCompactOverview();
    orbit.targetRadius = compact ? (innerWidth < 780 ? 52.0 : 48.0) : overviewDesktopRadius();
    orbit.targetEl = compact ? 0.62 : 0.52;
    const toPos = getOrbitPos(orbit.az, orbit.targetEl, orbit.targetRadius);
    const midPos = V(pos.x * 0.5 + toPos.x * 0.5, Math.max(pos.y + 6.5, 10.5), pos.z * 0.4 + toPos.z * 0.6);

    setModeUI('overview');
    let switchedToDiorama = false;
    startTransition({
      duration: 1.05,
      fromPos: pos,
      midPos,
      toPos,
      fromLook: look,
      toLook: orbitTarget,
      fromFov: camera.fov,
      toFov: compact ? 44 : 36,
      fromOffset: viewOffsetWeight,
      toOffset: compact ? 0 : 1,
      onProgress: t => {
        if (!switchedToDiorama && t > 0.32) {
          switchedToDiorama = true;
          syncSegments(ORIGIN, true);
        }
      },
      onDone: () => {
        camState = 'Overview';
        syncSegments(ORIGIN, true);
      },
    });
  }

  function roomCameraPose(station, worldZ) {
    const portrait = innerWidth < 780;
    const custom = roomManifests[station.id]?.camera;
    const dz = worldZ - station.z;
    if (custom && !portrait) {
      return {
        position: V(custom.position[0], custom.position[1], custom.position[2] + dz),
        target: V(custom.target[0], custom.target[1], custom.target[2] + dz),
        fov: custom.fov || 56,
      };
    }
    if (station.id === 'lab') {
      return { position: V(portrait ? -2.25 : -2.62, 1.44, worldZ + 0.28), target: V(-6.35, 1.24, worldZ - 0.18), fov: portrait ? 68 : 60 };
    }
    if (station.id === 'courtyard') {
      return { position: V(portrait ? 2.10 : 2.45, 1.68, worldZ + 1.9), target: V(9.6, 1.46, worldZ - 0.8), fov: portrait ? 66 : 56 };
    }
    return { position: V(portrait ? -2.15 : -2.65, 1.54, worldZ + 0.15), target: V(-6.8, 1.48, worldZ), fov: portrait ? 66 : 56 };
  }

  // 进入目标房间（统一防连点状态锁；自动区分全景直达与真实穿门进房，支持自动衔接 Explore 模式）
  function enterRoom(roomId, { enterExploreAfter = null } = {}) {
    if (transition) return; // 状态保护：同一时间仅允许一个转场，防连点叠动画！
    const station = zones.find(z => z.id === roomId);
    if (!station) return;
    if (room && room.station.id === roomId && (mode === 'room' || mode === 'explore') && !isOverlayBlocking3D()) {
      if (enterExploreAfter === true && mode === 'room') activateExploreInCurrentRoom();
      return;
    }
    closeDemoExperience(true);
    if (!readerOverlay.hidden) closeReader(true);
    closeObjectDetail(true);
    collapseIsland(true);
    dismissOverviewGuide();
    dismissCorridorGuide();
    keys.clear();
    vel.set(0, 0, 0);

    const wasOverview = mode === 'overview';
    const wasExplore = mode === 'explore';
    const shouldExplore = enterExploreAfter !== null ? enterExploreAfter : (navMode === 'explore' || wasExplore);
    if (wasExplore) exploreCtrl.leave();

    const refZ = wasOverview ? station.z : (room ? room.z : curvePoint(p).z);
    const worldZ = wasOverview ? station.z : nearestWorldZ(station.z, refZ);

    if (mode === 'guided') roomReturnP = p;
    else if (wasOverview) roomReturnP = progressFor(worldZ + 3.6);

    const dest = roomCameraPose(station, worldZ);
    room = { station, z: worldZ, ...dest };
    p = targetP = progressFor(worldZ + 3.6);
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;

    // 真实拱门通道中点（从长廊穿过真实拱门进入室内；从全景沿更短流畅弧线降落）
    const doorwayMid = wasOverview
      ? V(station.side < 0 ? 1.8 : 4.2, 6.2, worldZ + 3.2)
      : V(station.side * 1.05, 1.54, worldZ + 0.12);

    setModeUI('room', station);
    if (!wasOverview) syncSegments(worldZ, false);

    let revealedInterior = !wasOverview;
    startTransition({
      duration: wasOverview ? 1.08 : 0.88,
      fromPos: pos,
      midPos: doorwayMid,
      toPos: dest.position,
      fromLook: look,
      toLook: dest.target,
      fromFov: camera.fov,
      toFov: dest.fov,
      onProgress: t => {
        if (!revealedInterior && t > 0.58) {
          revealedInterior = true;
          syncSegments(worldZ, false);
        }
      },
      onDone: () => {
        syncSegments(worldZ, false);
        if (shouldExplore) {
          activateExploreInCurrentRoom();
        } else {
          camState = 'GuidedRoom';
        }
      },
    });
  }

  // 反向穿门优雅退回长廊，精确恢复进入前长廊位置与浏览进度，并按滚轮方向衔接六段式导览
  function leaveRoom(extraDelta = 0) {
    if (transition) return;
    if (!room && mode !== 'room' && mode !== 'explore') return;
    closeDemoExperience(true);
    if (!readerOverlay.hidden) closeReader(true);
    closeObjectDetail(true);
    if (mode === 'explore') exploreCtrl.leave();
    const curRoom = room;
    const restoreP = roomReturnP ?? p;
    const restorePos = curvePoint(restoreP);
    const restoreLook = restorePos.clone().add(V(0, 0, -14));
    // 沿真实拱门出口回廊：先转向门洞并穿过真实入口回到长廊轴线
    const doorwayMid = curRoom
      ? V(curRoom.station.side * 0.95, 1.54, curRoom.z + 0.22)
      : pos.clone().lerp(restorePos, 0.5);

    room = null;
    p = targetP = restoreP;
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;
    setModeUI('guided');

    startTransition({
      duration: 0.82,
      fromPos: pos,
      midPos: doorwayMid,
      toPos: restorePos,
      fromLook: look,
      toLook: restoreLook,
      fromFov: camera.fov,
      toFov: innerWidth < 780 ? 58 : 44,
      onDone: () => {
        camState = 'GuidedCorridor';
        syncSegments(restorePos.z, false);
        if (extraDelta) {
          targetP += extraDelta;
          if (targetP > 0.22) enteredDeepCorridor = true;
        }
      },
    });
  }

  /* ==================== 7. 首页五个建筑式长引线标签（Architectural Callouts） ==================== */
  const calloutSvg = $('#calloutSvg');
  const calloutHost = $('#overviewCallouts');
  const mobileOverviewBar = $('#mobileOverviewBar');
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const callouts = {};
  let hoveredCalloutId = null;

  function setCalloutHover(roomId) {
    hoveredCalloutId = roomId;
    for (const z of zones) {
      const on = z.id === roomId;
      roomHighlights[z.id].target = on ? 0.92 : 0;
      callouts[z.id].el.classList.toggle('is-active', on);
      callouts[z.id].svgGroup.classList.toggle('is-active', on);
    }
  }

  for (const z of zones) {
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'callout-group');
    const poly = document.createElementNS(SVG_NS, 'polyline');
    poly.setAttribute('class', 'callout-line');
    const ring = document.createElementNS(SVG_NS, 'circle');
    ring.setAttribute('class', 'callout-ring');
    ring.setAttribute('r', '6.5');
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('class', 'callout-dot');
    dot.setAttribute('r', '2.7');
    g.append(poly, ring, dot);
    calloutSvg.append(g);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arch-callout';
    btn.dataset.room = z.id;
    btn.setAttribute('aria-label', `${z.num} ${z.label} ${z.zh}`);
    btn.innerHTML = `
      <span class="arch-callout-code">${z.num} / ${z.code}</span>
      <span class="arch-callout-zh">${z.zh}</span>
      <span class="arch-callout-sub">${z.subEn}</span>
      <span class="arch-pin-mobile">${z.num}</span>
    `;
    btn.addEventListener('pointerenter', () => setCalloutHover(z.id));
    btn.addEventListener('pointerleave', () => setCalloutHover(null));
    btn.addEventListener('focus', () => setCalloutHover(z.id));
    btn.addEventListener('blur', () => setCalloutHover(null));
    btn.addEventListener('click', () => {
      setCalloutHover(null);
      enterRoom(z.id);
    });
    calloutHost.append(btn);

    const mobBtn = document.createElement('button');
    mobBtn.type = 'button';
    mobBtn.className = 'mob-room-btn';
    mobBtn.dataset.room = z.id;
    mobBtn.innerHTML = `<strong>${z.num} ${z.label}</strong><span>${z.zh}</span>`;
    mobBtn.addEventListener('click', () => enterRoom(z.id));
    mobileOverviewBar.append(mobBtn);

    callouts[z.id] = { z, el: btn, svgGroup: g, poly, dot, ring, lastPts: null };
  }

  function segsIntersect(a, b, c, d) {
    const ccw = (p1, p2, p3) => (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
    return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
  }

  function distributeSlots(items, minY, maxY, minGap) {
    items.sort((a, b) => a.desiredY - b.desiredY);
    for (let i = 0; i < items.length; i++) {
      items[i].ly = clamp(items[i].desiredY, minY, maxY);
      if (i > 0 && items[i].ly < items[i - 1].ly + minGap) {
        items[i].ly = items[i - 1].ly + minGap;
      }
    }
    if (items.length && items[items.length - 1].ly > maxY) {
      let over = items[items.length - 1].ly - maxY;
      for (let i = items.length - 1; i >= 0; i--) {
        items[i].ly = Math.max(minY, items[i].ly - over);
        if (i > 0 && items[i - 1].ly > items[i].ly - minGap) {
          over = items[i - 1].ly - (items[i].ly - minGap);
        } else {
          over = 0;
        }
      }
    }
  }

  function updateOverviewCallouts() {
    if (mode !== 'overview' || !assetsReady) return;
    const W = innerWidth;
    const H = innerHeight;
    const portrait = isCompactOverview();

    if (!portrait) {
      calloutSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    }

    const items = [];
    const camPos = camera.position;
    const centerDist = camPos.distanceTo(orbitTarget);

    for (const z of zones) {
      const isGarden = z.id === 'courtyard';
      const anchor = V(isGarden ? 5.2 : -4.75, isGarden ? 1.35 : 2.55, z.z);
      const p3 = anchor.clone().project(camera);
      const c = callouts[z.id];
      if (p3.z > 1 || p3.z < -1) {
        c.el.style.opacity = '0';
        c.el.style.pointerEvents = 'none';
        c.svgGroup.style.display = 'none';
        continue;
      }
      c.el.style.opacity = '';
      c.el.style.pointerEvents = 'auto';
      c.svgGroup.style.display = '';

      const ax = (p3.x + 1) * 0.5 * W;
      const ay = (1 - p3.y) * 0.5 * H;
      const dist = camPos.distanceTo(anchor);
      // 背面环绕建筑外墙时，远侧房间锚点轻柔弱化（不遮蔽主体、悬停可立刻高亮）
      const occluded = !isGarden && camPos.x < -7.6 && dist > centerDist + 1.2
        || (isGarden && camPos.x < -9.5 && dist > centerDist + 4.5);

      c.el.classList.toggle('is-occluded', occluded);
      c.svgGroup.classList.toggle('is-occluded', occluded);

      items.push({
        id: z.id,
        c,
        ax,
        ay,
        w: Math.max(106, c.el.offsetWidth || 112),
        h: Math.max(38, c.el.offsetHeight || 42),
      });
    }

    if (portrait) {
      // 移动端：紧凑编号圆点直接落在建筑锚点上，做轻量防重叠排斥
      for (const it of items) {
        it.px = clamp(it.ax, 28, W - 28);
        it.py = clamp(it.ay, 215, H - 110);
      }
      for (let iter = 0; iter < 4; iter++) {
        for (let i = 0; i < items.length; i++) {
          for (let j = i + 1; j < items.length; j++) {
            const dx = items[j].px - items[i].px;
            const dy = items[j].py - items[i].py;
            const d = Math.hypot(dx, dy);
            if (d < 36) {
              const push = (36 - d) * 0.52;
              const nx = d > 0.1 ? dx / d : 0;
              const ny = d > 0.1 ? dy / d : 1;
              items[i].px = clamp(items[i].px - nx * push, 28, W - 28);
              items[i].py = clamp(items[i].py - ny * push, 215, H - 110);
              items[j].px = clamp(items[j].px + nx * push, 28, W - 28);
              items[j].py = clamp(items[j].py + ny * push, 215, H - 110);
            }
          }
        }
      }
      for (const it of items) {
        it.c.el.classList.remove('is-right-aligned');
        it.c.el.style.transform = `translate(${it.px.toFixed(1)}px, ${it.py.toFixed(1)}px) translate(-50%, -50%)`;
      }
      return;
    }

    // 桌面端：经典建筑剖面制图长引线 —— 统一向上引出至建筑上缘之外的纯净暖象牙留白带！
    // 按锚点屏幕 X 从左到右严格单调排布，确保：
    // 1) 文字全部落在建筑上方纯净浅底上，零树叶/深墙遮挡；
    // 2) 左界严格 >= 33% 绝不碰触左侧品牌叙事；右界严格留边；
    // 3) 5 条垂直+轻微斜折 1px 建筑标尺引线在任意环绕角度 100% 零交叉、零文字重叠！
    const byX = [...items].sort((a, b) => a.ax - b.ax);
    const bandLeft = Math.max(W * 0.34, 424);
    const bandRight = W - 40;
    const minColGap = 18;
    const topBandY = 128; // 顶栏下方纯净暖象牙留白带基准高度（位于建筑轮廓之上）

    // 水平防重叠分布：每个标签尽量贴近自己锚点的 X，再双向推开确保零碰撞
    for (const it of byX) {
      it.lx = clamp(it.ax - it.w * 0.5, bandLeft, bandRight - it.w);
    }
    for (let i = 1; i < byX.length; i++) {
      const prev = byX[i - 1];
      if (byX[i].lx < prev.lx + prev.w + minColGap) {
        byX[i].lx = prev.lx + prev.w + minColGap;
      }
    }
    if (byX.length && byX[byX.length - 1].lx + byX[byX.length - 1].w > bandRight) {
      let over = byX[byX.length - 1].lx + byX[byX.length - 1].w - bandRight;
      for (let i = byX.length - 1; i >= 0; i--) {
        byX[i].lx = Math.max(bandLeft, byX[i].lx - over);
        if (i > 0 && byX[i - 1].lx + byX[i - 1].w + minColGap > byX[i].lx) {
          over = byX[i - 1].lx + byX[i - 1].w + minColGap - byX[i].lx;
        } else {
          over = 0;
        }
      }
    }

    // 阶梯错落高度（按锚点真实前后景微调高低，避免任意斜折线穿过邻项水平底线）
    for (let i = 0; i < byX.length; i++) {
      const it = byX[i];
      const maxTopY = Math.min(234, it.ay - 48);
      // 奇数项略低 28px，若右侧紧邻项锚点更靠左则抬高 28px 让出折线通道
      const stepOffset = i % 2 === 1 ? 30 : 0;
      it.ly = clamp(topBandY + stepOffset, 118, Math.max(118, maxTopY));
    }

    for (let i = 0; i < byX.length; i++) {
      const it = byX[i];
      const anchorX = it.ax;
      const anchorY = it.ay;
      // 尽量从标签靠锚点一侧垂直引出，避免长斜线扫过相邻标签底线
      const stemX = clamp(anchorX, it.lx + 2, it.lx + it.w - 2);
      const lineEndX = Math.abs(stemX - it.lx) <= Math.abs(stemX - (it.lx + it.w)) ? it.lx + it.w : it.lx;

      it.c.el.classList.remove('is-right-aligned');
      it.c.el.style.transform = `translate(${it.lx.toFixed(1)}px, ${(it.ly - it.h + 4).toFixed(1)}px)`;
      it.c.dot.setAttribute('cx', anchorX.toFixed(1));
      it.c.dot.setAttribute('cy', anchorY.toFixed(1));
      it.c.ring.setAttribute('cx', anchorX.toFixed(1));
      it.c.ring.setAttribute('cy', anchorY.toFixed(1));

      const bendY = Math.min(anchorY - 14, it.ly + 16);
      const pts = Math.abs(anchorX - stemX) < 5
        ? `${anchorX.toFixed(1)},${anchorY.toFixed(1)} ${stemX.toFixed(1)},${it.ly.toFixed(1)} ${lineEndX.toFixed(1)},${it.ly.toFixed(1)}`
        : `${anchorX.toFixed(1)},${anchorY.toFixed(1)} ${anchorX.toFixed(1)},${Math.max(it.ly + 12, bendY).toFixed(1)} ${stemX.toFixed(1)},${it.ly.toFixed(1)} ${lineEndX.toFixed(1)},${it.ly.toFixed(1)}`;
      it.c.poly.setAttribute('points', pts);
      it.c.lastPts = [
        { x: anchorX, y: anchorY },
        { x: stemX, y: it.ly },
        { x: lineEndX, y: it.ly },
      ];
    }
  }

  /* ==================== 8. 底部唯一导航：六节点暖润灵动岛（单容器形变） ==================== */
  const ISLAND_NODES = [
    {
      id: 'corridor',
      label: 'Corridor',
      shortLabel: '长廊',
      zh: '长廊',
      doorImg: 'assets/doors/lab.jpg',
      shortPreview: '地中海暖白拱廊，连接五个主题空间',
    },
    ...zones.map(z => ({ ...z, shortLabel: z.label })),
  ];

  const islandEl = $('#island');
  const islandCompact = $('#islandCompact');
  const islandList = $('#islandList');
  let islandExpanded = false;
  let islandCloseTimer = 0;

  for (const node of ISLAND_NODES) {
    // 静默态：六个小点 + 极简短文字标签
    const pill = document.createElement('span');
    pill.className = 'island-pill-node';
    pill.dataset.node = node.id;
    pill.innerHTML = `<i class="island-pill-dot" aria-hidden="true"></i><span class="island-pill-txt">${node.shortLabel}</span>`;
    islandCompact.append(pill);

    // 展开态：英文名 + 中文副名 + 悬停内联单条微预览
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'island-item';
    item.dataset.node = node.id;
    item.dataset.room = node.id;
    item.setAttribute('role', 'listitem');
    item.innerHTML = `<span class="island-item-en">${node.label}</span><span class="island-item-zh">${node.zh}</span>`;
    item.addEventListener('pointerenter', () => showIslandPreview(node));
    item.addEventListener('focus', () => { expandIsland(); showIslandPreview(node); });
    item.addEventListener('click', () => {
      collapseIsland(true);
      if (node.id === 'corridor') {
        if (mode === 'room' || mode === 'explore') leaveRoom(0);
        else if (mode === 'overview') enterCorridorFromOverview();
        else {
          corridorManualHold = false;
          corridorTargetYaw = corridorTargetPitch = 0;
          recenteringLook = true;
        }
      } else {
        enterRoom(node.id);
      }
    });
    islandList.append(item);
  }

  function showIslandPreview(node) {
    if (!islandExpanded) return;
    $('#islandPreviewImg').src = node.doorImg;
    $('#islandPreviewTitle').textContent = `${node.label} · ${node.zh}`;
    $('#islandPreviewDesc').textContent = node.shortPreview;
    islandEl.classList.add('has-preview');
  }

  function hideIslandPreview() {
    islandEl.classList.remove('has-preview');
  }

  function expandIsland() {
    clearTimeout(islandCloseTimer);
    if (islandExpanded || islandEl.hidden) return;
    islandExpanded = true;
    islandEl.classList.add('is-expanded');
    islandCompact.setAttribute('aria-expanded', 'true');
  }

  function collapseIsland(immediate = false) {
    clearTimeout(islandCloseTimer);
    const doClose = () => {
      islandExpanded = false;
      islandEl.classList.remove('is-expanded', 'has-preview');
      islandCompact.setAttribute('aria-expanded', 'false');
    };
    if (immediate) doClose();
    else islandCloseTimer = setTimeout(doClose, 260);
  }

  islandEl.addEventListener('pointerenter', e => {
    if (e.pointerType === 'mouse') expandIsland();
  });
  islandEl.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse') {
      hideIslandPreview();
      collapseIsland(false);
    }
  });
  islandCompact.addEventListener('click', e => {
    e.stopPropagation();
    if (islandExpanded) collapseIsland(true);
    else expandIsland();
  });
  islandCompact.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (islandExpanded) collapseIsland(true);
      else expandIsland();
    }
  });
  islandEl.addEventListener('focusin', () => expandIsland());
  islandEl.addEventListener('focusout', () => {
    islandCloseTimer = setTimeout(() => {
      if (!islandEl.contains(document.activeElement) && !islandEl.matches(':hover')) collapseIsland(true);
    }, 180);
  });
  // 灵动岛区域绝不劫持画布滚轮穿行
  islandEl.addEventListener('wheel', e => {
    e.preventDefault();
    handleWheelScroll(e.deltaY * (e.deltaMode === 1 ? 16 : 1));
  }, { passive: false });
  document.addEventListener('pointerdown', e => {
    if (islandExpanded && !islandEl.contains(e.target)) collapseIsland(true);
  });

  function currentZoneObj() {
    if (mode === 'overview') return null;
    if (room) return room.station;
    return nearestZone(curvePoint(p).z);
  }

  function currentIslandNodeId() {
    if (mode === 'overview') return null;
    if ((mode === 'room' || mode === 'explore') && room) return room.station.id;
    return 'corridor';
  }

  function updateIslandState() {
    const activeId = currentIslandNodeId();
    islandCompact.querySelectorAll('.island-pill-node').forEach(el => {
      el.classList.toggle('is-active', el.dataset.node === activeId);
    });
    islandList.querySelectorAll('.island-item').forEach(btn => {
      const active = btn.dataset.node === activeId;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'location');
      else btn.removeAttribute('aria-current');
    });
  }

  /* ==================== 9. 实体门 82° 充分展开与贴近动作提示 ==================== */
  const doorActionEl = $('#doorAction');
  function hideDoorAction() {
    activeDoorCue = null;
    doorActionEl.hidden = true;
  }
  doorActionEl.addEventListener('click', () => {
    if (activeDoorCue) enterRoom(activeDoorCue.id);
  });

  function updateDoors(dt) {
    const isGuided = mode === 'guided' && !transition;
    const isOverview = mode === 'overview';
    let bestDoor = null;
    let bestScore = Infinity;

    for (const seg of pool) {
      for (const door of seg.doors) {
        const d = door.userData;
        const worldZ = d.stationZ + seg.group.position.z;
        const ahead = pos.z - worldZ;
        let targetAngle = 0;

        if (isOverview) {
          // 全景建筑模型状态下：五扇艺术拱门保持轻巧微开 28°，既展示门面艺术又露出室内通透空间
          targetAngle = d.openSign * Math.PI * 0.16;
        } else if (isGuided) {
          // 滞回防抖：接近进入 [1.0, 8.2] 区间充分展开至约 82°（Math.PI * 0.455），离开后平稳收回
          if (!d.isOpen && ahead >= 1.2 && ahead <= 7.8) d.isOpen = true;
          else if (d.isOpen && (ahead < 0.35 || ahead > 8.8)) d.isOpen = false;

          if (d.isOpen) {
            const ramp = clamp((8.2 - ahead) / 2.2, 0.35, 1) * clamp((ahead - 0.3) / 1.4, 0.35, 1);
            targetAngle = d.openSign * (0.455 * Math.PI) * ramp;
            if (Math.abs(d.angle) > 0.72 && Math.abs(ahead - 4.2) < bestScore) {
              bestScore = Math.abs(ahead - 4.2);
              bestDoor = { door, worldZ, zone: zones.find(z => z.id === d.doorId) };
            }
          }
        } else if (mode === 'room' || mode === 'explore') {
          targetAngle = d.openSign * Math.PI * 0.94;
        }

        door.visible = !((mode === 'room' || mode === 'explore') && room && d.doorId === room.station.id && !transition && !exploreCtrl.nearExit);
        d.angle = reduced ? targetAngle : lerp(d.angle, targetAngle, 1 - Math.exp(-dt * 6.8));
        door.rotation.y = d.baseYaw + d.angle;
        door.updateMatrixWorld(true);
      }
    }

    // 靠近且门充分展开时，在门侧外下缘温和展示单一轻量动作提示（绝不遮挡门画主角，也不重复堆叠房间名）
    if (bestDoor && isGuided && !islandExpanded) {
      const anchor = V(bestDoor.zone.side * 1.62, 0.88, bestDoor.worldZ + 0.72);
      const prj = anchor.project(camera);
      if (prj.z > -1 && prj.z < 1 && Math.abs(prj.x) < 0.88) {
        activeDoorCue = bestDoor.zone;
        const lbl = $('#doorActionLabel');
        if (lbl) lbl.textContent = `${bestDoor.zone.label} · ${bestDoor.zone.zh}`;
        doorActionEl.setAttribute('aria-label', `进入 ${bestDoor.zone.label} ${bestDoor.zone.zh}`);
        doorActionEl.hidden = false;
        const sx = clamp((prj.x + 1) * 0.5 * innerWidth, 100, innerWidth - 100);
        const sy = clamp((1 - prj.y) * 0.5 * innerHeight, 96, innerHeight - 110);
        doorActionEl.style.left = `${sx.toFixed(1)}px`;
        doorActionEl.style.top = `${sy.toFixed(1)}px`;
      } else {
        hideDoorAction();
      }
    } else {
      hideDoorAction();
    }
  }

  /* ==================== 10. 房间稳定 Hover Preview、差异化 Object Detail 与页内 iframe Demo ==================== */
  const objectTagEl = $('#objectTag');
  const objectDetailEl = $('#objectDetail');
  const objectDetailBody = $('#objectDetailBody');
  const objectDetailKind = $('#objectDetailKind');
  const demoOverlay = $('#demoOverlay');
  const demoFrame = $('#demoFrame');
  const readerOverlay = $('#readerOverlay');
  const readerSidebar = $('#readerSidebar');
  const readerArticle = $('#readerArticle');
  const readerProgress = $('#readerProgress');

  let hoveredExhibitObj = null;
  let pendingHoverId = null;
  let pendingHoverObj = null;
  let pendingHoverPos = { x: 0, y: 0 };
  let hoverShowTimer = 0;
  let hoverHideTimer = 0;
  let pointerOnPreview = false;

  let activeObjectDetailId = null;
  let objectDetailSuspended = false;
  let preFocusSnapshot = null;
  let activeDemoId = null;
  let demoReturnTo = 'space'; // 'space' | 'detail' | 'reader'
  let readerReturnTo = 'space'; // 'space' | 'detail'
  let readerRenderSeq = 0;

  function isOverlayBlocking3D() {
    return !demoOverlay.hidden || !readerOverlay.hidden || !objectDetailEl.hidden;
  }

  function captureSpaceSnapshot() {
    return {
      mode,
      camState,
      pos: pos.clone(),
      look: look.clone(),
      fov: camera.fov,
      offset: viewOffsetWeight,
      room,
      corridorLookYaw,
      corridorLookPitch,
    };
  }

  function restoreSpaceSnapshot(snap, instant = false) {
    if (!snap) return;
    setModeUI(snap.mode, snap.room?.station || null);
    room = snap.room;
    corridorLookYaw = corridorTargetYaw = snap.corridorLookYaw;
    corridorLookPitch = corridorTargetPitch = snap.corridorLookPitch;
    exploreCtrl.clearInput();

    const targetOffset = snap.offset ?? (snap.mode === 'overview' && innerWidth >= 780 ? 1 : 0);
    if (instant || (pos.distanceTo(snap.pos) < 0.04 && look.distanceTo(snap.look) < 0.04)) {
      pos.copy(snap.pos);
      look.copy(snap.look);
      camera.fov = snap.fov;
      applyCameraViewOffset(targetOffset);
      camera.updateProjectionMatrix();
      camera.lookAt(look);
      camState = snap.camState || (snap.mode === 'explore' ? 'ExploreRoom' : snap.mode === 'room' ? 'GuidedRoom' : snap.mode === 'overview' ? 'Overview' : 'GuidedCorridor');
    } else {
      startTransition({
        duration: 0.42,
        stateDuring: 'ObjectFocus',
        fromPos: pos,
        midPos: pos.clone().lerp(snap.pos, 0.5),
        toPos: snap.pos,
        fromLook: look,
        toLook: snap.look,
        fromFov: camera.fov,
        toFov: snap.fov,
        fromOffset: viewOffsetWeight,
        toOffset: targetOffset,
        onDone: () => {
          camState = snap.camState || (snap.mode === 'explore' ? 'ExploreRoom' : snap.mode === 'room' ? 'GuidedRoom' : snap.mode === 'overview' ? 'Overview' : 'GuidedCorridor');
        },
      });
    }
  }

  function renderObjectTagNow(exhibitId, exhibitObj, clientX, clientY) {
    const info = exhibitMeta[exhibitId];
    if (!info || isOverlayBlocking3D()) return hideObjectTag(true);
    hoveredExhibit = exhibitId;
    hoveredExhibitObj = exhibitObj || hoveredExhibitObj;
    $('#objectTagCategory').textContent = info.category;
    const statusEl = $('#objectTagStatus');
    if (statusEl) statusEl.textContent = info.status || '';
    $('#objectTagTitle').textContent = info.title;
    $('#objectTagDesc').textContent = info.desc;
    $('#objectTagBtn').textContent = info.action;
    objectTagEl.hidden = false;

    const cardW = 286;
    const cardH = 148;
    const px = clientX + 18 + cardW > innerWidth - 16
      ? Math.max(16, clientX - cardW - 18)
      : Math.max(16, clientX + 18);
    const py = clamp(clientY - 24, 72, Math.max(72, innerHeight - cardH - 86));
    objectTagEl.style.left = `${px.toFixed(0)}px`;
    objectTagEl.style.top = `${py.toFixed(0)}px`;
  }

  function scheduleObjectTag(exhibitId, exhibitObj, clientX, clientY) {
    clearTimeout(hoverHideTimer);
    if (!exhibitMeta[exhibitId] || isOverlayBlocking3D()) {
      hideObjectTag(true);
      return;
    }
    pendingHoverPos = { x: clientX, y: clientY };
    pendingHoverObj = exhibitObj;
    if (hoveredExhibit === exhibitId && !objectTagEl.hidden) {
      hoveredExhibitObj = exhibitObj;
      return;
    }
    if (pendingHoverId === exhibitId) return;
    clearTimeout(hoverShowTimer);
    pendingHoverId = exhibitId;
    hoverShowTimer = setTimeout(() => {
      if (pendingHoverId === exhibitId && !isOverlayBlocking3D() && (mode === 'room' || mode === 'explore') && !transition) {
        renderObjectTagNow(exhibitId, pendingHoverObj, pendingHoverPos.x, pendingHoverPos.y);
      }
    }, 200);
  }

  function hideObjectTag(immediate = false) {
    clearTimeout(hoverShowTimer);
    pendingHoverId = null;
    if (immediate) {
      clearTimeout(hoverHideTimer);
      hoveredExhibit = null;
      hoveredExhibitObj = null;
      pointerOnPreview = false;
      objectTagEl.hidden = true;
      return;
    }
    if (pointerOnPreview || objectTagEl.hidden) return;
    clearTimeout(hoverHideTimer);
    hoverHideTimer = setTimeout(() => {
      if (!pointerOnPreview) {
        hoveredExhibit = null;
        hoveredExhibitObj = null;
        objectTagEl.hidden = true;
      }
    }, 150);
  }

  objectTagEl.addEventListener('pointerenter', () => {
    pointerOnPreview = true;
    clearTimeout(hoverHideTimer);
  });
  objectTagEl.addEventListener('pointerleave', () => {
    pointerOnPreview = false;
    hideObjectTag(false);
  });
  $('#objectTagBtn').addEventListener('click', e => {
    e.stopPropagation();
    const id = hoveredExhibit;
    const obj = hoveredExhibitObj;
    hideObjectTag(true);
    if (id) openObjectDetail(obj || id);
  });

  function makeDetailBtn(label, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    b.onclick = onClick;
    return b;
  }

  function makeDetailLink(label, href, cls) {
    const a = document.createElement('a');
    a.className = cls;
    a.href = href;
    a.target = href.startsWith('http') ? '_blank' : '_self';
    a.rel = 'noopener';
    a.textContent = label;
    return a;
  }

  function renderObjectDetailContent(exhibitId) {
    const info = exhibitMeta[exhibitId];
    if (!info) return;
    objectDetailEl.className = `object-detail kind-${info.kind}`;
    objectDetailKind.textContent = info.category;
    objectDetailBody.replaceChildren();

    const kind = info.kind;
    if (kind === 'project') {
      const proj = DATA.projects.find(p => p.id === info.itemId);
      if (!proj) return;
      const isEnTitle = /^[A-Za-z0-9\s.-]+$/.test(proj.title);
      objectDetailBody.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill is-warm">${proj.status}</span>
          <span>${proj.platform}</span>
          <span>·</span>
          <span>${proj.date}</span>
        </div>
        <h3 class="od-title${isEnTitle ? ' is-serif' : ''}">${proj.title}</h3>
        <p class="od-sub">${proj.subtitle}</p>
        ${proj.cover ? `<img class="od-cover" src="${proj.cover}" alt="${proj.title}">` : ''}
        <div class="od-callout"><strong>核心产品判断：</strong>${proj.keyJudgment}</div>
        <div class="od-mini-grid">
          <div class="od-mini-item"><h5>${proj.sections[0].heading}</h5><p>${proj.sections[0].body}</p></div>
          <div class="od-mini-item"><h5>${proj.sections[3].heading}</h5><p>${proj.sections[3].body}</p></div>
          <div class="od-mini-item"><h5>${proj.sections[9].heading}</h5><p>${proj.sections[9].body}</p></div>
        </div>
      `;
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      actions.append(makeDetailBtn('阅读完整 11 维案例', 'article-link-btn', () => {
        openReader({ scope: 'work', itemId: proj.id, fromDetail: true });
      }));
      for (const lk of proj.links || []) {
        if (lk.external && lk.url) {
          actions.append(makeDetailLink(lk.label, lk.url, 'article-link-btn is-secondary'));
        } else if (lk.action === 'openDemo' && lk.demoId) {
          actions.append(makeDetailBtn(lk.label, 'article-link-btn is-secondary', () => {
            openDemoExperience(lk.demoId, 'detail');
          }));
        }
      }
      objectDetailBody.append(actions);
    } else if (kind === 'experiment') {
      const exp = DATA.experiments.find(e => e.id === info.itemId);
      if (!exp) return;
      objectDetailBody.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill ${exp.status === '进行中' ? 'is-warm' : ''}">${exp.status}</span>
          <span>Lab 实验原型</span>
          <span>·</span>
          <span>${exp.date}</span>
        </div>
        <h3 class="od-title">${exp.title}</h3>
        <p class="od-sub">${exp.subtitle}</p>
        <div class="od-callout"><strong>核心验证假设：</strong>${exp.flow.hypothesis}</div>
        <div class="od-mini-grid">
          <div class="od-mini-item"><h5>想解决的问题</h5><p>${exp.flow.problem}</p></div>
          <div class="od-mini-item"><h5>AI 角色定位</h5><p>${exp.flow.aiRole}</p></div>
          <div class="od-mini-item"><h5>阶段复盘与发现</h5><p>${exp.flow.learning}</p></div>
        </div>
      `;
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      if (exp.demoId) {
        actions.append(makeDetailBtn('体验在线交互 Demo', 'article-link-btn', () => {
          openDemoExperience(exp.demoId, 'detail');
        }));
      }
      actions.append(makeDetailBtn('阅读完整实验记录', 'article-link-btn is-secondary', () => {
        openReader({ scope: 'lab', itemId: exp.id, fromDetail: true });
      }));
      objectDetailBody.append(actions);
    } else if (kind === 'thought') {
      const list = DATA.thoughts.filter(t => !info.thoughtCategory || t.category === info.thoughtCategory);
      objectDetailBody.innerHTML = `
        <h3 class="od-title">${info.title}</h3>
        <p class="od-sub">${info.desc}</p>
      `;
      const grid = document.createElement('div');
      grid.className = 'od-mini-grid';
      for (const th of list) {
        const card = document.createElement('div');
        card.className = 'od-mini-item';
        card.innerHTML = `
          <h5>${th.tag} · ${th.date}</h5>
          <p style="font-weight:600;color:var(--ink);margin-bottom:6px;">${th.question}</p>
          <p>${th.view}</p>
        `;
        grid.append(card);
      }
      objectDetailBody.append(grid);
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      actions.append(makeDetailBtn('阅读全部思考庭院笔记', 'article-link-btn', () => {
        openReader({ scope: 'courtyard', itemId: info.itemId, fromDetail: true });
      }));
      objectDetailBody.append(actions);
    } else if (kind === 'notes') {
      const list = DATA.notes.filter(n => !info.noteGroup || n.group === info.noteGroup);
      objectDetailBody.innerHTML = `
        <h3 class="od-title">${info.title}</h3>
        <p class="od-sub">${info.desc}</p>
      `;
      for (const nt of list) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'od-list-btn';
        btn.innerHTML = `<strong>${nt.title}</strong><span>${nt.readTime} · ${nt.date} — ${nt.summary.slice(0, 44)}…</span>`;
        btn.onclick = () => openReader({ scope: 'notes', itemId: nt.id, fromDetail: true });
        objectDetailBody.append(btn);
      }
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      actions.append(makeDetailBtn('打开全部 AI 与产品笔记', 'article-link-btn', () => {
        openReader({ scope: 'notes', itemId: info.itemId, fromDetail: true });
      }));
      objectDetailBody.append(actions);
    } else if (kind === 'about') {
      const ab = DATA.about;
      const startIdx = clamp(info.focusDim ?? 0, 0, Math.max(0, ab.dimensions.length - 2));
      const picked = ab.dimensions.slice(startIdx, startIdx + 2);
      objectDetailBody.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill">${ab.role}</span>
        </div>
        <h3 class="od-title is-serif">${ab.title}</h3>
        <p class="od-sub">${ab.summary}</p>
      `;
      const grid = document.createElement('div');
      grid.className = 'od-mini-grid';
      for (const dim of picked) {
        const item = document.createElement('div');
        item.className = 'od-mini-item';
        item.innerHTML = `<h5>${dim.heading}</h5><p>${dim.body}</p>`;
        grid.append(item);
      }
      objectDetailBody.append(grid);
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      actions.append(makeDetailBtn('阅读完整关于我', 'article-link-btn', () => {
        openReader({ scope: 'about', itemId: ab.id, fromDetail: true });
      }));
      for (const ct of ab.contact.slice(0, 2)) {
        actions.append(makeDetailLink(ct.label, ct.href, 'article-link-btn is-secondary'));
      }
      objectDetailBody.append(actions);
    }
  }

  function openObjectDetail(exhibitObjOrId) {
    const isId = typeof exhibitObjOrId === 'string';
    const id = isId ? exhibitObjOrId : exhibitObjOrId?.userData?.exhibitId;
    const info = exhibitMeta[id];
    if (!info) return;

    const exhibitObj = isId
      ? activeExhibitPicks.find(o => o.userData.exhibitId === id) || null
      : exhibitObjOrId;

    hideObjectTag(true);
    collapseIsland(true);
    keys.clear();
    exploreCtrl.clearInput();

    if (!preFocusSnapshot) {
      preFocusSnapshot = captureSpaceSnapshot();
    }
    activeObjectDetailId = id;
    objectDetailSuspended = false;
    renderObjectDetailContent(id);
    objectDetailEl.hidden = false;
    document.body.classList.add('detail-open');
    objectDetailBody.scrollTop = 0;

    if (exhibitObj && (mode === 'room' || mode === 'explore')) {
      const targetCenter = exhibitObj.getWorldPosition(V(0, 0, 0));
      const basePos = preFocusSnapshot.pos;
      const focusPos = basePos.clone().lerp(targetCenter, 0.30);
      focusPos.y = lerp(basePos.y, targetCenter.y, 0.24);
      startTransition({
        duration: 0.42,
        stateDuring: 'ObjectFocus',
        fromPos: pos,
        midPos: pos.clone().lerp(focusPos, 0.55),
        toPos: focusPos,
        fromLook: look,
        toLook: targetCenter,
        fromFov: camera.fov,
        toFov: Math.max(42, preFocusSnapshot.fov - 6),
        onDone: () => {
          camState = 'ObjectFocus';
        },
      });
    } else {
      camState = 'ObjectFocus';
    }
  }

  function closeObjectDetail(instant = false) {
    if (objectDetailEl.hidden && !objectDetailSuspended) return;
    objectDetailEl.hidden = true;
    objectDetailSuspended = false;
    activeObjectDetailId = null;
    document.body.classList.remove('detail-open');
    if (readerOverlay.hidden && demoOverlay.hidden) {
      const snap = preFocusSnapshot;
      preFocusSnapshot = null;
      if (snap) restoreSpaceSnapshot(snap, instant);
      clearUrlHashIfManaged();
      canvas.focus({ preventScroll: true });
    }
  }

  $('#objectDetailClose').onclick = () => closeObjectDetail(false);

  // 页内大尺寸独立 iframe Demo 体验层（不刷新主站、隔离底层 3D 滚动/按键、支持 Esc 退回原位）
  function openDemoExperience(demoId, returnTo = null) {
    const exp = DATA.experiments.find(e => e.demoId === demoId || e.id === demoId);
    if (!exp || !exp.demoUrl) return;
    hideObjectTag(true);
    hideDoorAction();
    collapseIsland(true);
    keys.clear();
    exploreCtrl.clearInput();

    if (!preFocusSnapshot && !preReadSnapshot && mode !== 'reading') {
      preFocusSnapshot = captureSpaceSnapshot();
    }

    if (returnTo) {
      demoReturnTo = returnTo;
    } else if (!readerOverlay.hidden) {
      demoReturnTo = 'reader';
    } else if (!objectDetailEl.hidden) {
      demoReturnTo = 'detail';
    } else {
      demoReturnTo = 'space';
    }

    if (demoReturnTo === 'detail' && !objectDetailEl.hidden) {
      objectDetailEl.hidden = true;
      objectDetailSuspended = true;
    }

    activeDemoId = exp.demoId || exp.id;
    $('#demoOverlayTitle').textContent = `${exp.title} — ${exp.subtitle}`;
    $('#demoOpenNew').href = exp.demoUrl;
    demoFrame.src = `${exp.demoUrl}?embed=1`;
    demoOverlay.hidden = false;
    document.body.classList.add('demo-open');
    camState = 'DemoExperience';
    syncUrlHash('demo', activeDemoId);
  }

  function closeDemoExperience(instant = false) {
    if (demoOverlay.hidden) return;
    demoOverlay.hidden = true;
    demoFrame.src = 'about:blank';
    activeDemoId = null;
    document.body.classList.remove('demo-open');

    if (demoReturnTo === 'reader' && !readerOverlay.hidden) {
      camState = 'ContentReader';
      readerArticle.focus({ preventScroll: true });
      return;
    }
    if (demoReturnTo === 'detail' && objectDetailSuspended && activeObjectDetailId) {
      objectDetailSuspended = false;
      objectDetailEl.hidden = false;
      camState = 'ObjectFocus';
      return;
    }
    const snap = preFocusSnapshot;
    preFocusSnapshot = null;
    if (snap) restoreSpaceSnapshot(snap, instant);
    clearUrlHashIfManaged();
    canvas.focus({ preventScroll: true });
  }

  $('#demoClose').onclick = () => closeDemoExperience(false);
  $('#demoBackdrop').onclick = () => closeDemoExperience(false);
  window.addEventListener('message', e => {
    if (e.data && e.data.type === 'rizet-demo-close') {
      closeDemoExperience(false);
    }
  });

  /* ==================== 11. 独立长文按需加载、宽适出版物阅读器与 URL Hash 路由 ==================== */
  const articleLoadPromises = {};
  function loadArticleBlocks(item) {
    if (Array.isArray(item.blocks)) return Promise.resolve(item.blocks);
    const cached = window.RIZET_ARTICLES?.[item.id];
    if (Array.isArray(cached)) return Promise.resolve(cached);
    if (!item.articleFile) return Promise.resolve([]);
    if (!articleLoadPromises[item.id]) {
      articleLoadPromises[item.id] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = item.articleFile;
        s.onload = () => resolve(window.RIZET_ARTICLES?.[item.id] || []);
        s.onerror = () => reject(new Error(`加载文章文件失败: ${item.articleFile}`));
        document.head.append(s);
      });
    }
    return articleLoadPromises[item.id];
  }

  let managedHashActive = false;
  function syncUrlHash(kind, id) {
    const next = kind === 'about' ? '#about' : `#${kind}/${id}`;
    if (location.hash !== next) {
      try {
        history.replaceState(null, '', next);
        managedHashActive = true;
      } catch {}
    }
  }
  function clearUrlHashIfManaged() {
    if (!managedHashActive && !location.hash) return;
    if (location.hash) {
      try {
        history.replaceState(null, '', location.pathname + location.search);
      } catch {}
    }
    managedHashActive = false;
  }

  readerArticle.addEventListener('scroll', () => {
    const maxScroll = readerArticle.scrollHeight - readerArticle.clientHeight;
    const ratio = maxScroll > 4 ? clamp(readerArticle.scrollTop / maxScroll, 0, 1) : 1;
    readerProgress.style.width = `${(ratio * 100).toFixed(1)}%`;
  });

  function findItemById(id) {
    const all = [
      ...DATA.projects,
      ...DATA.experiments,
      ...DATA.notes,
      ...DATA.thoughts,
      DATA.about,
    ];
    return all.find(x => x.id === id) || null;
  }

  function openReader({ scope = 'all', itemId = null, fromDetail = false } = {}) {
    if (fromDetail && !objectDetailEl.hidden) {
      objectDetailEl.hidden = true;
      objectDetailSuspended = true;
      readerReturnTo = 'detail';
    } else if (!objectDetailSuspended) {
      readerReturnTo = 'space';
    }

    if (!preReadSnapshot) {
      preReadSnapshot = preFocusSnapshot || captureSpaceSnapshot();
    }
    keys.clear();
    exploreCtrl.clearInput();
    vel.set(0, 0, 0);
    hideObjectTag(true);
    hideDoorAction();
    collapseIsland(true);

    document.body.classList.add('reader-open');
    mode = 'reading';
    camState = 'ContentReader';
    document.body.dataset.mode = 'reading';
    readerOverlay.hidden = false;

    const roomObj = zones.find(z => z.id === scope);
    $('#readerRoomEn').textContent = roomObj ? roomObj.label : 'Index';
    $('#readerRoomZh').textContent = roomObj ? roomObj.zh : '全站内容目录';

    buildReaderSidebar(scope, itemId);
    const defaultId = itemId || pickDefaultItem(scope);
    renderReaderItem(defaultId, scope);
    readerArticle.focus({ preventScroll: true });
  }

  function pickDefaultItem(scope) {
    if (scope === 'lab') return DATA.experiments[0].id;
    if (scope === 'work') return DATA.projects[0].id;
    if (scope === 'courtyard') return DATA.thoughts[0].id;
    if (scope === 'notes') return DATA.notes[0].id;
    if (scope === 'about') return DATA.about.id;
    return DATA.projects[0].id;
  }

  function buildReaderSidebar(scope, activeId) {
    readerSidebar.replaceChildren();
    const groups = [];

    if (scope === 'all' || scope === 'work') {
      groups.push({ title: 'Work · 产品实践', items: DATA.projects.map(x => ({ id: x.id, title: x.title, meta: `${x.status} · ${x.date}` })) });
    }
    if (scope === 'all' || scope === 'lab') {
      groups.push({ title: 'Lab · 实验工坊', items: DATA.experiments.map(x => ({ id: x.id, title: x.title, meta: `${x.status} · 在线 Demo` })) });
    }
    if (scope === 'all' || scope === 'notes') {
      groups.push({ title: 'Essays · 深度文章', items: DATA.notes.filter(n => n.group === 'essays').map(x => ({ id: x.id, title: x.title, meta: `${x.date} · ${x.readTime}` })) });
      groups.push({ title: 'Product Notes · 拆解与测评', items: DATA.notes.filter(n => n.group === 'product-notes').map(x => ({ id: x.id, title: x.title, meta: `${x.readTime} · ${x.date}` })) });
      groups.push({ title: 'Research · 研究记录', items: DATA.notes.filter(n => n.group === 'research').map(x => ({ id: x.id, title: x.title, meta: x.date })) });
    }
    if (scope === 'all' || scope === 'courtyard') {
      groups.push({ title: 'Garden · 思考庭院', items: DATA.thoughts.map(x => ({ id: x.id, title: x.question.slice(0, 18) + '…', meta: `${x.categoryLabel.split(' · ')[0]} · ${x.tag}` })) });
    }
    if (scope === 'all' || scope === 'about') {
      groups.push({ title: 'About · 关于我', items: [{ id: DATA.about.id, title: 'rizet ngan. 个人介绍', meta: 'AI 产品经理' }] });
    }

    for (const grp of groups) {
      const sec = document.createElement('div');
      const h = document.createElement('h4');
      h.className = 'sidebar-group-title';
      h.textContent = grp.title;
      const list = document.createElement('div');
      list.className = 'sidebar-list';

      for (const it of grp.items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sidebar-item';
        btn.dataset.itemId = it.id;
        btn.innerHTML = `<span class="sidebar-item-title">${it.title}</span><span class="sidebar-item-meta">${it.meta}</span>`;
        btn.onclick = () => renderReaderItem(it.id, scope);
        list.append(btn);
      }
      sec.append(h, list);
      readerSidebar.append(sec);
    }
    highlightSidebar(activeId || pickDefaultItem(scope));
  }

  function highlightSidebar(id) {
    readerSidebar.querySelectorAll('.sidebar-item').forEach(el => {
      el.classList.toggle('is-active', el.dataset.itemId === id);
    });
  }

  function appendArticleBlocks(parent, blocks) {
    for (const blk of blocks || []) {
      if (blk.type === 'h3') {
        const h3 = document.createElement('h3');
        h3.className = 'article-h3';
        h3.textContent = blk.text;
        parent.append(h3);
      } else if (blk.type === 'quote') {
        const q = document.createElement('blockquote');
        q.className = 'article-quote';
        q.textContent = blk.text;
        parent.append(q);
      } else if (blk.type === 'list' && Array.isArray(blk.items)) {
        const ul = document.createElement('ul');
        ul.className = 'article-list';
        for (const line of blk.items) {
          const li = document.createElement('li');
          li.textContent = line;
          ul.append(li);
        }
        parent.append(ul);
      } else {
        const pEl = document.createElement('p');
        pEl.className = 'article-p';
        pEl.textContent = blk.text;
        parent.append(pEl);
      }
    }
  }

  function renderReaderItem(id, scope) {
    const item = findItemById(id);
    if (!item) return;
    const token = ++readerRenderSeq;
    highlightSidebar(id);
    readerArticle.scrollTop = 0;
    readerProgress.style.width = '0%';

    // 同步可分享的 URL Hash（支持直达阅读）
    if (item.type === 'project') syncUrlHash('project', item.id);
    else if (item.type === 'experiment') syncUrlHash('experiment', item.id);
    else if (item.type === 'essay' || item.type === 'research') syncUrlHash('article', item.id);
    else if (item.type === 'product-breakdown' || item.type === 'product-review') syncUrlHash('note', item.id);
    else if (item.type === 'thought') syncUrlHash('thought', item.id);
    else if (item.type === 'about') syncUrlHash('about', item.id);

    const inner = document.createElement('div');
    inner.className = 'article-inner';

    if (item.type === 'project') {
      const isEnTitle = /^[A-Za-z0-9\s.-]+$/.test(item.title);
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill is-warm">${item.status}</span>
          <span>${item.platform}</span>
          <span>·</span>
          <span>${item.role}</span>
          <span>·</span>
          <span>${item.date}</span>
        </div>
        <h2 id="readerTitle" class="article-title${isEnTitle ? '' : ' is-zh-heavy'}">${item.title}</h2>
        <p class="article-lead">${item.subtitle}</p>
        ${item.cover ? `<img class="article-cover" src="${item.cover}" alt="${item.title}">` : ''}
        <blockquote class="article-quote"><strong>核心产品判断：</strong>${item.keyJudgment}</blockquote>
      `;
      const grid = document.createElement('div');
      grid.className = 'struct-grid';
      for (const sec of item.sections) {
        const c = document.createElement('section');
        c.className = 'struct-card';
        c.innerHTML = `<h4>${sec.heading}</h4><p>${sec.body}</p>`;
        grid.append(c);
      }
      inner.append(grid);
      appendItemLinks(inner, item.links);
    } else if (item.type === 'experiment') {
      const f = item.flow;
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill ${item.status === '进行中' ? 'is-warm' : ''}">${item.status}</span>
          <span>Lab 实验工坊</span>
          <span>·</span>
          <span>${item.date}</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">${item.title}</h2>
        <p class="article-lead">${item.subtitle}</p>
      `;

      // 独立大尺寸 Demo 启动条（支持页内 iframe 沉浸体验 + 新窗口独立访问）
      const launchRow = document.createElement('div');
      launchRow.className = 'article-actions';
      launchRow.style.marginTop = '0';
      launchRow.style.marginBottom = '22px';
      if (item.demoId) {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'article-link-btn';
        openBtn.textContent = '打开大尺寸独立 Demo 体验';
        openBtn.onclick = () => openDemoExperience(item.demoId, 'reader');
        launchRow.append(openBtn);
      }
      if (item.demoUrl) {
        const newTab = document.createElement('a');
        newTab.className = 'article-link-btn is-secondary';
        newTab.href = item.demoUrl;
        newTab.target = '_blank';
        newTab.rel = 'noopener';
        newTab.textContent = '新窗口打开独立页 ↗';
        launchRow.append(newTab);
      }
      inner.append(launchRow);

      // 6 维标准实验结构（Problem / Hypothesis / AI Role / Prototype / Evaluation / Learning）
      const grid = document.createElement('div');
      grid.className = 'struct-grid';
      for (const [k, v] of [
        ['1 · 问题（Problem）', f.problem],
        ['2 · 假设（Hypothesis）', f.hypothesis],
        ['3 · AI 角色定位（AI Role）', f.aiRole],
        ['4 · 原型与实现（Prototype）', f.prototype],
        ['5 · 评估方式（Evaluation）', f.evaluation],
        ['6 · 经验与改进（Learning）', f.learning],
      ]) {
        const c = document.createElement('section');
        c.className = 'struct-card';
        c.innerHTML = `<h4>${k}</h4><p>${v}</p>`;
        grid.append(c);
      }
      inner.append(grid);

      // 保留轻量原地快速试玩区（无缝兼容 2.1 内联体验）
      if (item.demoId && DEMOS) {
        const demoHost = document.createElement('div');
        inner.append(demoHost);
        DEMOS.mount(item.demoId, demoHost);
      }
      appendItemLinks(inner, item.links);
    } else if (item.type === 'thought') {
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill">Garden · 思考庭院</span>
          <span>Observations · Questions · Perspectives</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">思考庭院 · 观察、问题与判断</h2>
        <p class="article-lead">这里不堆砌瞬时资讯流，按“观察 / 开放问题 / 产品判断”三类沉淀持续推敲的长期想法。</p>
      `;
      const catDefs = [
        { key: 'observations', label: 'Observations · 行业观察' },
        { key: 'questions', label: 'Questions · 开放问题' },
        { key: 'perspectives', label: 'Perspectives · 产品判断' },
      ];
      for (const cat of catDefs) {
        const list = DATA.thoughts.filter(t => t.category === cat.key);
        if (!list.length) continue;
        const h3 = document.createElement('h3');
        h3.className = 'article-h3';
        h3.textContent = cat.label;
        inner.append(h3);
        const stack = document.createElement('div');
        stack.className = 'thought-stack';
        for (const th of list) {
          const card = document.createElement('div');
          card.className = `thought-card${th.id === item.id ? ' is-highlighted' : ''}`;
          card.innerHTML = `
            <div class="article-meta-row"><span class="article-pill">${th.tag}</span><span>${th.date}</span></div>
            <h3 class="thought-q">${th.question}</h3>
            <p class="article-p">${th.view}</p>
            <p class="thought-branch">${th.openBranch}</p>
          `;
          stack.append(card);
        }
        inner.append(stack);
      }
    } else if (item.type === 'product-breakdown') {
      const b = item.breakdown;
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill is-warm">${item.groupLabel}</span>
          <span>${item.date}</span>
          <span>·</span>
          <span>拆解对象：${item.targetProduct}</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">${item.title}</h2>
        <p class="article-lead">${item.summary}</p>
      `;
      const grid = document.createElement('div');
      grid.className = 'struct-grid';
      for (const [k, v] of [
        ['1 · 解决的问题', b.problem],
        ['2 · 目标用户', b.targetUsers],
        ['3 · 核心场景', b.scenario],
        ['4 · 产品逻辑', b.logic],
        ['5 · 体验亮点', b.highlights],
        ['6 · 存在的问题', b.issues],
        ['7 · 改进建议', b.suggestions],
      ]) {
        const c = document.createElement('section');
        c.className = 'struct-card';
        c.innerHTML = `<h4>${k}</h4><p>${v}</p>`;
        grid.append(c);
      }
      inner.append(grid);
    } else if (item.type === 'product-review') {
      const r = item.review;
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill">${item.groupLabel}</span>
          <span>${item.date}</span>
          <span>·</span>
          <span>测评对象：${item.targetProduct}</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">${item.title}</h2>
        <p class="article-lead">${item.summary}</p>
      `;
      const grid = document.createElement('div');
      grid.className = 'struct-grid';
      for (const [k, v] of [
        ['1 · 真实使用时长', r.usageDuration],
        ['2 · 使用场景', r.scenario],
        ['3 · 适用人群', r.suitableFor],
        ['4 · 优点', r.pros],
        ['5 · 不足与局限', r.cons],
        ['6 · 个人判断结论', r.verdict],
      ]) {
        const c = document.createElement('section');
        c.className = 'struct-card';
        c.innerHTML = `<h4>${k}</h4><p>${v}</p>`;
        grid.append(c);
      }
      inner.append(grid);
    } else if (item.type === 'essay' || item.type === 'research') {
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill">${item.groupLabel}</span>
          <span>${item.date}</span>
          <span>·</span>
          <span>${item.readTime}</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">${item.title}</h2>
        <p class="article-lead">${item.summary}</p>
      `;
      const bodyHost = document.createElement('div');
      bodyHost.className = 'article-body-host';
      bodyHost.innerHTML = '<p class="article-p" style="color:var(--ink-muted);">正在加载独立文章正文…</p>';
      inner.append(bodyHost);
      loadArticleBlocks(item).then(blocks => {
        if (token !== readerRenderSeq) return;
        bodyHost.replaceChildren();
        appendArticleBlocks(bodyHost, blocks);
      }).catch(() => {
        if (token !== readerRenderSeq) return;
        bodyHost.innerHTML = '<p class="article-p">正文加载失败，请刷新页面重试。</p>';
      });
    } else if (item.type === 'about') {
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill">${item.role}</span>
        </div>
        <h2 id="readerTitle" class="article-title">${item.title}</h2>
        <p class="article-lead">${item.summary}</p>
      `;
      const dimGrid = document.createElement('div');
      dimGrid.className = 'struct-grid';
      for (const d of item.dimensions) {
        const c = document.createElement('section');
        c.className = 'struct-card';
        c.innerHTML = `<h4>${d.heading}</h4><p>${d.body}</p>`;
        dimGrid.append(c);
      }
      inner.append(dimGrid);

      const cTitle = document.createElement('h3');
      cTitle.className = 'article-h3';
      cTitle.textContent = '联系方式与真实项目仓库';
      inner.append(cTitle);

      const actions = document.createElement('div');
      actions.className = 'article-actions';
      for (const ct of item.contact) {
        const a = document.createElement('a');
        a.className = 'article-link-btn is-secondary';
        a.href = ct.href;
        a.target = ct.external ? '_blank' : '_self';
        a.rel = 'noopener';
        a.textContent = ct.label;
        actions.append(a);
      }
      inner.append(actions);
    }

    readerArticle.replaceChildren(inner);
  }

  function appendItemLinks(parent, links) {
    if (!links || !links.length) return;
    const row = document.createElement('div');
    row.className = 'article-actions';
    for (const lk of links) {
      if (lk.external && lk.url) {
        const a = document.createElement('a');
        a.className = 'article-link-btn is-secondary';
        a.href = lk.url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = lk.label;
        row.append(a);
      } else if (lk.action === 'openDemo' && lk.demoId) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'article-link-btn';
        btn.textContent = lk.label;
        btn.onclick = () => openDemoExperience(lk.demoId, 'reader');
        row.append(btn);
      } else if (lk.targetId) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'article-link-btn';
        btn.textContent = lk.label;
        btn.onclick = () => {
          const target = findItemById(lk.targetId);
          if (target) {
            buildReaderSidebar(target.room || 'all', target.id);
            renderReaderItem(target.id, target.room || 'all');
          }
        };
        row.append(btn);
      }
    }
    parent.append(row);
  }

  function closeReader(instant = false) {
    if (readerOverlay.hidden) return;
    readerOverlay.hidden = true;
    document.body.classList.remove('reader-open');

    // 若是从 Object Detail 打开的阅读器，先退回 Object Detail（遵循 Esc 逐级退出栈！）
    if (!instant && readerReturnTo === 'detail' && objectDetailSuspended && activeObjectDetailId) {
      readerReturnTo = 'space';
      const snap = preReadSnapshot;
      preReadSnapshot = null;
      if (snap) {
        mode = snap.mode;
        document.body.dataset.mode = snap.mode;
        if (snap.room) document.body.dataset.room = snap.room.station.id;
        const isl = $('#island');
        if (isl) isl.hidden = snap.mode === 'overview';
      }
      objectDetailSuspended = false;
      objectDetailEl.hidden = false;
      camState = 'ObjectFocus';
      clearUrlHashIfManaged();
      return;
    }

    readerReturnTo = 'space';
    const snap = preReadSnapshot || preFocusSnapshot;
    preReadSnapshot = null;
    if (!objectDetailSuspended) preFocusSnapshot = null;
    if (!snap) {
      setModeUI('guided');
      clearUrlHashIfManaged();
      return;
    }
    restoreSpaceSnapshot(snap, instant);
    clearUrlHashIfManaged();
    canvas.focus({ preventScroll: true });
  }

  // URL Hash 独立访问路由（#project/<id> | #experiment/<id> | #article/<id> | #note/<id> | #thought/<id> | #demo/<id> | #about）
  function handleHashRoute() {
    const raw = (location.hash || '').replace(/^#/, '').trim();
    if (!raw) return;
    if (raw === 'about') {
      openReader({ scope: 'about', itemId: DATA.about.id });
      return;
    }
    const [kind, id] = raw.split('/');
    if (!id) return;
    if (kind === 'demo') {
      openDemoExperience(id, 'space');
    } else if (kind === 'project') {
      openReader({ scope: 'work', itemId: id });
    } else if (kind === 'experiment') {
      openReader({ scope: 'lab', itemId: id });
    } else if (kind === 'article' || kind === 'note') {
      openReader({ scope: 'notes', itemId: id });
    } else if (kind === 'thought') {
      openReader({ scope: 'courtyard', itemId: id });
    }
  }
  window.addEventListener('hashchange', handleHashRoute);

  /* ==================== 12. 滚轮、鼠标、触摸与键盘事件（严格解耦与状态保护） ==================== */
  let overviewScrollAccum = 0;

  function handleWheelScroll(deltaY) {
    if (mode === 'reading' || isOverlayBlocking3D()) return;

    if (mode === 'overview') {
      dismissOverviewGuide();
      if (deltaY > 0) {
        overviewScrollAccum += deltaY;
        if (overviewScrollAccum > 45) {
          overviewScrollAccum = 0;
          enterCorridorFromOverview();
        }
      }
      return;
    }

    // Explore 第三人称房间内：滚轮真实调节相机三维拉近/拉远，绝不改 FOV、绝不触发退房！
    if (mode === 'explore') {
      if (transition) return;
      exploreCtrl.onWheelZoom(deltaY);
      return;
    }

    // 处于转场动画期间保护：不因快速滚轮失控或打断门洞穿越
    if (transition) return;

    const step = clamp(deltaY, -1400, 1400) * 0.00024;

    // Guided 房间内滚轮：平滑回正 → 转向真实出口 → 开门穿门回长廊 → 按滚轮方向继续六段式导览
    if (mode === 'room') {
      leaveRoom(step);
      return;
    }

    // Guided 长廊导览态：检测偏离角 → 平滑回正且缓存回正期间滚轮输入 → 回正后自然续行
    dismissCorridorGuide();

    // 仅在刚进入长廊的入口段（未深入长廊循环且处于入口边界 p <= 0.04）继续向上滚轮时平滑退回全景；深入长廊后退绝不误触！
    if (step < 0 && !enteredDeepCorridor && p <= 0.04) {
      overviewExitAccum += Math.abs(deltaY);
      if (overviewExitAccum >= 240) {
        overviewExitAccum = 0;
        returnToOverview();
        return;
      }
      targetP = Math.max(-0.015, targetP + step * 0.25);
      return;
    }
    overviewExitAccum = 0;

    const deviation = Math.hypot(corridorLookYaw, corridorLookPitch);
    if (deviation > 0.08 && !recenteringLook) {
      recenteringLook = true;
      corridorManualHold = false;
      corridorTargetYaw = 0;
      corridorTargetPitch = 0;
      queuedCorridorWheel = clamp(queuedCorridorWheel + step, -0.45, 0.45);
      return;
    }
    if (recenteringLook) {
      // 连续滚轮不重复重置回正，持续缓存滚轮步进！
      queuedCorridorWheel = clamp(queuedCorridorWheel + step, -0.45, 0.45);
      return;
    }

    corridorManualHold = false;
    corridorTargetYaw = 0;
    corridorTargetPitch = 0;
    targetP += step;
    if (targetP > 0.22) enteredDeepCorridor = true;
  }

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    handleWheelScroll(e.deltaY * scale);
  }, { passive: false });

  function raycastAt(clientX, clientY, targets) {
    const rect = canvas.getBoundingClientRect();
    pointerNDC.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(pointerNDC, camera);
    const hits = ray.intersectObjects(targets, false);
    return hits[0] || null;
  }

  canvas.addEventListener('pointerdown', e => {
    if (mode === 'reading' || isOverlayBlocking3D()) return;
    canvas.focus({ preventScroll: true });
    pointerState = {
      x: e.clientX,
      y: e.clientY,
      ox: e.clientX,
      oy: e.clientY,
      button: e.button,
      type: e.pointerType,
      dragged: false,
      touchAxis: null,
    };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', e => {
    if (mode === 'reading' || isOverlayBlocking3D()) return;

    if (pointerState) {
      const dx = e.clientX - pointerState.x;
      const dy = e.clientY - pointerState.y;
      const dist = Math.hypot(e.clientX - pointerState.ox, e.clientY - pointerState.oy);
      if (dist > 6) pointerState.dragged = true;

      if (pointerState.dragged) {
        if (transition && mode === 'overview') cancelTransition();
        hideObjectTag(true);

        if (mode === 'overview') {
          dismissOverviewGuide();
          orbit.targetAz -= dx * 0.0062;
          orbit.targetEl = clamp(orbit.targetEl + dy * 0.0046, 0.24, 1.08);
        } else if (mode === 'guided' && !transition) {
          dismissCorridorGuide();
          if (pointerState.type === 'touch') {
            if (!pointerState.touchAxis) {
              pointerState.touchAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
            }
            if (pointerState.touchAxis === 'y') {
              handleWheelScroll(-dy * 2.4);
            } else {
              recenteringLook = false;
              corridorManualHold = true;
              corridorTargetYaw = clamp(corridorTargetYaw - dx * 0.0038, -1.15, 1.15);
              corridorTargetPitch = clamp(corridorTargetPitch - dy * 0.0028, -0.46, 0.46);
            }
          } else {
            recenteringLook = false;
            corridorManualHold = true;
            corridorTargetYaw = clamp(corridorTargetYaw - dx * 0.0032, -1.15, 1.15);
            corridorTargetPitch = clamp(corridorTargetPitch - dy * 0.0026, -0.46, 0.46);
          }
        } else if (mode === 'room' && !transition) {
          const dir = look.clone().sub(pos).normalize();
          const curYaw = Math.atan2(-dir.x, -dir.z) - dx * 0.0028;
          const curPitch = clamp(Math.asin(clamp(dir.y, -1, 1)) - dy * 0.0024, -0.78, 0.78);
          look.copy(pos).add(V(
            -Math.sin(curYaw) * Math.cos(curPitch) * 4,
            Math.sin(curPitch) * 4,
            -Math.cos(curYaw) * Math.cos(curPitch) * 4
          ));
          if (room) room.target.copy(look);
        } else if (mode === 'explore' && !transition) {
          exploreCtrl.onMouseLook(dx, dy);
        }
      }
      pointerState.x = e.clientX;
      pointerState.y = e.clientY;
      return;
    }

    // 非拖拽态：桌面鼠标移动即可平滑自由观察（Guided 长廊 & Explore 房间），且不干扰 UI 点击与物件 Hover！
    if (e.pointerType === 'mouse' && !transition && !islandExpanded) {
      if (mode === 'guided' && !recenteringLook && !corridorManualHold) {
        const nx = (e.clientX / Math.max(1, innerWidth)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, innerHeight)) * 2 - 1;
        corridorTargetYaw = clamp(-nx * 0.40, -0.44, 0.44);
        corridorTargetPitch = clamp(-ny * 0.16, -0.18, 0.18);
      } else if (mode === 'explore') {
        if (lastMouseExplore) {
          const mdx = clamp(e.clientX - lastMouseExplore.x, -40, 40);
          const mdy = clamp(e.clientY - lastMouseExplore.y, -40, 40);
          exploreCtrl.onMouseLook(mdx * 0.42, mdy * 0.35);
        }
        lastMouseExplore = { x: e.clientX, y: e.clientY };
      } else {
        lastMouseExplore = null;
      }
    }

    // 悬停探测：200ms 延迟稳定微预览，不瞬闪、可移入点击
    if ((mode === 'room' || mode === 'explore') && !transition) {
      const hit = raycastAt(e.clientX, e.clientY, activeExhibitPicks);
      if (hit && hit.distance < 11.5) {
        canvas.style.cursor = 'pointer';
        scheduleObjectTag(hit.object.userData.exhibitId, hit.object, e.clientX, e.clientY);
      } else {
        canvas.style.cursor = 'grab';
        hideObjectTag(false);
      }
    } else if (mode === 'guided') {
      const hit = raycastAt(e.clientX, e.clientY, activeDoorPicks);
      canvas.style.cursor = hit && hit.distance < 12 ? 'pointer' : 'grab';
    } else if (mode === 'overview') {
      canvas.style.cursor = 'grab';
    }
  });

  canvas.addEventListener('pointerleave', () => { lastMouseExplore = null; hideObjectTag(false); });

  canvas.addEventListener('pointerup', e => {
    const st = pointerState;
    pointerState = null;
    if (!st || st.dragged || st.button !== 0 || mode === 'reading' || isOverlayBlocking3D() || transition) return;

    if (mode === 'guided') {
      const doorHit = raycastAt(e.clientX, e.clientY, activeDoorPicks);
      if (doorHit && doorHit.distance < 14 && doorHit.object.userData.doorId) {
        enterRoom(doorHit.object.userData.doorId);
      }
    } else if (mode === 'room' || mode === 'explore') {
      const exHit = raycastAt(e.clientX, e.clientY, activeExhibitPicks);
      if (exHit && exHit.distance < 12.5) {
        openObjectDetail(exHit.object);
      }
    }
  });

  canvas.addEventListener('pointercancel', () => { pointerState = null; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // 键盘事件：严格遵循 Esc 4 层退出优先级 + 输入隔离（浮层打开时屏蔽底层 3D 键盘）
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      // Esc 4 层退出优先级：1. Demo 体验层 → 2. 完整阅读器 → 3. 物件展陈层 → 4. 临时状态 / 空间层级
      if (!demoOverlay.hidden) {
        closeDemoExperience(false);
      } else if (!readerOverlay.hidden) {
        closeReader(false);
      } else if (!objectDetailEl.hidden) {
        closeObjectDetail(false);
      } else if (islandExpanded) {
        collapseIsland(true);
      } else if (mode === 'explore' && exploreCtrl.activeWallLift) {
        exploreCtrl.cancelWallLift();
      } else if (mode === 'explore' && exploreCtrl.surface === 'desk') {
        exploreCtrl.startAutoDismount(1, 0);
      } else if (mode === 'guided' && Math.hypot(corridorLookYaw, corridorLookPitch) > 0.05) {
        corridorManualHold = false;
        corridorTargetYaw = corridorTargetPitch = 0;
        recenteringLook = true;
      } else if (mode === 'room' || mode === 'explore') {
        leaveRoom(0);
      }
      return;
    }

    if (mode === 'reading' || isOverlayBlocking3D() || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'f') {
      e.preventDefault();
      setNavModePreference(navMode === 'explore' ? 'guided' : 'explore', true);
      return;
    }
    if (['w', 'a', 's', 'd'].includes(k)) {
      e.preventDefault();
      if (mode === 'explore') {
        exploreCtrl.keys.add(k);
      } else if (mode === 'room' && room && !transition) {
        // 房间内按 WASD 自动切入 Explore 自由探索并立即响应移动！
        setNavModePreference('explore', false);
        activateExploreInCurrentRoom();
        exploreCtrl.keys.add(k);
      } else if (mode === 'guided' && !transition) {
        if (k === 'w') handleWheelScroll(180);
        else if (k === 's') handleWheelScroll(-180);
      }
    } else if (['arrowdown', 'arrowup', 'pageup', 'pagedown'].includes(k)) {
      e.preventDefault();
      handleWheelScroll(['arrowup', 'pageup'].includes(k) ? -260 : 260);
    }
  });
  window.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    exploreCtrl.keys.delete(k);
  });
  window.addEventListener('blur', () => {
    keys.clear();
    exploreCtrl.clearInput();
    vel.set(0, 0, 0);
  });

  // 移动端 Explore 轻量方向触控垫绑定
  const mobilePad = $('#mobilePad');
  if (mobilePad) {
    const padDirs = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
    mobilePad.querySelectorAll('.pad-btn').forEach(btn => {
      const vec = padDirs[btn.dataset.dir];
      const press = e => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        exploreCtrl.touchMove.x = vec[0];
        exploreCtrl.touchMove.y = vec[1];
      };
      const release = () => {
        btn.classList.remove('is-pressed');
        exploreCtrl.touchMove.x = 0;
        exploreCtrl.touchMove.y = 0;
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }

  /* ==================== 13. 按钮绑定与响应式 ==================== */
  $('#home').onclick = () => returnToOverview();
  $('#roomBack').onclick = () => leaveRoom(0);
  $('#roomBrowse').onclick = () => openReader({ scope: room ? room.station.id : 'all' });
  $('#indexBtn').onclick = () => openReader({ scope: 'all' });
  $('#readerClose').onclick = () => closeReader(false);
  $('#readerBackdrop').onclick = () => closeReader(false);

  $('#modeGuided').onclick = () => setNavModePreference('guided', true);
  $('#modeExplore').onclick = () => setNavModePreference('explore', true);

  $('#heroPrimaryAction').onclick = () => {
    dismissOverviewGuide();
    if (navMode === 'explore') enterRoom('lab', { enterExploreAfter: true });
    else enterCorridorFromOverview();
  };
  $('#heroSecondaryAction').onclick = () => {
    dismissOverviewGuide();
    openReader({ scope: 'work', itemId: 'actape' });
  };

  window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    if (mode === 'overview') {
      const compact = isCompactOverview();
      orbit.targetRadius = compact ? (innerWidth < 780 ? 52.0 : 48.0) : overviewDesktopRadius();
      orbit.targetEl = compact ? 0.62 : 0.52;
      camera.fov = compact ? 44 : 36;
      applyCameraViewOffset(compact ? 0 : 1);
    } else if (mode === 'room' && room) {
      applyCameraViewOffset(0);
      Object.assign(room, roomCameraPose(room.station, room.z));
      camera.fov = room.fov;
    } else if (mode === 'explore') {
      applyCameraViewOffset(0);
      camera.fov = innerWidth < 780 ? 60 : 54;
      updateExploreCueUI();
    } else if (mode === 'guided') {
      applyCameraViewOffset(0);
      camera.fov = innerWidth < 780 ? 58 : 44;
    } else {
      applyCameraViewOffset(0);
    }
    camera.updateProjectionMatrix();
  });

  /* ==================== 14. 主渲染循环（单一主相机控制权） ==================== */
  let lastTime = performance.now();
  let frameTick = 0;

  function tick(now) {
    const dt = Math.min(0.045, (now - lastTime) / 1000);
    lastTime = now;
    waterUniforms.uTime.value += dt;

    if (transition) {
      transition.elapsed += dt;
      const rawT = clamp(transition.elapsed / transition.duration, 0, 1);
      const t = easeInOutQuint(rawT);
      pos.copy(evalQuadratic(transition.fromPos, transition.midPos, transition.toPos, t));
      look.lerpVectors(transition.fromLook, transition.toLook, t);
      camera.fov = lerp(transition.fromFov, transition.toFov, t);
      applyCameraViewOffset(lerp(transition.fromOffset, transition.toOffset, t));
      camera.updateProjectionMatrix();
      camera.lookAt(look);
      if (transition.onProgress) transition.onProgress(rawT);
      if (rawT >= 1) {
        const done = transition.onDone;
        transition = null;
        if (done) done();
      }
    } else if (mode === 'overview') {
      const damp = reduced ? 1 : 1 - Math.exp(-dt * 8.5);
      orbit.az = lerp(orbit.az, orbit.targetAz, damp);
      orbit.el = lerp(orbit.el, orbit.targetEl, damp);
      orbit.radius = lerp(orbit.radius, orbit.targetRadius, damp);
      pos.copy(getOrbitPos(orbit.az, orbit.el, orbit.radius));
      look.copy(orbitTarget);
      camera.lookAt(look);

      for (const h of Object.values(roomHighlights)) {
        h.mat.opacity = lerp(h.mat.opacity, h.target, 1 - Math.exp(-dt * 10));
      }
      updateOverviewCallouts();
    } else if (mode === 'guided') {
      p = reduced ? targetP : p + clamp((targetP - p) * (1 - Math.exp(-dt * 6.4)), -dt * 0.36, dt * 0.36);
      const railPos = curvePoint(p);
      syncSegments(railPos.z, false);

      if (recenteringLook) {
        const rd = reduced ? 1 : 1 - Math.exp(-dt * 9.5);
        corridorLookYaw = lerp(corridorLookYaw, 0, rd);
        corridorLookPitch = lerp(corridorLookPitch, 0, rd);
        if (Math.hypot(corridorLookYaw, corridorLookPitch) < 0.032) {
          corridorLookYaw = 0;
          corridorLookPitch = 0;
          recenteringLook = false;
          // 回正完成后释放缓存的滚轮步进，丝滑沿目标方向继续推进！
          if (Math.abs(queuedCorridorWheel) > 1e-4) {
            targetP += queuedCorridorWheel;
            if (targetP > 0.22) enteredDeepCorridor = true;
            queuedCorridorWheel = 0;
          }
        }
      } else {
        const ld = reduced ? 1 : 1 - Math.exp(-dt * 6.8);
        corridorLookYaw = lerp(corridorLookYaw, corridorTargetYaw, ld);
        corridorLookPitch = lerp(corridorLookPitch, corridorTargetPitch, ld);
      }

      pos.copy(railPos);
      const lookDir = V(
        -Math.sin(corridorLookYaw) * Math.cos(corridorLookPitch),
        Math.sin(corridorLookPitch),
        -Math.cos(corridorLookYaw) * Math.cos(corridorLookPitch)
      );
      look.copy(pos).add(lookDir);
      camera.lookAt(look);
    } else if (mode === 'room' && room) {
      syncSegments(room.z, false);
      camera.lookAt(look);
    } else if (mode === 'explore' && room) {
      syncSegments(room.z, false);
      if (isOverlayBlocking3D()) {
        camera.lookAt(look);
      } else {
        const stepInfo = exploreCtrl.update(dt);
        if (stepInfo) {
          pos.copy(stepInfo.camPos);
          look.copy(stepInfo.camLook);
          camera.lookAt(look);
          if (frameTick % 6 === 0) updateExploreCueUI(stepInfo);
          if (stepInfo.requestDoorExit) {
            leaveRoom(0);
          }
        }
      }
    }

    skyDome.position.set(pos.x, 0, pos.z);
    if (assetsReady) updateDoors(dt);
    if (++frameTick % 8 === 0) updateIslandState();

    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  /* ==================== 15. 全维度自动化验收探针 ==================== */
  window.__rizetQA = {
    state: () => ({
      ready: assetsReady,
      perfTier,
      bootMs,
      warmupMs,
      camState,
      mode,
      navMode,
      p,
      targetP,
      transitioning: !!transition,
      zone: currentZoneObj()?.id || 'overview',
      islandNode: currentIslandNodeId(),
      room: room?.station.id || null,
      camera: pos.toArray(),
      fov: camera.fov,
      direction: camera.getWorldDirection(V(0, 0, 0)).toArray(),
      corridorLook: [corridorLookYaw, corridorLookPitch],
      recenteringLook,
      orbit: { az: orbit.az, el: orbit.el, radius: orbit.radius },
      explore: {
        active: exploreCtrl.active,
        roomId: exploreCtrl.roomId,
        charPos: exploreCtrl.charPos.toArray(),
        surface: exploreCtrl.surface,
        orbitDist: exploreCtrl.orbitDist,
        wallLift: exploreCtrl.activeWallLift?.id || null,
        nearExit: exploreCtrl.nearExit,
      },
      islandExpanded,
      islandHidden: islandEl.hidden,
      reading: !readerOverlay.hidden,
      objectDetailOpen: !objectDetailEl.hidden,
      objectDetailId: activeObjectDetailId,
      demoOpen: !demoOverlay.hidden,
      demoId: activeDemoId,
      hoverPreviewOpen: !objectTagEl.hidden,
      hoveredExhibit,
      activeExhibits: [...new Set(activeExhibitPicks.map(o => o.userData.exhibitId))],
      poolSize: pool.length,
      recycles,
      doors: pool.flatMap(s => s.doors.map(d => ({
        id: d.userData.doorId,
        z: d.userData.stationZ + s.group.position.z,
        deg: Math.round(Math.abs(d.userData.angle) * 180 / Math.PI),
      }))),
    }),
    enterCorridor: enterCorridorFromOverview,
    returnToOverview,
    enterRoom,
    leaveRoom,
    setNavMode: (m, applyNow = true) => setNavModePreference(m, applyNow),
    startAutoMount: () => exploreCtrl.startAutoMount(),
    startAutoDismount: () => exploreCtrl.startAutoDismount(1, 0),
    startWallLift: id => {
      const b = exploreCtrl.getBounds();
      const wl = (b.wallLifts || []).find(x => x.id === id);
      return wl ? exploreCtrl.startWallLift(wl) : false;
    },
    cancelWallLift: () => exploreCtrl.cancelWallLift(),
    openReader,
    closeReader,
    openObjectDetail,
    closeObjectDetail,
    openDemo: openDemoExperience,
    closeDemo: closeDemoExperience,
    expandIsland,
    collapseIsland,
    setGuidedZ: z => {
      cancelTransition();
      exploreCtrl.leave();
      setModeUI('guided');
      p = targetP = progressFor(z);
      if (p > 0.22) enteredDeepCorridor = true;
      corridorLookYaw = corridorTargetYaw = 0;
      corridorLookPitch = corridorTargetPitch = 0;
      corridorManualHold = false;
      recenteringLook = false;
      queuedCorridorWheel = 0;
      syncSegments(z, false);
      pos.copy(curvePoint(p));
      look.copy(pos).add(V(0, 0, -1));
      applyCameraViewOffset(0);
      camera.fov = innerWidth < 780 ? 58 : 44;
      camera.updateProjectionMatrix();
      camera.lookAt(look);
    },
    setOrbit: (az, el) => {
      orbit.az = orbit.targetAz = az;
      orbit.el = orbit.targetEl = el;
    },
    calloutsAudit: () => {
      const heroRect = $('#overviewHero').getBoundingClientRect();
      const rects = zones.map(z => {
        const r = callouts[z.id].el.getBoundingClientRect();
        return { id: z.id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, pts: callouts[z.id].lastPts };
      });
      let textOverlaps = 0;
      let heroOverlaps = 0;
      let lineCrossings = 0;
      for (let i = 0; i < rects.length; i++) {
        const a = rects[i];
        if (a.left < heroRect.right && a.right > heroRect.left && a.top < heroRect.bottom && a.bottom > heroRect.top) heroOverlaps++;
        for (let j = i + 1; j < rects.length; j++) {
          const b = rects[j];
          if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) textOverlaps++;
          if (a.pts && b.pts && segsIntersect(a.pts[0], a.pts[1], b.pts[0], b.pts[1])) lineCrossings++;
        }
      }
      return { count: rects.length, textOverlaps, heroOverlaps, lineCrossings };
    },
    projectExhibit: id => {
      const cand = activeExhibitPicks
        .filter(o => o.userData.exhibitId === id)
        .map(o => ({ o, q: o.getWorldPosition(V(0, 0, 0)).project(camera) }))
        .filter(a => a.q.z > -1 && a.q.z < 1 && Math.abs(a.q.x) < 0.96 && Math.abs(a.q.y) < 0.96)
        .sort((a, b) => Math.hypot(a.q.x, a.q.y) - Math.hypot(b.q.x, b.q.y))[0];
      return cand ? { x: (cand.q.x + 1) * innerWidth / 2, y: (1 - cand.q.y) * innerHeight / 2 } : null;
    },
    projectDoor: id => {
      const cand = activeDoorPicks
        .filter(o => o.userData.doorId === id && o.userData.doorFace)
        .map(o => ({ o, q: o.getWorldPosition(V(0, 0, 0)).project(camera) }))
        .filter(a => a.q.z > -1 && a.q.z < 1 && Math.abs(a.q.x) < 0.95 && Math.abs(a.q.y) < 0.95)
        .sort((a, b) => Math.hypot(a.q.x, a.q.y) - Math.hypot(b.q.x, b.q.y))[0];
      return cand ? { x: (cand.q.x + 1) * innerWidth / 2, y: (1 - cand.q.y) * innerHeight / 2 } : null;
    },
  };

  bootAssets().catch(err => {
    console.error('ASSET_BOOT_ERROR', err);
    $('#loader').textContent = '场景加载失败，请刷新重试。';
  });
  requestAnimationFrame(tick);
})();

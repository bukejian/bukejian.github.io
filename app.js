/* rizet ngan. — Spatial Experience 2.3
 * AI Product Manager 个人品牌三维空间主运行时
 * 集成模块：
 *   - content.js       三层内容模型（Room / Content / Detail + window.RIZET_STORE 单一数据源）
 *   - interaction.js   统一四态物件交互系统（IDLE → HOVER → INSPECT → OPEN：门/画作/海报/屏幕/物件）
 *   - explore.js       纯第一人称自由探索控制器（无小人、Pointer Lock 门控、WASD/Shift/Space 重力跳跃与简化碰撞层）
 *   - spaces-map.js    Spaces 建筑平面图与局部三维剖面空间导航（C 方案 + Entrance/Corridor 直达）
 */
(() => {
  'use strict';

  const T = window.THREE;
  const STORE = window.RIZET_STORE;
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

  // 三档设备性能分级（HIGH / MEDIUM / LOW）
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
  const ENTRANCE_VIEW_Z = 1.05; // 2.8 ITom 式长廊迎宾前庭起点（在第一扇门 Lab z=-4.0 之前，留足 3m 最佳迎宾构图与景深）
  const EYE = 1.56;
  const zones = STORE.getRooms();

  /* ==================== 1. WebGL 渲染器与基础光照 ==================== */
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: PERF_CONFIG.antialias, powerPreference: 'high-performance' });
  } catch (err) {
    const fb = $('#fallback');
    fb.hidden = false;
    $('#loader').classList.add('done');
    $('#fallbackOpenIndex').onclick = () => {
      const blocks = STORE.getRooms().map(r => {
        const items = STORE.getRoomContents(r.id).map(c => `<li>${c.title} — ${c.summary}</li>`).join('');
        return `<section style="margin-bottom:14px;"><h3>${r.num} / ${r.code} · ${r.zh}</h3><ul>${items}</ul></section>`;
      }).join('');
      fb.innerHTML = `<div style="max-width:680px;max-height:85vh;overflow:auto;text-align:left;"><h2>Rizet Ngan — AI Product Manager</h2>${blocks}</div>`;
    };
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PERF_CONFIG.maxDpr));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.NoToneMapping; // Cycles 烘焙图已内置 AgX 色彩管理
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

  // 统一四态物件交互管理器
  const interactionMgr = new window.RizetInteraction.InteractionManager(scene, camera, reduced);

  /* ==================== 2. 360° 手绘天空穹顶 & 全景建筑模型台座 ==================== */
  const skyDome = new T.Mesh(
    new T.SphereGeometry(135, 48, 28),
    new T.MeshBasicMaterial({ color: 0xe6dac4, side: T.BackSide, fog: false, depthWrite: false })
  );
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  const overviewStage = new T.Group();
  overviewStage.name = 'OverviewArchitecturalDiorama';
  {
    const plinthMat = new T.MeshLambertMaterial({ color: new T.Color(0xdfd9cc).convertSRGBToLinear() });
    const plinthRimMat = new T.MeshLambertMaterial({ color: new T.Color(0xc9c2b7).convertSRGBToLinear() });
    const studioGroundMat = new T.MeshLambertMaterial({ color: new T.Color(0xe4dfd4).convertSRGBToLinear() });
    const wallCapMat = new T.MeshLambertMaterial({ color: new T.Color(0xebe7de).convertSRGBToLinear(), side: T.DoubleSide });
    const sectionCapMat = new T.MeshLambertMaterial({ color: new T.Color(0xd7d0c4).convertSRGBToLinear() });

    const groundDisc = new T.Mesh(new T.CylinderGeometry(148, 148, 0.2, 64), studioGroundMat);
    groundDisc.position.set(1.5, -0.98, -16);
    overviewStage.add(groundDisc);

    const plinth = new T.Mesh(new T.BoxGeometry(24.6, 0.56, 31.8), plinthMat);
    plinth.position.set(4.1, -0.58, -16);
    overviewStage.add(plinth);

    const plinthStep = new T.Mesh(new T.BoxGeometry(25.8, 0.18, 33.0), plinthRimMat);
    plinthStep.position.set(4.1, -0.82, -16);
    overviewStage.add(plinthStep);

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

    const westExterior = new T.Mesh(new T.BoxGeometry(0.18, 3.66, 30.2), wallCapMat);
    westExterior.position.set(-7.34, 1.81, -16);
    overviewStage.add(westExterior);

    const northCap = new T.Mesh(new T.BoxGeometry(10.0, 3.66, 0.22), wallCapMat);
    northCap.position.set(-2.4, 1.81, -31.02);
    overviewStage.add(northCap);

    const southCap = new T.Mesh(new T.BoxGeometry(5.3, 3.66, 0.22), wallCapMat);
    southCap.position.set(-4.72, 1.81, -0.96);
    overviewStage.add(southCap);

    const topCapW = new T.Mesh(new T.BoxGeometry(0.38, 0.14, 30.2), sectionCapMat);
    topCapW.position.set(-7.25, 3.72, -16);
    overviewStage.add(topCapW);

    const topCapCorridorW = new T.Mesh(new T.BoxGeometry(0.52, 0.14, 30.2), sectionCapMat);
    topCapCorridorW.position.set(-2.22, 3.72, -16);
    overviewStage.add(topCapCorridorW);

    const topCapCorridorE = new T.Mesh(new T.BoxGeometry(0.52, 0.14, 30.2), sectionCapMat);
    topCapCorridorE.position.set(2.22, 3.72, -16);
    overviewStage.add(topCapCorridorE);
  }
  scene.add(overviewStage);

  /* ==================== 2.5 独立非循环入口 ITom 式无背板悬浮迎宾装置（绝不放入 30m 循环池！） ==================== */
  const entranceHostGroup = new T.Group();
  entranceHostGroup.name = 'EntranceWelcomeHost';
  entranceHostGroup.visible = false;
  let entranceHostTex = null;
  let entranceHostMesh = null;
  let entranceHostMat = null;
  let entranceHostShadowMat = null;

  // 2.8 借鉴 ITom HeroText：彻底去除实心白底立牌，改为三层独立透明空间悬浮立体字标（随访客靠近视差向左侧优雅散开！）
  const entranceBrandGroup = new T.Group();
  entranceBrandGroup.name = 'EntranceBrandSpatialTypography';
  entranceBrandGroup.visible = false;
  const brandLayers = []; // { mesh, mat, tex, baseX, baseY, baseZ, splitX, splitY, phase }

  function createSpatialTextLayer({ width = 1280, height = 220, planeW = 1.65, planeH = 0.28, drawFn }) {
    const cv = document.createElement('canvas');
    cv.width = width;
    cv.height = height;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    drawFn(ctx, width, height);
    const tex = new T.CanvasTexture(cv);
    tex.encoding = T.sRGBEncoding;
    tex.anisotropy = maxAniso;
    tex.minFilter = T.LinearFilter;
    const mat = new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: T.DoubleSide,
    });
    const mesh = new T.Mesh(new T.PlaneGeometry(planeW, planeH), mat);
    mesh.renderOrder = 4;
    return { cv, tex, mat, mesh, drawFn, width, height };
  }

  function redrawSpatialBrandLayers() {
    for (const layer of brandLayers) {
      const ctx = layer.cv.getContext('2d');
      ctx.clearRect(0, 0, layer.width, layer.height);
      layer.drawFn(ctx, layer.width, layer.height);
      layer.tex.needsUpdate = true;
    }
  }

  {
    const hostMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      alphaTest: 0.02,
      depthWrite: false,
      side: T.DoubleSide,
    });
    // 512px 画布中鞋底统一锁死 y=486（距底 26px = 5.08%），1.86m 面片中心放于 y=0.836 使鞋底 100% 精准接地 y=0.000
    const hostMesh = new T.Mesh(new T.PlaneGeometry(1.86, 1.86), hostMat);
    hostMesh.position.set(0, 0.836, 0);
    hostMesh.renderOrder = 5;
    entranceHostGroup.add(hostMesh);
    entranceHostMesh = hostMesh;
    entranceHostMat = hostMat;

    // 柔和地面投影贴片（暖胡桃低饱和阴影）
    const shCv = document.createElement('canvas');
    shCv.width = 128;
    shCv.height = 128;
    const sg = shCv.getContext('2d');
    const sgr = sg.createRadialGradient(64, 64, 6, 64, 64, 60);
    sgr.addColorStop(0, 'rgba(54, 42, 31, 0.34)');
    sgr.addColorStop(0.55, 'rgba(54, 42, 31, 0.14)');
    sgr.addColorStop(1, 'rgba(54, 42, 31, 0)');
    sg.fillStyle = sgr;
    sg.fillRect(0, 0, 128, 128);
    const shTex = new T.CanvasTexture(shCv);
    const shMat = new T.MeshBasicMaterial({ map: shTex, transparent: true, opacity: 0, depthWrite: false });
    const shMesh = new T.Mesh(new T.PlaneGeometry(0.92, 0.52), shMat);
    shMesh.rotation.x = -Math.PI * 0.5;
    shMesh.position.set(0.02, 0.008, 0.02);
    shMesh.renderOrder = 2;
    entranceHostGroup.add(shMesh);
    entranceHostShadowMat = shMat;

    // 右侧新造型全身欢迎人物：位于前庭段 z=-1.68（与 z=-4.0 的第一扇门 Lab 错开 2.32m 纵深，绝不抢戏！）
    entranceHostGroup.position.set(0.76, 0, -1.68);

    // 左侧无背板三层空间悬浮字标（落于长廊中轴干净透视通道偏左，避开左墙 Lab 拱门画面）
    const layerName = createSpatialTextLayer({
      width: 1280,
      height: 290,
      planeW: 1.44,
      planeH: 0.33,
      drawFn: (ctx, W, H) => {
        ctx.save();
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(246, 243, 236, 0.95)';
        ctx.shadowBlur = 24;
        ctx.font = '400 184px "Instrument Serif", Georgia, serif';
        ctx.strokeStyle = 'rgba(246, 243, 236, 0.80)';
        ctx.lineWidth = 10;
        ctx.strokeText(STORE.brand.name, 26, H * 0.54);
        ctx.fillStyle = '#1E211F';
        ctx.fillText(STORE.brand.name, 26, H * 0.54);
        ctx.restore();
      },
    });
    Object.assign(layerName, { baseX: -0.06, baseY: 1.80, baseZ: -1.52, splitX: -0.82, splitY: 0.14, phase: 0.0 });

    const layerRole = createSpatialTextLayer({
      width: 1280,
      height: 150,
      planeW: 1.38,
      planeH: 0.16,
      drawFn: (ctx, W, H) => {
        ctx.save();
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(246, 243, 236, 0.98)';
        ctx.shadowBlur = 18;
        ctx.font = '600 48px "Instrument Sans", sans-serif';
        ctx.strokeStyle = 'rgba(246, 243, 236, 0.88)';
        ctx.lineWidth = 8;
        ctx.strokeText('AI   PRODUCT   MANAGER', 28, H * 0.42);
        ctx.fillStyle = '#9C4637';
        ctx.fillText('AI   PRODUCT   MANAGER', 28, H * 0.42);
        const lineGrad = ctx.createLinearGradient(28, 0, 820, 0);
        lineGrad.addColorStop(0, 'rgba(172, 139, 92, 0.96)');
        lineGrad.addColorStop(0.7, 'rgba(172, 139, 92, 0.46)');
        lineGrad.addColorStop(1, 'rgba(172, 139, 92, 0)');
        ctx.fillStyle = lineGrad;
        ctx.fillRect(28, H * 0.80, 790, 4);
        ctx.restore();
      },
    });
    Object.assign(layerRole, { baseX: -0.08, baseY: 1.54, baseZ: -1.48, splitX: -0.68, splitY: 0.04, phase: 0.9 });

    const layerTags = createSpatialTextLayer({
      width: 1280,
      height: 180,
      planeW: 1.40,
      planeH: 0.20,
      drawFn: (ctx, W, H) => {
        ctx.save();
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(246, 243, 236, 0.98)';
        ctx.shadowBlur = 20;
        ctx.font = '600 50px "Noto Sans SC", "Microsoft YaHei", sans-serif';
        ctx.strokeStyle = 'rgba(246, 243, 236, 0.90)';
        ctx.lineWidth = 8;
        ctx.strokeText(STORE.brand.subtitle, 28, H * 0.36);
        ctx.fillStyle = '#22211E';
        ctx.fillText(STORE.brand.subtitle, 28, H * 0.36);
        ctx.font = '500 32px "Noto Sans SC", "Microsoft YaHei", sans-serif';
        ctx.strokeStyle = 'rgba(246, 243, 236, 0.90)';
        ctx.lineWidth = 6;
        ctx.strokeText('向下滚动步入长廊，探索五个主题空间  →', 28, H * 0.80);
        ctx.fillStyle = '#534F47';
        ctx.fillText('向下滚动步入长廊，探索五个主题空间  →', 28, H * 0.80);
        ctx.restore();
      },
    });
    Object.assign(layerTags, { baseX: -0.06, baseY: 1.32, baseZ: -1.44, splitX: -0.54, splitY: -0.06, phase: 1.8 });

    for (const lyr of [layerName, layerRole, layerTags]) {
      lyr.mesh.position.set(lyr.baseX, lyr.baseY, lyr.baseZ);
      lyr.mesh.rotation.y = 0.04;
      entranceBrandGroup.add(lyr.mesh);
      brandLayers.push(lyr);
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(redrawSpatialBrandLayers).catch(() => {});
    }
  }
  scene.add(entranceHostGroup);
  scene.add(entranceBrandGroup);

  // 2.8 9 帧自然克制欢迎序列：站立(0) -> 注意(1) -> 抬手迎客(2) -> 温和挥手(3,4,5,4,3) -> 柔和收手(6) -> 自然待机(7)；靠近时切换优雅伸手引导让道(8)
  const HOST_WAVE_SEQ = [0, 0, 1, 2, 3, 4, 5, 4, 3, 4, 5, 4, 3, 6, 7];
  const entranceHost = {
    triggered: false,
    active: false,
    completed: false,
    wavedOnce: false,
    phase: 'hidden', // hidden | waving | idle | yielding | fading | done
    elapsed: 0,
    waveElapsed: 0,
    frame: 0,
    opacity: 0,
    brandOpacity: 0,
    splitAmount: 0,
    baseX: 0.76,
    curX: 0.76,
    z: -1.68,
    textureLoaded: false,
  };

  function setEntranceHostFrame(frameIdx) {
    const f = clamp(Math.floor(frameIdx), 0, 8);
    entranceHost.frame = f;
    if (!entranceHostTex) return;
    const col = f % 3;
    const row = Math.floor(f / 3);
    const inset = 0.0025;
    entranceHostTex.repeat.set(1 / 3 - inset * 2, 1 / 3 - inset * 2);
    entranceHostTex.offset.set(col / 3 + inset, (2 - row) / 3 + inset);
  }

  function triggerEntranceHostOnce() {
    // 首次进入长廊播放一次完整友好挥手；后续在同一会话回到起点第 0 段仍可优雅呈现（可逆空间存在，不在 30m 后续循环段重复）
    entranceHost.active = true;
    entranceHost.completed = false;
    if (!entranceHost.triggered) {
      entranceHost.triggered = true;
      entranceHost.wavedOnce = false;
      entranceHost.phase = 'waving';
      entranceHost.waveElapsed = 0;
      setEntranceHostFrame(reduced ? 4 : 0);
    } else if (entranceHost.phase === 'hidden' || entranceHost.phase === 'done') {
      entranceHost.phase = 'idle';
      setEntranceHostFrame(7);
    }
  }

  function updateEntranceHost(dt) {
    if (!entranceHost.textureLoaded) {
      entranceHostGroup.visible = false;
      entranceBrandGroup.visible = false;
      return;
    }

    // 仅在长廊浏览（Guided / Explore）且位于第 0 起始迎宾段（z ∈ [-4.4, +3.5]）时存在，30m 后续循环段与 Overview/房间内严格隐藏
    const inOriginZone = pos.z >= -4.4 && pos.z <= 3.5;
    const inCorridorContext = (mode === 'guided' || mode === 'explore')
      && (!transition || pos.y < 3.6)
      && inOriginZone;

    if (!inCorridorContext) {
      entranceHost.opacity = lerp(entranceHost.opacity, 0, reduced ? 1 : 1 - Math.exp(-dt * 8.0));
      entranceHost.brandOpacity = lerp(entranceHost.brandOpacity, 0, reduced ? 1 : 1 - Math.exp(-dt * 8.0));
      entranceHostMat.opacity = entranceHost.opacity;
      entranceHostShadowMat.opacity = entranceHost.opacity * 0.9;
      entranceHostGroup.visible = entranceHost.opacity > 0.015;
      for (const lyr of brandLayers) lyr.mat.opacity = entranceHost.brandOpacity;
      entranceBrandGroup.visible = entranceHost.brandOpacity > 0.015;
      if (mode === 'overview' && !transition) {
        entranceHostGroup.visible = false;
        entranceBrandGroup.visible = false;
      }
      return;
    }

    if (!entranceHost.active) {
      entranceHost.active = true;
      entranceHost.phase = entranceHost.wavedOnce ? 'idle' : 'waving';
    }

    entranceHost.elapsed += dt;
    const distZ = pos.z - entranceHost.z; // 起点 ENTRANCE_VIEW_Z(1.05) 时 distZ = +3.0m；0 擦肩；<0 已走过
    const passedHost = distZ < -0.75;
    const approachingClose = distZ <= 2.15 && distZ >= -0.75;

    if (passedHost) {
      entranceHost.phase = 'fading';
    } else if (entranceHost.phase === 'waving') {
      if (!transition) entranceHost.waveElapsed += dt;
      if (reduced) {
        setEntranceHostFrame(entranceHost.waveElapsed < 1.8 ? 4 : 7);
        if (entranceHost.waveElapsed >= 2.2) {
          entranceHost.wavedOnce = true;
          entranceHost.phase = 'idle';
        }
      } else {
        const fps = 9.5;
        const idx = Math.floor(entranceHost.waveElapsed * fps);
        if (idx < HOST_WAVE_SEQ.length) {
          setEntranceHostFrame(HOST_WAVE_SEQ[idx]);
        } else {
          setEntranceHostFrame(7);
          entranceHost.wavedOnce = true;
          entranceHost.phase = 'idle';
        }
      }
    } else {
      entranceHost.phase = approachingClose ? 'yielding' : 'idle';
      setEntranceHostFrame(approachingClose ? 8 : 7);
    }

    // 借鉴 ITom Avatar Dodge + HeroText Split：按真实距离连续计算双向视差开合进度（可逆！）
    let rawSplit = 0;
    if (distZ < 2.25 && distZ > -0.95) {
      rawSplit = clamp((2.25 - distZ) / 2.25, 0, 1);
      rawSplit = rawSplit * (2 - rawSplit); // easeOutQuad
    } else if (distZ <= -0.95) {
      rawSplit = 1;
    }
    const splitDamp = reduced ? 1 : 1 - Math.exp(-dt * 5.2);
    entranceHost.splitAmount = lerp(entranceHost.splitAmount, rawSplit, splitDamp);

    // 右侧人物平滑向右让出中央步道，不参与物理碰撞
    const targetX = entranceHost.baseX + 0.56 * entranceHost.splitAmount;
    const posDamp = reduced ? 1 : 1 - Math.exp(-dt * 4.8);
    entranceHost.curX = lerp(entranceHost.curX, targetX, posDamp);
    entranceHostGroup.position.set(entranceHost.curX, 0, entranceHost.z);

    // 左侧悬浮字标随接近向左优雅视差散开并提前淡出，走入第一扇门前彻底消隐，让出完整长廊视野
    const targetOpacity = passedHost ? 0 : clamp(1 - Math.max(0, -distZ - 0.1) * 1.4, 0, 1);
    const targetBrandOpacity = passedHost ? 0 : clamp(1 - entranceHost.splitAmount * 1.65, 0, 1);
    const opDamp = reduced ? 1 : 1 - Math.exp(-dt * (passedHost ? 6.0 : 5.2));
    entranceHost.opacity = lerp(entranceHost.opacity, targetOpacity, opDamp);
    entranceHost.brandOpacity = lerp(entranceHost.brandOpacity, targetBrandOpacity, opDamp);

    entranceHostMat.opacity = entranceHost.opacity;
    entranceHostShadowMat.opacity = entranceHost.opacity * 0.9;
    entranceHostGroup.visible = entranceHost.opacity > 0.015;

    for (const lyr of brandLayers) {
      const floatY = reduced ? 0 : Math.sin(entranceHost.elapsed * 1.15 + lyr.phase) * 0.008;
      lyr.mesh.position.set(
        lyr.baseX + lyr.splitX * entranceHost.splitAmount,
        lyr.baseY + lyr.splitY * entranceHost.splitAmount + floatY,
        lyr.baseZ
      );
      lyr.mat.opacity = entranceHost.brandOpacity;
    }
    entranceBrandGroup.visible = entranceHost.brandOpacity > 0.015;

    // 柔和注视访客与微呼吸
    const lookAngle = Math.atan2(pos.x - entranceHost.curX, pos.z - entranceHost.z);
    const desiredYaw = clamp(lookAngle, -0.46, 0.46) - entranceHost.splitAmount * 0.14;
    entranceHostGroup.rotation.y = lerp(entranceHostGroup.rotation.y, desiredYaw, reduced ? 1 : 1 - Math.exp(-dt * 5.0));

    if (!reduced && entranceHostMesh) {
      const breath = 1 + Math.sin(entranceHost.elapsed * 2.05) * 0.0045;
      entranceHostMesh.scale.set(1, breath, 1);
    }

    if (passedHost && entranceHost.opacity <= 0.015) {
      entranceHost.completed = true;
    }
  }

  const roomHighlights = {};
  for (const z of zones) {
    const isGarden = z.id === 'courtyard';
    const w = isGarden ? 8.2 : 5.1;
    const d = 5.9;
    const cx = isGarden ? 6.5 : -4.75;
    const geo = new T.EdgesGeometry(new T.BoxGeometry(w, 0.22, d));
    const mat = new T.LineBasicMaterial({ color: 0xa56f58, transparent: true, opacity: 0 });
    const wire = new T.LineSegments(geo, mat);
    wire.position.set(cx, isGarden ? 0.25 : 3.74, z.z);
    overviewStage.add(wire);
    roomHighlights[z.id] = { mat, target: 0 };
  }

  /* ==================== 3. 烘焙房间加载与实体展品/悬挂海报布置（2.5 已彻底清除原水池 Shader） ==================== */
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
          o.userData.overviewHide = true;
          if (/OutOlive/i.test(nm)) {
            o.material = new T.MeshLambertMaterial({ map, alphaTest: 0.36, transparent: false, side: T.DoubleSide, color: 0xffffff });
          } else if (map) {
            o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf6f0e4 });
          } else {
            o.material = new T.MeshLambertMaterial({ color: old?.color || 0x7a6550 });
          }
        } else if (/MonsteraLeaf|Olive|ShelfIvy|Foliage|PlantLeaf|Vine|Lav/i.test(nm)) {
          o.material = new T.MeshLambertMaterial({ map, alphaTest: 0.36, transparent: false, side: T.DoubleSide, color: 0xffffff });
        } else if (/SCREEN__actape|SCREEN__guided-reading/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'guided-reading';
          o.userData.registerKind = 'screen';
          centerMeshOrigin(o);
        } else if (/SCREEN__snug|SCREEN__expression-mirror/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'expression-mirror';
          o.userData.registerKind = 'screen';
          centerMeshOrigin(o);
        } else if (/OpenSketchbook|WallArchMain|Exhibit__workflow-sandbox/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'workflow-sandbox';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/WallProcessNotes/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'lab-research-notes';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/WorkProcessSketch/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'work-process-desk';
          o.userData.registerKind = 'book';
          centerMeshOrigin(o);
        } else if (/NotesTableSpread/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'notes-catalogue-desk';
          o.userData.registerKind = 'book';
          centerMeshOrigin(o);
        } else if (/Exhibit__actape/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = roomId === 'courtyard' ? 'garden-actape' : 'actape';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/Exhibit__snug/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = roomId === 'courtyard' ? 'garden-snug' : 'snug';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/Exhibit__ai-workflow-delivery/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = roomId === 'courtyard' ? 'garden-workflow' : 'ai-workflow-delivery';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/^Exhibit__(thought-0[1-6])$/i.test(nm)) {
          const tid = nm.match(/^Exhibit__(thought-0[1-6])$/i)[1].toLowerCase();
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = tid;
          o.userData.registerKind = (tid === 'thought-04' || tid === 'thought-06') ? 'hanging' : 'poster';
          centerMeshOrigin(o);
        } else if (/^Book__(.+)$/i.test(nm)) {
          const bid = nm.match(/^Book__(.+)$/i)[1];
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = bid;
          o.userData.registerKind = 'book';
          o.userData.isDynamicBookMesh = true;
          // 2.8 nihao 兼容：若内容条目配置了自定义外链封面或主动清空 cover 触发编辑式文字封面，则动态刷新书架封面贴图
          const cItem = STORE.getContent(bid);
          if (cItem && (cItem.forceDynamicCover || (cItem.cover === '' && cItem.coverText))) {
            const resolvedSrc = STORE.resolveCover(cItem);
            if (resolvedSrc) {
              const dynImg = new Image();
              dynImg.crossOrigin = 'anonymous';
              dynImg.onload = () => {
                const dynTex = new T.Texture(dynImg);
                dynTex.colorSpace = T.SRGBColorSpace;
                dynTex.needsUpdate = true;
                o.material.map = dynTex;
                o.material.needsUpdate = true;
              };
              dynImg.src = resolvedSrc;
            }
          }
          centerMeshOrigin(o);
        } else if (/Exhibit__notes/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'essay-chat-to-workbench';
          o.userData.registerKind = 'book';
          centerMeshOrigin(o);
        } else if (/NotesShelfCard/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'note-readwise-breakdown';
          o.userData.registerKind = 'book';
          centerMeshOrigin(o);
        } else if (/Exhibit__about-timeline/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'about-timeline';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/Exhibit__about-craft/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'about-craft';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/Exhibit__about-contact/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'about-contact';
          o.userData.registerKind = 'plaque';
          centerMeshOrigin(o);
        } else if (/Exhibit__about/i.test(nm)) {
          const aboutMap = map || updatedAboutTex;
          o.material = new T.MeshBasicMaterial({ map: aboutMap, side: T.DoubleSide });
          o.userData.exhibitId = 'about-archive';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (map) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf6f0e4 });
        } else {
          o.material = new T.MeshLambertMaterial({ color: old?.color || 0x7a6550 });
        }
      });
      directG.scene.userData.roomDirectId = roomId;
      bodyGrp.add(directG.scene);
    }

    const hitMat = new T.MeshBasicMaterial({ visible: false });

    // Work 方案 A（过程档案室）：若 2.4 direct.glb 已内置三联过程展板则直绑实体；否则降级挂载 2.3 兼容海报
    if (roomId === 'work') {
      let hasV24Work = false;
      bodyGrp.traverse(o => { if (/Exhibit__ai-workflow-delivery/i.test(o.name || '')) hasV24Work = true; });
      if (!hasV24Work) {
        const wfDetail = STORE.getDetail('ai-workflow-delivery');
        const wfContent = STORE.getContent('ai-workflow-delivery');
        const poster = window.RizetInteraction.createHangingPoster({
          objectId: 'ai-workflow-delivery',
          kicker: 'WORK · METHODOLOGY',
          num: '03',
          title: wfContent.title,
          subtitle: wfContent.subtitle,
          backQuote: wfDetail.keyJudgment,
          backPoints: ['真实业务综合交付成本优先', '模块化上下文 + 显性风控门禁', '省广 / 广东新华 / 希扬商业实践沉淀'],
          accent: '#778064',
          width: 0.62,
          height: 0.84,
        });
        poster.position.set(-6.90, 2.15, -10.0);
        poster.rotation.y = Math.PI * 0.5;
        bodyGrp.add(poster);

        const workMethodHit = new T.Mesh(new T.BoxGeometry(1.05, 1.25, 1.55), hitMat);
        workMethodHit.position.set(-6.05, 0.85, -10.05);
        workMethodHit.userData.exhibitId = 'ai-workflow-delivery';
        bodyGrp.add(workMethodHit);
      }
    }

    // Lab 实验工坊：若 2.4 direct.glb 已内置后墙人机边界沙盒主图版则直绑实体，避免冗余叠挂旧海报
    if (roomId === 'lab') {
      let hasV24LabBoard = false;
      bodyGrp.traverse(o => { if (/Exhibit__workflow-sandbox/i.test(o.name || '')) hasV24LabBoard = true; });
      if (!hasV24LabBoard) {
        const sbContent = STORE.getContent('workflow-sandbox');
        const labPoster = window.RizetInteraction.createHangingPoster({
          objectId: 'workflow-sandbox',
          kicker: 'LAB · AGENT BOUNDARY',
          num: '03',
          title: sbContent.title,
          subtitle: sbContent.subtitle,
          backQuote: '按「可逆性 × 影响半径」把多步动作分级，只在不可逆关口停顿 3 秒请人拍板。',
          backPoints: ['支持全自动 / 关键节点 / 逐步三种策略对比', '交互沙盒内置页内 iframe 沉浸体验', '与 Actape 安全机制双向互证'],
          accent: '#a56f58',
          width: 0.58,
          height: 0.78,
        });
        labPoster.position.set(-3.45, 1.82, -6.78);
        labPoster.rotation.y = 0;
        bodyGrp.add(labPoster);
      }
    }

    // 2.4 Garden 全部 9 件展品均已实体建制于 direct.glb 真实可达池畔区，彻底移除 2.3 水池空气热区！
    // Notes 书房：兼容过渡期（Phase 6 重烘 R3 Notes 后 6 本独立杂志 Book__* 将自动直绑）
    if (roomId === 'notes') {
      let hasDirectBooks = false;
      bodyGrp.traverse(o => { if (/^Book__/i.test(o.name || '')) hasDirectBooks = true; });
      if (!hasDirectBooks) {
        const researchHit = new T.Mesh(new T.BoxGeometry(0.55, 1.9, 2.1), hitMat);
        researchHit.position.set(-6.55, 1.85, -23.15);
        researchHit.userData.exhibitId = 'research-vibe-coding';
        bodyGrp.add(researchHit);

        const notesHit = new T.Mesh(new T.BoxGeometry(0.55, 1.9, 2.1), hitMat);
        notesHit.position.set(-6.55, 1.85, -20.85);
        notesHit.userData.exhibitId = 'note-readwise-breakdown';
        bodyGrp.add(notesHit);
      }
    }

    // About 个人档案室：兼容过渡期（Phase 6 重烘 A3 About 后三段实体展板与古铜铭牌将自动直绑）
    if (roomId === 'about') {
      let hasV24About = false;
      bodyGrp.traverse(o => { if (/Exhibit__about-contact/i.test(o.name || '')) hasV24About = true; });
      if (!hasV24About) {
        const storyHit = new T.Mesh(new T.BoxGeometry(0.95, 1.85, 0.95), hitMat);
        storyHit.position.set(-6.40, 1.25, -26.80);
        storyHit.userData.exhibitId = 'about-story';
        bodyGrp.add(storyHit);

        const craftHit = new T.Mesh(new T.BoxGeometry(0.95, 0.90, 2.25), hitMat);
        craftHit.position.set(-6.40, 0.56, -28.45);
        craftHit.userData.exhibitId = 'about-craft';
        bodyGrp.add(craftHit);
      }
    }

    return { body: bodyGrp, roof: roofGrp, manifest };
  }

  /* ==================== 5. 3 段无限长廊循环池 & 资源启动 ==================== */
  const pool = [];
  const distantSegments = [];
  let activeIndex = null;
  let activeDoorPicks = [];
  let activeExhibitPicks = [];
  let recycles = 0;
  let assetsReady = false;
  let lastCullClosedRoomId = null;
  const roomManifests = {};

  function periodIndex(z) { return Math.floor((-1 - z) / PERIOD); }
  function mod(x, n) { return ((x % n) + n) % n; }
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

    // 2.8 房间级动态可见性裁剪：Overview 保持 5 室全可见；进入单间封闭内室且转场结束后隐藏其他非当前内室的高面数 direct 装饰组以省 GPU 开销（零销毁零闪烁）
    const cullClosedRoomId = (!showDioramaOnly && mode === 'room' && !transition && room && room.station.id !== 'courtyard')
      ? room.station.id
      : null;
    lastCullClosedRoomId = cullClosedRoomId;

    for (const seg of pool) {
      seg.group.visible = !showDioramaOnly || seg.index === 0;
      seg.roof.visible = !showDioramaOnly;
      seg.body.traverse(o => {
        if (o.userData && o.userData.overviewHide) o.visible = !showDioramaOnly;
        if (o.userData && o.userData.roomDirectId) {
          o.visible = !cullClosedRoomId || o.userData.roomDirectId === cullClosedRoomId;
        }
      });
      // 2.8 前庭纯净保护：位于起始段前方（z > -2.5）时隐藏 seg.index === -1 上位于 z=+2.0 的上一周期 About 门，避免前庭穿帮
      for (const d of seg.doors) {
        const isBehindOriginAbout = !showDioramaOnly && seg.index === -1 && d.userData.doorId === 'about' && pos.z > -3.5;
        d.visible = !isBehindOriginAbout;
      }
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
    const [skyTex, corManifest, updatedAboutTex, hostSheetTex] = await Promise.all([
      loadTex('assets/sky/mediterranean-sky-dome.jpg', true),
      tryFetchJson('scenes/corridor/manifest.json'),
      loadTex('assets/rooms-v28/about-portrait-hero.png', false)
        .catch(() => loadTex('assets/rooms/plate-about.jpg', false).catch(() => null)),
      loadTex('assets/avatar/host-welcome-v28-sheet.png', true)
        .catch(() => loadTex('assets/avatar/host-welcome-sheet.png', true).catch(() => null)),
    ]);
    if (hostSheetTex) {
      hostSheetTex.minFilter = T.LinearFilter;
      hostSheetTex.magFilter = T.LinearFilter;
      hostSheetTex.generateMipmaps = false;
      hostSheetTex.wrapS = T.ClampToEdgeWrapping;
      hostSheetTex.wrapT = T.ClampToEdgeWrapping;
      entranceHostTex = hostSheetTex;
      entranceHostMat.map = hostSheetTex;
      entranceHostMat.needsUpdate = true;
      entranceHost.textureLoaded = true;
      setEntranceHostFrame(0);
    }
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
        o.material = new T.MeshLambertMaterial({ map, alphaTest: 0.36, transparent: false, side: T.DoubleSide, color: 0xffffff });
      });
      unitBody.add(folG.scene);
      distantTemplate.add(folG.scene.clone(true));
    }

    // 加载 5 个主题房间
    const roomIds = ['lab', 'work', 'courtyard', 'notes', 'about'];
    const loadedRooms = await Promise.all(roomIds.map(id => loadBakedRoom(id, updatedAboutTex)));
    for (let i = 0; i < roomIds.length; i++) {
      const res = loadedRooms[i];
      if (!res) continue;
      unitBody.add(res.body);
      unitRoof.add(res.roof);
      roomManifests[roomIds[i]] = res.manifest;
    }

    // 在长廊 Lab 与 Work 门之间的石膏墙面挂装一幅长廊策展悬挂海报（指向深度文章《从对话框到工作台》）
    const essayContent = STORE.getContent('essay-chat-to-workbench');
    const essayDetail = STORE.getDetail('essay-chat-to-workbench');
    const corridorPoster = window.RizetInteraction.createHangingPoster({
      objectId: 'essay-chat-to-workbench',
      kicker: 'NOTES · ESSAY',
      num: '04',
      title: '从对话框到工作台',
      subtitle: essayContent.summary,
      backQuote: essayDetail.quote,
      backPoints: ['选中即上下文，省去反复口头复述', '修改即原地对比，Diff 一次确认', '对话退居逃生通道，对象重回主角'],
      accent: '#594536',
      width: 0.64,
      height: 0.86,
    });
    corridorPoster.position.set(-1.97, 1.66, -6.10);
    corridorPoster.rotation.y = Math.PI * 0.5;
    unitBody.add(corridorPoster);

    // 加载 5 扇实体门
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
              color: 0xf4eee2,
              emissive: new T.Color(0x000000),
              emissiveIntensity: 0,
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

    // 实例化 3 段循环池 + 绑定所有真实场景物件到 InteractionManager
    for (let i = 0; i < 3; i++) {
      const group = new T.Group();
      const body = unitBody.clone(true);
      const roof = unitRoof.clone(true);
      const doors = [];

      // 为每一段独立克隆画作/屏幕/海报材质并注册至统一四态交互系统（严禁在 userData 存 Object3D 引用！）
      body.traverse(o => {
        if (o.userData?.isHangingPoster) {
          const sheet = o.children.find(c => c.userData?.isPosterSheet);
          if (sheet) {
            let frontMat = null;
            sheet.traverse(child => {
              if (child.isMesh && child.material?.userData?.isSketchReveal) {
                const mc = child.material.clone();
                mc.uniforms = {
                  uMap: { value: child.material.uniforms.uMap.value },
                  uReveal: { value: 0.44 },
                  uGlow: { value: 0.0 },
                };
                child.material = mc;
                frontMat = mc;
              }
            });
            interactionMgr.registerPoster(o, sheet, frontMat);
          }
        } else if (o.isMesh && o.userData?.registerKind) {
          const rk = o.userData.registerKind;
          interactionMgr.registerExhibitMesh(o, o.userData.exhibitId, rk === 'painting' ? 'poster' : rk);
        }
      });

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
          hoverGlow: 0,
          handlePress: 0,
          handleMeshes: [],
          faceMats: [],
        };
        pivot.rotation.y = pivot.userData.baseYaw;
        const doorClone = doorTemplates[z.id].clone(true);
        doorClone.traverse(m => {
          if (m.isMesh && m.userData.doorFace) {
            m.material = m.material.clone();
            pivot.userData.faceMats.push(m.material);
          }
          if (m.isMesh && /HandleBar/i.test(m.name || '')) {
            m.userData.origRotZ = m.rotation.z;
            m.userData.origPosY = m.position.y;
            pivot.userData.handleMeshes.push(m);
          }
        });
        pivot.add(doorClone);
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

    // 房间材质与着色器 GPU 预热
    const warmStart = performance.now();
    syncSegments(ORIGIN, false);
    camera.position.set(0, EYE, -14);
    camera.lookAt(-5, 1.4, -14);
    try { renderer.compile(scene, camera); } catch {}
    warmupMs = Math.round(performance.now() - warmStart);

    assetsReady = true;
    syncSegments(ORIGIN, true);
    applyOverviewCameraInstant();
    bootMs = Math.round(performance.now() - bootStartMs);
    $('#loader').classList.add('done');
    handleHashRoute(true);
  }

  /* ==================== 6. 统一相机状态机与纯第一人称 Explore 集成 ==================== */
  let camState = 'Overview';
  let mode = 'overview'; // overview | guided | room | explore | reading
  let navMode = 'guided'; // 首次访问默认 Guided 空间导览
  let p = 0;
  let targetP = 0;
  let enteredDeepCorridor = false;
  let overviewExitAccum = 0;
  let customCameraLock = false;

  // 第一人称动态门通行检查：在 Explore 模式下靠近任意门自动开启或角度 >= 30° 即可穿门通行
  function isDoorPassableForExplore(doorId, worldZ) {
    for (const seg of pool) {
      for (const door of seg.doors) {
        const d = door.userData;
        if (d.doorId !== doorId) continue;
        const wz = d.stationZ + seg.group.position.z;
        if (Math.abs(wz - worldZ) < 3.5) {
          return Math.abs(d.angle) >= 0.45;
        }
      }
    }
    return false;
  }

  const exploreCtrl = new window.RizetExplore.FirstPersonExploreController(canvas, reduced, {
    isDoorPassable: isDoorPassableForExplore,
    onPointerLockChange: locked => {
      syncExploreUI();
      if (!locked) {
        hideObjectTag(true);
        hideCrosshairLabel();
      }
    },
  });

  // 光学中心偏移（桌面首页建筑稳居右侧 ~71%）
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

  const orbitTarget = V(0.5, 0.8, -16.0);
  const orbit = {
    az: 0.62,
    el: 0.52,
    radius: overviewDesktopRadius(),
    targetAz: 0.62,
    targetEl: 0.52,
    targetRadius: overviewDesktopRadius(),
  };

  // Guided 长廊免拖拽自由观察、独立门口自动注视偏移与滚轮平滑回正
  let corridorLookYaw = 0;
  let corridorLookPitch = 0;
  let corridorTargetYaw = 0;
  let corridorTargetPitch = 0;
  let corridorManualHold = false;
  let recenteringLook = false;
  let queuedCorridorWheel = 0;
  let hasCorridorScrolled = false;

  // 2.6 独立的门口自动注视偏移（不覆盖手动观察变量，手动观察优先级更高）
  let doorAutoYaw = 0;
  let doorAutoPitch = 0;
  let doorAutoTargetYaw = 0;
  let doorAutoTargetPitch = 0;
  let doorAutoBlend = 0;
  let manualLookLastMoveAt = 0;
  let lastPointerMoveXY = null;
  let pointerOnDoorPreview = false;

  // 2.6 精准单门控制目标（仅当前进入/所在/退出房间对应的唯一门扇执行开启）
  let activeDoorTarget = null; // { roomId, worldZ, entering, leaving, progress }

  // 2.7 门口六态状态机：IDLE → APPROACHING → ALIGNING → PREVIEW → ENTERING → ROOM
  const doorFocus = {
    state: 'IDLE',
    stage: 'none', // none | compact | full
    doorKey: null,
    roomId: null,
    worldZ: null,
    side: 0,
    ahead: 99,
    turnProgress: 0,
    previewReadyAt: 0,
    manualOverride: false,
    forcedByClick: false,
    doorPivot: null,
    previewScreenRect: null,
    mappedOnDoor: false,
    faceAlignmentDot: 0,
    doorAngleDeg: 0,
  };

  // 2.7 独立门口正面预览相机覆盖控制器（ALIGNING / PREVIEW / RESTORING 期间独占相机，不污染长廊轨道 p/targetP）
  const doorCameraOverride = {
    active: false,
    phase: 'idle', // idle | aligning | preview | restoring
    doorKey: null,
    roomId: null,
    worldZ: null,
    side: 0,
    pivot: null,
    elapsed: 0,
    duration: 0.84,
    fromPos: V(0, EYE, ORIGIN),
    toPos: V(0, EYE, ORIGIN),
    fromLook: V(0, EYE, ORIGIN - 1),
    toLook: V(0, EYE, ORIGIN - 1),
    fromFov: 44,
    toFov: 50,
    fromOffset: 0,
    toOffset: 0,
    faceNormal: V(1, 0, 0),
    origPos: V(0, EYE, ORIGIN),
    origLook: V(0, EYE, ORIGIN - 1),
    origFov: 44,
    origViewOffsetWeight: 0,
    origP: 0,
    origTargetP: 0,
    origCorridorYaw: 0,
    origCorridorPitch: 0,
    origCorridorTargetYaw: 0,
    origCorridorTargetPitch: 0,
    origCorridorManualHold: false,
    origMode: 'guided',
    origExploreState: null,
  };

  // 2.6 方案 A 滚轮会话分段（连续滚动经过；停顿 >= 500ms 后再次向下滚动才进入）
  const WHEEL_IDLE_MS = 500;
  const wheelSession = {
    lastEventAt: 0,
    sessionStartedAt: 0,
    startedWhilePreviewReady: false,
    hasMovedCorridor: false,
    enteredThisSession: false,
    gestureCount: 0,
  };

  let room = null;
  let roomReturnP = 0;
  const pos = camera.position;
  const look = V(0, EYE, -16);
  const ray = new T.Raycaster();
  const pointerNDC = new T.Vector2();

  let transition = null;
  let transitionSeq = 0;
  let preReadSnapshot = null;
  let preFocusSnapshot = null;

  let overviewGuideDismissed = false;
  let corridorGuideShown = false;
  let corridorGuideTimer = 0;
  let pointerState = null;

  // 实体门悬停跟踪
  let hoveredDoorId = null;
  let hoveredDoorWorldZ = null;

  // 建筑全览图纸标签预览状态
  let overviewSelectedRoomId = null;

  // 浮层管理状态
  let hoveredExhibit = null;
  let hoveredExhibitObj = null;
  let pendingHoverId = null;
  let pendingHoverObj = null;
  let pendingHoverPos = { x: 0, y: 0 };
  let hoverShowTimer = 0;
  let hoverHideTimer = 0;
  let pointerOnPreview = false;

  let activeObjectDetailId = null;
  let objectDetailSuspended = false;
  let activeDemoId = null;
  let demoReturnTo = 'space';
  let readerReturnTo = 'space';
  let activeRoomDrawerId = null;
  let readerRenderSeq = 0;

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

  function evalCubic(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const u2 = u * u;
    const t2 = t * t;
    return V(
      u2 * u * p0.x + 3 * u2 * t * p1.x + 3 * u * t2 * p2.x + t2 * t * p3.x,
      u2 * u * p0.y + 3 * u2 * t * p1.y + 3 * u * t2 * p2.y + t2 * t * p3.y,
      u2 * u * p0.z + 3 * u2 * t * p1.z + 3 * u * t2 * p2.z + t2 * t * p3.z
    );
  }

  function startTransition({ duration, fromPos, midPos, cubicPos = null, toPos, fromLook, midLook = null, toLook, fromFov, toFov, fromOffset, toOffset, stateDuring = 'RoomTransition', onProgress, onDone }) {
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
      cubicPos: cubicPos ? cubicPos.map(pt => pt.clone()) : null,
      toPos: toPos.clone(),
      fromLook: fromLook.clone(),
      midLook: midLook ? midLook.clone() : null,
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

  function isOverlayBlocking3D() {
    // 2.6：新门前预览 #doorPreview 为非模态交互层，绝不阻断滚轮、鼠标与 WASD
    return !demoOverlay.hidden || !readerOverlay.hidden || !objectDetailEl.hidden
      || !roomDrawerEl.hidden || spacesMap.isOpen;
  }

  function syncExploreUI() {
    const isExp = mode === 'explore' && !transition;
    const blocked = isOverlayBlocking3D();
    const isMob = innerWidth < 780;

    // 准星仅在桌面 Pointer Lock 激活且无遮挡面板时显现
    const showCrosshair = isExp && !blocked && exploreCtrl.pointerLocked && !isMob;
    exploreCrosshair.hidden = !showCrosshair;

    // 主动门控条：点击 Explore 直接在同事件申请锁定；成功或申请中不显示额外提示条；
    // 仅在浏览器拒绝、不支持或主动 Esc 释放时轻柔显现降级提示条（绝不阻断 WASD 与左键拖动环视，不含 180°/360° 视角选择按钮）
    const showGate = isExp && !blocked && !exploreCtrl.pointerLocked && !exploreCtrl.pendingPointerLock && !isMob;
    exploreGate.hidden = !showGate;
    if (showGate) {
      $('#exploreStartBtn').textContent = exploreCtrl.pointerLockFailed
        ? '重试接管鼠标'
        : (exploreCtrl.userExitedLock ? '重新接管鼠标' : '接管鼠标控制');
    }

    // 移动端 Explore 显示方向垫与跳跃键（不强制 Pointer Lock）
    mobilePad.hidden = !(isExp && !blocked && isMob);

    // Explore 漫游进某房间时，顶部 #roomBar 同步允许查看本室全部内容
    if (isExp) {
      const zId = exploreCtrl.currentZoneId;
      const inNamedRoom = zId && zId !== 'corridor';
      $('#roomBar').hidden = !inNamedRoom;
      if (inNamedRoom) {
        const st = STORE.getRoom(zId);
        if (st) {
          room = { station: st, z: nearestWorldZ(st.z, exploreCtrl.feetPos.z) };
          document.body.dataset.room = st.id;
        }
      } else {
        delete document.body.dataset.room;
      }
    }
  }

  function hideCrosshairLabel() {
    exploreCrosshair.classList.remove('is-interactive');
    crosshairLabel.hidden = true;
  }

  function setNavModePreference(next, applyNow = false, opts = {}) {
    navMode = next === 'explore' ? 'explore' : 'guided';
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
    if (primaryBtn) primaryBtn.textContent = navMode === 'explore' ? '进入自由探索' : '进入长廊';
    const hintText = $('#overviewHintText');
    if (hintText) {
      hintText.textContent = navMode === 'explore'
        ? '移动鼠标观察建筑 · 按 WASD 或点击进入第一人称空间'
        : '移动鼠标观察建筑 · 滚动进入长廊 · 按 WASD 自由探索';
    }
    if (!applyNow || mode === 'reading' || isOverlayBlocking3D()) return;
    if (doorCameraOverride.active) {
      cancelDoorCameraOverride({ restoreOffset: true, keepCurrentPose: true });
    }

    if (navMode === 'explore') {
      // 2.6 P0：在同一用户交互事件中同步预申请 Pointer Lock，防止异步转场后浏览器拒绝锁定
      const shouldReqLock = opts.requestLock !== false;
      if (shouldReqLock) {
        exploreCtrl.requestLock({ allowBeforeActive: true });
      }
      if (mode === 'overview') {
        enterCorridorFromOverview({ enterExploreAfter: true, preservePointerLock: shouldReqLock });
      } else if (mode === 'guided' || mode === 'room') {
        activateFirstPersonExplore({ preserveLockFailure: true });
      } else if (mode === 'explore') {
        syncExploreUI();
      }
    } else {
      if (mode === 'explore') {
        exitExploreToGuided();
      } else {
        exploreCtrl.releaseLock();
      }
    }
  }

  let wheelSwitchCooldownUntil = 0;
  let pendingFirstKeyPulse = null; // 首次从全景按 WASD 切入 Explore 时保留的首键移动脉冲，绝不吞键！
  let roomLookYawOffset = 0;
  let roomLookPitchOffset = 0;
  let roomTargetYawOffset = 0;
  let roomTargetPitchOffset = 0;
  // 2.7 Garden Guided 完整 360° 自由环视独立累积角（绝不回弹、不与悬停视差互相覆盖）
  let roomDragYaw = 0;
  let roomDragPitch = 0;
  let roomTargetDragYaw = 0;
  let roomTargetDragPitch = 0;

  function activateFirstPersonExplore(opts = {}) {
    if (transition && !opts.forceInterrupt) return;
    if (opts.forceInterrupt) cancelTransition();
    resetDoorFocus();
    hideOverviewPreview();
    collapseIsland(true);
    const zoneHint = room ? room.station.id : 'corridor';
    syncSegments(pos.z, false);
    const keepKeys = opts.initialKey ? [opts.initialKey] : [];
    exploreCtrl.enterAt(pos, look, zoneHint, {
      preserveKeys: keepKeys,
      autoStarted: Boolean(opts.fromWASD || exploreCtrl.pointerLocked || exploreCtrl.pendingPointerLock),
      preserveLockFailure: Boolean(opts.preserveLockFailure),
      preserveAngles: Boolean(opts.preserveAngles),
    });
    navMode = 'explore';
    document.body.dataset.navMode = 'explore';
    $('#modeGuided')?.classList.remove('is-active');
    $('#modeGuided')?.setAttribute('aria-pressed', 'false');
    $('#modeExplore')?.classList.add('is-active');
    $('#modeExplore')?.setAttribute('aria-pressed', 'true');
    setModeUI('explore', room?.station || null);
    camera.fov = innerWidth < 780 ? 62 : 56;
    applyCameraViewOffset(0);
    camera.updateProjectionMatrix();
    syncExploreUI();
  }

  // P0 核心：任意可空间操作状态按 W/A/S/D 立即自动进入自由探索，且保留首次按键产生有效移动！
  function enterExploreByWASD(key) {
    if (mode === 'reading' || isOverlayBlocking3D()) return;
    const k = key.toLowerCase();

    if (mode === 'overview') {
      dismissOverviewGuide();
      hideOverviewPreview();
      collapseIsland(true);
      // 从高空建筑全景选安全落点（长廊入口安全点），平滑切入第一人称并确保首键必定产生真实位移！
      const safePos = V(0.0, EYE, -1.55);
      const safeLook = V(0.0, EYE, -15.55);
      const midPos = V(0.6, 3.6, 2.8);
      p = targetP = progressFor(safePos.z);
      pendingFirstKeyPulse = { key: k, until: performance.now() + 820 };
      setModeUI('guided');
      let switched = false;
      startTransition({
        duration: 0.48,
        fromPos: pos,
        midPos,
        toPos: safePos,
        fromLook: look,
        toLook: safeLook,
        fromFov: camera.fov,
        toFov: innerWidth < 780 ? 62 : 56,
        fromOffset: viewOffsetWeight,
        toOffset: 0,
        onProgress: t => {
          if (!switched && t > 0.35) {
            switched = true;
            syncSegments(safePos.z, false);
            triggerEntranceHostOnce();
          }
        },
        onDone: () => {
          syncSegments(safePos.z, false);
          pos.copy(safePos);
          look.copy(safeLook);
          activateFirstPersonExplore({ initialKey: k, fromWASD: true, forceInterrupt: true });
          // 若用户在 0.48s 过渡内已松手，自动补足一段极短的首步位移冲量，确保首次按键绝不白按！
          if (!exploreCtrl.keys.has(k) && pendingFirstKeyPulse?.key === k) {
            exploreCtrl.keys.add(k);
            setTimeout(() => {
              if (pendingFirstKeyPulse?.key === k) {
                exploreCtrl.keys.delete(k);
                pendingFirstKeyPulse = null;
              }
            }, 220);
          }
        },
      });
      return;
    }

    // 若正处于可接管的室内/长廊转场中，直接中断转场就地无缝接管（高空除外）
    if (transition) {
      if (pos.y > 3.2) return;
      cancelTransition();
    }

    // Guided Corridor 或 Guided Room：直接原地保留当前位置与朝向无缝切入第一人称 Explore 并立即消费首键！
    activateFirstPersonExplore({ initialKey: k, fromWASD: true, forceInterrupt: true });
  }

  function exitExploreToGuided(wheelDelta = 0) {
    const zId = exploreCtrl.currentZoneId;
    const curZ = exploreCtrl.feetPos.z;
    const curCamPos = pos.clone();
    const curCamLook = look.clone();
    exploreCtrl.leave();
    navMode = 'guided';
    document.body.dataset.navMode = 'guided';
    $('#modeGuided')?.classList.add('is-active');
    $('#modeGuided')?.setAttribute('aria-pressed', 'true');
    $('#modeExplore')?.classList.remove('is-active');
    $('#modeExplore')?.setAttribute('aria-pressed', 'false');
    // 首次滚轮负责平滑切换，设置短暂防抖防止一次滚轮触发多次跳变
    if (wheelDelta !== 0) wheelSwitchCooldownUntil = performance.now() + 260;
    syncExploreUI();

    if (zId && zId !== 'corridor') {
      const st = STORE.getRoom(zId);
      const wz = nearestWorldZ(st.z, curZ);
      let nearestStopIdx = 0;
      if (st.id === 'courtyard') {
        let bestD = Infinity;
        for (let i = 0; i < COURTYARD_GUIDED_STOPS.length; i++) {
          const sp = courtyardGuidePose(st, wz, i);
          const d = sp.position.distanceTo(curCamPos);
          if (d < bestD) { bestD = d; nearestStopIdx = i; }
        }
      }
      const dest = roomCameraPose(st, wz, nearestStopIdx);
      room = { station: st, z: wz, ...dest, baseTarget: dest.target.clone(), guideIndex: nearestStopIdx };
      activeDoorTarget = { roomId: st.id, worldZ: wz, entering: false, leaving: false, progress: 1 };
      roomReturnP = progressFor(wz + 3.6);
      roomLookYawOffset = roomTargetYawOffset = 0;
      roomLookPitchOffset = roomTargetPitchOffset = 0;
      roomDragYaw = roomTargetDragYaw = 0;
      roomDragPitch = roomTargetDragPitch = 0;
      setModeUI('room', st);
      startTransition({
        duration: 0.44,
        fromPos: curCamPos,
        midPos: curCamPos.clone().lerp(dest.position, 0.5),
        toPos: dest.position,
        fromLook: curCamLook,
        toLook: dest.target,
        fromFov: camera.fov,
        toFov: dest.fov,
        onDone: () => { camState = 'GuidedRoom'; },
      });
    } else {
      room = null;
      activeDoorTarget = null;
      // 严格按当前精确世界坐标与所属 30m 长廊循环段就近衔接，绝不跳首页/起点、绝不跨错循环段！
      p = targetP = progressFor(curZ);
      if (p > 0.22) enteredDeepCorridor = true;
      hasCorridorScrolled = true;
      corridorLookYaw = corridorTargetYaw = 0;
      corridorLookPitch = corridorTargetPitch = 0;
      doorAutoYaw = doorAutoPitch = doorAutoTargetYaw = doorAutoTargetPitch = doorAutoBlend = 0;
      corridorManualHold = false;
      recenteringLook = false;
      queuedCorridorWheel = 0;
      resetDoorFocus();
      const destPos = curvePoint(p);
      const destLook = destPos.clone().add(V(0, 0, -14));
      setModeUI('guided');
      startTransition({
        duration: 0.42,
        fromPos: curCamPos,
        midPos: curCamPos.clone().lerp(destPos, 0.5),
        toPos: destPos,
        fromLook: curCamLook,
        toLook: destLook,
        fromFov: camera.fov,
        toFov: innerWidth < 780 ? 58 : 44,
        onDone: () => { camState = 'GuidedCorridor'; },
      });
    }
  }

  function dismissOverviewGuide() {
    if (overviewGuideDismissed) return;
    overviewGuideDismissed = true;
    $('#overviewHint')?.classList.add('is-dismissed');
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
    const inRoom = newMode === 'room';
    $('#overviewHero').classList.toggle('is-hidden', !isOverview);
    $('#overviewCallouts').classList.toggle('is-hidden', !isOverview);
    $('#calloutSvg').classList.toggle('is-hidden', !isOverview);
    $('#roomBar').hidden = !inRoom;
    const isl = $('#island');
    if (isl) isl.hidden = isOverview || newMode === 'reading';

    if (!isOverview) hideOverviewPreview();
    if (newMode !== 'guided') {
      hideDoorPreview();
      if (newMode !== 'room') {
        resetDoorFocus();
        hideRoomWelcome(true);
      }
    } else {
      hideRoomWelcome(true);
    }
    if (newMode === 'overview' || newMode === 'reading') hideObjectTag(true);
    syncExploreUI();
    updateIslandState();
  }

  function enterCorridorFromOverview({ enterExploreAfter = false, targetZ = ENTRANCE_VIEW_Z, preservePointerLock = false } = {}) {
    if (transition) return;
    dismissOverviewGuide();
    hideOverviewPreview();
    collapseIsland(true);
    // 若本次转场是为了直接进入第一人称 Explore，绝不释放刚刚在用户点击事件中预申请的 Pointer Lock
    if (enterExploreAfter || preservePointerLock) {
      exploreCtrl.active = false;
      exploreCtrl.clearInput();
    } else {
      exploreCtrl.leave();
    }
    p = targetP = progressFor(targetZ);
    enteredDeepCorridor = p > 0.22;
    hasCorridorScrolled = p > 0.04;
    overviewExitAccum = 0;
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    doorAutoYaw = doorAutoPitch = doorAutoTargetYaw = doorAutoTargetPitch = doorAutoBlend = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;
    activeDoorTarget = null;
    resetDoorFocus();

    const targetPos = curvePoint(p);
    const targetLook = targetPos.clone().add(V(0, 0, -14));
    const midPos = V(0.5, 4.2, targetPos.z + 5.2);
    const targetFov = innerWidth < 780 ? 58 : 44;

    setModeUI('guided');
    let switchedToCorridor = false;
    startTransition({
      duration: 1.06,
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
          syncSegments(targetPos.z, false);
          if (Math.abs(targetPos.z - ENTRANCE_VIEW_Z) < 2.6 || Math.abs(targetPos.z - ORIGIN) < 2.6) triggerEntranceHostOnce();
        }
      },
      onDone: () => {
        syncSegments(targetPos.z, false);
        if (enterExploreAfter || navMode === 'explore') {
          activateFirstPersonExplore({ preserveLockFailure: true });
        } else {
          camState = 'GuidedCorridor';
          showCorridorGuideOnce();
        }
      },
    });
  }

  function jumpToWaypoint(waypointId) {
    const wp = STORE.waypoints[waypointId];
    if (!wp || transition) return;
    closeAllOverlays(true);
    const wasOverview = mode === 'overview';
    const wasExplore = mode === 'explore';
    if (wasOverview) {
      enterCorridorFromOverview({ enterExploreAfter: navMode === 'explore', targetZ: wp.z });
      return;
    }
    if (wasExplore) exploreCtrl.leave();
    room = null;
    p = targetP = progressFor(wp.z);
    enteredDeepCorridor = waypointId === 'corridor';
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;
    const destPos = curvePoint(p);
    const destLook = destPos.clone().add(V(0, 0, -14));
    setModeUI('guided');
    syncSegments(destPos.z, false);
    startTransition({
      duration: 0.78,
      fromPos: pos,
      midPos: pos.clone().lerp(destPos, 0.5),
      toPos: destPos,
      fromLook: look,
      toLook: destLook,
      fromFov: camera.fov,
      toFov: innerWidth < 780 ? 58 : 44,
      onDone: () => {
        syncSegments(destPos.z, false);
        if (wasExplore || navMode === 'explore') activateFirstPersonExplore();
        else camState = 'GuidedCorridor';
      },
    });
  }

  function returnToOverview() {
    if (mode === 'overview' && !transition && !isOverlayBlocking3D()) return;
    closeAllOverlays(true);
    cancelTransition();
    collapseIsland(true);
    exploreCtrl.leave();
    room = null;
    activeDoorTarget = null;
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    doorAutoYaw = doorAutoPitch = doorAutoTargetYaw = doorAutoTargetPitch = doorAutoBlend = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;
    resetDoorFocus();
    hideRoomWelcome(true);
    const compact = isCompactOverview();
    orbit.targetRadius = compact ? (innerWidth < 780 ? 52.0 : 48.0) : overviewDesktopRadius();
    orbit.targetEl = compact ? 0.62 : 0.52;
    const toPos = getOrbitPos(orbit.az, orbit.targetEl, orbit.targetRadius);
    const midPos = V(pos.x * 0.5 + toPos.x * 0.5, Math.max(pos.y + 6.5, 10.5), pos.z * 0.4 + toPos.z * 0.6);

    setModeUI('overview');
    clearUrlHashIfManaged();
    let switchedToDiorama = false;
    startTransition({
      duration: 1.02,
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

  // 2.8 全站五房间统一多视点导览配置（保留 Garden 2.7 四视点零改动，补齐 Lab / Work / Notes / About 多视点空间聚焦！）
  const COURTYARD_GUIDED_STOPS = [
    {
      id: 'overview',
      label: '庭院主览',
      position: [5.30, 1.56, -15.10],
      target: [5.55, 1.42, -18.45],
      fov: 58,
      mobileFov: 66,
    },
    {
      id: 'exhibits',
      label: 'Actape 主展墙',
      position: [3.28, 1.56, -15.35],
      target: [3.41, 1.52, -18.88],
      fov: 54,
      mobileFov: 62,
    },
    {
      id: 'archive',
      label: 'Archive 卫星桌',
      position: [5.72, 1.56, -18.75],
      target: [7.60, 1.04, -19.65],
      fov: 52,
      mobileFov: 60,
    },
    {
      id: 'sculpture',
      label: '东翼展碑与南翼',
      position: [5.42, 1.56, -15.45],
      target: [7.10, 1.36, -13.95],
      fov: 54,
      mobileFov: 62,
    },
  ];

  const ROOM_GUIDED_STOPS = {
    lab: [
      { id: 'overview', label: '工坊总览', position: [-2.62, 1.46, -3.72], target: [-6.35, 1.24, -4.18], fov: 60, mobileFov: 68 },
      { id: 'guided-reading', label: '引导阅读屏', position: [-3.98, 1.36, -3.96], target: [-5.32, 0.98, -4.18], fov: 46, mobileFov: 56 },
      { id: 'expression-mirror', label: '表达练习镜', position: [-4.05, 1.34, -4.58], target: [-5.42, 1.02, -4.74], fov: 44, mobileFov: 54 },
      { id: 'workflow-sandbox', label: '边界沙盒与手稿', position: [-3.82, 1.52, -4.08], target: [-6.88, 1.62, -4.22], fov: 48, mobileFov: 58 },
    ],
    work: [
      { id: 'overview', label: '案例室总览', position: [-2.68, 1.56, -10.00], target: [-6.90, 1.50, -10.00], fov: 56, mobileFov: 66 },
      { id: 'actape', label: 'Actape 案例', position: [-4.32, 1.64, -8.52], target: [-6.95, 1.82, -8.46], fov: 46, mobileFov: 56 },
      { id: 'snug', label: 'Snug 案例', position: [-4.32, 1.64, -10.00], target: [-6.95, 1.82, -10.00], fov: 46, mobileFov: 56 },
      { id: 'ai-workflow-delivery', label: 'AI 工作流与架构台', position: [-4.12, 1.54, -11.35], target: [-6.85, 1.62, -11.45], fov: 50, mobileFov: 60 },
    ],
    courtyard: COURTYARD_GUIDED_STOPS,
    notes: [
      { id: 'overview', label: '阅览室总览', position: [-2.68, 1.54, -22.25], target: [-6.75, 1.46, -21.95], fov: 56, mobileFov: 66 },
      { id: 'shelf', label: '出版物档案墙', position: [-4.22, 1.48, -22.02], target: [-6.78, 1.44, -22.00], fov: 50, mobileFov: 60 },
      { id: 'desk', label: '中央阅览目录桌', position: [-3.65, 1.48, -20.85], target: [-4.72, 0.84, -21.45], fov: 48, mobileFov: 58 },
    ],
    about: [
      { id: 'overview', label: '品牌展厅总览', position: [-2.65, 1.52, -28.00], target: [-6.85, 1.50, -28.00], fov: 56, mobileFov: 66 },
      { id: 'portrait', label: '肖像与经历主墙', position: [-4.18, 1.66, -28.00], target: [-6.96, 1.82, -28.00], fov: 48, mobileFov: 58 },
      { id: 'contact', label: '边柜联系信函', position: [-4.95, 1.30, -28.00], target: [-6.54, 0.88, -28.00], fov: 44, mobileFov: 54 },
    ],
  };

  let roomGuideWheelTimer = 0;
  let roomGuideWheelDelta = 0;

  function getStopsForRoom(roomId) {
    return ROOM_GUIDED_STOPS[roomId] || null;
  }

  function roomStopPose(station, worldZ, guideIndex = 0) {
    const stops = getStopsForRoom(station.id);
    const portrait = innerWidth < 780;
    const dz = worldZ - station.z;
    if (stops && stops.length) {
      const stop = stops[clamp(guideIndex, 0, stops.length - 1)];
      return {
        position: V(stop.position[0], stop.position[1], stop.position[2] + dz),
        target: V(stop.target[0], stop.target[1], stop.target[2] + dz),
        fov: portrait ? (stop.mobileFov || stop.fov + 8) : stop.fov,
      };
    }
    const custom = roomManifests[station.id]?.camera;
    if (custom && !portrait) {
      return {
        position: V(custom.position[0], custom.position[1], custom.position[2] + dz),
        target: V(custom.target[0], custom.target[1], custom.target[2] + dz),
        fov: custom.fov || 56,
      };
    }
    return { position: V(portrait ? -2.15 : -2.65, 1.54, worldZ + 0.15), target: V(-6.8, 1.48, worldZ), fov: portrait ? 66 : 56 };
  }

  function roomCameraPose(station, worldZ, guideIndex = 0) {
    return roomStopPose(station, worldZ, guideIndex);
  }

  let lastGuideNavRoomId = null;

  function syncCourtyardGuideNav() {
    const nav = $('#courtyardGuideNav');
    if (!nav) return;
    const rid = room?.station?.id || null;
    const stops = rid ? getStopsForRoom(rid) : null;
    const visible = mode === 'room'
      && navMode === 'guided'
      && Boolean(stops && stops.length > 1)
      && !transition
      && !isOverlayBlocking3D();
    nav.hidden = !visible;
    if (!visible) return;

    if (lastGuideNavRoomId !== rid || nav.children.length !== stops.length) {
      lastGuideNavRoomId = rid;
      nav.replaceChildren();
      stops.forEach((st, idx) => {
        const btn = document.createElement('button');
        btn.className = 'courtyard-guide-dot';
        btn.type = 'button';
        btn.dataset.courtyardStop = String(idx);
        btn.dataset.roomStop = String(idx);
        btn.dataset.label = `${String(idx + 1).padStart(2, '0')} · ${st.label}`;
        btn.setAttribute('aria-label', `${room.station.label} 视点 ${idx + 1}：${st.label}`);
        btn.addEventListener('click', () => setRoomGuideStop(idx));
        nav.append(btn);
      });
    }

    const activeIndex = room.guideIndex ?? 0;
    nav.querySelectorAll('.courtyard-guide-dot').forEach(button => {
      const active = Number(button.dataset.roomStop ?? button.dataset.courtyardStop) === activeIndex;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function setRoomGuideStop(index) {
    if (mode !== 'room' || navMode !== 'guided' || !room || transition) return false;
    const stops = getStopsForRoom(room.station.id);
    if (!stops || !stops.length) return false;
    const nextIndex = clamp(Math.round(index), 0, stops.length - 1);
    if (nextIndex === (room.guideIndex ?? 0)) return true;

    const dest = roomStopPose(room.station, room.z, nextIndex);
    const fromPos = pos.clone();
    const fromLook = look.clone();
    const midPos = fromPos.clone().lerp(dest.position, 0.5).add(V(0, room.station.id === 'courtyard' ? 0.18 : 0.06, 0));
    const midLook = fromLook.clone().lerp(dest.target, 0.5);

    room.guideIndex = nextIndex;
    room.position = dest.position.clone();
    room.target = dest.target.clone();
    room.baseTarget = dest.target.clone();
    room.fov = dest.fov;
    roomLookYawOffset = roomTargetYawOffset = 0;
    roomLookPitchOffset = roomTargetPitchOffset = 0;
    roomDragYaw = roomTargetDragYaw = 0;
    roomDragPitch = roomTargetDragPitch = 0;

    startTransition({
      duration: 0.78,
      fromPos,
      midPos,
      toPos: dest.position,
      fromLook,
      midLook,
      toLook: dest.target,
      fromFov: camera.fov,
      toFov: dest.fov,
      stateDuring: room.station.id === 'courtyard' ? 'CourtyardGuidedTransition' : 'RoomGuidedTransition',
      onDone: () => {
        pos.copy(dest.position);
        look.copy(dest.target);
        camState = 'GuidedRoom';
      },
    });
    syncCourtyardGuideNav();
    return true;
  }

  function focusRoomStopById(stopId) {
    if (!room) return false;
    const stops = getStopsForRoom(room.station.id);
    if (!stops) return false;
    const idx = stops.findIndex(s => s.id === stopId);
    if (idx < 0) return false;
    return setRoomGuideStop(idx);
  }

  // 向下兼容旧 QA 函数名
  function setCourtyardGuideStop(index) {
    return setRoomGuideStop(index);
  }

  function queueCourtyardGuideScroll(deltaY) {
    if (!room || mode !== 'room' || navMode !== 'guided' || transition) return;
    const stops = getStopsForRoom(room.station.id);
    if (!stops || stops.length <= 1) {
      leaveRoom(clamp(deltaY, -1400, 1400) * 0.00024);
      return;
    }
    if (Math.abs(deltaY) < 8) return;
    roomGuideWheelDelta = clamp(roomGuideWheelDelta + deltaY, -2800, 2800);
    clearTimeout(roomGuideWheelTimer);
    roomGuideWheelTimer = setTimeout(() => {
      const accumulated = roomGuideWheelDelta;
      roomGuideWheelDelta = 0;
      if (!room || mode !== 'room' || navMode !== 'guided' || transition) return;
      const curStops = getStopsForRoom(room.station.id);
      if (!curStops) return;
      const direction = accumulated > 0 ? 1 : -1;
      const nextIndex = (room.guideIndex ?? 0) + direction;
      if (nextIndex < 0 || nextIndex >= curStops.length) {
        leaveRoom(clamp(accumulated, -1400, 1400) * 0.00024);
        return;
      }
      setRoomGuideStop(nextIndex);
    }, 150);
  }

  function enterRoom(roomId, { enterExploreAfter = null, pushHistory = true, doorWorldZ = null, fromDoorPreview = false, showWelcome = true } = {}) {
    if (transition) return;
    if (doorCameraOverride.active) {
      cancelDoorCameraOverride({ restoreOffset: false, keepCurrentPose: true });
    }
    const station = STORE.getRoom(roomId);
    if (!station) return;
    if (room && room.station.id === roomId && (mode === 'room' || mode === 'explore') && !isOverlayBlocking3D()) {
      if (enterExploreAfter === true && mode === 'room') activateFirstPersonExplore();
      return;
    }
    closeAllOverlays(true);
    collapseIsland(true);
    dismissOverviewGuide();
    dismissCorridorGuide();
    hideDoorPreview();
    hideRoomWelcome(true);

    const wasOverview = mode === 'overview';
    const wasExplore = mode === 'explore';
    const wasGuided = mode === 'guided';
    const shouldExplore = enterExploreAfter !== null ? enterExploreAfter : (navMode === 'explore' || wasExplore);
    if (wasExplore) exploreCtrl.leave();

    const refZ = wasOverview ? station.z : (room ? room.z : curvePoint(p).z);
    const worldZ = doorWorldZ !== null && Number.isFinite(doorWorldZ)
      ? doorWorldZ
      : (wasOverview ? station.z : nearestWorldZ(station.z, refZ));

    if (wasGuided) roomReturnP = p;
    else if (wasOverview) roomReturnP = progressFor(worldZ + 3.6);

    const dest = roomCameraPose(station, worldZ);
    room = { station, z: worldZ, ...dest, baseTarget: dest.target.clone(), guideIndex: 0 };
    roomLookYawOffset = roomTargetYawOffset = 0;
    roomLookPitchOffset = roomTargetPitchOffset = 0;
    roomDragYaw = roomTargetDragYaw = 0;
    roomDragPitch = roomTargetDragPitch = 0;
    p = targetP = progressFor(worldZ + 3.6);
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    doorAutoYaw = doorAutoPitch = doorAutoTargetYaw = doorAutoTargetPitch = doorAutoBlend = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;

    // 2.6 状态机：ENTERING 态 + 仅当前目标门执行进入开启动画
    doorFocus.state = 'ENTERING';
    doorFocus.roomId = station.id;
    doorFocus.worldZ = worldZ;
    doorFocus.doorKey = `${station.id}@${worldZ.toFixed(2)}`;
    doorFocus.forcedByClick = false;
    activeDoorTarget = { roomId: station.id, worldZ, entering: true, leaving: false, progress: 0 };

    const doorwayMid = wasOverview
      ? V(station.side < 0 ? 1.8 : 4.2, 6.2, worldZ + 3.2)
      : V(station.side * 1.05, 1.54, worldZ + 0.12);

    // 2.6 Guided 穿门路径：门打开与相机穿门适当重叠，穿过真实门洞中心 (x = ±2.06, z = worldZ)，不穿墙、不穿门板、不停顿
    const useDoorwayCubic = !wasOverview && Math.abs(pos.z - worldZ) < 12.0;
    const cubicPos = useDoorwayCubic
      ? [
          pos.clone(),
          V(station.side * 0.86, 1.55, worldZ + 0.24),
          V(station.side * 2.18, 1.55, worldZ + 0.04),
          dest.position.clone(),
        ]
      : null;
    const midLook = useDoorwayCubic
      ? V(station.side * 4.45, 1.48, worldZ - 0.05)
      : null;

    setModeUI('room', station);
    if (!wasOverview) syncSegments(worldZ, false);
    if (pushHistory) syncUrlHash('room', roomId, true);

    let revealedInterior = !wasOverview;
    startTransition({
      duration: wasOverview ? 1.05 : (fromDoorPreview ? 1.08 : 0.96),
      fromPos: pos,
      midPos: doorwayMid,
      cubicPos,
      toPos: dest.position,
      fromLook: look,
      midLook,
      toLook: dest.target,
      fromFov: camera.fov,
      toFov: dest.fov,
      onProgress: t => {
        if (activeDoorTarget) activeDoorTarget.progress = t;
        if (!revealedInterior && t > 0.56) {
          revealedInterior = true;
          syncSegments(worldZ, false);
        }
      },
      onDone: () => {
        syncSegments(worldZ, false);
        if (activeDoorTarget) {
          activeDoorTarget.entering = false;
          activeDoorTarget.progress = 1;
        }
        doorFocus.state = 'ROOM';
        if (shouldExplore) {
          activateFirstPersonExplore();
        } else {
          camState = 'GuidedRoom';
        }
        if (showWelcome !== false) {
          showRoomWelcome(station);
        }
      },
    });
  }

  function leaveRoom(extraDelta = 0) {
    if (transition) return;
    if (!room && mode !== 'room' && mode !== 'explore') return;
    closeAllOverlays(true);
    hideRoomWelcome(true);
    if (mode === 'explore') exploreCtrl.leave();
    const curRoom = room;
    const restoreP = roomReturnP ?? p;
    const restorePos = curvePoint(restoreP);
    const restoreLook = restorePos.clone().add(V(0, 0, -14));
    const doorwayMid = curRoom
      ? V(curRoom.station.side * 0.95, 1.54, curRoom.z + 0.22)
      : pos.clone().lerp(restorePos, 0.5);
    const leaveCubic = curRoom
      ? [
          pos.clone(),
          V(curRoom.station.side * 2.12, 1.54, curRoom.z + 0.04),
          V(curRoom.station.side * 0.72, 1.54, curRoom.z + 0.42),
          restorePos.clone(),
        ]
      : null;

    activeDoorTarget = curRoom
      ? { roomId: curRoom.station.id, worldZ: curRoom.z, entering: false, leaving: true, progress: 0 }
      : null;

    room = null;
    p = targetP = restoreP;
    hasCorridorScrolled = true;
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    doorAutoYaw = doorAutoPitch = doorAutoTargetYaw = doorAutoTargetPitch = doorAutoBlend = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;
    resetDoorFocus();
    setModeUI('guided');
    clearUrlHashIfManaged();

    startTransition({
      duration: 0.84,
      fromPos: pos,
      midPos: doorwayMid,
      cubicPos: leaveCubic,
      toPos: restorePos,
      fromLook: look,
      toLook: restoreLook,
      fromFov: camera.fov,
      toFov: innerWidth < 780 ? 58 : 44,
      onProgress: t => {
        if (activeDoorTarget) activeDoorTarget.progress = t;
      },
      onDone: () => {
        activeDoorTarget = null;
        camState = 'GuidedCorridor';
        syncSegments(restorePos.z, false);
        if (extraDelta) {
          targetP += extraDelta;
          if (targetP > 0.22) enteredDeepCorridor = true;
        }
      },
    });
  }

  /* ==================== 7. 首页建筑图纸式长引线标签（先预览、后明确进入） ==================== */
  const calloutSvg = $('#calloutSvg');
  const calloutHost = $('#overviewCallouts');
  const mobileOverviewBar = $('#mobileOverviewBar');
  const overviewRoomPreview = $('#overviewRoomPreview');
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const callouts = {};

  function setCalloutHover(roomId) {
    for (const z of zones) {
      const on = z.id === roomId || z.id === overviewSelectedRoomId;
      roomHighlights[z.id].target = on ? 0.92 : 0;
      callouts[z.id].el.classList.toggle('is-active', z.id === roomId);
      callouts[z.id].el.classList.toggle('is-selected', z.id === overviewSelectedRoomId);
      callouts[z.id].svgGroup.classList.toggle('is-active', on);
    }
  }

  function showOverviewPreview(roomId) {
    const r = STORE.getRoom(roomId);
    if (!r) return;
    overviewSelectedRoomId = roomId;
    setCalloutHover(roomId);
    $('#orpCode').textContent = `${r.num} / ${r.code}`;
    $('#orpTitle').textContent = `${r.label} · ${r.zh}`;
    $('#orpDesc').textContent = r.shortDesc;
    overviewRoomPreview.hidden = false;
  }

  function hideOverviewPreview() {
    overviewSelectedRoomId = null;
    overviewRoomPreview.hidden = true;
    setCalloutHover(null);
  }

  $('#orpClose').onclick = () => hideOverviewPreview();
  $('#orpEnter').onclick = () => {
    const rid = overviewSelectedRoomId;
    hideOverviewPreview();
    if (rid) enterRoom(rid);
  };
  $('#orpOpenMap').onclick = () => {
    const rid = overviewSelectedRoomId;
    hideOverviewPreview();
    openSpacesMap(rid);
  };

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
    btn.setAttribute('aria-label', `${z.num} ${z.label} ${z.zh} 预览空间`);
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
      dismissOverviewGuide();
      showOverviewPreview(z.id);
    });
    calloutHost.append(btn);

    const mobBtn = document.createElement('button');
    mobBtn.type = 'button';
    mobBtn.className = 'mob-room-btn';
    mobBtn.dataset.room = z.id;
    mobBtn.innerHTML = `<strong>${z.num} ${z.label}</strong><span>${z.zh}</span>`;
    mobBtn.addEventListener('click', () => {
      dismissOverviewGuide();
      showOverviewPreview(z.id);
    });
    mobileOverviewBar.append(mobBtn);

    callouts[z.id] = { z, el: btn, svgGroup: g, poly, dot, ring, lastPts: null };
  }

  function segsIntersect(a, b, c, d) {
    const ccw = (p1, p2, p3) => (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
    return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
  }

  function updateOverviewCallouts() {
    if (mode !== 'overview' || !assetsReady || customCameraLock) return;
    const W = innerWidth;
    const H = innerHeight;
    const portrait = isCompactOverview();

    if (!portrait) calloutSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const items = [];
    const camPos = camera.position;
    const centerDist = camPos.distanceTo(orbitTarget);

    for (const z of zones) {
      const isGarden = z.id === 'courtyard';
      const anchor = V(z.anchor.x, z.anchor.y, z.anchor.z);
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
      const occluded = (!isGarden && camPos.x < -7.6 && dist > centerDist + 1.2)
        || (isGarden && camPos.x < -9.5 && dist > centerDist + 4.5);

      c.el.classList.toggle('is-occluded', occluded);
      c.svgGroup.classList.toggle('is-occluded', occluded);

      items.push({
        id: z.id,
        c,
        ax,
        ay,
        w: Math.max(118, c.el.offsetWidth || 126),
        h: Math.max(46, c.el.offsetHeight || 50),
      });
    }

    if (portrait) {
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
        it.c.el.style.transform = `translate(${it.px.toFixed(1)}px, ${it.py.toFixed(1)}px) translate(-50%, -50%)`;
      }
      return;
    }

    // 桌面端建筑图纸式水平长引线标签：严格位于建筑上方纯净暖象牙留白带，零交叉、零重叠、不挡左侧叙事
    const byX = [...items].sort((a, b) => a.ax - b.ax);
    const bandLeft = Math.max(W * 0.34, 426);
    const bandRight = W - 36;
    const minColGap = 14;
    const topBandY = 146;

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

    for (let i = 0; i < byX.length; i++) {
      const it = byX[i];
      const maxTopY = Math.min(238, it.ay - 48);
      const stepOffset = i % 2 === 1 ? 36 : 0;
      it.ly = clamp(topBandY + stepOffset, 128, Math.max(128, maxTopY));
    }

    for (let i = 0; i < byX.length; i++) {
      const it = byX[i];
      const anchorX = it.ax;
      const anchorY = it.ay;
      const stemX = clamp(anchorX, it.lx + 10, it.lx + it.w - 10);

      it.c.el.style.transform = `translate(${it.lx.toFixed(1)}px, ${(it.ly - it.h).toFixed(1)}px)`;
      it.c.dot.setAttribute('cx', anchorX.toFixed(1));
      it.c.dot.setAttribute('cy', anchorY.toFixed(1));
      it.c.ring.setAttribute('cx', anchorX.toFixed(1));
      it.c.ring.setAttribute('cy', anchorY.toFixed(1));

      const bendY = Math.min(anchorY - 14, it.ly + 16);
      const pts = Math.abs(anchorX - stemX) < 5
        ? `${anchorX.toFixed(1)},${anchorY.toFixed(1)} ${stemX.toFixed(1)},${it.ly.toFixed(1)}`
        : `${anchorX.toFixed(1)},${anchorY.toFixed(1)} ${anchorX.toFixed(1)},${Math.max(it.ly + 12, bendY).toFixed(1)} ${stemX.toFixed(1)},${it.ly.toFixed(1)}`;
      it.c.poly.setAttribute('points', pts);
      it.c.lastPts = [
        { x: anchorX, y: anchorY },
        { x: stemX, y: it.ly },
      ];
    }
  }

  /* ==================== 8. 底部六段式灵动岛（严格顺序：Lab / Work / Garden / Notes / About / Corridor） ==================== */
  const ISLAND_NODES = [
    ...zones.map(z => ({ ...z, shortLabel: z.label })),
    {
      id: 'corridor',
      label: 'Corridor',
      shortLabel: 'Corridor',
      zh: '无限长廊',
      doorImg: STORE.waypoints.corridor.doorImg,
      shortDesc: STORE.waypoints.corridor.shortDesc,
    },
  ];

  const islandEl = $('#island');
  const islandCompact = $('#islandCompact');
  const islandList = $('#islandList');
  let islandExpanded = false;
  let islandCloseTimer = 0;

  for (const node of ISLAND_NODES) {
    const pill = document.createElement('span');
    pill.className = 'island-pill-node';
    pill.dataset.node = node.id;
    pill.innerHTML = `<i class="island-pill-dot" aria-hidden="true"></i><span class="island-pill-txt">${node.shortLabel}</span>`;
    islandCompact.append(pill);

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
    $('#islandPreviewDesc').textContent = node.shortDesc || node.shortPreview || '';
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

  islandEl.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') expandIsland(); });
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
  // 长廊滚动时不抢夺滚轮事件
  islandEl.addEventListener('wheel', e => {
    e.preventDefault();
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    handleWheelScroll(e.deltaY * scale, { source: 'wheel', timestamp: performance.now() });
  }, { passive: false });
  document.addEventListener('pointerdown', e => {
    if (islandExpanded && !islandEl.contains(e.target)) collapseIsland(true);
  });

  function currentIslandNodeId() {
    if (mode === 'overview') return null;
    if (mode === 'explore') return exploreCtrl.currentZoneId || 'corridor';
    if (mode === 'room' && room) return room.station.id;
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

  /* ==================== 9. 2.7 门口自动注视（无弹窗）、点击贴门透视预览、独立滚轮入室与精准单门控制 ==================== */
  const doorPreviewEl = $('#doorPreview');
  const dpCodeEl = $('#dpCode');
  const dpSubEnEl = $('#dpSubEn');
  const dpEnEl = $('#dpEn');
  const dpZhEl = $('#dpZh');
  const dpTitleEl = $('#dpTitle');
  const dpCompactHintEl = $('#dpCompactHint');
  const dpDescEl = $('#dpDesc');
  const dpHighlightsEl = $('#dpHighlights');
  const dpEnterBtn = $('#dpEnterBtn');
  const dpCloseBtn = $('#dpCloseBtn');
  const dpHintEl = $('#dpHint');

  const roomWelcomeEl = $('#roomWelcome');
  const rwCodeEl = $('#rwCode');
  const rwTitleEl = $('#rwTitle');
  const rwSubEl = $('#rwSub');
  let roomWelcomeShowTimer = 0;
  let roomWelcomeHideTimer = 0;
  let lastWelcomeRoomId = null;

  function showRoomWelcome(station) {
    if (!station || !roomWelcomeEl) return;
    clearTimeout(roomWelcomeShowTimer);
    clearTimeout(roomWelcomeHideTimer);
    lastWelcomeRoomId = station.id;
    rwCodeEl.textContent = `${station.num} / ${station.code}`;
    rwTitleEl.textContent = `${station.label} · ${station.zh}`;
    rwSubEl.textContent = station.subEn || '';
    roomWelcomeEl.hidden = false;
    roomWelcomeEl.classList.remove('is-visible');
    if (reduced) {
      roomWelcomeEl.classList.add('is-visible');
      roomWelcomeHideTimer = setTimeout(() => hideRoomWelcome(true), 1800);
      return;
    }
    requestAnimationFrame(() => {
      if (mode === 'room' || mode === 'explore') {
        roomWelcomeEl.classList.add('is-visible');
      }
    });
    // 展示约 2.0 秒后自然淡出，不遮挡主要展品，不阻断输入
    roomWelcomeShowTimer = setTimeout(() => {
      roomWelcomeEl.classList.remove('is-visible');
      roomWelcomeHideTimer = setTimeout(() => {
        roomWelcomeEl.hidden = true;
      }, 420);
    }, 1950);
  }

  function hideRoomWelcome(immediate = false) {
    clearTimeout(roomWelcomeShowTimer);
    clearTimeout(roomWelcomeHideTimer);
    if (!roomWelcomeEl) return;
    roomWelcomeEl.classList.remove('is-visible');
    if (immediate || reduced) {
      roomWelcomeEl.hidden = true;
    } else {
      roomWelcomeHideTimer = setTimeout(() => {
        roomWelcomeEl.hidden = true;
      }, 360);
    }
  }

  let doorPreviewHideTimer = 0;
  let lastDoorPreviewRenderedKey = null;

  // 解 8×8 线性方程组，将矩形 (0,0)-(w,h) 精确透视映射到 3D 门扇屏幕四角，生成 CSS matrix3d
  function computeHomographyMatrix3d(w, h, dst) {
    const src = [[0, 0], [w, 0], [w, h], [0, h]];
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [xs, ys] = src[i];
      const [xd, yd] = dst[i];
      A.push([xs, ys, 1, 0, 0, 0, -xs * xd, -ys * xd]);
      b.push(xd);
      A.push([0, 0, 0, xs, ys, 1, -xs * yd, -ys * yd]);
      b.push(yd);
    }
    const n = 8;
    for (let i = 0; i < n; i++) {
      let maxRow = i;
      for (let r = i + 1; r < n; r++) {
        if (Math.abs(A[r][i]) > Math.abs(A[maxRow][i])) maxRow = r;
      }
      if (Math.abs(A[maxRow][i]) < 1e-8) return null;
      [A[i], A[maxRow]] = [A[maxRow], A[i]];
      [b[i], b[maxRow]] = [b[maxRow], b[i]];
      const piv = A[i][i];
      for (let c = i; c < n; c++) A[i][c] /= piv;
      b[i] /= piv;
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const f = A[r][i];
        if (Math.abs(f) < 1e-12) continue;
        for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
    }
    const [h11, h12, h13, h21, h22, h23, h31, h32] = b;
    // CSS matrix3d 列主序（把 2D 射影矩阵嵌入 4×4 齐次矩阵）
    const m = [
      h11, h21, 0, h31,
      h12, h22, 0, h32,
      0,   0,   1, 0,
      h13, h23, 0, 1,
    ];
    if (!m.every(Number.isFinite)) return null;
    return `matrix3d(${m.map(v => v.toFixed(6)).join(',')})`;
  }

  function findDoorPivot(roomId, worldZ) {
    let best = null;
    let bestErr = Infinity;
    for (const seg of pool) {
      for (const pivot of seg.doors) {
        const d = pivot.userData;
        if (d.doorId !== roomId) continue;
        const wz = d.stationZ + seg.group.position.z;
        const err = Math.abs(wz - worldZ);
        if (err < bestErr) {
          bestErr = err;
          best = pivot;
        }
      }
    }
    return bestErr < 3.5 ? best : null;
  }

  function formatRoomHighlights(roomId) {
    const items = STORE.getRoomContents(roomId) || [];
    if (!items.length) return '';
    if (roomId === 'about') return '个人介绍 · 职业经历 · 核心能力 · 联系方式';
    const names = items.slice(0, 3).map(it => {
      const t = it.title || '';
      return t.length > 14 ? `${t.slice(0, 13)}…` : t;
    });
    const suffix = items.length > 3 ? ` 等 ${items.length} 项` : '';
    return `${names.join(' · ')}${suffix}`;
  }

  function hideDoorPreview(immediate = false) {
    clearTimeout(doorPreviewHideTimer);
    pointerOnDoorPreview = false;
    doorFocus.previewScreenRect = null;
    doorFocus.mappedOnDoor = false;
    doorFocus.stage = 'none';
    if (!doorPreviewEl) return;
    doorPreviewEl.classList.remove('is-visible');
    doorPreviewEl.style.opacity = '';
    if (immediate || reduced) {
      doorPreviewEl.hidden = true;
      doorPreviewEl.classList.remove('is-door-mapped');
      doorPreviewEl.style.transform = '';
      doorPreviewEl.style.left = '';
      doorPreviewEl.style.top = '';
    } else {
      doorPreviewHideTimer = setTimeout(() => {
        if (!doorPreviewEl.classList.contains('is-visible')) {
          doorPreviewEl.hidden = true;
          doorPreviewEl.classList.remove('is-door-mapped');
          doorPreviewEl.style.transform = '';
          doorPreviewEl.style.left = '';
          doorPreviewEl.style.top = '';
        }
      }, 240);
    }
  }

  // 根据目标房门 pivot.matrixWorld（闭合基准姿态）精确解算真实世界门面法线与正面安全构图
  function computeDoorFrontAlignment(pivot, side, worldZ, refCamPos) {
    if (!pivot) return null;
    pivot.updateMatrixWorld(true);
    const parentWorld = pivot.parent ? pivot.parent.matrixWorld : new T.Matrix4();
    const closedLocal = new T.Matrix4().compose(
      pivot.position.clone(),
      new T.Quaternion().setFromEuler(new T.Euler(0, pivot.userData.baseYaw ?? (-Math.PI * 0.5), 0)),
      pivot.scale.clone()
    );
    const closedWorld = new T.Matrix4().multiplyMatrices(parentWorld, closedLocal);

    const doorCenter = V(0.95, 1.38, 0).applyMatrix4(closedWorld);
    const pPlus = V(0.95, 1.38, 0.12).applyMatrix4(closedWorld);
    const pMinus = V(0.95, 1.38, -0.12).applyMatrix4(closedWorld);
    const nPlus = pPlus.clone().sub(doorCenter).setY(0).normalize();
    const nMinus = pMinus.clone().sub(doorCenter).setY(0).normalize();

    // 确定访客所在侧的门面法线：在长廊内始终取朝向长廊中轴一侧，在 Explore 房间内则取距相机更近一侧
    let faceNormal;
    const inCorridorBand = Math.abs(refCamPos.x) < 2.02;
    if (inCorridorBand) {
      const wantDirX = side < 0 ? 1 : -1;
      faceNormal = (nPlus.x * wantDirX >= nMinus.x * wantDirX) ? nPlus : nMinus;
    } else {
      faceNormal = pPlus.distanceToSquared(refCamPos) <= pMinus.distanceToSquared(refCamPos) ? nPlus : nMinus;
    }

    const aspect = innerWidth / Math.max(1, innerHeight);
    const isNarrow = aspect < 1.15;
    const desiredDist = isNarrow ? 3.30 : 3.24;
    const targetPos = doorCenter.clone().addScaledVector(faceNormal, desiredDist);
    targetPos.y = 1.50;

    // 防止穿墙或越过对侧拱柱/内墙：在长廊侧严格钳位在 [-1.58, +1.58]，房间侧保持在房间内安全区
    if (inCorridorBand) {
      targetPos.x = clamp(targetPos.x, -1.58, 1.58);
    } else if (side < 0) {
      targetPos.x = clamp(targetPos.x, -6.2, -2.55);
    } else {
      targetPos.x = clamp(targetPos.x, 2.55, 7.2);
    }

    const actualDist = Math.max(2.35, Math.hypot(targetPos.x - doorCenter.x, targetPos.z - doorCenter.z));
    // 动态计算视口友好 FOV：确保宽 1.92m × 高 3.02m 完整圆拱门框与木门套在 1920/1440/820/390 下全部完整居中不裁切
    let targetFov = 54;
    if (isNarrow) {
      const reqFovRad = 2 * Math.atan((1.16 / actualDist) / Math.max(0.42, aspect));
      targetFov = clamp(reqFovRad * 180 / Math.PI, 55, 72);
    } else if (aspect < 1.55) {
      targetFov = 55;
    }

    const targetLook = V(doorCenter.x, 1.48, doorCenter.z);
    return {
      targetPos,
      targetLook,
      targetFov,
      faceNormal,
      doorCenter,
      actualDist,
    };
  }

  function cancelDoorCameraOverride({ restoreOffset = true, keepCurrentPose = false } = {}) {
    const wasActive = doorCameraOverride.active;
    const savedOffset = doorCameraOverride.origViewOffsetWeight;
    const savedExplore = doorCameraOverride.origExploreState;
    const savedMode = doorCameraOverride.origMode;
    doorCameraOverride.active = false;
    doorCameraOverride.phase = 'idle';
    doorCameraOverride.doorKey = null;
    doorCameraOverride.roomId = null;
    doorCameraOverride.worldZ = null;
    doorCameraOverride.pivot = null;
    doorCameraOverride.origExploreState = null;

    if (wasActive && restoreOffset && !keepCurrentPose) {
      applyCameraViewOffset(savedOffset);
      camera.updateProjectionMatrix();
    }
    if (wasActive && savedMode === 'explore' && mode === 'explore' && savedExplore && !keepCurrentPose) {
      exploreCtrl.feetPos.copy(savedExplore.feetPos);
      exploreCtrl.yaw = exploreCtrl.targetYaw = savedExplore.yaw;
      exploreCtrl.pitch = exploreCtrl.targetPitch = savedExplore.pitch;
      exploreCtrl._syncCameraOutput(0);
    }
  }

  function resetDoorFocus() {
    cancelDoorCameraOverride({ restoreOffset: true, keepCurrentPose: true });
    doorFocus.state = 'IDLE';
    doorFocus.stage = 'none';
    doorFocus.doorKey = null;
    doorFocus.roomId = null;
    doorFocus.worldZ = null;
    doorFocus.side = 0;
    doorFocus.ahead = 99;
    doorFocus.turnProgress = 0;
    doorFocus.previewReadyAt = 0;
    doorFocus.manualOverride = false;
    doorFocus.forcedByClick = false;
    doorFocus.doorPivot = null;
    doorFocus.previewScreenRect = null;
    doorFocus.mappedOnDoor = false;
    doorFocus.faceAlignmentDot = 0;
    doorFocus.doorAngleDeg = 0;
    lastDoorPreviewRenderedKey = null;
    doorAutoTargetYaw = 0;
    doorAutoTargetPitch = 0;
    hideDoorPreview(true);
  }

  // 退出门前正面预览：默认执行平滑反向相机恢复，还原原始长廊位置/观察状态/视口偏移或 Explore 漫游态
  function closeDoorPreviewAndRestore({ preserveScrollTarget = false, instant = false } = {}) {
    doorFocus.forcedByClick = false;
    doorFocus.previewReadyAt = 0;
    hideDoorPreview(instant);

    if (!doorCameraOverride.active) {
      doorFocus.state = 'IDLE';
      return;
    }

    const origMode = doorCameraOverride.origMode;
    if (instant || reduced) {
      const targetPos = doorCameraOverride.origPos.clone();
      const targetLook = doorCameraOverride.origLook.clone();
      const targetFov = doorCameraOverride.origFov;
      const targetOffset = doorCameraOverride.origViewOffsetWeight;
      const origP = doorCameraOverride.origP;
      const origTargetP = doorCameraOverride.origTargetP;
      const origCY = doorCameraOverride.origCorridorYaw;
      const origCP = doorCameraOverride.origCorridorPitch;
      const origCTY = doorCameraOverride.origCorridorTargetYaw;
      const origCTP = doorCameraOverride.origCorridorTargetPitch;
      const origHold = doorCameraOverride.origCorridorManualHold;
      const origExp = doorCameraOverride.origExploreState;

      doorCameraOverride.active = false;
      doorCameraOverride.phase = 'idle';
      doorCameraOverride.doorKey = null;
      doorCameraOverride.roomId = null;
      doorCameraOverride.worldZ = null;
      doorCameraOverride.pivot = null;
      doorCameraOverride.origExploreState = null;
      doorFocus.state = 'IDLE';
      doorFocus.faceAlignmentDot = 0;

      if (origMode === 'guided' && mode === 'guided') {
        if (!preserveScrollTarget) {
          p = origP;
          targetP = origTargetP;
        }
        corridorLookYaw = origCY;
        corridorLookPitch = origCP;
        corridorTargetYaw = origCTY;
        corridorTargetPitch = origCTP;
        corridorManualHold = origHold;
      } else if (origMode === 'explore' && mode === 'explore' && origExp) {
        exploreCtrl.feetPos.copy(origExp.feetPos);
        exploreCtrl.yaw = exploreCtrl.targetYaw = origExp.yaw;
        exploreCtrl.pitch = exploreCtrl.targetPitch = origExp.pitch;
        exploreCtrl._syncCameraOutput(0);
      }
      pos.copy(targetPos);
      look.copy(targetLook);
      camera.fov = targetFov;
      applyCameraViewOffset(targetOffset);
      camera.updateProjectionMatrix();
      camera.lookAt(look);
      syncExploreUI();
      return;
    }

    // 启动 0.62s 平滑反向过渡回原始观察位与视口状态
    doorCameraOverride.phase = 'restoring';
    doorCameraOverride.elapsed = 0;
    doorCameraOverride.duration = 0.62;
    doorCameraOverride.fromPos.copy(pos);
    doorCameraOverride.toPos.copy(doorCameraOverride.origPos);
    doorCameraOverride.fromLook.copy(look);
    doorCameraOverride.toLook.copy(doorCameraOverride.origLook);
    doorCameraOverride.fromFov = camera.fov;
    doorCameraOverride.toFov = doorCameraOverride.origFov;
    doorCameraOverride.fromOffset = viewOffsetWeight;
    doorCameraOverride.toOffset = doorCameraOverride.origViewOffsetWeight;
    doorCameraOverride.preserveScrollOnRestore = Boolean(preserveScrollTarget);
    doorFocus.state = 'IDLE';
    doorFocus.faceAlignmentDot = 0;
  }

  // 2.7 复用同一块门牌渲染：stage = 'compact'（APPROACHING 渐进紧凑提示）| 'full'（PREVIEW 正面完整预览）
  function renderDoorPreviewCard(zone, doorKey, worldZ, { stage = 'full', fadeAlpha = 1, isExploreMode = false } = {}) {
    if (!zone || !doorPreviewEl) return false;
    clearTimeout(doorPreviewHideTimer);

    const isCompact = stage === 'compact';
    const renderSig = `${doorKey}|${stage}`;
    if (lastDoorPreviewRenderedKey !== renderSig) {
      lastDoorPreviewRenderedKey = renderSig;
      doorPreviewEl.dataset.room = zone.id;
      doorPreviewEl.dataset.stage = stage;
      dpCodeEl.textContent = `${zone.num} / ${zone.code}`;
      dpSubEnEl.textContent = zone.subEn || '';
      if (dpEnEl) dpEnEl.textContent = zone.label;
      if (dpZhEl) dpZhEl.textContent = zone.zh;
      if (dpTitleEl) dpTitleEl.textContent = `${zone.label} · ${zone.zh}`;
      if (dpCompactHintEl) dpCompactHintEl.textContent = zone.approachHint || zone.shortPreview || zone.shortDesc || '';
      dpDescEl.textContent = zone.shortPreview || zone.shortDesc || '';
      if (dpHighlightsEl) dpHighlightsEl.textContent = formatRoomHighlights(zone.id);
    }
    if (dpHintEl) {
      dpHintEl.textContent = isExploreMode
        ? '点击按钮或下滑进入'
        : (innerWidth < 780 ? '点击按钮或下滑进入' : '再次向下滚动进入');
    }

    const wasHidden = doorPreviewEl.hidden;
    if (wasHidden) {
      doorPreviewEl.hidden = false;
    }

    // 通过 3D 门扇真实四点投影与 8×8 单应矩阵贴合到门扇平面（compact / full 均优先贴门！）
    let mapped = false;
    let readable = false;
    const pivot = doorFocus.doorPivot || findDoorPivot(zone.id, worldZ);
    if (pivot) {
      pivot.updateMatrixWorld(true);
      const pPlus = V(0.95, 1.15, 0.06).applyMatrix4(pivot.matrixWorld);
      const pMinus = V(0.95, 1.15, -0.06).applyMatrix4(pivot.matrixWorld);
      const localZ = pPlus.distanceToSquared(camera.position) < pMinus.distanceToSquared(camera.position) ? 0.056 : -0.056;

      // compact 态紧凑贴合门扇中段（避开上方门标题）；full 态稍扩展以清晰呈现完整简介与按钮
      const xMin = isCompact ? 0.18 : 0.14;
      const xMax = isCompact ? 1.72 : 1.76;
      const yTop = isCompact ? 1.42 : 1.56;
      const yBot = isCompact ? 0.86 : 0.56;

      const ptA = V(xMin, yTop, localZ).applyMatrix4(pivot.matrixWorld).project(camera);
      const ptB = V(xMax, yTop, localZ).applyMatrix4(pivot.matrixWorld).project(camera);
      const ptC = V(xMax, yBot, localZ).applyMatrix4(pivot.matrixWorld).project(camera);
      const ptD = V(xMin, yBot, localZ).applyMatrix4(pivot.matrixWorld).project(camera);

      const allInFront = [ptA, ptB, ptC, ptD].every(p => p.z >= -1 && p.z <= 1);
      if (allInFront) {
        const toScr = p => [(p.x + 1) * 0.5 * innerWidth, (1 - p.y) * 0.5 * innerHeight];
        let tl = toScr(ptA), tr = toScr(ptB), br = toScr(ptC), bl = toScr(ptD);
        if (tr[0] < tl[0]) {
          [tl, tr] = [tr, tl];
          [bl, br] = [br, bl];
        }
        const screenPts = [tl, tr, br, bl];
        const xs = screenPts.map(pt => pt[0]);
        const ys = screenPts.map(pt => pt[1]);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        const projW = maxX - minX;
        const projH = maxY - minY;
        const topEdgeDx = tr[0] - tl[0];
        const marginX = isCompact ? 10 : 6;
        const inViewport = minX >= marginX && maxX <= innerWidth - marginX && minY >= 52 && maxY <= innerHeight - 66;
        const minW = isCompact ? (innerWidth < 780 ? 78 : 96) : (innerWidth < 780 ? 190 : 165);
        const minH = isCompact ? (innerWidth < 780 ? 44 : 54) : (innerWidth < 780 ? 128 : 112);

        if (inViewport && topEdgeDx >= minW * 0.72 && projW >= minW && projH >= minH) {
          doorPreviewEl.classList.add('is-door-mapped');
          const cardW = doorPreviewEl.offsetWidth || (isCompact ? 276 : 344);
          const cardH = doorPreviewEl.offsetHeight || (isCompact ? 118 : 216);
          const mat3d = computeHomographyMatrix3d(cardW, cardH, screenPts);
          if (mat3d) {
            doorPreviewEl.style.left = '0px';
            doorPreviewEl.style.top = '0px';
            doorPreviewEl.style.transform = mat3d;
            mapped = true;
            readable = true;
          }
        }
      }
    }

    // compact 渐进提示态：如果门太小、太斜或出界不可读，绝不强行弹悬浮框！直接隐去！
    if (isCompact && !mapped) {
      hideDoorPreview(true);
      return false;
    }

    // full 完整预览态：若在极窄手机屏幕下 3D 投影略小于可点击按钮安全宽度，以正面居中贴合门体呈现（绝非顶部弹窗）
    if (!mapped && !isCompact) {
      doorPreviewEl.classList.remove('is-door-mapped');
      doorPreviewEl.style.transform = '';
      const anchor = V(zone.side * 2.06, 1.18, worldZ);
      const prj = anchor.clone().project(camera);
      const rawX = (prj.x + 1) * 0.5 * innerWidth;
      const rawY = (1 - prj.y) * 0.5 * innerHeight;
      const cardW = doorPreviewEl.offsetWidth || 300;
      const cardH = doorPreviewEl.offsetHeight || 210;
      const sx = clamp(rawX, cardW * 0.5 + 16, innerWidth - cardW * 0.5 - 16);
      const sy = clamp(rawY, cardH * 0.5 + 78, innerHeight - cardH * 0.5 - 88);
      doorPreviewEl.style.left = `${sx.toFixed(1)}px`;
      doorPreviewEl.style.top = `${sy.toFixed(1)}px`;
      readable = true;
    }

    doorFocus.mappedOnDoor = mapped;
    doorFocus.stage = stage;
    const clampedAlpha = clamp(fadeAlpha, 0, 1);
    doorPreviewEl.style.opacity = isCompact ? clampedAlpha.toFixed(3) : '1';
    if (!doorPreviewEl.classList.contains('is-visible')) {
      doorPreviewEl.classList.add('is-visible');
    }
    const r = doorPreviewEl.getBoundingClientRect();
    doorFocus.previewScreenRect = {
      left: Math.round(r.left),
      top: Math.round(r.top),
      right: Math.round(r.right),
      bottom: Math.round(r.bottom),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
    return readable;
  }

  function enterFocusedDoorRoom() {
    if (!doorFocus.roomId || transition) return;
    if (doorFocus.state === 'ALIGNING') return; // 对齐未稳定前禁止误入
    const rid = doorFocus.roomId;
    const wz = doorFocus.worldZ;
    // 保留当前正面相机 pos/look 作为进房穿门起点，同时干净解除 doorCameraOverride
    const origMode = doorCameraOverride.origMode;
    const savedReturnP = doorCameraOverride.active && origMode === 'guided' ? doorCameraOverride.origP : null;
    cancelDoorCameraOverride({ restoreOffset: false, keepCurrentPose: true });
    applyCameraViewOffset(0);
    hideDoorPreview(false);
    doorFocus.forcedByClick = false;
    doorFocus.state = 'ENTERING';
    enterRoom(rid, {
      doorWorldZ: wz,
      fromDoorPreview: true,
      enterExploreAfter: origMode === 'explore' ? true : false,
    });
    if (typeof savedReturnP === 'number' && Number.isFinite(savedReturnP)) {
      roomReturnP = savedReturnP;
    }
  }

  // 启动独立正面镜头对齐动画（ALIGNING -> 稳定后自动切换为 PREVIEW 展开同一块完整门牌）
  function startDoorAlignment(st, wz, pivot) {
    const key = `${st.id}@${wz.toFixed(2)}`;
    const align = computeDoorFrontAlignment(pivot, st.side, wz, pos);
    if (!align) return;

    const alreadyOverriding = doorCameraOverride.active;
    if (!alreadyOverriding) {
      doorCameraOverride.origPos.copy(pos);
      doorCameraOverride.origLook.copy(look);
      doorCameraOverride.origFov = camera.fov;
      doorCameraOverride.origViewOffsetWeight = viewOffsetWeight;
      doorCameraOverride.origP = p;
      doorCameraOverride.origTargetP = targetP;
      doorCameraOverride.origCorridorYaw = corridorLookYaw;
      doorCameraOverride.origCorridorPitch = corridorLookPitch;
      doorCameraOverride.origCorridorTargetYaw = corridorTargetYaw;
      doorCameraOverride.origCorridorTargetPitch = corridorTargetPitch;
      doorCameraOverride.origCorridorManualHold = corridorManualHold;
      doorCameraOverride.origMode = mode;
      doorCameraOverride.origExploreState = mode === 'explore' ? {
        feetPos: exploreCtrl.feetPos.clone(),
        yaw: exploreCtrl.yaw,
        pitch: exploreCtrl.pitch,
        zoneId: exploreCtrl.currentZoneId,
      } : null;
    }

    if (mode === 'explore') {
      exploreCtrl.releaseLock();
      exploreCtrl.clearInput();
    }

    doorCameraOverride.active = true;
    doorCameraOverride.phase = 'aligning';
    doorCameraOverride.doorKey = key;
    doorCameraOverride.roomId = st.id;
    doorCameraOverride.worldZ = wz;
    doorCameraOverride.side = st.side;
    doorCameraOverride.pivot = pivot;
    doorCameraOverride.elapsed = 0;
    doorCameraOverride.duration = reduced ? 0.01 : 0.84;
    doorCameraOverride.fromPos.copy(pos);
    doorCameraOverride.toPos.copy(align.targetPos);
    doorCameraOverride.fromLook.copy(look);
    doorCameraOverride.toLook.copy(align.targetLook);
    doorCameraOverride.fromFov = camera.fov;
    doorCameraOverride.toFov = align.targetFov;
    doorCameraOverride.fromOffset = viewOffsetWeight;
    doorCameraOverride.toOffset = 0;
    doorCameraOverride.faceNormal.copy(align.faceNormal);

    doorFocus.state = 'ALIGNING';
    doorFocus.roomId = st.id;
    doorFocus.worldZ = wz;
    doorFocus.side = st.side;
    doorFocus.doorKey = key;
    doorFocus.doorPivot = pivot;
    doorFocus.forcedByClick = true;
    doorFocus.manualOverride = false;
    doorFocus.previewReadyAt = 0;

    // 镜头稳定前先隐藏门牌，确保完整预览只在镜头稳定正对门面后优雅展开！
    hideDoorPreview(true);
    dismissCorridorGuide();
    collapseIsland(true);
    syncExploreUI();
  }

  // 每帧更新独立门口相机覆盖控制器（ALIGNING / PREVIEW / RESTORING 期间独占相机）
  function updateDoorCameraOverride(dt) {
    if (!doorCameraOverride.active) return false;

    // 检查目标门是否在 30m 循环池中被回收，若被回收立即安全退出恢复
    if (doorCameraOverride.phase === 'aligning' || doorCameraOverride.phase === 'preview') {
      const livePivot = findDoorPivot(doorCameraOverride.roomId, doorCameraOverride.worldZ);
      if (!livePivot) {
        closeDoorPreviewAndRestore({ instant: true });
        return false;
      }
      doorCameraOverride.pivot = livePivot;
      doorFocus.doorPivot = livePivot;
    }

    if (doorCameraOverride.phase === 'aligning') {
      doorCameraOverride.elapsed += dt;
      const rawT = clamp(doorCameraOverride.elapsed / Math.max(0.01, doorCameraOverride.duration), 0, 1);
      const t = easeInOutQuint(rawT);
      pos.lerpVectors(doorCameraOverride.fromPos, doorCameraOverride.toPos, t);
      look.lerpVectors(doorCameraOverride.fromLook, doorCameraOverride.toLook, t);
      camera.fov = lerp(doorCameraOverride.fromFov, doorCameraOverride.toFov, t);
      applyCameraViewOffset(lerp(doorCameraOverride.fromOffset, doorCameraOverride.toOffset, t));
      camera.updateProjectionMatrix();
      camera.lookAt(look);
      syncSegments(pos.z, false);

      if (rawT >= 1) {
        pos.copy(doorCameraOverride.toPos);
        look.copy(doorCameraOverride.toLook);
        camera.fov = doorCameraOverride.toFov;
        applyCameraViewOffset(0);
        camera.updateProjectionMatrix();
        camera.lookAt(look);

        doorCameraOverride.phase = 'preview';
        doorFocus.state = 'PREVIEW';
        const now = performance.now();
        doorFocus.previewReadyAt = now;
        // 重置滚轮会话时间戳，严格阻断对齐期间或之前残留的滚轮惯性直接触发进入！
        wheelSession.lastEventAt = now;
        wheelSession.startedWhilePreviewReady = false;
        wheelSession.hasMovedCorridor = false;
        wheelSession.enteredThisSession = false;

        const st = STORE.getRoom(doorCameraOverride.roomId);
        if (st) {
          renderDoorPreviewCard(st, doorCameraOverride.doorKey, doorCameraOverride.worldZ, {
            stage: 'full',
            fadeAlpha: 1,
            isExploreMode: doorCameraOverride.origMode === 'explore',
          });
        }
      }
      return true;
    }

    if (doorCameraOverride.phase === 'preview') {
      pos.copy(doorCameraOverride.toPos);
      look.copy(doorCameraOverride.toLook);
      if (Math.abs(camera.fov - doorCameraOverride.toFov) > 0.01) {
        camera.fov = doorCameraOverride.toFov;
        camera.updateProjectionMatrix();
      }
      if (Math.abs(viewOffsetWeight) > 0.001) {
        applyCameraViewOffset(0);
      }
      camera.lookAt(look);
      syncSegments(pos.z, false);

      const camFwd = camera.getWorldDirection(V(0, 0, 0)).setY(0).normalize();
      const targetDir = doorCameraOverride.faceNormal.clone().multiplyScalar(-1).setY(0).normalize();
      doorFocus.faceAlignmentDot = Number(clamp(camFwd.dot(targetDir), -1, 1).toFixed(4));

      const st = STORE.getRoom(doorCameraOverride.roomId);
      if (st) {
        renderDoorPreviewCard(st, doorCameraOverride.doorKey, doorCameraOverride.worldZ, {
          stage: 'full',
          fadeAlpha: 1,
          isExploreMode: doorCameraOverride.origMode === 'explore',
        });
      }
      return true;
    }

    if (doorCameraOverride.phase === 'restoring') {
      doorCameraOverride.elapsed += dt;
      const rawT = clamp(doorCameraOverride.elapsed / Math.max(0.01, doorCameraOverride.duration), 0, 1);
      const t = easeInOutQuint(rawT);
      pos.lerpVectors(doorCameraOverride.fromPos, doorCameraOverride.toPos, t);
      look.lerpVectors(doorCameraOverride.fromLook, doorCameraOverride.toLook, t);
      camera.fov = lerp(doorCameraOverride.fromFov, doorCameraOverride.toFov, t);
      applyCameraViewOffset(lerp(doorCameraOverride.fromOffset, doorCameraOverride.toOffset, t));
      camera.updateProjectionMatrix();
      camera.lookAt(look);
      syncSegments(pos.z, false);

      if (rawT >= 1) {
        const origMode = doorCameraOverride.origMode;
        const preserveScroll = Boolean(doorCameraOverride.preserveScrollOnRestore);
        const origP = doorCameraOverride.origP;
        const origTargetP = doorCameraOverride.origTargetP;
        const origCY = doorCameraOverride.origCorridorYaw;
        const origCP = doorCameraOverride.origCorridorPitch;
        const origCTY = doorCameraOverride.origCorridorTargetYaw;
        const origCTP = doorCameraOverride.origCorridorTargetPitch;
        const origHold = doorCameraOverride.origCorridorManualHold;
        const origExp = doorCameraOverride.origExploreState;

        pos.copy(doorCameraOverride.toPos);
        look.copy(doorCameraOverride.toLook);
        camera.fov = doorCameraOverride.toFov;
        applyCameraViewOffset(doorCameraOverride.toOffset);
        camera.updateProjectionMatrix();
        camera.lookAt(look);

        doorCameraOverride.active = false;
        doorCameraOverride.phase = 'idle';
        doorCameraOverride.doorKey = null;
        doorCameraOverride.roomId = null;
        doorCameraOverride.worldZ = null;
        doorCameraOverride.pivot = null;
        doorCameraOverride.origExploreState = null;

        if (origMode === 'guided' && mode === 'guided') {
          if (!preserveScroll) {
            p = origP;
            targetP = origTargetP;
          }
          corridorLookYaw = origCY;
          corridorLookPitch = origCP;
          corridorTargetYaw = origCTY;
          corridorTargetPitch = origCTP;
          corridorManualHold = origHold;
        } else if (origMode === 'explore' && mode === 'explore' && origExp) {
          exploreCtrl.feetPos.copy(origExp.feetPos);
          exploreCtrl.yaw = exploreCtrl.targetYaw = origExp.yaw;
          exploreCtrl.pitch = exploreCtrl.targetPitch = origExp.pitch;
          exploreCtrl._syncCameraOutput(0);
        }
        syncExploreUI();
      }
      return true;
    }

    return false;
  }

  // 2.7 房门点击（支持点击真实房门或点击 APPROACHING 态紧凑门牌）：启动独立正面镜头对齐 ALIGNING -> PREVIEW
  function handleDoorClick(roomId, clickedWorldZ = null) {
    const st = STORE.getRoom(roomId);
    if (!st || transition) return;
    if (mode !== 'guided' && mode !== 'explore') return;
    const wz = clickedWorldZ !== null && Number.isFinite(clickedWorldZ)
      ? clickedWorldZ
      : nearestWorldZ(st.z, pos.z);
    const key = `${st.id}@${wz.toFixed(2)}`;
    const pivot = findDoorPivot(st.id, wz);
    if (!pivot) return;

    // 若同一扇门正在对齐中，忽略重复点击防抖动
    if (doorCameraOverride.active && doorCameraOverride.phase === 'aligning' && doorCameraOverride.doorKey === key) {
      return;
    }

    // 若同一扇门已处于稳定正面预览，再次点击门扇本身可直接进入
    if (doorFocus.state === 'PREVIEW' && doorFocus.doorKey === key && doorCameraOverride.active && doorCameraOverride.phase === 'preview') {
      const nowTs = performance.now();
      if (nowTs - doorFocus.previewReadyAt >= 260) {
        enterFocusedDoorRoom();
      }
      return;
    }

    const now = performance.now();
    wheelSession.lastEventAt = now;
    wheelSession.startedWhilePreviewReady = false;
    wheelSession.hasMovedCorridor = false;
    wheelSession.enteredThisSession = false;

    startDoorAlignment(st, wz, pivot);
  }

  doorPreviewEl.addEventListener('pointerenter', () => { pointerOnDoorPreview = true; });
  doorPreviewEl.addEventListener('pointerleave', () => { pointerOnDoorPreview = false; });
  // 2.7 复用门牌点击语义：
  // - APPROACHING 紧凑门牌（data-stage="compact"）：点击即触发正面镜头对齐 ALIGNING -> PREVIEW；
  // - PREVIEW 完整预览（data-stage="full"）：点击预览卡空白处绝不误入，仅「进入空间」按钮或新下滑手势进入！
  doorPreviewEl.addEventListener('click', e => {
    e.stopPropagation();
    if (doorPreviewEl.dataset.stage === 'compact' && doorFocus.roomId && doorFocus.worldZ !== null) {
      handleDoorClick(doorFocus.roomId, doorFocus.worldZ);
    }
  });
  dpEnterBtn.addEventListener('click', e => {
    e.stopPropagation();
    enterFocusedDoorRoom();
  });
  if (dpCloseBtn) {
    dpCloseBtn.addEventListener('click', e => {
      e.stopPropagation();
      closeDoorPreviewAndRestore();
    });
  }
  // 门牌上滚动滚轮同样无缝透传给独立滚轮判定器
  doorPreviewEl.addEventListener('wheel', e => {
    e.preventDefault();
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    handleWheelScroll(e.deltaY * scale, { source: 'wheel', timestamp: performance.now() });
  }, { passive: false });

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // Explore 模式下对准/接近房门时，在门扇上渐进显示同一块紧凑门牌提示（APPROACHING）
  function updateExploreDoorHint() {
    if (mode !== 'explore' || transition || isOverlayBlocking3D() || islandExpanded || doorCameraOverride.active) {
      return;
    }
    let targetHit = null;
    if (exploreCtrl.pointerLocked) {
      const hit = raycastCenter(activeDoorPicks);
      if (hit && hit.distance <= 7.6 && hit.object.userData.doorId) {
        targetHit = {
          doorId: hit.object.userData.doorId,
          worldZ: getDoorWorldZFromHit(hit.object),
          dist: hit.distance,
        };
      }
    } else if (hoveredDoorId && hoveredDoorWorldZ !== null) {
      const st = STORE.getRoom(hoveredDoorId);
      if (st) {
        const d = Math.hypot(pos.x - (st.side * 2.06), pos.z - hoveredDoorWorldZ);
        if (d <= 7.6) {
          targetHit = { doorId: hoveredDoorId, worldZ: hoveredDoorWorldZ, dist: d };
        }
      }
    }

    // 若未精确悬停，检测正前方 1.6~6.8m 内视锥正对的最近一扇门
    if (!targetHit) {
      const camFwd = camera.getWorldDirection(V(0, 0, 0));
      let best = null;
      for (const seg of pool) {
        for (const pivot of seg.doors) {
          const d = pivot.userData;
          const wz = d.stationZ + seg.group.position.z;
          const dc = V(d.side * 2.06, 1.38, wz);
          const toD = dc.sub(pos);
          const dist = toD.length();
          if (dist < 1.6 || dist > 6.8) continue;
          const cosA = toD.normalize().dot(camFwd);
          if (cosA > 0.86 && (!best || dist < best.dist)) {
            best = { doorId: d.doorId, worldZ: wz, dist };
          }
        }
      }
      targetHit = best;
    }

    if (!targetHit) {
      if (doorFocus.state === 'APPROACHING') {
        doorFocus.state = 'IDLE';
        doorFocus.doorKey = null;
        doorFocus.roomId = null;
        doorFocus.worldZ = null;
        doorFocus.doorPivot = null;
      }
      hideDoorPreview(false);
      return;
    }

    const st = STORE.getRoom(targetHit.doorId);
    const pivot = findDoorPivot(targetHit.doorId, targetHit.worldZ);
    if (!st || !pivot) {
      hideDoorPreview(false);
      return;
    }

    const key = `${st.id}@${targetHit.worldZ.toFixed(2)}`;
    const fadeAlpha = smoothstep(7.6, 4.5, targetHit.dist) * smoothstep(1.1, 1.9, targetHit.dist);
    doorFocus.state = 'APPROACHING';
    doorFocus.doorKey = key;
    doorFocus.roomId = st.id;
    doorFocus.worldZ = targetHit.worldZ;
    doorFocus.side = st.side;
    doorFocus.ahead = targetHit.dist;
    doorFocus.doorPivot = pivot;
    if (fadeAlpha > 0.04) {
      renderDoorPreviewCard(st, key, targetHit.worldZ, {
        stage: 'compact',
        fadeAlpha,
        isExploreMode: true,
      });
    } else {
      hideDoorPreview(false);
    }
  }

  // 2.7 六态状态机（Guided 接近渐进提示 + 自然 glance；ALIGNING/PREVIEW 由 doorCameraOverride 独家接管！）
  function updateDoorAutoFocus(dt) {
    if (doorCameraOverride.active) return;

    if (mode !== 'guided' || transition || isOverlayBlocking3D() || islandExpanded) {
      doorAutoTargetYaw = 0;
      doorAutoTargetPitch = 0;
      const damp = reduced ? 1 : 1 - Math.exp(-dt * 6.5);
      doorAutoYaw = lerp(doorAutoYaw, 0, damp);
      doorAutoPitch = lerp(doorAutoPitch, 0, damp);
      doorAutoBlend = lerp(doorAutoBlend, 0, damp);
      if (mode === 'guided' && (isOverlayBlocking3D() || islandExpanded)) {
        hideDoorPreview(false);
      }
      return;
    }

    // 刚落位长廊入口且尚未滚动浏览时，保持面向正前与欢迎装置，不抢先偏转也不提前显示远处门牌
    if (!hasCorridorScrolled && p < 0.015) {
      doorFocus.state = 'IDLE';
      doorFocus.roomId = null;
      doorFocus.worldZ = null;
      doorFocus.doorKey = null;
      doorFocus.doorPivot = null;
      doorFocus.turnProgress = 0;
      doorAutoTargetYaw = 0;
      doorAutoTargetPitch = 0;
      const damp = reduced ? 1 : 1 - Math.exp(-dt * 6.0);
      doorAutoYaw = lerp(doorAutoYaw, 0, damp);
      doorAutoPitch = lerp(doorAutoPitch, 0, damp);
      doorAutoBlend = lerp(doorAutoBlend, 0, damp);
      hideDoorPreview(false);
      return;
    }

    // 收集 30m 循环池中所有门的真实世界坐标（覆盖第一段与第二循环段，roomId@worldZ 唯一标识防抖）
    const candidates = [];
    for (const seg of pool) {
      for (const pivot of seg.doors) {
        const d = pivot.userData;
        const wz = d.stationZ + seg.group.position.z;
        const ahead = pos.z - wz;
        if (ahead >= -2.1 && ahead <= 13.5) {
          candidates.push({
            pivot,
            doorId: d.doorId,
            side: d.side,
            worldZ: wz,
            ahead,
            key: `${d.doorId}@${wz.toFixed(2)}`,
          });
        }
      }
    }

    let chosen = null;
    if (candidates.length) {
      const currentMatch = doorFocus.doorKey
        ? candidates.find(c => c.key === doorFocus.doorKey && c.ahead > -1.2 && c.ahead <= 5.4)
        : null;
      if (currentMatch) {
        chosen = currentMatch;
      } else {
        const nearBand = candidates
          .filter(c => c.ahead > -1.2 && c.ahead <= 5.3)
          .sort((a, b) => Math.abs(a.ahead - 3.6) - Math.abs(b.ahead - 3.6));
        if (nearBand.length) {
          chosen = nearBand[0];
        } else {
          const farAhead = candidates
            .filter(c => c.ahead > 5.3 && c.ahead <= 13.5)
            .sort((a, b) => a.ahead - b.ahead);
          chosen = farAhead[0] || null;
        }
      }
    }

    // 2.8 前庭迎宾保护区：访问者正处于前庭迎宾交互段（z > -0.65）时先专注本人挥手与视差礼让，避免提前向左偏转注视 Lab 门导致人物出画或字标与门牌重叠
    if (pos.z > -0.65 && entranceHost.active && !entranceHost.completed) {
      chosen = null;
    }

    if (!chosen) {
      doorFocus.state = 'IDLE';
      doorFocus.roomId = null;
      doorFocus.worldZ = null;
      doorFocus.doorKey = null;
      doorFocus.doorPivot = null;
      doorFocus.ahead = 99;
      doorFocus.turnProgress = 0;
      doorAutoTargetYaw = 0;
      doorAutoTargetPitch = 0;
      const damp = reduced ? 1 : 1 - Math.exp(-dt * 5.2);
      doorAutoYaw = lerp(doorAutoYaw, 0, damp);
      doorAutoPitch = lerp(doorAutoPitch, 0, damp);
      doorAutoBlend = lerp(doorAutoBlend, 0, damp);
      hideDoorPreview(false);
      return;
    }

    doorFocus.doorKey = chosen.key;
    doorFocus.roomId = chosen.doorId;
    doorFocus.worldZ = chosen.worldZ;
    doorFocus.side = chosen.side;
    doorFocus.ahead = chosen.ahead;
    doorFocus.doorPivot = chosen.pivot;

    // 依据真实门洞世界坐标计算自然注视朝向角（参考 ITom glance，柔和转向不抢夺手动控制）
    const doorCenter = V(chosen.side * 2.06, 1.38, chosen.worldZ);
    const toDoor = doorCenter.clone().sub(pos);
    const horizDist = Math.max(0.4, Math.hypot(toDoor.x, toDoor.z));
    const rawYaw = Math.atan2(-toDoor.x, -toDoor.z);
    const idealYaw = clamp(rawYaw, -0.48, 0.48);
    const idealPitch = clamp(Math.atan2(toDoor.y, horizDist) * 0.42, -0.09, 0.05);

    let distWeight = 0;
    if (chosen.ahead >= 4.0) {
      distWeight = smoothstep(11.5, 4.0, chosen.ahead);
    } else if (chosen.ahead >= 1.25) {
      distWeight = 1.0;
    } else {
      distWeight = smoothstep(-1.6, 1.25, chosen.ahead);
    }

    const now = performance.now();
    const recentManualMove = (now - manualLookLastMoveAt) < 2200;
    const manualDivergence = Math.abs(corridorTargetYaw - idealYaw * distWeight);
    const manualAwayFromDoor = recentManualMove && !pointerOnDoorPreview && (
      Math.abs(corridorTargetYaw) > 0.24 && (Math.sign(corridorTargetYaw) !== Math.sign(idealYaw) || manualDivergence > 0.42)
    );
    doorFocus.manualOverride = manualAwayFromDoor || corridorManualHold;

    const targetBlend = doorFocus.manualOverride ? 0.0 : distWeight;
    doorAutoTargetYaw = idealYaw * distWeight;
    doorAutoTargetPitch = idealPitch * distWeight;

    // 靠近渐柔转向、离开加速回正防拖尾
    const isReleasing = targetBlend < doorAutoBlend;
    const yawRate = isReleasing ? 7.4 : 4.5;
    const yawDamp = reduced ? 1 : 1 - Math.exp(-dt * yawRate);
    const blendDamp = reduced ? 1 : 1 - Math.exp(-dt * (isReleasing ? 7.8 : 4.8));
    doorAutoBlend = lerp(doorAutoBlend, targetBlend, blendDamp);
    doorAutoYaw = lerp(doorAutoYaw, doorAutoTargetYaw, yawDamp);
    doorAutoPitch = lerp(doorAutoPitch, doorAutoTargetPitch, yawDamp);

    const yawErr = Math.abs((corridorLookYaw + doorAutoYaw * doorAutoBlend) - idealYaw);
    const turnAlign = clamp(1 - yawErr / Math.max(0.28, Math.abs(idealYaw) + 0.12), 0, 1);
    doorFocus.turnProgress = clamp(doorAutoBlend * (0.45 + 0.55 * turnAlign), 0, 1);

    if (distWeight > 0.04) {
      doorFocus.state = 'APPROACHING';
      doorFocus.previewReadyAt = 0;
      // 渐进式紧凑门牌提示：距门约 7.5m 开始淡入，约 4.5m 完整清晰可见，经过门前 (<1.25m) 平滑淡出
      const hintAlpha = smoothstep(7.55, 4.5, chosen.ahead) * smoothstep(1.15, 2.05, chosen.ahead);
      if (hintAlpha > 0.04 && !doorFocus.manualOverride) {
        const st = STORE.getRoom(chosen.doorId);
        if (st) {
          renderDoorPreviewCard(st, chosen.key, chosen.worldZ, {
            stage: 'compact',
            fadeAlpha: hintAlpha,
            isExploreMode: false,
          });
        }
      } else {
        hideDoorPreview(false);
      }
    } else {
      doorFocus.state = 'IDLE';
      doorFocus.previewReadyAt = 0;
      hideDoorPreview(false);
    }
  }

  function updateDoors(dt) {
    const isGuided = mode === 'guided' && !transition;
    const isOverview = mode === 'overview';
    const isExplore = mode === 'explore' && !transition;
    const isRoomOrDoorTrans = mode === 'room' || Boolean(activeDoorTarget && (activeDoorTarget.entering || activeDoorTarget.leaving));

    for (const seg of pool) {
      for (const door of seg.doors) {
        const d = door.userData;
        const worldZ = d.stationZ + seg.group.position.z;
        const ahead = pos.z - worldZ;
        const distToDoor = Math.hypot(pos.x - (d.side < 0 ? -2.06 : 2.06), pos.z - worldZ);
        const isHovered = hoveredDoorId === d.doorId
          && (hoveredDoorWorldZ === null || Math.abs(worldZ - hoveredDoorWorldZ) < 3.0)
          && distToDoor < 10.5;
        const doorKeyNow = `${d.doorId}@${worldZ.toFixed(2)}`;
        const isLockedPreviewDoor = doorCameraOverride.active
          && (doorCameraOverride.phase === 'aligning' || doorCameraOverride.phase === 'preview')
          && doorCameraOverride.doorKey === doorKeyNow;
        const isFocused = doorFocus.doorKey === doorKeyNow
          && (doorFocus.state === 'APPROACHING' || doorFocus.state === 'ALIGNING' || doorFocus.state === 'PREVIEW');
        const isTargetActiveDoor = Boolean(
          activeDoorTarget
          && d.doorId === activeDoorTarget.roomId
          && Math.abs(worldZ - activeDoorTarget.worldZ) < 2.5
        );

        let targetAngle = 0;
        let targetGlow = 0;
        let targetHandlePress = 0;

        if (isOverview) {
          targetAngle = d.openSign * Math.PI * 0.16;
        } else if (isLockedPreviewDoor) {
          // 2.7 专项修复：ALIGNING 与 PREVIEW 期间保持目标门扇接近平正闭合（~1°），绝不大幅打开导致门牌倾斜！
          targetAngle = d.openSign * 0.014;
          targetGlow = 0.22;
          targetHandlePress = 0.06;
        } else if (isRoomOrDoorTrans) {
          // 仅当前目标门执行进入/室内/离开动画，严禁让循环池其他门同时异常开启！
          if (isTargetActiveDoor) {
            if (activeDoorTarget.entering) {
              const prog = activeDoorTarget.progress || 0;
              // 前 22% 门把手轻微下压，同时门扇快速充分展开至 ~106° 与穿门平滑重叠
              targetHandlePress = prog < 0.24 ? Math.sin((prog / 0.24) * Math.PI) : 0;
              const openRatio = clamp(prog / 0.34, 0.28, 1.0);
              targetAngle = d.openSign * Math.PI * (0.28 + 0.34 * openRatio);
              targetGlow = 0.22 * (1 - prog);
            } else if (activeDoorTarget.leaving) {
              const prog = activeDoorTarget.progress || 0;
              targetAngle = d.openSign * Math.PI * lerp(0.58, 0.14, smoothstep(0.35, 1.0, prog));
            } else {
              targetAngle = d.openSign * Math.PI * 0.58;
            }
          } else {
            targetAngle = 0;
            targetGlow = 0;
          }
        } else if (isExplore) {
          // 纯第一人称自由探索：靠近门洞 < 2.65m 时自动大方展开至 86°，解除碰撞盒供玩家自由步入/步出五房间！
          if (distToDoor < 2.65) {
            d.isOpen = true;
          } else if (distToDoor > 3.6) {
            d.isOpen = false;
          }
          if (d.isOpen) {
            targetAngle = d.openSign * Math.PI * 0.48;
            targetGlow = 0.22;
          } else if (isHovered || isFocused) {
            targetAngle = d.openSign * Math.PI * 0.036; // ~6.5° 轻微迎客，保证门牌清晰可读
            targetGlow = 0.24;
          }
        } else if (isGuided) {
          // 2.7 专项修复：APPROACHING 仅允许约 5°~7° 轻微迎客动效，保持门牌朝向可读；ENTERING 才执行完整开门
          if (isFocused && doorFocus.state === 'APPROACHING') {
            const ramp = smoothstep(7.5, 3.8, ahead) * smoothstep(-1.2, 1.2, ahead);
            targetAngle = d.openSign * Math.PI * 0.036 * ramp; // 最大 ~6.5°
            targetGlow = 0.18 * ramp;
          } else if (isHovered) {
            targetAngle = d.openSign * Math.PI * 0.036;
            targetGlow = 0.24;
          }
          d.isOpen = Math.abs(targetAngle) > 0.2;
        }

        // 室内静止后仅隐藏当前房间对应那扇门（防止挡住内部回头视线），不影响循环池其他门
        door.visible = !(
          mode === 'room'
          && !transition
          && room
          && d.doorId === room.station.id
          && Math.abs(worldZ - room.z) < 2.5
        );

        const dampSpeed = (isTargetActiveDoor && activeDoorTarget?.entering) ? 11.5 : (isLockedPreviewDoor ? 9.5 : 7.2);
        const damp = reduced ? 1 : 1 - Math.exp(-dt * dampSpeed);
        d.angle = lerp(d.angle, targetAngle, damp);
        d.hoverGlow = lerp(d.hoverGlow || 0, targetGlow, damp);
        d.handlePress = lerp(d.handlePress || 0, targetHandlePress, reduced ? 1 : 1 - Math.exp(-dt * 14));
        door.rotation.y = d.baseYaw + d.angle;
        if (isLockedPreviewDoor || isFocused) {
          doorFocus.doorAngleDeg = Number((Math.abs(d.angle) * 180 / Math.PI).toFixed(2));
        }
        for (const hm of d.handleMeshes || []) {
          hm.rotation.z = (hm.userData.origRotZ || 0) - d.handlePress * 0.22;
        }
        for (const fm of d.faceMats || []) {
          fm.emissive.setRGB(0.28 * d.hoverGlow, 0.22 * d.hoverGlow, 0.16 * d.hoverGlow);
        }
        door.updateMatrixWorld(true);
      }
    }
  }

  /* ==================== 10. 展品微预览、INSPECT 飞入/翻转展陈层、房间抽屉与 Spaces ==================== */
  const objectTagEl = $('#objectTag');
  const objectDetailEl = $('#objectDetail');
  const objectDetailBody = $('#objectDetailBody');
  const objectDetailKind = $('#objectDetailKind');
  const roomDrawerEl = $('#roomDrawer');
  const roomDrawerBody = $('#roomDrawerBody');
  const demoOverlay = $('#demoOverlay');
  const demoFrame = $('#demoFrame');
  const readerOverlay = $('#readerOverlay');
  const readerSidebar = $('#readerSidebar');
  const readerArticle = $('#readerArticle');
  const readerProgress = $('#readerProgress');
  const exploreCrosshair = $('#exploreCrosshair');
  const crosshairLabel = $('#crosshairLabel');
  const exploreGate = $('#exploreGate');
  const mobilePad = $('#mobilePad');

  // 初始化 Spaces 建筑平面图控制器
  const spacesMap = new window.RizetSpacesMap.SpacesMapController({
    onEnterRoom: rid => enterRoom(rid),
    onJumpWaypoint: wpId => jumpToWaypoint(wpId),
    onClose: () => {
      syncExploreUI();
      canvas.focus({ preventScroll: true });
    },
  });

  function openSpacesMap(preselectRoomId = null) {
    if (doorCameraOverride.active) {
      cancelDoorCameraOverride({ restoreOffset: true, keepCurrentPose: true });
    }
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    hideDoorPreview(true);
    hideRoomWelcome(true);
    collapseIsland(true);
    const locId = mode === 'overview' ? 'overview'
      : mode === 'explore' ? (exploreCtrl.currentZoneId || 'corridor')
      : room ? room.station.id : 'corridor';
    spacesMap.open(locId);
    if (preselectRoomId) spacesMap.selectRoom(preselectRoomId);
    syncExploreUI();
  }

  function closeAllOverlays(instant = false) {
    if (doorCameraOverride.active) {
      cancelDoorCameraOverride({ restoreOffset: true, keepCurrentPose: true });
    }
    closeDemoExperience(instant);
    if (!readerOverlay.hidden) closeReader(instant);
    closeRoomDrawer();
    closeObjectDetail(instant);
    hideDoorPreview(instant);
    hideOverviewPreview();
    if (spacesMap.isOpen) spacesMap.close(true);
    hideObjectTag(true);
  }

  function captureSpaceSnapshot() {
    return {
      mode,
      navMode,
      camState,
      p,
      targetP,
      pos: pos.clone(),
      look: look.clone(),
      fov: camera.fov,
      offset: viewOffsetWeight,
      room: room ? { ...room, position: room.position.clone(), target: room.target.clone() } : null,
      corridorLookYaw,
      corridorLookPitch,
      roomDragYaw,
      roomDragPitch,
      exploreState: mode === 'explore' ? {
        feetPos: exploreCtrl.feetPos.clone(),
        yaw: exploreCtrl.yaw,
        pitch: exploreCtrl.pitch,
        zoneId: exploreCtrl.currentZoneId,
      } : null,
    };
  }

  function restoreSpaceSnapshot(snap, instant = false) {
    if (!snap) return;
    navMode = snap.navMode || navMode;
    document.body.dataset.navMode = navMode;
    p = snap.p ?? p;
    targetP = snap.targetP ?? targetP;
    setModeUI(snap.mode, snap.room?.station || null);
    room = snap.room;
    activeDoorTarget = snap.room
      ? { roomId: snap.room.station.id, worldZ: snap.room.z, entering: false, leaving: false, progress: 1 }
      : null;
    corridorLookYaw = corridorTargetYaw = snap.corridorLookYaw || 0;
    corridorLookPitch = corridorTargetPitch = snap.corridorLookPitch || 0;
    roomLookYawOffset = roomTargetYawOffset = 0;
    roomLookPitchOffset = roomTargetPitchOffset = 0;
    roomDragYaw = roomTargetDragYaw = snap.roomDragYaw || 0;
    roomDragPitch = roomTargetDragPitch = snap.roomDragPitch || 0;
    exploreCtrl.clearInput();

    if (snap.mode === 'explore' && snap.exploreState) {
      syncSegments(snap.exploreState.feetPos.z, false);
      exploreCtrl.enterAt(snap.pos, snap.look, snap.exploreState.zoneId, { autoStarted: true });
      exploreCtrl.feetPos.copy(snap.exploreState.feetPos);
      exploreCtrl.yaw = exploreCtrl.targetYaw = snap.exploreState.yaw;
      exploreCtrl.pitch = exploreCtrl.targetPitch = snap.exploreState.pitch;
      exploreCtrl._syncCameraOutput(0);
    }

    const targetOffset = snap.offset ?? (snap.mode === 'overview' && !isCompactOverview() ? 1 : 0);
    if (instant || snap.mode === 'explore' || (pos.distanceTo(snap.pos) < 0.04 && look.distanceTo(snap.look) < 0.04)) {
      pos.copy(snap.pos);
      look.copy(snap.look);
      camera.fov = snap.fov;
      applyCameraViewOffset(targetOffset);
      camera.updateProjectionMatrix();
      camera.lookAt(look);
      camState = snap.camState || (snap.mode === 'explore' ? 'ExploreRoom' : snap.mode === 'room' ? 'GuidedRoom' : snap.mode === 'overview' ? 'Overview' : 'GuidedCorridor');
    } else {
      startTransition({
        duration: 0.44,
        stateDuring: 'Returning',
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
          camState = snap.camState || (snap.mode === 'room' ? 'GuidedRoom' : snap.mode === 'overview' ? 'Overview' : 'GuidedCorridor');
        },
      });
    }
    syncExploreUI();
  }

  function formatObjectDirectAction(bind) {
    if (bind?.openDrawerRoom) return bind.action || '浏览全部内容 →';
    const c = bind?.content;
    if (!c) return '打开详情 →';
    if (c.type === 'experiment') {
      if (bind.forceReader) return '查看实验手稿 →';
      return (c.hasDemo || bind.detail?.demoUrl || c.link) ? '立即体验 Demo →' : '查看实验记录 →';
    }
    if (c.type === 'project') return bind.roomId === 'courtyard' ? '查看产品亮点 →' : '阅读深度案例 →';
    if (c.type === 'thought') return '阅读观点详情 →';
    if (c.type === 'essay' || c.type === 'product-note') return '阅读全文 →';
    if (c.type === 'about') return '了解个人档案 →';
    return bind.action || '打开详情 →';
  }

  function renderObjectTagNow(exhibitId, exhibitObj, clientX, clientY) {
    const bind = STORE.getObjectBinding(exhibitId);
    if (!bind || !bind.content || isOverlayBlocking3D()) return hideObjectTag(true);
    hoveredExhibit = exhibitId;
    hoveredExhibitObj = exhibitObj || hoveredExhibitObj;
    const c = bind.content;
    $('#objectTagCategory').textContent = bind.category;
    $('#objectTagStatus').textContent = bind.openDrawerRoom ? '全量目录' : (c.status || '');
    $('#objectTagTitle').textContent = bind.openDrawerRoom ? (bind.category.split('·')[1]?.trim() || c.title) : c.title;
    // 2.8 L2 轻量识别：保持 1 行精炼定位；Lab 实验设备额外显现「研究手稿」辅助按钮，主按钮一键体验可玩 Demo
    const subLine = bind.openDrawerRoom
      ? (bind.openDrawerRoom === 'notes' ? '按文章、产品拆解与体验测评分类分页浏览全部内容' : '浏览全部代表项目与产品工程档案')
      : (c.subtitle || c.summary || '').trim();
    const descEl = $('#objectTagDesc');
    if (descEl) {
      descEl.textContent = subLine;
      descEl.hidden = !subLine;
    }
    $('#objectTagBtn').textContent = formatObjectDirectAction(bind);
    const secBtn = $('#objectTagSecBtn');
    if (secBtn) {
      const showLabNotes = c.type === 'experiment' && !bind.forceReader && Boolean(bind.detail?.demoUrl || c.link);
      secBtn.hidden = !showLabNotes;
      secBtn.textContent = '研究手稿';
    }
    objectTagEl.hidden = false;

    const cardW = 282;
    const cardH = 128;
    const px = clientX + 18 + cardW > innerWidth - 16
      ? Math.max(16, clientX - cardW - 18)
      : Math.max(16, clientX + 18);
    const py = clamp(clientY - 24, 72, Math.max(72, innerHeight - cardH - 86));
    objectTagEl.style.left = `${px.toFixed(0)}px`;
    objectTagEl.style.top = `${py.toFixed(0)}px`;
  }

  function scheduleObjectTag(exhibitId, exhibitObj, clientX, clientY) {
    clearTimeout(hoverHideTimer);
    if (!STORE.getObjectBinding(exhibitId) || isOverlayBlocking3D()) {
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
      if (pendingHoverId === exhibitId && !isOverlayBlocking3D() && !transition) {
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

  objectTagEl.addEventListener('pointerenter', () => { pointerOnPreview = true; clearTimeout(hoverHideTimer); });
  objectTagEl.addEventListener('pointerleave', () => { pointerOnPreview = false; hideObjectTag(false); });
  objectTagEl.addEventListener('click', e => {
    e.stopPropagation();
    const id = hoveredExhibit;
    const obj = hoveredExhibitObj;
    hideObjectTag(true);
    if (id) openObjectDetail(obj || id);
  });
  $('#objectTagBtn').addEventListener('click', e => {
    e.stopPropagation();
    const id = hoveredExhibit;
    const obj = hoveredExhibitObj;
    hideObjectTag(true);
    if (id) openObjectDetail(obj || id);
  });
  $('#objectTagSecBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    const id = hoveredExhibit;
    const obj = hoveredExhibitObj;
    hideObjectTag(true);
    if (id) openObjectDetail(obj || id, { forceReader: true });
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

  function renderObjectDetailContent(objectId) {
    const bind = STORE.getObjectBinding(objectId);
    if (!bind || !bind.content) return;
    const c = bind.content;
    const d = bind.detail || {};

    objectDetailEl.className = `object-detail kind-${c.type}`;
    objectDetailKind.textContent = bind.category;
    objectDetailBody.replaceChildren();

    if (c.type === 'project') {
      const isEnTitle = /^[A-Za-z0-9\s.-]+$/.test(c.title);
      objectDetailBody.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill is-warm">${c.status}</span>
          <span>${d.platform || ''}</span>
          <span>·</span>
          <span>${c.date}</span>
        </div>
        <h3 class="od-title${isEnTitle ? ' is-serif' : ''}">${c.title}</h3>
        <p class="od-sub">${c.subtitle}</p>
        ${c.cover ? `<img class="od-cover" src="${c.cover}" alt="${c.title}">` : ''}
        <div class="od-callout"><strong>核心产品判断：</strong>${d.keyJudgment || c.summary}</div>
        <div class="od-mini-grid">
          <div class="od-mini-item"><h5>${d.sections[1].heading}</h5><p>${d.sections[1].body}</p></div>
          <div class="od-mini-item"><h5>${d.sections[6].heading}</h5><p>${d.sections[6].body}</p></div>
        </div>
      `;
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      actions.append(makeDetailBtn('阅读完整案例详情', 'article-link-btn', () => {
        openReader({ contentId: c.id, fromDetail: true });
      }));
      for (const lk of d.links || []) {
        if (lk.external && lk.url) actions.append(makeDetailLink(lk.label, lk.url, 'article-link-btn is-secondary'));
        else if (lk.action === 'openDemo') actions.append(makeDetailBtn(lk.label, 'article-link-btn is-secondary', () => openDemoExperience(lk.demoId, 'detail')));
      }
      objectDetailBody.append(actions);
    } else if (c.type === 'experiment') {
      objectDetailBody.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill ${c.status === '进行中' ? 'is-warm' : ''}">${c.status}</span>
          <span>Lab 实验原型</span>
          <span>·</span>
          <span>${c.date}</span>
        </div>
        <h3 class="od-title">${c.title}</h3>
        <p class="od-sub">${c.subtitle}</p>
        <div class="od-callout"><strong>核心假设：</strong>${d.sections[1].body}</div>
        <div class="od-mini-grid">
          <div class="od-mini-item"><h5>${d.sections[0].heading}</h5><p>${d.sections[0].body}</p></div>
          <div class="od-mini-item"><h5>${d.sections[7].heading}</h5><p>${d.sections[7].body}</p></div>
        </div>
      `;
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      if (d.demoId) {
        actions.append(makeDetailBtn('体验在线交互 Demo', 'article-link-btn', () => openDemoExperience(d.demoId, 'detail')));
      }
      actions.append(makeDetailBtn('阅读完整实验记录', 'article-link-btn is-secondary', () => openReader({ contentId: c.id, fromDetail: true })));
      objectDetailBody.append(actions);
    } else if (c.type === 'thought') {
      const list = STORE.getThoughtsBySubtype(bind.thoughtCategory);
      objectDetailBody.innerHTML = `
        <h3 class="od-title">${bind.category}</h3>
        <p class="od-sub">${c.summary}</p>
      `;
      const grid = document.createElement('div');
      grid.className = 'od-mini-grid';
      for (const th of list) {
        const card = document.createElement('div');
        card.className = 'od-mini-item';
        card.innerHTML = `<h5>${th.tags[0]} · ${th.date}</h5><p style="font-weight:600;color:var(--ink);margin-bottom:5px;">${th.question}</p><p>${th.view}</p>`;
        grid.append(card);
      }
      objectDetailBody.append(grid);
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      actions.append(makeDetailBtn('在阅读器浏览全部思考', 'article-link-btn', () => openReader({ contentId: c.id, fromDetail: true })));
      objectDetailBody.append(actions);
    } else if (c.type === 'essay' || c.type === 'product-note') {
      const roomNotes = STORE.getRoomContents('notes');
      const filtered = bind.noteGroup === 'essays' ? roomNotes.filter(n => n.subtype === 'essays')
        : bind.noteGroup === 'product-notes' ? roomNotes.filter(n => n.type === 'product-note')
        : bind.noteGroup === 'research' ? roomNotes.filter(n => n.subtype === 'research')
        : roomNotes;
      objectDetailBody.innerHTML = `
        <h3 class="od-title">${c.title}</h3>
        <p class="od-sub">${c.summary}</p>
      `;
      for (const nt of filtered) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'od-list-btn';
        btn.innerHTML = `<strong>${nt.title}</strong><span>${nt.subtitle} · ${nt.date}</span>`;
        btn.onclick = () => openReader({ contentId: nt.id, fromDetail: true });
        objectDetailBody.append(btn);
      }
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      actions.append(makeDetailBtn('阅读本篇详情', 'article-link-btn', () => openReader({ contentId: c.id, fromDetail: true })));
      objectDetailBody.append(actions);
    } else if (c.type === 'about') {
      const startIdx = clamp(bind.focusDim ?? 0, 0, Math.max(0, d.sections.length - 2));
      const picked = d.sections.slice(startIdx, startIdx + 2);
      objectDetailBody.innerHTML = `
        <div class="article-meta-row"><span class="article-pill">${d.role}</span></div>
        <h3 class="od-title is-serif">${c.title}</h3>
        <p class="od-sub">${c.summary}</p>
      `;
      const grid = document.createElement('div');
      grid.className = 'od-mini-grid';
      for (const sec of picked) {
        const item = document.createElement('div');
        item.className = 'od-mini-item';
        item.innerHTML = `<h5>${sec.heading}</h5><p>${sec.body}</p>`;
        grid.append(item);
      }
      objectDetailBody.append(grid);
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      actions.append(makeDetailBtn('阅读完整关于我', 'article-link-btn', () => openReader({ contentId: c.id, fromDetail: true })));
      for (const ct of (d.contact || []).slice(0, 2)) {
        actions.append(makeDetailLink(ct.label, ct.href, 'article-link-btn is-secondary'));
      }
      objectDetailBody.append(actions);
    }
  }

  // 2.7 双向共享元素 FLIP 过渡浮层（3D 世界投影 ⇄ DOM 阅读器封面无缝衔接，支持快速取消零残影）
  const sharedLayerEl = $('#sharedElementLayer');
  const sharedImgEl = $('#sharedElementImg');
  let sharedTransitionTimer = 0;
  let lastReaderSourceObj = null;
  let lastReaderCoverSrc = '';
  let reverseSharedPlayed = 0;
  let lastReverseSharedContentId = null;

  function findVisibleExhibitForContent(contentId) {
    if (!contentId) return null;
    const matched = activeExhibitPicks
      .filter(o => {
        const eid = o.userData?.exhibitId;
        if (!eid) return false;
        const bind = STORE.getObjectBinding(eid);
        return bind?.content?.id === contentId || eid === contentId;
      })
      .map(o => ({ o, d: o.getWorldPosition(V(0, 0, 0)).distanceTo(camera.position) }))
      .sort((a, b) => a.d - b.d);
    return matched[0]?.o || null;
  }

  function cancelSharedElementTransition() {
    clearTimeout(sharedTransitionTimer);
    if (sharedLayerEl) sharedLayerEl.hidden = true;
    if (sharedImgEl) {
      sharedImgEl.style.transition = '';
      sharedImgEl.style.transform = '';
      sharedImgEl.style.opacity = '';
    }
  }

  function playSharedElementTransition(sourceObj, coverUrl, targetRectFn, onMidpoint) {
    cancelSharedElementTransition();
    if (reduced || !sourceObj || !coverUrl || !sharedLayerEl || !sharedImgEl) {
      onMidpoint();
      return;
    }
    const fromRect = interactionMgr.projectObjectScreenRect(sourceObj);
    if (!fromRect) {
      onMidpoint();
      return;
    }

    // 1. 在 3D 展品当前屏幕投影位置落位同一真实封面
    sharedImgEl.src = coverUrl;
    sharedImgEl.style.transition = 'none';
    sharedImgEl.style.left = `${fromRect.left.toFixed(1)}px`;
    sharedImgEl.style.top = `${fromRect.top.toFixed(1)}px`;
    sharedImgEl.style.width = `${fromRect.width.toFixed(1)}px`;
    sharedImgEl.style.height = `${fromRect.height.toFixed(1)}px`;
    sharedImgEl.style.transform = 'translate3d(0,0,0) scale(1)';
    sharedImgEl.style.opacity = '0.96';
    sharedLayerEl.hidden = false;

    // 2. 立即挂载阅读器以获取精确目标封面坐标，再以 FLIP 平滑衔接（无闪跳、无双影）
    onMidpoint();
    requestAnimationFrame(() => {
      const toRect = targetRectFn?.() || {
        left: Math.max(24, innerWidth * 0.32),
        top: 112,
        width: 190,
        height: 230,
      };
      const dx = toRect.left - fromRect.left;
      const dy = toRect.top - fromRect.top;
      const sx = clamp(toRect.width / Math.max(1, fromRect.width), 0.25, 3.0);
      const sy = clamp(toRect.height / Math.max(1, fromRect.height), 0.25, 3.0);
      sharedImgEl.style.transformOrigin = 'top left';
      sharedImgEl.style.transition = 'transform 0.36s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease';
      sharedImgEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      sharedTransitionTimer = setTimeout(() => {
        sharedImgEl.style.opacity = '0';
        sharedTransitionTimer = setTimeout(() => {
          sharedLayerEl.hidden = true;
        }, 180);
      }, 240);
    });
  }

  function playReverseSharedElementTransition(targetObj, coverUrl, fromRect, contentId) {
    cancelSharedElementTransition();
    if (reduced || !targetObj || !coverUrl || !fromRect || fromRect.width < 12 || fromRect.height < 12 || !sharedLayerEl || !sharedImgEl) {
      return false;
    }
    const toRect = interactionMgr.projectObjectScreenRect(targetObj);
    if (!toRect || toRect.width < 10 || toRect.height < 10) return false;

    reverseSharedPlayed++;
    lastReverseSharedContentId = contentId || null;

    sharedImgEl.src = coverUrl;
    sharedImgEl.style.transition = 'none';
    sharedImgEl.style.left = `${fromRect.left.toFixed(1)}px`;
    sharedImgEl.style.top = `${fromRect.top.toFixed(1)}px`;
    sharedImgEl.style.width = `${fromRect.width.toFixed(1)}px`;
    sharedImgEl.style.height = `${fromRect.height.toFixed(1)}px`;
    sharedImgEl.style.transformOrigin = 'top left';
    sharedImgEl.style.transform = 'translate3d(0,0,0) scale(1)';
    sharedImgEl.style.opacity = '0.94';
    sharedLayerEl.hidden = false;

    requestAnimationFrame(() => {
      const dx = toRect.left - fromRect.left;
      const dy = toRect.top - fromRect.top;
      const sx = clamp(toRect.width / Math.max(1, fromRect.width), 0.18, 2.8);
      const sy = clamp(toRect.height / Math.max(1, fromRect.height), 0.18, 2.8);
      sharedImgEl.style.transition = 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease';
      sharedImgEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      sharedTransitionTimer = setTimeout(() => {
        sharedImgEl.style.opacity = '0';
        sharedTransitionTimer = setTimeout(() => {
          sharedLayerEl.hidden = true;
        }, 170);
      }, 220);
    });
    return true;
  }

  // 2.4 统一点击物件交互链：Discover → Focus → Reveal → Shared Element → Read（一次点击即直达有效阅读信息！）
  function openObjectDetail(exhibitObjOrId, opts = {}) {
    const isId = typeof exhibitObjOrId === 'string';
    const id = isId ? exhibitObjOrId : exhibitObjOrId?.userData?.exhibitId;
    const bind = STORE.getObjectBinding(id);
    if (!bind || !bind.content) return;

    const exhibitObj = isId
      ? activeExhibitPicks
        .filter(o => o.userData.exhibitId === id)
        .map(o => ({ o, d: o.getWorldPosition(V(0, 0, 0)).distanceTo(camera.position) }))
        .sort((a, b) => a.d - b.d)[0]?.o || null
      : exhibitObjOrId;

    // 兼容 2.3 明确测试原 side inspect card 的调用参数 opts.inspectOnly
    if (opts.inspectOnly) {
      if (mode === 'explore') exploreCtrl.releaseLock();
      hideObjectTag(true);
      hideDoorPreview(true);
      collapseIsland(true);
      if (!preFocusSnapshot) preFocusSnapshot = captureSpaceSnapshot();
      activeObjectDetailId = id;
      objectDetailSuspended = false;
      renderObjectDetailContent(id);
      objectDetailEl.hidden = false;
      document.body.classList.add('detail-open');
      objectDetailBody.scrollTop = 0;
      interactionMgr.beginInspectObject(id, exhibitObj, bind.interactionType || 'poster');
      camState = 'ObjectFocus';
      syncExploreUI();
      return;
    }

    // 2.8 空间全量目录桌/过程台热区直通对应全量目录台
    if (bind.openDrawerRoom && !opts.forceReader) {
      if (mode === 'explore') exploreCtrl.releaseLock();
      hideObjectTag(true);
      hideDoorPreview(true);
      collapseIsland(true);
      openRoomDrawer(bind.openDrawerRoom);
      return;
    }

    // 2.8 Lab 实验设备屏幕一次点击直接进入可玩交互 Demo（传 forceReader 或点击研究手稿时进阅读器）
    if (bind.roomId === 'lab' && bind.content.type === 'experiment' && !bind.forceReader && !opts.forceReader) {
      const targetDemoUrl = bind.detail?.demoUrl || bind.content.link;
      if (targetDemoUrl) {
        if (mode === 'explore') exploreCtrl.releaseLock();
        hideObjectTag(true);
        hideDoorPreview(true);
        collapseIsland(true);
        openDemoExperience(bind.content.id, 'space');
        return;
      }
    }

    // 2.8 默认路径：点击展品一次即连贯完成物理微聚焦 + 共享封面过渡 → 统一阅读器（带 entryContext 区分 Garden/Work 详略）
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    hideDoorPreview(true);
    collapseIsland(true);

    const coverUrl = STORE.resolveCover(bind.content, bind.coverOverride || '');
    const layoutPref = bind.readerLayout || (bind.content.type === 'thought' ? 'd1' : 'd3');
    const colId = bind.collectionId || STORE.getDefaultCollectionForContent(bind.content.id);

    openReader({
      contentId: bind.content.id,
      collectionId: colId,
      entryContext: bind.roomId || colId,
      layout: layoutPref,
      sourceObj: exhibitObj,
      coverOverride: coverUrl,
      focusDim: bind.focusDim,
      pushHistory: true,
    });
  }

  function closeObjectDetail(instant = false) {
    if (objectDetailEl.hidden && !objectDetailSuspended && !interactionMgr.inspected) return;
    objectDetailEl.hidden = true;
    objectDetailSuspended = false;
    activeObjectDetailId = null;
    document.body.classList.remove('detail-open');
    interactionMgr.endInspectObject(instant);

    if (readerOverlay.hidden && demoOverlay.hidden) {
      const snap = preFocusSnapshot;
      preFocusSnapshot = null;
      if (snap) restoreSpaceSnapshot(snap, instant);
      clearUrlHashIfManaged();
      canvas.focus({ preventScroll: true });
    }
    syncExploreUI();
  }

  $('#objectDetailClose').onclick = () => closeObjectDetail(false);

  /* ---------- 2.8 无限扩容空间全量目录台（兼容 nihao 分类筛选、自动排序分页、3+N 扩展实验与镜头聚焦联动） ---------- */
  const drawerFilterState = { notesFilter: '全部', notesPage: 1 };
  const NOTES_PER_PAGE = 6;

  function openRoomDrawer(roomId) {
    const r = STORE.getRoom(roomId);
    if (!r) return;
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    hideDoorPreview(true);
    collapseIsland(true);

    activeRoomDrawerId = roomId;
    roomDrawerEl.dataset.room = roomId;
    $('#roomDrawerCode').textContent = `${r.num} / ${r.code}`;
    $('#roomDrawerTitle').textContent = `${r.label} · ${r.zh}`;
    $('#roomDrawerDesc').textContent = r.shortDesc;

    const allItems = STORE.getRoomContents(roomId);
    roomDrawerBody.replaceChildren();

    const addSectionLabel = text => {
      const h = document.createElement('h3');
      h.className = 'rd-section-label';
      h.textContent = text;
      roomDrawerBody.append(h);
    };

    const makeCollectionRow = (item, metaText, entryCtx = roomId) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'rd-collection-row';
      row.dataset.contentId = item.id;
      row.innerHTML = `
        <div>
          <strong>${item.title}</strong>
          <span>${metaText || `${item.subtitle} · ${item.date}`}</span>
        </div>
        <span class="rd-collection-arrow" aria-hidden="true">→</span>
      `;
      row.onclick = () => {
        closeRoomDrawer();
        openReader({ contentId: item.id, collectionId: roomId, entryContext: entryCtx });
      };
      return row;
    };

    if (roomId === 'lab') {
      addSectionLabel(`Experiments · 实验原型与可扩展实验台（${allItems.length}）`);
      const grid = document.createElement('div');
      grid.className = 'rd-featured-grid';
      const labStops = getStopsForRoom('lab') || [];
      for (const item of allItems) {
        const d = STORE.getDetail(item.id) || {};
        const demoHref = item.link || d.demoUrl || '';
        const hasStop = labStops.some(st => st.id === item.id);
        const card = document.createElement('article');
        card.className = 'rd-card-box';
        card.dataset.contentId = item.id;

        if (item.cover && String(item.cover).trim()) {
          const thumb = document.createElement('img');
          thumb.className = 'rd-exp-thumb';
          thumb.src = item.cover;
          thumb.alt = item.title;
          card.append(thumb);
        } else {
          const art = document.createElement('div');
          art.className = 'rd-exp-art';
          art.textContent = item.art === 'film' ? '◈  ·  ◈' : '·  ·  ·';
          card.append(art);
        }

        const isWip = Boolean(item.wip || item.status === '进行中');
        const metaDiv = document.createElement('div');
        metaDiv.className = 'rd-card-meta';
        metaDiv.innerHTML = `
          <span class="rd-card-badge"><i class="rd-wip-dot${isWip ? ' is-wip' : ''}"></i>${item.status || (isWip ? '进行中' : '在线可玩')}</span>
          ${item.tag ? `<span class="rd-card-pill">${item.tag}</span>` : ''}
          <span>${item.date || ''}</span>
        `;
        const hStrong = document.createElement('strong');
        hStrong.textContent = item.title;
        const pDesc = document.createElement('p');
        pDesc.textContent = item.summary || item.desc || '';
        card.append(metaDiv, hStrong, pDesc);

        if (Array.isArray(item.points) && item.points.length) {
          const dl = document.createElement('dl');
          dl.className = 'rd-exp-points';
          for (const pt of item.points.slice(0, 3)) {
            const row = document.createElement('div');
            row.className = 'rd-exp-point-row';
            row.innerHTML = `<dt>${pt.k || '要点'}</dt><dd>${pt.v || ''}</dd>`;
            dl.append(row);
          }
          card.append(dl);
        }

        const actions = document.createElement('div');
        actions.className = 'rd-card-actions';
        if (demoHref) {
          actions.append(makeDetailBtn('立即体验 Demo →', 'rd-action-primary', () => {
            closeRoomDrawer();
            openDemoExperience(item.id, 'space');
          }));
        }
        if (hasStop && room?.station?.id === 'lab' && navMode === 'guided') {
          actions.append(makeDetailBtn('移镜至实验台', 'rd-action-sec', () => {
            closeRoomDrawer();
            focusRoomStopById(item.id);
          }));
        }
        actions.append(makeDetailBtn('查看研究手稿', demoHref ? 'rd-action-sec' : 'rd-action-primary', () => {
          closeRoomDrawer();
          openReader({ contentId: item.id, collectionId: roomId, entryContext: 'lab' });
        }));
        if (item.repo) {
          actions.append(makeDetailLink('GitHub ↗', item.repo, 'rd-action-sec'));
        }
        card.append(actions);
        grid.append(card);
      }
      roomDrawerBody.append(grid);
    } else if (roomId === 'work') {
      addSectionLabel(`Selected Work · 代表项目深度案例档案（${allItems.length}）`);
      const grid = document.createElement('div');
      grid.className = 'rd-featured-grid';
      const workStops = getStopsForRoom('work') || [];
      for (const item of allItems) {
        const d = STORE.getDetail(item.id) || {};
        const hasStop = workStops.some(st => st.id === item.id);
        const card = document.createElement('article');
        card.className = 'rd-card-box';
        card.dataset.contentId = item.id;
        card.innerHTML = `
          <div class="rd-card-meta">
            <span class="rd-card-badge">${item.status}</span>
            ${d.platform ? `<span>${d.platform}</span><span>·</span>` : ''}
            <span>${item.date}</span>
          </div>
          <strong>${item.title}</strong>
          <p>${item.subtitle}</p>
          ${d.keyJudgment ? `<div class="rd-judgment">${d.keyJudgment}</div>` : ''}
        `;
        const actions = document.createElement('div');
        actions.className = 'rd-card-actions';
        actions.append(makeDetailBtn('阅读完整项目案例 →', 'rd-action-primary', () => {
          closeRoomDrawer();
          openReader({ contentId: item.id, collectionId: 'work', entryContext: 'work' });
        }));
        if (hasStop && room?.station?.id === 'work' && navMode === 'guided') {
          actions.append(makeDetailBtn('移镜至展面', 'rd-action-sec', () => {
            closeRoomDrawer();
            focusRoomStopById(item.id);
          }));
        }
        card.append(actions);
        grid.append(card);
      }
      roomDrawerBody.append(grid);
    } else if (roomId === 'courtyard') {
      const coreWorks = allItems.filter(it => it.type === 'project');
      const thoughts = allItems.filter(it => it.type === 'thought');
      addSectionLabel(`Core Works · 核心作品展区（${coreWorks.length}）`);
      const fGrid = document.createElement('div');
      fGrid.className = 'rd-featured-grid';
      for (const item of coreWorks) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'rd-featured-card';
        card.dataset.contentId = item.id;
        card.innerHTML = `
          <div class="rd-card-meta">
            <span class="rd-card-badge">${item.status}</span>
            <span>${item.date}</span>
          </div>
          <strong>${item.title}</strong>
          <p>${item.summary}</p>
        `;
        card.onclick = () => {
          closeRoomDrawer();
          openReader({ contentId: item.id, collectionId: roomId, entryContext: 'courtyard' });
        };
        fGrid.append(card);
      }
      roomDrawerBody.append(fGrid);

      addSectionLabel(`Thinking · 产品思考展区（${thoughts.length}）`);
      const cList = document.createElement('div');
      cList.className = 'rd-collection-list';
      for (const item of thoughts) {
        cList.append(makeCollectionRow(item, `${item.subtitle} · ${item.status} · ${item.date}`, 'courtyard'));
      }
      roomDrawerBody.append(cList);
    } else if (roomId === 'notes') {
      const allSorted = STORE.getNotesByFilter('全部');
      const countMap = {
        全部: allSorted.length,
        文章: allSorted.filter(x => x.normKind === '文章').length,
        拆解: allSorted.filter(x => x.normKind === '拆解').length,
        测评: allSorted.filter(x => x.normKind === '测评').length,
      };
      const filterBar = document.createElement('div');
      filterBar.className = 'rd-filter-bar';
      for (const fk of ['全部', '文章', '拆解', '测评']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `rd-filter-tab${drawerFilterState.notesFilter === fk ? ' is-active' : ''}`;
        btn.dataset.notesFilter = fk;
        btn.innerHTML = `${fk}<sup>${countMap[fk]}</sup>`;
        btn.onclick = () => {
          drawerFilterState.notesFilter = fk;
          drawerFilterState.notesPage = 1;
          openRoomDrawer('notes');
        };
        filterBar.append(btn);
      }
      roomDrawerBody.append(filterBar);

      const rows = STORE.getNotesByFilter(drawerFilterState.notesFilter);
      const totalPages = Math.max(1, Math.ceil(rows.length / NOTES_PER_PAGE));
      drawerFilterState.notesPage = clamp(drawerFilterState.notesPage, 1, totalPages);
      const slice = rows.slice((drawerFilterState.notesPage - 1) * NOTES_PER_PAGE, drawerFilterState.notesPage * NOTES_PER_PAGE);

      const grid = document.createElement('div');
      grid.className = 'rd-featured-grid';
      for (const { item, detail: d, normKind } of slice) {
        const isNote = item.type === 'product-note';
        const isDraft = isNote && !d.body && (normKind === '测评'
          ? (STORE.isPendingText(d.verdict) && STORE.isPendingText(d.feeling))
          : (STORE.isPendingText(d.problem) && STORE.isPendingText(d.highlight) && STORE.isPendingText(d.improve)))
          && !(d.sections && d.sections.length);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'rd-featured-card';
        card.dataset.contentId = item.id;
        const periodTxt = !STORE.isPendingText(d.period) ? d.period : item.date;
        const qHtml = !STORE.isPendingText(d.question)
          ? `<div class="rd-note-question"><small>我想回答</small>${d.question}</div>`
          : '';
        card.innerHTML = `
          <div class="rd-card-meta">
            <span class="rd-card-badge">${normKind}</span>
            <span>${periodTxt || ''}</span>
            ${isDraft ? '<span class="rd-draft-pill">撰写中</span>' : ''}
            ${(!item.cover || !String(item.cover).trim()) ? '<span class="rd-card-pill">文字封面</span>' : ''}
          </div>
          <strong>${item.title}</strong>
          <p>${item.summary || d.tag || ''}</p>
          ${qHtml}
        `;
        card.onclick = () => {
          closeRoomDrawer();
          openReader({ contentId: item.id, collectionId: 'notes', entryContext: 'notes' });
        };
        grid.append(card);
      }
      roomDrawerBody.append(grid);

      if (totalPages > 1) {
        const pager = document.createElement('div');
        pager.className = 'rd-pager';
        const prevBtn = makeDetailBtn('← 上一页', 'rd-pager-btn', () => {
          drawerFilterState.notesPage = Math.max(1, drawerFilterState.notesPage - 1);
          openRoomDrawer('notes');
        });
        prevBtn.disabled = drawerFilterState.notesPage <= 1;
        const nums = document.createElement('div');
        nums.className = 'rd-pager-nums';
        for (let pg = 1; pg <= totalPages; pg++) {
          const nb = makeDetailBtn(String(pg).padStart(2, '0'), `rd-pager-btn${pg === drawerFilterState.notesPage ? ' is-active' : ''}`, () => {
            drawerFilterState.notesPage = pg;
            openRoomDrawer('notes');
          });
          nums.append(nb);
        }
        const nextBtn = makeDetailBtn('下一页 →', 'rd-pager-btn', () => {
          drawerFilterState.notesPage = Math.min(totalPages, drawerFilterState.notesPage + 1);
          openRoomDrawer('notes');
        });
        nextBtn.disabled = drawerFilterState.notesPage >= totalPages;
        const info = document.createElement('span');
        info.className = 'rd-pager-info';
        info.textContent = `共 ${rows.length} 篇`;
        pager.append(prevBtn, nums, nextBtn, info);
        roomDrawerBody.append(pager);
      }
    } else if (roomId === 'about') {
      const aboutItem = allItems[0];
      const d = aboutItem ? STORE.getDetail(aboutItem.id) || {} : {};
      const hero = document.createElement('section');
      hero.className = 'rd-about-hero';
      hero.dataset.contentId = aboutItem?.id || 'about-me';
      hero.innerHTML = `
        <span class="rd-card-badge">${d.role || STORE.brand.role}</span>
        <h3 class="rd-about-name">${STORE.brand.name}</h3>
        <p class="rd-about-sub">${STORE.brand.subtitle}</p>
        <p class="rd-about-lead">${aboutItem?.summary || ''}</p>
      `;
      const actions = document.createElement('div');
      actions.className = 'rd-card-actions';
      if (aboutItem) {
        actions.append(makeDetailBtn('阅读完整个人档案 →', 'rd-action-primary', () => {
          closeRoomDrawer();
          openReader({ contentId: aboutItem.id, collectionId: 'about', entryContext: 'about' });
        }));
      }
      const copyBtn = makeDetailBtn(`复制邮箱 · ${STORE.brand.email}`, 'rd-action-sec', () => {
        navigator.clipboard?.writeText(STORE.brand.email).catch(() => {});
        copyBtn.textContent = `已复制 · ${STORE.brand.email}`;
        setTimeout(() => { copyBtn.textContent = `复制邮箱 · ${STORE.brand.email}`; }, 1800);
      });
      actions.append(copyBtn);
      if (STORE.brand.github) {
        actions.append(makeDetailLink('GitHub ↗', STORE.brand.github, 'rd-action-sec'));
      }
      hero.append(actions);
      roomDrawerBody.append(hero);

      if (d.sections?.length) {
        addSectionLabel(`Profile Dimensions · 个人经历与核心能力（${d.sections.length}）`);
        const grid = document.createElement('div');
        grid.className = 'rd-about-grid';
        d.sections.forEach((sec, idx) => {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'rd-about-sec';
          card.innerHTML = `<strong>${String(idx + 1).padStart(2, '0')} · ${sec.heading}</strong><p>${sec.body}</p>`;
          card.onclick = () => {
            closeRoomDrawer();
            if (aboutItem) openReader({ contentId: aboutItem.id, collectionId: 'about', entryContext: 'about', focusDim: idx });
          };
          grid.append(card);
        });
        roomDrawerBody.append(grid);
      }
    } else {
      addSectionLabel(`Collection · 本室内容（${allItems.length}）`);
      const cList = document.createElement('div');
      cList.className = 'rd-collection-list';
      for (const item of allItems) cList.append(makeCollectionRow(item));
      roomDrawerBody.append(cList);
    }

    roomDrawerEl.hidden = false;
    document.body.classList.add('drawer-open');
    syncExploreUI();
  }

  function closeRoomDrawer() {
    if (roomDrawerEl.hidden) return;
    roomDrawerEl.hidden = true;
    activeRoomDrawerId = null;
    document.body.classList.remove('drawer-open');
    syncExploreUI();
  }

  $('#roomDrawerClose').onclick = () => closeRoomDrawer();
  $('#roomDrawerBackdrop').onclick = () => closeRoomDrawer();

  /* ---------- 2.8 页内大尺寸独立 iframe Demo 体验层（兼容站内与外部 https:// 链接 + 加载指示） ---------- */
  const demoFrameLoader = $('#demoFrameLoader');
  if (demoFrame) {
    demoFrame.addEventListener('load', () => {
      if (demoFrameLoader) demoFrameLoader.hidden = true;
    });
  }

  function openDemoExperience(demoId, returnTo = null) {
    const content = STORE.getContent(demoId);
    const detail = STORE.getDetail(demoId) || {};
    const rawUrl = detail.demoUrl || content?.link || '';
    if (!content || !rawUrl) return;
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    hideDoorPreview(true);
    hideRoomWelcome(true);
    collapseIsland(true);

    if (!preFocusSnapshot && !preReadSnapshot && mode !== 'reading') {
      preFocusSnapshot = captureSpaceSnapshot();
    }
    demoReturnTo = returnTo || (!readerOverlay.hidden ? 'reader' : !objectDetailEl.hidden ? 'detail' : 'space');
    if (demoReturnTo === 'detail' && !objectDetailEl.hidden) {
      objectDetailEl.hidden = true;
      objectDetailSuspended = true;
    }

    activeDemoId = detail.demoId || content.id;
    $('#demoOverlayTitle').textContent = `${content.title}${content.subtitle ? ` — ${content.subtitle}` : ''}`;
    $('#demoOpenNew').href = rawUrl;
    const isExternal = /^https?:\/\//i.test(rawUrl);
    const embedSrc = isExternal ? rawUrl : `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}embed=1`;
    if (demoFrameLoader) demoFrameLoader.hidden = false;
    demoFrame.src = embedSrc;
    demoOverlay.hidden = false;
    document.body.classList.add('demo-open');
    camState = 'DemoExperience';
    interactionMgr.markOpen();
    syncUrlHash('demo', activeDemoId, true);
    syncExploreUI();
  }

  function closeDemoExperience(instant = false) {
    if (demoOverlay.hidden) return;
    demoOverlay.hidden = true;
    if (demoFrameLoader) demoFrameLoader.hidden = true;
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
    syncExploreUI();
    canvas.focus({ preventScroll: true });
  }

  $('#demoClose').onclick = () => closeDemoExperience(false);
  $('#demoBackdrop').onclick = () => closeDemoExperience(false);
  window.addEventListener('message', e => {
    if (e.data && e.data.type === 'rizet-demo-close') closeDemoExperience(false);
  });

  /* ---------- 2.8 文内配图高清放大灯箱 ---------- */
  const lightboxEl = $('#imageLightbox');
  const lightboxImg = $('#imageLightboxImg');
  const lightboxCap = $('#imageLightboxCaption');

  function openImageLightbox(src, alt = '') {
    if (!lightboxEl || !lightboxImg || !src) return;
    lightboxImg.src = src;
    lightboxImg.alt = alt || '';
    if (lightboxCap) {
      lightboxCap.textContent = alt || '';
      lightboxCap.hidden = !alt;
    }
    lightboxEl.hidden = false;
  }

  function closeImageLightbox() {
    if (!lightboxEl || lightboxEl.hidden) return;
    lightboxEl.hidden = true;
    if (lightboxImg) lightboxImg.src = '';
  }

  $('#imageLightboxClose')?.addEventListener('click', closeImageLightbox);
  $('#imageLightboxBackdrop')?.addEventListener('click', closeImageLightbox);

  /* ==================== 11. 统一宽适内容阅读器（五大专属结构 + 双格式兼容 nihao HTML 多图长文与拆解/测评） ==================== */
  const articleLoadPromises = {};
  function loadArticleBlocks(contentId, articleFile) {
    // 双格式兼容：同时支持原生块数组 window.RIZET_ARTICLES[id] 与 nihao 富文本 HTML 字符串 window.ARTICLES[id]
    if (typeof window.ARTICLES?.[contentId] === 'string') {
      return Promise.resolve({ format: 'html', data: window.ARTICLES[contentId] });
    }
    const cached = window.RIZET_ARTICLES?.[contentId];
    if (Array.isArray(cached)) return Promise.resolve({ format: 'blocks', data: cached });
    if (typeof cached === 'string') return Promise.resolve({ format: 'html', data: cached });
    const srcFile = articleFile || `assets/articles/${contentId}.js`;
    if (!articleLoadPromises[contentId]) {
      articleLoadPromises[contentId] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = srcFile;
        s.onload = () => {
          if (typeof window.ARTICLES?.[contentId] === 'string') {
            resolve({ format: 'html', data: window.ARTICLES[contentId] });
          } else if (Array.isArray(window.RIZET_ARTICLES?.[contentId])) {
            resolve({ format: 'blocks', data: window.RIZET_ARTICLES[contentId] });
          } else if (typeof window.RIZET_ARTICLES?.[contentId] === 'string') {
            resolve({ format: 'html', data: window.RIZET_ARTICLES[contentId] });
          } else {
            resolve({ format: 'blocks', data: [] });
          }
        };
        s.onerror = () => reject(new Error(`文章加载失败: ${srcFile}`));
        document.head.append(s);
      });
    }
    return articleLoadPromises[contentId];
  }

  function sanitizeRichHtmlInto(container, rawHtml) {
    const allowedTags = new Set(['H2', 'H3', 'H4', 'P', 'STRONG', 'B', 'EM', 'I', 'BLOCKQUOTE', 'HR', 'UL', 'OL', 'LI', 'BR', 'A', 'IMG', 'CODE', 'PRE', 'FIGURE', 'FIGCAPTION', 'SPAN']);
    const doc = new DOMParser().parseFromString(String(rawHtml || ''), 'text/html');
    const cleanNode = node => {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || '');
      if (node.nodeType !== Node.ELEMENT_NODE) return null;
      const tag = node.tagName.toUpperCase();
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME') return null;
      if (!allowedTags.has(tag)) {
        const frag = document.createDocumentFragment();
        for (const ch of Array.from(node.childNodes)) {
          const c = cleanNode(ch);
          if (c) frag.append(c);
        }
        return frag;
      }
      const el = document.createElement(tag.toLowerCase());
      if (tag === 'A') {
        const href = node.getAttribute('href') || '';
        if (/^(https?:|mailto:|#)/i.test(href)) {
          el.setAttribute('href', href);
          if (/^https?:/i.test(href)) {
            el.setAttribute('target', '_blank');
            el.setAttribute('rel', 'noopener noreferrer');
          }
        }
      } else if (tag === 'IMG') {
        const src = node.getAttribute('src') || '';
        if (src && !/^javascript:/i.test(src)) {
          el.setAttribute('src', src);
          el.setAttribute('alt', node.getAttribute('alt') || '');
          el.setAttribute('loading', 'lazy');
          el.addEventListener('click', () => openImageLightbox(src, el.getAttribute('alt') || ''));
        }
      }
      for (const ch of Array.from(node.childNodes)) {
        const c = cleanNode(ch);
        if (c) el.append(c);
      }
      return el;
    };
    const host = document.createElement('div');
    host.className = 'article-rich-html';
    for (const ch of Array.from(doc.body.childNodes)) {
      const c = cleanNode(ch);
      if (c) host.append(c);
    }
    container.append(host);
  }

  let managedHashActive = false;
  let suppressHashHandler = false;

  function syncUrlHash(kind, id, push = false) {
    const next = kind === 'about' ? '#about' : `#${kind}/${id}`;
    if (location.hash === next) return;
    try {
      suppressHashHandler = true;
      if (push) history.pushState({ rizetKind: kind, rizetId: id }, '', next);
      else history.replaceState({ rizetKind: kind, rizetId: id }, '', next);
      managedHashActive = true;
    } catch {} finally {
      suppressHashHandler = false;
    }
  }

  function clearUrlHashIfManaged() {
    if (!managedHashActive && !location.hash) return;
    if (location.hash) {
      try {
        suppressHashHandler = true;
        history.replaceState(null, '', location.pathname + location.search);
      } catch {} finally {
        suppressHashHandler = false;
      }
    }
    managedHashActive = false;
  }

  readerArticle.addEventListener('scroll', () => {
    const maxScroll = readerArticle.scrollHeight - readerArticle.clientHeight;
    const ratio = maxScroll > 4 ? clamp(readerArticle.scrollTop / maxScroll, 0, 1) : 1;
    readerProgress.style.width = `${(ratio * 100).toFixed(1)}%`;
  });

  // 2.8 统一阅读状态：严格区分 Collection / Entry Context（Garden 精炼 vs Work 深度） / 首进空间快照 / 直链访问
  let activeCollectionId = 'courtyard';
  let activeEntryContext = 'courtyard';
  let activeReaderContentId = null;
  let readerLayoutMode = 'd3'; // 'd1' 侧边 | 'd3' 专注编辑
  let readerTocCollapsed = false;
  let openedByDirectUrl = false;
  const readerLayoutEl = $('#readerLayout');
  const readerTocToggleBtn = $('#readerTocToggle');
  const readerLayoutToggleBtn = $('#readerLayoutToggle');
  const readerPrevBtn = $('#readerPrevBtn');
  const readerNextBtn = $('#readerNextBtn');
  const readerPrevTitle = $('#readerPrevTitle');
  const readerNextTitle = $('#readerNextTitle');
  const readerCounterEl = $('#readerCounter');

  function applyReaderLayout(nextLayout, syncToc = false) {
    readerLayoutMode = nextLayout === 'd1' ? 'd1' : 'd3';
    readerOverlay.dataset.layout = readerLayoutMode;
    if (syncToc) {
      readerTocCollapsed = readerLayoutMode === 'd1' || innerWidth < 900;
    }
    readerLayoutEl?.classList.toggle('is-toc-collapsed', readerTocCollapsed);
    readerTocToggleBtn?.setAttribute('aria-expanded', String(!readerTocCollapsed));
    if (readerLayoutToggleBtn) {
      readerLayoutToggleBtn.textContent = readerLayoutMode === 'd1' ? '展开专注阅读' : '切换侧边视角';
    }
  }

  readerTocToggleBtn?.addEventListener('click', () => {
    readerTocCollapsed = !readerTocCollapsed;
    readerLayoutEl?.classList.toggle('is-toc-collapsed', readerTocCollapsed);
    readerTocToggleBtn.setAttribute('aria-expanded', String(!readerTocCollapsed));
  });

  readerLayoutToggleBtn?.addEventListener('click', () => {
    const next = readerLayoutMode === 'd1' ? 'd3' : 'd1';
    applyReaderLayout(next, true);
  });

  function updateReaderPager(collectionId, contentId) {
    const nav = STORE.getPrevNextInCollection(collectionId, contentId);
    if (readerCounterEl) {
      readerCounterEl.textContent = nav.total > 0 ? `${nav.index + 1} / ${nav.total}` : '';
    }
    if (readerPrevBtn && readerPrevTitle) {
      readerPrevBtn.disabled = !nav.prev;
      readerPrevTitle.textContent = nav.prev ? nav.prev.title : '已至当前集合首篇';
      readerPrevBtn.onclick = nav.prev
        ? () => switchReaderContent(nav.prev.id, true)
        : null;
    }
    if (readerNextBtn && readerNextTitle) {
      readerNextBtn.disabled = !nav.next;
      readerNextTitle.textContent = nav.next ? nav.next.title : '已至当前集合末篇';
      readerNextBtn.onclick = nav.next
        ? () => switchReaderContent(nav.next.id, true)
        : null;
    }
  }

  // 集合内连续切篇：绝不重播空间动画、绝不重初始化 WebGL、绝不覆盖首次进入时的 preReadSnapshot！
  function switchReaderContent(contentId, pushHistory = true) {
    if (!contentId || contentId === activeReaderContentId) return;
    if (!reduced) {
      readerArticle.classList.add('is-switching');
      setTimeout(() => {
        renderReaderItem(contentId, pushHistory, { collectionId: activeCollectionId });
        requestAnimationFrame(() => readerArticle.classList.remove('is-switching'));
      }, 110);
    } else {
      renderReaderItem(contentId, pushHistory, { collectionId: activeCollectionId });
    }
  }

  function openReader({
    contentId = null,
    collectionId = null,
    entryContext = null,
    scope = null,
    itemId = null,
    layout = null,
    sourceObj = null,
    coverOverride = null,
    focusDim = null,
    fromDetail = false,
    directUrl = false,
    pushHistory = true,
  } = {}) {
    const colFallback = collectionId || scope || null;
    const targetId = contentId || itemId || (colFallback ? STORE.getRoomContents(colFallback)[0]?.id : 'actape');
    const resolvedColId = colFallback || STORE.getDefaultCollectionForContent(targetId);
    const entry = STORE.getFullEntry(targetId, resolvedColId);
    if (!entry) return;

    if (mode === 'explore') exploreCtrl.releaseLock();
    if (fromDetail && !objectDetailEl.hidden) {
      objectDetailEl.hidden = true;
      objectDetailSuspended = true;
      readerReturnTo = 'detail';
    } else if (!objectDetailSuspended) {
      readerReturnTo = 'space';
    }

    // 2.4 铁律：仅在首次进入阅读器且非直链空快照时保存空间快照，后续连续切篇绝不覆盖！
    const wasAlreadyReading = !readerOverlay.hidden;
    if (!wasAlreadyReading) {
      openedByDirectUrl = Boolean(directUrl && !assetsReady);
      if (!preReadSnapshot && !openedByDirectUrl) {
        preReadSnapshot = preFocusSnapshot || captureSpaceSnapshot();
      }
    }

    exploreCtrl.clearInput();
    hideObjectTag(true);
    hideDoorPreview(true);
    hideRoomWelcome(true);
    collapseIsland(true);

    activeCollectionId = entry.collection?.id || resolvedColId;
    activeEntryContext = entryContext || activeCollectionId;
    const autoLayout = layout || (entry.content.type === 'thought' ? 'd1' : 'd3');

    const mountReaderNow = () => {
      document.body.classList.add('reader-open');
      mode = 'reading';
      camState = 'ContentReader';
      interactionMgr.markOpen();
      document.body.dataset.mode = 'reading';
      applyReaderLayout(autoLayout, !wasAlreadyReading);
      readerOverlay.hidden = false;

      buildCollectionSidebar(activeCollectionId, targetId);
      renderReaderItem(targetId, pushHistory, { collectionId: activeCollectionId, entryContext: activeEntryContext, coverOverride, focusDim });
      syncExploreUI();
      readerArticle.focus({ preventScroll: true });
    };

    // 若从 3D 展品触发进入，则记录原始 3D 物件用于关闭时反向 FLIP，并启动正向 3D 屏幕投影 → DOM 封面过渡
    const resolvedSourceObj = sourceObj || findVisibleExhibitForContent(targetId);
    const resolvedCoverSrc = STORE.resolveCover(
      entry.content,
      coverOverride || (entry.content.type === 'thought' ? `assets/posters-v24/poster-${entry.content.id}.png` : '')
    );
    if (!wasAlreadyReading) {
      lastReaderSourceObj = resolvedSourceObj;
      lastReaderCoverSrc = resolvedCoverSrc;
    }
    if (!wasAlreadyReading && sourceObj) {
      playSharedElementTransition(
        sourceObj,
        resolvedCoverSrc,
        () => {
          const domCover = readerArticle.querySelector('.article-d2-cover, .article-cover');
          return domCover ? domCover.getBoundingClientRect() : null;
        },
        mountReaderNow
      );
    } else {
      mountReaderNow();
    }
  }

  function buildCollectionSidebar(collectionId, activeId) {
    readerSidebar.replaceChildren();
    const col = STORE.getCollection(collectionId);
    const items = STORE.getCollectionContents(collectionId);
    if (!col) return;

    const sec = document.createElement('div');
    const h = document.createElement('h4');
    h.className = 'sidebar-group-title';
    h.textContent = `${col.label} (${items.length})`;
    const list = document.createElement('div');
    list.className = 'sidebar-list';

    items.forEach((it, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sidebar-item';
      btn.dataset.itemId = it.id;
      const numStr = String(idx + 1).padStart(2, '0');
      const safeStatus = it.status || (it.type === 'product-note' ? '产品笔记' : (it.type === 'experiment' ? '实验原型' : '已发布'));
      btn.innerHTML = `<span class="sidebar-item-title">${numStr} · ${it.title}</span><span class="sidebar-item-meta">${safeStatus}${it.date ? ' · ' + it.date : ''}</span>`;
      btn.onclick = () => switchReaderContent(it.id, true);
      list.append(btn);
    });
    sec.append(h, list);
    readerSidebar.append(sec);
    highlightSidebar(activeId);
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

  function renderReaderItem(contentId, pushHistory = false, opts = {}) {
    const colId = opts.collectionId || activeCollectionId || STORE.getDefaultCollectionForContent(contentId);
    const entry = STORE.getFullEntry(contentId, colId);
    if (!entry) return;
    const { content: c, detail: d, collection: col } = entry;
    activeReaderContentId = c.id;
    activeCollectionId = col?.id || colId;
    const token = ++readerRenderSeq;
    highlightSidebar(contentId);
    updateReaderPager(activeCollectionId, c.id);
    readerArticle.scrollTop = 0;
    readerProgress.style.width = '0%';

    const colRoom = STORE.getRoom(activeCollectionId) || entry.room;
    if (colRoom) {
      $('#readerRoomEn').textContent = colRoom.label;
      $('#readerRoomZh').textContent = colRoom.zh;
    }
    syncUrlHash('content', c.id, pushHistory);

    const coverSrc = STORE.resolveCover(c, opts.coverOverride || '');
    const entryCtx = opts.entryContext || activeEntryContext || activeCollectionId;
    const inner = document.createElement('div');
    inner.className = 'article-inner';

    if (c.type === 'project') {
      const isEnTitle = /^[A-Za-z0-9\s.-]+$/.test(c.title);
      const isLandscape = c.id === 'actape';
      const isGardenBrief = entryCtx === 'courtyard' && Boolean(d.gardenHighlights) && !opts.expandFullCase;
      inner.innerHTML = `
        <div class="article-d2-hero">
          ${coverSrc ? `<div class="article-d2-cover-wrap"><img class="article-d2-cover${isLandscape ? ' is-landscape' : ''}" src="${coverSrc}" alt="${c.title}"></div>` : ''}
          <div>
            <div class="article-meta-row">
              <span class="article-pill is-warm">${isGardenBrief ? 'Garden · 精选作品快览' : 'Work · 完整项目案例'}</span>
              <span>${d.platform || ''}</span>
              <span>·</span>
              <span>${c.date}</span>
            </div>
            <h2 id="readerTitle" class="article-title${isEnTitle ? '' : ' is-zh-heavy'}">${c.title}</h2>
            <p class="article-lead" style="margin-bottom:0;">${isGardenBrief ? d.gardenHighlights.lead : c.subtitle}</p>
          </div>
        </div>
        <blockquote class="article-quote"><strong>核心产品判断：</strong>${d.keyJudgment || c.summary}</blockquote>
      `;

      if (isGardenBrief) {
        const hlGrid = document.createElement('div');
        hlGrid.className = 'garden-highlight-grid';
        for (const p of d.gardenHighlights.pillars || []) {
          const pc = document.createElement('section');
          pc.className = 'garden-pillar-card';
          pc.innerHTML = `<h4>${p.label}</h4><p>${p.text}</p>`;
          hlGrid.append(pc);
        }
        inner.append(hlGrid);
        if (d.gardenHighlights.metricNote) {
          const mn = document.createElement('div');
          mn.className = 'garden-metric-note';
          mn.textContent = `真实进展与验证：${d.gardenHighlights.metricNote}`;
          inner.append(mn);
        }
        const expandRow = document.createElement('div');
        expandRow.className = 'article-actions';
        expandRow.style.marginTop = '4px';
        expandRow.append(makeDetailBtn('展开完整 10 维 Work 工程与业务案例 →', 'article-link-btn', () => {
          renderReaderItem(c.id, false, { collectionId: activeCollectionId, entryContext: 'work', expandFullCase: true });
        }));
        inner.append(expandRow);
      } else {
        const grid = document.createElement('div');
        grid.className = 'struct-grid';
        for (const sec of d.sections || []) {
          const card = document.createElement('section');
          card.className = 'struct-card';
          card.innerHTML = `<h4>${sec.heading}</h4><p>${sec.body}</p>`;
          grid.append(card);
        }
        inner.append(grid);
      }
      appendItemLinks(inner, d.links);
    } else if (c.type === 'experiment') {
      const demoUrl = d.demoUrl || c.link || '';
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill ${c.status === '进行中' ? 'is-warm' : ''}">${c.status}</span>
          <span>Lab 实验工坊</span>
          <span>·</span>
          <span>${c.date}</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">${c.title}</h2>
        <p class="article-lead">${c.subtitle}</p>
      `;

      const launchRow = document.createElement('div');
      launchRow.className = 'article-actions';
      launchRow.style.marginTop = '0';
      launchRow.style.marginBottom = '22px';
      if (demoUrl) {
        launchRow.append(makeDetailBtn('打开大尺寸独立 Demo 体验', 'article-link-btn', () => openDemoExperience(c.id, 'reader')));
        launchRow.append(makeDetailLink('新窗口打开独立页 ↗', demoUrl, 'article-link-btn is-secondary'));
      }
      if (c.repo) {
        launchRow.append(makeDetailLink('GitHub 仓库 ↗', c.repo, 'article-link-btn is-secondary'));
      }
      inner.append(launchRow);

      const grid = document.createElement('div');
      grid.className = 'struct-grid';
      for (const sec of d.sections || []) {
        const card = document.createElement('section');
        card.className = 'struct-card';
        card.innerHTML = `<h4>${sec.heading}</h4><p>${sec.body}</p>`;
        grid.append(card);
      }
      inner.append(grid);

      if (d.demoId && DEMOS) {
        const demoHost = document.createElement('div');
        inner.append(demoHost);
        DEMOS.mount(d.demoId, demoHost);
      }
      appendItemLinks(inner, d.links);
    } else if (c.type === 'essay') {
      inner.innerHTML = `
        <div class="article-d2-hero">
          ${coverSrc ? `<div class="article-d2-cover-wrap"><img class="article-d2-cover" src="${coverSrc}" alt="${c.title}"></div>` : ''}
          <div>
            <div class="article-meta-row">
              <span class="article-pill">${d.category || c.subtitle || '深度文章'}</span>
              <span>${c.date}</span>
              ${d.readTime ? `<span>·</span><span>${d.readTime}</span>` : ''}
            </div>
            <h2 id="readerTitle" class="article-title is-zh-heavy">${c.title}</h2>
            <p class="article-lead" style="margin-bottom:0;">${c.summary || ''}</p>
          </div>
        </div>
      `;
      const bodyHost = document.createElement('div');
      bodyHost.className = 'article-body-host';
      bodyHost.innerHTML = '<p class="article-p" style="color:var(--ink-muted);">正在加载独立文章正文…</p>';
      inner.append(bodyHost);
      loadArticleBlocks(c.id, d.articleFile).then(res => {
        if (token !== readerRenderSeq) return;
        bodyHost.replaceChildren();
        if (res && res.format === 'html') {
          sanitizeRichHtmlInto(bodyHost, res.data);
        } else {
          appendArticleBlocks(bodyHost, res?.data || []);
        }
      }).catch(() => {
        if (token !== readerRenderSeq) return;
        bodyHost.innerHTML = '<p class="article-p">正文加载失败，请确认 assets/articles/ 下对应正文文件存在。</p>';
      });
      appendItemLinks(inner, d.links);
    } else if (c.type === 'product-note') {
      const isRev = /测评/.test(d.noteKind || c.subtitle || '');
      const kindBadge = isRev ? '测评' : '拆解';
      const periodText = !STORE.isPendingText(d.period) ? d.period : c.date;
      inner.innerHTML = `
        <div class="article-d2-hero">
          ${coverSrc ? `<div class="article-d2-cover-wrap"><img class="article-d2-cover" src="${coverSrc}" alt="${c.title}"></div>` : ''}
          <div>
            <div class="article-meta-row">
              <span class="article-pill is-warm">Product Note · ${kindBadge}</span>
              ${periodText ? `<span>${periodText}</span>` : ''}
              ${!STORE.isPendingText(d.targetProduct) ? `<span>·</span><span>${d.targetProduct}</span>` : ''}
              ${!STORE.isPendingText(d.rating) ? `<span>·</span><span>${d.rating}</span>` : ''}
            </div>
            <h2 id="readerTitle" class="article-title is-zh-heavy">${c.title}</h2>
            <p class="article-lead" style="margin-bottom:0;">${c.summary || d.tag || ''}</p>
          </div>
        </div>
      `;

      // 2.8 原生支持 nihao 拆解 / 测评双模板 + 「我想回答」+ 底部全文分段 + 官网外链 + 待写自动隐藏
      if (!STORE.isPendingText(d.question)) {
        const qBox = document.createElement('div');
        qBox.className = 'note-question-box';
        qBox.innerHTML = `<small>我想回答</small><p>${d.question}</p>`;
        inner.append(qBox);
      }

      const pairs = isRev
        ? [['一句话评价', d.verdict, true], ['使用感受', d.feeling, false]]
        : [['解决什么问题', d.problem, false], ['体验亮点', d.highlight, false], ['我会怎么改', d.improve, false]];
      const validPairs = pairs.filter(([, val]) => !STORE.isPendingText(val));

      if (validPairs.length) {
        const dl = document.createElement('dl');
        dl.className = 'note-dl-grid';
        for (const [label, val, isVerd] of validPairs) {
          const box = document.createElement('div');
          box.className = `note-dl-item${isVerd ? ' is-verdict' : ''}`;
          const dt = document.createElement('dt');
          dt.textContent = label;
          const dd = document.createElement('dd');
          dd.textContent = val;
          box.append(dt, dd);
          dl.append(box);
        }
        inner.append(dl);
      }

      if (d.image && String(d.image).trim()) {
        const noteImg = document.createElement('img');
        noteImg.className = 'article-cover';
        noteImg.src = d.image;
        noteImg.alt = c.title;
        noteImg.style.cursor = 'zoom-in';
        noteImg.onclick = () => openImageLightbox(d.image, c.title);
        inner.append(noteImg);
      }

      if (!STORE.isPendingText(d.body)) {
        const div = document.createElement('div');
        div.className = 'note-fulltext-div';
        div.textContent = '全文';
        inner.append(div);
        const paras = String(d.body).split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
        for (const para of paras) {
          const pEl = document.createElement('p');
          pEl.className = 'article-p';
          pEl.textContent = para;
          inner.append(pEl);
        }
      } else if (!validPairs.length && d.sections?.length) {
        const grid = document.createElement('div');
        grid.className = 'struct-grid';
        for (const sec of d.sections) {
          const card = document.createElement('section');
          card.className = 'struct-card';
          card.innerHTML = `<h4>${sec.heading}</h4><p>${sec.body}</p>`;
          grid.append(card);
        }
        inner.append(grid);
      } else if (!validPairs.length) {
        const ph = document.createElement('p');
        ph.className = 'article-p note-draft-placeholder';
        ph.textContent = '这篇产品笔记正在整理撰写中，完成后将同步更新完整拆解与产品判断。';
        inner.append(ph);
      }

      const noteLinks = [...(d.links || [])];
      if (d.link && /^https?:/i.test(d.link)) {
        noteLinks.unshift({ label: `访问 ${d.targetProduct || '产品'}官网 ↗`, url: d.link, external: true });
      }
      appendItemLinks(inner, noteLinks);
    } else if (c.type === 'thought') {
      // 2.4：单篇聚焦阅读 + 底部直接用统一上下篇连续浏览 Garden 全部 9 项！
      const posterCover = `assets/posters-v24/poster-${c.id}.png`;
      inner.innerHTML = `
        <div class="article-d2-hero">
          <div class="article-d2-cover-wrap"><img class="article-d2-cover" src="${posterCover}" alt="${c.title}" onerror="this.parentElement.style.display='none'"></div>
          <div>
            <div class="article-meta-row">
              <span class="article-pill">${d.categoryLabel || c.subtitle}</span>
              <span>${c.status}</span>
              <span>·</span>
              <span>${c.date}</span>
            </div>
            <h2 id="readerTitle" class="article-title is-zh-heavy">${d.question || c.title}</h2>
            <p class="article-lead" style="margin-bottom:0;">${c.summary}</p>
          </div>
        </div>
        <blockquote class="article-quote">${d.view || c.summary}</blockquote>
        <div class="struct-card" style="margin-top:16px;">
          <h4>延伸与关联方向</h4>
          <p>${d.openBranch || ''}</p>
        </div>
      `;
    } else if (c.type === 'about') {
      inner.innerHTML = `
        <div class="article-d2-hero">
          <div class="article-d2-cover-wrap"><img class="article-d2-cover" src="assets/rooms-v28/about-portrait-hero.png" alt="${c.title}" onerror="this.src='assets/rooms-v24/about-brand-plate.png'"></div>
          <div>
            <div class="article-meta-row"><span class="article-pill">${d.role}</span></div>
            <h2 id="readerTitle" class="article-title">${c.title}</h2>
            <p class="article-lead" style="margin-bottom:0;">${STORE.brand.subtitle}</p>
          </div>
        </div>
      `;
      if (Array.isArray(d.paragraphs) && d.paragraphs.length) {
        for (const para of d.paragraphs) {
          const pEl = document.createElement('p');
          pEl.className = 'article-p';
          pEl.textContent = para;
          inner.append(pEl);
        }
      }
      if (Array.isArray(d.tags) && d.tags.length) {
        const tagRow = document.createElement('div');
        tagRow.className = 'about-tag-row';
        for (const tg of d.tags) {
          const sp = document.createElement('span');
          sp.className = 'about-tag-chip';
          sp.textContent = tg;
          tagRow.append(sp);
        }
        inner.append(tagRow);
      }
      if (Array.isArray(d.timeline) && d.timeline.length) {
        const tlH = document.createElement('h3');
        tlH.className = 'article-h3';
        tlH.textContent = '一路走来 · 职业与成长记录';
        inner.append(tlH);
        const tl = document.createElement('div');
        tl.className = 'about-timeline';
        for (const item of d.timeline) {
          const row = document.createElement('div');
          row.className = `about-tl-item${item.placeholder ? ' is-placeholder' : ''}`;
          row.innerHTML = `<span class="about-tl-date">${item.date || ''}</span><h4>${item.title || ''}</h4><p>${item.desc || ''}</p>`;
          tl.append(row);
        }
        inner.append(tl);
      }

      const dimGrid = document.createElement('div');
      dimGrid.className = 'struct-grid';
      for (const sec of d.sections || []) {
        const card = document.createElement('section');
        card.className = 'struct-card';
        card.innerHTML = `<h4>${sec.heading}</h4><p>${sec.body}</p>`;
        dimGrid.append(card);
      }
      inner.append(dimGrid);

      const cTitle = document.createElement('h3');
      cTitle.className = 'article-h3';
      cTitle.textContent = '联系方式与真实项目仓库';
      inner.append(cTitle);

      const actions = document.createElement('div');
      actions.className = 'article-actions';
      const copyBtn = makeDetailBtn(`复制邮箱 · ${STORE.brand.email}`, 'article-link-btn copy-email-btn', () => {
        navigator.clipboard?.writeText(STORE.brand.email).catch(() => {});
        copyBtn.textContent = `已复制 · ${STORE.brand.email}`;
        copyBtn.classList.add('is-copied');
        setTimeout(() => {
          copyBtn.textContent = `复制邮箱 · ${STORE.brand.email}`;
          copyBtn.classList.remove('is-copied');
        }, 2000);
      });
      actions.append(copyBtn);
      for (const ct of d.contact || []) {
        actions.append(makeDetailLink(ct.label, ct.href, 'article-link-btn is-secondary'));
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
        row.append(makeDetailLink(lk.label, lk.url, 'article-link-btn is-secondary'));
      } else if (lk.action === 'openDemo' && lk.demoId) {
        row.append(makeDetailBtn(lk.label, 'article-link-btn', () => openDemoExperience(lk.demoId, 'reader')));
      } else if (lk.contentId || lk.targetId) {
        const tid = lk.contentId || lk.targetId;
        row.append(makeDetailBtn(lk.label, 'article-link-btn', () => {
          const nextCol = STORE.getDefaultCollectionForContent(tid);
          activeCollectionId = nextCol;
          buildCollectionSidebar(nextCol, tid);
          renderReaderItem(tid, true, { collectionId: nextCol });
        }));
      }
    }
    parent.append(row);
  }

  function closeReader(instant = false, { preserveHash = false } = {}) {
    if (readerOverlay.hidden) return;
    const closingContentId = activeReaderContentId;
    // 2.7 反向 Shared Element FLIP：在隐藏阅读器前捕获当前封面屏幕矩形与目标 3D 展品
    let reverseFromRect = null;
    let reverseCoverSrc = lastReaderCoverSrc || '';
    let reverseTargetObj = null;
    if (!instant && !reduced && !openedByDirectUrl) {
      const domCover = readerArticle.querySelector('.article-d2-cover, .article-cover');
      if (domCover && domCover.offsetWidth > 12 && domCover.offsetHeight > 12) {
        reverseFromRect = domCover.getBoundingClientRect();
        reverseCoverSrc = domCover.getAttribute('src') || reverseCoverSrc;
      }
      reverseTargetObj = findVisibleExhibitForContent(closingContentId) || lastReaderSourceObj;
    }

    cancelSharedElementTransition();
    readerOverlay.hidden = true;
    document.body.classList.remove('reader-open');
    activeReaderContentId = null;
    lastReaderSourceObj = null;
    lastReaderCoverSrc = '';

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
      if (!preserveHash) clearUrlHashIfManaged();
      syncExploreUI();
      return;
    }

    readerReturnTo = 'space';
    const snap = preReadSnapshot || preFocusSnapshot;
    preReadSnapshot = null;
    if (!objectDetailSuspended) {
      preFocusSnapshot = null;
      if (interactionMgr.state === 'OPEN') interactionMgr.state = 'IDLE';
    }
    if (!snap || openedByDirectUrl) {
      // 直接内容 URL 访问无原始空间快照：绝不伪造原始位置，优雅落回全景！
      openedByDirectUrl = false;
      setModeUI('overview');
      if (assetsReady) applyOverviewCameraInstant();
      if (!preserveHash) clearUrlHashIfManaged();
      return;
    }
    restoreSpaceSnapshot(snap, instant);
    if (reverseTargetObj && reverseFromRect && reverseCoverSrc) {
      playReverseSharedElementTransition(reverseTargetObj, reverseCoverSrc, reverseFromRect, closingContentId);
    }
    if (!preserveHash) {
      if (snap.room) syncUrlHash('room', snap.room.station.id, false);
      else clearUrlHashIfManaged();
    }
    canvas.focus({ preventScroll: true });
  }

  // 直接 URL 访问与浏览器返回栈（区分显式关闭 vs 浏览器回退上一篇内容）
  function handleHashRoute(initial = false) {
    if (suppressHashHandler) return;
    const raw = (location.hash || '').replace(/^#/, '').trim();
    if (!raw) {
      if (!demoOverlay.hidden) closeDemoExperience(false);
      else if (!readerOverlay.hidden) closeReader(false);
      else if (!objectDetailEl.hidden) closeObjectDetail(false);
      return;
    }
    if (raw === 'about') {
      openReader({ contentId: 'about-me', collectionId: 'about', directUrl: initial, pushHistory: false });
      return;
    }
    const [kind, id] = raw.split('/');
    if (!id) return;
    if (kind === 'room') {
      if (!demoOverlay.hidden) closeDemoExperience(true);
      if (!readerOverlay.hidden) closeReader(true, { preserveHash: true });
      if (!objectDetailEl.hidden) closeObjectDetail(true);
      if (STORE.getRoom(id) && assetsReady) enterRoom(id, { pushHistory: false });
    } else if (kind === 'demo') {
      openDemoExperience(id, 'space');
    } else if (['content', 'project', 'experiment', 'article', 'note', 'thought'].includes(kind)) {
      if (STORE.getContent(id)) {
        // 如果阅读器已经开着（如 popstate 退回上一篇），只平滑切回该篇，不关闭阅读器也不覆盖快照！
        if (!readerOverlay.hidden) {
          renderReaderItem(id, false, { collectionId: activeCollectionId });
        } else {
          openReader({ contentId: id, directUrl: initial, pushHistory: false });
        }
      }
    }
  }

  window.addEventListener('popstate', () => {
    const raw = (location.hash || '').replace(/^#/, '').trim();
    if (!demoOverlay.hidden && !raw.startsWith('demo/')) {
      closeDemoExperience(false);
      return;
    }
    // 若浏览器跳转或回退到明确目标路由（另一篇内容 / 指定房间 / Demo / About），交给统一路由分发器，不误清 hash！
    if (/^(about|(room|demo|content|project|experiment|article|note|thought)\/)/.test(raw)) {
      handleHashRoute(false);
      return;
    }
    if (!readerOverlay.hidden) {
      closeReader(false);
      return;
    }
    if (!roomDrawerEl.hidden) {
      closeRoomDrawer();
      return;
    }
    if (!objectDetailEl.hidden) {
      closeObjectDetail(false);
      return;
    }
    handleHashRoute(false);
  });
  window.addEventListener('hashchange', () => handleHashRoute(false));

  // 2.4 独立内容直链加速：页面加载瞬间若命中 #content/<id> 或 #about，无需等待 3D GLB 即秒出真实 DOM 阅读内容！
  if (/^#(about|(content|project|experiment|article|note|thought)\/)/.test(location.hash || '')) {
    handleHashRoute(true);
    $('#loader')?.classList.add('done');
  }

  /* ==================== 12. 滚轮（方案 A 分段）、免拖拽桌面观察、Pointer Lock、触摸与键盘输入 ==================== */
  let overviewScrollAccum = 0;

  function getDoorWorldZFromHit(hitObj) {
    let cur = hitObj;
    while (cur && !cur.userData?.door) cur = cur.parent;
    if (!cur) return null;
    const segGroup = cur.parent?.parent;
    return cur.userData.stationZ + (segGroup ? segGroup.position.z : 0);
  }

  function handleWheelScroll(deltaY, opts = {}) {
    if (mode === 'reading' || isOverlayBlocking3D()) return;
    const now = typeof opts.timestamp === 'number' ? opts.timestamp : performance.now();
    if (now < wheelSwitchCooldownUntil) return;
    const source = opts.source || 'wheel';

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

    // 2.7 独立门口正面预览覆盖态（ALIGNING / PREVIEW / RESTORING）的滚轮隔离与 500ms 独立会话判定（Guided / Explore 一致）
    if (doorCameraOverride.active) {
      if (doorCameraOverride.phase === 'restoring') return;

      const isPreviewStable = doorCameraOverride.phase === 'preview'
        && doorFocus.state === 'PREVIEW'
        && !doorPreviewEl.hidden
        && Boolean(doorFocus.roomId);

      if (source === 'wheel') {
        const gap = wheelSession.lastEventAt > 0 ? (now - wheelSession.lastEventAt) : Infinity;
        const isNewSession = gap >= WHEEL_IDLE_MS;
        if (isNewSession) {
          wheelSession.sessionStartedAt = now;
          wheelSession.startedWhilePreviewReady = isPreviewStable && (now - doorFocus.previewReadyAt >= 260);
          wheelSession.hasMovedCorridor = false;
          wheelSession.enteredThisSession = false;
          wheelSession.gestureCount++;
        }
        wheelSession.lastEventAt = now;

        if (wheelSession.enteredThisSession) return;

        if (deltaY < 0) {
          // 向上滚轮随时优雅取消对齐或预览，平滑恢复原位
          closeDoorPreviewAndRestore({ preserveScrollTarget: false });
          return;
        }
        if (deltaY > 0) {
          // ALIGNING 期间或预览前残留滚轮惯性一律忽略，绝不误入！
          if (!isPreviewStable || !wheelSession.startedWhilePreviewReady || wheelSession.hasMovedCorridor) {
            return;
          }
          wheelSession.enteredThisSession = true;
          enterFocusedDoorRoom();
          return;
        }
        return;
      }

      if (source === 'touch') {
        if (deltaY < 0) {
          closeDoorPreviewAndRestore({ preserveScrollTarget: false });
        } else if (deltaY > 0 && isPreviewStable && opts.touchEnterEligible) {
          enterFocusedDoorRoom();
        }
        return;
      }
      return;
    }

    // 2.6 铁律保护：非门前预览态下的 Explore 滚轮始终最高优先执行切回 Guided 的无缝模式切换！
    if (mode === 'explore') {
      exitExploreToGuided(deltaY);
      return;
    }

    if (transition) return;

    const step = clamp(deltaY, -1400, 1400) * 0.00024;
    if (mode === 'room') {
      if (navMode === 'guided' && getStopsForRoom(room?.station?.id)) {
        queueCourtyardGuideScroll(deltaY);
        return;
      }
      leaveRoom(step);
      return;
    }

    // Guided 长廊导览态（IDLE / APPROACHING 绝不拦截滚轮，继续滚动顺畅前进并自然淡出紧凑门牌！）
    dismissCorridorGuide();
    if (source === 'wheel') {
      wheelSession.lastEventAt = now;
      wheelSession.hasMovedCorridor = true;
      wheelSession.startedWhilePreviewReady = false;
    }

    hasCorridorScrolled = true;
    doorFocus.forcedByClick = false;
    doorFocus.manualOverride = false;
    manualLookLastMoveAt = 0;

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
    handleWheelScroll(e.deltaY * scale, { source: 'wheel', timestamp: performance.now() });
  }, { passive: false });

  function raycastAt(clientX, clientY, targets) {
    const rect = canvas.getBoundingClientRect();
    pointerNDC.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(pointerNDC, camera);
    const hits = ray.intersectObjects(targets, false);
    return hits[0] || null;
  }

  function raycastCenter(targets) {
    pointerNDC.set(0, 0);
    ray.setFromCamera(pointerNDC, camera);
    const hits = ray.intersectObjects(targets, false);
    return hits[0] || null;
  }

  // Pointer Lock 鼠标移动连续 360° 视角控制
  document.addEventListener('mousemove', e => {
    if (mode === 'explore' && exploreCtrl.pointerLocked && !isOverlayBlocking3D() && !transition) {
      exploreCtrl.onMouseMove(e.movementX || 0, e.movementY || 0);
    }
  });

  canvas.addEventListener('pointerdown', e => {
    if (mode === 'reading' || isOverlayBlocking3D()) return;
    // Pointer Lock 激活态下左键直接触发第一人称中心准星交互！
    if (mode === 'explore' && exploreCtrl.pointerLocked && e.button === 0) {
      const exHit = raycastCenter(activeExhibitPicks);
      if (exHit && exHit.distance < 8.5 && exHit.object.userData.exhibitId) {
        openObjectDetail(exHit.object);
        return;
      }
      const doorHit = raycastCenter(activeDoorPicks);
      if (doorHit && doorHit.distance < 7.0 && doorHit.object.userData.doorId) {
        handleDoorClick(doorHit.object.userData.doorId, getDoorWorldZFromHit(doorHit.object));
        return;
      }
      return;
    }

    canvas.focus({ preventScroll: true });
    const nowTs = performance.now();
    const previewStableAtTouchStart = mode === 'guided'
      && !transition
      && doorFocus.state === 'PREVIEW'
      && !doorPreviewEl.hidden
      && Boolean(doorFocus.roomId)
      && (nowTs - doorFocus.previewReadyAt >= 160)
      && Math.abs(targetP - p) < 0.05;
    pointerState = {
      x: e.clientX,
      y: e.clientY,
      ox: e.clientX,
      oy: e.clientY,
      button: e.button,
      type: e.pointerType,
      dragged: false,
      touchAxis: null,
      previewStableAtStart: previewStableAtTouchStart,
      touchForwardAccum: 0,
      touchMovedCorridor: false,
    };
    if (e.pointerType === 'touch') canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', e => {
    if (mode === 'reading' || isOverlayBlocking3D()) return;
    if (mode === 'explore' && exploreCtrl.pointerLocked) return;

    // 移动端触控保留自然拖动观察与独立手势滑动前进（第一次浏览，停顿后第二次独立向下滑动才进入）
    if (pointerState && pointerState.type === 'touch') {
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
          if (!pointerState.touchAxis) {
            pointerState.touchAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
          }
          if (pointerState.touchAxis === 'y') {
            const scrollDelta = -dy * 2.4;
            if (pointerState.previewStableAtStart && !pointerState.touchMovedCorridor && scrollDelta > 0) {
              pointerState.touchForwardAccum += scrollDelta;
              if (pointerState.touchForwardAccum >= 72) {
                pointerState.previewStableAtStart = false;
                handleWheelScroll(scrollDelta, { source: 'touch', touchEnterEligible: true });
              }
            } else {
              pointerState.touchMovedCorridor = true;
              pointerState.previewStableAtStart = false;
              handleWheelScroll(scrollDelta, { source: 'touch', touchEnterEligible: false });
            }
          } else {
            recenteringLook = false;
            corridorManualHold = true;
            manualLookLastMoveAt = performance.now();
            corridorTargetYaw = clamp(corridorTargetYaw - dx * 0.0038, -1.15, 1.15);
            corridorTargetPitch = clamp(corridorTargetPitch - dy * 0.0028, -0.46, 0.46);
          }
      } else if (mode === 'room' && !transition) {
        if (room?.station?.id === 'courtyard') {
          roomTargetDragYaw -= dx * 0.0046;
          roomTargetDragPitch = clamp(roomTargetDragPitch - dy * 0.0028, -0.78, 0.85);
        } else {
          roomTargetYawOffset = clamp(roomTargetYawOffset - dx * 0.0032, -0.85, 0.85);
          roomTargetPitchOffset = clamp(roomTargetPitchOffset - dy * 0.0024, -0.45, 0.45);
        }
      } else if (mode === 'explore' && !transition) {
        exploreCtrl.onMouseMove(dx * 1.25, dy * 1.15);
      }
      }
      pointerState.x = e.clientX;
      pointerState.y = e.clientY;
      return;
    }

    // ---------- 桌面端鼠标交互：按住左键 360° 拖动环视（Explore 降级 & Garden Guided）+ 自然悬停观察 ----------
    const isMouse = e.pointerType === 'mouse' || e.pointerType === 'pen';
    const nx = (e.clientX / Math.max(1, innerWidth)) * 2 - 1;
    const ny = (e.clientY / Math.max(1, innerHeight)) * 2 - 1;
    const moveStep = lastPointerMoveXY
      ? Math.hypot(e.clientX - lastPointerMoveXY.x, e.clientY - lastPointerMoveXY.y)
      : 0;
    lastPointerMoveXY = { x: e.clientX, y: e.clientY };

    // 0. 按住鼠标左键拖动 360° 环视（Explore Pointer Lock 失败/Esc 释放降级 & Garden Guided 完整 360°；门口正面预览期间冻结）
    if (isMouse && pointerState && pointerState.button === 0 && !transition && !islandExpanded && !doorCameraOverride.active) {
      const dx = e.clientX - pointerState.x;
      const dy = e.clientY - pointerState.y;
      const dist = Math.hypot(e.clientX - pointerState.ox, e.clientY - pointerState.oy);
      if (dist > 4) pointerState.dragged = true;
      pointerState.x = e.clientX;
      pointerState.y = e.clientY;

      if (pointerState.dragged) {
        hideObjectTag(true);
        if (mode === 'explore' && !exploreCtrl.pointerLocked) {
          exploreCtrl.isDraggingLook = true;
          canvas.style.cursor = 'grabbing';
          exploreCtrl.onMouseMove(dx * 1.35, dy * 1.15);
          return;
        }
        if (mode === 'room' && room) {
          canvas.style.cursor = 'grabbing';
          if (room.station.id === 'courtyard') {
            roomTargetDragYaw -= dx * 0.0044;
            roomTargetDragPitch = clamp(roomTargetDragPitch - dy * 0.0028, -0.78, 0.85);
          } else {
            // 2.8 四间封闭内室同样支持左键按住舒适环视观察（幅宽 ±1.25 rad，切视点柔和回正）
            roomTargetDragYaw = clamp(roomTargetDragYaw - dx * 0.0038, -1.25, 1.25);
            roomTargetDragPitch = clamp(roomTargetDragPitch - dy * 0.0024, -0.52, 0.56);
          }
          return;
        }
      }
    }

    // 1. 普通鼠标展品与实体门 Hover 探测（先判定是否命中展品，命中时柔和冻结背景观察防止点偏海报！）
    let hittingInteractive = false;
    if ((mode === 'room' || mode === 'guided' || mode === 'explore') && !transition) {
      const exHit = raycastAt(e.clientX, e.clientY, activeExhibitPicks);
      if (exHit && exHit.distance < 11.5) {
        hittingInteractive = true;
        hoveredDoorId = null;
        hoveredDoorWorldZ = null;
        canvas.style.cursor = 'pointer';
        interactionMgr.setHover({ kind: 'exhibit', id: exHit.object.userData.exhibitId, object: exHit.object });
        scheduleObjectTag(exHit.object.userData.exhibitId, exHit.object, e.clientX, e.clientY);
      } else {
        hideObjectTag(false);
        if (mode === 'guided' || mode === 'explore') {
          const doorHit = raycastAt(e.clientX, e.clientY, activeDoorPicks);
          if (doorHit && doorHit.distance < 12.5 && doorHit.object.userData.doorId) {
            hittingInteractive = true;
            hoveredDoorId = doorHit.object.userData.doorId;
            hoveredDoorWorldZ = getDoorWorldZFromHit(doorHit.object);
            canvas.style.cursor = 'pointer';
            interactionMgr.setHover({ kind: 'door', id: hoveredDoorId, object: doorHit.object });
          } else {
            hoveredDoorId = null;
            hoveredDoorWorldZ = null;
            interactionMgr.clearHover();
            canvas.style.cursor = (mode === 'explore' && !exploreCtrl.pointerLocked) ? 'grab' : 'default';
          }
        } else {
          hoveredDoorId = null;
          hoveredDoorWorldZ = null;
          interactionMgr.clearHover();
          canvas.style.cursor = (mode === 'room' && room?.station?.id === 'courtyard') ? 'grab' : 'default';
        }
      }
    } else if (mode === 'overview') {
      hoveredDoorId = null;
      hoveredDoorWorldZ = null;
      canvas.style.cursor = 'default';
    }

    if (!isMouse || transition || islandExpanded || doorCameraOverride.active) return;

    // 2. 建筑全景 Overview：无需按住鼠标的自然柔和观察与环绕（鼠标停在左侧 Hero 或上方标签带时冻结，绝不干扰点击！）
    if (mode === 'overview' && !overviewSelectedRoomId) {
      const inHeroOrTop = e.clientX < innerWidth * 0.30 || e.clientY < 210;
      if (!inHeroOrTop) {
        const rightNorm = clamp(((e.clientX - innerWidth * 0.30) / (innerWidth * 0.70)) * 2 - 1, -1, 1);
        orbit.targetAz = 0.62 - rightNorm * 0.34;
        orbit.targetEl = clamp(0.52 + ny * 0.14, 0.34, 0.72);
      }
      return;
    }

    // 3. Guided 长廊：免拖拽平滑有限角度观察（悬停展品/门/预览卡时冻结不晃；真实主动移鼠优先级高于自动转向）
    if (mode === 'guided' && !recenteringLook && !hittingInteractive && !pointerOnDoorPreview) {
      corridorManualHold = false;
      if (moveStep >= 3) {
        manualLookLastMoveAt = performance.now();
      }
      corridorTargetYaw = clamp(-nx * 0.42, -0.44, 0.44);
      corridorTargetPitch = clamp(-ny * 0.16, -0.18, 0.18);
      return;
    }

    // 4. Guided 房间：Garden 保留极轻微悬停微视差叠加在 360° 拖动基准上；其余四室保持原有有限观察
    if (mode === 'room' && room && !hittingInteractive) {
      if (room.station.id === 'courtyard') {
        roomTargetYawOffset = clamp(-nx * 0.10, -0.12, 0.12);
        roomTargetPitchOffset = clamp(-ny * 0.06, -0.08, 0.08);
      } else {
        roomTargetYawOffset = clamp(-nx * 0.34, -0.36, 0.36);
        roomTargetPitchOffset = clamp(-ny * 0.14, -0.16, 0.16);
      }
      return;
    }

    // 5. Explore 未获得 Pointer Lock 时：不再做无按键鼠标漂移，统一由按住左键拖动环视接管（零误转、不回弹）
  });

  canvas.addEventListener('pointerleave', () => {
    hoveredDoorId = null;
    exploreCtrl.isDraggingLook = false;
    interactionMgr.clearHover();
    hideObjectTag(false);
  });

  canvas.addEventListener('pointerup', e => {
    const st = pointerState;
    pointerState = null;
    exploreCtrl.isDraggingLook = false;
    if (!st || st.dragged || st.button !== 0 || mode === 'reading' || isOverlayBlocking3D() || transition) return;
    if (mode === 'explore' && exploreCtrl.pointerLocked) return;

    const exHit = raycastAt(e.clientX, e.clientY, activeExhibitPicks);
    if (exHit && exHit.distance < 12.5 && (mode === 'room' || mode === 'guided' || mode === 'explore')) {
      openObjectDetail(exHit.object);
      return;
    }

    if (mode === 'guided' || mode === 'explore') {
      const doorHit = raycastAt(e.clientX, e.clientY, activeDoorPicks);
      if (doorHit && doorHit.distance < 14 && doorHit.object.userData.doorId) {
        handleDoorClick(doorHit.object.userData.doorId, getDoorWorldZFromHit(doorHit.object));
        return;
      }
      // 点击门外空白处：若当前处于对齐或正面贴门预览，优雅关闭并平滑恢复原位
      if (doorCameraOverride.active && (doorCameraOverride.phase === 'aligning' || doorCameraOverride.phase === 'preview')) {
        closeDoorPreviewAndRestore();
        return;
      }
    }

    // Explore 桌面点击空白画布且用户未主动 Esc 退出时，在合法点击事件中优雅申请 Pointer Lock
    if (mode === 'explore' && st.type === 'mouse' && !exploreCtrl.pointerLocked && !exploreCtrl.userExitedLock && !exploreCtrl.pointerLockFailed) {
      exploreCtrl.requestLock();
      syncExploreUI();
    }
  });

  canvas.addEventListener('pointercancel', () => {
    pointerState = null;
    exploreCtrl.isDraggingLook = false;
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // 键盘事件：严谨输入隔离 + Esc 优先级 + 任意空间态 WASD 立即接管 Explore（保留首键！）+ 阅读器左右翻篇
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (lightboxEl && !lightboxEl.hidden) {
        closeImageLightbox();
      } else if (!demoOverlay.hidden) {
        closeDemoExperience(false);
      } else if (!readerOverlay.hidden) {
        closeReader(false);
      } else if (spacesMap.isOpen) {
        spacesMap.close();
      } else if (!roomDrawerEl.hidden) {
        closeRoomDrawer();
      } else if (!objectDetailEl.hidden) {
        closeObjectDetail(false);
      } else if (doorCameraOverride.active || (doorFocus.forcedByClick && !doorPreviewEl.hidden)) {
        closeDoorPreviewAndRestore();
      } else if (!overviewRoomPreview.hidden) {
        hideOverviewPreview();
      } else if (islandExpanded) {
        collapseIsland(true);
      } else if (mode === 'explore' && exploreCtrl.pointerLocked) {
        exploreCtrl.userExitedLock = true;
        exploreCtrl.releaseLock();
      } else if (mode === 'guided' && Math.hypot(corridorLookYaw, corridorLookPitch) > 0.05) {
        corridorManualHold = false;
        corridorTargetYaw = corridorTargetPitch = 0;
        recenteringLook = true;
      } else if (mode === 'room') {
        leaveRoom(0);
      }
      return;
    }

    // 严格保留浏览器组合键与输入框/可编辑区域原生行为，绝不拦截
    const isEditable = e.target?.isContentEditable || e.target?.matches?.('input,textarea,select');
    if (e.ctrlKey || e.metaKey || e.altKey || isEditable) return;

    // 阅读器打开期间：严格隔离背景 WASD/滚轮，仅响应左右键在当前集合内连续切篇
    if (mode === 'reading' || !readerOverlay.hidden) {
      if (e.key === 'ArrowLeft' && readerPrevBtn && !readerPrevBtn.disabled) {
        e.preventDefault();
        readerPrevBtn.click();
      } else if (e.key === 'ArrowRight' && readerNextBtn && !readerNextBtn.disabled) {
        e.preventDefault();
        readerNextBtn.click();
      }
      return;
    }

    if (isOverlayBlocking3D() || doorCameraOverride.active) return;

    const k = e.key.toLowerCase();
    if (k === 'f') {
      e.preventDefault();
      setNavModePreference(navMode === 'explore' ? 'guided' : 'explore', true);
      return;
    }
    if (k === 'm') {
      e.preventDefault();
      openSpacesMap();
      return;
    }

    // 2.4 P0 核心：在任意可空间操作状态（Overview / Guided Corridor / Guided Room / 可接管转场）按 W/A/S/D 立即自动切入第一人称 Explore 并保留首键！
    if (['w', 'a', 's', 'd'].includes(k)) {
      e.preventDefault();
      if (mode === 'explore') {
        exploreCtrl.keys.add(k);
      } else {
        enterExploreByWASD(k);
      }
      return;
    }

    if (mode === 'explore') {
      if (['shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
        exploreCtrl.keys.add(k);
      } else if (e.code === 'Space' || k === ' ') {
        e.preventDefault();
        exploreCtrl.queueJump();
      }
      return;
    }

    if (mode === 'guided' && !transition) {
      if (k === 'arrowdown' || k === 'pagedown') {
        e.preventDefault();
        handleWheelScroll(240, { source: 'keyboard' });
      } else if (k === 'arrowup' || k === 'pageup') {
        e.preventDefault();
        handleWheelScroll(-240, { source: 'keyboard' });
      }
    }
  });

  window.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    exploreCtrl.keys.delete(k);
  });
  window.addEventListener('blur', () => {
    exploreCtrl.clearInput();
    exploreCtrl.isDraggingLook = false;
    pointerState = null;
  });

  // 移动端方向触控垫 + 跳跃按钮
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
    const jumpBtn = $('#mobileJumpBtn');
    if (jumpBtn) {
      jumpBtn.addEventListener('pointerdown', e => {
        e.preventDefault();
        exploreCtrl.queueJump();
      });
    }
  }

  /* ==================== 13. 顶栏、首页与 Explore 门控按钮绑定 ==================== */
  $('#home').onclick = () => returnToOverview();
  $('#roomBack').onclick = () => leaveRoom(0);
  $('#roomBrowse').onclick = () => {
    const rid = room?.station?.id || (exploreCtrl.currentZoneId !== 'corridor' ? exploreCtrl.currentZoneId : 'work');
    openRoomDrawer(rid);
  };
  $('#spacesBtn').onclick = () => openSpacesMap();
  $('#readerClose').onclick = () => closeReader(false);
  $('#readerBackdrop').onclick = () => closeReader(false);

  $('#modeGuided').onclick = () => setNavModePreference('guided', true);
  $('#modeExplore').onclick = () => setNavModePreference('explore', true);
  $('#courtyardGuideNav')?.querySelectorAll('[data-courtyard-stop]').forEach(button => {
    button.addEventListener('click', () => setCourtyardGuideStop(Number(button.dataset.courtyardStop)));
  });

  $('#exploreStartBtn').onclick = () => {
    exploreCtrl.requestLock();
    syncExploreUI();
  };
  $('#exploreBackGuided').onclick = () => setNavModePreference('guided', true);

  $('#heroPrimaryAction').onclick = () => {
    dismissOverviewGuide();
    if (navMode === 'explore') {
      exploreCtrl.requestLock({ allowBeforeActive: true });
      enterCorridorFromOverview({ enterExploreAfter: true, preservePointerLock: true });
    } else {
      enterCorridorFromOverview();
    }
  };
  $('#heroSecondaryAction').onclick = () => {
    dismissOverviewGuide();
    openSpacesMap();
  };

  setNavModePreference('guided', false);

  window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    if (doorCameraOverride.active && (doorCameraOverride.phase === 'aligning' || doorCameraOverride.phase === 'preview')) {
      const livePivot = findDoorPivot(doorCameraOverride.roomId, doorCameraOverride.worldZ);
      if (livePivot) {
        const nextAlign = computeDoorFrontAlignment(livePivot, doorCameraOverride.side, doorCameraOverride.worldZ, doorCameraOverride.origPos);
        if (nextAlign) {
          doorCameraOverride.toPos.copy(nextAlign.targetPos);
          doorCameraOverride.toLook.copy(nextAlign.targetLook);
          doorCameraOverride.toFov = nextAlign.targetFov;
          doorCameraOverride.faceNormal.copy(nextAlign.faceNormal);
          if (doorCameraOverride.phase === 'preview') {
            pos.copy(nextAlign.targetPos);
            look.copy(nextAlign.targetLook);
            camera.fov = nextAlign.targetFov;
            applyCameraViewOffset(0);
            camera.lookAt(look);
          }
        }
      }
    } else if (mode === 'overview' && !customCameraLock) {
      const compact = isCompactOverview();
      orbit.targetRadius = compact ? (innerWidth < 780 ? 52.0 : 48.0) : overviewDesktopRadius();
      orbit.targetEl = compact ? 0.62 : 0.52;
      camera.fov = compact ? 44 : 36;
      applyCameraViewOffset(compact ? 0 : 1);
    } else if (mode === 'room' && room) {
      applyCameraViewOffset(0);
      Object.assign(room, roomCameraPose(room.station, room.z, room.guideIndex ?? 0));
      room.baseTarget = room.target.clone();
      pos.copy(room.position);
      camera.fov = room.fov;
    } else if (mode === 'explore') {
      applyCameraViewOffset(0);
      camera.fov = innerWidth < 780 ? 62 : 56;
      syncExploreUI();
    } else if (mode === 'guided') {
      applyCameraViewOffset(0);
      camera.fov = innerWidth < 780 ? 58 : 44;
    } else {
      applyCameraViewOffset(0);
    }
    camera.updateProjectionMatrix();
  });

  /* ==================== 14. 主渲染循环 ==================== */
  let lastTime = performance.now();
  let frameTick = 0;

  function updatePointerLockCrosshairTarget() {
    if (mode !== 'explore' || !exploreCtrl.pointerLocked || isOverlayBlocking3D() || transition) {
      hideCrosshairLabel();
      return;
    }
    const exHit = raycastCenter(activeExhibitPicks);
    if (exHit && exHit.distance < 7.5 && exHit.object.userData.exhibitId) {
      const bind = STORE.getObjectBinding(exHit.object.userData.exhibitId);
      if (bind?.content) {
        hoveredDoorId = null;
        interactionMgr.setHover({ kind: 'exhibit', id: exHit.object.userData.exhibitId, object: exHit.object });
        exploreCrosshair.classList.add('is-interactive');
        crosshairLabel.textContent = `${bind.content.title} · 点击查看`;
        crosshairLabel.hidden = false;
        return;
      }
    }
    const doorHit = raycastCenter(activeDoorPicks);
    if (doorHit && doorHit.distance < 7.0 && doorHit.object.userData.doorId) {
      const st = STORE.getRoom(doorHit.object.userData.doorId);
      if (st) {
        hoveredDoorId = st.id;
        interactionMgr.setHover({ kind: 'door', id: st.id, object: doorHit.object });
        exploreCrosshair.classList.add('is-interactive');
        crosshairLabel.textContent = `${st.label} · ${st.zh}（点击查看）`;
        crosshairLabel.hidden = false;
        return;
      }
    }
    hoveredDoorId = null;
    interactionMgr.clearHover();
    hideCrosshairLabel();
  }

  function tick(now) {
    const dt = Math.min(0.045, (now - lastTime) / 1000);
    lastTime = now;

    if (customCameraLock) {
      renderer.render(scene, camera);
      requestAnimationFrame(tick);
      return;
    }

    if (transition) {
      transition.elapsed += dt;
      const rawT = clamp(transition.elapsed / transition.duration, 0, 1);
      const t = easeInOutQuint(rawT);
      if (transition.cubicPos) {
        const [p0, p1, p2, p3] = transition.cubicPos;
        pos.copy(evalCubic(p0, p1, p2, p3, t));
      } else {
        pos.copy(evalQuadratic(transition.fromPos, transition.midPos, transition.toPos, t));
      }
      if (transition.midLook) {
        look.copy(evalQuadratic(transition.fromLook, transition.midLook, transition.toLook, t));
      } else {
        look.lerpVectors(transition.fromLook, transition.toLook, t);
      }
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
    } else if (doorCameraOverride.active && updateDoorCameraOverride(dt)) {
      // 2.7 独立门口相机覆盖控制器已独占本帧相机（ALIGNING / PREVIEW / RESTORING），绝不与其他控制器冲突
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
      // 2.6：先更新独立门口自动注视偏移，再与手动观察自然融合（手动优先级高于自动转向）
      if (assetsReady) updateDoorAutoFocus(dt);
      const manualWeight = doorFocus.manualOverride ? 1.0 : lerp(1.0, 0.28, doorAutoBlend);
      const totalYaw = corridorLookYaw * manualWeight + doorAutoYaw * doorAutoBlend;
      const totalPitch = clamp(corridorLookPitch * manualWeight + doorAutoPitch * doorAutoBlend, -0.52, 0.52);
      const lookDir = V(
        -Math.sin(totalYaw) * Math.cos(totalPitch),
        Math.sin(totalPitch),
        -Math.cos(totalYaw) * Math.cos(totalPitch)
      );
      look.copy(pos).add(lookDir);
      camera.lookAt(look);
    } else if (mode === 'room' && room) {
      syncSegments(room.z, false);
      // 2.8 全站五房间 Guided 统一支持当前视点拖动环视 + 柔和悬停视差 + 阻尼融合
      const rd = reduced ? 1 : 1 - Math.exp(-dt * 7.2);
      const dragDamp = reduced ? 1 : 1 - Math.exp(-dt * 14.0);
      roomLookYawOffset = lerp(roomLookYawOffset, roomTargetYawOffset, rd);
      roomLookPitchOffset = lerp(roomLookPitchOffset, roomTargetPitchOffset, rd);
      roomDragYaw = lerp(roomDragYaw, roomTargetDragYaw, dragDamp);
      roomDragPitch = lerp(roomDragPitch, roomTargetDragPitch, dragDamp);
      const isGardenRoom = room.station.id === 'courtyard';
      const baseTgt = room.baseTarget || room.target;
      const baseDir = baseTgt.clone().sub(pos);
      const baseLen = Math.max(1.0, baseDir.length());
      baseDir.normalize();
      const totalYaw = Math.atan2(-baseDir.x, -baseDir.z) + roomDragYaw + roomLookYawOffset;
      const totalPitch = clamp(
        Math.asin(clamp(baseDir.y, -0.92, 0.92)) + roomDragPitch + roomLookPitchOffset,
        isGardenRoom ? -0.95 : -0.68,
        isGardenRoom ? 0.95 : 0.68
      );
      look.copy(pos).add(V(
        -Math.sin(totalYaw) * Math.cos(totalPitch) * baseLen,
        Math.sin(totalPitch) * baseLen,
        -Math.cos(totalYaw) * Math.cos(totalPitch) * baseLen
      ));
      camera.lookAt(look);
    } else if (mode === 'explore') {
      const paused = isOverlayBlocking3D();
      const stepInfo = exploreCtrl.update(dt, paused);
      if (stepInfo) {
        syncSegments(stepInfo.camPos.z, false);
        pos.copy(stepInfo.camPos);
        look.copy(stepInfo.camLook);
        camera.lookAt(look);
        if (frameTick % 6 === 0) {
          syncExploreUI();
          updatePointerLockCrosshairTarget();
        }
        if (assetsReady) updateExploreDoorHint();
      }
    }

    skyDome.position.set(pos.x, 0, pos.z);
    if (assetsReady) {
      updateDoors(dt);
      updateEntranceHost(dt);
      interactionMgr.update(dt);
    }
    if (++frameTick % 8 === 0) updateIslandState();
    syncCourtyardGuideNav();

    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  /* ==================== 15. 全维度自动化验收与局部剖面拍摄探针 ==================== */
  window.__rizetQA = {
    state: () => ({
      ready: assetsReady,
      perfTier,
      bootMs,
      warmupMs,
      camState,
      mode,
      navMode,
      interactionState: interactionMgr.state,
      inspectedObject: interactionMgr.inspected?.id || null,
      inspectedKind: interactionMgr.inspected?.kind || null,
      p,
      targetP,
      transitioning: !!transition,
      islandNode: currentIslandNodeId(),
      islandOrder: ISLAND_NODES.map(n => n.id),
      room: room?.station?.id || null,
      roomGuide: room && getStopsForRoom(room.station.id) ? {
        roomId: room.station.id,
        index: room.guideIndex ?? 0,
        count: getStopsForRoom(room.station.id).length,
        stopId: getStopsForRoom(room.station.id)[room.guideIndex ?? 0]?.id || 'overview',
        stopLabel: getStopsForRoom(room.station.id)[room.guideIndex ?? 0]?.label || '',
        navVisible: !$('#courtyardGuideNav').hidden,
        dragYaw: Number(roomDragYaw.toFixed(4)),
        dragPitch: Number(roomDragPitch.toFixed(4)),
      } : null,
      courtyardGuide: room?.station?.id === 'courtyard' ? {
        index: room.guideIndex ?? 0,
        count: COURTYARD_GUIDED_STOPS.length,
        stopId: COURTYARD_GUIDED_STOPS[room.guideIndex ?? 0]?.id || 'overview',
        navVisible: !$('#courtyardGuideNav').hidden,
        dragYaw: Number(roomDragYaw.toFixed(4)),
        dragPitch: Number(roomDragPitch.toFixed(4)),
      } : null,
      camera: pos.toArray(),
      fov: camera.fov,
      direction: camera.getWorldDirection(V(0, 0, 0)).toArray(),
      corridorLook: [corridorLookYaw, corridorLookPitch],
      doorAutoLook: [doorAutoYaw, doorAutoPitch, doorAutoBlend],
      doorFocus: {
        state: doorFocus.state,
        stage: doorFocus.stage,
        doorKey: doorFocus.doorKey,
        roomId: doorFocus.roomId,
        worldZ: doorFocus.worldZ,
        ahead: Number(doorFocus.ahead.toFixed(3)),
        turnProgress: Number(doorFocus.turnProgress.toFixed(3)),
        manualOverride: doorFocus.manualOverride,
        forcedByClick: doorFocus.forcedByClick,
        previewVisible: !doorPreviewEl.hidden && doorPreviewEl.classList.contains('is-visible'),
        mappedOnDoor: Boolean(doorFocus.mappedOnDoor),
        faceAlignmentDot: doorFocus.faceAlignmentDot,
        doorAngleDeg: doorFocus.doorAngleDeg,
        previewTitle: dpTitleEl?.textContent || '',
        previewCompactHint: dpCompactHintEl?.textContent || '',
        previewDesc: dpDescEl?.textContent || '',
        previewRect: doorFocus.previewScreenRect,
      },
      doorCameraOverride: {
        active: doorCameraOverride.active,
        phase: doorCameraOverride.phase,
        doorKey: doorCameraOverride.doorKey,
        roomId: doorCameraOverride.roomId,
        viewOffsetWeight: Number(viewOffsetWeight.toFixed(4)),
      },
      wheelSession: {
        idleMs: WHEEL_IDLE_MS,
        gestureCount: wheelSession.gestureCount,
        startedWhilePreviewReady: wheelSession.startedWhilePreviewReady,
        hasMovedCorridor: wheelSession.hasMovedCorridor,
        enteredThisSession: wheelSession.enteredThisSession,
      },
      activeDoorTarget: activeDoorTarget ? { ...activeDoorTarget } : null,
      roomWelcome: {
        visible: !roomWelcomeEl.hidden && roomWelcomeEl.classList.contains('is-visible'),
        hidden: roomWelcomeEl.hidden,
        code: rwCodeEl?.textContent || '',
        title: rwTitleEl?.textContent || '',
        sub: rwSubEl?.textContent || '',
        lastRoomId: lastWelcomeRoomId,
      },
      entranceHost: {
        triggered: entranceHost.triggered,
        active: entranceHost.active,
        completed: entranceHost.completed,
        phase: entranceHost.phase,
        frame: entranceHost.frame,
        splitAmount: Number((entranceHost.splitAmount || 0).toFixed(3)),
        opacity: Number(entranceHost.opacity.toFixed(3)),
        visible: entranceHostGroup.visible,
        brandPanelVisible: entranceBrandGroup.visible,
        position: entranceHostGroup.position.toArray().map(n => Number(n.toFixed(3))),
        textureLoaded: entranceHost.textureLoaded,
      },
      cullClosedRoomId: lastCullClosedRoomId,
      activeEntryContext,
      lightboxOpen: Boolean(lightboxEl && !lightboxEl.hidden),
      exploreGateHidden: exploreGate.hidden,
      explore: exploreCtrl.getDebugState(),
      spacesOpen: spacesMap.isOpen,
      spacesSelected: spacesMap.selectedId,
      roomDrawerOpen: !roomDrawerEl.hidden,
      doorPreviewOpen: !doorPreviewEl.hidden,
      overviewPreviewOpen: !overviewRoomPreview.hidden,
      islandExpanded,
      islandHidden: islandEl.hidden,
      reading: !readerOverlay.hidden,
      activeCollectionId,
      activeReaderContentId,
      readerLayoutMode,
      readerTocCollapsed,
      readerPrevTitle: readerPrevTitle?.textContent || '',
      readerNextTitle: readerNextTitle?.textContent || '',
      readerPrevDisabled: !!readerPrevBtn?.disabled,
      readerNextDisabled: !!readerNextBtn?.disabled,
      sharedTransitionActive: sharedLayerEl ? !sharedLayerEl.hidden : false,
      reverseSharedPlayed,
      lastReverseSharedContentId,
      preReadSnapshotPos: preReadSnapshot?.pos ? preReadSnapshot.pos.toArray() : null,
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
    enterExploreByWASD,
    handleWheelScroll,
    switchReaderContent,
    jumpToWaypoint,
    openSpacesMap,
    closeSpacesMap: () => spacesMap.close(),
    selectSpacesRoom: rid => spacesMap.selectRoom(rid),
    openRoomDrawer,
    closeRoomDrawer,
    handleDoorClick,
    closeDoorPreviewAndRestore,
    setCourtyardGuideStop,
    setRoomGuideStop,
    focusRoomStopById,
    openImageLightbox,
    closeImageLightbox,
    resetDoorFocus,
    enterFocusedDoorRoom,
    showRoomWelcome,
    hideRoomWelcome,
    showOverviewPreview,
    hideOverviewPreview,
    setNavMode: (m, applyNow = true, opts = {}) => setNavModePreference(m, applyNow, opts),
    exploreMoveKey: (key, down) => {
      if (down) exploreCtrl.keys.add(key);
      else exploreCtrl.keys.delete(key);
    },
    exploreJump: () => exploreCtrl.queueJump(),
    exploreTurn: (dx, dy) => exploreCtrl.onMouseMove(dx, dy),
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
      hasCorridorScrolled = true;
      corridorLookYaw = corridorTargetYaw = 0;
      corridorLookPitch = corridorTargetPitch = 0;
      doorAutoYaw = doorAutoPitch = doorAutoTargetYaw = doorAutoTargetPitch = doorAutoBlend = 0;
      corridorManualHold = false;
      recenteringLook = false;
      queuedCorridorWheel = 0;
      activeDoorTarget = null;
      resetDoorFocus();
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
    // 2.4 同机位画质验收拍摄（保留屋顶与真实漫游语境，100% 对齐 Blender 离线相机！）
    setInspectionCamera: (posArr, lookArr, fov = 56, hideRoof = false) => {
      customCameraLock = true;
      syncSegments(posArr[2], hideRoof);
      applyCameraViewOffset(0);
      camera.fov = fov;
      camera.position.set(posArr[0], posArr[1], posArr[2]);
      camera.lookAt(lookArr[0], lookArr[1], lookArr[2]);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
    releaseInspectionCamera: () => {
      customCameraLock = false;
      if (mode === 'room' && room && room.position) {
        pos.copy(room.position);
        camera.fov = room.fov;
        camera.updateProjectionMatrix();
      }
    },
    // 专供离屏脚本拍摄 5 房间真实局部无屋顶三维建筑剖面素材
    setCustomCutawayView: (posArr, lookArr, fov = 34) => {
      customCameraLock = true;
      syncSegments(ORIGIN, true);
      applyCameraViewOffset(0);
      camera.fov = fov;
      camera.position.set(posArr[0], posArr[1], posArr[2]);
      camera.lookAt(lookArr[0], lookArr[1], lookArr[2]);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
    releaseCustomCutawayView: () => {
      customCameraLock = false;
      applyOverviewCameraInstant();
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
      const box = new T.Box3();
      const cand = activeExhibitPicks
        .filter(o => o.userData.exhibitId === id)
        .map(o => {
          box.setFromObject(o);
          const wp = box.getCenter(V(0, 0, 0));
          const dist = wp.distanceTo(camera.position);
          const q = wp.clone().project(camera);
          return { o, q, dist };
        })
        .filter(a => a.q.z > -1 && a.q.z < 1 && Math.abs(a.q.x) < 0.96 && Math.abs(a.q.y) < 0.96)
        .sort((a, b) => a.dist - b.dist)[0];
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

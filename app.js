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

  /* ==================== 3. 动态镜面水池着色器 ==================== */
  const waterUniforms = {
    uTime: { value: 0 },
    uSkyColor: { value: new T.Color(0x9fb8c9).convertSRGBToLinear() },
    uDeepColor: { value: new T.Color(0x3a6477).convertSRGBToLinear() },
    uSunColor: { value: new T.Color(0xfce8c0).convertSRGBToLinear() },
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

  /* ==================== 4. 烘焙房间加载与实体展品/悬挂海报布置 ==================== */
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
        } else if (/SCREEN__actape/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'guided-reading';
          o.userData.registerKind = 'screen';
          centerMeshOrigin(o);
        } else if (/SCREEN__snug/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'expression-mirror';
          o.userData.registerKind = 'screen';
          centerMeshOrigin(o);
        } else if (/OpenSketchbook|WallArchMain/i.test(nm)) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf8f3e8 });
          o.userData.exhibitId = 'workflow-sandbox';
          centerMeshOrigin(o);
        } else if (/Exhibit__actape/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'actape';
          o.userData.registerKind = 'painting';
          centerMeshOrigin(o);
        } else if (/Exhibit__snug/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'snug';
          o.userData.registerKind = 'painting';
          centerMeshOrigin(o);
        } else if (/Exhibit__notes/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'essay-chat-to-workbench';
          o.userData.registerKind = 'screen';
          centerMeshOrigin(o);
        } else if (/NotesShelfCard/i.test(nm)) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf8f3e8 });
          o.userData.exhibitId = 'note-readwise-breakdown';
          centerMeshOrigin(o);
        } else if (/Exhibit__about/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map: updatedAboutTex || map, side: T.DoubleSide });
          o.userData.exhibitId = 'about-archive';
          o.userData.registerKind = 'painting';
          centerMeshOrigin(o);
        } else if (map) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf6f0e4 });
        } else {
          o.material = new T.MeshLambertMaterial({ color: old?.color || 0x7a6550 });
        }
      });
      bodyGrp.add(directG.scene);
    }

    const hitMat = new T.MeshBasicMaterial({ visible: false });

    // Work 展馆：西墙正中（Actape 与 Snug 画框之间、雕塑展台正上方）挂装建筑插画风双面悬挂海报（可脱离挂绳翻转 180°！）
    if (roomId === 'work') {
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

      // 中央石灰岩雕塑展台也保留精准热区指向同一策展主题
      const workMethodHit = new T.Mesh(new T.BoxGeometry(1.05, 1.25, 1.55), hitMat);
      workMethodHit.position.set(-6.05, 0.85, -10.05);
      workMethodHit.userData.exhibitId = 'ai-workflow-delivery';
      bodyGrp.add(workMethodHit);
    }

    // Lab 实验室：右侧内墙挂装人机交接边界沙盒研究悬挂海报（可离绳翻转查看核心假设）
    if (roomId === 'lab') {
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

    // Garden 思考庭院：绑定在原生景观主角上（左树影石岸 / 中景橄榄树水池 / 右远景赤陶拱门）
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

    // Notes 书房：藏书墙左右分区热区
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

    // About 个人档案室：左侧石膏雕塑台与胡桃木长凳热区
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

  /* ==================== 5. 3 段无限长廊循环池 & 资源启动 ==================== */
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
        o.material = new T.MeshLambertMaterial({ map, alphaTest: 0.36, transparent: false, side: T.DoubleSide, color: 0xffffff });
      });
      unitBody.add(folG.scene);
      distantTemplate.add(folG.scene.clone(true));

      const waterG = await loadGLB(`scenes/corridor/${corManifest.water}`);
      waterG.scene.traverse(o => { if (o.isMesh) o.material = waterMat; });
      unitBody.add(waterG.scene);
      distantTemplate.add(waterG.scene.clone(true));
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
        } else if (o.isMesh && o.userData?.registerKind === 'painting') {
          interactionMgr.registerPainting(o, o.userData.exhibitId);
        } else if (o.isMesh && o.userData?.registerKind === 'screen') {
          interactionMgr.registerScreen(o, o.userData.exhibitId);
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
          faceMats: [],
        };
        pivot.rotation.y = pivot.userData.baseYaw;
        const doorClone = doorTemplates[z.id].clone(true);
        doorClone.traverse(m => {
          if (m.isMesh && m.userData.doorFace) {
            m.material = m.material.clone();
            pivot.userData.faceMats.push(m.material);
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

  // Guided 长廊免拖拽自由观察与滚轮平滑回正
  let corridorLookYaw = 0;
  let corridorLookPitch = 0;
  let corridorTargetYaw = 0;
  let corridorTargetPitch = 0;
  let corridorManualHold = false;
  let recenteringLook = false;
  let queuedCorridorWheel = 0;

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

  // 实体门两步交互状态（Hover → Inspect → Open）
  let hoveredDoorId = null;
  let inspectedDoor = null; // { zone, worldZ }
  let activeDoorCue = null;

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

  function isOverlayBlocking3D() {
    return !demoOverlay.hidden || !readerOverlay.hidden || !objectDetailEl.hidden
      || !roomDrawerEl.hidden || spacesMap.isOpen || !doorInspectCard.hidden;
  }

  function syncExploreUI() {
    const isExp = mode === 'explore' && !transition;
    const blocked = isOverlayBlocking3D();
    const isMob = innerWidth < 780;

    // 准星仅在桌面 Pointer Lock 激活且无遮挡面板时显现
    const showCrosshair = isExp && !blocked && exploreCtrl.pointerLocked && !isMob;
    exploreCrosshair.hidden = !showCrosshair;

    // 主动门控条：桌面 Explore 未捕获鼠标且无面板遮挡时显现（绝不自动捕获鼠标！）
    const showGate = isExp && !blocked && !exploreCtrl.pointerLocked && !isMob;
    exploreGate.hidden = !showGate;
    if (showGate) {
      $('#exploreStartBtn').textContent = exploreCtrl.hasStarted ? '继续探索' : '开始探索';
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

  function setNavModePreference(next, applyNow = false) {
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
        ? '拖动环绕建筑 · 点击「进入自由探索」步入第一人称空间'
        : '拖动环绕建筑 · 滚动进入长廊';
    }
    if (!applyNow || mode === 'reading' || isOverlayBlocking3D()) return;

    if (navMode === 'explore') {
      if (mode === 'overview') {
        enterCorridorFromOverview({ enterExploreAfter: true });
      } else if (mode === 'guided' || mode === 'room') {
        activateFirstPersonExplore();
      }
    } else {
      if (mode === 'explore') {
        exitExploreToGuided();
      }
    }
  }

  function activateFirstPersonExplore() {
    if (transition) return;
    closeDoorInspect();
    hideOverviewPreview();
    collapseIsland(true);
    const zoneHint = room ? room.station.id : 'corridor';
    syncSegments(pos.z, false);
    exploreCtrl.enterAt(pos, look, zoneHint);
    setModeUI('explore', room?.station || null);
    camera.fov = innerWidth < 780 ? 62 : 56;
    applyCameraViewOffset(0);
    camera.updateProjectionMatrix();
    syncExploreUI();
  }

  function exitExploreToGuided() {
    const zId = exploreCtrl.currentZoneId;
    const curZ = exploreCtrl.feetPos.z;
    exploreCtrl.leave();
    syncExploreUI();

    if (zId && zId !== 'corridor') {
      const st = STORE.getRoom(zId);
      const wz = nearestWorldZ(st.z, curZ);
      const dest = roomCameraPose(st, wz);
      room = { station: st, z: wz, ...dest };
      setModeUI('room', st);
      startTransition({
        duration: 0.56,
        fromPos: pos,
        midPos: pos.clone().lerp(dest.position, 0.5),
        toPos: dest.position,
        fromLook: look,
        toLook: dest.target,
        fromFov: camera.fov,
        toFov: dest.fov,
        onDone: () => { camState = 'GuidedRoom'; },
      });
    } else {
      room = null;
      p = targetP = progressFor(curZ);
      if (p > 0.22) enteredDeepCorridor = true;
      const destPos = curvePoint(p);
      const destLook = destPos.clone().add(V(0, 0, -14));
      setModeUI('guided');
      startTransition({
        duration: 0.52,
        fromPos: pos,
        midPos: pos.clone().lerp(destPos, 0.5),
        toPos: destPos,
        fromLook: look,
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
      hideDoorAction();
      closeDoorInspect();
    }
    if (newMode === 'overview' || newMode === 'reading') hideObjectTag(true);
    syncExploreUI();
    updateIslandState();
  }

  function enterCorridorFromOverview({ enterExploreAfter = false, targetZ = ORIGIN } = {}) {
    if (transition) return;
    dismissOverviewGuide();
    hideOverviewPreview();
    collapseIsland(true);
    exploreCtrl.leave();
    p = targetP = progressFor(targetZ);
    enteredDeepCorridor = p > 0.22;
    overviewExitAccum = 0;
    corridorLookYaw = corridorTargetYaw = 0;
    corridorLookPitch = corridorTargetPitch = 0;
    corridorManualHold = false;
    recenteringLook = false;
    queuedCorridorWheel = 0;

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
        }
      },
      onDone: () => {
        syncSegments(targetPos.z, false);
        if (enterExploreAfter || navMode === 'explore') {
          activateFirstPersonExplore();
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

  function enterRoom(roomId, { enterExploreAfter = null, pushHistory = true } = {}) {
    if (transition) return;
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

    const doorwayMid = wasOverview
      ? V(station.side < 0 ? 1.8 : 4.2, 6.2, worldZ + 3.2)
      : V(station.side * 1.05, 1.54, worldZ + 0.12);

    setModeUI('room', station);
    if (!wasOverview) syncSegments(worldZ, false);
    if (pushHistory) syncUrlHash('room', roomId, true);

    let revealedInterior = !wasOverview;
    startTransition({
      duration: wasOverview ? 1.05 : 0.86,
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
          activateFirstPersonExplore();
        } else {
          camState = 'GuidedRoom';
        }
      },
    });
  }

  function leaveRoom(extraDelta = 0) {
    if (transition) return;
    if (!room && mode !== 'room' && mode !== 'explore') return;
    closeAllOverlays(true);
    if (mode === 'explore') exploreCtrl.leave();
    const curRoom = room;
    const restoreP = roomReturnP ?? p;
    const restorePos = curvePoint(restoreP);
    const restoreLook = restorePos.clone().add(V(0, 0, -14));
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
    clearUrlHashIfManaged();

    startTransition({
      duration: 0.80,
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
    handleWheelScroll(e.deltaY * (e.deltaMode === 1 ? 16 : 1));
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

  /* ==================== 9. 实体门四态交互（Hover 微开显色 → Inspect 空间简介 → Open 充分展开入室） ==================== */
  const doorActionEl = $('#doorAction');
  const doorInspectCard = $('#doorInspectCard');

  function hideDoorAction() {
    activeDoorCue = null;
    doorActionEl.hidden = true;
  }

  function openDoorInspect(roomId, worldZ = null) {
    const st = STORE.getRoom(roomId);
    if (!st) return;
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideDoorAction();
    hideObjectTag(true);
    collapseIsland(true);
    inspectedDoor = { zone: st, worldZ: worldZ ?? nearestWorldZ(st.z, pos.z) };
    $('#dicCode').textContent = `${st.num} / ${st.code}`;
    $('#dicTitle').textContent = `${st.label} · ${st.zh}`;
    $('#dicDesc').textContent = st.shortDesc;
    doorInspectCard.hidden = false;
    syncExploreUI();
  }

  function closeDoorInspect() {
    inspectedDoor = null;
    doorInspectCard.hidden = true;
    syncExploreUI();
  }

  doorActionEl.addEventListener('click', () => {
    if (activeDoorCue) openDoorInspect(activeDoorCue.id);
  });
  $('#dicClose').onclick = () => closeDoorInspect();
  $('#dicCancel').onclick = () => closeDoorInspect();
  $('#dicEnter').onclick = () => {
    const rid = inspectedDoor?.zone?.id;
    closeDoorInspect();
    if (rid) enterRoom(rid);
  };

  function updateDoors(dt) {
    const isGuided = mode === 'guided' && !transition;
    const isOverview = mode === 'overview';
    const isExplore = mode === 'explore' && !transition;
    let bestDoor = null;
    let bestScore = Infinity;

    for (const seg of pool) {
      for (const door of seg.doors) {
        const d = door.userData;
        const worldZ = d.stationZ + seg.group.position.z;
        const ahead = pos.z - worldZ;
        const distToDoor = Math.hypot(pos.x - (d.side < 0 ? -2.06 : 2.06), pos.z - worldZ);
        const isHovered = hoveredDoorId === d.doorId && distToDoor < 10.5;
        const isInspected = inspectedDoor?.zone?.id === d.doorId && Math.abs(worldZ - inspectedDoor.worldZ) < 3.5;

        let targetAngle = 0;
        let targetGlow = 0;

        if (isOverview) {
          targetAngle = d.openSign * Math.PI * 0.16;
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
          } else if (isHovered || isInspected) {
            targetAngle = d.openSign * Math.PI * 0.12;
            targetGlow = 0.28;
          }
        } else if (isGuided) {
          if (isInspected) {
            targetAngle = d.openSign * Math.PI * 0.18;
            targetGlow = 0.30;
          } else if (isHovered) {
            // HOVER 态：门扇微开 ~16° + 门面显色提亮
            targetAngle = d.openSign * Math.PI * 0.10;
            targetGlow = 0.28;
          }
          // 靠近门洞自然迎客微开与提示（保持优雅仪式感，点击后先预览再确认入室）
          if (!d.isOpen && ahead >= 1.2 && ahead <= 7.6) d.isOpen = true;
          else if (d.isOpen && (ahead < 0.35 || ahead > 8.6)) d.isOpen = false;

          if (d.isOpen) {
            const ramp = clamp((8.0 - ahead) / 2.2, 0.35, 1) * clamp((ahead - 0.3) / 1.4, 0.35, 1);
            const proximityAngle = d.openSign * (isInspected ? 0.28 : 0.455) * Math.PI * ramp;
            if (Math.abs(proximityAngle) > Math.abs(targetAngle)) targetAngle = proximityAngle;
            if (Math.abs(d.angle) > 0.65 && Math.abs(ahead - 4.2) < bestScore) {
              bestScore = Math.abs(ahead - 4.2);
              bestDoor = { door, worldZ, zone: STORE.getRoom(d.doorId) };
            }
          }
        } else if (mode === 'room') {
          targetAngle = d.openSign * Math.PI * 0.94;
        }

        door.visible = !(mode === 'room' && room && d.doorId === room.station.id && !transition);
        const damp = reduced ? 1 : 1 - Math.exp(-dt * 7.2);
        d.angle = lerp(d.angle, targetAngle, damp);
        d.hoverGlow = lerp(d.hoverGlow || 0, targetGlow, damp);
        door.rotation.y = d.baseYaw + d.angle;
        for (const fm of d.faceMats || []) {
          fm.emissive.setRGB(0.28 * d.hoverGlow, 0.22 * d.hoverGlow, 0.16 * d.hoverGlow);
        }
        door.updateMatrixWorld(true);
      }
    }

    if (bestDoor && isGuided && !islandExpanded && !inspectedDoor && !isOverlayBlocking3D()) {
      const anchor = V(bestDoor.zone.side * 1.62, 0.88, bestDoor.worldZ + 0.72);
      const prj = anchor.project(camera);
      if (prj.z > -1 && prj.z < 1 && Math.abs(prj.x) < 0.88) {
        activeDoorCue = bestDoor.zone;
        $('#doorActionLabel').textContent = `${bestDoor.zone.label} · ${bestDoor.zone.zh}`;
        doorActionEl.setAttribute('aria-label', `查看 ${bestDoor.zone.label} ${bestDoor.zone.zh} 空间介绍`);
        doorActionEl.hidden = false;
        const sx = clamp((prj.x + 1) * 0.5 * innerWidth, 110, innerWidth - 110);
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
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    closeDoorInspect();
    collapseIsland(true);
    const locId = mode === 'overview' ? 'overview'
      : mode === 'explore' ? (exploreCtrl.currentZoneId || 'corridor')
      : room ? room.station.id : 'corridor';
    spacesMap.open(locId);
    if (preselectRoomId) spacesMap.selectRoom(preselectRoomId);
    syncExploreUI();
  }

  function closeAllOverlays(instant = false) {
    closeDemoExperience(instant);
    if (!readerOverlay.hidden) closeReader(instant);
    closeRoomDrawer();
    closeObjectDetail(instant);
    closeDoorInspect();
    hideOverviewPreview();
    if (spacesMap.isOpen) spacesMap.close(true);
    hideObjectTag(true);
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
          camState = snap.camState || (snap.mode === 'room' ? 'GuidedRoom' : snap.mode === 'overview' ? 'Overview' : 'GuidedCorridor');
        },
      });
    }
    syncExploreUI();
  }

  function renderObjectTagNow(exhibitId, exhibitObj, clientX, clientY) {
    const bind = STORE.getObjectBinding(exhibitId);
    if (!bind || !bind.content || isOverlayBlocking3D()) return hideObjectTag(true);
    hoveredExhibit = exhibitId;
    hoveredExhibitObj = exhibitObj || hoveredExhibitObj;
    $('#objectTagCategory').textContent = bind.category;
    $('#objectTagStatus').textContent = bind.content.status || '';
    $('#objectTagTitle').textContent = bind.content.title;
    $('#objectTagDesc').textContent = bind.content.summary;
    $('#objectTagBtn').textContent = bind.action;
    objectTagEl.hidden = false;

    const cardW = 286;
    const cardH = 152;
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

  function openObjectDetail(exhibitObjOrId) {
    const isId = typeof exhibitObjOrId === 'string';
    const id = isId ? exhibitObjOrId : exhibitObjOrId?.userData?.exhibitId;
    const bind = STORE.getObjectBinding(id);
    if (!bind) return;

    const exhibitObj = isId
      ? activeExhibitPicks
        .filter(o => o.userData.exhibitId === id)
        .map(o => ({ o, d: o.getWorldPosition(V(0, 0, 0)).distanceTo(camera.position) }))
        .sort((a, b) => a.d - b.d)[0]?.o || null
      : exhibitObjOrId;

    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    closeDoorInspect();
    collapseIsland(true);

    if (!preFocusSnapshot) preFocusSnapshot = captureSpaceSnapshot();
    activeObjectDetailId = id;
    objectDetailSuspended = false;
    renderObjectDetailContent(id);
    objectDetailEl.hidden = false;
    document.body.classList.add('detail-open');
    objectDetailBody.scrollTop = 0;

    const kind = bind.interactionType || 'object';
    // 画作与悬挂海报：启动实体 3D 飞入相机前方观察位（海报离绳 180° 翻转！）
    if (kind === 'painting' || kind === 'poster') {
      interactionMgr.beginInspectObject(id, exhibitObj, kind);
      camState = 'ObjectFocus';
    } else if (exhibitObj && mode === 'room') {
      interactionMgr.beginInspectObject(id, exhibitObj, kind);
      const targetCenter = exhibitObj.getWorldPosition(V(0, 0, 0));
      const basePos = preFocusSnapshot.pos;
      const focusPos = basePos.clone().lerp(targetCenter, 0.28);
      focusPos.y = lerp(basePos.y, targetCenter.y, 0.22);
      startTransition({
        duration: 0.40,
        stateDuring: 'ObjectFocus',
        fromPos: pos,
        midPos: pos.clone().lerp(focusPos, 0.55),
        toPos: focusPos,
        fromLook: look,
        toLook: targetCenter,
        fromFov: camera.fov,
        toFov: Math.max(44, preFocusSnapshot.fov - 5),
        onDone: () => { camState = 'ObjectFocus'; },
      });
    } else {
      interactionMgr.beginInspectObject(id, exhibitObj, kind);
      camState = 'ObjectFocus';
    }
    syncExploreUI();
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

  /* ---------- 房间内 A 方案完整内容索引抽屉（Room Header / Featured / Collection） ---------- */
  function openRoomDrawer(roomId) {
    const r = STORE.getRoom(roomId);
    if (!r) return;
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    closeDoorInspect();
    collapseIsland(true);

    activeRoomDrawerId = roomId;
    $('#roomDrawerCode').textContent = `${r.num} / ${r.code}`;
    $('#roomDrawerTitle').textContent = `${r.label} · ${r.zh}`;
    $('#roomDrawerDesc').textContent = r.shortDesc;

    const featured = STORE.getRoomFeatured(roomId);
    const allItems = STORE.getRoomContents(roomId);

    roomDrawerBody.replaceChildren();

    const fTitle = document.createElement('h3');
    fTitle.className = 'rd-section-label';
    fTitle.textContent = 'Featured · 精选内容';
    const fGrid = document.createElement('div');
    fGrid.className = 'rd-featured-grid';
    for (const item of featured) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'rd-featured-card';
      card.innerHTML = `
        <div class="rd-card-meta">
          <span class="rd-card-badge">${item.status}</span>
          <span>${item.date}</span>
          ${item.hasDemo ? '<span>· 含在线 Demo</span>' : ''}
        </div>
        <strong>${item.title}</strong>
        <p>${item.summary}</p>
      `;
      card.onclick = () => {
        closeRoomDrawer();
        openReader({ contentId: item.id });
      };
      fGrid.append(card);
    }

    const cTitle = document.createElement('h3');
    cTitle.className = 'rd-section-label';
    cTitle.textContent = 'Collection · 本室全部内容';
    const cList = document.createElement('div');
    cList.className = 'rd-collection-list';
    for (const item of allItems) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'rd-collection-row';
      row.innerHTML = `
        <div>
          <strong>${item.title}</strong>
          <span>${item.subtitle} · ${item.date}</span>
        </div>
        <span class="rd-collection-arrow" aria-hidden="true">→</span>
      `;
      row.onclick = () => {
        closeRoomDrawer();
        openReader({ contentId: item.id });
      };
      cList.append(row);
    }

    roomDrawerBody.append(fTitle, fGrid, cTitle, cList);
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

  /* ---------- 页内大尺寸独立 iframe Demo 体验层 ---------- */
  function openDemoExperience(demoId, returnTo = null) {
    const content = STORE.getContent(demoId);
    const detail = STORE.getDetail(demoId);
    if (!content || !detail?.demoUrl) return;
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    hideDoorAction();
    closeDoorInspect();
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
    $('#demoOverlayTitle').textContent = `${content.title} — ${content.subtitle}`;
    $('#demoOpenNew').href = detail.demoUrl;
    demoFrame.src = `${detail.demoUrl}?embed=1`;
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

  /* ==================== 11. 统一宽适内容阅读器（五大专属结构 + History 返回栈） ==================== */
  const articleLoadPromises = {};
  function loadArticleBlocks(contentId, articleFile) {
    const cached = window.RIZET_ARTICLES?.[contentId];
    if (Array.isArray(cached)) return Promise.resolve(cached);
    if (!articleFile) return Promise.resolve([]);
    if (!articleLoadPromises[contentId]) {
      articleLoadPromises[contentId] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = articleFile;
        s.onload = () => resolve(window.RIZET_ARTICLES?.[contentId] || []);
        s.onerror = () => reject(new Error(`文章加载失败: ${articleFile}`));
        document.head.append(s);
      });
    }
    return articleLoadPromises[contentId];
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

  function openReader({ contentId = null, scope = null, itemId = null, fromDetail = false, pushHistory = true } = {}) {
    const targetId = contentId || itemId || (scope ? STORE.getRoomContents(scope)[0]?.id : 'actape');
    const entry = STORE.getFullEntry(targetId);
    if (!entry) return;

    if (mode === 'explore') exploreCtrl.releaseLock();
    if (fromDetail && !objectDetailEl.hidden) {
      objectDetailEl.hidden = true;
      objectDetailSuspended = true;
      readerReturnTo = 'detail';
    } else if (!objectDetailSuspended) {
      readerReturnTo = 'space';
    }

    if (!preReadSnapshot) preReadSnapshot = preFocusSnapshot || captureSpaceSnapshot();
    exploreCtrl.clearInput();
    hideObjectTag(true);
    hideDoorAction();
    closeDoorInspect();
    collapseIsland(true);

    document.body.classList.add('reader-open');
    mode = 'reading';
    camState = 'ContentReader';
    interactionMgr.markOpen();
    document.body.dataset.mode = 'reading';
    readerOverlay.hidden = false;

    const rm = entry.room;
    $('#readerRoomEn').textContent = rm ? rm.label : 'Space';
    $('#readerRoomZh').textContent = rm ? rm.zh : '空间内容';

    // 2.3 规则：取消全站混合目录，侧边栏始终只呈现当前房间的完整内容集合！
    buildRoomReaderSidebar(rm.id, targetId);
    renderReaderItem(targetId, pushHistory);
    syncExploreUI();
    readerArticle.focus({ preventScroll: true });
  }

  function buildRoomReaderSidebar(roomId, activeId) {
    readerSidebar.replaceChildren();
    const rm = STORE.getRoom(roomId);
    const items = STORE.getRoomContents(roomId);
    if (!rm) return;

    const sec = document.createElement('div');
    const h = document.createElement('h4');
    h.className = 'sidebar-group-title';
    h.textContent = `${rm.num} / ${rm.label} · ${rm.zh}`;
    const list = document.createElement('div');
    list.className = 'sidebar-list';

    for (const it of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sidebar-item';
      btn.dataset.itemId = it.id;
      btn.innerHTML = `<span class="sidebar-item-title">${it.title}</span><span class="sidebar-item-meta">${it.status} · ${it.date}</span>`;
      btn.onclick = () => renderReaderItem(it.id, true);
      list.append(btn);
    }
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

  function renderReaderItem(contentId, pushHistory = false) {
    const entry = STORE.getFullEntry(contentId);
    if (!entry) return;
    const { content: c, detail: d, room: rm } = entry;
    const token = ++readerRenderSeq;
    highlightSidebar(contentId);
    readerArticle.scrollTop = 0;
    readerProgress.style.width = '0%';

    if (rm) {
      $('#readerRoomEn').textContent = rm.label;
      $('#readerRoomZh').textContent = rm.zh;
    }
    syncUrlHash('content', c.id, pushHistory);

    const inner = document.createElement('div');
    inner.className = 'article-inner';

    if (c.type === 'project') {
      const isEnTitle = /^[A-Za-z0-9\s.-]+$/.test(c.title);
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill is-warm">${c.status}</span>
          <span>${d.platform || ''}</span>
          <span>·</span>
          <span>${d.role || ''}</span>
          <span>·</span>
          <span>${c.date}</span>
        </div>
        <h2 id="readerTitle" class="article-title${isEnTitle ? '' : ' is-zh-heavy'}">${c.title}</h2>
        <p class="article-lead">${c.subtitle}</p>
        ${c.cover ? `<img class="article-cover" src="${c.cover}" alt="${c.title}">` : ''}
        <blockquote class="article-quote"><strong>核心产品判断：</strong>${d.keyJudgment || c.summary}</blockquote>
      `;
      const grid = document.createElement('div');
      grid.className = 'struct-grid';
      for (const sec of d.sections || []) {
        const card = document.createElement('section');
        card.className = 'struct-card';
        card.innerHTML = `<h4>${sec.heading}</h4><p>${sec.body}</p>`;
        grid.append(card);
      }
      inner.append(grid);
      appendItemLinks(inner, d.links);
    } else if (c.type === 'experiment') {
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
      if (d.demoId) {
        launchRow.append(makeDetailBtn('打开大尺寸独立 Demo 体验', 'article-link-btn', () => openDemoExperience(d.demoId, 'reader')));
      }
      if (d.demoUrl) {
        launchRow.append(makeDetailLink('新窗口打开独立页 ↗', d.demoUrl, 'article-link-btn is-secondary'));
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
        <div class="article-meta-row">
          <span class="article-pill">${d.category || c.subtitle}</span>
          <span>${c.date}</span>
          <span>·</span>
          <span>${d.readTime || '深度文章'}</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">${c.title}</h2>
        <p class="article-lead">${c.summary}</p>
        ${c.cover ? `<img class="article-cover" src="${c.cover}" alt="${c.title}">` : ''}
      `;
      const bodyHost = document.createElement('div');
      bodyHost.className = 'article-body-host';
      bodyHost.innerHTML = '<p class="article-p" style="color:var(--ink-muted);">正在加载独立文章正文…</p>';
      inner.append(bodyHost);
      loadArticleBlocks(c.id, d.articleFile).then(blocks => {
        if (token !== readerRenderSeq) return;
        bodyHost.replaceChildren();
        appendArticleBlocks(bodyHost, blocks);
      }).catch(() => {
        if (token !== readerRenderSeq) return;
        bodyHost.innerHTML = '<p class="article-p">正文加载失败，请刷新重试。</p>';
      });
      appendItemLinks(inner, d.links);
    } else if (c.type === 'product-note') {
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill is-warm">Product Note · ${d.noteKind || '产品笔记'}</span>
          <span>${c.date}</span>
          <span>·</span>
          <span>分析对象：${d.targetProduct || ''}</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">${c.title}</h2>
        <p class="article-lead">${c.summary}</p>
      `;
      const grid = document.createElement('div');
      grid.className = 'struct-grid';
      for (const sec of d.sections || []) {
        const card = document.createElement('section');
        card.className = 'struct-card';
        card.innerHTML = `<h4>${sec.heading}</h4><p>${sec.body}</p>`;
        grid.append(card);
      }
      inner.append(grid);
      appendItemLinks(inner, d.links);
    } else if (c.type === 'thought') {
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill">Garden · 思考庭院</span>
          <span>Observations · Questions · Perspectives</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">思考庭院 · 正在生长的想法</h2>
        <p class="article-lead">记录近期观察、阶段性判断与尚未定论的开放问题。</p>
      `;
      for (const [subKey, label] of [
        ['observations', 'Observations · 近期观察'],
        ['questions', 'Questions · 开放问题'],
        ['perspectives', 'Perspectives · 阶段性观点'],
      ]) {
        const list = STORE.getThoughtsBySubtype(subKey);
        if (!list.length) continue;
        const h3 = document.createElement('h3');
        h3.className = 'article-h3';
        h3.textContent = label;
        inner.append(h3);
        const stack = document.createElement('div');
        stack.className = 'thought-stack';
        for (const th of list) {
          const card = document.createElement('div');
          card.className = `thought-card${th.id === c.id ? ' is-highlighted' : ''}`;
          card.innerHTML = `
            <div class="article-meta-row"><span class="article-pill">${th.tags[0]}</span><span>${th.date}</span></div>
            <h3 class="thought-q">${th.question}</h3>
            <p class="article-p">${th.view}</p>
            <p class="thought-branch">${th.openBranch}</p>
          `;
          stack.append(card);
        }
        inner.append(stack);
      }
    } else if (c.type === 'about') {
      inner.innerHTML = `
        <div class="article-meta-row"><span class="article-pill">${d.role}</span></div>
        <h2 id="readerTitle" class="article-title">${c.title}</h2>
        <p class="article-lead">${c.summary}</p>
      `;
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
          const entry = STORE.getFullEntry(tid);
          if (entry) {
            buildRoomReaderSidebar(entry.room.id, tid);
            renderReaderItem(tid, true);
          }
        }));
      }
    }
    parent.append(row);
  }

  function closeReader(instant = false) {
    if (readerOverlay.hidden) return;
    readerOverlay.hidden = true;
    document.body.classList.remove('reader-open');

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
    if (!snap) {
      setModeUI('guided');
      clearUrlHashIfManaged();
      return;
    }
    restoreSpaceSnapshot(snap, instant);
    if (snap.room) syncUrlHash('room', snap.room.station.id, false);
    else clearUrlHashIfManaged();
    canvas.focus({ preventScroll: true });
  }

  // 直接 URL 访问与浏览器返回栈（优先关闭详情，再恢复房间状态）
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
      openReader({ contentId: 'about-me', pushHistory: false });
      return;
    }
    const [kind, id] = raw.split('/');
    if (!id) return;
    if (kind === 'room') {
      if (!demoOverlay.hidden) closeDemoExperience(true);
      if (!readerOverlay.hidden) closeReader(true);
      if (!objectDetailEl.hidden) closeObjectDetail(true);
      if (STORE.getRoom(id)) enterRoom(id, { pushHistory: false });
    } else if (kind === 'demo') {
      openDemoExperience(id, 'space');
    } else if (['content', 'project', 'experiment', 'article', 'note', 'thought'].includes(kind)) {
      if (STORE.getContent(id)) openReader({ contentId: id, pushHistory: false });
    }
  }

  window.addEventListener('popstate', () => {
    if (!demoOverlay.hidden) {
      closeDemoExperience(false);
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

  /* ==================== 12. 滚轮、鼠标、Pointer Lock、触摸与键盘输入 ==================== */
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

    // 2.3 规则：纯第一人称 Explore 取消滚轮调距，滚轮不改变视角或退出房间！
    if (mode === 'explore') return;

    if (transition) return;

    const step = clamp(deltaY, -1400, 1400) * 0.00024;
    if (mode === 'room') {
      leaveRoom(step);
      return;
    }

    // Guided 长廊导览态：自由观察后滚轮自然平滑回正并缓存滚轮步进
    dismissCorridorGuide();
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
    handleWheelScroll(e.deltaY * scale);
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

  // Pointer Lock 鼠标移动转视角（与普通鼠标移动严格分离！）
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
      if (exHit && exHit.distance < 7.5 && exHit.object.userData.exhibitId) {
        openObjectDetail(exHit.object);
        return;
      }
      const doorHit = raycastCenter(activeDoorPicks);
      if (doorHit && doorHit.distance < 7.0 && doorHit.object.userData.doorId) {
        openDoorInspect(doorHit.object.userData.doorId);
        return;
      }
      return;
    }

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
    if (mode === 'explore' && exploreCtrl.pointerLocked) return; // Pointer Lock 下由中心准星接管，不混用普通光标 Hover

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
          // 移动端或未锁定指针时可平滑拖动转视角
          exploreCtrl.onMouseMove(dx * 1.25, dy * 1.15);
        }
      }
      pointerState.x = e.clientX;
      pointerState.y = e.clientY;
      return;
    }

    // Guided 长廊：无需按住鼠标即可自由观察视角
    if (e.pointerType === 'mouse' && !transition && !islandExpanded && mode === 'guided' && !recenteringLook && !corridorManualHold) {
      const nx = (e.clientX / Math.max(1, innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, innerHeight)) * 2 - 1;
      corridorTargetYaw = clamp(-nx * 0.40, -0.44, 0.44);
      corridorTargetPitch = clamp(-ny * 0.16, -0.18, 0.18);
    }

    // 普通鼠标 Hover 探测（严格区分普通 Hover 与 Pointer Lock 中心射线）
    if ((mode === 'room' || mode === 'guided' || mode === 'explore') && !transition) {
      const exHit = raycastAt(e.clientX, e.clientY, activeExhibitPicks);
      if (exHit && exHit.distance < 11.5) {
        hoveredDoorId = null;
        canvas.style.cursor = 'pointer';
        interactionMgr.setHover({ kind: 'exhibit', id: exHit.object.userData.exhibitId, object: exHit.object });
        scheduleObjectTag(exHit.object.userData.exhibitId, exHit.object, e.clientX, e.clientY);
        return;
      }
      hideObjectTag(false);

      if (mode === 'guided' || mode === 'explore') {
        const doorHit = raycastAt(e.clientX, e.clientY, activeDoorPicks);
        if (doorHit && doorHit.distance < 12.5 && doorHit.object.userData.doorId) {
          hoveredDoorId = doorHit.object.userData.doorId;
          canvas.style.cursor = 'pointer';
          interactionMgr.setHover({ kind: 'door', id: hoveredDoorId, object: doorHit.object });
          return;
        }
      }
      hoveredDoorId = null;
      interactionMgr.clearHover();
      canvas.style.cursor = 'grab';
    } else if (mode === 'overview') {
      hoveredDoorId = null;
      canvas.style.cursor = 'grab';
    }
  });

  canvas.addEventListener('pointerleave', () => {
    hoveredDoorId = null;
    interactionMgr.clearHover();
    hideObjectTag(false);
  });

  canvas.addEventListener('pointerup', e => {
    const st = pointerState;
    pointerState = null;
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
        // 2.3 实体门两步进入：首次点击进入 INSPECT 展示空间介绍，二次明确点击「进入空间」后穿门入室！
        openDoorInspect(doorHit.object.userData.doorId);
      }
    }
  });

  canvas.addEventListener('pointercancel', () => { pointerState = null; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // 键盘事件：严谨 Esc 优先级 + Explore (WASD / Shift / Space) + Guided 快捷键
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!demoOverlay.hidden) {
        closeDemoExperience(false);
      } else if (!readerOverlay.hidden) {
        closeReader(false);
      } else if (spacesMap.isOpen) {
        spacesMap.close();
      } else if (!roomDrawerEl.hidden) {
        closeRoomDrawer();
      } else if (!objectDetailEl.hidden) {
        closeObjectDetail(false);
      } else if (!doorInspectCard.hidden) {
        closeDoorInspect();
      } else if (!overviewRoomPreview.hidden) {
        hideOverviewPreview();
      } else if (islandExpanded) {
        collapseIsland(true);
      } else if (mode === 'explore' && exploreCtrl.pointerLocked) {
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

    if (mode === 'reading' || isOverlayBlocking3D() || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,textarea')) return;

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

    if (mode === 'explore') {
      if (['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
        exploreCtrl.keys.add(k);
      } else if (e.code === 'Space' || k === ' ') {
        e.preventDefault();
        exploreCtrl.queueJump();
      }
      return;
    }

    if (mode === 'guided' && !transition) {
      if (k === 'w' || k === 'arrowdown' || k === 'pagedown') {
        e.preventDefault();
        handleWheelScroll(240);
      } else if (k === 's' || k === 'arrowup' || k === 'pageup') {
        e.preventDefault();
        handleWheelScroll(-240);
      }
    }
  });

  window.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    exploreCtrl.keys.delete(k);
  });
  window.addEventListener('blur', () => {
    exploreCtrl.clearInput();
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

  $('#exploreStartBtn').onclick = () => {
    exploreCtrl.requestLock();
    syncExploreUI();
  };
  $('#exploreBackGuided').onclick = () => setNavModePreference('guided', true);

  $('#heroPrimaryAction').onclick = () => {
    dismissOverviewGuide();
    if (navMode === 'explore') enterCorridorFromOverview({ enterExploreAfter: true });
    else enterCorridorFromOverview();
  };
  $('#heroSecondaryAction').onclick = () => {
    dismissOverviewGuide();
    openSpacesMap();
  };

  setNavModePreference('guided', false);

  window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    if (mode === 'overview' && !customCameraLock) {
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
    waterUniforms.uTime.value += dt;

    if (customCameraLock) {
      renderer.render(scene, camera);
      requestAnimationFrame(tick);
      return;
    }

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
      }
    }

    skyDome.position.set(pos.x, 0, pos.z);
    if (assetsReady) {
      updateDoors(dt);
      interactionMgr.update(dt);
    }
    if (++frameTick % 8 === 0) updateIslandState();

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
      camera: pos.toArray(),
      fov: camera.fov,
      direction: camera.getWorldDirection(V(0, 0, 0)).toArray(),
      corridorLook: [corridorLookYaw, corridorLookPitch],
      explore: exploreCtrl.getDebugState(),
      spacesOpen: spacesMap.isOpen,
      spacesSelected: spacesMap.selectedId,
      roomDrawerOpen: !roomDrawerEl.hidden,
      doorInspectOpen: !doorInspectCard.hidden,
      overviewPreviewOpen: !overviewRoomPreview.hidden,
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
    jumpToWaypoint,
    openSpacesMap,
    closeSpacesMap: () => spacesMap.close(),
    selectSpacesRoom: rid => spacesMap.selectRoom(rid),
    openRoomDrawer,
    closeRoomDrawer,
    openDoorInspect,
    closeDoorInspect,
    showOverviewPreview,
    hideOverviewPreview,
    setNavMode: (m, applyNow = true) => setNavModePreference(m, applyNow),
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

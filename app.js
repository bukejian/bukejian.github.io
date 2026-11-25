/* rizet ngan. — Spatial Experience 2.1
 * AI Product Manager 个人品牌三维空间运行时
 * 涵盖：建筑剖面全景总览与环绕、防重叠导视牌、全景↔长廊无缝推拉、长廊稳定推进与左键自由观察、
 *       82° 充分展开实体门、真实穿门转场、暖润灵动岛单容器导航、展品平滑聚焦与杂志级阅读器。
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

  const PERIOD = 30;
  const ORIGIN = -0.35;
  const EYE = 1.54;
  const PLAYER_RADIUS = 0.22;
  const zones = DATA.rooms;

  /* ==================== 1. WebGL 渲染器与基础光照 ==================== */
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    $('#fallback').hidden = false;
    $('#loader').classList.add('done');
    $('#fallbackOpenIndex').onclick = () => openReader({ scope: 'all' });
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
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
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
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

  /* ==================== 4. 展品交互元数据映射 ==================== */
  const exhibitMeta = {
    actape: { action: '查看产品', title: 'Actape · 桌面自动化工作流', scope: 'work', itemId: 'actape' },
    snug: { action: '查看产品', title: 'Snug · 个人应用空间工具', scope: 'work', itemId: 'snug' },
    'guided-reading': { action: '体验 Demo', title: '锚点式引导阅读原型', scope: 'lab', itemId: 'guided-reading' },
    'expression-mirror': { action: '体验 Demo', title: '表达结构与节奏练习镜', scope: 'lab', itemId: 'expression-mirror' },
    'workflow-sandbox': { action: '体验 Demo', title: '人机交接边界沙盒', scope: 'lab', itemId: 'workflow-sandbox' },
    'thought-01': { action: '阅读思考', title: '为什么越像聊天机器人越难开口', scope: 'courtyard', itemId: 'thought-01' },
    'thought-02': { action: '阅读思考', title: '应用层产品的真实护城河', scope: 'courtyard', itemId: 'thought-02' },
    'essay-chat-to-workbench': { action: '阅读文章', title: '从“对话框”到“工作台”', scope: 'notes', itemId: 'essay-chat-to-workbench' },
    'note-readwise-breakdown': { action: '产品拆解', title: 'Readwise Reader × AI 阅读流', scope: 'notes', itemId: 'note-readwise-breakdown' },
    'about-me': { action: '查看档案', title: '关于 rizet ngan.', scope: 'about', itemId: 'about-me' },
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
          o.userData.exhibitId = 'snug';
          centerMeshOrigin(o);
        } else if (/OpenSketchbook/i.test(nm)) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf8f3e8 });
          o.userData.exhibitId = 'expression-mirror';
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
          o.userData.exhibitId = 'about-me';
          centerMeshOrigin(o);
        } else if (map) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf6f0e4 });
        } else {
          o.material = new T.MeshLambertMaterial({ color: old?.color || 0x7a6550 });
        }
      });
      bodyGrp.add(directG.scene);
    }

    // 为思考庭院（Garden）石桌增加一张温润可点击的思考手记纸页，支持在三维空间直接发现思考短卡片
    if (roomId === 'courtyard') {
      const noteCard = new T.Mesh(
        new T.BoxGeometry(0.42, 0.025, 0.56),
        new T.MeshLambertMaterial({ color: new T.Color(0xf4ecd8).convertSRGBToLinear() })
      );
      noteCard.position.set(3.68, 0.55, -17.12);
      noteCard.rotation.y = 0.22;
      noteCard.userData.exhibitId = 'thought-01';
      bodyGrp.add(noteCard);

      const urnHit = new T.Mesh(
        new T.CylinderGeometry(0.42, 0.42, 1.2, 12),
        new T.MeshBasicMaterial({ visible: false })
      );
      urnHit.position.set(3.92, 0.65, -14.62);
      urnHit.userData.exhibitId = 'thought-02';
      bodyGrp.add(urnHit);
    }

    // 为 Notes 书架增加柔和拾取热区（点书架即可打开产品拆解与测评）
    if (roomId === 'notes') {
      const shelfHit = new T.Mesh(
        new T.BoxGeometry(0.5, 2.2, 4.4),
        new T.MeshBasicMaterial({ visible: false })
      );
      shelfHit.position.set(-6.6, 2.0, -22.0);
      shelfHit.userData.exhibitId = 'note-readwise-breakdown';
      bodyGrp.add(shelfHit);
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

    assetsReady = true;
    syncSegments(ORIGIN, true);
    applyOverviewCameraInstant();
    $('#loader').classList.add('done');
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
    const portrait = innerWidth < 780;
    if (!portrait && viewOffsetWeight > 0.001) {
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
    const portrait = innerWidth < 780;
    orbit.radius = orbit.targetRadius = portrait ? 52.0 : overviewDesktopRadius();
    orbit.el = orbit.targetEl = portrait ? 0.64 : 0.52;
    pos.copy(getOrbitPos(orbit.az, orbit.el, orbit.radius));
    look.copy(orbitTarget);
    camera.fov = portrait ? 44 : 36;
    applyCameraViewOffset(portrait ? 0 : 1);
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
    if (!applyNow || mode === 'reading') return;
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
    if (mode === 'overview' && !transition) return;
    if (mode === 'reading') closeReader(true);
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
    const portrait = innerWidth < 780;
    orbit.targetRadius = portrait ? 52.0 : overviewDesktopRadius();
    orbit.targetEl = portrait ? 0.64 : 0.52;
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
      toFov: portrait ? 44 : 36,
      fromOffset: viewOffsetWeight,
      toOffset: portrait ? 0 : 1,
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
    if (room && room.station.id === roomId && (mode === 'room' || mode === 'explore')) {
      if (enterExploreAfter === true && mode === 'room') activateExploreInCurrentRoom();
      return;
    }
    if (mode === 'reading') closeReader(true);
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
    if (mode === 'reading') closeReader(true);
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
    const portrait = W < 780;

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

  /* ==================== 10. 房间物件悬停标签 & 展品平滑聚焦 ==================== */
  const objectTagEl = $('#objectTag');
  function showObjectTag(exhibitId, clientX, clientY) {
    const info = exhibitMeta[exhibitId];
    if (!info) return hideObjectTag();
    hoveredExhibit = exhibitId;
    $('#objectTagAction').textContent = info.action;
    $('#objectTagTitle').textContent = info.title;
    objectTagEl.hidden = false;
    objectTagEl.style.left = `${clamp(clientX, 110, innerWidth - 110)}px`;
    objectTagEl.style.top = `${clamp(clientY, 64, innerHeight - 40)}px`;
  }

  function hideObjectTag() {
    hoveredExhibit = null;
    objectTagEl.hidden = true;
  }

  function focusExhibitAndRead(exhibitObj) {
    const id = exhibitObj.userData.exhibitId;
    const info = exhibitMeta[id];
    if (!info) return;
    hideObjectTag();

    // 精准记录点击前的完整观察状态（包括房间、模式与自由观察视角！）
    preReadSnapshot = {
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

    const targetCenter = exhibitObj.getWorldPosition(V(0, 0, 0));
    const focusPos = pos.clone().lerp(targetCenter, 0.34);
    focusPos.y = lerp(pos.y, targetCenter.y, 0.28);

    startTransition({
      duration: 0.42,
      stateDuring: 'ObjectFocus',
      fromPos: pos,
      midPos: pos.clone().lerp(focusPos, 0.55),
      toPos: focusPos,
      fromLook: look,
      toLook: targetCenter,
      fromFov: camera.fov,
      toFov: Math.max(40, camera.fov - 8),
      onDone: () => {
        openReader({ scope: info.scope, itemId: info.itemId });
      },
    });
  }

  /* ==================== 11. 宽适出版物级内容阅读器引擎 ==================== */
  const readerOverlay = $('#readerOverlay');
  const readerSidebar = $('#readerSidebar');
  const readerArticle = $('#readerArticle');
  const readerProgress = $('#readerProgress');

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

  function openReader({ scope = 'all', itemId = null }) {
    if (!preReadSnapshot) {
      preReadSnapshot = {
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
    keys.clear();
    exploreCtrl.clearInput();
    vel.set(0, 0, 0);
    hideObjectTag();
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
      groups.push({ title: 'Work · 产品实践', items: DATA.projects.map(x => ({ id: x.id, title: x.title, meta: x.status })) });
    }
    if (scope === 'all' || scope === 'lab') {
      groups.push({ title: 'Lab · 实验工坊', items: DATA.experiments.map(x => ({ id: x.id, title: x.title, meta: `${x.status} · 可体验` })) });
    }
    if (scope === 'all' || scope === 'notes') {
      groups.push({ title: 'Essays · 观点文章', items: DATA.notes.filter(n => n.group === 'essays').map(x => ({ id: x.id, title: x.title, meta: x.date })) });
      groups.push({ title: 'Product Notes · 拆解与测评', items: DATA.notes.filter(n => n.group === 'product-notes').map(x => ({ id: x.id, title: x.title, meta: x.readTime })) });
      groups.push({ title: 'Research · 研究记录', items: DATA.notes.filter(n => n.group === 'research').map(x => ({ id: x.id, title: x.title, meta: x.date })) });
    }
    if (scope === 'all' || scope === 'courtyard') {
      groups.push({ title: 'Garden · 思考庭院', items: DATA.thoughts.map(x => ({ id: x.id, title: x.question.slice(0, 18) + '…', meta: `${x.tag} · ${x.date}` })) });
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

  function renderReaderItem(id, scope) {
    const item = findItemById(id);
    if (!item) return;
    highlightSidebar(id);
    readerArticle.scrollTop = 0;
    readerProgress.style.width = '0%';

    const inner = document.createElement('div');
    inner.className = 'article-inner';

    if (item.type === 'project') {
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill is-warm">${item.status}</span>
          <span>${item.platform}</span>
          <span>·</span>
          <span>${item.role}</span>
        </div>
        <h2 id="readerTitle" class="article-title">${item.title}</h2>
        <p class="article-lead">${item.subtitle}</p>
        ${item.cover ? `<img class="article-cover" src="${item.cover}" alt="${item.title}">` : ''}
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
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill ${item.status === '进行中' ? 'is-warm' : ''}">${item.status}</span>
          <span>Lab 实验原型</span>
          <span>·</span>
          <span>${item.date}</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">${item.title}</h2>
        <p class="article-lead">${item.subtitle}</p>
        <div class="struct-card"><h4>想验证的问题</h4><p>${item.question}</p></div>
      `;
      if (item.demoId && DEMOS) {
        const demoHost = document.createElement('div');
        inner.append(demoHost);
        DEMOS.mount(item.demoId, demoHost);
      }
      const refCard = document.createElement('div');
      refCard.className = 'struct-card';
      refCard.innerHTML = `<h4>简短复盘</h4><p>${item.reflection}</p>`;
      inner.append(refCard);
      appendItemLinks(inner, item.links);
    } else if (item.type === 'thought') {
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill">Garden · 思考庭院</span>
          <span>精选短观点与开放问题</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">正在思考的问题</h2>
        <p class="article-lead">这里不堆砌资讯流，只保留少数仍在持续推敲的产品判断与开放追问。</p>
      `;
      const stack = document.createElement('div');
      stack.className = 'thought-stack';
      for (const th of DATA.thoughts) {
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
    } else if (item.type === 'product-breakdown') {
      const b = item.breakdown;
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill is-warm">${item.groupLabel}</span>
          <span>${item.date}</span>
          <span>·</span>
          <span>对象：${item.targetProduct}</span>
        </div>
        <h2 id="readerTitle" class="article-title is-zh-heavy">${item.title}</h2>
        <p class="article-lead">${item.summary}</p>
      `;
      const grid = document.createElement('div');
      grid.className = 'struct-grid';
      for (const [k, v] of [
        ['解决的问题', b.problem],
        ['核心场景', b.scenario],
        ['产品逻辑', b.logic],
        ['体验亮点', b.highlights],
        ['存在的问题', b.issues],
        ['改进建议', b.suggestions],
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
        ['真实体验', r.experience],
        ['使用时间', r.duration],
        ['适用人群', r.audience],
        ['优点', r.pros],
        ['不足与局限', r.cons],
        ['个人结论', r.verdict],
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
      for (const blk of item.blocks) {
        if (blk.type === 'h3') {
          const h3 = document.createElement('h3');
          h3.className = 'article-h3';
          h3.textContent = blk.text;
          inner.append(h3);
        } else if (blk.type === 'quote') {
          const q = document.createElement('blockquote');
          q.className = 'article-quote';
          q.textContent = blk.text;
          inner.append(q);
        } else {
          const pEl = document.createElement('p');
          pEl.className = 'article-p';
          pEl.textContent = blk.text;
          inner.append(pEl);
        }
      }
    } else if (item.type === 'about') {
      inner.innerHTML = `
        <div class="article-meta-row">
          <span class="article-pill">${item.role}</span>
        </div>
        <h2 id="readerTitle" class="article-title">${item.title}</h2>
        <p class="article-lead">${item.lead}</p>
        <h3 class="article-h3">为什么专注 AI 产品</h3>
        <p class="article-p">${item.whyAI}</p>
      `;
      const focusGrid = document.createElement('div');
      focusGrid.className = 'struct-grid';
      for (const f of item.focusAreas) {
        const c = document.createElement('div');
        c.className = 'struct-card';
        c.innerHTML = `<h4>${f.title}</h4><p>${f.desc}</p>`;
        focusGrid.append(c);
      }
      inner.append(focusGrid);

      const jTitle = document.createElement('h3');
      jTitle.className = 'article-h3';
      jTitle.textContent = '从过往实践形成的产品判断';
      inner.append(jTitle);
      for (const j of item.judgments) {
        const pEl = document.createElement('p');
        pEl.className = 'article-p';
        pEl.textContent = `· ${j}`;
        inner.append(pEl);
      }

      const nTitle = document.createElement('h3');
      nTitle.className = 'article-h3';
      nTitle.textContent = '当前正在做的事';
      inner.append(nTitle);
      for (const n of item.nowDoing) {
        const pEl = document.createElement('p');
        pEl.className = 'article-p';
        pEl.textContent = `· ${n}`;
        inner.append(pEl);
      }

      const mTitle = document.createElement('h3');
      mTitle.className = 'article-h3';
      mTitle.textContent = '个人成长切片';
      inner.append(mTitle);
      const mGrid = document.createElement('div');
      mGrid.className = 'struct-grid';
      for (const m of item.milestones) {
        const c = document.createElement('div');
        c.className = 'struct-card';
        c.innerHTML = `<h4>${m.period}</h4><p>${m.text}</p>`;
        mGrid.append(c);
      }
      inner.append(mGrid);

      const actions = document.createElement('div');
      actions.className = 'article-actions';
      for (const ct of item.contacts) {
        const a = document.createElement('a');
        a.className = 'article-link-btn is-secondary';
        a.href = ct.href;
        a.target = ct.href.startsWith('http') ? '_blank' : '_self';
        a.rel = 'noopener';
        a.textContent = `${ct.label} · ${ct.note}`;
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
    parent.append(row);
  }

  function closeReader(instant = false) {
    if (readerOverlay.hidden) return;
    readerOverlay.hidden = true;
    document.body.classList.remove('reader-open');
    const snap = preReadSnapshot;
    preReadSnapshot = null;
    if (!snap) {
      setModeUI('guided');
      return;
    }

    setModeUI(snap.mode, snap.room?.station || null);
    room = snap.room;
    corridorLookYaw = corridorTargetYaw = snap.corridorLookYaw;
    corridorLookPitch = corridorTargetPitch = snap.corridorLookPitch;
    exploreCtrl.clearInput();

    if (instant || pos.distanceTo(snap.pos) < 0.04) {
      pos.copy(snap.pos);
      look.copy(snap.look);
      camera.fov = snap.fov;
      applyCameraViewOffset(snap.offset ?? (snap.mode === 'overview' && innerWidth >= 780 ? 1 : 0));
      camera.updateProjectionMatrix();
      camera.lookAt(look);
      camState = snap.camState || camState;
    } else {
      // 平滑精准还原回点击展品之前的原位置与自由观察视角（不触发空间转场！）
      startTransition({
        duration: 0.44,
        stateDuring: 'ObjectFocus',
        fromPos: pos,
        midPos: pos.clone().lerp(snap.pos, 0.5),
        toPos: snap.pos,
        fromLook: look,
        toLook: snap.look,
        fromFov: camera.fov,
        toFov: snap.fov,
        fromOffset: viewOffsetWeight,
        toOffset: snap.offset ?? 0,
        onDone: () => {
          camState = snap.camState || (snap.mode === 'explore' ? 'ExploreRoom' : snap.mode === 'room' ? 'GuidedRoom' : 'GuidedCorridor');
        },
      });
    }
    canvas.focus({ preventScroll: true });
  }

  /* ==================== 12. 滚轮、鼠标、触摸与键盘事件（严格解耦与状态保护） ==================== */
  let overviewScrollAccum = 0;

  function handleWheelScroll(deltaY) {
    if (mode === 'reading') return;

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
    if (mode === 'reading') return;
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
    if (mode === 'reading') return;

    if (pointerState) {
      const dx = e.clientX - pointerState.x;
      const dy = e.clientY - pointerState.y;
      const dist = Math.hypot(e.clientX - pointerState.ox, e.clientY - pointerState.oy);
      if (dist > 6) pointerState.dragged = true;

      if (pointerState.dragged) {
        if (transition && mode === 'overview') cancelTransition();
        hideObjectTag();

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

    // 悬停探测：精准反馈光标与物件微标签
    if ((mode === 'room' || mode === 'explore') && !transition) {
      const hit = raycastAt(e.clientX, e.clientY, activeExhibitPicks);
      if (hit && hit.distance < 10.5) {
        canvas.style.cursor = 'pointer';
        showObjectTag(hit.object.userData.exhibitId, e.clientX, e.clientY);
      } else {
        canvas.style.cursor = 'grab';
        hideObjectTag();
      }
    } else if (mode === 'guided') {
      const hit = raycastAt(e.clientX, e.clientY, activeDoorPicks);
      canvas.style.cursor = hit && hit.distance < 12 ? 'pointer' : 'grab';
    } else if (mode === 'overview') {
      canvas.style.cursor = 'grab';
    }
  });

  canvas.addEventListener('pointerleave', () => { lastMouseExplore = null; });

  canvas.addEventListener('pointerup', e => {
    const st = pointerState;
    pointerState = null;
    if (!st || st.dragged || st.button !== 0 || mode === 'reading' || transition) return;

    if (mode === 'guided') {
      const doorHit = raycastAt(e.clientX, e.clientY, activeDoorPicks);
      if (doorHit && doorHit.distance < 14 && doorHit.object.userData.doorId) {
        enterRoom(doorHit.object.userData.doorId);
      }
    } else if (mode === 'room' || mode === 'explore') {
      const exHit = raycastAt(e.clientX, e.clientY, activeExhibitPicks);
      if (exHit && exHit.distance < 12) {
        focusExhibitAndRead(exHit.object);
      }
    }
  });

  canvas.addEventListener('pointercancel', () => { pointerState = null; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // 键盘事件：严格遵循 Esc 4 层退出优先级 + F 切换 Guided/Explore + WASD 仅驱动 Explore 房间内第三人称漫游
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      // Esc 退出优先级：1. 完整阅读器 → 2. 物件信息/WallLift/灵动岛 → 3. Explore 回 Guided / 房间返回长廊
      if (mode === 'reading') {
        closeReader(false);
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

    if (mode === 'reading' || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,textarea')) return;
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
      const portrait = innerWidth < 780;
      orbit.targetRadius = portrait ? 52.0 : overviewDesktopRadius();
      orbit.targetEl = portrait ? 0.64 : 0.52;
      camera.fov = portrait ? 44 : 36;
      applyCameraViewOffset(portrait ? 0 : 1);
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

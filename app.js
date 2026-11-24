/* rizet ngan. — The Illustrated Design House · 高保真沉浸式 WebGL 运行时 */
(() => {
  'use strict';

  const T = THREE;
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

  // 五个核心主题空间站点（严格保留原有稳定空间坐标体系）
  const zones = [
    { id: 'lab', label: 'Lab', zh: '设计实验室', z: -4, side: -1 },
    { id: 'work', label: 'Work', zh: '项目展馆', z: -10, side: -1 },
    { id: 'courtyard', label: 'Garden', zh: '建筑庭院', z: -16, side: 1 },
    { id: 'notes', label: 'Notes', zh: '研究藏书室', z: -22, side: -1 },
    { id: 'about', label: 'About', zh: '个人档案馆', z: -28, side: -1 },
  ];

  // 高端独立设计师作品集内容档案
  const contents = {
    lab: {
      kicker: '01 · LIVING STUDIO',
      title: 'Lab — 设计实验室',
      lead: 'AI 产品设计、交互原型与个人研究工作台。',
      paragraphs: [
        '这里是日常构思、验证与实验的地方。桌面上的每一件工具与屏幕都在推进具体产品从概念走向真实可用。',
        '你可以直接点击工作台上的笔记本电脑查看 Actape，或点击立式原型机查看 Snug；也可使用 WASD 与鼠标在工作室内自由走动观察。',
      ],
      meta: ['方向：AI 产品设计 / 交互系统', '代表实验：Actape · Snug'],
    },
    actape: {
      kicker: 'SELECTED WORK · 01',
      title: 'Actape',
      lead: '面向效率与复杂任务编排的桌面自动化工作流产品。',
      image: 'assets/actape-windows-preview.png',
      paragraphs: [
        'Actape 将多步骤桌面操作抽象为清晰、可编排、可复用的可视化宏与自动化节点，让创作者与工程师能够以极低认知成本构建个人自动化流水线。',
        '设计重点在于把高密度逻辑参数收敛进克制、安静且具备清晰视觉层级的桌面工作界面中。',
      ],
      meta: ['平台：Windows Desktop', '角色：独立产品设计与前端交互架构'],
    },
    snug: {
      kicker: 'SELECTED WORK · 02',
      title: 'Snug',
      lead: '克制而贴合直觉的个人应用管理与日常数字空间工具。',
      image: 'assets/snug-phone-running.png',
      paragraphs: [
        'Snug 聚焦于高频轻量使用场景，通过温和的卡片层级、清晰的运行状态反馈与极简信息架构，减少数字工具带来的视觉噪音与打扰。',
        '从移动端手持比例到微交互节奏，均强调顺手、直接与安静的长期陪伴感。',
      ],
      meta: ['平台：Mobile / Cross-Platform', '角色：产品体验与视觉系统设计'],
    },
    work: {
      kicker: '02 · EXHIBITION GALLERY',
      title: 'Work — 项目展馆',
      lead: '以独立策展方式呈现的代表性产品与设计实践。',
      paragraphs: [
        '展馆精选已完成并持续迭代的核心产品作品，包括桌面工作流工具 Actape 与个人数字空间产品 Snug。',
        '点击展墙上的对应作品装裱画框，即可阅读完整项目背景、设计思考与真实界面预览。',
      ],
      meta: ['收录作品：Actape · Snug', '呈现形式：策展空间 + 项目档案'],
    },
    courtyard: {
      kicker: '03 · ARCHITECTURAL COURTYARD',
      title: 'Garden — 建筑庭院',
      lead: '地中海自然光、老橄榄树与静谧水景构成的空间呼吸。',
      paragraphs: [
        '庭院是整座虚拟设计事务所的光影源头。午后斜阳穿过苍劲的老橄榄树冠与厚重石拱，在洞石地面上绘出细腻的斑驳光影。',
        '水池倒映着远方手绘群山与天光，为密集的产品思考提供一处安静停驻的视觉留白。',
      ],
      meta: ['主题：自然光影 / 建筑尺度 / 空间节奏'],
    },
    notes: {
      kicker: '04 · RESEARCH LIBRARY',
      title: 'Notes — 研究藏书室',
      lead: '关于形式、交互系统、AI 工具美学与独立实践的研究记录。',
      paragraphs: [
        '01 / 光线与界面层级：优秀的空间与优秀的软件一样，依靠明暗对比、留白与比例而非边框来组织信息。',
        '02 / 克制的交互反馈：动画应当像实体门轴的阻尼一样自然，服务于空间连续性，而不是打断注意力。',
        '03 / 工具的温度：让 AI 与自动化工具拥有如纸张、木材和石膏般的温润可信质感。',
      ],
      meta: ['领域：产品方法论 / 设计系统 / 空间交互'],
    },
    about: {
      kicker: '05 · PERSONAL ARCHIVE',
      title: 'About — rizet ngan.',
      lead: '独立产品设计师与创造者，专注 AI 产品设计、交互体验与跨媒介视觉表达。',
      paragraphs: [
        'rizet ngan. 是一座持续生长的虚拟设计事务所（The Illustrated Design House），将建筑绘画的静谧审美与真实可交互的数字产品结合在一起。',
        '我相信好的设计应当安静、克制、经得起反复观看，同时在每一次真实使用中带来清晰而愉悦的秩序感。',
      ],
      meta: ['品牌：rizet ngan.', '专注：AI 产品设计 · 独立作品研发 · 视觉艺术方向'],
    },
  };

  // === 1. 初始化 WebGL 渲染器与场景（严格 1:1 忠实还原 Cycles AgX 烘焙光影） ===
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    $('#fallback').hidden = false;
    $('#loader').classList.add('done');
    throw err;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.NoToneMapping; // Cycles 已使用 AgX 色彩管理，避免二次压灰
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = false;

  const scene = new T.Scene();
  const fogColor = new T.Color(0xdfd3be).convertSRGBToLinear();
  scene.background = fogColor;
  scene.fog = new T.Fog(fogColor, 26, 92);

  const camera = new T.PerspectiveCamera(44, innerWidth / innerHeight, 0.05, 220);

  // 柔和精准动态辅助光照（服务于实体门、透明手绘植物与动态材质，绝不破坏烘焙光影）
  const sunLight = new T.DirectionalLight(0xffebd0, 0.92);
  sunLight.position.set(22, 18, 10);
  const hemiLight = new T.HemisphereLight(0xf6f0e4, 0x8b7964, 0.88);
  const fillLight = new T.DirectionalLight(0xd9e6f4, 0.28);
  fillLight.position.set(-16, 12, -10);
  scene.add(sunLight, hemiLight, fillLight);

  // === 2. 360° 手绘地中海油画天空穹顶（永无边界纸板与穿帮） ===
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

  const skyDome = new T.Mesh(
    new T.SphereGeometry(118, 48, 28),
    new T.MeshBasicMaterial({ color: 0xe6dac4, side: T.BackSide, fog: false, depthWrite: false })
  );
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // === 3. 动态镜面水池材质（映照地中海天空与微漾光波） ===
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
        // 细腻水平拉伸微涟漪，宛如静谧地中海镜面水池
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

  // === 4. GLB 资产加载器与 30m 无限长廊池架构 ===
  const gltfLoader = new T.GLTFLoader();
  const loadGLB = url => new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

  async function tryFetchJson(url) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) return null;
      return await r.json();
    } catch {
      return null;
    }
  }

  // 加载一个烘焙房间（支持 Lab 以及后续无缝接入 Work / Garden / Notes / About）
  async function loadBakedRoom(roomId) {
    const manifest = await tryFetchJson(`scenes/${roomId}/manifest.json`);
    if (!manifest) return null;
    const grp = new T.Group();
    grp.name = `BakedRoom_${roomId}`;
    const roofGrp = new T.Group();
    roofGrp.name = `BakedRoomRoof_${roomId}`;

    for (const [key, entry] of Object.entries(manifest.groups || {})) {
      const [g, tex] = await Promise.all([
        loadGLB(`scenes/${roomId}/${entry.file}`),
        loadTex(`scenes/${roomId}/${entry.texture}`, false),
      ]);
      const mat = new T.MeshBasicMaterial({ map: tex });
      g.scene.traverse(o => {
        if (o.isMesh) o.material = mat;
      });
      if (key === 'roof') roofGrp.add(g.scene);
      else grp.add(g.scene);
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
        // 透明手绘植物叶片（龟背竹、常春藤、橄榄叶、薰衣草、藤蔓）
        if (/Gobo/i.test(nm)) {
          o.visible = false;
        } else if (/MonsteraLeaf|Olive|ShelfIvy|Foliage|PlantLeaf|Vine|Lav/i.test(nm)) {
          o.material = new T.MeshLambertMaterial({
            map,
            alphaTest: 0.36,
            transparent: false,
            side: T.DoubleSide,
            color: 0xffffff,
          });
        } else if (/SCREEN__actape/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.id = 'actape';
          centerMeshOrigin(o);
        } else if (/SCREEN__snug/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.id = 'snug';
          centerMeshOrigin(o);
        } else if (/Exhibit__actape/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.id = 'actape';
          centerMeshOrigin(o);
        } else if (/Exhibit__snug/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.id = 'snug';
          centerMeshOrigin(o);
        } else if (/Exhibit__notes/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.id = 'notes';
          centerMeshOrigin(o);
        } else if (/Exhibit__about/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.id = 'about';
          centerMeshOrigin(o);
        } else if (map) {
          // 墙面建筑图纸、油画小稿、速写本：以柔和暖光响应融入烘焙光影
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf6f0e4 });
        } else {
          o.material = new T.MeshLambertMaterial({ color: old?.color || 0x7a6550 });
        }
      });
      grp.add(directG.scene);
    }

    return { group: grp, roof: roofGrp, manifest };
  }

  function centerMeshOrigin(meshObj) {
    meshObj.updateMatrixWorld(true);
    const geo = meshObj.geometry.clone();
    geo.computeBoundingBox();
    const c = geo.boundingBox.getCenter(new T.Vector3());
    geo.translate(-c.x, -c.y, -c.z);
    meshObj.geometry = geo;
    meshObj.position.add(c.clone().multiply(meshObj.scale).applyQuaternion(meshObj.quaternion));
  }

  // 优雅的过渡室壳体（仅在其余房间尚未运行阶段 5 烘焙前兜底，避免从门缝看到空洞）
  function makeFallbackShell(zone) {
    const g = new T.Group();
    const pal = { work: 0xe8dcc8, notes: 0xd4d9d0, about: 0xdfd0be }[zone.id] || 0xe7dcc9;
    const wallMat = new T.MeshLambertMaterial({ color: new T.Color(pal).convertSRGBToLinear() });
    const floorMat = new T.MeshLambertMaterial({ color: new T.Color(0xd5c4a6).convertSRGBToLinear() });
    const mk = (w, h, d, x, y, z, m) => {
      const o = new T.Mesh(new T.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z);
      g.add(o);
    };
    mk(4.9, 0.04, 5.9, -4.75, -0.02, zone.z, floorMat);
    mk(0.24, 3.65, 5.9, -7.15, 1.82, zone.z, wallMat);
    mk(4.9, 3.65, 0.2, -4.75, 1.82, zone.z - 2.92, wallMat);
    mk(4.9, 3.65, 0.2, -4.75, 1.82, zone.z + 2.92, wallMat);
    mk(4.9, 0.14, 5.9, -4.75, 3.66, zone.z, wallMat);
    return g;
  }

  // === 5. 碰撞包围盒数据（精确匹配建筑墙体与核心家具，保证自由漫游顺滑不穿模） ===
  const solid = [];
  // 西侧墙垛（在 4 个门洞间留出净宽 1.9m 通道）
  for (const z of [-4, -10, -22, -28]) {
    solid.push({ minX: -2.42, maxX: -1.98, minZ: z - 3.0, maxZ: z - 0.96 });
    solid.push({ minX: -2.42, maxX: -1.98, minZ: z + 0.96, maxZ: z + 3.0 });
    // 房间外围三面墙
    solid.push({ minX: -7.35, maxX: -7.02, minZ: z - 3.0, maxZ: z + 3.0 });
    solid.push({ minX: -7.25, maxX: -2.20, minZ: z - 3.02, maxZ: z - 2.80 });
    solid.push({ minX: -7.25, maxX: -2.20, minZ: z + 2.80, maxZ: z + 3.02 });
  }
  // Garden 对应西侧实墙
  solid.push({ minX: -2.42, maxX: -1.98, minZ: -19.0, maxZ: -13.0 });
  // 东侧矮石护墙与拱柱（仅 Garden z=-16 处敞开可步入庭院！）
  for (const z of [-4, -10, -22, -28]) {
    solid.push({ minX: 1.98, maxX: 2.50, minZ: z - 3.0, maxZ: z + 3.0 });
  }
  solid.push({ minX: 1.98, maxX: 2.50, minZ: -19.0, maxZ: -17.6 });
  solid.push({ minX: 1.98, maxX: 2.50, minZ: -14.4, maxZ: -13.0 });
  // Lab 中央大工作台碰撞
  solid.push({ minX: -5.52, maxX: -4.25, minZ: -5.32, maxZ: -2.52 });
  // 庭院镜面水池护边界
  solid.push({ minX: 4.45, maxX: 9.35, minZ: -22.5, maxZ: -8.5 });

  // 空间池与远景视觉延伸段
  const pool = [];
  const distantSegments = [];
  let activeIndex = null;
  let activePicks = [];
  let recycles = 0;
  let assetsReady = false;
  const roomManifests = {};

  function periodIndex(z) {
    return Math.floor((-1 - z) / PERIOD);
  }
  function mod(x, n) {
    return ((x % n) + n) % n;
  }
  function localZ(z) {
    return -1 - mod(-1 - z, PERIOD);
  }
  function nearestWorldZ(z, ref) {
    return z + PERIOD * Math.round((ref - z) / PERIOD);
  }
  function nearestZone(z) {
    // 稍微前视 2.2m，使走近入口和每个房间前即高亮正前方即将到达的空间
    const ref = z - 2.2;
    return zones.reduce((a, b) =>
      Math.abs(nearestWorldZ(b.z, ref) - ref) < Math.abs(nearestWorldZ(a.z, ref) - ref) ? b : a
    );
  }

  function rebuildPicks() {
    activePicks = [];
    for (const seg of pool) {
      seg.root.traverse(o => {
        if (o.userData.id) activePicks.push(o);
      });
    }
  }

  function syncSegments(z) {
    if (!pool.length) return;
    const idx = periodIndex(z);
    if (idx !== activeIndex) {
      const need = [idx - 1, idx, idx + 1];
      for (const i of need) {
        if (pool.some(a => a.index === i)) continue;
        const slot = pool.find(a => !need.includes(a.index));
        slot.index = i;
        slot.group.position.z = -i * PERIOD;
        for (const d of slot.doors) {
          d.userData.angle = 0;
          d.rotation.y = d.userData.baseYaw;
        }
        recycles++;
      }
      activeIndex = idx;
      rebuildPicks();
    }
    const zs = pool.map(a => a.group.position.z);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const farZs = [minZ - PERIOD, minZ - PERIOD * 2, maxZ + PERIOD, maxZ + PERIOD * 2];
    for (let i = 0; i < distantSegments.length; i++) {
      distantSegments[i].position.z = farZs[i];
      distantSegments[i].visible = true;
    }
    for (const seg of pool) seg.group.updateMatrixWorld(true);
  }

  function visibleRoots() {
    return pool.map(a => a.root);
  }

  // === 6. 构建主场景资产（长廊 + 庭院 + 五扇精雕拱形实体门 + 所有已烘焙房间） ===
  async function bootAssets() {
    const [skyTex, corManifest] = await Promise.all([
      loadTex('assets/sky/mediterranean-sky-dome.jpg', true),
      tryFetchJson('scenes/corridor/manifest.json'),
    ]);
    skyDome.material.map = skyTex;
    skyDome.material.color.setHex(0xffffff);
    skyDome.material.needsUpdate = true;

    const unitTemplate = new T.Group();
    const distantTemplate = new T.Group();

    // 加载长廊 4 组 2K 烘焙几何
    if (corManifest) {
      const entries = await Promise.all(
        Object.entries(corManifest.groups).map(async ([key, e]) => {
          const [g, tex] = await Promise.all([
            loadGLB(`scenes/corridor/${e.file}`),
            loadTex(`scenes/corridor/${e.texture}`, false),
          ]);
          const mat = new T.MeshBasicMaterial({ map: tex });
          g.scene.traverse(o => {
            if (o.isMesh) o.material = mat;
          });
          return [key, g.scene];
        })
      );
      for (const [key, grp] of entries) {
        unitTemplate.add(grp);
        distantTemplate.add(grp.clone(true));
      }

      // 加载独立透明手绘植物
      const folG = await loadGLB(`scenes/corridor/${corManifest.foliage}`);
      folG.scene.traverse(o => {
        if (!o.isMesh) return;
        const map = o.material?.map || null;
        if (map) {
          map.encoding = T.sRGBEncoding;
          map.anisotropy = maxAniso;
        }
        o.material = new T.MeshLambertMaterial({
          map,
          alphaTest: 0.36,
          transparent: false,
          side: T.DoubleSide,
          color: 0xffffff,
        });
      });
      unitTemplate.add(folG.scene);
      distantTemplate.add(folG.scene.clone(true));

      // 加载动态镜面水池
      const waterG = await loadGLB(`scenes/corridor/${corManifest.water}`);
      waterG.scene.traverse(o => {
        if (o.isMesh) o.material = waterMat;
      });
      unitTemplate.add(waterG.scene);
      distantTemplate.add(waterG.scene.clone(true));
    }

    // 加载已烘焙的主题房间（Lab 必选；其余 4 间在阶段 5 烘焙后自动无缝挂载！）
    const roomIds = ['lab', 'work', 'courtyard', 'notes', 'about'];
    const loadedRooms = await Promise.all(roomIds.map(id => loadBakedRoom(id)));
    for (let i = 0; i < roomIds.length; i++) {
      const id = roomIds[i];
      const res = loadedRooms[i];
      if (res) {
        unitTemplate.add(res.group, res.roof);
        roomManifests[id] = res.manifest;
      } else if (id !== 'courtyard') {
        const zObj = zones.find(z => z.id === id);
        unitTemplate.add(makeFallbackShell(zObj));
      }
    }

    // 加载五扇精雕拱形实体艺术门模板
    const doorTemplates = {};
    await Promise.all(
      zones.map(async z => {
        const g = await loadGLB(`scenes/doors/door_${z.id}.glb`);
        g.scene.traverse(o => {
          if (!o.isMesh) return;
          const nm = o.name || '';
          const old = o.material;
          const map = old?.map || null;
          if (map) {
            map.encoding = T.sRGBEncoding;
            map.anisotropy = maxAniso;
          }
          if (/DoorArtFront|DoorArtBack/i.test(nm)) {
            // 门面原画清晰饱和并微微承接空间环境暖光
            o.material = new T.MeshLambertMaterial({
              map,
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
            o.material = new T.MeshLambertMaterial({
              map,
              color: new T.Color(0x523420).convertSRGBToLinear(),
            });
          }
          o.userData.id = z.id;
          o.userData.doorLeaf = true;
        });
        doorTemplates[z.id] = g.scene;
      })
    );

    // 实例化 3 个循环核心段 + 4 个远景延展段
    for (let i = 0; i < 3; i++) {
      const group = new T.Group();
      const root = unitTemplate.clone(true);
      const doors = [];

      for (const z of zones) {
        const pivot = new T.Group();
        const isWest = z.side < 0;
        // 统一合页装在远端 (z - 0.95)，关门时门扇沿 +Z 严丝合缝嵌在圆拱门套内 (baseYaw = -PI/2)
        // 西门向长廊内侧优雅半展 44° (openSign = +1)，正向带标题艺术画迎面面向走近访客，宛如效果图 3！
        // 进入房间时门扇向长廊外贴墙收平 (stowSign = +1, 90°)，彻底不出现在室内任何视角边缘！
        if (isWest) {
          pivot.position.set(-2.06, 0.005, z.z - 0.95);
          pivot.userData = {
            door: true,
            doorId: z.id,
            side: -1,
            stationZ: z.z,
            baseYaw: -Math.PI * 0.5,
            openSign: 1,
            stowSign: 1,
            angle: 0,
          };
        } else {
          // Garden 东门：合页在远端 (z - 0.95)，向长廊内侧优雅半展迎客 (openSign = -1)
          pivot.position.set(2.06, 0.005, z.z - 0.95);
          pivot.userData = {
            door: true,
            doorId: z.id,
            side: 1,
            stationZ: z.z,
            baseYaw: -Math.PI * 0.5,
            openSign: -1,
            stowSign: -1,
            angle: 0,
          };
        }
        pivot.rotation.y = pivot.userData.baseYaw;
        const leaf = doorTemplates[z.id].clone(true);
        pivot.add(leaf);
        root.add(pivot);
        doors.push(pivot);

        // 门洞隐藏拾取框（点击敞开的门洞也能顺畅进入对应房间）
        const hitBox = new T.Mesh(
          new T.BoxGeometry(0.14, 2.8, 1.9),
          new T.MeshBasicMaterial({ visible: false })
        );
        hitBox.position.set(isWest ? -2.22 : 2.22, 1.45, z.z);
        hitBox.userData = { id: z.id, portal: true };
        root.add(hitBox);
      }

      group.add(root);
      scene.add(group);
      pool.push({ group, root, doors, index: null });
    }

    for (let i = 0; i < 4; i++) {
      const farSeg = distantTemplate.clone(true);
      farSeg.visible = false;
      scene.add(farSeg);
      distantSegments.push(farSeg);
    }

    assetsReady = true;
    syncSegments(ORIGIN);
    $('#loader').classList.add('done');
  }

  // === 7. 导航与空间状态机（完全保留并精化所有核心交互体验） ===
  let mode = 'overview'; // overview | guided | room | free | reading
  let p = 0;
  let targetP = 0;
  let pose = V(0, 0, ORIGIN);
  let yaw = 0;
  let pitch = 0;
  let vel = V(0, 0, 0);
  const keys = new Set();
  let readReturn = null;
  let hover = null;
  let pointer = null;
  const look = V(0, 1.54, -14);
  const pos = camera.position;
  const desired = V(0, 0, 0);
  const desiredLook = V(0, 0, 0);
  const ray = new T.Raycaster();
  const pointerNDC = new T.Vector2();

  let lockDenied = false;
  let interacted = false;
  let room = null;
  let roomReturn = null;
  let navEpoch = 0;
  let navTimer = 0;
  let navBusy = false;
  let mapOpen = false;
  let collapseTimer = 0;
  let roomExitPending = false;
  let roomExitDelta = 0;

  const curve = { getPointAt: t => V(0, EYE, ORIGIN - PERIOD * t) };
  const progressFor = z => (ORIGIN - z) / PERIOD;
  const zoneFor = () => {
    if ((mode === 'room' || (mode === 'reading' && readReturn?.mode === 'room')) && room) {
      return room.station;
    }
    return nearestZone(mode === 'free' ? pose.z : curve.getPointAt(p).z);
  };

  const dock = $('#dock');
  const panel = $('#map');
  const veil = $('#veil');
  const cue = $('#doorCue');
  const cueTitle = $('#doorCueTitle');
  let cueStation = null;

  // 渲染极简顶栏导航 + 底部静音导览 + 悬浮展开平面卡片
  for (const z of zones) {
    const topBtn = document.createElement('button');
    topBtn.type = 'button';
    topBtn.dataset.zone = z.id;
    topBtn.textContent = z.label;
    topBtn.onclick = () => { enterRoom(z.id); canvas.focus({ preventScroll: true }); };
    $('#topNav').append(topBtn);

    const qBtn = document.createElement('button');
    qBtn.type = 'button';
    qBtn.className = 'quiet';
    qBtn.dataset.zone = z.id;
    qBtn.textContent = z.label;
    qBtn.onclick = () => { enterRoom(z.id); canvas.focus({ preventScroll: true }); };
    $('#quiet').append(qBtn);

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'preview-room';
    card.dataset.zone = z.id;
    card.innerHTML = `<img src="assets/doors/${z.id}.jpg" alt="${z.label} ${z.zh}" loading="lazy"><span>${z.label}</span><small>${z.zh}</small>`;
    card.onclick = () => { enterRoom(z.id); canvas.focus({ preventScroll: true }); };
    $('#plan').append(card);
  }

  function markActiveZone() {
    const z = zoneFor();
    document.querySelectorAll('[data-zone]').forEach(el => {
      const act = el.dataset.zone === z.id;
      el.classList.toggle('active', act);
      if (el.tagName === 'BUTTON') {
        if (act) el.setAttribute('aria-current', 'location');
        else el.removeAttribute('aria-current');
      }
    });
  }

  function updateHint() {
    const locked = document.pointerLockElement === canvas;
    let text = '';
    if (locked) text = 'Esc 释放视角 · WASD 自由漫游';
    else if (mode === 'free') text = lockDenied ? '拖动转视角 · WASD 漫游' : 'WASD 漫游 · 点击空地锁定视角';
    else if (mode === 'room') text = 'WASD 自由探索 · 滚轮返回长廊';
    else if (!interacted) text = '滚动穿行长廊 · WASD 自由漫游';
    $('#hint').textContent = text;
    $('#statusHint').hidden = !text;
  }

  function releaseLook() {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }

  function toggleMap(open, focus = false) {
    clearTimeout(collapseTimer);
    mapOpen = open;
    dock.classList.toggle('expanded', open);
    panel.inert = !open;
    panel.setAttribute('aria-hidden', String(!open));
    $('#mapBtn').setAttribute('aria-expanded', String(open));
    if (focus) {
      if (open) panel.querySelector('button')?.focus();
      else canvas.focus({ preventScroll: true });
    }
  }

  dock.addEventListener('pointerenter', e => {
    if (e.pointerType === 'mouse' && innerWidth > 720 && !document.pointerLockElement) toggleMap(true);
  });
  dock.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse') {
      collapseTimer = setTimeout(() => {
        if (!dock.contains(document.activeElement)) toggleMap(false);
      }, 140);
    }
  });

  function switchMode(m) {
    mode = m;
    hover = null;
    canvas.style.cursor = 'default';
    document.body.dataset.mode = m;
    if (m !== 'room') delete document.body.dataset.room;
    $('#intro').classList.toggle('gone', m !== 'overview');
    $('#roomActions').hidden = m !== 'room';
    if (m !== 'free') releaseLook();
    keys.clear();
    vel.set(0, 0, 0);
    updateHint();
  }

  function cancelJump() {
    navEpoch++;
    clearTimeout(navTimer);
    navBusy = false;
    roomExitPending = false;
    roomExitDelta = 0;
    veil.classList.remove('visible');
  }

  function jump(action) {
    cancelJump();
    const token = navEpoch;
    navBusy = true;
    veil.classList.add('visible');
    const go = () => {
      if (token !== navEpoch) return;
      action();
      navBusy = false;
      veil.classList.remove('visible');
    };
    if (reduced) go();
    else navTimer = setTimeout(go, 190);
  }

  function guidedAt(t) {
    p = targetP = t;
    syncSegments(curve.getPointAt(t).z);
    pos.copy(curve.getPointAt(t));
    look.copy(pos).add(V(0, 0, -1));
    camera.lookAt(look);
    camera.fov = innerWidth < 720 ? 58 : 44;
    camera.updateProjectionMatrix();
  }

  function enter() {
    if (mode !== 'overview') return;
    interacted = true;
    p = targetP = 0;
    switchMode('guided');
    guidedAt(0);
  }

  // 每个主题空间专属的艺术构图观察视角（优先读取该房间 manifest.camera，保证与效果图一致！）
  function roomPose(station, z) {
    const portrait = innerWidth < 720;
    const custom = roomManifests[station.id]?.camera;
    const dz = z - station.z;
    if (custom && !portrait) {
      return {
        position: V(custom.position[0], custom.position[1], custom.position[2] + dz),
        target: V(custom.target[0], custom.target[1], custom.target[2] + dz),
        fov: custom.fov || 56,
      };
    }
    if (station.id === 'lab') {
      return {
        position: V(portrait ? -2.05 : -2.35, 1.44, z + 0.32),
        target: V(-6.30, 1.24, z - 0.18),
        fov: portrait ? 70 : 58,
      };
    }
    if (station.id === 'courtyard') {
      return {
        position: V(portrait ? 1.85 : 2.35, 1.58, z + 0.40),
        target: V(8.8, 1.42, z - 0.6),
        fov: portrait ? 68 : 54,
      };
    }
    return {
      position: V(portrait ? -1.95 : -2.42, 1.56, z + 0.25),
      target: V(-6.5, 1.44, z),
      fov: portrait ? 68 : 54,
    };
  }

  function enterRoom(id) {
    const station = zones.find(x => x.id === id);
    if (!station) return;
    if (mode === 'reading') closeContent();
    toggleMap(false);
    cancelJump();
    keys.clear();
    vel.set(0, 0, 0);
    const ref = mode === 'free' ? pose.z : mode === 'room' && room ? room.z : curve.getPointAt(p).z;
    const z = nearestWorldZ(station.z, ref);
    const restore =
      mode === 'guided' ? p
      : mode === 'free' ? progressFor(pose.z)
      : mode === 'room' && roomReturn !== null ? roomReturn
      : progressFor(z + 2.2);
    roomReturn = restore;
    interacted = true;
    releaseLook();
    jump(() => {
      p = targetP = progressFor(z + 2.2);
      room = { station, z, ...roomPose(station, z) };
      switchMode('room');
      document.body.dataset.room = station.id;
      syncSegments(z);
      pos.copy(room.position);
      look.copy(room.target);
      camera.fov = room.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(look);
      $('#roomTitle').textContent = `${station.label} · ${station.zh}`;
      $('#roomRead').textContent = station.id === 'courtyard' ? '关于庭院 ↗' : '查看档案 ↗';
      updateHint();
      markActiveZone();
    });
  }

  function leaveRoom(delta = 0) {
    const t = roomReturn ?? p;
    if (roomExitPending) {
      roomExitDelta += delta;
      return;
    }
    cancelJump();
    if (reduced) {
      room = null;
      roomReturn = null;
      switchMode('guided');
      guidedAt(t);
      targetP += delta;
      updateHint();
      return;
    }
    roomExitPending = true;
    roomExitDelta = delta;
    jump(() => {
      const d = roomExitDelta;
      roomExitPending = false;
      roomExitDelta = 0;
      room = null;
      roomReturn = null;
      switchMode('guided');
      guidedAt(t);
      targetP += d;
      updateHint();
    });
  }

  function safe(x, z) {
    const q = localZ(z);
    if (x < -6.85 || x > 11.0) return false;
    return !solid.some(b =>
      x > b.minX - PLAYER_RADIUS &&
      x < b.maxX + PLAYER_RADIUS &&
      [q, q - PERIOD, q + PERIOD].some(zz => zz > b.minZ - PLAYER_RADIUS && zz < b.maxZ + PLAYER_RADIUS)
    );
  }

  function viewDir() {
    return V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  }

  function rotateView(dx, dy) {
    yaw -= dx * 0.0024;
    pitch = clamp(pitch - dy * 0.0024, -1.18, 1.18);
  }

  function requestLook() {
    if (mode !== 'free' || document.pointerLockElement === canvas || !canvas.requestPointerLock) return;
    try {
      const q = canvas.requestPointerLock();
      if (q && q.catch) q.catch(() => { lockDenied = true; updateHint(); });
    } catch {
      lockDenied = true;
      updateHint();
    }
  }

  function beginFree(capture = false) {
    if (mode === 'reading') return;
    if (mode !== 'free') {
      cancelJump();
      if (mode === 'overview') {
        p = targetP = 0;
        pose.set(0, 0, ORIGIN);
        yaw = 0;
        pitch = 0;
      } else {
        pose.set(pos.x, 0, pos.z);
        if (!safe(pose.x, pose.z)) pose.set(0, 0, curve.getPointAt(p).z);
        const d = look.clone().sub(pos).normalize();
        yaw = Math.atan2(-d.x, -d.z);
        pitch = Math.asin(clamp(d.y, -1, 1));
      }
      p = targetP = progressFor(pose.z);
      room = null;
      roomReturn = null;
      camera.fov = 48;
      camera.updateProjectionMatrix();
      switchMode('free');
      pos.copy(pose).add(V(0, EYE, 0));
      look.copy(pos).add(viewDir());
    }
    interacted = true;
    toggleMap(false);
    canvas.focus({ preventScroll: true });
    if (capture) requestLook();
    updateHint();
  }

  function openContent(id) {
    const item = contents[id];
    if (!item) return;
    readReturn = { mode, p, targetP, pos: pos.clone(), look: look.clone(), pose: pose.clone(), yaw, pitch };
    keys.clear();
    vel.set(0, 0, 0);
    releaseLook();

    const box = $('#readContent');
    box.replaceChildren();
    const k = document.createElement('p');
    k.className = 'read-kicker';
    k.textContent = item.kicker;
    const h = document.createElement('h2');
    h.textContent = item.title;
    const lead = document.createElement('p');
    lead.className = 'read-lead';
    lead.textContent = item.lead;
    box.append(k, h, lead);

    if (item.image) {
      const img = document.createElement('img');
      img.className = 'read-hero';
      img.src = item.image;
      img.alt = item.title;
      box.append(img);
    }

    const body = document.createElement('div');
    body.className = 'read-body';
    for (const para of item.paragraphs) {
      const pEl = document.createElement('p');
      pEl.textContent = para;
      body.append(pEl);
    }
    box.append(body);

    if (item.meta?.length) {
      const meta = document.createElement('div');
      meta.className = 'read-meta';
      for (const m of item.meta) {
        const sp = document.createElement('span');
        sp.textContent = m;
        meta.append(sp);
      }
      box.append(meta);
    }

    $('#reading').showModal();
    mode = 'reading';
    document.body.dataset.mode = 'reading';
    $('#roomActions').hidden = true;
    $('#readClose').focus();
  }

  function closeContent() {
    if (!readReturn) return;
    const r = readReturn;
    readReturn = null;
    if ($('#reading').open) $('#reading').close();
    switchMode(r.mode);
    p = r.p;
    targetP = r.targetP;
    pos.copy(r.pos);
    look.copy(r.look);
    pose.copy(r.pose);
    yaw = r.yaw;
    pitch = r.pitch;
    canvas.focus({ preventScroll: true });
  }

  function selectContent(id) {
    cancelJump();
    if (zones.some(z => z.id === id)) {
      if (mode === 'room' && room?.station.id === id) openContent(id);
      else enterRoom(id);
      return;
    }
    openContent(id);
  }

  // === 8. 实体艺术门优雅接近展开逻辑 ===
  function updateDoors(dt) {
    const guided = mode === 'guided' && !navBusy;
    const overview = mode === 'overview';
    let chosen = null;
    let best = Infinity;

    for (const seg of pool) {
      for (const door of seg.doors) {
        const d = door.userData;
        const worldZ = d.stationZ + seg.group.position.z;
        const ahead = pos.z - worldZ;
        let targetAngle = 0;

        if (overview && d.doorId === 'lab' && Math.abs(worldZ - (-4)) < 1.0) {
          // 入口黄金构图视角：第一扇 Lab 艺术门向长廊内侧优雅半展 36°，正向画作如艺术屏风般迎客！
          targetAngle = d.openSign * Math.PI * 0.20;
        } else if (guided) {
          // 沿长廊走近实体门（前方 8.5m → 1.0m）时自然优雅展开 42°（兼顾完整欣赏门画与长廊纵深透视！）
          const t = clamp((8.5 - ahead) / 3.8, 0, 1) * clamp((ahead + 0.4) / 1.8, 0, 1);
          const smooth = t * t * (3 - 2 * t);
          targetAngle = d.openSign * smooth * Math.PI * 0.24;
          if (Math.abs(d.angle) > 0.22 && ahead > 0 && Math.abs(ahead - 3.8) < best) {
            best = Math.abs(ahead - 3.8);
            chosen = d.doorId;
          }
        } else if (mode === 'room' || mode === 'free') {
          // 进房或自由探索时，所有门完全敞开贴合长廊侧墙；当前房间门临时隐藏避免穿边
          targetAngle = d.stowSign * Math.PI * 0.94;
        }

        door.visible = !(mode === 'room' && room && d.doorId === room.station.id);
        d.angle = reduced ? targetAngle : lerp(d.angle, targetAngle, 1 - Math.exp(-dt * 7.2));
        door.rotation.y = d.baseYaw + d.angle;
        door.updateMatrixWorld(true);
      }
    }

    if (chosen && !mapOpen) {
      if (cueStation?.id !== chosen) {
        cueStation = zones.find(z => z.id === chosen);
        cueTitle.textContent = `进入 ${cueStation.label} · ${cueStation.zh}`;
        cue.inert = false;
        cue.tabIndex = 0;
        cue.setAttribute('aria-hidden', 'false');
      }
    } else if (cueStation) {
      cueStation = null;
      cue.inert = true;
      cue.tabIndex = -1;
      cue.setAttribute('aria-hidden', 'true');
    }
  }

  // === 9. 事件监听（滚轮、键盘、鼠标、触摸、响应式） ===
  function scrollRail(delta) {
    if (mode === 'reading') return;
    interacted = true;
    const d = clamp(delta, -1600, 1600) * 0.00024;
    if (mode === 'room') {
      leaveRoom(d);
      return;
    }
    if (mode === 'overview') enter();
    cancelJump();
    if (mode === 'free') {
      const t = progressFor(pose.z);
      const offRail = Math.abs(pose.x) > 0.3;
      p = targetP = t;
      switchMode('guided');
      if (offRail) {
        jump(() => { guidedAt(t); targetP = t + d; });
        return;
      }
    }
    targetP += d;
    updateHint();
  }

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    scrollRail(e.deltaY * scale);
  }, { passive: false });

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (mode === 'reading') closeContent();
      else if (mapOpen) toggleMap(false, true);
      else if (mode === 'room') leaveRoom();
      else { releaseLook(); keys.clear(); vel.set(0, 0, 0); }
      return;
    }
    if (mode === 'reading' || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd'].includes(k)) {
      e.preventDefault();
      if (mode !== 'free') beginFree(true);
      else if (!e.repeat && document.pointerLockElement !== canvas && !lockDenied) requestLook();
      cancelJump();
      keys.add(k);
    } else if (['arrowdown', 'arrowup', 'pageup', 'pagedown'].includes(k)) {
      e.preventDefault();
      scrollRail(['arrowup', 'pageup'].includes(k) ? -280 : 280);
    }
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => { keys.clear(); vel.set(0, 0, 0); });

  function pickAt(e) {
    const b = canvas.getBoundingClientRect();
    if (document.pointerLockElement === canvas) pointerNDC.set(0, 0);
    else pointerNDC.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(pointerNDC, camera);
    const hits = ray.intersectObjects(activePicks, false);
    const first = hits[0];
    if (!first) return null;
    const blocker = ray.intersectObjects(visibleRoots(), true).find(
      h => h.object.material?.visible !== false && !h.object.userData.id && h.distance < first.distance - 0.12
    );
    if (blocker) return null;
    return first.object.userData.id;
  }

  canvas.addEventListener('pointerdown', e => {
    if (mode === 'reading') return;
    canvas.focus({ preventScroll: true });
    pointer = { x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, button: e.button, moved: false };
    if (document.pointerLockElement !== canvas) canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', e => {
    if (document.pointerLockElement === canvas) return;
    if (pointer) {
      const dx = e.clientX - pointer.x;
      const dy = e.clientY - pointer.y;
      if (Math.abs(e.clientX - pointer.ox) + Math.abs(e.clientY - pointer.oy) > 5) pointer.moved = true;
      if (pointer.moved) {
        if (e.pointerType === 'touch' && mode !== 'free') scrollRail(-dy * 2.5);
        else if (pointer.button === 2 || mode === 'free') {
          if (mode !== 'free') beginFree(false);
          rotateView(dx * 1.5, dy * 1.5);
        }
        pointer.x = e.clientX;
        pointer.y = e.clientY;
      }
    } else if (mode === 'guided' || mode === 'free' || mode === 'room') {
      hover = pickAt(e);
      canvas.style.cursor = hover ? 'pointer' : mode === 'free' ? 'grab' : 'default';
    }
  });

  canvas.addEventListener('pointerup', e => {
    const pDown = pointer;
    pointer = null;
    if (!pDown || pDown.moved || pDown.button !== 0) return;
    const hitId = pickAt(e);
    if (hitId) {
      selectContent(hitId);
      return;
    }
    if (mode === 'overview') {
      enter();
      return;
    }
    if (mode === 'free' && e.pointerType === 'mouse' && document.pointerLockElement !== canvas) {
      lockDenied = false;
      requestLook();
    }
  });
  canvas.addEventListener('pointercancel', () => { pointer = null; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    document.body.classList.toggle('locked', locked);
    if (locked) { toggleMap(false); lockDenied = false; }
    else { keys.clear(); vel.set(0, 0, 0); }
    updateHint();
  });
  document.addEventListener('pointerlockerror', () => { lockDenied = true; updateHint(); });
  document.addEventListener('mousemove', e => {
    if (mode === 'free' && document.pointerLockElement === canvas) rotateView(e.movementX, e.movementY);
  });

  $('#home').onclick = () => {
    if (mode === 'reading') closeContent();
    cancelJump();
    room = null;
    roomReturn = null;
    p = targetP = 0;
    switchMode('overview');
    camera.fov = innerWidth < 720 ? 58 : 44;
    camera.updateProjectionMatrix();
    toggleMap(false);
  };
  $('#enter').onclick = () => { enter(); canvas.focus({ preventScroll: true }); };
  $('#mapBtn').onclick = () => toggleMap(!mapOpen, true);
  $('#roomBack').onclick = () => leaveRoom();
  $('#roomRead').onclick = () => { if (room) openContent(room.station.id); };
  $('#readClose').onclick = closeContent;
  $('#reading').addEventListener('cancel', e => { e.preventDefault(); closeContent(); });
  cue.addEventListener('click', () => { if (cueStation) enterRoom(cueStation.id); });

  function onResize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    if (room && mode === 'room') {
      Object.assign(room, roomPose(room.station, room.z));
      camera.fov = room.fov;
    } else {
      camera.fov = innerWidth < 720 ? 58 : 44;
    }
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', onResize);

  // 入口长廊黄金电影视角初始化（呼应效果图 3 & 4 的绝美开篇长廊画卷！）
  pos.set(0.20, 1.56, ORIGIN);
  look.set(-0.08, 1.50, -16.0);
  camera.lookAt(look);

  // === 10. 主渲染循环 ===
  let lastTime = performance.now();
  let frameCount = 0;

  function frame(now) {
    const dt = Math.min(0.045, (now - lastTime) / 1000);
    lastTime = now;
    waterUniforms.uTime.value += dt;
    const damp = reduced ? 1 : 1 - Math.exp(-dt * 7.5);

    if (mode === 'overview') {
      // 长廊入口黄金构图：左侧半展 Lab 艺术门 + 暖光壁灯 + 深胡桃木梁 + 右侧阳光拱廊庭院水池橄榄树 + 远山油画
      desired.set(0.18, 1.56, ORIGIN);
      desiredLook.set(-0.05, 1.48, -16.5);
    } else if (mode === 'guided') {
      p = reduced ? targetP : p + clamp((targetP - p) * (1 - Math.exp(-dt * 6.2)), -dt * 0.34, dt * 0.34);
      desired.copy(curve.getPointAt(p));
      desiredLook.copy(desired).add(V(0, 0, -1));
    } else if (mode === 'room' && room) {
      desired.copy(room.position);
      desiredLook.copy(room.target);
    } else if (mode === 'free') {
      const d = V(0, 0, 0);
      const fwd = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
      const strafe = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      if (fwd || strafe) {
        d.set(-Math.sin(yaw) * fwd + Math.cos(yaw) * strafe, 0, -Math.cos(yaw) * fwd - Math.sin(yaw) * strafe).normalize();
      }
      vel.lerp(d.multiplyScalar(2.6), 1 - Math.exp(-dt * (fwd || strafe ? 18 : 22)));
      const nx = pose.x + vel.x * dt;
      const nz = pose.z + vel.z * dt;
      if (safe(nx, pose.z)) pose.x = nx; else vel.x = 0;
      if (safe(pose.x, nz)) pose.z = nz; else vel.z = 0;
      desired.copy(pose).add(V(0, EYE, 0));
      desiredLook.copy(desired).add(viewDir());
    }

    if (mode !== 'reading' && !navBusy) {
      syncSegments(mode === 'free' ? pose.z : curve.getPointAt(p).z);
      if (mode === 'free') {
        pos.copy(desired);
        look.copy(desiredLook);
      } else if (mode === 'guided') {
        pos.copy(desired);
        look.copy(pos).add(V(0, 0, -1));
      } else {
        pos.lerp(desired, damp);
        look.lerp(desiredLook, damp);
      }
      camera.lookAt(look);
    }

    // 天空穹顶跟随相机中心，确保 360° 与无限推进绝不穿帮
    skyDome.position.set(pos.x, 0, pos.z);

    if (assetsReady) updateDoors(dt);
    if (++frameCount % 8 === 0) markActiveZone();

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  // 自动化回归与视觉对照验收探针
  window.__rizetQA = {
    state: () => ({
      ready: assetsReady,
      mode,
      p,
      targetP,
      zone: zoneFor().id,
      room: room?.station.id ?? null,
      camera: pos.toArray(),
      direction: camera.getWorldDirection(V(0, 0, 0)).toArray(),
      reading: $('#reading').open,
      map: mapOpen,
      poolSize: pool.length,
      recycles,
      navBusy,
      roomsLoaded: Object.keys(roomManifests),
      triangles: renderer.info.render.triangles,
      safe: safe(pose.x, pose.z),
    }),
    enter,
    enterRoom,
    leaveRoom,
    openContent,
    closeContent,
    setGuidedZ: z => {
      switchMode('guided');
      guidedAt(progressFor(z));
    },
    setFreeLook: (x, y, z, yawRad, pitchRad = 0) => {
      beginFree(false);
      pose.set(x, 0, z);
      yaw = yawRad;
      pitch = pitchRad;
      pos.set(x, y, z);
      look.copy(pos).add(viewDir());
      camera.lookAt(look);
      syncSegments(z);
    },
    project: id => {
      const cand = activePicks
        .filter(o => o.userData.id === id && !o.userData.portal)
        .map(o => ({ o, q: o.getWorldPosition(V(0, 0, 0)).project(camera) }))
        .filter(a => a.q.z > -1 && a.q.z < 1 && Math.abs(a.q.x) < 0.96 && Math.abs(a.q.y) < 0.96)
        .sort((a, b) => Math.hypot(a.q.x, a.q.y) - Math.hypot(b.q.x, b.q.y))[0];
      if (!cand) return null;
      return { x: (cand.q.x + 1) * innerWidth / 2, y: (1 - cand.q.y) * innerHeight / 2 };
    },
  };

  bootAssets().catch(err => {
    console.error('ASSET_BOOT_ERROR', err);
    $('#loader').textContent = '场景加载失败，请刷新重试。';
  });
  requestAnimationFrame(frame);
})();

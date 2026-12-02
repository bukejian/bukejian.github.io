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
  const foley = window.RizetFoley;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = T.MathUtils.clamp;
  const lerp = T.MathUtils.lerp;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isCompactOverview = () => innerWidth < 960;
  const bootStartMs = performance.now();
  let bootMs = 0;
  let warmupMs = 0;
  let sceneReadyToRender = false;
  let onFirstFrame = null;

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
  const LOOP_PORTAL_Z = -30.72;
  const ORIGIN = -1.55;
  const ENTRANCE_VIEW_Z = -1.55;
  const FOYER_EYE = 1.62;
  const FOYER_CLEAR_DISTANCE = 2.8;
  const DOORSTEP = V(0, 1.64, 3.75);
  const DOORSTEP_LOOK = V(0, 1.60, -4);
  const DOORSTEP_FOV = 52;
  const DEG = Math.PI / 180;
  const ENTRANCE_OPEN_ANGLE = 78 * Math.PI / 180;
  const EYE = 1.56;
  const zones = STORE.getRooms();
  const DOOR_CARD_TRIGGER = 4.8;
  const DOOR_CARD_CLOSE = 0.45;
  const EXPLORE_CARD_NEAR = 5.2;
  const EXPLORE_CARD_FAR = 6.2;
  const EXPLORE_CARD_FACING = 0.35;
  const DOOR_CARD_REVEAL_SECONDS = 0.50;
  const DOOR_CARD_FADE_SECONDS = 0.28;
  const DOOR_CARD_WIDTH = 1.34;
  const DOOR_CARD_HEIGHT = .426;

  /* ==================== 1. WebGL 渲染器与基础光照 ==================== */
  let renderer;
  try {
    renderer = new T.WebGLRenderer({
      canvas, alpha: true, premultipliedAlpha: true, antialias: PERF_CONFIG.antialias,
      powerPreference: 'high-performance',
    });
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
  const corridorFog = new T.Fog(corridorFogColor, 34, 118);
  renderer.setClearColor(0x000000, 0);

  const camera = new T.PerspectiveCamera(44, innerWidth / innerHeight, 0.15, 260);

  const sunLight = new T.DirectionalLight(0xffebd0, 0.94);
  sunLight.position.set(22, 20, 12);
  const hemiLight = new T.HemisphereLight(0xf8f2e6, 0x8d7b66, 0.90);
  const fillLight = new T.DirectionalLight(0xdbe7f4, 0.30);
  fillLight.position.set(-18, 14, -10);
  scene.add(sunLight, hemiLight, fillLight);
  const corridorLeavesMaterial = new T.MeshBasicMaterial({ side: T.DoubleSide });
  const overviewLeavesMaterial = new T.MeshLambertMaterial({
    side: T.DoubleSide, emissive: 0x22271a, emissiveIntensity: .19,
  });

  function setOverviewLighting(active) {
    sunLight.color.setHex(active ? 0xffe5cb : 0xffebd0);
    sunLight.position.set(...(active ? [-23, 14.8, -8] : [22, 20, 12]));
    sunLight.intensity = active ? 1.10 : .94;
    hemiLight.color.setHex(active ? 0xfff1d9 : 0xf8f2e6);
    hemiLight.groundColor.setHex(active ? 0xc1a889 : 0x8d7b66);
    hemiLight.intensity = active ? 1.05 : .90;
  }
  setOverviewLighting(true);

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

  async function loadGardenLeafInstances(file) {
    const response = await fetch(`scenes/corridor/${file}?v=333`);
    if (!response.ok) throw new Error('Unable to load the courtyard leaf instances');
    const bytes = await response.arrayBuffer();
    const count = new DataView(bytes).getUint32(0, true);
    const transforms = new Float32Array(bytes, 4, count * 12);
    const colors = new Uint8Array(bytes, 4 + transforms.byteLength, count * 3);
    const blade = new T.BufferGeometry();
    blade.setAttribute('position', new T.Float32BufferAttribute([
      -.42, 0, 0, 0, -1, 0, 0, 0, .20, 0, 1, 0, .58, 0, .12,
    ], 3));
    blade.setIndex([0, 1, 2, 0, 2, 3, 2, 1, 4, 2, 4, 3]);
    blade.computeVertexNormals();
    const leaves = new T.InstancedMesh(blade, corridorLeavesMaterial, count);
    leaves.name = 'BakedCourtyardLeafInstances';
    leaves.frustumCulled = false;
    const transform = new T.Matrix4();
    const shade = new T.Color();
    for (let i = 0; i < count; i++) {
      const offset = 12 * i;
      transform.set(
        transforms[offset], transforms[offset + 3], transforms[offset + 6], transforms[offset + 9],
        transforms[offset + 1], transforms[offset + 4], transforms[offset + 7], transforms[offset + 10],
        transforms[offset + 2], transforms[offset + 5], transforms[offset + 8], transforms[offset + 11],
        0, 0, 0, 1,
      );
      leaves.setMatrixAt(i, transform);
      leaves.setColorAt(i, shade.setRGB(colors[i * 3] / 255, colors[i * 3 + 1] / 255, colors[i * 3 + 2] / 255));
    }
    return leaves;
  }

  async function loadArchitecturalEnvironment() {
    const response = await fetch('assets/overview-v33/architectural-pmrem-v33.bin');
    if (!response.ok || !response.body) throw new Error('Unable to load the architectural reflections');
    const reader = response.body.pipeThrough(new DecompressionStream('gzip'));
    const data = await new Response(reader).arrayBuffer();
    const header = new DataView(data);
    const width = header.getUint16(0, true);
    const height = header.getUint16(2, true);
    if (data.byteLength !== width * height * 4 + 4) throw new Error('Incorrect architectural reflection atlas size');
    const texture = new T.DataTexture(new Uint8Array(data, 4), width, height, T.RGBAFormat, T.UnsignedByteType);
    texture.encoding = T.RGBEEncoding;
    texture.mapping = T.CubeUVReflectionMapping;
    texture.minFilter = texture.magFilter = T.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  function applyArchitecturalReflections(mesh, environment) {
    for (const material of [mesh.material].flat()) {
      if (material.isMeshBasicMaterial) {
        material.toneMapped = false;
        continue;
      }
      if (!material.isMeshStandardMaterial) continue;
      if (material.envMap === environment) continue;
      material.envMap = environment;
      material.envMapIntensity = material.metalness > .6 ? .46 : .28;
      if (material.name === 'Walnut · oiled') material.color.multiplyScalar(.82);
      if (material.transmission > 0 || /clear window glass/i.test(material.name || '')) {
        // Thin planar glazing uses reflected light without r128's solid refraction buffer.
        material.transmission = 0;
        material.ior = 1.47;
        material.opacity = .12;
        material.transparent = true;
        material.depthWrite = false;
        material.envMapIntensity = .52;
      }
      material.needsUpdate = true;
    }
  }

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
  scene.add(overviewStage);

  async function loadOverviewStage() {
    const [stone, shade] = await Promise.all([
      loadGLB('scenes/overview/overview-stage-v33.glb?v=333'),
      loadTex('scenes/overview/overview-shadow-v33.webp?v=333', true),
    ]);
    const shadow = new T.Mesh(new T.PlaneGeometry(40, 43), new T.MeshBasicMaterial({
      map: shade, transparent: true, depthWrite: false, toneMapped: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
    shadow.name = 'Cycles overview shadow';
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(7, -.88, -15.8);
    overviewStage.add(stone.scene, shadow);
  }

  /* ==================== 2.5 南入口与迎宾玄关 ==================== */
  const entranceDoorsGroup = new T.Group();
  entranceDoorsGroup.name = 'EntranceDoubleDoors';
  entranceDoorsGroup.visible = false;
  let entranceDoorPivotL = null;
  let entranceDoorPivotR = null;
  let entranceDoorAngle = 0;
  let entranceDoorTargetAngle = 0;

  const entranceSignageGroup = new T.Group();
  entranceSignageGroup.name = 'EntranceKunsthausSignage';
  entranceSignageGroup.visible = false;
  let overviewEntrancePaving = null;
  let entranceSignageLoaded = false;
  let entranceSignageRequested = false;

  scene.add(entranceDoorsGroup, entranceSignageGroup);
  const entranceGrips = [];
  const entranceCardPicks = [];
  const entranceCardButton = $('#doorstepEnter');
  const doorstepHint = $('#doorstepHint');
  let entranceArrival = null;
  let doorstepWheelAt = -Infinity;
  let doorstepExploreAfter = false;
  let doorstepX = 0;
  let doorstepY = 0;
  const entranceDoorPicks = [];
  let overviewDoorHovered = false;
  let hasEnteredCorridor = false;
  let foyerPassedOnce = false;

  const heroCollage = new window.RizetHeroCollage($('#heroCollageStage'), reduced);
  const paperTransitionEl = $('#paperTransition');
  let paperTransitionActive = false;

  function highlightEntrance(hovered) {
    overviewDoorHovered = hovered;
    doorstepHint.classList.toggle('is-lit', hovered);
    canvas.style.cursor = hovered ? 'pointer' : 'default';
  }

  function loadEntranceSignage() {
    if (entranceSignageRequested) return;
    entranceSignageRequested = true;
    loadGLB('scenes/entrance/wall_signage.glb').then(signageGltf => {
      signageGltf.scene.traverse(o => {
        if (!o.isMesh) return;
        const nm = o.name || '';
        if (/Sign_Name/i.test(nm)) {
          o.material = new T.MeshStandardMaterial({
            color: new T.Color(0x28221c).convertSRGBToLinear(),
            metalness: 0.62,
            roughness: 0.36,
          });
        } else if (/Sign_Role|Sign_BrassRule/i.test(nm)) {
          o.material = new T.MeshStandardMaterial({
            color: new T.Color(0xb28d56).convertSRGBToLinear(),
            metalness: 0.86,
            roughness: 0.28,
          });
        } else {
          o.material = new T.MeshStandardMaterial({
            color: new T.Color(0x4b443c).convertSRGBToLinear(),
            metalness: 0.25,
            roughness: 0.52,
          });
        }
      });
      entranceSignageGroup.add(signageGltf.scene);
      entranceSignageLoaded = true;
    }).catch(() => {});
  }

  function updateEntrance(dt) {
    const opening = transition?.stateDuring === 'EntranceFlyIn';
    const hintActive = mode === 'doorstep' && !transition;
    doorstepHint.hidden = !hintActive && !opening;
    doorstepHint.inert = !hintActive;
    doorstepHint.classList.toggle('is-leaving', opening);
    if (mode === 'overview') entranceDoorTargetAngle = 24 * DEG;
    if (mode === 'doorstep') entranceDoorTargetAngle = (overviewDoorHovered && !transition ? 34 : 26) * DEG;
    if (!opening) entranceDoorAngle = lerp(entranceDoorAngle, entranceDoorTargetAngle, reduced ? 1 : 1 - Math.exp(-dt * 10.5));
    if (entranceDoorPivotL) entranceDoorPivotL.rotation.y = entranceDoorAngle;
    if (entranceDoorPivotR) entranceDoorPivotR.rotation.y = -entranceDoorAngle;
    const press = mode === 'doorstep' && overviewDoorHovered ? 6 * DEG : 0;
    for (const grip of entranceGrips) {
      grip.rotation.z = lerp(grip.rotation.z, -press, reduced ? 1 : 1 - Math.exp(-dt * 12));
    }

    if ((mode === 'guided' || mode === 'explore') && !transition && pos.z <= -10) foyerPassedOnce = true;
    const split = clamp((ENTRANCE_VIEW_Z - curvePoint(p).z) / FOYER_CLEAR_DISTANCE, 0, 1);
    const inFoyer = mode === 'guided' && navMode === 'guided' && !foyerPassedOnce
      && (!transition || opening) && !isOverlayBlocking3D();
    heroCollage.update(dt, inFoyer, split, entranceArrival);

    entranceDoorsGroup.visible = overviewStage.visible || mode === 'overview' || mode === 'doorstep'
      || opening || (!foyerPassedOnce && pos.z > -10);
    const nearExploreEntrance = mode === 'explore' && !foyerPassedOnce && pos.z >= -10 && pos.z <= 5.5;
    if (nearExploreEntrance) loadEntranceSignage();
    entranceSignageGroup.visible = entranceSignageLoaded && nearExploreEntrance && !heroCollage.visible;
    if (spacesMap.isOpen) spacesMap.setLocation(...spacesPosition());
  }

  const roomHighlights = {};
  for (const z of zones) {
    const isGarden = z.id === 'courtyard';
    const isDualLab = z.id === 'lab';
    const w = isGarden ? 8.2 : 5.1;
    const d = isDualLab ? 11.9 : 5.9;
    const cx = isGarden ? 6.5 : -4.75;
    const cz = isDualLab ? -7.0 : z.z;
    const geo = new T.EdgesGeometry(new T.BoxGeometry(w, 0.22, d));
    const mat = new T.LineBasicMaterial({ color: 0xa56f58, transparent: true, opacity: 0 });
    const wire = new T.LineSegments(geo, mat);
    wire.position.set(cx, isGarden ? 0.25 : 3.74, cz);
    overviewStage.add(wire);
    roomHighlights[z.id] = { mat, target: 0 };
  }

  function attachDoorLabel(template, zone) {
    const paper = document.createElement('canvas');
    paper.width = 768;
    paper.height = 244;
    const ctx = paper.getContext('2d');
    ctx.fillStyle = '#f0e3cc';
    ctx.fillRect(0, 0, paper.width, paper.height);
    ctx.strokeStyle = '#af9376';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, paper.width - 24, paper.height - 24);
    ctx.fillStyle = '#864a36';
    ctx.font = '24px Georgia, serif';
    ctx.fillText(`${zone.num} / ${zone.code}`, 32, 53);
    ctx.fillStyle = '#2d2720';
    ctx.font = '600 45px "Microsoft YaHei", sans-serif';
    ctx.fillText(zone.zh, 30, 116);
    ctx.font = '27px "Microsoft YaHei", sans-serif';
    ctx.fillText(zone.approachHint, 32, 163, 680);
    ctx.fillStyle = '#864a36';
    ctx.font = '25px "Microsoft YaHei", sans-serif';
    ctx.fillText('点击查看 →', 32, 209);
    const map = new T.CanvasTexture(paper);
    map.encoding = T.sRGBEncoding;
    map.anisotropy = maxAniso;
    const material = new T.ShaderMaterial({
      uniforms: {
        uMap: { value: map }, uReveal: { value: 0 },
        uOpacity: { value: 1 }, uTime: { value: 0 },
        uMotion: { value: Number(!reduced) }, uGold: { value: new T.Color(0xe8c58e).convertSRGBToLinear() },
      },
      transparent: true, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: /* glsl */`
        varying vec2 vPaper;
        void main() {
          vPaper = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        uniform float uReveal, uOpacity, uTime, uMotion;
        uniform vec3 uGold;
        varying vec2 vPaper;
        ${window.RizetHeroCollage.cottonNoise}
        void main() {
          float alpha = uOpacity * cottonBrush(vPaper, uReveal * 1.58);
          if (alpha < 0.004) discard;
          vec3 paper = sRGBToLinear(texture2D(uMap, vPaper)).rgb;
          vec2 edge = min(vPaper, 1.0 - vPaper);
          float rim = min(abs(edge.x - 0.016) * 3.14, abs(edge.y - 0.049));
          float border = 1.0 - smoothstep(0.003, 0.012, rim);
          float action = smoothstep(0.00, 0.05, vPaper.y) * (1.0 - smoothstep(0.18, 0.29, vPaper.y));
          action *= (1.0 - smoothstep(0.29, 0.74, vPaper.x)) * 0.23;
          float breath = 0.50 - uMotion * 0.42 * cos(uTime * 1.9634954);
          float light = (border + action) * (0.10 + breath * 0.20) * smoothstep(0.8, 1.0, uReveal);
          float pass = mod(uTime, 4.5);
          float band = vPaper.x - 0.43 * vPaper.y - mix(-0.61, 1.20, pass / 1.9);
          float sweep = uMotion * (1.0 - smoothstep(0.02, 0.22, abs(band))) * (1.0 - step(1.9, pass));
          float fibers = noise(vPaper * vec2(280.0, 95.0)) - 0.5;
          float shading = 1.0 - 0.07 * (1.0 - smoothstep(0.0, 0.023, min(edge.x * 3.14, edge.y)));
          gl_FragColor = vec4(paper * (shading + fibers * 0.025) + uGold * (light + 0.038 * sweep), alpha);
          #include <encodings_fragment>
        }
      `,
    });
    const side = -zone.side;
    const plaque = new T.Mesh(new T.PlaneGeometry(DOOR_CARD_WIDTH, DOOR_CARD_HEIGHT), material);
    plaque.position.set(.95, 1.49, side * .046);
    plaque.rotation.y = side === 1 ? 0 : Math.PI;
    plaque.name = 'DoorEditorialLabel';
    plaque.visible = false;
    template.add(plaque);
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

  async function loadBakedRoom(roomId, architecturalEnvironment) {
    const manifest = await tryFetchJson(`scenes/${roomId}/manifest.json`);
    if (!manifest) return null;
    const bodyGrp = new T.Group();
    bodyGrp.name = `BakedRoom_${roomId}`;
    const roofGrp = new T.Group();
    roofGrp.name = `BakedRoomRoof_${roomId}`;

    const usesEditorialExhibits = roomId === 'notes' || roomId === 'courtyard';
    const usesUpdatedPlants = roomId === 'lab' || roomId === 'about';
    for (const [key, entry] of Object.entries(usesEditorialExhibits ? {} : manifest.groups || {})) {
      if (roomId === 'lab' && (key === 'architecture' || key === 'furniture')) {
        bodyGrp.add((await loadGLB(`scenes/lab/${key}-v33.glb?v=333`)).scene);
        continue;
      }
      if (roomId === 'about' && (key === 'architecture' || key === 'furniture')) {
        const g = await loadGLB(`scenes/about/${key}-v33.glb?v=334`);
        g.scene.traverse(o => {
          if (o.isMesh) applyArchitecturalReflections(o, architecturalEnvironment);
        });
        bodyGrp.add(g.scene);
        continue;
      }
      const [g, tex] = await Promise.all([
        loadGLB(`scenes/${roomId}/${usesUpdatedPlants && key === 'furniture' ? 'furniture-v32.glb' : entry.file}`),
        loadTex(`scenes/${roomId}/${entry.texture}`, false),
      ]);
      const mat = new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide });
      g.scene.traverse(o => { if (o.isMesh) o.material = mat; });
      if (key === 'roof') roofGrp.add(g.scene);
      else bodyGrp.add(g.scene);
    }

    if (usesUpdatedPlants) {
      const plants = await loadGLB(`scenes/${roomId}/plants-v33.glb${roomId === 'about' ? '?v=333' : ''}`);
      plants.scene.traverse(o => {
        if (o.name.startsWith('LabExterior')) o.userData.overviewHide = true;
      });
      bodyGrp.add(plants.scene);
    }
    const directFile = usesEditorialExhibits ? `${roomId}-v33.glb`
      : roomId === 'lab' ? 'direct-v33.glb' : roomId === 'about' ? 'about-v33.glb' : manifest.direct;
    if (directFile) {
      const directG = await loadGLB(`scenes/${roomId}/${directFile}${roomId === "lab" || roomId === "courtyard" ? "?v=333" : roomId === "about" ? "?v=334" : ""}`);
      directG.scene.traverse(o => {
        if (!o.isMesh) return;
        const nm = o.name || '';
        if (usesUpdatedPlants && /^(WorkPlantLeaf|MonsteraLeaf|OutTrunk|OutOlive|ShelfIvy|AboutDeskOlive|AboutOliveLeaf)/.test(nm)) {
          o.visible = false;
          return;
        }
        if (nm.startsWith('LabClearGlass_')) {
          applyArchitecturalReflections(o, architecturalEnvironment);
          o.material.transparent = true;
          o.material.opacity = 0.12;
          o.material.depthWrite = false;
          o.material.side = T.DoubleSide;
          o.material.needsUpdate = true;
          return;
        }
        const old = o.material;
        const map = old?.map || null;
        if (map) {
          map.encoding = T.sRGBEncoding;
          map.anisotropy = maxAniso;
        }
        if (usesEditorialExhibits) {
          const contentId = nm.startsWith('Exhibit__') ? nm.slice(9) : null;
          const binding = contentId && STORE.getObjectBinding(contentId);
          if (binding) {
            const content = binding.content;
            o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
            o.userData.exhibitId = contentId;
            o.userData.registerKind = roomId === 'notes' ? 'book' : 'poster';
            if (roomId === 'notes' && (content.forceDynamicCover || (content.cover === '' && content.coverText))) {
              const src = STORE.resolveCover(content);
              if (src) texLoader.load(src, texture => {
                texture.encoding = T.sRGBEncoding;
                o.material.map = texture;
                o.material.needsUpdate = true;
              });
            }
            centerMeshOrigin(o);
            if (roomId === 'courtyard' && contentId.startsWith('thought-')) {
              // The authored reading planes face the promenade from their reverse winding.
              const uv = o.geometry.getAttribute('uv');
              for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
            }
          } else if (nm === 'NotesTableSpread' || nm === 'NotesWindowLandscape') {
            o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
            if (nm === 'NotesTableSpread') {
              o.userData.exhibitId = 'notes-catalogue-desk';
              o.userData.registerKind = 'book';
              centerMeshOrigin(o);
            }
          } else {
            applyArchitecturalReflections(o, architecturalEnvironment);
          }
        } else if (/Gobo/i.test(nm)) {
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
        } else if (/^Exhibit__(essay-chat-to-workbench|essay-agent-trust|research-vibe-coding)$/i.test(nm)) {
          const eid = nm.match(/^Exhibit__(.+)$/i)[1].toLowerCase();
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = eid;
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/Exhibit__actape/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'actape';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/Exhibit__snug/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'snug';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (/Exhibit__ai-workflow-delivery/i.test(nm)) {
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          o.userData.exhibitId = 'ai-workflow-delivery';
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
          o.material = new T.MeshBasicMaterial({ map, side: T.DoubleSide });
          texLoader.load('assets/rooms-v33/about-journey-poster-v35.webp?v=350', texture => {
            texture.encoding = T.sRGBEncoding;
            texture.flipY = false;
            texture.anisotropy = maxAniso;
            o.material.map = texture;
            o.material.needsUpdate = true;
          });
          o.userData.exhibitId = 'about-archive';
          o.userData.registerKind = 'poster';
          centerMeshOrigin(o);
        } else if (map) {
          o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, color: 0xf6f0e4 });
        } else {
          o.material = new T.MeshLambertMaterial({ color: old?.color || 0x7a6550 });
        }
      });
      const roomRoof = directG.scene.getObjectByName('NotesRoofBaked');
      if (roomRoof) roofGrp.add(roomRoof);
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
    if (roomId === 'notes' && !usesEditorialExhibits) {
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

    // About 个人档案室：在边柜正中架设 45° 斜置博物馆画册展架 + 大开本摊开成长编年册（Exhibit__about-growth）
    if (roomId === 'about') {
      const lecternGrp = new T.Group();
      lecternGrp.name = 'AboutGrowthLectern';
      // AboutCredenzaTop 顶面高度 y = 0.739，位于 x = -6.54, z = -28.0
      lecternGrp.position.set(-6.50, 0.739, -28.00);
      lecternGrp.rotation.y = Math.PI * 0.5;

      const matBronze = new T.MeshStandardMaterial({ color: 0xac8b5c, roughness: 0.42, metalness: 0.52 });
      const matWalnut = new T.MeshStandardMaterial({ color: 0x4f3b2e, roughness: 0.68, metalness: 0.06 });
      const matPaperEdge = new T.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.88, metalness: 0.0 });
      const matRibbon = new T.MeshStandardMaterial({ color: 0xa04d3e, roughness: 0.72, metalness: 0.04 });

      // 底层哑光古铜托盘
      const tray = new T.Mesh(new T.BoxGeometry(0.64, 0.014, 0.34), matBronze);
      tray.position.set(0, 0.007, 0);
      lecternGrp.add(tray);

      // 后方胡桃木斜坡支撑架（两根精巧支腿 + 横撑）
      for (const sx of [-0.20, 0.20]) {
        const leg = new T.Mesh(new T.BoxGeometry(0.022, 0.20, 0.022), matWalnut);
        leg.position.set(sx, 0.11, -0.075);
        leg.rotation.x = 0.22;
        lecternGrp.add(leg);
      }
      const crossBar = new T.Mesh(new T.BoxGeometry(0.44, 0.022, 0.022), matWalnut);
      crossBar.position.set(0, 0.15, -0.085);
      lecternGrp.add(crossBar);

      // 47° 斜置书托与大开本摊开年谱册
      const bookPivot = new T.Group();
      bookPivot.position.set(0, 0.165, 0.005);
      bookPivot.rotation.x = -0.76; // 朝向观众抬头约 46.5°

      // 底部古铜挡书细边
      const lip = new T.Mesh(new T.BoxGeometry(0.60, 0.016, 0.042), matBronze);
      lip.position.set(0, -0.196, 0.014);
      bookPivot.add(lip);

      // 深胡桃木精装硬壳封底
      const coverBoard = new T.Mesh(new T.BoxGeometry(0.584, 0.388, 0.012), matWalnut);
      coverBoard.position.set(0, 0, -0.008);
      bookPivot.add(coverBoard);

      // 暖象牙棉纸书芯厚度
      const pageBlock = new T.Mesh(new T.BoxGeometry(0.560, 0.368, 0.022), matPaperEdge);
      pageBlock.position.set(0, 0, 0.009);
      bookPivot.add(pageBlock);

      // 中缝赤陶丝带书签
      const ribbon = new T.Mesh(new T.BoxGeometry(0.010, 0.405, 0.004), matRibbon);
      ribbon.position.set(0, -0.012, 0.0225);
      bookPivot.add(ribbon);

      // 摊开双页图文主面（可交互 Exhibit__about-growth）
      const spreadMat = new T.MeshBasicMaterial({ color: 0xf9f5ed, side: T.DoubleSide });
      texLoader.load('assets/rooms-v33/about-growth-book-spread-v35.webp?v=350', texture => {
        texture.encoding = T.sRGBEncoding;
        texture.anisotropy = maxAniso;
        spreadMat.map = texture;
        spreadMat.color.setHex(0xffffff);
        spreadMat.needsUpdate = true;
      });
      const spreadMesh = new T.Mesh(new T.PlaneGeometry(0.556, 0.364), spreadMat);
      spreadMesh.name = 'Exhibit__about-growth';
      spreadMesh.position.set(0, 0, 0.0215);
      spreadMesh.userData.exhibitId = 'about-growth';
      spreadMesh.userData.registerKind = 'book';
      bookPivot.add(spreadMesh);

      lecternGrp.add(bookPivot);
      bodyGrp.add(lecternGrp);

      let hasV24About = false;
      bodyGrp.traverse(o => { if (/Exhibit__about/i.test(o.name || '')) hasV24About = true; });
      if (!hasV24About) {
        const storyHit = new T.Mesh(new T.BoxGeometry(0.95, 1.85, 0.95), hitMat);
        storyHit.position.set(-6.40, 1.25, -26.80);
        storyHit.userData.exhibitId = 'about-story';
        bodyGrp.add(storyHit);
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

  let lastSegmentVisibility = null;

  function syncSegments(z, showDioramaOnly = false) {
    if (!pool.length) return;
    const idx = showDioramaOnly ? 0 : periodIndex(z);
    const cullClosedRoomId = !showDioramaOnly && mode === 'room' && !transition && room?.station.id !== 'courtyard'
      ? room?.station.id ?? null
      : null;
    const localZ = z + idx * PERIOD;
    const inLab = cullClosedRoomId === 'lab'
      || (mode === 'explore' && pos.x < -2.28 && localZ > -13.05 && localZ < -0.94);
    const visibility = [idx, showDioramaOnly, cullClosedRoomId, foyerPassedOnce, inLab];
    if (lastSegmentVisibility?.every((value, i) => value === visibility[i])) return;
    lastSegmentVisibility = visibility;
    lastCullClosedRoomId = cullClosedRoomId;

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
        slot.loop.approachSide = slot.loop.angle = slot.loop.press = 0;
        recycles++;
      }
      activeIndex = idx;
      rebuildPicks();
    }


    for (const seg of pool) {
      seg.group.visible = showDioramaOnly ? seg.index === 0
        : (foyerPassedOnce || seg.index >= 0) && !(inLab && seg.index === idx - 1);
      seg.roof.visible = !showDioramaOnly;
      seg.loop.group.visible = !showDioramaOnly;
      seg.body.traverse(o => {
        if (o.userData && o.userData.overviewHide) o.visible = !showDioramaOnly;
        if (o.name === 'BakedCourtyardLeafInstances') {
          o.material = showDioramaOnly ? overviewLeavesMaterial : corridorLeavesMaterial;
        }
        if (o.userData && o.userData.roomDirectId) {
          o.visible = !cullClosedRoomId || o.userData.roomDirectId === cullClosedRoomId;
        }
      });
      seg.group.updateMatrixWorld(true);
    }

    overviewStage.visible = showDioramaOnly;
    skyDome.visible = !showDioramaOnly;
    scene.background = showDioramaOnly ? null : corridorFogColor;
    scene.fog = showDioramaOnly ? null : corridorFog;
    renderer.setClearColor(showDioramaOnly ? 0x000000 : corridorFogColor, showDioramaOnly ? 0 : 1);
    if (overviewEntrancePaving) overviewEntrancePaving.visible = !showDioramaOnly;

    if (showDioramaOnly) {
      for (const far of distantSegments) far.visible = false;
    } else {
      const zs = pool.map(a => a.group.position.z);
      const minZ = Math.min(...zs);
      const maxZ = Math.max(...zs);
      const farZs = [minZ - PERIOD, minZ - PERIOD * 2, maxZ + PERIOD, maxZ + PERIOD * 2];
      for (let i = 0; i < distantSegments.length; i++) {
        distantSegments[i].position.z = farZs[i];
        distantSegments[i].visible = foyerPassedOnce || farZs[i] <= 0;
      }
    }
  }

  const loader = $('#loader');
  const loaderProgress = $('#loaderProgress');
  let bootProgress = 0;

  function reportBoot(value) {
    const percent = Math.floor(value);
    if (percent <= bootProgress) return;
    bootProgress = percent;
    loader.style.setProperty('--undrawn', 1 - percent / 100);
    loaderProgress.textContent = percent + '%';
    loaderProgress.setAttribute('aria-valuenow', percent);
  }

  function loadBootPhase(from, to, tasks) {
    reportBoot(from);
    let finished = 0;
    return Promise.all(tasks.map(task => task.then(result => {
      reportBoot(from + (to - from) * ++finished / tasks.length);
      return result;
    })));
  }

  async function bootAssets() {
    const [skyTex, corManifest, doorsGltf, architecturalEnvironment, loopGltf] = await loadBootPhase(0, 35, [
      loadTex('assets/sky/mediterranean-sky-dome.jpg', true),
      tryFetchJson('scenes/corridor/manifest-v33.json?v=333'),
      loadGLB('scenes/entrance/entrance_doors_v33.glb?v=333'),
      loadArchitecturalEnvironment(),
      loadGLB('scenes/corridor/loop_door_v33.glb?v=333'),
      spacesMap.loadLayout(),
      loadOverviewStage(),
    ]);
    loopGltf.scene.traverse(o => {
      if (o.isMesh) applyArchitecturalReflections(o, architecturalEnvironment);
    });

    doorsGltf.scene.traverse(o => {
      if (o.name === 'DoorPivot_L') entranceDoorPivotL = o;
      if (o.name === 'DoorPivot_R') entranceDoorPivotR = o;
      if (o.name.startsWith('EntranceGrip_')) entranceGrips.push(o);
      if (o.name === 'EntrancePavingBaked') overviewEntrancePaving = o;
      if (!o.isMesh) return;
      applyArchitecturalReflections(o, architecturalEnvironment);
      if (o.name.startsWith('EntranceCard_')) {
        o.material.depthWrite = false;
        entranceCardPicks.push(o);
      }
    });
    for (const pivot of [entranceDoorPivotL, entranceDoorPivotR]) {
      pivot.traverse(mesh => { if (mesh.isMesh) entranceDoorPicks.push(mesh); });
    }
    entranceDoorsGroup.add(doorsGltf.scene);

    skyDome.material.map = skyTex;
    skyDome.material.color.setHex(0xffffff);
    skyDome.material.needsUpdate = true;

    const unitBody = new T.Group();
    const unitRoof = new T.Group();
    const distantTemplate = new T.Group();

    if (corManifest) {
      const entries = await loadBootPhase(35, 50,
        Object.entries(corManifest.groups).map(async ([key, e]) => {
          const g = await loadGLB(`scenes/corridor/${e.file}?v=333`);
          g.scene.traverse(o => {
            if (o.isMesh) applyArchitecturalReflections(o, architecturalEnvironment);
          });
          return [key, g.scene];
        })
      );
      for (const [key, grp] of entries) {
        if (key === 'roof') unitRoof.add(grp);
        else unitBody.add(grp);
        distantTemplate.add(grp.clone(true));
      }

      const [foliage, leaves] = await loadBootPhase(50, 56, [
        loadGLB(`scenes/corridor/${corManifest.foliage}?v=333`),
        loadGardenLeafInstances(corManifest.leafInstances),
      ]);
      unitBody.add(foliage.scene, leaves);
    }

    // 2.9 精简加载 4 个独立互不重复主题空间（lab 已升级为 12m 双开间旗舰工坊，不再加载旧 work）
    const roomIds = ['lab', 'courtyard', 'notes', 'about'];
    const loadedRooms = await loadBootPhase(56, 80, roomIds.map(id => loadBakedRoom(id, architecturalEnvironment)));
    for (let i = 0; i < roomIds.length; i++) {
      const res = loadedRooms[i];
      if (!res) continue;
      unitBody.add(res.body);
      unitRoof.add(res.roof);
      roomManifests[roomIds[i]] = res.manifest;
    }

    // 加载 4 扇 2.9 新版实体门（01 Lab & Works / 02 Thinking / 03 Research / 04 About）
    const doorTemplates = {};
    await loadBootPhase(80, 88,
      zones.map(async z => {
        const g = await loadGLB(`scenes/doors/door_${z.id}_v33.glb?v=333`);
        g.scene.traverse(o => {
          if (!o.isMesh) return;
          const nm = o.name || '';
          const old = o.material;
          const map = old?.map || null;
          if (/DoorArtFront|DoorArtBack/i.test(nm)) {
            o.material = new T.MeshLambertMaterial({
              map,
              color: 0xf4eee2,
              emissive: new T.Color(0x000000),
              emissiveIntensity: 0,
              side: T.DoubleSide,
            });
            o.userData.doorFace = true;
          } else {
            if (map) { map.encoding = T.sRGBEncoding; map.anisotropy = maxAniso; }
            applyArchitecturalReflections(o, architecturalEnvironment);
          }
          o.userData.doorId = z.id;
          o.userData.doorLeaf = true;
        });
        attachDoorLabel(g.scene, z);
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
        pivot.position.set(isWest ? -2.06 : 2.06, 0.005, z.z + 0.95);
        pivot.userData = {
          door: true,
          doorId: z.id,
          side: z.side,
          stationZ: z.z,
          baseYaw: Math.PI * 0.5,
          openSign: isWest ? -1 : 1,
          angle: 0,
          isOpen: false,
          hoverGlow: 0,
          handlePress: 0,
          handleMeshes: [],
          faceMats: [],
        };
        pivot.rotation.y = pivot.userData.baseYaw;
        const doorClone = doorTemplates[z.id].clone(true);
        const label = doorClone.getObjectByName('DoorEditorialLabel');
        const labelMap = label.material.uniforms.uMap.value;
        label.material = label.material.clone();
        // ShaderMaterial.clone also clones textures. All recycled doors share the original print.
        label.material.uniforms.uMap.value = labelMap;
        pivot.userData.label = label;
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

      const loopGroup = loopGltf.scene.clone(true);
      loopGroup.position.z = LOOP_PORTAL_Z + .72;
      const loop = {
        group: loopGroup,
        leaves: ['L', 'R'].map(side => loopGroup.getObjectByName(`DoorPivot_${side}`)),
        grips: [],
        angle: 0,
        press: 0,
        approachSide: 0,
      };
      loopGroup.traverse(o => {
        if (o.name.startsWith('LoopGrip')) loop.grips.push(o);
      });
      group.add(body, roof, loopGroup);
      scene.add(group);
      pool.push({ group, body, roof, doors, loop, index: null });
    }

    for (let i = 0; i < 4; i++) {
      const farSeg = distantTemplate.clone(true);
      farSeg.visible = false;
      scene.add(farSeg);
      distantSegments.push(farSeg);
    }

    // Start drawing after the assets are ready. If ANGLE is restoring a device,
    // keep the loader in place until the full scene has rendered successfully.
    await loadBootPhase(88, 94, [heroCollage.load(renderer), document.fonts.ready]);
    const warmStart = performance.now();
    syncSegments(ORIGIN, true);
    applyOverviewCameraInstant();
    await new Promise(resolve => {
      onFirstFrame = resolve;
      sceneReadyToRender = true;
    });
    warmupMs = Math.round(performance.now() - warmStart);
    assetsReady = true;
    bootMs = Math.round(performance.now() - bootStartMs);
    reportBoot(100);
    loader.setAttribute('aria-busy', 'false');
    if (!loader.classList.contains('done')) {
      if (!reduced) loader.classList.add('is-tearing');
      foley.play('tear');
      loader.classList.add('done');
    }
    handleHashRoute(true);
  }

  /* ==================== 6. 统一相机状态机与纯第一人称 Explore 集成 ==================== */
  let camState = 'Overview';
  let mode = 'overview'; // overview | doorstep | guided | room | explore | reading
  let navMode = 'guided'; // 首次访问默认 Guided 空间导览
  let p = 0;
  let targetP = 0;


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
    baseAz: 0.62,
    baseEl: 0.52,
    targetAz: 0.62,
    targetEl: 0.52,
    targetRadius: overviewDesktopRadius(),
  };

  let pointerX = 0;
  let pointerY = 0;
  let corridorParallaxX = 0;
  let corridorParallaxY = 0;
  let doorGlanceX = 0;
  let lastCorridorWheelAt = 0;
  const DOOR_DETENT_PEAK = 3.15;
  const DOOR_DETENT_HALF = 1.65;
  const DOOR_DETENT_DAMP = 0.62; // 门前黄金区滚轮步长平滑降至 0.38x，柔缓冲不卡死
  const DOOR_PASSIVE_GLANCE_DEG = 2.8; // 被动引导看门偏头严格 < 3°
  const DOOR_SNAP_HALF = 0.90; // 停滚轻磁吸捕获区：ahead ∈ [2.25, 4.05]
  let doorPause = null;
  let activeDoorTarget = null;
  const doorFocus = {
    state: 'IDLE',
    doorKey: null,
    roomId: null,
    worldZ: null,
    ahead: 99,
    doorPivot: null,
    previewScreenRect: null,
    doorAngleDeg: 0,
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

  function curvePoint(t) {
    const z = ORIGIN - PERIOD * t;
    const y = EYE + (FOYER_EYE - EYE) * (1 - smoothstep(0, FOYER_CLEAR_DISTANCE, ENTRANCE_VIEW_Z - z));
    return V(0, y, z);
  }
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

  function startTransition({ duration, fromPos, midPos, cubicPos = null, samplePose = null, toPos, fromLook, midLook = null, toLook, fromFov, toFov, fromOffset, toOffset, stateDuring = 'RoomTransition', onProgress, onDone }) {
    transitionSeq++;
    const id = transitionSeq;
    const dur = reduced ? 0.01 : duration;
    camState = stateDuring;
    hideObjectTag(true);
    interactionMgr.clearHover();
    exploreCtrl.clearInput();
    transition = {
      id,
      elapsed: 0,
      duration: dur,
      fromPos: fromPos.clone(),
      midPos: (midPos || fromPos.clone().lerp(toPos, 0.5)).clone(),
      cubicPos: cubicPos ? cubicPos.map(pt => pt.clone()) : null,
      samplePose,
      stateDuring,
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
      || !roomDrawerEl.hidden || spacesMap.isOpen || paperTransitionActive;
  }

  function syncExploreUI() {
    const isExp = mode === 'explore' && !transition;
    const blocked = isOverlayBlocking3D();
    const isMob = innerWidth < 780;
    const showCrosshair = isExp && !blocked && exploreCtrl.pointerLocked && !isMob;
    exploreCrosshair.hidden = !showCrosshair;
    $('#exploreKeys').hidden = !showCrosshair;

    // 主动门控条：点击 Explore 直接在同事件申请锁定；成功或申请中不显示额外提示条；
    // 仅在浏览器拒绝、不支持或主动 Esc 释放时轻柔显现降级提示条（绝不阻断 WASD 与左键拖动环视，不含 180°/360° 视角选择按钮）
    const showGate = isExp && !blocked && !exploreCtrl.pointerLocked && !exploreCtrl.pendingPointerLock && !isMob;
    exploreGate.hidden = !showGate;
    // 移动端 Explore 显示方向垫与跳跃键（不强制 Pointer Lock）
    mobilePad.hidden = !(isExp && !blocked && isMob);

    // Explore 漫游进某房间时，顶部 #roomBar 同步允许查看本室全部内容
    if (isExp) {
      const station = STORE.getRoom(exploreCtrl.currentZoneId);
      $('#roomBar').hidden = !station;
      if (station) {
        const z = nearestWorldZ(station.z, exploreCtrl.feetPos.z);
        if (room?.station !== station || room.z !== z || !room.position || !room.target || room.fov !== camera.fov) {
          room = { station, z, position: pos.clone(), target: look.clone(), fov: camera.fov };
        }
        document.body.dataset.room = station.id;
      } else {
        room = null;
        activeDoorTarget = null;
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
    if (primaryBtn) primaryBtn.textContent = navMode === 'explore' ? '推门自由探索' : '推门步入工坊';
    const hintText = $('#overviewHintText');
    if (hintText) {
      hintText.textContent = navMode === 'explore'
        ? '移动鼠标观察建筑 · 按 WASD 或点击进入第一人称空间'
        : '移动鼠标观察建筑 · 滚动进入长廊 · 按 WASD 自由探索';
    }
    if (!applyNow || mode === 'reading' || isOverlayBlocking3D()) return;

    if (navMode === 'explore') {
      // 2.6 P0：在同一用户交互事件中同步预申请 Pointer Lock，防止异步转场后浏览器拒绝锁定
      const shouldReqLock = opts.requestLock !== false;
      if (shouldReqLock && mode !== 'overview') {
        exploreCtrl.requestLock({ allowBeforeActive: true });
      }
      if (mode === 'overview') {
        enterCorridorFromOverview({ enterExploreAfter: true });
      } else if (mode === 'doorstep') {
        enterFromDoorstep(true);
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
      enterCorridorFromOverview({ enterExploreAfter: true, continueInside: true, initialKey: k });
      return;
    }
    if (mode === 'doorstep') {
      if (k === 'w') enterFromDoorstep(true, k);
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
          const sp = roomStopPose(st, wz, i);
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
    if (newMode !== 'room' || activeRoom?.id !== lastGuideNavRoomId) clearRoomGuideScroll();
    if (newMode !== 'guided') doorPause = null;
    if ((mode === 'overview') !== (newMode === 'overview')) setOverviewLighting(newMode === 'overview');
    mode = newMode;
    if (!transition) {
      if (newMode === 'overview') camState = 'Overview';
      else if (newMode === 'doorstep') camState = 'Doorstep';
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
    entranceCardButton.hidden = newMode !== 'doorstep';
    $('#roomBar').hidden = !inRoom;
    const isl = $('#island');
    if (isl) isl.hidden = isOverview || newMode === 'reading' || newMode === 'doorstep';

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

  function enterCorridorFromOverview({ enterExploreAfter = false, continueInside = false, initialKey = null } = {}) {
    if (!assetsReady || mode !== 'overview' || transition) return;
    room = null;
    const fromPos = pos.clone();
    const fromLook = look.clone();
    const outsideHigh = V(fromPos.x * 0.62, Math.max(8.5, fromPos.y * 0.90), Math.max(12, fromPos.z));
    const outsideLow = V(0, 1.66, 7.4);
    dismissOverviewGuide();
    hideOverviewPreview();
    collapseIsland(true);
    exploreCtrl.leave();
    foyerPassedOnce = false;
    overviewDoorHovered = false;
    doorstepX = doorstepY = pointerX = pointerY = 0;
    entranceDoorTargetAngle = 26 * DEG;
    doorstepWheelAt = -Infinity;
    doorstepExploreAfter = enterExploreAfter;
    setModeUI('doorstep');
    entranceCardButton.disabled = true;
    startTransition({
      duration: 1.10,
      fromPos, fromLook, toPos: DOORSTEP, toLook: DOORSTEP_LOOK,
      toFov: DOORSTEP_FOV,
      stateDuring: 'DoorstepDescent',
      samplePose: (progress, cameraPos, cameraLook) => {
        const t = smoothstep(0, 1, progress);
        cameraPos.copy(evalCubic(fromPos, outsideHigh, outsideLow, DOORSTEP, t));
        cameraLook.lerpVectors(fromLook, DOORSTEP_LOOK, t);
      },
      onProgress: t => {
        if (t >= 0.32) syncSegments(ENTRANCE_VIEW_Z, false);
      },
      onDone: () => {
        camState = 'Doorstep';
        entranceCardButton.disabled = false;
        if (continueInside) enterFromDoorstep(enterExploreAfter, initialKey);
      },
    });
  }

  function enterFromDoorstep(enterExploreAfter = doorstepExploreAfter || navMode === 'explore', initialKey = null) {
    if (mode !== 'doorstep' || transition) return;
    foley.play('wood');
    highlightEntrance(false);
    doorstepExploreAfter = false;
    hasEnteredCorridor = true;
    foyerPassedOnce = false;
    heroCollage.reset();
    p = targetP = progressFor(ENTRANCE_VIEW_Z);
    const toPos = curvePoint(p);
    const toLook = toPos.clone().add(V(0, 0, -14));
    const fromPos = pos.clone();
    const fromLook = look.clone();
    const fromAngle = entranceDoorAngle;
    corridorParallaxX = corridorParallaxY = doorGlanceX = 0;
    pointerX = pointerY = 0;
    entranceArrival = 0;
    entranceDoorTargetAngle = ENTRANCE_OPEN_ANGLE;
    setModeUI('guided');
    startTransition({
      duration: 1.15,
      fromPos, fromLook, toPos, toLook,
      toFov: innerWidth < 780 ? 58 : 48,
      stateDuring: 'EntranceFlyIn',
      samplePose: (progress, cameraPos, cameraLook) => {
        const t = smoothstep(0, 1, progress);
        cameraPos.lerpVectors(fromPos, toPos, t);
        cameraPos.x = fromPos.x * (1 - smoothstep(0, 0.2, progress));
        cameraLook.lerpVectors(fromLook, toLook, t);
      },
      onProgress: t => {
        entranceArrival = t;
        entranceDoorAngle = lerp(fromAngle, ENTRANCE_OPEN_ANGLE, smoothstep(0.04, 0.51, t));
      },
      onDone: () => {
        entranceArrival = null;
        if (enterExploreAfter) {
          activateFirstPersonExplore({ preserveLockFailure: true, initialKey, fromWASD: Boolean(initialKey) });
          if (initialKey) setTimeout(() => exploreCtrl.keys.delete(initialKey), 220);
        } else camState = 'GuidedCorridor';
      },
    });
  }

  function jumpToWaypoint(waypointId) {
    const wp = STORE.waypoints[waypointId];
    if (!wp || transition) return;
    closeAllOverlays(true);
    const wasOverview = mode === 'overview';
    const wasExplore = mode === 'explore';
    if (wasOverview && waypointId === 'entrance') {
      enterCorridorFromOverview({ enterExploreAfter: navMode === 'explore', continueInside: true });
      return;
    }
    if (wasExplore) exploreCtrl.leave();
    room = null;
    p = targetP = progressFor(wp.z);
    hasEnteredCorridor = true;

    const toEntrance = waypointId === 'entrance';
    foyerPassedOnce = !toEntrance;
    if (toEntrance) {
      entranceDoorTargetAngle = ENTRANCE_OPEN_ANGLE;
      heroCollage.reset();
    }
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
      toFov: innerWidth < 780 ? 58 : toEntrance ? 48 : 44,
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
    entranceDoorTargetAngle = 0;
    entranceArrival = null;
    overviewDoorHovered = false;
    resetDoorFocus();
    hideRoomWelcome(true);
    const compact = isCompactOverview();
    orbit.targetRadius = compact ? (innerWidth < 780 ? 52.0 : 48.0) : overviewDesktopRadius();
    orbit.targetEl = compact ? 0.62 : 0.52;
    orbit.targetAz = orbit.baseAz;
    orbit.baseEl = orbit.targetEl;
    const toPos = getOrbitPos(orbit.targetAz, orbit.targetEl, orbit.targetRadius);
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
        orbit.az = orbit.targetAz;
        orbit.el = orbit.targetEl;
        orbit.radius = orbit.targetRadius;
        camState = 'Overview';
        syncSegments(ORIGIN, true);
      },
    });
  }

  // 2.9 四大主题空间统一多视点导览配置（01 造物工坊支持 12m 双开间穿拱 5 视点！）
  const COURTYARD_GUIDED_STOPS = [
    { id: 'overview', label: '南展板与庭院视野', position: [4.87, 2.00, -14.14], target: [2.66, 1.63, -13.98], fov: 58, mobileFov: 80 },
    { id: 'exhibits', label: '西墙核心长文双联', position: [5.78, 1.64, -19.34], target: [2.66, 1.54, -19.34], fov: 64, mobileFov: 100 },
    { id: 'archive', label: '北思考阅读台', position: [5.88, 2.14, -18.53], target: [6.94, .91, -18.53], fov: 55, mobileFov: 86 },
    { id: 'sculpture', label: '南思考阅读台与归廊', position: [5.88, 2.15, -14.54], target: [6.94, .91, -14.54], fov: 55, mobileFov: 86 },
  ];

  const ROOM_GUIDED_STOPS = {
    lab: [
      { id: 'overview', label: '空间全览与转角清窗', position: [-2.68, 1.56, -10.35], target: [-5.75, 1.45, -7.64], fov: 62, mobileFov: 69 },
      { id: 'guided-reading', label: '主工作台与原型手稿', position: [-3.89, 1.62, -5.51], target: [-5.13, 1.14, -3.92], fov: 55, mobileFov: 68 },
      { id: 'workflow-sandbox', label: '实验展墙与书架陈列', position: [-4.57, 1.72, -4.72], target: [-6.92, 1.94, -4.98], fov: 55, mobileFov: 66 },
      { id: 'ai-workflow-delivery', label: '实践案例墙', position: [-4.40, 1.64, -10.03], target: [-6.97, 1.72, -10.04], fov: 59, mobileFov: 70 },
    ],
    courtyard: COURTYARD_GUIDED_STOPS,
    notes: [
      { id: 'overview', label: '阅览室总览', position: [-2.51, 1.64, -22.27], target: [-6.69, 1.64, -21.71], fov: 54, mobileFov: 66 },
      { id: 'shelf', label: '产品研究书墙', position: [-3.48, 1.63, -22.02], target: [-6.76, 1.62, -22.00], fov: 54, mobileFov: 60 },
      { id: 'desk', label: '拱窗阅读台', position: [-4.04, 1.45, -21.03], target: [-5.73, 0.90, -19.58], fov: 48, mobileFov: 58 },
    ],
    about: [
      { id: 'overview', label: '品牌展厅总览', position: [-2.65, 1.54, -28.00], target: [-6.80, 1.56, -28.00], fov: 56, mobileFov: 66 },
      { id: 'poster', label: '个人档案海报', position: [-4.22, 2.08, -28.00], target: [-6.98, 2.12, -28.00], fov: 44, mobileFov: 58 },
      { id: 'growth-book', label: '成长编年册', position: [-5.18, 1.38, -28.00], target: [-6.50, 0.92, -28.00], fov: 42, mobileFov: 54 },
    ],
  };

  let roomGuideWheelTimer = 0;
  let roomGuideWheelDelta = 0;
  let roomBoundary = null;
  const ROOM_EXIT_COOLDOWN = 650;
  const ROOM_WHEEL_GAP = 150;

  function clearRoomGuideScroll() {
    clearTimeout(roomGuideWheelTimer);
    roomGuideWheelDelta = 0;
    roomBoundary = null;
  }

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

  function courtyardHeading(position, target) {
    const offset = target.clone().sub(position);
    return [Math.atan2(offset.x, -offset.z), Math.atan2(offset.y, Math.hypot(offset.x, offset.z))];
  }

  function aimCourtyardTurn(cameraPos, cameraLook, from, to, t) {
    const yaw = lerp(from[0], to[0], t);
    const pitch = lerp(from[1], to[1], t);
    cameraLook.copy(cameraPos).add(V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)));
  }

  let lastGuideNavRoomId = null;
  let usedRoomGuideWheel = false;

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

    if (lastGuideNavRoomId !== rid || nav.children.length !== stops.length + 1) {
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
      const wheel = document.createElement('span');
      wheel.className = 'room-wheel-hint';
      wheel.innerHTML = '<span aria-hidden="true">↕</span><span class="room-wheel-label">滚轮切换</span>';
      wheel.querySelector('.room-wheel-label').setAttribute('aria-live', 'polite');
      nav.append(wheel);
    }

    nav.classList.toggle('has-used-wheel', usedRoomGuideWheel);
    nav.classList.toggle('is-return-armed', Boolean(roomBoundary));
    const wheelLabel = nav.querySelector('.room-wheel-label');
    const wheelCopy = roomBoundary ? (roomBoundary.direction > 0 ? '继续下滑返回长廊' : '继续上滑返回长廊') : '滚轮切换';
    if (wheelLabel.textContent !== wheelCopy) wheelLabel.textContent = wheelCopy;
    const activeIndex = room.guideIndex ?? 0;
    nav.classList.toggle('is-below-case-wall', rid === 'lab' && stops[activeIndex].id === 'ai-workflow-delivery');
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

    clearRoomGuideScroll();
    const dest = roomStopPose(room.station, room.z, nextIndex);
    const fromPos = pos.clone();
    const fromLook = look.clone();
    const inCourtyard = room.station.id === 'courtyard';
    const midPos = fromPos.clone().lerp(dest.position, 0.5).add(V(0, inCourtyard ? 0.10 : 0.06, 0));
    const midLook = fromLook.clone().lerp(dest.target, 0.5);
    const fromHeading = inCourtyard && courtyardHeading(fromPos, fromLook);
    const toHeading = inCourtyard && courtyardHeading(dest.position, dest.target);
    const turnAtNorth = inCourtyard && Math.min(nextIndex, room.guideIndex) === 1 && Math.max(nextIndex, room.guideIndex) === 2;
    if (turnAtNorth) midPos.z -= .38;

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
      duration: turnAtNorth ? 1.05 : 0.78,
      fromPos,
      midPos,
      toPos: dest.position,
      fromLook,
      midLook,
      samplePose: inCourtyard ? (progress, cameraPos, cameraLook) => {
        const t = easeInOutQuint(progress);
        cameraPos.copy(evalQuadratic(fromPos, midPos, dest.position, t));
        aimCourtyardTurn(cameraPos, cameraLook, fromHeading, toHeading, t);
      } : null,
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
    if (!room || mode !== 'room' || navMode !== 'guided' || transition || Math.abs(deltaY) < 8) return;
    const stops = getStopsForRoom(room.station.id);
    if (!stops || stops.length <= 1) {
      leaveRoom();
      return;
    }

    const direction = Math.sign(deltaY);
    const index = room.guideIndex ?? 0;
    if (index + direction < 0 || index + direction >= stops.length) {
      clearTimeout(roomGuideWheelTimer);
      roomGuideWheelDelta = 0;
      const now = performance.now();
      if (roomBoundary?.direction !== direction) {
        roomBoundary = { direction, armedAt: now, lastWheelAt: now };
        syncCourtyardGuideNav();
      } else {
        const freshGesture = now - roomBoundary.lastWheelAt >= ROOM_WHEEL_GAP;
        if (freshGesture && now - roomBoundary.armedAt >= ROOM_EXIT_COOLDOWN) {
          leaveRoom();
          return;
        }
        roomBoundary.lastWheelAt = now;
      }
      return;
    }

    roomBoundary = null;
    roomGuideWheelDelta = clamp(roomGuideWheelDelta + deltaY, -2800, 2800);
    clearTimeout(roomGuideWheelTimer);
    roomGuideWheelTimer = setTimeout(() => {
      const accumulated = roomGuideWheelDelta;
      roomGuideWheelDelta = 0;
      if (!room || mode !== 'room' || navMode !== 'guided' || transition || !accumulated || isOverlayBlocking3D()) return;
      if (setRoomGuideStop((room.guideIndex ?? 0) + Math.sign(accumulated))) usedRoomGuideWheel = true;
    }, ROOM_WHEEL_GAP);
  }

  function enterRoom(roomId, { enterExploreAfter = null, pushHistory = true, doorWorldZ = null, fromDoorPreview = false, showWelcome = true, paperArrival = false } = {}) {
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
    hideDoorPreview();
    hideRoomWelcome(true);

    const wasOverview = mode === 'overview';
    const wasExplore = mode === 'explore';
    const wasGuided = mode === 'guided';
    foyerPassedOnce = true;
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

    // 2.6 状态机：ENTERING 态 + 仅当前目标门执行进入开启动画
    doorFocus.state = 'ENTERING';
    doorFocus.roomId = station.id;
    doorFocus.worldZ = worldZ;
    doorFocus.doorKey = `${station.id}@${worldZ.toFixed(2)}`;

    activeDoorTarget = { roomId: station.id, worldZ, entering: true, leaving: false, progress: 0 };
    if (!paperArrival) foley.play('wood');

    const doorwayMid = wasOverview
      ? V(station.side < 0 ? 1.8 : 4.2, 6.2, worldZ + 3.2)
      : V(station.side * 1.05, 1.54, worldZ + 0.12);

    // 2.6 Guided 穿门路径：门打开与相机穿门适当重叠，穿过真实门洞中心 (x = ±2.06, z = worldZ)，不穿墙、不穿门板、不停顿
    const useDoorwayCubic = !wasOverview && Math.abs(pos.z - worldZ) < 12.0;
    const originSide = pos.x * station.side;
    const crossX = 2.34 * station.side;
    const crossZ = worldZ + (station.id === 'courtyard' ? 0.35 : 0);
    const doorEntryPath = useDoorwayCubic && originSide < 1.8 && !paperArrival ? (t, cameraPos, cameraLook) => {
      const lip = V(crossX, 1.58, crossZ);
      const staging = V(station.side * 0.87, 1.56, crossZ + 0.19);
      const slide = smoothstep(0, 1, t);
      if (slide < 0.55) {
        cameraPos.copy(evalQuadratic(transition.fromPos, staging, lip, slide / 0.55));
      } else {
        const aim = station.id === 'courtyard' ? V(4.03, 1.62, crossZ) : lip.clone().lerp(dest.position, 0.5);
        cameraPos.copy(evalQuadratic(lip, aim, dest.position, (slide - 0.55) / 0.45));
      }
      cameraLook.lerpVectors(transition.fromLook, dest.target, slide);
    } : null;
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
      duration: paperArrival ? 0.01 : wasOverview ? 1.05 : (fromDoorPreview ? 1.08 : 0.96),
      fromPos: pos,
      midPos: doorwayMid,
      cubicPos,
      samplePose: doorEntryPath,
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

  function roomExitControls(from, to, currentRoom) {
    const side = currentRoom?.station.side ?? Math.sign(from.x);
    if (!currentRoom || from.x * side < 2.46) {
      return [from.clone().lerp(to, 1 / 3), from.clone().lerp(to, 2 / 3)];
    }

    const doorway = currentRoom.z + (side > 0 ? .22 : .10);
    const frontLab = currentRoom.station.id === 'lab' && from.z > currentRoom.z + 3.14;
    const first = V(frontLab ? -5.30 : lerp(from.x, side * 2.35, .56), lerp(from.y, to.y, .74),
      lerp(from.z, doorway, .72));
    const second = V(side * .71, to.y, doorway);
    // Solve for the point where the cubic crosses the wall, then fit both
    // handles so the camera passes through the middle of the real opening.
    let near = 0;
    let far = 1;
    for (let i = 0; i < 14; i++) {
      const t = (near + far) / 2;
      if (evalCubic(from, first, second, to, t).x * side > 2.20) near = t;
      else far = t;
    }
    const t = (near + far) / 2;
    const a = 3 * (1 - t) ** 2 * t;
    const b = 3 * (1 - t) * t ** 2;
    const shift = (doorway - evalCubic(from, first, second, to, t).z) / (a * a + b * b);
    first.z += shift * a;
    second.z += shift * b;
    return [first, second];
  }

  // A single time curve with zero velocity and acceleration at both joins.
  function smootherstep(t) {
    return t ** 3 * (10 - 15 * t + 6 * t * t);
  }

  function leaveRoom() {
    if (transition) return;
    if (!room && mode !== 'room' && mode !== 'explore') return;
    closeAllOverlays(true);
    hideRoomWelcome(true);
    const curRoom = room;
    const from = pos.clone();
    const fromLook = look.clone();
    const returnZ = curRoom ? clamp(curvePoint(roomReturnP).z, curRoom.z - 3.6, curRoom.z + 3.6) : from.z;
    const restoreP = progressFor(returnZ);
    const restorePos = curvePoint(restoreP);
    const restoreLook = restorePos.clone().add(V(0, 0, -14));
    const [first, second] = roomExitControls(from, restorePos, curRoom);
    const [yaw, pitch] = courtyardHeading(from, fromLook);
    const startYaw = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), -yaw);
    const corridorYaw = new T.Quaternion();
    const heading = new T.Quaternion();
    const tilt = new T.Quaternion();
    const xAxis = V(1, 0, 0);
    const forward = V(0, 0, -1);

    if (mode === 'explore') exploreCtrl.leave();
    activeDoorTarget = curRoom
      ? { roomId: curRoom.station.id, worldZ: curRoom.z, entering: false, leaving: true, progress: 0 }
      : null;

    room = null;
    p = targetP = restoreP;
    corridorParallaxX = corridorParallaxY = 0;
    resetDoorFocus();
    setModeUI('guided');
    clearUrlHashIfManaged();

    startTransition({
      duration: 1.45,
      fromPos: from,
      toPos: restorePos,
      fromLook,
      toLook: restoreLook,
      samplePose: (progress, cameraPos, cameraLook) => {
        cameraPos.copy(evalCubic(from, first, second, restorePos, smootherstep(progress)));
        const turn = smootherstep(clamp((progress - .08) / .92, 0, 1));
        const level = pitch * (1 - smootherstep(clamp(progress / .51, 0, 1)));
        heading.copy(startYaw).slerp(corridorYaw, turn).multiply(tilt.setFromAxisAngle(xAxis, level));
        cameraLook.copy(forward).applyQuaternion(heading).multiplyScalar(14).add(cameraPos);
      },
      fromFov: camera.fov,
      toFov: innerWidth < 780 ? 58 : 44,
      onProgress: t => {
        if (activeDoorTarget) activeDoorTarget.progress = t;
      },
      onDone: () => {
        activeDoorTarget = null;
        camState = 'GuidedCorridor';
        syncSegments(restorePos.z, false);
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
      foley.play('index');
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
      foley.play('index');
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
    const colGap = (a, b) => [a.id, b.id].includes('notes') && [a.id, b.id].includes('about') ? 29 : 14;
    const topBandY = 146;

    for (const it of byX) {
      it.lx = clamp(it.ax - it.w * 0.5, bandLeft, bandRight - it.w);
    }
    for (let i = 1; i < byX.length; i++) {
      const prev = byX[i - 1];
      if (byX[i].lx < prev.lx + prev.w + colGap(prev, byX[i])) {
        byX[i].lx = prev.lx + prev.w + colGap(prev, byX[i]);
      }
    }
    if (byX.length && byX[byX.length - 1].lx + byX[byX.length - 1].w > bandRight) {
      let over = byX[byX.length - 1].lx + byX[byX.length - 1].w - bandRight;
      for (let i = byX.length - 1; i >= 0; i--) {
        byX[i].lx = Math.max(bandLeft, byX[i].lx - over);
        if (i > 0 && byX[i - 1].lx + byX[i - 1].w + colGap(byX[i - 1], byX[i]) > byX[i].lx) {
          over = byX[i - 1].lx + byX[i - 1].w + colGap(byX[i - 1], byX[i]) - byX[i].lx;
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

  /* ==================== 8. 底部空间导航 ==================== */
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
  const islandList = $('#islandList');
  let islandExpanded = false;
  let islandCloseTimer = 0;

  for (const node of ISLAND_NODES) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'island-item';
    item.dataset.node = node.id;
    item.dataset.room = node.id;
    item.setAttribute('role', 'listitem');
    item.innerHTML = `<span class="island-item-en">${node.label}</span><span class="island-item-zh">${node.zh}</span>`;
    item.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse') showIslandPreview(node);
    });
    item.addEventListener('focus', () => showIslandPreview(node));
    item.addEventListener('click', () => {
      collapseIsland(true);
      if (node.id === 'corridor') {
        if (mode === 'room' || mode === 'explore') leaveRoom();
        else if (mode === 'overview') enterCorridorFromOverview();
        else {
          pointerX = pointerY = 0;
        }
      } else {
        enterRoom(node.id);
      }
    });
    islandList.append(item);
  }

  function showIslandPreview(node) {
    if (islandEl.hidden) return;
    clearTimeout(islandCloseTimer);
    islandExpanded = true;
    $('#islandPreviewImg').src = node.doorImg;
    $('#islandPreviewTitle').textContent = `${node.label} · ${node.zh}`;
    $('#islandPreviewDesc').textContent = node.shortDesc || node.shortPreview || '';
    islandEl.classList.add('is-expanded', 'has-preview');
  }

  function hideIslandPreview() {
    islandEl.classList.remove('has-preview');
  }

  function expandIsland() {
    clearTimeout(islandCloseTimer);
    if (islandExpanded || islandEl.hidden) return;
    const activeNode = ISLAND_NODES.find(n => n.id === currentIslandNodeId()) || ISLAND_NODES[0];
    showIslandPreview(activeNode);
  }

  function collapseIsland(immediate = false) {
    clearTimeout(islandCloseTimer);
    const doClose = () => {
      islandExpanded = false;
      islandEl.classList.remove('is-expanded', 'has-preview');
    };
    if (immediate) doClose();
    else islandCloseTimer = setTimeout(doClose, 180);
  }

  islandEl.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse') {
      collapseIsland(false);
    }
  });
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
    islandList.querySelectorAll('.island-item').forEach(btn => {
      const active = btn.dataset.node === activeId;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'location');
      else btn.removeAttribute('aria-current');
    });
  }

  /* ==================== 9. Corridor door previews ==================== */
  const doorPreviewEl = $('#doorPreview');
  const dpCodeEl = $('#dpCode');
  const dpTitleEl = $('#dpTitle');
  const dpDescEl = $('#dpDesc');
  const dpEnterBtn = $('#dpEnterBtn');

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
  let doorPreviewPlaque = null;

  function clearDoorPreview() {
    doorPreviewEl.hidden = true;
    doorPreviewPlaque = null;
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

  function hideDoorPreview(immediate = false) {
    if (doorPreviewEl.hidden) return;
    doorPreviewEl.classList.remove('is-visible');
    doorPreviewEl.inert = true;
    doorFocus.previewScreenRect = null;
    if (immediate || reduced) {
      clearTimeout(doorPreviewHideTimer);
      doorPreviewHideTimer = 0;
      clearDoorPreview();
    } else if (!doorPreviewHideTimer) {
      doorPreviewHideTimer = setTimeout(() => {
        doorPreviewHideTimer = 0;
        clearDoorPreview();
      }, 200);
    }
  }

  function resetDoorFocus() {
    doorGlanceX = 0;
    Object.assign(doorFocus, {
      state: 'IDLE', doorKey: null, roomId: null, worldZ: null,
      ahead: 99, doorPivot: null, previewScreenRect: null, doorAngleDeg: 0,
    });
    hideDoorPreview(true);
  }

  function renderDoorPreviewCard(zone) {
    const plaque = doorFocus.doorPivot.userData.label;
    camera.updateMatrixWorld();
    const project = (x, y) => {
      const point = plaque.localToWorld(V(x, y, 0)).project(camera);
      return [(point.x + 1) * innerWidth / 2, (1 - point.y) * innerHeight / 2];
    };
    const [x, y] = project(0, 0);
    const halfWidth = DOOR_CARD_WIDTH / 2;
    const projectedWidth = Math.abs(project(halfWidth, 0)[0] - project(-halfWidth, 0)[0]);
    clearTimeout(doorPreviewHideTimer);
    doorPreviewHideTimer = 0;
    if (doorPreviewEl.dataset.room !== zone.id) {
      doorPreviewEl.dataset.room = zone.id;
      dpCodeEl.textContent = zone.num + ' / ' + zone.code;
      dpTitleEl.textContent = zone.zh;
      dpDescEl.textContent = zone.shortPreview || zone.shortDesc;
    }
    const opening = doorPreviewEl.hidden;
    doorPreviewPlaque = plaque;
    plaque.visible = false;
    doorPreviewEl.hidden = false;
    doorPreviewEl.inert = false;
    const width = clamp(projectedWidth, innerWidth < 780 ? 172 : 200, 330);
    doorPreviewEl.style.width = width + 'px';
    doorPreviewEl.style.left = x + 'px';
    doorPreviewEl.style.top = y + 'px';
    const height = doorPreviewEl.offsetHeight;
    doorPreviewEl.classList.add('is-visible');
    const left = x - width / 2;
    const top = y - height / 2;
    doorFocus.previewScreenRect = { left, top, width, height, right: left + width, bottom: top + height };
    if (opening) dpEnterBtn.focus({ preventScroll: true });
  }

  function handleDoorClick(roomId, clickedWorldZ = null) {
    if (transition || (mode !== 'guided' && mode !== 'explore')) return;
    const station = STORE.getRoom(roomId);
    if (!station) return;
    const worldZ = clickedWorldZ ?? nearestWorldZ(station.z, pos.z);
    const pivot = findDoorPivot(roomId, worldZ);
    if (!pivot) return;
    if (doorPause?.station.id === roomId && doorPause.worldZ === worldZ) return;
    const railP = doorPause?.railP ?? (mode === 'explore' ? progressFor(pos.z) : p);
    if (mode === 'explore') {
      exploreCtrl.leave();
      setModeUI('guided');
    }
    hideDoorPreview(true);
    const toPos = V(-station.side * 1.20, 1.58, worldZ + 1.19);
    const toLook = V(station.side * 1.53, 1.49, worldZ + .17);
    doorPause = { station, worldZ, railP, toPos, toLook };
    Object.assign(doorFocus, {
      state: 'ALIGNING', roomId, worldZ, doorKey: roomId + '@' + worldZ.toFixed(2), doorPivot: pivot,
    });
    startTransition({
      duration: .66, fromPos: pos, toPos, fromLook: look, toLook, fromFov: camera.fov, toFov: 66,
      stateDuring: 'DoorAlignment',
      onDone: () => {
        doorFocus.state = 'PAUSED';
        camState = 'DoorPause';
      },
    });
  }

  function confirmDoorPause() {
    if (!doorPause || transition) return;
    const { station, worldZ, railP } = doorPause;
    doorPause = null;
    p = targetP = railP;
    enterRoom(station.id, { doorWorldZ: worldZ, fromDoorPreview: true });
  }

  function cancelDoorPause(scrollStep = 0) {
    if (!doorPause) return;
    const { railP } = doorPause;
    doorPause = null;
    cancelTransition();
    hideDoorPreview();
    doorFocus.state = 'LEAVING';
    p = targetP = railP + scrollStep;
    const toPos = curvePoint(p);
    startTransition({
      duration: .57, fromPos: pos, toPos, fromLook: look, toLook: toPos.clone().add(V(0, 0, -14)),
      fromFov: camera.fov, toFov: innerWidth < 780 ? 58 : 44, stateDuring: 'DoorReturn',
      onDone: () => {
        resetDoorFocus();
        camState = 'GuidedCorridor';
        canvas.focus({ preventScroll: true });
      },
    });
  }

  dpEnterBtn.addEventListener('click', confirmDoorPause);
  $('#dpBackBtn').addEventListener('click', () => cancelDoorPause());
  doorPreviewEl.addEventListener('wheel', onSceneWheel, { passive: false });

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function getCorridorDoorDetent(z) {
    let best = null;
    for (const seg of pool) {
      if (!seg.group.visible) continue;
      for (const pivot of seg.doors) {
        const data = pivot.userData;
        const worldZ = data.stationZ + seg.group.position.z;
        const ahead = z - worldZ;
        const dist = Math.abs(ahead - DOOR_DETENT_PEAK);
        if (dist >= DOOR_DETENT_HALF) continue;
        if (!best || dist < best.dist) {
          const bell = 0.5 * (1 + Math.cos((Math.PI * dist) / DOOR_DETENT_HALF));
          best = {
            doorId: data.doorId,
            side: data.side,
            worldZ,
            ahead,
            dist,
            bell,
            damping: 1 - DOOR_DETENT_DAMP * bell,
            snapZ: worldZ + DOOR_DETENT_PEAK,
          };
        }
      }
    }
    return best;
  }

  function updateDoorFocus(dt) {
    const inFoyer = !foyerPassedOnce && ENTRANCE_VIEW_Z - pos.z < FOYER_CLEAR_DISTANCE;
    const allowed = !transition && !isOverlayBlocking3D() && !islandExpanded && !inFoyer;
    let choice = null;
    if (allowed) {
      for (const seg of pool) {
        if (!seg.group.visible) continue;
        for (const pivot of seg.doors) {
          const data = pivot.userData;
          const worldZ = data.stationZ + seg.group.position.z;
          const ahead = pos.z - worldZ;
          const distance = Math.hypot(pos.x - data.side * 2.06, ahead);
          if (distance >= 6.5 || ahead < (mode === 'guided' ? 0.3 : -1.6)) continue;
          const key = data.doorId + '@' + worldZ.toFixed(2);
          const hovered = hoveredDoorId === data.doorId && Math.abs(hoveredDoorWorldZ - worldZ) < 0.25;
          if (mode === 'explore' && !hovered && !exploreCtrl.pointerLocked) continue;
          if (mode === 'explore' && exploreCtrl.pointerLocked && !hovered) {
            const toDoor = V(data.side * 2.06, 1.45, worldZ).sub(pos).normalize();
            if (toDoor.dot(camera.getWorldDirection(V(0, 0, 0))) < 0.88) continue;
          }
          const score = hovered ? -1 : Math.abs(ahead - 3.8);
          if (!choice || score < choice.score) {
            choice = { pivot, worldZ, ahead, distance, key, hovered, score };
          }
        }
      }
    }

    const glanceDistance = 14;
    const hoverWeight = choice?.hovered && mode === 'guided'
      ? (1 - smoothstep(5.5, 6.5, choice.distance))
      : 0;
    let passiveWeight = 0;
    if (choice && mode === 'guided' && !choice.hovered) {
      const pDist = Math.abs(choice.ahead - DOOR_DETENT_PEAK);
      if (pDist < 1.60) {
        passiveWeight = 0.5 * (1 + Math.cos((Math.PI * pDist) / 1.60));
      }
    }
    const side = choice?.pivot.userData.side || 0;
    const hoverGlanceX = side * Math.tan(6 * DEG) * glanceDistance * hoverWeight;
    const passiveGlanceX = side * Math.tan(DOOR_PASSIVE_GLANCE_DEG * DEG) * glanceDistance * passiveWeight;
    const targetGlanceX = hoverWeight > 0 ? hoverGlanceX : passiveGlanceX;
    const rate = Math.abs(targetGlanceX) > Math.abs(doorGlanceX) && targetGlanceX * doorGlanceX >= 0 ? 2.4 : 4.2;
    doorGlanceX = lerp(doorGlanceX, reduced ? 0 : targetGlanceX, 1 - Math.exp(-dt * rate));
    if (!choice) {
      doorFocus.state = 'IDLE';
      doorFocus.doorKey = doorFocus.roomId = doorFocus.worldZ = doorFocus.doorPivot = null;
      doorFocus.ahead = 99;
      hideDoorPreview();
      return null;
    }

    const zone = STORE.getRoom(choice.pivot.userData.doorId);
    Object.assign(doorFocus, {
      state: choice.hovered ? 'HOVERED' : 'APPROACHING',
      roomId: zone.id, worldZ: choice.worldZ, doorKey: choice.key,
      doorPivot: choice.pivot, ahead: choice.ahead,
    });
    return choice;
  }

  const cardForward = V(0, 0, 0);
  const cardToDoor = V(0, 0, 0);

  function updateDoors(dt, now) {
    const isGuided = mode === 'guided' && !transition;
    const isOverview = mode === 'overview';
    const isExplore = mode === 'explore' && !transition;
    const isRoomOrDoorTrans = mode === 'room' || Boolean(activeDoorTarget && (activeDoorTarget.entering || activeDoorTarget.leaving));
    const showCards = !isOverlayBlocking3D() && (isGuided || Boolean(doorPause)
      || (isExplore && exploreCtrl.currentZoneId === 'corridor'));

    if (isExplore && showCards) cardForward.subVectors(look, pos).normalize();
    for (const seg of pool) {
      for (const door of seg.doors) {
        const d = door.userData;
        const worldZ = d.stationZ + seg.group.position.z;
        const ahead = pos.z - worldZ;
        const doorX = d.side * 2.06;
        const floorDistance = Math.hypot(pos.x - doorX, ahead);
        cardToDoor.set(doorX - pos.x, 1.49 - pos.y, -ahead);
        const distToDoor = cardToDoor.length();
        const facing = isExplore && showCards && distToDoor > 0
          ? cardForward.dot(cardToDoor) / distToDoor
          : 0;
        const isHovered = hoveredDoorId === d.doorId
          && (hoveredDoorWorldZ === null || Math.abs(worldZ - hoveredDoorWorldZ) < 3.0)
          && floorDistance < 10.5;
        const doorKeyNow = `${d.doorId}@${worldZ.toFixed(2)}`;
        const isFocused = doorFocus.doorKey === doorKeyNow;
        const activeCard = showCards && seg.group.visible
          && (!doorPause || isFocused) && d.label !== doorPreviewPlaque;
        const uniforms = d.label.material.uniforms;
        if (d.cardDoorKey !== doorKeyNow || !activeCard) {
          d.cardDoorKey = doorKeyNow;
          d.cardShown = false;
          d.cardStart = undefined;
          d.cardReveal = 0;
          d.cardOpacity = 1;
          uniforms.uTime.value = 0;
        }
        const inRevealRange = isExplore
          ? facing > EXPLORE_CARD_FACING && distToDoor <= (d.cardShown ? EXPLORE_CARD_FAR : EXPLORE_CARD_NEAR)
          : ahead > DOOR_CARD_CLOSE && ahead <= DOOR_CARD_TRIGGER + 1e-6;
        const showCard = activeCard && inRevealRange;
        if (showCard !== d.cardShown) {
          d.cardShown = showCard;
          d.cardStart = now;
          if (showCard && d.cardOpacity === 0) {
            d.cardReveal = 0;
            d.cardOpacity = 1;
          }
          d.cardStartReveal = d.cardReveal;
          d.cardStartOpacity = d.cardOpacity;
          if (showCard) foley.play('brush', d.doorId);
        }
        if (d.cardStart !== undefined) {
          const duration = showCard ? DOOR_CARD_REVEAL_SECONDS : DOOR_CARD_FADE_SECONDS;
          const elapsed = (now - d.cardStart) / 1000;
          const progress = reduced ? 1 : clamp(elapsed / duration, 0, 1);
          d.cardOpacity = lerp(d.cardStartOpacity, Number(showCard), smoothstep(0, 1, progress));
          if (showCard) {
            d.cardReveal = lerp(d.cardStartReveal, 1, progress);
            uniforms.uTime.value = Math.max(0, elapsed - duration);
          }
        }
        uniforms.uReveal.value = smoothstep(0, 1, d.cardReveal);
        uniforms.uOpacity.value = d.cardOpacity;
        d.label.visible = uniforms.uReveal.value * d.cardOpacity > .015;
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
        } else if (isRoomOrDoorTrans) {
          // 仅当前目标门执行进入/室内/离开动画，严禁让循环池其他门同时异常开启！
          if (isTargetActiveDoor) {
            if (activeDoorTarget.entering) {
              const prog = activeDoorTarget.progress || 0;
              targetHandlePress = 0.105 * smoothstep(0, 0.08, prog) * (1 - smoothstep(0.11, 0.25, prog));
              targetAngle = d.openSign * lerp(Math.max(24 * DEG, Math.abs(d.angle)), Math.PI * 0.60, smoothstep(0, 0.34, prog));
              targetGlow = 0.22 * (1 - prog);
            } else if (activeDoorTarget.leaving) {
              const prog = activeDoorTarget.progress || 0;
              targetAngle = d.openSign * Math.PI * lerp(0.58, 0.14, smoothstep(0.35, 1.0, prog));
            }
          } else {
            targetAngle = 0;
            targetGlow = 0;
          }
        } else if (isExplore) {
          const lateral = pos.x * d.side - 2.06;
          const across = exploreCtrl.vel.x * d.side;
          const toward = lateral < 0 ? across : -across;
          const projectedAhead = ahead + exploreCtrl.vel.z * Math.abs(lateral) / Math.max(toward, .01);
          const approaching = toward > .25 && Math.abs(lateral) < 1.8
            && Math.abs(ahead) < 1.3 && Math.abs(projectedAhead) < .87;
          const inThreshold = Math.abs(lateral) < .37 && Math.abs(ahead) < .94;
          const crossing = approaching || (inThreshold && Boolean(d.exploreCrossing));
          if (crossing && !d.exploreCrossing) foley.play('wood');
          d.exploreCrossing = crossing;
          targetAngle = d.openSign * (crossing ? 100 : 0) * DEG;
          d.isOpen = crossing && Math.abs(d.angle) > 54 * DEG;
          targetGlow = isHovered ? .23 : crossing ? .12 : 0;
        } else if (isGuided) {
          const ramp = (1 - smoothstep(4.8, 6.2, floorDistance)) * smoothstep(0.45, 1.85, ahead);
          const open = doorPause ? Number(isFocused) : ramp;
          targetAngle = d.openSign * 35 * DEG * open;
          targetGlow = isHovered || (isFocused && doorPause) ? .22 : .13 * ramp;
          d.isOpen = Math.abs(targetAngle) > 0.2;
        } else if (doorPause && isFocused) {
          targetAngle = d.openSign * 35 * DEG;
        }

        if (!isExplore) d.exploreCrossing = false;
        const dampSpeed = !targetAngle ? 9.0 : (isTargetActiveDoor && activeDoorTarget?.entering) ? 11.5 : 7.2;
        const damp = reduced ? 1 : 1 - Math.exp(-dt * dampSpeed);
        d.angle = lerp(d.angle, targetAngle, damp);
        if (isGuided && !doorPause && ahead <= DOOR_CARD_CLOSE) {
          // A fast wheel gesture can cross the last 45 cm before damping settles.
          const angleLimit = 35 * DEG * smoothstep(0, DOOR_CARD_CLOSE, ahead);
          d.angle = clamp(d.angle, -angleLimit, angleLimit);
        }
        if (!targetAngle && Math.abs(d.angle) < .15 * DEG) d.angle = 0;
        d.hoverGlow = lerp(d.hoverGlow || 0, targetGlow, damp);
        d.handlePress = lerp(d.handlePress || 0, targetHandlePress, reduced ? 1 : 1 - Math.exp(-dt * 14));
        door.rotation.y = d.baseYaw + d.angle;
        if (isFocused) {
          doorFocus.doorAngleDeg = Number((Math.abs(d.angle) * 180 / Math.PI).toFixed(2));
        }
        for (const hm of d.handleMeshes || []) {
          hm.rotation.z = (hm.userData.origRotZ || 0) - d.handlePress;
        }
        for (const fm of d.faceMats || []) {
          fm.emissive.setRGB(0.28 * d.hoverGlow, 0.22 * d.hoverGlow, 0.16 * d.hoverGlow);
          fm.emissiveIntensity = 1;
        }
        door.updateMatrixWorld(true);
      }
    }
  }

  function updateLoopPortals(dt) {
    const walking = mode === 'guided' || mode === 'explore';
    const damp = reduced ? 1 : 1 - Math.exp(-dt * 6.4);
    for (const seg of pool) {
      const loop = seg.loop;
      const distance = pos.z - (seg.group.position.z + LOOP_PORTAL_Z);
      if (!walking || Math.abs(pos.x) > 1.95 || Math.abs(distance) >= 5.5) {
        loop.approachSide = 0;
      } else if (!loop.approachSide) {
        foley.play('wood');
        loop.approachSide = Math.sign(distance) || 1;
      }
      const open = loop.approachSide && distance * loop.approachSide > -3.5;
      const target = open ? loop.approachSide * 80 * DEG : 0;
      loop.angle = lerp(loop.angle, target, damp);
      const press = open && Math.abs(loop.angle) < 61 * DEG ? 7 * DEG : 0;
      loop.press = lerp(loop.press, press, reduced ? 1 : 1 - Math.exp(-dt * 17));
      loop.leaves[0].rotation.y = loop.angle;
      loop.leaves[1].rotation.y = -loop.angle;
      for (const grip of loop.grips) grip.rotation.z = -loop.press;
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
    onEnterRoom: enterRoomThroughPaper,
    onJumpWaypoint: wpId => wpId === 'overview' ? returnToOverview() : jumpToWaypoint(wpId),
    onClose: () => {
      syncExploreUI();
      canvas.focus({ preventScroll: true });
    },
  });

  function openSpacesMap(preselectRoomId = null) {
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    hideDoorPreview(true);
    hideRoomWelcome(true);
    collapseIsland(true);
    spacesMap.open(...spacesPosition());
    foley.play('tear');
    if (preselectRoomId) spacesMap.selectRoom(preselectRoomId);
    syncExploreUI();
  }

  function spacesPosition() {
    const inFoyer = !foyerPassedOnce && pos.z > ENTRANCE_VIEW_Z - FOYER_CLEAR_DISTANCE;
    const roomId = mode === 'explore' ? exploreCtrl.currentZoneId : room?.station?.id;
    const id = mode === 'overview' ? 'overview'
      : roomId && roomId !== 'corridor' ? roomId
      : inFoyer ? 'entrance' : 'corridor';
    return [id, ((progressFor(pos.z) % 1) + 1) % 1];
  }

  async function enterRoomThroughPaper(roomId) {
    if (!assetsReady || transition || paperTransitionActive || !STORE.getRoom(roomId)) return;
    if (spacesMap.isOpen) spacesMap.close(true);
    if (room?.station.id === roomId && (mode === 'room' || mode === 'explore')) {
      canvas.focus({ preventScroll: true });
      return;
    }

    paperTransitionActive = true;
    paperTransitionEl.hidden = false;
    const pages = [...paperTransitionEl.children];
    const cover = (closing, duration) => {
      const layers = reduced ? [paperTransitionEl] : pages;
      return Promise.all(layers.map((page, i) => {
        const off = reduced ? { opacity: 0 } : { transform: i === 0 ? 'translateX(-53%)' : 'translateX(53%)' };
        const on = reduced ? { opacity: 1 } : { transform: 'translateX(0)' };
        return page.animate(closing ? [off, on] : [on, off], {
          duration,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }).finished;
      }));
    };

    try {
      await cover(true, reduced ? 125 : 270);
      enterRoom(roomId, { paperArrival: true, showWelcome: false });
      while (transition) await new Promise(requestAnimationFrame);
      await cover(false, reduced ? 125 : 280);
    } finally {
      paperTransitionEl.hidden = true;
      paperTransitionActive = false;
      for (const animation of paperTransitionEl.getAnimations({ subtree: true })) animation.cancel();
      canvas.focus({ preventScroll: true });
    }
  }

  $('#heroCollageStage').addEventListener('click', event => {
    const roomId = event.target.closest('button[data-room]')?.dataset.room;
    if (roomId) enterRoomThroughPaper(roomId);
  });

  function closeAllOverlays(instant = false) {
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
      room: room ? {
        ...room,
        position: (room.position ?? pos).clone(),
        target: (room.target ?? look).clone(),
        fov: room.fov ?? camera.fov,
      } : null,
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
    room = snap.room ? {
      ...snap.room,
      position: (snap.room.position ?? snap.pos ?? pos).clone(),
      target: (snap.room.target ?? snap.look ?? look).clone(),
      fov: snap.room.fov ?? snap.fov ?? camera.fov,
    } : null;
    activeDoorTarget = snap.mode === 'room' && room
      ? { roomId: room.station.id, worldZ: room.z, entering: false, leaving: false, progress: 1 }
      : null;
    roomLookYawOffset = roomTargetYawOffset = 0;
    roomLookPitchOffset = roomTargetPitchOffset = 0;
    roomDragYaw = roomTargetDragYaw = snap.roomDragYaw || 0;
    roomDragPitch = roomTargetDragPitch = snap.roomDragPitch || 0;
    exploreCtrl.clearInput();

    if (snap.mode === 'explore' && snap.exploreState) {
      syncSegments(snap.exploreState.feetPos.z, false);
      exploreCtrl.enterAt(snap.pos, snap.look, snap.exploreState.zoneId, { autoStarted: true });
      exploreCtrl.feetPos.copy(snap.exploreState.feetPos);
      exploreCtrl.currentZoneId = snap.exploreState.zoneId;
      exploreCtrl.yaw = exploreCtrl.targetYaw = snap.exploreState.yaw;
      exploreCtrl.pitch = exploreCtrl.targetPitch = snap.exploreState.pitch;
      exploreCtrl._syncCameraOutput(0);
    }

    setModeUI(snap.mode, room?.station || null);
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
    if (c.type === 'about') return bind.action || '侧边视角阅读 →';
    return bind.action || '打开详情 →';
  }

  function renderObjectTagNow(exhibitId, exhibitObj, clientX, clientY) {
    const bind = STORE.getObjectBinding(exhibitId);
    if (!bind || !bind.content || isOverlayBlocking3D()) return hideObjectTag(true);
    if (!bind.openDrawerRoom) foley.play('touch');
    hoveredExhibit = exhibitId;
    hoveredExhibitObj = exhibitObj || hoveredExhibitObj;
    const c = bind.content;
    $('#objectTagCategory').textContent = bind.category;
    $('#objectTagStatus').textContent = bind.openDrawerRoom ? '全量目录' : (c.status || '');
    $('#objectTagTitle').textContent = bind.openDrawerRoom ? (bind.category.split('·')[1]?.trim() || c.title) : (exhibitId === 'about-growth' ? 'Growth · 12 年成长编年册' : c.title);
    // 2.8 L2 轻量识别：保持 1 行精炼定位；Lab 实验设备额外显现「研究手稿」辅助按钮，About 展品显现 D1/D3 双阅读入口
    const subLine = bind.openDrawerRoom
      ? (bind.openDrawerRoom === 'notes' ? '浏览产品研究室的全部拆解与体验测评' : '浏览全部代表项目与产品工程档案')
      : (exhibitId === 'about-growth' ? '2014 — 现在 · 五个时代章节 · 17 条 AI 成长记录' : (c.subtitle || c.summary || '').trim());
    const descEl = $('#objectTagDesc');
    if (descEl) {
      descEl.textContent = subLine;
      descEl.hidden = !subLine;
    }
    $('#objectTagBtn').textContent = formatObjectDirectAction(bind);
    const secBtn = $('#objectTagSecBtn');
    if (secBtn) {
      const showLabNotes = c.type === 'experiment' && !bind.forceReader && Boolean(bind.detail?.demoUrl || c.link);
      const showAboutSec = c.type === 'about' && Boolean(bind.secAction);
      secBtn.hidden = !(showLabNotes || showAboutSec);
      secBtn.textContent = showAboutSec ? bind.secAction : '研究手稿';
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
    if (id) openObjectDetail(obj || id, { forceReader: true, useSecAction: true });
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
      const eras = Array.isArray(d.eras) ? d.eras.slice(0, 2) : [];
      objectDetailBody.innerHTML = `
        <div class="article-meta-row"><span class="article-pill">${d.role}</span></div>
        <h3 class="od-title is-serif">${c.title}</h3>
        <p class="od-sub">${c.summary}</p>
      `;
      if (eras.length) {
        const grid = document.createElement('div');
        grid.className = 'od-mini-grid';
        for (const era of eras) {
          const item = document.createElement('div');
          item.className = 'od-mini-item';
          item.innerHTML = `<h5>${era.range} · ${era.title}</h5><p>${era.summary}</p>`;
          grid.append(item);
        }
        objectDetailBody.append(grid);
      }
      const actions = document.createElement('div');
      actions.className = 'od-actions';
      actions.append(makeDetailBtn('展开 12 年成长年谱 →', 'article-link-btn', () => openReader({ contentId: c.id, layout: 'd3', entrySection: 'growth', fromDetail: true })));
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
    const useSec = Boolean(opts.useSecAction && bind.secLayout);
    const layoutPref = useSec ? bind.secLayout : (bind.readerLayout || (bind.content.type === 'thought' ? 'd1' : 'd3'));
    const entrySection = useSec ? (bind.secSection || 'growth') : (bind.entrySection || null);
    const colId = bind.collectionId || STORE.getDefaultCollectionForContent(bind.content.id);

    openReader({
      contentId: bind.content.id,
      collectionId: colId,
      entryContext: bind.roomId || colId,
      layout: layoutPref,
      entrySection,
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
  const drawerFilterState = { labFilter: '全部', writingFilter: '全部', notesFilter: '全部', notesPage: 1 };
  const NOTES_PER_PAGE = 6;

  function openRoomDrawer(roomId) {
    const r = STORE.getRoom(roomId);
    if (!r) return;
    if (roomDrawerEl.hidden) foley.play('page');
    if (mode === 'explore') exploreCtrl.releaseLock();
    hideObjectTag(true);
    hideDoorPreview(true);
    collapseIsland(true);

    activeRoomDrawerId = roomId;
    roomDrawerEl.dataset.room = roomId;
    $('#roomDrawerCode').textContent = `${r.num} / ${r.code}`;
    const title = document.createElement('em');
    title.textContent = r.label;
    $('#roomDrawerTitle').replaceChildren(title, ` · ${r.zh}`);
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
      const counts = {
        全部: allItems.length,
        主力产品: allItems.filter(it => it.type === 'project').length,
        交互实验: allItems.filter(it => it.type === 'experiment').length,
      };
      const filterBar = document.createElement('div');
      filterBar.className = 'rd-filter-bar';
      for (const fk of ['全部', '主力产品', '交互实验']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `rd-filter-tab${drawerFilterState.labFilter === fk ? ' is-active' : ''}`;
        btn.dataset.labFilter = fk;
        btn.innerHTML = `${fk}<sup>${counts[fk]}</sup>`;
        btn.onclick = () => {
          drawerFilterState.labFilter = fk;
          openRoomDrawer('lab');
        };
        filterBar.append(btn);
      }
      roomDrawerBody.append(filterBar);

      const shownItems = STORE.getLabByFilter(drawerFilterState.labFilter);
      const grid = document.createElement('div');
      grid.className = 'rd-featured-grid';
      const labStops = getStopsForRoom('lab') || [];
      for (const { item, detail: d } of shownItems) {
        const demoHref = item.link || d.demoUrl || '';
        const isProject = item.type === 'project';
        const hasStop = labStops.some(st => st.id === item.id);
        const card = document.createElement('article');
        card.className = 'rd-card-box';
        card.dataset.contentId = item.id;

        if (!isProject && item.cover && String(item.cover).trim()) {
          const thumb = document.createElement('img');
          thumb.className = 'rd-exp-thumb';
          thumb.src = item.cover;
          thumb.alt = item.title;
          card.append(thumb);
        }

        const isWip = Boolean(item.wip || item.status === '进行中');
        const metaDiv = document.createElement('div');
        metaDiv.className = 'rd-card-meta';
        metaDiv.innerHTML = `
          <span class="rd-card-badge"><i class="rd-wip-dot${isWip ? ' is-wip' : ''}"></i>${isProject ? '主力产品' : (item.status || '交互实验')}</span>
          ${item.tag ? `<span class="rd-card-pill">${item.tag}</span>` : ''}
          <span>${item.date || ''}</span>
        `;
        const hStrong = document.createElement('strong');
        hStrong.textContent = item.title;
        const pDesc = document.createElement('p');
        pDesc.textContent = item.summary || item.subtitle || '';
        card.append(metaDiv, hStrong, pDesc);

        if (isProject && d.keyJudgment) {
          const jDiv = document.createElement('div');
          jDiv.className = 'rd-judgment';
          jDiv.textContent = d.keyJudgment;
          card.append(jDiv);
        } else if (Array.isArray(item.points) && item.points.length) {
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
        actions.append(makeDetailBtn(isProject ? '阅读完整项目案例 →' : '查看研究手稿', demoHref ? 'rd-action-sec' : 'rd-action-primary', () => {
          closeRoomDrawer();
          openReader({ contentId: item.id, collectionId: 'lab', entryContext: isProject ? 'work' : 'lab' });
        }));
        if (hasStop && room?.station?.id === 'lab' && navMode === 'guided') {
          actions.append(makeDetailBtn('移镜至展位', 'rd-action-sec', () => {
            closeRoomDrawer();
            focusRoomStopById(item.id);
          }));
        }
        if (item.repo) {
          actions.append(makeDetailLink('GitHub ↗', item.repo, 'rd-action-sec'));
        }
        card.append(actions);
        grid.append(card);
      }
      roomDrawerBody.append(grid);
    } else if (roomId === 'courtyard') {
      const essays = allItems.filter(it => it.type === 'essay' || it.type === 'research');
      const thoughts = allItems.filter(it => it.type === 'thought');
      const counts = { 全部: allItems.length, 深度文章: essays.length, 正在思考: thoughts.length };
      const filterBar = document.createElement('div');
      filterBar.className = 'rd-filter-bar';
      for (const fk of ['全部', '深度文章', '正在思考']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `rd-filter-tab${drawerFilterState.writingFilter === fk ? ' is-active' : ''}`;
        btn.dataset.writingFilter = fk;
        btn.innerHTML = `${fk}<sup>${counts[fk]}</sup>`;
        btn.onclick = () => {
          drawerFilterState.writingFilter = fk;
          openRoomDrawer('courtyard');
        };
        filterBar.append(btn);
      }
      roomDrawerBody.append(filterBar);

      if (drawerFilterState.writingFilter !== '正在思考') {
        addSectionLabel(`Essays · 原创深度长文与研究（${essays.length}）`);
        const fGrid = document.createElement('div');
        fGrid.className = 'rd-featured-grid';
        for (const item of essays) {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'rd-featured-card';
          card.dataset.contentId = item.id;
          card.innerHTML = `
            <div class="rd-card-meta">
              <span class="rd-card-badge">${item.type === 'research' ? '深度研究' : '深度文章'}</span>
              <span>${item.date}</span>
            </div>
            <strong>${item.title}</strong>
            <p>${item.summary}</p>
          `;
          card.onclick = () => {
            closeRoomDrawer();
            openReader({ contentId: item.id, collectionId: 'courtyard', entryContext: 'courtyard' });
          };
          fGrid.append(card);
        }
        roomDrawerBody.append(fGrid);
      }

      if (drawerFilterState.writingFilter !== '深度文章') {
        addSectionLabel(`Thinking · 正在思考（${thoughts.length}）`);
        const cList = document.createElement('div');
        cList.className = 'rd-collection-list';
        for (const item of thoughts) {
          cList.append(makeCollectionRow(item, `${item.subtitle} · ${item.status} · ${item.date}`, 'courtyard'));
        }
        roomDrawerBody.append(cList);
      }
    } else if (roomId === 'notes') {
      const allSorted = STORE.getNotesByFilter('全部');
      const countMap = {
        全部: allSorted.length,
        拆解: allSorted.filter(x => x.normKind === '拆解').length,
        测评: allSorted.filter(x => x.normKind === '测评').length,
      };
      const filterBar = document.createElement('div');
      filterBar.className = 'rd-filter-bar';
      for (const fk of ['全部', '拆解', '测评']) {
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
          ? `<div class="rd-note-question"><small>我想回答</small>${d.question}<span aria-hidden="true">→</span></div>`
          : '';
        card.innerHTML = `
          <div class="rd-card-meta">
            <span class="rd-card-badge">${normKind}</span>
            <span class="rd-card-date">${periodTxt || ''}</span>
            ${isDraft ? '<span class="rd-draft-pill">撰写中</span>' : ''}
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
    if (readerOverlay.classList.contains('is-about-mode')) {
      syncAboutScrollSpy();
    }
  });

  // 3.5 About 个人档案双模式共享状态（D1 ↔ D3 保持排序、展开状态与当前章节定位）
  const aboutReaderState = {
    sortOrder: 'desc', // 'desc' 最新在前 | 'asc' 最初在前
    activeSectionId: 'about-profile',
    expandedIds: new Set(['growth-now', 'growth-2026-09', 'growth-2026-04', 'growth-2026-01']),
  };

  function getOrderedAboutEras(detail) {
    const src = Array.isArray(detail?.eras) ? detail.eras : [];
    if (aboutReaderState.sortOrder === 'asc') {
      return [...src].reverse().map(era => ({
        ...era,
        entries: [...(era.entries || [])].reverse(),
      }));
    }
    return src;
  }

  function scrollAboutToSection(sectionId, instant = false) {
    if (!sectionId) return;
    const isGrowthTop = sectionId === 'growth';
    const target = isGrowthTop
      ? (readerArticle.querySelector('.about-growth-head') || readerArticle.querySelector('.about-era'))
      : readerArticle.querySelector(`[data-about-section="${sectionId}"]`);
    if (!target) return;
    const stickyOffset = readerLayoutMode === 'd1' ? 58 : 20;
    const top = Math.max(0, target.offsetTop - stickyOffset);
    readerArticle.scrollTo({ top, behavior: instant || reduced ? 'auto' : 'smooth' });
    const firstEraId = readerArticle.querySelector('.about-era')?.dataset.aboutSection;
    aboutReaderState.activeSectionId = isGrowthTop ? (firstEraId || 'about-profile') : (target.dataset.aboutSection || sectionId);
    syncAboutNavHighlight(aboutReaderState.activeSectionId);
  }

  function syncAboutNavHighlight(activeId) {
    readerSidebar.querySelectorAll('.about-toc-item').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.aboutTarget === activeId);
    });
    readerArticle.querySelectorAll('.about-d1-era-pill').forEach(btn => {
      const isAct = btn.dataset.aboutTarget === activeId;
      btn.classList.toggle('is-active', isAct);
      if (isAct && btn.scrollIntoView) {
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
    updateAboutEraPager(activeId);
  }

  function syncAboutScrollSpy() {
    const sections = [...readerArticle.querySelectorAll('[data-about-section]')];
    if (!sections.length) return;
    const threshold = readerArticle.scrollTop + (readerLayoutMode === 'd1' ? 110 : 145);
    let current = sections[0].dataset.aboutSection;
    for (const sec of sections) {
      if (sec.offsetTop <= threshold) current = sec.dataset.aboutSection;
      else break;
    }
    if (current && current !== aboutReaderState.activeSectionId) {
      aboutReaderState.activeSectionId = current;
      syncAboutNavHighlight(current);
    }
  }

  function updateAboutEraPager(activeId) {
    if (!readerOverlay.classList.contains('is-about-mode')) return;
    const detail = STORE.getDetail('about-me');
    const eras = getOrderedAboutEras(detail);
    if (!eras.length) return;
    const idx = eras.findIndex(e => e.id === activeId);
    const prevEra = idx > 0 ? eras[idx - 1] : null;
    const nextEra = idx === -1 ? eras[0] : (idx < eras.length - 1 ? eras[idx + 1] : null);

    if (readerCounterEl) {
      readerCounterEl.textContent = idx >= 0 ? `${eras[idx].num} / 05 · 17 NOTES` : '17 NOTES';
    }
    const prevDir = readerPrevBtn?.querySelector('.pager-dir');
    const nextDir = readerNextBtn?.querySelector('.pager-dir');
    if (prevDir) prevDir.textContent = '← 上一阶段';
    if (nextDir) nextDir.textContent = '下一阶段 →';

    if (readerPrevBtn && readerPrevTitle) {
      if (prevEra) {
        readerPrevBtn.disabled = false;
        readerPrevTitle.textContent = `${prevEra.range} · ${prevEra.title}`;
        readerPrevBtn.onclick = () => scrollAboutToSection(prevEra.id, false);
      } else if (activeId !== 'about-profile') {
        readerPrevBtn.disabled = false;
        readerPrevTitle.textContent = '返回顶部 · 个人简介';
        readerPrevBtn.onclick = () => scrollAboutToSection('about-profile', false);
      } else {
        readerPrevBtn.disabled = true;
        readerPrevTitle.textContent = '已至开篇';
        readerPrevBtn.onclick = null;
      }
    }
    if (readerNextBtn && readerNextTitle) {
      if (nextEra) {
        readerNextBtn.disabled = false;
        readerNextTitle.textContent = `${nextEra.range} · ${nextEra.title}`;
        readerNextBtn.onclick = () => scrollAboutToSection(nextEra.id, false);
      } else {
        readerNextBtn.disabled = true;
        readerNextTitle.textContent = '已至末章';
        readerNextBtn.onclick = null;
      }
    }
  }

  function buildAboutSidebar(detail) {
    readerSidebar.replaceChildren();
    const eras = getOrderedAboutEras(detail);
    const wrap = document.createElement('div');
    wrap.className = 'about-toc';

    const title = document.createElement('h4');
    title.className = 'sidebar-group-title';
    title.textContent = 'ON THIS PAGE';
    wrap.append(title);

    const list = document.createElement('div');
    list.className = 'about-toc-list';

    const profBtn = document.createElement('button');
    profBtn.type = 'button';
    profBtn.className = 'about-toc-item';
    profBtn.dataset.aboutTarget = 'about-profile';
    profBtn.innerHTML = `<span class="about-toc-num">00</span><span class="about-toc-main"><strong>个人自述</strong><small>PROFILE</small></span>`;
    profBtn.onclick = () => scrollAboutToSection('about-profile', false);
    list.append(profBtn);

    const sep = document.createElement('div');
    sep.className = 'about-toc-sep';
    sep.innerHTML = `<span>GROWTH · 成长记录</span><small>17 NOTES</small>`;
    list.append(sep);

    for (const era of eras) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'about-toc-item';
      btn.dataset.aboutTarget = era.id;
      btn.innerHTML = `<span class="about-toc-num">${era.num}</span><span class="about-toc-main"><strong>${era.range}</strong><small>${era.title}</small></span>`;
      btn.onclick = () => scrollAboutToSection(era.id, false);
      list.append(btn);
    }

    wrap.append(list);
    readerSidebar.append(wrap);
    syncAboutNavHighlight(aboutReaderState.activeSectionId);
  }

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

  readerLayoutToggleBtn?.addEventListener('click', e => {
    e.stopPropagation();
    const anchorSection = readerOverlay.classList.contains('is-about-mode')
      ? aboutReaderState.activeSectionId
      : null;
    const next = readerLayoutMode === 'd1' ? 'd3' : 'd1';
    applyReaderLayout(next, true);
    if (anchorSection && readerOverlay.classList.contains('is-about-mode')) {
      requestAnimationFrame(() => {
        scrollAboutToSection(anchorSection, true);
      });
    }
  });

  function updateReaderPager(collectionId, contentId) {
    const prevDir = readerPrevBtn?.querySelector('.pager-dir');
    const nextDir = readerNextBtn?.querySelector('.pager-dir');
    if (prevDir) prevDir.textContent = '← 上一篇';
    if (nextDir) nextDir.textContent = '下一篇 →';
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
    if (!readerOverlay.hidden) foley.play('page');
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
    entrySection = null,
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
    foley.play('page');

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
      renderReaderItem(targetId, pushHistory, { collectionId: activeCollectionId, entryContext: activeEntryContext, entrySection, coverOverride, focusDim });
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
    const isAboutMode = c.type === 'about';
    readerOverlay.classList.toggle('is-about-mode', isAboutMode);
    const token = ++readerRenderSeq;
    if (!isAboutMode) {
      highlightSidebar(contentId);
      updateReaderPager(activeCollectionId, c.id);
    }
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
              <span class="article-pill is-warm">${isGardenBrief ? '精选作品快览' : 'Lab & Works · 项目案例'}</span>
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
          <span>Lab &amp; Works · 造物工坊</span>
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
              <span class="article-pill is-warm">${STORE.getRoom(c.roomId).label} · ${kindBadge}</span>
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
      inner.classList.add('about-pub-inner');
      const eras = getOrderedAboutEras(d);
      const totalEntries = eras.reduce((sum, era) => sum + (era.entries?.length || 0), 0);

      // 1. 开篇人物特辑 Header（D3 展示不对称肖像 + 排版；D1 自动隐藏冗余肖像、紧凑呈现）
      const profileSec = document.createElement('section');
      profileSec.className = 'about-profile-hero';
      profileSec.dataset.aboutSection = 'about-profile';
      profileSec.innerHTML = `
        <div class="about-profile-portrait">
          <div class="article-d2-cover-wrap"><img class="article-d2-cover" src="${STORE.resolveCover(c)}" alt="${c.title}"></div>
        </div>
        <div class="about-profile-copy">
          <div class="about-kicker-row">
            <span class="about-kicker">04 / ABOUT · PERSONAL ARCHIVE</span>
            <span class="about-kicker-span">2014 — NOW</span>
          </div>
          <h2 id="readerTitle" class="about-display-name">${c.title}</h2>
          <p class="about-display-role">${d.role || c.subtitle}</p>
          <div class="about-bio-body">
            ${(d.paragraphs || []).map((para, idx) => `<p class="${idx === 0 ? 'about-bio-lead' : 'about-bio-p'}">${para}</p>`).join('')}
          </div>
          ${Array.isArray(d.tags) && d.tags.length ? `<div class="about-tag-row">${d.tags.map(tg => `<span class="about-tag-chip">${tg}</span>`).join('')}</div>` : ''}
        </div>
      `;
      inner.append(profileSec);

      // 2. D1 侧边视角专属：吸顶 5 时代横向索引条
      const d1Bar = document.createElement('nav');
      d1Bar.className = 'about-d1-era-bar';
      d1Bar.setAttribute('aria-label', '成长时代快速定位');
      for (const era of eras) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'about-d1-era-pill';
        pill.dataset.aboutTarget = era.id;
        pill.textContent = era.shortRange || era.range;
        pill.onclick = () => scrollAboutToSection(era.id, false);
        d1Bar.append(pill);
      }
      inner.append(d1Bar);

      // 3. Growth 编年史导语栏 + 正序/倒序切换（D1/D3 共享排序状态）
      const growthHead = document.createElement('header');
      growthHead.className = 'about-growth-head';
      growthHead.innerHTML = `
        <div>
          <span class="about-growth-kicker">GROWTH · 成长记录</span>
          <h3 class="about-growth-title">2014 — NOW <span class="about-growth-count">· ${totalEntries} ENTRIES</span></h3>
        </div>
      `;
      const sortSwitch = document.createElement('div');
      sortSwitch.className = 'about-sort-switch';
      sortSwitch.setAttribute('role', 'group');
      sortSwitch.setAttribute('aria-label', '时间轴排序方式');
      const mkSortBtn = (val, label) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `about-sort-btn${aboutReaderState.sortOrder === val ? ' is-active' : ''}`;
        b.textContent = label;
        b.setAttribute('aria-pressed', String(aboutReaderState.sortOrder === val));
        b.addEventListener('click', e => {
          e.stopPropagation();
          if (aboutReaderState.sortOrder === val) return;
          aboutReaderState.sortOrder = val;
          const keepSection = aboutReaderState.activeSectionId;
          renderReaderItem(c.id, false, { collectionId: activeCollectionId, entryContext: entryCtx, preserveSection: keepSection });
        });
        return b;
      };
      sortSwitch.append(mkSortBtn('desc', '最新在前'), mkSortBtn('asc', '最初在前'));
      growthHead.append(sortSwitch);
      inner.append(growthHead);

      // 4. 五章不对称双栏编年画册（D3 完整展开，D1 支持原位点击展开/收起）
      const erasWrap = document.createElement('div');
      erasWrap.className = 'about-eras-wrap';

      for (const era of eras) {
        const eraEl = document.createElement('section');
        eraEl.className = 'about-era';
        eraEl.dataset.aboutSection = era.id;

        const rail = document.createElement('div');
        rail.className = 'about-era-rail';
        rail.innerHTML = `
          <span class="about-era-num">${era.num}</span>
          <div class="about-era-range">${era.range}</div>
          <div class="about-era-code">${era.code}</div>
          <div class="about-era-line" aria-hidden="true"></div>
        `;

        const colMain = document.createElement('div');
        colMain.className = 'about-era-main';
        colMain.innerHTML = `
          <div class="about-era-header">
            <h4 class="about-era-title">${era.title}</h4>
            <p class="about-era-summary">${era.summary}</p>
          </div>
        `;

        const entryList = document.createElement('div');
        entryList.className = 'about-entry-list';
        for (const item of era.entries || []) {
          const isExp = aboutReaderState.expandedIds.has(item.id);
          const entryEl = document.createElement('article');
          entryEl.className = `about-entry${item.milestone ? ' is-milestone' : ''}${isExp ? ' is-expanded' : ''}`;
          entryEl.dataset.entryId = item.id;
          entryEl.innerHTML = `
            <div class="about-entry-head" role="button" tabindex="0" aria-expanded="${String(isExp)}">
              <span class="about-entry-dot" aria-hidden="true"></span>
              <div class="about-entry-meta">
                <span class="about-entry-date">${item.date}</span>
                <h5 class="about-entry-title">${item.title}</h5>
              </div>
              <span class="about-entry-toggle" aria-hidden="true">${isExp ? '−' : '+'}</span>
            </div>
            <div class="about-entry-body">
              <p>${item.desc}</p>
            </div>
          `;
          const headEl = entryEl.querySelector('.about-entry-head');
          const toggleRow = () => {
            if (readerLayoutMode !== 'd1') return;
            const next = !entryEl.classList.contains('is-expanded');
            entryEl.classList.toggle('is-expanded', next);
            headEl.setAttribute('aria-expanded', String(next));
            const icon = entryEl.querySelector('.about-entry-toggle');
            if (icon) icon.textContent = next ? '−' : '+';
            if (next) aboutReaderState.expandedIds.add(item.id);
            else aboutReaderState.expandedIds.delete(item.id);
          };
          headEl.addEventListener('click', toggleRow);
          headEl.addEventListener('keydown', ev => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              toggleRow();
            }
          });
          entryList.append(entryEl);
        }

        colMain.append(entryList);
        eraEl.append(rail, colMain);
        erasWrap.append(eraEl);
      }
      inner.append(erasWrap);

      // 5. D1 底部顺手引导：展开专注阅读
      const d1FocusBar = document.createElement('div');
      d1FocusBar.className = 'about-d1-focus-bar';
      const expandFocusBtn = makeDetailBtn('展开专注阅读 · 出版物完整年谱 ↗', 'about-d1-focus-btn', () => {
        const anchor = aboutReaderState.activeSectionId;
        applyReaderLayout('d3', true);
        requestAnimationFrame(() => scrollAboutToSection(anchor, true));
      });
      d1FocusBar.append(expandFocusBtn);
      inner.append(d1FocusBar);

      // 6. 极简出版物尾注（Colophon · 邮箱复制 + GitHub）
      const colophon = document.createElement('footer');
      colophon.className = 'about-colophon';
      colophon.dataset.aboutSection = 'about-colophon';
      const colLabel = document.createElement('span');
      colLabel.className = 'about-colophon-label';
      colLabel.textContent = 'COLOPHON · 交流与联系';
      const colActions = document.createElement('div');
      colActions.className = 'about-colophon-actions';
      const copyBtn = makeDetailBtn(`复制邮箱 · ${STORE.brand.email}`, 'about-colophon-btn copy-email-btn', () => {
        navigator.clipboard?.writeText(STORE.brand.email).catch(() => {});
        copyBtn.textContent = `已复制 · ${STORE.brand.email}`;
        copyBtn.classList.add('is-copied');
        setTimeout(() => {
          copyBtn.textContent = `复制邮箱 · ${STORE.brand.email}`;
          copyBtn.classList.remove('is-copied');
        }, 2000);
      });
      colActions.append(copyBtn);
      for (const ct of d.contact || []) {
        if (ct.external && ct.href) {
          colActions.append(makeDetailLink(ct.label, ct.href, 'about-colophon-link'));
        }
      }
      colophon.append(colLabel, colActions);
      inner.append(colophon);

      // 构建 About 专属左侧目录与阶段翻页
      const initialSection = opts.preserveSection
        || (opts.entrySection === 'growth' ? (eras[0]?.id || 'about-profile') : 'about-profile');
      aboutReaderState.activeSectionId = initialSection;
      buildAboutSidebar(d);

      requestAnimationFrame(() => {
        if (opts.preserveSection) {
          scrollAboutToSection(opts.preserveSection, true);
        } else if (opts.entrySection === 'growth') {
          scrollAboutToSection('growth', false);
        } else {
          syncAboutNavHighlight('about-profile');
        }
      });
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
    if (!deltaY || !assetsReady || mode === 'reading' || isOverlayBlocking3D()) return;
    const now = opts.timestamp ?? performance.now();
    if (now < wheelSwitchCooldownUntil) return;
    hideObjectTag(true);
    interactionMgr.clearHover();
    if (doorPause) {
      if (Math.abs(deltaY) > 12) cancelDoorPause(clamp(deltaY, -1400, 1400) * 0.000225);
      return;
    }

    if (mode === 'overview') {
      dismissOverviewGuide();
      if (deltaY < 0) overviewScrollAccum = 0;
      else if ((overviewScrollAccum += deltaY) > 45) {
        overviewScrollAccum = 0;
        enterCorridorFromOverview();
        doorstepWheelAt = now;
      }
      return;
    }
    if (mode === 'doorstep') {
      const gap = now - doorstepWheelAt;
      doorstepWheelAt = now;
      if (transition) return;
      if (deltaY < 0) returnToOverview();
      else if (gap >= 180 || opts.source === 'keyboard') enterFromDoorstep();
      return;
    }
    if (transition) return;
    if (mode === 'explore') {
      exitExploreToGuided(deltaY);
      return;
    }
    const step = clamp(deltaY, -1400, 1400) * 0.000225;
    if (mode === 'room') {
      if (navMode === 'guided' && getStopsForRoom(room?.station.id)) queueCourtyardGuideScroll(deltaY);
      else leaveRoom();
      return;
    }
    dismissCorridorGuide();
    let nextP = targetP;
    if (foyerPassedOnce) {
      // 物理子步积分 + 快速大滑自动破阻：轻滚享受门前 0.38x 缓冲，大力度快滑绝不拖泥带水
      const flickRelief = smoothstep(360, 860, Math.abs(deltaY));
      const effDamp = DOOR_DETENT_DAMP * (1 - 0.88 * flickRelief);
      const subSteps = 8;
      const sub = step / subSteps;
      for (let i = 0; i < subSteps; i++) {
        const d = getCorridorDoorDetent(curvePoint(nextP).z);
        nextP += d ? sub * (1 - effDamp * d.bell) : sub;
      }
    } else {
      nextP = targetP + step;
    }
    targetP = foyerPassedOnce ? nextP : Math.max(progressFor(ENTRANCE_VIEW_Z), nextP);
    lastCorridorWheelAt = now;
  }

  function onSceneWheel(e) {
    e.preventDefault();
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    handleWheelScroll(e.deltaY * scale, { source: 'wheel', timestamp: performance.now() });
  }
  canvas.addEventListener('wheel', onSceneWheel, { passive: false });
  $('#heroCollageStage').addEventListener('wheel', onSceneWheel, { passive: false });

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
      const doorHit = raycastCenter(activeDoorPicks);
      if (doorHit && doorHit.distance < 7.0 && (!exHit || doorHit.distance <= exHit.distance)) {
        handleDoorClick(doorHit.object.userData.doorId, getDoorWorldZFromHit(doorHit.object));
      } else if (exHit && exHit.distance < 8.5 && exHit.object.userData.exhibitId) {
        openObjectDetail(exHit.object);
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
    if (e.pointerType === 'touch' || e.button === 0) canvas.setPointerCapture(e.pointerId);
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
          orbit.baseAz -= dx * 0.0062;
          orbit.baseEl = clamp(orbit.baseEl + dy * 0.0046, 0.24, 1.08);
          orbit.targetAz = orbit.baseAz;
          orbit.targetEl = orbit.baseEl;
        } else if ((mode === 'guided' || mode === 'doorstep') && !transition) {
          pointerState.touchAxis ??= Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
          if (pointerState.touchAxis === 'y') handleWheelScroll(-dy * 2.4, { source: 'touch' });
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
    // 0. 按住鼠标左键拖动 360° 环视（Explore Pointer Lock 失败/Esc 释放降级 & Garden Guided 完整 360°；门口正面预览期间冻结）
    if (isMouse && pointerState && pointerState.button === 0 && !transition && !islandExpanded) {
      const dx = e.clientX - pointerState.x;
      const dy = e.clientY - pointerState.y;
      const dist = Math.hypot(e.clientX - pointerState.ox, e.clientY - pointerState.oy);
      if (dist > 4) pointerState.dragged = true;
      pointerState.x = e.clientX;
      pointerState.y = e.clientY;

      if (pointerState.dragged) {
        hideObjectTag(true);
        if (mode === 'overview') {
          dismissOverviewGuide();
          hideOverviewPreview();
          orbit.baseAz -= dx * 0.0062;
          orbit.baseEl = clamp(orbit.baseEl + dy * 0.0046, 0.24, 1.08);
          orbit.targetAz = orbit.baseAz;
          orbit.targetEl = orbit.baseEl;
          canvas.style.cursor = 'grabbing';
          return;
        }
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
            // 封闭内室支持左键按住舒适环视观察（幅宽 ±1.25 rad，切视点柔和回正）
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
      const railSettled = mode !== 'guided' || Math.abs(p - targetP) < .008;
      const exHit = railSettled ? raycastAt(e.clientX, e.clientY, activeExhibitPicks) : null;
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
    } else if (mode === 'overview' || mode === 'doorstep') {
      hoveredDoorId = null;
      hoveredDoorWorldZ = null;
      const hoveringDoor = !transition && raycastAt(e.clientX, e.clientY, entranceDoorPicks);
      highlightEntrance(Boolean(hoveringDoor));
      if (mode === 'doorstep' && !transition && !hoveringDoor
        && raycastAt(e.clientX, e.clientY, entranceCardPicks)) canvas.style.cursor = 'pointer';
    }

    if (!isMouse || transition || islandExpanded) return;

    if (mode === 'overview' && !overviewSelectedRoomId) {
      if (!overviewDoorHovered) {
        orbit.targetAz = orbit.baseAz - nx * 4.5 * DEG;
        orbit.targetEl = clamp(orbit.baseEl + ny * 2.5 * DEG, 0.18, 1.13);
      }
      return;
    }
    if (mode === 'doorstep' || mode === 'guided') {
      pointerX = clamp(nx, -1, 1);
      pointerY = clamp(ny, -1, 1);
      return;
    }

    // Guided rooms share the same hover range, with drag offsets applied separately.
    if (mode === 'room' && room && !hittingInteractive) {
      roomTargetYawOffset = -nx * 3 * DEG;
      roomTargetPitchOffset = -ny * 3 * DEG;
      return;
    }

    // 5. Explore 未获得 Pointer Lock 时：不再做无按键鼠标漂移，统一由按住左键拖动环视接管（零误转、不回弹）
  });

  canvas.addEventListener('pointerleave', () => {
    highlightEntrance(false);
    hoveredDoorId = null;
    hoveredDoorWorldZ = null;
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

    if (mode === 'overview' && raycastAt(e.clientX, e.clientY, entranceDoorPicks)) {
      enterCorridorFromOverview();
      return;
    }
    if (mode === 'doorstep') {
      if (raycastAt(e.clientX, e.clientY, entranceDoorPicks)
        || raycastAt(e.clientX, e.clientY, entranceCardPicks)) enterFromDoorstep();
      return;
    }
    if (doorPause) {
      if (!raycastAt(e.clientX, e.clientY, activeDoorPicks)) cancelDoorPause();
      return;
    }
    const exHit = raycastAt(e.clientX, e.clientY, activeExhibitPicks);
    if (mode === 'guided' || mode === 'explore') {
      const doorHit = raycastAt(e.clientX, e.clientY, activeDoorPicks);
      if (doorHit && doorHit.distance < 14 && (!exHit || doorHit.distance <= exHit.distance)) {
        handleDoorClick(doorHit.object.userData.doorId, getDoorWorldZFromHit(doorHit.object));
        return;
      }
    }
    if (exHit && exHit.distance < 12.5 && (mode === 'room' || mode === 'guided' || mode === 'explore')) {
      openObjectDetail(exHit.object);
      return;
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
      } else if (!overviewRoomPreview.hidden) {
        hideOverviewPreview();
      } else if (doorPause) {
        cancelDoorPause();
      } else if (islandExpanded) {
        collapseIsland(true);
      } else if (mode === 'explore' && exploreCtrl.pointerLocked) {
        exploreCtrl.userExitedLock = true;
        exploreCtrl.releaseLock();
      } else if (mode === 'explore') {
        exitExploreToGuided();
      } else if (mode === 'doorstep') {
        returnToOverview();
      } else if (mode === 'room') {
        leaveRoom();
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

    if (isOverlayBlocking3D()) return;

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

    if ((mode === 'guided' || mode === 'doorstep') && !transition) {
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
  entranceCardButton.addEventListener('click', () => enterFromDoorstep());
  doorstepHint.addEventListener('click', () => enterFromDoorstep());
  entranceCardButton.addEventListener('pointerenter', () => highlightEntrance(true));
  entranceCardButton.addEventListener('pointerleave', () => highlightEntrance(false));
  entranceCardButton.addEventListener('focus', () => highlightEntrance(true));
  entranceCardButton.addEventListener('blur', () => highlightEntrance(false));
  entranceCardButton.addEventListener('wheel', onSceneWheel, { passive: false });
  $('#roomBack').onclick = () => leaveRoom();
  $('#roomBrowse').onclick = () => {
    const rid = room?.station?.id || (exploreCtrl.currentZoneId !== 'corridor' ? exploreCtrl.currentZoneId : 'lab');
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

  $('#heroPrimaryAction').onclick = () => enterCorridorFromOverview();
  $('#heroSecondaryAction').onclick = () => {
    dismissOverviewGuide();
    openSpacesMap();
  };

  setNavModePreference('guided', false);

  window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    if (transition) {
      camera.updateProjectionMatrix();
      return;
    }
    if (mode === 'overview' && !customCameraLock) {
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
    } else if (mode === 'doorstep') {
      applyCameraViewOffset(0);
      camera.fov = DOORSTEP_FOV;
    } else if (mode === 'guided') {
      applyCameraViewOffset(0);
      camera.fov = innerWidth < 780 ? 58 : foyerPassedOnce ? 44 : 48;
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
        const label = `${bind.content.title} · 点击查看`;
        if (!bind.openDrawerRoom && (crosshairLabel.hidden || crosshairLabel.textContent !== label)) foley.play('touch');
        interactionMgr.setHover({ kind: 'exhibit', id: exHit.object.userData.exhibitId, object: exHit.object });
        exploreCrosshair.classList.add('is-interactive');
        crosshairLabel.textContent = label;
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

    if (!sceneReadyToRender || renderer.getContext().isContextLost()) {
      requestAnimationFrame(tick);
      return;
    }

    if (customCameraLock) {
      renderer.render(scene, camera);
      requestAnimationFrame(tick);
      return;
    }

    if (transition) {
      transition.elapsed += dt;
      const rawT = clamp(transition.elapsed / transition.duration, 0, 1);
      const t = easeInOutQuint(rawT);
      if (transition.samplePose) {
        transition.samplePose(rawT, pos, look);
      } else {
        if (transition.cubicPos) {
          const [p0, p1, p2, p3] = transition.cubicPos;
          pos.copy(evalCubic(p0, p1, p2, p3, t));
        } else {
          pos.copy(evalQuadratic(transition.fromPos, transition.midPos, transition.toPos, t));
        }
        if (transition.midLook) look.copy(evalQuadratic(transition.fromLook, transition.midLook, transition.toLook, t));
        else look.lerpVectors(transition.fromLook, transition.toLook, t);
      }
      const framing = transition.samplePose ? smoothstep(0, 1, rawT) : t;
      camera.fov = lerp(transition.fromFov, transition.toFov, framing);
      applyCameraViewOffset(lerp(transition.fromOffset, transition.toOffset, framing));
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
    } else if (mode === 'doorstep') {
      const damp = reduced ? 1 : 1 - Math.exp(-dt * 2.4);
      doorstepX = lerp(doorstepX, reduced ? 0 : pointerX * 0.08, damp);
      doorstepY = lerp(doorstepY, reduced ? 0 : -pointerY * 0.04, damp);
      pos.copy(DOORSTEP);
      pos.x += doorstepX;
      pos.y += doorstepY;
      look.copy(DOORSTEP_LOOK);
      look.x += doorstepX;
      look.y += doorstepY;
      camera.lookAt(look);
    } else if (mode === 'guided') {
      if (doorPause) {
        pos.copy(doorPause.toPos);
        look.copy(doorPause.toLook);
        camera.lookAt(look);
      } else {
        if (!reduced && foyerPassedOnce && lastCorridorWheelAt > 0
            && performance.now() - lastCorridorWheelAt >= 220
            && Math.abs(targetP - p) < 0.012) {
          const restDetent = getCorridorDoorDetent(curvePoint(targetP).z);
          if (restDetent && restDetent.dist < DOOR_SNAP_HALF) {
            const snapP = progressFor(restDetent.snapZ);
            targetP = lerp(targetP, snapP, 1 - Math.exp(-dt * 2.8));
          }
        }
        p = reduced ? targetP : lerp(p, targetP, 1 - Math.exp(-dt * 3.4));
        const railPos = curvePoint(p);
        syncSegments(railPos.z, false);
        const parallaxDamp = 1 - Math.exp(-dt * 2.4);
        const uncovered = foyerPassedOnce ? 1 : smoothstep(0, 1.2, ENTRANCE_VIEW_Z - railPos.z);
        const targetParallaxX = reduced ? 0 : pointerX * 0.105 * uncovered;
        const targetParallaxY = reduced ? 0 : -pointerY * 0.045 * uncovered;
        corridorParallaxX = lerp(corridorParallaxX, targetParallaxX, parallaxDamp);
        corridorParallaxY = lerp(corridorParallaxY, targetParallaxY, parallaxDamp);
        pos.copy(railPos);
        pos.x += corridorParallaxX;
        pos.y += corridorParallaxY;
        if (assetsReady) updateDoorFocus(dt);
        look.set(pos.x + doorGlanceX, pos.y, railPos.z - 14);
        camera.lookAt(look);
      }
    } else if (mode === 'room' && room) {
      syncSegments(room.z, false);
      // Guided rooms keep independent drag and hover damping.
      const rd = reduced ? 1 : 1 - Math.exp(-dt * 3.2);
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
        if ((room?.station.id ?? 'corridor') !== stepInfo.zoneId || frameTick % 6 === 0) syncExploreUI();
        if (frameTick % 6 === 0) updatePointerLockCrosshairTarget();
        if (assetsReady) updateDoorFocus(dt);
      }
    }

    skyDome.position.set(pos.x, 0, pos.z);
    if (assetsReady) {
      updateDoors(dt, now);
      updateLoopPortals(dt);
      updateEntrance(dt);
      if (doorFocus.state === 'PAUSED' && doorPause) {
        if (isOverlayBlocking3D()) hideDoorPreview();
        else renderDoorPreviewCard(doorPause.station);
      }
      if (mode === 'doorstep' && !transition) {
        camera.updateMatrixWorld();
        const center = V(1.956, 1.89, -0.492).project(camera);
        const button = entranceCardButton.style;
        button.left = ((center.x + 1) * innerWidth / 2) + 'px';
        button.top = ((1 - center.y) * innerHeight / 2) + 'px';
        const edge = V(1.956, 2.40, -0.492).project(camera);
        button.setProperty('--entrance-card-size', (Math.abs(edge.y - center.y) * innerHeight) + 'px');
      }
      interactionMgr.update(dt);
    }
    if (++frameTick % 8 === 0) updateIslandState();
    syncCourtyardGuideNav();

    renderer.render(scene, camera);
    if (onFirstFrame && !renderer.getContext().isContextLost()) {
      const ready = onFirstFrame;
      onFirstFrame = null;
      ready();
    }
    requestAnimationFrame(tick);
  }

  /* ==================== 15. 全维度自动化验收与局部剖面拍摄探针 ==================== */
  window.__rizetQA = {
    state: () => ({
      ready: assetsReady,
      perfTier,
      bootMs,
      warmupMs,
      renderStats: { ...renderer.info.render },
      loopPortals: pool.map(seg => ({
        z: seg.group.position.z + LOOP_PORTAL_Z,
        angle: Math.abs(seg.loop.angle / DEG),
        press: seg.loop.press / DEG,
      })),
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
      orbit: { az: orbit.az, el: orbit.el, baseAz: orbit.baseAz, baseEl: orbit.baseEl },
      corridorParallax: [corridorParallaxX, corridorParallaxY],
      doorGlanceX,
      hoveredDoor: hoveredDoorId,
      doorFocus: {
        state: doorFocus.state,
        doorKey: doorFocus.doorKey,
        roomId: doorFocus.roomId,
        worldZ: doorFocus.worldZ,
        ahead: Number(doorFocus.ahead.toFixed(3)),
        previewVisible: !doorPreviewEl.hidden && doorPreviewEl.classList.contains('is-visible'),
        doorAngleDeg: doorFocus.doorAngleDeg,
        handleAngleDeg: (doorFocus.doorPivot?.userData.handlePress || 0) / DEG,
        previewTitle: dpTitleEl.textContent,
        previewDesc: dpDescEl.textContent,
        previewRect: doorFocus.previewScreenRect,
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
      hasEnteredCorridor,
      foyerPassedOnce,
      entranceDoors: {
        visible: entranceDoorsGroup.visible,
        angleDeg: Math.round((entranceDoorAngle * 180) / Math.PI),
        targetDeg: Math.round((entranceDoorTargetAngle * 180) / Math.PI),
        tipZ: [
          entranceDoorPivotL?.localToWorld(V(1.218, 0, 0)).z,
          entranceDoorPivotR?.localToWorld(V(-1.218, 0, 0)).z,
        ],
      },
      wallSignage: {
        loaded: entranceSignageLoaded,
        visible: entranceSignageGroup.visible,
      },
      heroCollage: {
        visible: heroCollage.visible,
        splitAmount: heroCollage.distance,
        animatedSplit: heroCollage.split,
        reveal: heroCollage.uniforms?.reveal.value,
        eye: heroCollage.uniforms?.eye.value,
        scarf: heroCollage.uniforms?.scarf.value,
      },
      entranceFlight: entranceArrival,
      doorstepDrift: [doorstepX, doorstepY],
      heroSpeechOpacity: Number(getComputedStyle($('.collage-speech')).opacity),
      entranceDoorHovered: overviewDoorHovered,
      paperTransitionActive,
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
        deg: Math.round(Math.abs(d.userData.angle) / DEG),
        angle: Math.abs(d.userData.angle) / DEG,
        ahead: pos.z - d.userData.stationZ - s.group.position.z,
        cardVisible: s.group.visible && d.userData.label.visible,
        cardReveal: Number((d.userData.label.material.uniforms.uReveal.value * (d.userData.cardOpacity ?? 1)).toFixed(3)),
        cardTime: d.userData.label.material.uniforms.uTime.value,
        cardHeight: d.userData.label.position.y,
      }))),
    }),
    enterCorridor: enterCorridorFromOverview,
    enterFromDoorstep,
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
    setCourtyardGuideStop,
    setRoomGuideStop,
    focusRoomStopById,
    openImageLightbox,
    closeImageLightbox,
    resetDoorFocus,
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
      doorPause = null;
      room = null;
      lastCorridorWheelAt = 0;
      p = targetP = progressFor(z);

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
      orbit.az = orbit.targetAz = orbit.baseAz = az;
      orbit.el = orbit.targetEl = orbit.baseEl = el;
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
    // 专供离屏脚本拍摄四房间真实局部无屋顶三维建筑剖面素材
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
    exhibitWorldPoint: id => {
      const mesh = activeExhibitPicks.filter(o => o.userData.exhibitId === id).sort((a, b) =>
        a.getWorldPosition(V(0, 0, 0)).distanceToSquared(pos)
        - b.getWorldPosition(V(0, 0, 0)).distanceToSquared(pos))[0];
      return mesh ? new T.Box3().setFromObject(mesh).getCenter(V(0, 0, 0)).toArray() : null;
    },
    projectExhibit: (id, meshPrefix = '') => {
      const box = new T.Box3();
      const cand = activeExhibitPicks
        .filter(o => o.userData.exhibitId === id && o.name.startsWith(meshPrefix))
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
    projectEntranceDoor: () => {
      for (const x of [0.55, -0.55, 0.35, -0.35]) {
        const point = V(x, 1.45, -0.49).project(camera);
        const px = (point.x + 1) * innerWidth / 2;
        const py = (1 - point.y) * innerHeight / 2;
        if (document.elementFromPoint(px, py) === canvas && raycastAt(px, py, entranceDoorPicks)) return { x: px, y: py };
      }
      return null;
    },
    projectDoor: id => {
      const bounds = new T.Box3();
      const candidates = activeDoorPicks
        .filter(o => o.userData.doorId === id && o.userData.doorFace)
        .map(o => {
          const center = bounds.setFromObject(o).getCenter(V(0, 0, 0));
          const dist = center.distanceTo(camera.position);
          return { q: center.project(camera), dist };
        })
        .filter(({ q }) => q.z > -1 && q.z < 1 && Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95)
        .sort((a, b) => a.dist - b.dist);
      for (const { q } of candidates) {
        const x = (q.x + 1) * innerWidth / 2;
        const y = (1 - q.y) * innerHeight / 2;
        if (document.elementFromPoint(x, y) === canvas
          && raycastAt(x, y, activeDoorPicks)?.object.userData.doorId === id) return { x, y };
      }
      return null;
    },
  };

  bootAssets().catch(err => {
    console.error('ASSET_BOOT_ERROR', err);
    $('#loader').textContent = '场景加载失败，请刷新重试。';
  });
  requestAnimationFrame(tick);
})();

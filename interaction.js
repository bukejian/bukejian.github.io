/* rizet ngan. — Spatial Experience 2.4 统一物件交互与 3D→DOM 共享元素投影系统
 * 统一视觉反馈语言：自然低饱和但清晰可读 → 悬停 80ms 内响应、250–400ms 全彩唤醒 + 微浮起 + 局部哑光古铜暖色边缘高光
 * 覆盖六类物件专属物理反馈：
 *   1. poster（靠墙编辑式海报 / 展板）：沿本地法线微浮起 + 色彩唤醒 + 局部古铜暖边高光；
 *   2. hanging（悬挂艺术纸张）：自然细微风摆 + Hover 轻幅增强 + 点击离绳弯曲/翻转；
 *   3. book（Notes 独立杂志出版物）：沿仰角微微抬升 + 封面全彩唤醒 + 古铜边光；
 *   4. screen（Lab 实验演示屏）：局部提亮 + 轻微抬起；
 *   5. plaque（About 古铜联系铭牌 / 信纸）：柔和暖色古铜高光 + 轻浮；
 *   6. door（长廊实体门）：门画显色 + 微开（由 app.js 协同实体门碰撞）。
 * 状态保护：快速划过可立即平滑逆转，无补间堆叠、无材质残留；提供 3D→DOM 屏幕投影矩形计算（FLIP 共享元素过渡）。
 */
(() => {
  'use strict';

  const T = window.THREE;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = T.MathUtils.clamp;
  const lerp = T.MathUtils.lerp;

  /* ==================== 1. 2.4 自然低饱和 → 全彩唤醒 + 局部古铜暖边高光着色器 ==================== */
  function createSketchRevealMaterial(tex, opts = {}) {
    const idleReveal = opts.idleReveal ?? 0.64; // 2.4 原则：默认清晰可读、自然克制低饱和，悬停恢复 100% 全彩！
    const uniforms = {
      uMap: { value: tex },
      uReveal: { value: idleReveal },
      uGlow: { value: 0.0 },
      uBronzeRim: { value: 0.0 },
    };
    const mat = new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uReveal;
        uniform float uGlow;
        uniform float uBronzeRim;
        varying vec2 vUv;

        float paintRand(vec2 n) {
          return fract(sin(dot(n, vec2(12.9898, 4.1414))) * 43758.5453);
        }

        float paintNoise(vec2 p) {
          vec2 ip = floor(p);
          vec2 u = fract(p);
          u = u * u * (3.0 - 2.0 * u);
          float res = mix(
            mix(paintRand(ip), paintRand(ip + vec2(1.0, 0.0)), u.x),
            mix(paintRand(ip + vec2(0.0, 1.0)), paintRand(ip + vec2(1.0, 1.0)), u.x),
            u.y
          );
          return res * res;
        }

        void main() {
          vec4 c = texture2D(uMap, vUv);
          float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
          // 柔和暖象牙纸调低饱和基底（保持文字高对比清晰可读）
          vec3 muted = mix(vec3(lum * 1.01, lum * 0.99, lum * 0.95), c.rgb, 0.44);

          // 2.8 借鉴 ITom PaintReveal：暖纸笔触噪声掩码，让悬停唤醒呈现左下向右上柔和晕染全彩
          float idleFloor = 0.62;
          float hoverT = clamp((uReveal - idleFloor) / max(0.001, 1.0 - idleFloor), 0.0, 1.0);
          float brushNoise = paintNoise(vUv * 12.0) * 0.22 + paintNoise(vUv * 26.0) * 0.08;
          float wavePos = (vUv.x * 0.45 + vUv.y * 0.55) + brushNoise;
          float sweep = smoothstep(wavePos - 0.24, wavePos + 0.10, hoverT * 1.38);
          float revealMix = mix(clamp(uReveal, 0.0, 1.0), 1.0, sweep * step(0.01, hoverT));
          vec3 col = mix(muted, c.rgb, clamp(revealMix, 0.0, 1.0));

          // 局部极克制的哑光古铜暖色边缘高光（非全屏 Bloom！）
          float edgeX = min(vUv.x, 1.0 - vUv.x);
          float edgeY = min(vUv.y, 1.0 - vUv.y);
          float edge = 1.0 - smoothstep(0.0, 0.032, min(edgeX, edgeY));
          vec3 bronze = vec3(0.675, 0.545, 0.361); // #AC8B5C
          col = mix(col, min(vec3(1.0), col * 0.85 + bronze * 0.42), edge * clamp(uBronzeRim, 0.0, 1.0) * 0.65);
          col += vec3(0.045, 0.036, 0.024) * uGlow;
          gl_FragColor = vec4(col, c.a);
        }
      `,
    });
    mat.userData.isSketchReveal = true;
    mat.userData.idleReveal = idleReveal;
    return mat;
  }

  /* ==================== 2. 兼容 2.3 的程序化双面悬挂海报生成器 ==================== */
  function makePosterCanvasTexture(cfg, isBack = false) {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 680;
    const g = cv.getContext('2d');
    g.fillStyle = isBack ? '#F2F0EB' : '#F8F6F1';
    g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = 'rgba(32, 35, 33, 0.22)';
    g.lineWidth = 3;
    g.strokeRect(20, 20, cv.width - 40, cv.height - 40);

    g.fillStyle = '#A04D3E';
    g.font = '600 18px "Instrument Sans", sans-serif';
    g.fillText((cfg.kicker || 'CURATED STUDY').toUpperCase(), 44, 70);
    g.fillStyle = '#656159';
    g.font = '500 16px "Instrument Sans", sans-serif';
    g.fillText(cfg.num || '01', cv.width - 78, 70);

    g.strokeStyle = 'rgba(32, 35, 33, 0.16)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(44, 90);
    g.lineTo(cv.width - 44, 90);
    g.stroke();

    if (!isBack) {
      const accent = cfg.accent || '#849176';
      g.fillStyle = accent;
      g.globalAlpha = 0.18;
      g.fillRect(44, 118, cv.width - 88, 224);
      g.globalAlpha = 1;
      g.strokeStyle = '#202321';
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(110, 316);
      g.lineTo(110, 206);
      g.arc(182, 206, 72, Math.PI, 0, false);
      g.lineTo(254, 316);
      g.stroke();
      g.fillStyle = '#A04D3E';
      g.globalAlpha = 0.84;
      g.beginPath();
      g.arc(330, 218, 46, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;

      g.fillStyle = '#202321';
      g.font = '600 30px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      wrapText(g, cfg.title, 44, 404, cv.width - 88, 44, 2);
      g.fillStyle = '#656159';
      g.font = '400 19px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      wrapText(g, cfg.subtitle || '', 44, 506, cv.width - 88, 30, 3);
      g.fillStyle = '#A04D3E';
      g.font = '600 17px "Noto Sans SC", sans-serif';
      g.fillText('点击展开阅读 →', 44, 630);
    } else {
      g.fillStyle = '#202321';
      g.font = '600 25px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      wrapText(g, cfg.title, 44, 146, cv.width - 88, 36, 2);
      g.fillStyle = 'rgba(160, 77, 62, 0.10)';
      g.fillRect(44, 226, cv.width - 88, 152);
      g.fillStyle = '#A04D3E';
      g.fillRect(44, 226, 6, 152);
      g.fillStyle = '#202321';
      g.font = '500 19px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      wrapText(g, cfg.backQuote || cfg.summary || '', 66, 266, cv.width - 126, 30, 4);
      g.fillStyle = '#8E715F';
      g.font = '600 16px "Noto Sans SC", sans-serif';
      g.fillText('核心关注维度', 44, 424);
      g.fillStyle = '#202321';
      g.font = '400 18px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      (cfg.backPoints || []).slice(0, 3).forEach((pt, idx) => {
        wrapText(g, `· ${pt}`, 44, 462 + idx * 44, cv.width - 88, 26, 1);
      });
    }
    const tex = new T.CanvasTexture(cv);
    tex.encoding = T.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
    let line = '';
    let row = 0;
    for (const ch of String(text || '')) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line) {
        row++;
        if (row >= maxLines) {
          ctx.fillText(line.slice(0, -1) + '…', x, y + (row - 1) * lineH);
          return;
        }
        ctx.fillText(line, x, y + (row - 1) * lineH);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, y + row * lineH);
  }

  function createHangingPoster(cfg) {
    const mount = new T.Group();
    mount.name = `PosterMount_${cfg.objectId}`;
    const walnutMat = new T.MeshLambertMaterial({ color: new T.Color(0x8e715f).convertSRGBToLinear() });
    const ropeMat = new T.MeshLambertMaterial({ color: new T.Color(0x9a8973).convertSRGBToLinear() });
    const bronzeMat = new T.MeshStandardMaterial({ color: new T.Color(0xac8b5c).convertSRGBToLinear(), metalness: 0.78, roughness: 0.34 });

    const w = cfg.width || 0.68;
    const h = cfg.height || 0.92;
    const nail = new T.Mesh(new T.CylinderGeometry(0.011, 0.011, 0.036, 10), bronzeMat);
    nail.rotation.x = Math.PI / 2;
    nail.position.set(0, h * 0.5 + 0.14, 0);
    mount.add(nail);

    const ropeL = new T.Mesh(new T.CylinderGeometry(0.0035, 0.0035, 0.22, 6), ropeMat);
    ropeL.position.set(-w * 0.18, h * 0.5 + 0.07, 0.004);
    ropeL.rotation.z = -0.68;
    const ropeR = new T.Mesh(new T.CylinderGeometry(0.0035, 0.0035, 0.22, 6), ropeMat);
    ropeR.position.set(w * 0.18, h * 0.5 + 0.07, 0.004);
    ropeR.rotation.z = 0.68;
    mount.add(ropeL, ropeR);

    const sheetGroup = new T.Group();
    sheetGroup.name = `PosterSheet_${cfg.objectId}`;
    const topBar = new T.Mesh(new T.BoxGeometry(w + 0.036, 0.022, 0.020), walnutMat);
    topBar.position.set(0, h * 0.5 + 0.01, 0);
    const botBar = new T.Mesh(new T.BoxGeometry(w + 0.036, 0.018, 0.018), walnutMat);
    botBar.position.set(0, -h * 0.5 - 0.008, 0);

    const frontTex = makePosterCanvasTexture(cfg, false);
    const backTex = makePosterCanvasTexture(cfg, true);
    const frontMat = createSketchRevealMaterial(frontTex);
    const backMat = new T.MeshBasicMaterial({ map: backTex });

    const frontMesh = new T.Mesh(new T.PlaneGeometry(w, h), frontMat);
    frontMesh.position.z = 0.005;
    const backMesh = new T.Mesh(new T.PlaneGeometry(w, h), backMat);
    backMesh.position.z = -0.005;
    backMesh.rotation.y = Math.PI;

    for (const m of [topBar, botBar, frontMesh, backMesh]) {
      m.userData.exhibitId = cfg.objectId;
      m.userData.isPosterPart = true;
    }
    sheetGroup.userData.isPosterSheet = true;
    sheetGroup.userData.objectId = cfg.objectId;
    sheetGroup.add(topBar, botBar, frontMesh, backMesh);
    mount.add(sheetGroup);
    mount.userData.isHangingPoster = true;
    mount.userData.objectId = cfg.objectId;
    mount.userData.phase = Math.random() * Math.PI * 2;
    return mount;
  }

  /* ==================== 3. 2.4 统一物件交互管理器 ==================== */
  class InteractionManager {
    constructor(scene, camera, reducedMotion) {
      this.scene = scene;
      this.camera = camera;
      this.reduced = Boolean(reducedMotion);

      this.state = 'IDLE'; // IDLE | HOVER | INSPECT | OPEN
      this.hoveredTarget = null;
      this.inspected = null;

      // 六类已注册交互物件池（快速划过可立即平滑逆转，无补间堆叠与材质残留）
      this.items = []; // { id, mesh, kind, origPos, origRot, liftDir, reveal, lift, phase, frontMat }
      this.posters = []; // 程序化悬挂海报（兼容 2.3）

      this.inspectStage = new T.Group();
      this.inspectStage.name = 'ObjectInspectStage';
      this.scene.add(this.inspectStage);
      this.animTime = 0;
    }

    registerExhibitMesh(mesh, objectId, kind = 'poster', liftDir = null) {
      const map = mesh.material?.map || null;
      let revealMat = mesh.material;
      if (map && !mesh.material?.userData?.isSketchReveal) {
        const idleReveal = kind === 'screen' ? 0.84 : 0.64;
        revealMat = createSketchRevealMaterial(map, { idleReveal });
        mesh.material = revealMat;
      }
      mesh.userData.interactionKind = kind;
      mesh.userData.exhibitId = objectId;

      mesh.updateWorldMatrix(true, false);
      const normals = mesh.geometry.getAttribute('normal');
      const worldNormal = V(0, 0, 0);
      const vertexNormal = V(0, 0, 0);
      for (let i = 0; i < (normals?.count || 0); i++) {
        worldNormal.add(vertexNormal.fromBufferAttribute(normals, i));
      }
      if (worldNormal.lengthSq() < 1e-6) worldNormal.set(0, 0, 1);
      worldNormal.applyNormalMatrix(new T.Matrix3().getNormalMatrix(mesh.matrixWorld));
      const facing = liftDir || V(0, 1, 0);
      if (worldNormal.dot(facing) < -0.15) worldNormal.negate();
      // Mesh positions are parent-local. Preserve one meter of world displacement under scaling.
      const dir = mesh.parent
        ? worldNormal.applyMatrix3(new T.Matrix3().setFromMatrix4(mesh.parent.matrixWorld).invert())
        : worldNormal;

      this.items.push({
        id: objectId,
        mesh,
        kind,
        origPos: mesh.position.clone(),
        origRot: mesh.rotation.clone(),
        liftDir: dir,
        idleReveal: revealMat?.userData?.idleReveal ?? 0.64,
        reveal: revealMat?.userData?.idleReveal ?? 0.64,
        lift: 0,
        swayBoost: 0,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // 向下兼容 2.3 注册方法
    registerPainting(mesh, objectId) {
      this.registerExhibitMesh(mesh, objectId, 'poster');
    }

    registerScreen(mesh, objectId) {
      this.registerExhibitMesh(mesh, objectId, 'screen', V(0, 1, 0));
    }

    registerPoster(mount, sheet, frontMat) {
      this.posters.push({
        id: mount.userData.objectId,
        mount,
        sheet,
        frontMat,
        reveal: frontMat?.userData?.idleReveal ?? 0.64,
        swayBoost: 0,
      });
    }

    setHover(target) {
      if (this.state === 'INSPECT' || this.state === 'OPEN') return;
      this.hoveredTarget = target;
      this.state = target ? 'HOVER' : 'IDLE';
    }

    clearHover() {
      this.hoveredTarget = null;
      if (this.state === 'HOVER') this.state = 'IDLE';
    }

    // 计算任意 3D 展品在当前视口中的屏幕投影矩形，驱动 3D→DOM Shared Element FLIP 过渡
    projectObjectScreenRect(obj) {
      if (!obj) return null;
      obj.updateWorldMatrix(true, false);
      const box = new T.Box3().setFromObject(obj);
      if (box.isEmpty()) return null;
      const pts = [
        V(box.min.x, box.min.y, box.min.z), V(box.min.x, box.min.y, box.max.z),
        V(box.min.x, box.max.y, box.min.z), V(box.min.x, box.max.y, box.max.z),
        V(box.max.x, box.min.y, box.min.z), V(box.max.x, box.min.y, box.max.z),
        V(box.max.x, box.max.y, box.min.z), V(box.max.x, box.max.y, box.max.z),
      ];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let anyInFront = false;
      const w = window.innerWidth;
      const h = window.innerHeight;
      for (const p of pts) {
        p.project(this.camera);
        if (p.z >= -1 && p.z <= 1) anyInFront = true;
        const sx = (p.x + 1) * 0.5 * w;
        const sy = (1 - p.y) * 0.5 * h;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
      if (!anyInFront || !Number.isFinite(minX)) return null;
      const left = clamp(minX, 12, w - 72);
      const top = clamp(minY, 12, h - 72);
      const width = clamp(maxX - minX, 64, w * 0.65);
      const height = clamp(maxY - minY, 64, h * 0.72);
      return { left, top, width, height };
    }

    beginInspectObject(objectId, sourceObj, kind) {
      if (this.inspected) this.endInspectObject(true);
      this.state = 'INSPECT';
      const entry = {
        id: objectId,
        kind,
        sourceObj,
        proxy: null,
        hiddenMeshes: [],
        startPos: V(0, 0, 0),
        startQuat: new T.Quaternion(),
        startScale: V(1, 1, 1),
        progress: 0,
        closing: false,
        flipped: kind === 'hanging',
        onClosed: null,
      };

      if ((kind === 'poster' || kind === 'hanging' || kind === 'painting' || kind === 'book') && sourceObj) {
        let targetNode = sourceObj;
        if (kind === 'hanging' || kind === 'poster') {
          let curNode = sourceObj;
          while (curNode && !curNode.userData?.isPosterSheet) curNode = curNode.parent;
          if (curNode) targetNode = curNode;
        }
        targetNode.updateWorldMatrix(true, false);
        targetNode.getWorldPosition(entry.startPos);
        targetNode.getWorldQuaternion(entry.startQuat);
        targetNode.getWorldScale(entry.startScale);

        const proxy = targetNode.clone(true);
        proxy.traverse(o => {
          if (o.isMesh && o.material?.userData?.isSketchReveal) {
            const mClone = o.material.clone();
            mClone.uniforms = {
              uMap: { value: o.material.uniforms.uMap.value },
              uReveal: { value: 1.0 },
              uGlow: { value: 0.08 },
              uBronzeRim: { value: 0.75 },
            };
            o.material = mClone;
          }
        });
        proxy.position.copy(entry.startPos);
        proxy.quaternion.copy(entry.startQuat);
        proxy.scale.copy(entry.startScale);

        targetNode.visible = false;
        entry.hiddenMeshes.push(targetNode);
        entry.proxy = proxy;
        this.inspectStage.add(proxy);
      }
      this.inspected = entry;
      return entry;
    }

    markOpen() {
      this.state = 'OPEN';
    }

    endInspectObject(instant = false, onClosed = null) {
      const cur = this.inspected;
      if (!cur) {
        this.state = 'IDLE';
        if (onClosed) onClosed();
        return;
      }
      if (instant || this.reduced || !cur.proxy) {
        this._cleanupInspect(cur);
        this.inspected = null;
        this.state = 'IDLE';
        if (onClosed) onClosed();
        return;
      }
      cur.closing = true;
      cur.onClosed = onClosed;
    }

    _cleanupInspect(entry) {
      if (!entry) return;
      if (entry.proxy) {
        this.inspectStage.remove(entry.proxy);
        entry.proxy = null;
      }
      for (const m of entry.hiddenMeshes || []) {
        m.visible = true;
      }
    }

    update(dt) {
      this.animTime += dt;
      // 80ms 内快速启动、250–380ms 自然收敛（快速划过可立即逆转零残留）
      const colorDamp = this.reduced ? 1 : 1 - Math.exp(-dt * 11.0);
      const liftDamp = this.reduced ? 1 : 1 - Math.exp(-dt * 12.5);
      const hoveredId = this.hoveredTarget?.kind === 'exhibit' ? this.hoveredTarget.id : null;
      const inspectId = this.inspected && !this.inspected.closing ? this.inspected.id : null;

      for (const it of this.items) {
        const active = hoveredId === it.id || inspectId === it.id;
        it.reveal = lerp(it.reveal, active ? 1.0 : it.idleReveal, colorDamp);
        const maxLift = it.kind === 'screen' ? 0.012 : it.kind === 'hanging' ? 0.018 : 0.015;
        it.lift = lerp(it.lift, active ? maxLift : 0.0, liftDamp);
        it.swayBoost = lerp(it.swayBoost, active ? 1.0 : 0.0, colorDamp);

        const u = it.mesh.material?.uniforms;
        if (u?.uReveal) {
          u.uReveal.value = it.reveal;
          u.uGlow.value = active ? (it.kind === 'screen' ? 0.24 : 0.14) : 0.0;
          if (u.uBronzeRim) u.uBronzeRim.value = lerp(u.uBronzeRim.value, active ? 1.0 : 0.0, colorDamp);
        }

        // 专属物理微动效
        it.mesh.position.copy(it.origPos).addScaledVector(it.liftDir, it.lift);
        if (!this.reduced && it.kind === 'hanging' && it.mesh.visible) {
          const baseSway = Math.sin(this.animTime * 1.2 + it.phase) * 0.006;
          const hoverSway = Math.sin(this.animTime * 3.1 + it.phase) * 0.008 * it.swayBoost;
          it.mesh.rotation.z = it.origRot.z + baseSway + hoverSway;
        }
      }

      // 兼容程序化悬挂海报
      for (const ps of this.posters) {
        const active = hoveredId === ps.id || inspectId === ps.id;
        ps.reveal = lerp(ps.reveal, active ? 1.0 : 0.64, colorDamp);
        ps.swayBoost = lerp(ps.swayBoost, active ? 1.0 : 0.0, colorDamp);
        if (ps.frontMat?.uniforms?.uReveal) {
          ps.frontMat.uniforms.uReveal.value = ps.reveal;
          ps.frontMat.uniforms.uGlow.value = active ? 0.14 : 0.0;
          if (ps.frontMat.uniforms.uBronzeRim) ps.frontMat.uniforms.uBronzeRim.value = active ? 1.0 : 0.0;
        }
        if (!this.reduced && ps.sheet.visible) {
          const ph = ps.mount.userData.phase || 0;
          ps.sheet.rotation.z = Math.sin(this.animTime * 1.15 + ph) * 0.014 + Math.sin(this.animTime * 3.0 + ph) * 0.028 * ps.swayBoost;
        }
      }

      // 实体聚焦展开过渡动画（为 3D→DOM Shared Element 过渡铺垫物理动势）
      const cur = this.inspected;
      if (cur && cur.proxy) {
        const speed = cur.closing ? 3.8 : 3.2;
        cur.progress = clamp(cur.progress + (cur.closing ? -dt * speed : dt * speed), 0, 1);
        const t = easeOutQuint(cur.progress);
        const camForward = V(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
        const camRight = V(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
        const camUp = V(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

        const isDesktop = window.innerWidth >= 900;
        const dist = cur.kind === 'hanging' ? 1.25 : 1.75;
        const sideOffset = isDesktop ? -0.22 : 0.0;
        const targetPos = this.camera.position.clone()
          .addScaledVector(camForward, dist)
          .addScaledVector(camRight, sideOffset)
          .addScaledVector(camUp, -0.02);

        const faceMat = new T.Matrix4().lookAt(this.camera.position, targetPos, camUp);
        const targetQuat = new T.Quaternion().setFromRotationMatrix(faceMat);
        if (cur.kind === 'hanging') {
          const swing = Math.sin(cur.progress * Math.PI) * 0.18;
          targetQuat.multiply(new T.Quaternion().setFromAxisAngle(V(0, 1, 0), swing));
        }

        cur.proxy.position.lerpVectors(cur.startPos, targetPos, t);
        cur.proxy.quaternion.slerpQuaternions(cur.startQuat, targetQuat, t);
        const sBoost = cur.kind === 'hanging' ? 1.08 : 0.96;
        cur.proxy.scale.lerpVectors(cur.startScale, cur.startScale.clone().multiplyScalar(sBoost), t);

        if (cur.closing && cur.progress <= 0.001) {
          const cb = cur.onClosed;
          this._cleanupInspect(cur);
          this.inspected = null;
          this.state = 'IDLE';
          if (cb) cb();
        }
      }
    }
  }

  function easeOutQuint(t) { return 1 - Math.pow(1 - t, 5); }

  window.RizetInteraction = {
    InteractionManager,
    createHangingPoster,
    createSketchRevealMaterial,
  };
})();

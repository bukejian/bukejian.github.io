/* rizet ngan. — Spatial Experience 2.3 统一四态物件交互系统
 * 状态机：IDLE → HOVER / FOCUS → INSPECT → OPEN
 * 覆盖对象：
 *   1. 实体门（Door）：Hover 微开 18° + 显色提亮 → 点击 INSPECT 展示空间简介与“进入空间” → 二次确认 OPEN 充分展开并穿门入室；
 *   2. 墙面画作（Painting）：Hover 素描显露全彩 + 轻微浮起 → 点击 INSPECT 实体展框平滑飞移至相机前方观察位并放大 → OPEN 打开统一阅读器；
 *   3. 悬挂海报（Poster，参考 ITom ProjectCard）：挂绳微摆 → Hover 摆动显色 → 点击 INSPECT 离绳飞至眼前并自然 180° 翻转展示背面摘要 → OPEN 打开详情；
 *   4. 显示器 / 书架 / 雕塑 / 庭院物件（Screen / Object）：遵循同一四态，具备柔和亮屏、轻浮与视角聚焦动画。
 * 状态保护：同一时间全局仅允许一个主动 INSPECT 物件，支持动画中断与平滑恢复。
 */
(() => {
  'use strict';

  const T = window.THREE;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = T.MathUtils.clamp;
  const lerp = T.MathUtils.lerp;

  /* ==================== 1. 素描低饱和 → 彩色显露混合材质（借鉴 ITom 画作显色节奏） ==================== */
  function createSketchRevealMaterial(tex, isUnlit = true) {
    const uniforms = {
      uMap: { value: tex },
      uReveal: { value: 0.34 }, // IDLE 保留温润插画低饱和韵味，HOVER/INSPECT 渐显 1.0 全彩
      uGlow: { value: 0.0 },
    };
    const mat = new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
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
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uMap, vUv);
          float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
          // 建筑暖纸素描感基底（非冷灰，保持暖象牙调）
          vec3 sketch = mix(vec3(0.86, 0.83, 0.77), vec3(lum * 1.03, lum * 0.99, lum * 0.92), 0.78);
          vec3 col = mix(sketch, c.rgb, clamp(uReveal, 0.0, 1.0));
          col += vec3(0.06, 0.045, 0.03) * uGlow;
          gl_FragColor = vec4(col, c.a);
        }
      `,
    });
    mat.userData.isSketchReveal = true;
    mat.userData.unlit = isUnlit;
    return mat;
  }

  /* ==================== 2. 建筑插画风双面暖纸悬挂海报生成器（借鉴 ITom ProjectCard） ==================== */
  function makePosterCanvasTexture(cfg, isBack = false) {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 680;
    const g = cv.getContext('2d');

    // 暖白纸面基底与微细边框
    g.fillStyle = isBack ? '#f4efe5' : '#f7f3ea';
    g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = 'rgba(89, 69, 54, 0.28)';
    g.lineWidth = 4;
    g.strokeRect(20, 20, cv.width - 40, cv.height - 40);

    // 顶栏小标
    g.fillStyle = '#a56f58';
    g.font = '600 18px "Instrument Sans", sans-serif';
    g.fillText((cfg.kicker || 'CURATED STUDY').toUpperCase(), 46, 72);

    g.fillStyle = '#77746b';
    g.font = '500 16px "Instrument Sans", sans-serif';
    g.fillText(cfg.num || '01', cv.width - 78, 72);

    // 细分割线
    g.strokeStyle = 'rgba(89, 69, 54, 0.2)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(46, 92);
    g.lineTo(cv.width - 46, 92);
    g.stroke();

    if (!isBack) {
      // 正面：克制几何建筑图形构图 + 标题
      const accent = cfg.accent || '#778064';
      g.fillStyle = accent;
      g.globalAlpha = 0.16;
      g.fillRect(46, 120, cv.width - 92, 236);
      g.globalAlpha = 1;

      // 拱门与结构线稿
      g.strokeStyle = '#594536';
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(110, 326);
      g.lineTo(110, 210);
      g.arc(185, 210, 75, Math.PI, 0, false);
      g.lineTo(260, 326);
      g.stroke();

      g.fillStyle = '#a56f58';
      g.globalAlpha = 0.82;
      g.beginPath();
      g.arc(330, 224, 48, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;

      g.strokeStyle = 'rgba(41, 42, 37, 0.42)';
      g.lineWidth = 1.5;
      g.strokeRect(292, 168, 126, 158);

      // 标题
      g.fillStyle = '#292a25';
      g.font = '600 32px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      wrapText(g, cfg.title, 46, 412, cv.width - 92, 46, 2);

      g.fillStyle = '#77746b';
      g.font = '400 20px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      wrapText(g, cfg.subtitle || '', 46, 514, cv.width - 92, 32, 3);

      // 底部提示
      g.fillStyle = '#594536';
      g.font = '500 17px "Noto Sans SC", sans-serif';
      g.fillText('点击翻转查看核心判断 ↺', 46, 632);
    } else {
      // 背面：翻转后立即可读的产品判断摘要
      g.fillStyle = '#292a25';
      g.font = '600 26px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      wrapText(g, cfg.title, 46, 146, cv.width - 92, 38, 2);

      // 核心判断引用框
      g.fillStyle = 'rgba(165, 111, 88, 0.10)';
      g.fillRect(46, 226, cv.width - 92, 152);
      g.fillStyle = '#a56f58';
      g.fillRect(46, 226, 6, 152);

      g.fillStyle = '#292a25';
      g.font = '500 20px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      wrapText(g, cfg.backQuote || cfg.summary || '', 68, 266, cv.width - 130, 32, 4);

      // 要点
      g.fillStyle = '#594536';
      g.font = '600 17px "Noto Sans SC", sans-serif';
      g.fillText('关键关注维度', 46, 424);

      g.fillStyle = '#393933';
      g.font = '400 18px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      const bullets = cfg.backPoints || [];
      bullets.slice(0, 3).forEach((pt, idx) => {
        wrapText(g, `· ${pt}`, 46, 462 + idx * 44, cv.width - 92, 26, 1);
      });

      g.fillStyle = '#778064';
      g.font = '600 16px "Instrument Sans", "Noto Sans SC", sans-serif';
      g.fillText('RIZET NGAN · 点击右侧阅读完整案例', 46, 630);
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
    // 根挂载节点（留在墙面/挂绳上，负责静止摆动）
    const mount = new T.Group();
    mount.name = `PosterMount_${cfg.objectId}`;

    const walnutMat = new T.MeshLambertMaterial({ color: new T.Color(0x594536).convertSRGBToLinear() });
    const ropeMat = new T.MeshLambertMaterial({ color: new T.Color(0x8e7c66).convertSRGBToLinear() });
    const brassMat = new T.MeshStandardMaterial({ color: new T.Color(0xc8a15d).convertSRGBToLinear(), metalness: 0.72, roughness: 0.34 });

    const w = cfg.width || 0.72;
    const h = cfg.height || 0.96;

    // 墙面固定钉与细麻绳（保持在原位，海报被取下查看时挂绳留在墙面！）
    const nail = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.04, 10), brassMat);
    nail.rotation.x = Math.PI / 2;
    nail.position.set(0, h * 0.5 + 0.16, 0);
    mount.add(nail);

    const ropeL = new T.Mesh(new T.CylinderGeometry(0.004, 0.004, 0.24, 6), ropeMat);
    ropeL.position.set(-w * 0.18, h * 0.5 + 0.08, 0.004);
    ropeL.rotation.z = -0.68;
    const ropeR = new T.Mesh(new T.CylinderGeometry(0.004, 0.004, 0.24, 6), ropeMat);
    ropeR.position.set(w * 0.18, h * 0.5 + 0.08, 0.004);
    ropeR.rotation.z = 0.68;
    mount.add(ropeL, ropeR);

    // 可脱离挂绳自由飞到眼前的实体海报叶组
    const sheetGroup = new T.Group();
    sheetGroup.name = `PosterSheet_${cfg.objectId}`;

    const topBar = new T.Mesh(new T.BoxGeometry(w + 0.04, 0.026, 0.024), walnutMat);
    topBar.position.set(0, h * 0.5 + 0.01, 0);
    const botBar = new T.Mesh(new T.BoxGeometry(w + 0.04, 0.022, 0.022), walnutMat);
    botBar.position.set(0, -h * 0.5 - 0.008, 0);

    const frontTex = makePosterCanvasTexture(cfg, false);
    const backTex = makePosterCanvasTexture(cfg, true);
    const frontMat = createSketchRevealMaterial(frontTex, true);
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

  /* ==================== 3. 统一四态物件交互管理器（InteractionManager） ==================== */
  class InteractionManager {
    constructor(scene, camera, reducedMotion) {
      this.scene = scene;
      this.camera = camera;
      this.reduced = reducedMotion;

      // 四态追踪：IDLE | HOVER | INSPECT | OPEN
      this.state = 'IDLE';
      this.hoveredTarget = null;   // { kind: 'door'|'exhibit', id, object, meta }
      this.inspected = null;       // 当前唯一 INSPECT 对象及其三维飞行动画状态

      // 所有已注册的可显色/可浮起展品（用于每帧平滑阻尼插值）
      this.paintings = [];   // { mesh, origPos, mat, reveal, lift }
      this.posters = [];     // { mount, sheet, frontMat, swayAmp }
      this.screens = [];     // { mesh, origPos, glow }

      // 飞行检查承载层（置于 scene 根部，便于任何展框/海报平滑脱离墙面飞至相机正前方）
      this.inspectStage = new T.Group();
      this.inspectStage.name = 'ObjectInspectStage';
      this.scene.add(this.inspectStage);
      this.animTime = 0;
    }

    registerPainting(mesh, objectId) {
      const map = mesh.material?.map || null;
      if (map) {
        const revealMat = createSketchRevealMaterial(map, true);
        mesh.material = revealMat;
      }
      mesh.userData.interactionKind = 'painting';
      mesh.userData.exhibitId = objectId;
      this.paintings.push({
        id: objectId,
        mesh,
        origPos: mesh.position.clone(),
        reveal: 0.36,
        lift: 0,
      });
    }

    registerPoster(mount, sheet, frontMat) {
      this.posters.push({
        id: mount.userData.objectId,
        mount,
        sheet,
        frontMat,
        reveal: 0.42,
        swayBoost: 0,
      });
    }

    registerScreen(mesh, objectId) {
      mesh.userData.interactionKind = 'screen';
      mesh.userData.exhibitId = objectId;
      this.screens.push({
        id: objectId,
        mesh,
        origPos: mesh.position.clone(),
        lift: 0,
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

    // 启动 3D 实体飞至相机前方观察（墙面画作放大近赏 / 悬挂海报离绳 180° 翻转）
    beginInspectObject(objectId, sourceObj, kind) {
      // 同一时间只允许一个主动 INSPECT 物件：若有前一个立即优雅收起！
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
        flipped: kind === 'poster',
        onClosed: null,
      };

      if ((kind === 'painting' || kind === 'poster') && sourceObj) {
        // 找到真实要飞行的展示节点（海报向上查找 isPosterSheet 节点，画作取 mesh）
        let targetNode = sourceObj;
        if (kind === 'poster') {
          let curNode = sourceObj;
          while (curNode && !curNode.userData?.isPosterSheet) curNode = curNode.parent;
          if (curNode) {
            targetNode = curNode;
          } else {
            // 若点击的是关联热区，自动选择距相机最近的同 ID 悬挂海报实体脱离挂绳飞到眼前翻转！
            const camP = this.camera.position;
            const cands = this.posters
              .filter(ps => ps.id === objectId)
              .map(ps => ({ ps, d: ps.mount.getWorldPosition(V(0, 0, 0)).distanceTo(camP) }))
              .sort((a, b) => a.d - b.d);
            if (cands[0]) targetNode = cands[0].ps.sheet;
          }
        }

        targetNode.updateWorldMatrix(true, false);
        targetNode.getWorldPosition(entry.startPos);
        targetNode.getWorldQuaternion(entry.startQuat);
        targetNode.getWorldScale(entry.startScale);

        // 克隆高保真实体代理飞向相机前，同时临时隐藏原位实体避免重影（完全无损原场景树！）
        const proxy = targetNode.clone(true);
        proxy.traverse(o => {
          if (o.isMesh && o.material?.userData?.isSketchReveal) {
            const mClone = o.material.clone();
            mClone.uniforms = {
              uMap: { value: o.material.uniforms.uMap.value },
              uReveal: { value: 1.0 },
              uGlow: { value: 0.08 },
            };
            o.material = mClone;
          }
        });
        proxy.position.copy(entry.startPos);
        proxy.quaternion.copy(entry.startQuat);
        proxy.scale.copy(entry.startScale);

        // 隐藏原位节点，恢复时还原可见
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
      const damp = this.reduced ? 1 : 1 - Math.exp(-dt * 8.5);
      const hoveredId = this.hoveredTarget?.kind === 'exhibit' ? this.hoveredTarget.id : null;
      const inspectId = this.inspected && !this.inspected.closing ? this.inspected.id : null;

      // 1. 墙面画作：Hover 素描→全彩显露 + 轻微向前浮起（沿自身 X 法线方向 +0.08m）
      for (const p of this.paintings) {
        const active = hoveredId === p.id || inspectId === p.id;
        p.reveal = lerp(p.reveal, active ? 1.0 : 0.36, damp);
        p.lift = lerp(p.lift, active ? 0.075 : 0.0, damp);
        if (p.mesh.material?.uniforms?.uReveal) {
          p.mesh.material.uniforms.uReveal.value = p.reveal;
          p.mesh.material.uniforms.uGlow.value = active ? 0.16 : 0.0;
        }
        p.mesh.position.x = p.origPos.x + p.lift;
      }

      // 2. 悬挂海报：柔和微摆 + Hover 显色并微幅加大摆动
      for (const ps of this.posters) {
        const active = hoveredId === ps.id || inspectId === ps.id;
        ps.reveal = lerp(ps.reveal, active ? 1.0 : 0.44, damp);
        ps.swayBoost = lerp(ps.swayBoost, active ? 1.0 : 0.0, damp);
        if (ps.frontMat?.uniforms?.uReveal) {
          ps.frontMat.uniforms.uReveal.value = ps.reveal;
          ps.frontMat.uniforms.uGlow.value = active ? 0.15 : 0.0;
        }
        if (!this.reduced && ps.sheet.visible) {
          const ph = ps.mount.userData.phase || 0;
          const baseSway = Math.sin(this.animTime * 1.15 + ph) * 0.016;
          const hoverSway = Math.sin(this.animTime * 3.2 + ph) * 0.032 * ps.swayBoost;
          ps.sheet.rotation.z = baseSway + hoverSway;
          ps.sheet.rotation.x = Math.cos(this.animTime * 1.6 + ph) * 0.018 * (0.4 + ps.swayBoost);
        }
      }

      // 3. 屏幕与书桌核心展品：Hover 轻抬反馈
      for (const sc of this.screens) {
        const active = hoveredId === sc.id || inspectId === sc.id;
        sc.lift = lerp(sc.lift, active ? 0.028 : 0.0, damp);
        sc.mesh.position.y = sc.origPos.y + sc.lift;
      }

      // 4. 当前处于 INSPECT 态的飞入实体展框 / 翻转悬挂海报平滑动画
      const cur = this.inspected;
      if (cur && cur.proxy) {
        const speed = cur.closing ? 3.2 : 2.6;
        cur.progress = clamp(cur.progress + (cur.closing ? -dt * speed : dt * speed), 0, 1);
        const t = easeOutQuint(cur.progress);

        // 计算目标观察位：位于相机视线正前方偏左（给右侧 Object Detail 展陈卡留出优雅呼吸感，上下不触顶底栏）
        const camForward = V(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
        const camRight = V(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
        const camUp = V(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

        const isDesktop = window.innerWidth >= 900;
        const dist = cur.kind === 'poster' ? 1.32 : 2.15;
        const sideOffset = isDesktop ? (cur.kind === 'poster' ? -0.26 : -0.34) : 0.0;
        const targetPos = this.camera.position.clone()
          .addScaledVector(camForward, dist)
          .addScaledVector(camRight, sideOffset)
          .addScaledVector(camUp, -0.02);

        // 目标旋转：faceMat(camera.position, targetPos) 使本地 +Z 朝向相机，彻底杜绝左右镜像反面！
        const faceMat = new T.Matrix4().lookAt(this.camera.position, targetPos, camUp);
        const targetQuat = new T.Quaternion().setFromRotationMatrix(faceMat);
        if (cur.kind === 'painting') {
          // Work / About 烘焙画框正面朝向本地 +X，绕 Y 旋转 -90° 使正面 (+X) 精准正向面对相机！
          const align = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), -Math.PI * 0.5);
          targetQuat.multiply(align);
        } else if (cur.kind === 'poster') {
          // 悬挂海报正面朝向本地 +Z，离绳后平滑旋转 180° 完整翻出背面精选判断摘要！
          const flipAngle = Math.PI * easeInOutCubic(cur.progress);
          const flipQ = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), flipAngle);
          targetQuat.multiply(flipQ);
        }

        const scaleBoost = cur.kind === 'poster' ? 1.02 : 0.78;
        const targetScale = cur.startScale.clone().multiplyScalar(scaleBoost);

        cur.proxy.position.lerpVectors(cur.startPos, targetPos, t);
        cur.proxy.quaternion.slerpQuaternions(cur.startQuat, targetQuat, t);
        cur.proxy.scale.lerpVectors(cur.startScale, targetScale, t);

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

  function easeOutQuint(t) {
    return 1 - Math.pow(1 - t, 5);
  }
  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  window.RizetInteraction = {
    InteractionManager,
    createHangingPoster,
    createSketchRevealMaterial,
  };
})();

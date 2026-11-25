/* rizet ngan. — Spatial Experience 2.2
 * Explore 第三人称房间有限制自由探索子系统（零 Mini 命名，归属统一主相机状态机管辖）
 * 能力覆盖：
 *   1. 建筑插画质感低饱和小比例角色（ExploreAvatar）+ 步态/转身/跃桌/悬升/落地动画 + 柔和动态落地影；
 *   2. 帧率无关 WASD 惯性加减速、反向先制动再转向、斜向速度归一化（无跳跃/冲刺）；
 *   3. 鼠标自由观察（不引发角色原地转圈）+ 滚轮真实三维距离缩放（不靠改 FOV 冒充）；
 *   4. 房间与大型家具精确碰撞 + 相机防穿墙距离裁剪；
 *   5. 实体门出口受控切房探测；
 *   6. 回归保留 Lab 工作台 Auto Mount（跃桌/落桌）与 Work 墙面展框 Wall Lift（悬升/落回）。
 */
(() => {
  'use strict';

  const T = window.THREE;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = T.MathUtils.clamp;
  const lerp = T.MathUtils.lerp;

  // 五个房间的真实物理可活动范围（相对各房间 worldZ 的偏移量）与障碍物
  const ROOM_BOUNDS = {
    lab: {
      minX: -6.78, maxX: -2.42, minDz: -2.55, maxDz: 2.55,
      spawn: [-3.22, 0.0, -0.35],
      faceLook: [-5.15, 0.92, -0.15],
      doorExit: { axis: 'x', threshold: -2.52, maxAbsDz: 0.88, side: -1 },
      obstacles: [
        // 中央胡桃木工作台（地面不可穿行，支持前缘 Auto Mount 跃上桌面）
        { id: 'lab-desk', minX: -5.65, maxX: -4.18, minDz: -1.42, maxDz: 1.48, topY: 0.78 },
        // 西北角书柜
        { id: 'lab-shelf', minX: -6.95, maxX: -6.15, minDz: -2.75, maxDz: -1.65 },
      ],
      autoMount: {
        // 靠工作台东侧（靠门一侧）即可平稳跃上桌面近赏笔电与草图
        triggerMinX: -4.22, triggerMaxX: -3.45, triggerMinDz: -1.15, triggerMaxDz: 1.15,
        deskMinX: -5.42, deskMaxX: -4.38, deskMinDz: -1.18, deskMaxDz: 1.18,
        topY: 0.78,
        safeFloor: [-3.55, 0, -0.2],
      },
    },
    work: {
      minX: -6.72, maxX: -2.42, minDz: -2.55, maxDz: 2.55,
      spawn: [-3.45, 0.0, 0.15],
      faceLook: [-6.7, 1.5, 0.0],
      doorExit: { axis: 'x', threshold: -2.52, maxAbsDz: 0.88, side: -1 },
      obstacles: [
        { id: 'work-plinth', minX: -5.15, maxX: -4.45, minDz: -0.45, maxDz: 0.45 },
      ],
      wallLifts: [
        {
          // Work 西墙：Actape 位于南半侧（dz = +1.30），Snug 位于北半侧（dz = -1.30）
          // 悬升位置优雅侧立于展框侧下方，绝不遮挡展品画面核心！
          id: 'actape',
          title: 'Actape',
          exhibitId: 'actape',
          triggerX: -5.85, triggerDz: 1.30, radius: 0.98,
          hoverPos: [-5.65, 1.02, 2.12],
          safeFloor: [-5.45, 0, 1.55],
          camPos: [-3.72, 1.70, 1.32],
          camLook: [-6.95, 1.66, 1.30],
        },
        {
          id: 'snug',
          title: 'Snug',
          exhibitId: 'snug',
          triggerX: -5.85, triggerDz: -1.30, radius: 0.98,
          hoverPos: [-5.65, 1.02, -2.12],
          safeFloor: [-5.45, 0, -1.55],
          camPos: [-3.72, 1.70, -1.32],
          camLook: [-6.95, 1.66, -1.30],
        },
      ],
    },
    courtyard: {
      minX: 2.48, maxX: 4.55, minDz: -2.65, maxDz: 2.65,
      spawn: [3.25, 0.0, 0.9],
      faceLook: [6.8, 1.1, -0.4],
      doorExit: { axis: 'x', threshold: 2.58, maxAbsDz: 1.1, side: 1 },
      obstacles: [
        { id: 'garden-urn', minX: 3.55, maxX: 4.35, minDz: 1.0, maxDz: 1.85 },
        { id: 'garden-bench', minX: 3.35, maxX: 4.05, minDz: -1.65, maxDz: -0.65 },
      ],
    },
    notes: {
      minX: -6.58, maxX: -2.42, minDz: -2.55, maxDz: 2.55,
      spawn: [-3.45, 0.0, 0.55],
      faceLook: [-6.6, 1.45, 0.0],
      doorExit: { axis: 'x', threshold: -2.52, maxAbsDz: 0.88, side: -1 },
      obstacles: [
        { id: 'notes-desk', minX: -5.55, maxX: -4.45, minDz: -1.1, maxDz: 1.1 },
      ],
    },
    about: {
      minX: -6.62, maxX: -2.42, minDz: -2.55, maxDz: 2.55,
      spawn: [-3.55, 0.0, 0.35],
      faceLook: [-6.7, 1.5, 0.0],
      doorExit: { axis: 'x', threshold: -2.52, maxAbsDz: 0.88, side: -1 },
      obstacles: [
        { id: 'about-bench', minX: -6.35, maxX: -5.35, minDz: -0.4, maxDz: 1.4 },
        { id: 'about-pedestal', minX: -6.45, maxX: -5.45, minDz: -2.05, maxDz: -1.15 },
      ],
    },
  };

  function makeRoundedBox(w, h, d) {
    return new T.BoxGeometry(w, h, d);
  }

  /* ==================== 1. 建筑插画风第三人称探索角色（ExploreAvatar） ==================== */
  class ExploreAvatar {
    constructor() {
      this.group = new T.Group();
      this.group.name = 'ExploreAvatar';
      this.group.visible = false;
      this.group.scale.setScalar(0.92);

      this.rig = new T.Group();
      this.group.add(this.rig);

      const matCoat = new T.MeshLambertMaterial({ color: new T.Color(0x465848).convertSRGBToLinear() }); // 橄榄深林外套
      const matSkin = new T.MeshLambertMaterial({ color: new T.Color(0xdcc2a5).convertSRGBToLinear() }); // 暖象牙肤色
      const matShirt = new T.MeshLambertMaterial({ color: new T.Color(0xeae6dc).convertSRGBToLinear() });
      const matTerra = new T.MeshLambertMaterial({ color: new T.Color(0xa56f58).convertSRGBToLinear() }); // 赤陶点缀
      const matPants = new T.MeshLambertMaterial({ color: new T.Color(0x594536).convertSRGBToLinear() }); // 深胡桃木长裤
      const matShoe = new T.MeshLambertMaterial({ color: new T.Color(0xd8d0c3).convertSRGBToLinear() });
      const matHair = new T.MeshLambertMaterial({ color: new T.Color(0x292a25).convertSRGBToLinear() });

      const addPart = (parent, geo, mat, p, s) => {
        const m = new T.Mesh(geo, mat);
        m.position.set(p[0], p[1], p[2]);
        if (s) m.scale.set(s[0], s[1], s[2]);
        parent.add(m);
        return m;
      };

      const legGeo = new T.CylinderGeometry(0.036, 0.028, 0.30, 12);
      this.leftLeg = new T.Group();
      this.rightLeg = new T.Group();
      for (const [leg, x] of [[this.leftLeg, -0.045], [this.rightLeg, 0.045]]) {
        leg.position.set(x, 0.31, 0);
        this.rig.add(leg);
        addPart(leg, legGeo, matPants, [0, -0.15, 0], [1, 1, 0.9]);
        addPart(leg, makeRoundedBox(0.056, 0.034, 0.098), matShoe, [0, -0.295, 0.018]);
      }

      // 躯干（柔和收肩雕塑轮廓）与领口赤陶点缀
      this.torso = addPart(this.rig, new T.LatheGeometry(
        [[0.072, 0], [0.078, 0.03], [0.073, 0.14], [0.080, 0.22], [0.056, 0.265], [0.030, 0.275]].map(([x, y]) => new T.Vector2(x, y)),
        20
      ), matCoat, [0, 0.295, 0], [1, 1, 0.72]);
      addPart(this.rig, new T.CylinderGeometry(0.028, 0.034, 0.045, 12), matSkin, [0, 0.58, 0]);
      addPart(this.rig, new T.BoxGeometry(0.054, 0.14, 0.016), matShirt, [0, 0.47, 0.052]);
      addPart(this.rig, new T.BoxGeometry(0.018, 0.048, 0.012), matTerra, [-0.046, 0.48, 0.060]);

      this.leftArm = new T.Group();
      this.rightArm = new T.Group();
      for (const [arm, x] of [[this.leftArm, -0.090], [this.rightArm, 0.090]]) {
        arm.position.set(x, 0.525, 0);
        arm.rotation.z = x < 0 ? -0.07 : 0.07;
        this.rig.add(arm);
        addPart(arm, new T.SphereGeometry(0.025, 10, 8), matCoat, [0, 0, 0]);
        addPart(arm, new T.CylinderGeometry(0.024, 0.019, 0.20, 10), matCoat, [0, -0.10, 0]);
        addPart(arm, new T.SphereGeometry(0.020, 10, 8), matSkin, [0, -0.21, 0.004]);
      }

      this.head = addPart(this.rig, new T.SphereGeometry(0.052, 18, 14), matSkin, [0, 0.645, 0], [0.92, 1.08, 0.94]);
      addPart(this.rig, new T.SphereGeometry(0.054, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.60), matHair, [0, 0.662, -0.006], [0.98, 1.03, 1.0]);

      // 柔和接地环境影贴片
      const sc = document.createElement('canvas');
      sc.width = sc.height = 128;
      const ctx = sc.getContext('2d');
      const gr = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      gr.addColorStop(0, 'rgba(41, 42, 37, 0.36)');
      gr.addColorStop(0.6, 'rgba(41, 42, 37, 0.14)');
      gr.addColorStop(1, 'rgba(41, 42, 37, 0)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 128, 128);
      this.contactShadow = new T.Mesh(
        new T.PlaneGeometry(0.46, 0.46),
        new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), transparent: true, depthWrite: false, opacity: 0.85 })
      );
      this.contactShadow.rotation.x = -Math.PI / 2;
      this.contactShadow.position.y = 0.015;
      this.contactShadow.visible = false;

      this.animTime = 0;
      this.landTimer = 0;
      this.animState = 'idle'; // idle | walk | mount | float | land
    }

    setAnim(st) {
      if (st === 'land' && this.animState !== 'land') this.landTimer = 0.26;
      this.animState = st;
    }

    update(dt, speedNorm, turnRate, groundY, reducedMotion) {
      this.animTime += dt;
      const t = this.animTime;
      const heightAbove = Math.max(0, this.group.position.y - groundY);
      this.contactShadow.position.set(this.group.position.x, groundY + 0.016, this.group.position.z);
      const s = 1 + heightAbove * 0.45;
      this.contactShadow.scale.set(s, s, 1);
      this.contactShadow.material.opacity = clamp(0.84 - heightAbove * 0.35, 0.14, 0.84);
      this.contactShadow.visible = this.group.visible;

      if (reducedMotion) {
        this.rig.position.set(0, 0, 0);
        this.rig.rotation.set(0, 0, 0);
        this.rig.scale.set(1, 1, 1);
        this.leftLeg.rotation.x = this.rightLeg.rotation.x = 0;
        this.leftArm.rotation.x = this.rightArm.rotation.x = 0;
        return;
      }

      if (this.landTimer > 0) {
        this.landTimer = Math.max(0, this.landTimer - dt);
        const p = Math.sin((this.landTimer / 0.26) * Math.PI);
        this.rig.scale.set(1 + p * 0.07, 1 - p * 0.09, 1 + p * 0.07);
      } else {
        this.rig.scale.lerp(V(1, 1, 1), 1 - Math.exp(-dt * 12));
      }

      if (this.animState === 'walk') {
        const freq = 8.4;
        const amp = 0.46 * clamp(speedNorm, 0.15, 1);
        const swing = Math.sin(t * freq) * amp;
        this.leftLeg.rotation.x = swing;
        this.rightLeg.rotation.x = -swing;
        this.leftArm.rotation.x = -swing * 0.72;
        this.rightArm.rotation.x = swing * 0.72;
        this.rig.position.y = Math.abs(Math.cos(t * freq)) * 0.018 * speedNorm;
        this.rig.rotation.x = 0.06 * speedNorm;
        this.rig.rotation.z = clamp(-turnRate * 0.16, -0.12, 0.12);
      } else if (this.animState === 'mount') {
        this.leftLeg.rotation.x = -0.34;
        this.rightLeg.rotation.x = 0.28;
        this.leftArm.rotation.x = -0.55;
        this.rightArm.rotation.x = -0.55;
        this.rig.rotation.x = 0.14;
        this.rig.rotation.z = 0;
      } else if (this.animState === 'float') {
        const bob = Math.sin(t * 2.6) * 0.028;
        this.rig.position.y = bob;
        this.leftLeg.rotation.x = lerp(this.leftLeg.rotation.x, 0.12, dt * 6);
        this.rightLeg.rotation.x = lerp(this.rightLeg.rotation.x, -0.08, dt * 6);
        this.leftArm.rotation.x = lerp(this.leftArm.rotation.x, -0.18, dt * 6);
        this.rightArm.rotation.x = lerp(this.rightArm.rotation.x, -0.18, dt * 6);
        this.rig.rotation.x = lerp(this.rig.rotation.x, 0, dt * 6);
        this.rig.rotation.z = lerp(this.rig.rotation.z, 0, dt * 6);
      } else {
        const breath = Math.sin(t * 2.1) * 0.005;
        this.rig.position.y = lerp(this.rig.position.y, breath, 1 - Math.exp(-dt * 10));
        this.leftLeg.rotation.x = lerp(this.leftLeg.rotation.x, 0, 1 - Math.exp(-dt * 12));
        this.rightLeg.rotation.x = lerp(this.rightLeg.rotation.x, 0, 1 - Math.exp(-dt * 12));
        this.leftArm.rotation.x = lerp(this.leftArm.rotation.x, 0, 1 - Math.exp(-dt * 12));
        this.rightArm.rotation.x = lerp(this.rightArm.rotation.x, 0, 1 - Math.exp(-dt * 12));
        this.rig.rotation.x = lerp(this.rig.rotation.x, 0, 1 - Math.exp(-dt * 10));
        this.rig.rotation.z = lerp(this.rig.rotation.z, 0, 1 - Math.exp(-dt * 10));
      }
    }
  }

  /* ==================== 2. Explore 房间自由探索控制器 ==================== */
  class ExploreController {
    constructor(scene, reducedMotion) {
      this.scene = scene;
      this.reduced = reducedMotion;
      this.avatar = new ExploreAvatar();
      this.scene.add(this.avatar.group, this.avatar.contactShadow);

      this.active = false;
      this.roomId = null;
      this.roomZ = 0;

      // 角色物理运动状态
      this.charPos = V(0, 0, 0);
      this.charVel = V(0, 0, 0);
      this.charYaw = 0;
      this.targetYaw = 0;
      this.surface = 'floor'; // floor | desk

      // 独立第三人称相机轨道状态（鼠标观察与角色朝向分离，绝不原地转圈）
      this.camYaw = 0;
      this.camPitch = 0.28;
      this.targetCamYaw = 0;
      this.targetCamPitch = 0.28;
      this.orbitDist = 2.35;
      this.targetOrbitDist = 2.35;
      this.curCamPos = V(0, 1.5, 0);
      this.curCamLook = V(0, 1.0, 0);

      // 上下文特色动作：Auto Mount（跃桌） & Wall Lift（悬升）
      this.traversal = null;
      this.activeWallLift = null;
      this.mountIntent = 0;
      this.dismountIntent = 0;
      this.liftIntent = 0;
      this.actionCooldown = 0;
      this.doorExitTimer = 0;
      this.nearExit = false;

      // 移动端虚拟摇杆向量
      this.touchMove = { x: 0, y: 0 };
      this.keys = new Set();
      this.lastMouse = null;
    }

    getBounds() {
      return ROOM_BOUNDS[this.roomId] || ROOM_BOUNDS.lab;
    }

    enter(roomId, worldZ, fromCamPos, fromCamLook) {
      this.roomId = roomId;
      this.roomZ = worldZ;
      const b = this.getBounds();

      this.active = true;
      this.surface = 'floor';
      this.traversal = null;
      this.activeWallLift = null;
      this.mountIntent = 0;
      this.dismountIntent = 0;
      this.liftIntent = 0;
      this.actionCooldown = 0.45;
      this.doorExitTimer = 0;
      this.nearExit = false;
      this.keys.clear();
      this.touchMove.x = this.touchMove.y = 0;
      this.lastMouse = null;

      this.charPos.set(b.spawn[0], b.spawn[1], worldZ + b.spawn[2]);
      this.charVel.set(0, 0, 0);

      const faceTarget = V(b.faceLook[0], b.faceLook[1], worldZ + b.faceLook[2]);
      const dir = faceTarget.clone().sub(this.charPos);
      this.charYaw = this.targetYaw = Math.atan2(dir.x, dir.z);

      // 相机放置在角色后上方，自然看向房间核心陈设
      this.camYaw = this.targetCamYaw = this.charYaw;
      this.camPitch = this.targetCamPitch = 0.24;
      this.orbitDist = this.targetOrbitDist = 2.15;

      this.avatar.group.position.copy(this.charPos);
      this.avatar.group.rotation.y = this.charYaw;
      this.avatar.group.visible = true;
      this.avatar.setAnim('idle');

      if (fromCamPos && fromCamLook) {
        this.curCamPos.copy(fromCamPos);
        this.curCamLook.copy(fromCamLook);
      } else {
        const pose = this.computeDesiredCamera();
        this.curCamPos.copy(pose.pos);
        this.curCamLook.copy(pose.look);
      }
    }

    leave() {
      this.active = false;
      this.keys.clear();
      this.charVel.set(0, 0, 0);
      this.traversal = null;
      this.activeWallLift = null;
      this.touchMove.x = this.touchMove.y = 0;
      this.avatar.group.visible = false;
      this.avatar.contactShadow.visible = false;
      this.nearExit = false;
    }

    clearInput() {
      this.keys.clear();
      this.touchMove.x = this.touchMove.y = 0;
      this.lastMouse = null;
    }

    onMouseLook(dx, dy) {
      if (!this.active || this.activeWallLift) return;
      this.targetCamYaw -= dx * 0.0042;
      this.targetCamPitch = clamp(this.targetCamPitch + dy * 0.0032, -0.05, 0.72);
    }

    onWheelZoom(deltaY) {
      if (!this.active || this.activeWallLift) return;
      // 真实拉近/拉远相机三维臂长（限幅 1.35m–3.25m），严禁用 FOV 冒充！
      this.targetOrbitDist = clamp(this.targetOrbitDist + clamp(deltaY, -240, 240) * 0.0014, 1.35, 3.25);
    }

    isPointFreeOnFloor(x, z) {
      const b = this.getBounds();
      const dz = z - this.roomZ;
      const r = 0.20;
      if (x < b.minX + r || x > b.maxX - r || dz < b.minDz + r || dz > b.maxDz - r) return false;
      for (const ob of b.obstacles || []) {
        if (x > ob.minX - r && x < ob.maxX + r && dz > ob.minDz - r && dz < ob.maxDz + r) return false;
      }
      return true;
    }

    startAutoMount() {
      const b = this.getBounds();
      if (!b.autoMount || this.traversal || this.surface === 'desk') return false;
      const am = b.autoMount;
      const startPos = this.charPos.clone();
      const landZ = this.roomZ + clamp(this.charPos.z - this.roomZ, am.deskMinDz + 0.15, am.deskMaxDz - 0.15);
      const endPos = V(am.deskMaxX - 0.18, am.topY, landZ);
      this.charVel.set(0, 0, 0);
      this.mountIntent = 0;
      this.avatar.setAnim('mount');
      this.traversal = {
        type: 'mount',
        t: 0,
        duration: this.reduced ? 0.18 : 0.68,
        startPos,
        endPos,
        arcHeight: 0.42,
        targetYaw: -Math.PI * 0.5,
        onDone: () => {
          this.surface = 'desk';
          this.charPos.copy(endPos);
          this.actionCooldown = 0.65;
          this.avatar.setAnim('land');
        },
      };
      return true;
    }

    startAutoDismount(dirX, dirZ) {
      const b = this.getBounds();
      if (!b.autoMount || this.traversal || this.surface !== 'desk') return false;
      const am = b.autoMount;
      const startPos = this.charPos.clone();
      let landX = am.safeFloor[0];
      let landZ = this.charPos.z;
      if (dirX < -0.5) landX = b.obstacles[0].minX - 0.42;
      else if (Math.abs(dirZ) > Math.abs(dirX)) {
        landX = clamp(this.charPos.x, am.deskMinX, am.deskMaxX);
        landZ = this.roomZ + (dirZ > 0 ? b.obstacles[0].maxDz + 0.44 : b.obstacles[0].minDz - 0.44);
      }
      if (!this.isPointFreeOnFloor(landX, landZ)) {
        landX = am.safeFloor[0];
        landZ = this.roomZ + am.safeFloor[2];
      }
      const endPos = V(landX, 0, landZ);
      this.charVel.set(0, 0, 0);
      this.dismountIntent = 0;
      this.avatar.setAnim('mount');
      this.traversal = {
        type: 'dismount',
        t: 0,
        duration: this.reduced ? 0.18 : 0.60,
        startPos,
        endPos,
        arcHeight: 0.34,
        targetYaw: Math.atan2(endPos.x - startPos.x, endPos.z - startPos.z),
        onDone: () => {
          this.surface = 'floor';
          this.charPos.copy(endPos);
          this.actionCooldown = 0.75;
          this.avatar.setAnim('land');
        },
      };
      return true;
    }

    startWallLift(wl) {
      if (!wl || this.traversal) return false;
      this.activeWallLift = wl;
      this.charVel.set(0, 0, 0);
      this.liftIntent = 0;
      const startPos = this.charPos.clone();
      const endPos = V(wl.hoverPos[0], wl.hoverPos[1], this.roomZ + wl.hoverPos[2]);
      this.avatar.setAnim('float');
      this.traversal = {
        type: 'lift_up',
        t: 0,
        duration: this.reduced ? 0.18 : 0.74,
        startPos,
        endPos,
        arcHeight: 0.18,
        targetYaw: -Math.PI * 0.5,
        onDone: () => {
          this.charPos.copy(endPos);
          this.avatar.setAnim('float');
        },
      };
      return true;
    }

    cancelWallLift() {
      if (!this.activeWallLift) return false;
      const wl = this.activeWallLift;
      const startPos = this.charPos.clone();
      const endPos = V(wl.safeFloor[0], wl.safeFloor[1], this.roomZ + wl.safeFloor[2]);
      this.activeWallLift = null;
      this.traversal = {
        type: 'lift_down',
        t: 0,
        duration: this.reduced ? 0.16 : 0.56,
        startPos,
        endPos,
        arcHeight: 0.12,
        targetYaw: 0,
        onDone: () => {
          this.charPos.copy(endPos);
          this.actionCooldown = 0.95;
          this.avatar.setAnim('land');
        },
      };
      return true;
    }

    computeDesiredCamera() {
      if (this.activeWallLift) {
        const wl = this.activeWallLift;
        return {
          pos: V(wl.camPos[0], wl.camPos[1], this.roomZ + wl.camPos[2]),
          look: V(wl.camLook[0], wl.camLook[1], this.roomZ + wl.camLook[2]),
        };
      }
      const b = this.getBounds();
      const pivot = V(this.charPos.x, this.charPos.y + 0.62, this.charPos.z);
      const backX = -Math.sin(this.camYaw) * Math.cos(this.camPitch);
      const backY = Math.sin(this.camPitch);
      const backZ = -Math.cos(this.camYaw) * Math.cos(this.camPitch);

      // 相机防穿墙距离裁剪：沿射线检查房间真实四壁与顶底边界，缩短臂长绝不穿出墙外！
      let safeDist = this.orbitDist;
      const pad = 0.28;
      const wallMinX = b.minX + pad;
      const wallMaxX = b.maxX - pad;
      const wallMinZ = this.roomZ + b.minDz + pad;
      const wallMaxZ = this.roomZ + b.maxDz - pad;
      const ceilY = 3.25;
      const floorY = 0.35;

      const clipAxis = (origin, dir, lo, hi) => {
        if (dir < -1e-4) safeDist = Math.min(safeDist, (lo - origin) / dir);
        if (dir > 1e-4) safeDist = Math.min(safeDist, (hi - origin) / dir);
      };
      clipAxis(pivot.x, backX, wallMinX, wallMaxX);
      clipAxis(pivot.z, backZ, wallMinZ, wallMaxZ);
      clipAxis(pivot.y, backY, floorY, ceilY);
      safeDist = clamp(safeDist, 0.72, this.orbitDist);

      const camPos = V(
        pivot.x + backX * safeDist,
        pivot.y + backY * safeDist,
        pivot.z + backZ * safeDist
      );
      const camLook = V(
        pivot.x + Math.sin(this.camYaw) * 0.55,
        pivot.y + 0.08 - Math.sin(this.camPitch) * 0.25,
        pivot.z + Math.cos(this.camYaw) * 0.55
      );
      return { pos: camPos, look: camLook };
    }

    // 返回 { camPos, camLook, requestDoorExit, wallLiftActive, statusHint }
    update(dt) {
      if (!this.active) return null;
      this.actionCooldown = Math.max(0, this.actionCooldown - dt);

      const dampCam = this.reduced ? 1 : 1 - Math.exp(-dt * 11);
      this.camYaw = lerp(this.camYaw, this.targetCamYaw, dampCam);
      this.camPitch = lerp(this.camPitch, this.targetCamPitch, dampCam);
      this.orbitDist = lerp(this.orbitDist, this.targetOrbitDist, dampCam);

      // 1. 正在执行 Auto Mount / Wall Lift 弧线动画
      if (this.traversal) {
        const tr = this.traversal;
        tr.t = Math.min(1, tr.t + dt / tr.duration);
        const s = tr.t < 0.5 ? 2 * tr.t * tr.t : 1 - Math.pow(-2 * tr.t + 2, 2) / 2;
        this.charPos.lerpVectors(tr.startPos, tr.endPos, s);
        this.charPos.y += Math.sin(tr.t * Math.PI) * tr.arcHeight;
        this.charYaw = tr.targetYaw;
        this.avatar.group.position.copy(this.charPos);
        this.avatar.group.rotation.y = this.charYaw;
        this.avatar.update(dt, 0, 0, this.surface === 'desk' ? this.getBounds().autoMount?.topY || 0 : 0, this.reduced);
        if (tr.t >= 1) {
          const done = tr.onDone;
          this.traversal = null;
          if (done) done();
        }
        const desired = this.computeDesiredCamera();
        this.curCamPos.lerp(desired.pos, 1 - Math.exp(-dt * 7.5));
        this.curCamLook.lerp(desired.look, 1 - Math.exp(-dt * 8.5));
        return {
          camPos: this.curCamPos,
          camLook: this.curCamLook,
          requestDoorExit: false,
          wallLift: this.activeWallLift,
          surface: this.surface,
        };
      }

      // 2. 处于 Wall Lift 悬升近赏中：任意方向移动键即平稳落回地面
      const fwdIn = (this.keys.has('w') ? 1 : 0) - (this.keys.has('s') ? 1 : 0) + this.touchMove.y;
      const rightIn = (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0) + this.touchMove.x;
      if (this.activeWallLift) {
        if (Math.hypot(fwdIn, rightIn) > 0.2) {
          this.cancelWallLift();
        }
        this.avatar.group.position.copy(this.charPos);
        this.avatar.update(dt, 0, 0, 0, this.reduced);
        const desired = this.computeDesiredCamera();
        this.curCamPos.lerp(desired.pos, 1 - Math.exp(-dt * 7.5));
        this.curCamLook.lerp(desired.look, 1 - Math.exp(-dt * 8.5));
        return {
          camPos: this.curCamPos,
          camLook: this.curCamLook,
          requestDoorExit: false,
          wallLift: this.activeWallLift,
          surface: this.surface,
        };
      }

      // 3. WASD 帧率无关加减速 + 反向制动 + 斜向归一化（相对相机水平朝向）
      const wish = V(0, 0, 0);
      if (Math.abs(fwdIn) > 0.05 || Math.abs(rightIn) > 0.05) {
        const camFwdX = Math.sin(this.camYaw);
        const camFwdZ = Math.cos(this.camYaw);
        const camRightX = -camFwdZ;
        const camRightZ = camFwdX;
        wish.set(camFwdX * fwdIn + camRightX * rightIn, 0, camFwdZ * fwdIn + camRightZ * rightIn);
        if (wish.lengthSq() > 1e-6) wish.normalize();
      }

      const maxSpeed = this.surface === 'desk' ? 1.35 : 2.15;
      const hasInput = wish.lengthSq() > 0.01;
      const curSpeed = Math.hypot(this.charVel.x, this.charVel.z);

      if (hasInput) {
        const targetVx = wish.x * maxSpeed;
        const targetVz = wish.z * maxSpeed;
        // 反向输入先强力制动再转向，手感干脆无滑冰！
        const dot = curSpeed > 0.15 ? (this.charVel.x * wish.x + this.charVel.z * wish.z) / curSpeed : 1;
        const rate = dot < -0.15 ? 24 : 11;
        const k = 1 - Math.exp(-dt * rate);
        this.charVel.x = lerp(this.charVel.x, targetVx, k);
        this.charVel.z = lerp(this.charVel.z, targetVz, k);
        this.targetYaw = Math.atan2(wish.x, wish.z);
      } else {
        // 松开按键迅速自然减速停稳，不滑行
        const k = 1 - Math.exp(-dt * 16.5);
        this.charVel.x = lerp(this.charVel.x, 0, k);
        this.charVel.z = lerp(this.charVel.z, 0, k);
        if (Math.hypot(this.charVel.x, this.charVel.z) < 0.02) this.charVel.set(0, 0, 0);
      }

      // 最短角转向插值
      let dyaw = this.targetYaw - this.charYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const prevYaw = this.charYaw;
      this.charYaw += dyaw * (1 - Math.exp(-dt * 13));
      const turnRate = (this.charYaw - prevYaw) / Math.max(dt, 0.001);

      const b = this.getBounds();
      let requestDoorExit = false;

      if (this.surface === 'desk' && b.autoMount) {
        const am = b.autoMount;
        const nx = this.charPos.x + this.charVel.x * dt;
        const nz = this.charPos.z + this.charVel.z * dt;
        const ndz = nz - this.roomZ;
        const hitEdge = nx < am.deskMinX || nx > am.deskMaxX || ndz < am.deskMinDz || ndz > am.deskMaxDz;
        this.charPos.x = clamp(nx, am.deskMinX, am.deskMaxX);
        this.charPos.z = this.roomZ + clamp(ndz, am.deskMinDz, am.deskMaxDz);
        this.charPos.y = am.topY;
        if (hitEdge && hasInput && this.actionCooldown <= 0) {
          this.dismountIntent += dt;
          if (this.dismountIntent >= 0.24) {
            this.startAutoDismount(wish.x, wish.z);
          }
        } else {
          this.dismountIntent = Math.max(0, this.dismountIntent - dt * 2);
        }
      } else {
        // 地面滑墙碰撞推进（X / Z 轴独立检测，贴墙顺滑不卡死）
        const nx = this.charPos.x + this.charVel.x * dt;
        const nz = this.charPos.z + this.charVel.z * dt;
        if (this.isPointFreeOnFloor(nx, this.charPos.z)) this.charPos.x = nx;
        else this.charVel.x = 0;
        if (this.isPointFreeOnFloor(this.charPos.x, nz)) this.charPos.z = nz;
        else this.charVel.z = 0;
        this.charPos.y = 0;

        // 探测 Lab Auto Mount 意图（走到胡桃木工作台前缘并持续推向桌面）
        if (b.autoMount && this.actionCooldown <= 0) {
          const am = b.autoMount;
          const dz = this.charPos.z - this.roomZ;
          const inMountZone = this.charPos.x >= am.triggerMinX && this.charPos.x <= am.triggerMaxX
            && dz >= am.triggerMinDz && dz <= am.triggerMaxDz;
          if (inMountZone && wish.x < -0.45) {
            this.mountIntent += dt;
            if (this.mountIntent >= 0.24) this.startAutoMount();
          } else {
            this.mountIntent = Math.max(0, this.mountIntent - dt * 2);
          }
        }

        // 探测 Work 墙面展框 Wall Lift 意图（走近展框并朝墙推进）
        if (b.wallLifts && this.actionCooldown <= 0) {
          let matched = null;
          for (const wl of b.wallLifts) {
            const d = Math.hypot(this.charPos.x - wl.triggerX, (this.charPos.z - this.roomZ) - wl.triggerDz);
            if (d < wl.radius && wish.x < -0.45) {
              matched = wl;
              break;
            }
          }
          if (matched) {
            this.liftIntent += dt;
            if (this.liftIntent >= 0.28) this.startWallLift(matched);
          } else {
            this.liftIntent = Math.max(0, this.liftIntent - dt * 2);
          }
        }

        // 探测房间真实实体门出口（靠近门洞并朝出口方向持续前行即触发受控穿门回廊）
        const ex = b.doorExit;
        if (ex) {
          const dz = Math.abs(this.charPos.z - this.roomZ);
          const atDoor = ex.side < 0 ? this.charPos.x >= ex.threshold - 0.35 : this.charPos.x <= ex.threshold + 0.35;
          this.nearExit = atDoor && dz < ex.maxAbsDz;
          const pushingOut = ex.side < 0 ? wish.x > 0.55 : wish.x < -0.55;
          if (this.nearExit && pushingOut && this.actionCooldown <= 0) {
            this.doorExitTimer += dt;
            if (this.doorExitTimer >= 0.28) {
              this.doorExitTimer = 0;
              requestDoorExit = true;
            }
          } else {
            this.doorExitTimer = Math.max(0, this.doorExitTimer - dt * 2);
          }
        }
      }

      const finalSpeed = Math.hypot(this.charVel.x, this.charVel.z);
      const speedNorm = clamp(finalSpeed / maxSpeed, 0, 1);
      if (speedNorm > 0.08) this.avatar.setAnim('walk');
      else if (this.avatar.animState === 'walk') this.avatar.setAnim('idle');

      this.avatar.group.position.copy(this.charPos);
      this.avatar.group.rotation.y = this.charYaw;
      this.avatar.update(dt, speedNorm, turnRate, this.surface === 'desk' ? b.autoMount?.topY || 0 : 0, this.reduced);

      const desired = this.computeDesiredCamera();
      const followK = this.reduced ? 1 : 1 - Math.exp(-dt * 9.2);
      this.curCamPos.lerp(desired.pos, followK);
      this.curCamLook.lerp(desired.look, followK);

      return {
        camPos: this.curCamPos,
        camLook: this.curCamLook,
        requestDoorExit,
        wallLift: this.activeWallLift,
        surface: this.surface,
        nearExit: this.nearExit,
      };
    }
  }

  window.RizetExplore = { ExploreController, ROOM_BOUNDS };
})();

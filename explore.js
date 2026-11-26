/* rizet ngan. — Spatial Experience 2.3
 * 纯第一人称自由探索控制器（FirstPersonExploreController）
 * 彻底取消第三人称小人模型与滚轮调距，基于现有 Three.js r128 Runtime 实现：
 *   1. Pointer Lock 门控：仅用户主动点击「开始探索」后才捕获鼠标；Esc 或打开面板自动释放且关闭后不自动重捕；
 *   2. 物理移动：WASD 平滑加减速行走、Shift 跑步明显加速、Space 真实重力跳跃与落地缓冲（空中移动受限）；
 *   3. 简化碰撞层：建筑墙体与地面可靠阻挡 + 大型家具简化碰撞盒 + 实体门按开合角度动态放行 + 植物/小装饰不阻挡；
 *   4. 全建筑无缝穿梭：可在无限长廊与通过打开的门自由步入五个主题房间，自动追踪所在空间；
 *   5. 移动端降级：不强制 Pointer Lock，支持触控方向垫 + 拖动自由环视 + 跳跃键。
 */
(() => {
  'use strict';

  const T = window.THREE;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = T.MathUtils.clamp;
  const lerp = T.MathUtils.lerp;

  const PERIOD = 30;
  const EYE_HEIGHT = 1.56;
  const PLAYER_RADIUS = 0.28;
  const WALK_SPEED = 2.85;
  const RUN_SPEED = 5.15;
  const GRAVITY = -16.5;
  const JUMP_VELOCITY = 5.35;
  const FLOOR_Y = 0.0;

  function mod(x, n) {
    return ((x % n) + n) % n;
  }
  function localZOf(z) {
    return -1 - mod(-1 - z, PERIOD);
  }

  /* ==================== 1. 建筑简化碰撞层（按 30m 周期本地坐标建模） ==================== */
  // 静态结构墙体：支持跨无限长廊周期与五房间完整包围（门洞处留出真实开口）
  // 2.9 四室建筑结构碰撞层：
  // - 玄关西侧实墙（z ∈ [-7.05, -0.95] 封闭无门洞，专供 Kunsthaus Zürich 立体古铜铭牌）
  // - 01 造物工坊为 12m 双开间（z ∈ [-13.05, -0.95]，唯一走廊门在 z=-10.0，中央 z=-7.0 隔墙开 3.1m 宽圆拱门洞 x ∈ [-6.10, -3.06] 自由穿行！）
  // - 03 产品拆解（z=-22）与 04 关于我（z=-28）保留独立西室与门洞
  const WALL_COLLIDERS = [];
  // 西侧 3 扇正式走廊门洞（lab -10 / notes -22 / about -28）
  for (const rz of [-10, -22, -28]) {
    WALL_COLLIDERS.push({ minX: -2.42, maxX: -1.96, minZ: rz - 3.05, maxZ: rz - 0.94, kind: 'wall' });
    WALL_COLLIDERS.push({ minX: -2.42, maxX: -1.96, minZ: rz + 0.94, maxZ: rz + 3.05, kind: 'wall' });
    WALL_COLLIDERS.push({ minX: -7.42, maxX: -6.96, minZ: rz - 3.05, maxZ: rz + 3.05, kind: 'wall' });
  }
  // 01 造物工坊南半区（z ∈ [-7.05, -0.95]）：东侧为玄关整段实墙、西侧为外墙、南侧为外墙、中央 z=-7.0 仅左右两墩柱阻挡，中间 3.1m 拱道畅通！
  WALL_COLLIDERS.push({ minX: -2.42, maxX: -1.96, minZ: -7.05, maxZ: -0.95, kind: 'wall' });
  WALL_COLLIDERS.push({ minX: -7.42, maxX: -6.96, minZ: -7.05, maxZ: -0.95, kind: 'wall' });
  WALL_COLLIDERS.push({ minX: -7.30, maxX: -2.10, minZ: -1.20, maxZ: -0.92, kind: 'wall' });
  WALL_COLLIDERS.push({ minX: -7.30, maxX: -2.10, minZ: -13.08, maxZ: -12.82, kind: 'wall' });
  // 双开间中央 z=-7.0 圆拱左右墩柱（留出 x ∈ [-6.08, -3.08] 宽敞自由穿行拱道！）
  WALL_COLLIDERS.push({ minX: -7.30, maxX: -6.08, minZ: -7.18, maxZ: -6.82, kind: 'wall' });
  WALL_COLLIDERS.push({ minX: -3.08, maxX: -2.10, minZ: -7.18, maxZ: -6.82, kind: 'wall' });
  // Notes & About 南北侧墙
  for (const rz of [-22, -28]) {
    WALL_COLLIDERS.push({ minX: -7.30, maxX: -2.10, minZ: rz - 3.08, maxZ: rz - 2.82, kind: 'wall' });
    WALL_COLLIDERS.push({ minX: -7.30, maxX: -2.10, minZ: rz + 2.82, maxZ: rz + 3.08, kind: 'wall' });
  }
  // Garden 对应西侧整段实墙（z ∈ [-19, -13] 无西房）
  WALL_COLLIDERS.push({ minX: -2.42, maxX: -1.96, minZ: -19.05, maxZ: -12.95, kind: 'wall' });

  // 东侧拱栏矮墙（除 Garden z ∈ [-17.25, -14.75] 宽敞入口外均可靠阻挡）
  for (const rz of [-4, -10, -22, -28]) {
    WALL_COLLIDERS.push({ minX: 1.96, maxX: 2.52, minZ: rz - 3.05, maxZ: rz + 3.05, kind: 'wall' });
  }
  WALL_COLLIDERS.push({ minX: 1.96, maxX: 2.52, minZ: -19.05, maxZ: -17.25, kind: 'wall' });
  WALL_COLLIDERS.push({ minX: 1.96, maxX: 2.52, minZ: -14.75, maxZ: -12.95, kind: 'wall' });
  // Garden 庭院结构边界（2.5 已彻底删除原水池整体 AABB，东缘保持视觉开放；仅保留南北实体矮墙与远景真实赤陶墙碰撞）
  WALL_COLLIDERS.push({ minX: 2.20, maxX: 4.38, minZ: -19.10, maxZ: -18.75, kind: 'wall' });
  WALL_COLLIDERS.push({ minX: 2.20, maxX: 4.38, minZ: -13.25, maxZ: -12.90, kind: 'wall' });
  WALL_COLLIDERS.push({ minX: 11.30, maxX: 11.80, minZ: -31.0, maxZ: -1.0, kind: 'wall' });

  // 大型家具简化碰撞体（植物、陶罐、小装饰不做阻挡，彻底避免移动卡顿）
  const FURNITURE_COLLIDERS = [
    // 01 造物工坊南翼：胡桃木实验桌 & 西北书柜
    { id: 'lab-desk', minX: -5.56, maxX: -4.20, minZ: -5.28, maxZ: -2.56, kind: 'furniture' },
    { id: 'lab-shelf', minX: -7.02, maxX: -6.48, minZ: -6.78, maxZ: -5.68, kind: 'furniture' },
    // 01 造物工坊北翼：中央过程档案长桌
    { id: 'work-plinth', minX: -5.76, maxX: -4.96, minZ: -11.20, maxZ: -8.80, kind: 'furniture' },
    // 02 思考庭院：北端主展墙 & 精算位移双展架（1.350m 净空）& 东侧双翼独立展碑 & 卫星桌 & 雕塑石
    { id: 'garden-north-wall', minX: 2.38, maxX: 4.44, minZ: -19.12, maxZ: -18.80, kind: 'furniture' },
    { id: 'garden-frame-north', minX: 4.029, maxX: 4.371, minZ: -18.037, maxZ: -16.495, kind: 'furniture' },
    { id: 'garden-frame-south', minX: 4.029, maxX: 4.371, minZ: -15.145, maxZ: -13.563, kind: 'furniture' },
    { id: 'garden-south-bench', minX: 2.66, maxX: 3.74, minZ: -13.42, maxZ: -12.96, kind: 'furniture' },
    { id: 'garden-stele-snug', minX: 6.72, maxX: 7.72, minZ: -17.85, maxZ: -16.85, kind: 'furniture' },
    { id: 'garden-stele-workflow', minX: 6.84, maxX: 7.86, minZ: -14.43, maxZ: -13.47, kind: 'furniture' },
    { id: 'garden-archive-table', minX: 7.325, maxX: 7.975, minZ: -20.75, maxZ: -18.95, kind: 'furniture' },
    { id: 'garden-boulder-south', minX: 7.65, maxX: 9.15, minZ: -11.05, maxZ: -9.65, kind: 'furniture' },
    // 03 产品拆解室：中央阅读圆桌
    { id: 'notes-table', minX: -5.45, maxX: -4.45, minZ: -22.98, maxZ: -21.02, kind: 'furniture' },
    // 04 关于我：深胡桃木边柜
    { id: 'about-bench', minX: -6.80, maxX: -6.28, minZ: -29.40, maxZ: -26.60, kind: 'furniture' },
  ];

  // 实体门动态碰撞门洞定义（2.9 四扇正式房门：lab -10 / courtyard -16 / notes -22 / about -28）
  const DOOR_GATES = [
    { id: 'lab', minX: -2.30, maxX: -2.02, minZ: -10.96, maxZ: -9.04 },
    { id: 'courtyard', minX: 2.02, maxX: 2.30, minZ: -17.25, maxZ: -14.75 },
    { id: 'notes', minX: -2.30, maxX: -2.02, minZ: -22.96, maxZ: -21.04 },
    { id: 'about', minX: -2.30, maxX: -2.02, minZ: -28.96, maxZ: -27.04 },
  ];

  // 各空间第一人称推荐初始落点（相对房间 worldZ）
  const SPAWN_POINTS = {
    corridor: { x: 0.0, dz: 0.0, yaw: 0.0, pitch: -0.02 },
    lab: { x: -3.20, dz: 0.15, yaw: Math.PI * 0.50, pitch: -0.02 },
    courtyard: { x: 5.25, dz: 0.20, yaw: -Math.PI / 2, pitch: -0.02 },
    notes: { x: -3.20, dz: 0.35, yaw: Math.PI * 0.50, pitch: -0.02 },
    about: { x: -3.25, dz: 0.0, yaw: Math.PI * 0.50, pitch: 0.0 },
  };

  function resolveCircleAABB(px, pz, r, box) {
    const cx = clamp(px, box.minX, box.maxX);
    const cz = clamp(pz, box.minZ, box.maxZ);
    const dx = px - cx;
    const dz = pz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return null;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      const push = r - d;
      return { x: px + (dx / d) * push, z: pz + (dz / d) * push };
    }
    // 中心点正好落在盒内：沿最小穿透轴推出
    const penL = Math.abs(px - box.minX);
    const penR = Math.abs(box.maxX - px);
    const penB = Math.abs(pz - box.minZ);
    const penT = Math.abs(box.maxZ - pz);
    const m = Math.min(penL, penR, penB, penT);
    if (m === penL) return { x: box.minX - r, z: pz };
    if (m === penR) return { x: box.maxX + r, z: pz };
    if (m === penB) return { x: px, z: box.minZ - r };
    return { x: px, z: box.maxZ + r };
  }

  /* ==================== 2. 纯第一人称自由探索控制器 ==================== */
  class FirstPersonExploreController {
    constructor(canvas, reducedMotion, opts = {}) {
      this.canvas = canvas;
      this.reduced = Boolean(reducedMotion);
      this.isDoorPassable = opts.isDoorPassable || (() => true);
      this.onPointerLockChange = opts.onPointerLockChange || (() => {});

      this.active = false;
      this.pointerLocked = false;
      this.pendingPointerLock = false;
      this.pointerLockFailed = false;
      this.userExitedLock = false;
      this.hasStarted = false; // 是否已经由用户主动激活探索或锁定视角
      this.isDraggingLook = false; // Pointer Lock 不可用或 Esc 释放后的按住左键拖动环视态

      // 物理位置（脚底中心）与速度
      this.feetPos = V(0, FLOOR_Y, -0.35);
      this.vel = V(0, 0, 0);
      this.grounded = true;
      this.isRunning = false;

      // 第一人称视线欧拉角（yaw=0 朝向 -Z，即长廊前进方向；yaw=+PI/2 朝向 -X 西侧房间）
      this.yaw = 0;
      this.pitch = 0;
      this.targetYaw = 0;
      this.targetPitch = 0;

      // 极克制步伐起伏 & 柔和落地弹性反馈
      this.stepPhase = 0;
      this.landDip = 0;
      this.wasGrounded = true;

      // 输入状态
      this.keys = new Set();
      this.touchMove = { x: 0, y: 0 };
      this.jumpQueued = false;

      // 输出给主相机的平滑位姿
      this.camPos = V(0, EYE_HEIGHT, -0.35);
      this.camLook = V(0, EYE_HEIGHT, -4.35);
      this.currentZoneId = 'corridor';

      this._bindPointerLock();
    }

    isMobileViewport() {
      return window.innerWidth < 780 || ('ontouchstart' in window && navigator.maxTouchPoints > 0 && window.innerWidth < 1024);
    }

    _bindPointerLock() {
      const syncLock = () => {
        const locked = document.pointerLockElement === this.canvas;
        this.pointerLocked = locked;
        this.pendingPointerLock = false;
        if (!locked) {
          // 仅释放鼠标锁，若用户正在按住 WASD 行走绝不强清方向键导致断步
          if (this.active && this.hasStarted) {
            this.userExitedLock = true;
          }
        } else {
          this.hasStarted = true;
          this.pointerLockFailed = false;
          this.userExitedLock = false;
        }
        this.onPointerLockChange(locked);
      };
      document.addEventListener('pointerlockchange', syncLock);
      document.addEventListener('pointerlockerror', () => {
        this.pointerLocked = false;
        this.pendingPointerLock = false;
        this.pointerLockFailed = true;
        this.onPointerLockChange(false);
      });
    }

    requestLock(opts = {}) {
      const allowBeforeActive = Boolean(opts.allowBeforeActive);
      if (!this.active && !allowBeforeActive) return false;
      this.hasStarted = true;
      this.userExitedLock = false;
      this.pointerLockFailed = false;
      // 移动端触屏不强制 Pointer Lock，直接激活自由移动状态
      if (this.isMobileViewport()) {
        this.pendingPointerLock = false;
        this.onPointerLockChange(false);
        return true;
      }
      if (document.pointerLockElement === this.canvas) {
        this.pointerLocked = true;
        this.pendingPointerLock = false;
        this.onPointerLockChange(true);
        return true;
      }
      if (typeof this.canvas?.requestPointerLock !== 'function') {
        this.pointerLocked = false;
        this.pendingPointerLock = false;
        this.pointerLockFailed = true;
        this.onPointerLockChange(false);
        return false;
      }
      this.pendingPointerLock = true;
      try {
        const res = this.canvas.requestPointerLock();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            this.pointerLocked = false;
            this.pendingPointerLock = false;
            this.pointerLockFailed = true;
            this.onPointerLockChange(false);
          });
        }
        return true;
      } catch {
        this.pointerLocked = false;
        this.pendingPointerLock = false;
        this.pointerLockFailed = true;
        this.onPointerLockChange(false);
        return false;
      }
    }

    releaseLock() {
      this.clearInput();
      this.pendingPointerLock = false;
      if (document.pointerLockElement === this.canvas) {
        try {
          document.exitPointerLock?.();
        } catch {}
      }
      this.pointerLocked = false;
    }

    enterAt(posVec, lookVec, zoneHint = 'corridor', opts = {}) {
      const keepKeys = opts.preserveKeys ? Array.from(opts.preserveKeys) : [];
      const alreadyLocked = document.pointerLockElement === this.canvas;
      this.active = true;
      this.pointerLocked = alreadyLocked;
      if (alreadyLocked) {
        this.pendingPointerLock = false;
        this.pointerLockFailed = false;
      } else if (!this.pendingPointerLock && !opts.preserveLockFailure) {
        this.pointerLockFailed = false;
      }
      this.hasStarted = Boolean(opts.autoStarted) || alreadyLocked || this.pendingPointerLock;
      this.userExitedLock = false;
      this.clearInput();
      for (const k of keepKeys) this.keys.add(k);

      // 直接承接当前相机真实位置与观察方向，零视角跳变！
      const sx = posVec ? posVec.x : 0;
      const sz = posVec ? posVec.z : -0.35;
      this.feetPos.set(sx, FLOOR_Y, sz);
      this.vel.set(0, 0, 0);
      this.grounded = true;
      this.wasGrounded = true;
      this.landDip = 0;

      if (opts.preserveAngles && this.hasAdjustedView) {
        // 保留用户已经调整过的视角，不重置回正前方
      } else if (posVec && lookVec) {
        const dir = lookVec.clone().sub(posVec);
        if (dir.lengthSq() > 1e-4) {
          dir.normalize();
          this.yaw = this.targetYaw = Math.atan2(-dir.x, -dir.z);
          this.pitch = this.targetPitch = clamp(Math.asin(clamp(dir.y, -0.95, 0.95)), -1.18, 1.18);
        }
      } else {
        const sp = SPAWN_POINTS[zoneHint] || SPAWN_POINTS.corridor;
        this.yaw = this.targetYaw = sp.yaw;
        this.pitch = this.targetPitch = sp.pitch;
      }

      this._resolveCollisions(this.feetPos);
      this._syncCameraOutput(0);
      this.currentZoneId = this.detectZone();
    }

    enterRoomPreset(roomId, worldZ) {
      const sp = SPAWN_POINTS[roomId] || SPAWN_POINTS.corridor;
      const p = V(sp.x, EYE_HEIGHT, worldZ + sp.dz);
      const lookDir = V(-Math.sin(sp.yaw) * Math.cos(sp.pitch), Math.sin(sp.pitch), -Math.cos(sp.yaw) * Math.cos(sp.pitch));
      this.enterAt(p, p.clone().add(lookDir), roomId);
    }

    leave() {
      this.releaseLock();
      this.active = false;
      this.hasStarted = false;
      this.pendingPointerLock = false;
      this.pointerLockFailed = false;
      this.userExitedLock = false;
      this.clearInput();
    }

    clearInput() {
      this.keys.clear();
      this.touchMove.x = 0;
      this.touchMove.y = 0;
      this.jumpQueued = false;
      this.isRunning = false;
    }

    onMouseMove(dx, dy) {
      if (!this.active) return;
      const sens = 0.0022;
      this.targetYaw -= dx * sens;
      this.targetPitch = clamp(this.targetPitch - dy * sens, -1.22, 1.22);
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        this.hasAdjustedView = true;
      }
    }

    queueJump() {
      if (!this.active) return;
      if (this.grounded) this.jumpQueued = true;
    }

    detectZone() {
      const x = this.feetPos.x;
      const lz = localZOf(this.feetPos.z);
      if (x < -2.15) {
        if (lz > -13.0) return 'lab';
        if (lz > -25.0) return 'notes';
        return 'about';
      }
      if (x > 2.15 && lz <= -8.5 && lz >= -22.5) {
        return 'courtyard';
      }
      return 'corridor';
    }

    _resolveCollisions(posVec) {
      const baseZ = posVec.z;
      const lz = localZOf(baseZ);
      const shiftZ = baseZ - lz; // 精确还原世界周期偏移

      let rx = posVec.x;
      let rz = lz;

      // 多轮迭代推出，彻底杜绝拐角抖动与穿模
      for (let iter = 0; iter < 3; iter++) {
        for (const box of WALL_COLLIDERS) {
          const hit = resolveCircleAABB(rx, rz, PLAYER_RADIUS, box);
          if (hit) {
            rx = hit.x;
            rz = hit.z;
          }
        }
        for (const box of FURNITURE_COLLIDERS) {
          const hit = resolveCircleAABB(rx, rz, PLAYER_RADIUS, box);
          if (hit) {
            rx = hit.x;
            rz = hit.z;
          }
        }
        for (const gate of DOOR_GATES) {
          if (this.isDoorPassable(gate.id, gate.minZ + 0.96 + shiftZ)) continue;
          const hit = resolveCircleAABB(rx, rz, PLAYER_RADIUS, gate);
          if (hit) {
            rx = hit.x;
            rz = hit.z;
          }
        }
      }

      posVec.x = rx;
      posVec.z = rz + shiftZ;
    }

    _syncCameraOutput(dt) {
      const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
      let bobY = 0;
      if (!this.reduced && this.grounded && horizSpeed > 0.25) {
        const freq = this.isRunning ? 10.2 : 7.4;
        const amp = this.isRunning ? 0.015 : 0.010;
        this.stepPhase += dt * freq;
        bobY = Math.sin(this.stepPhase) * amp * clamp(horizSpeed / WALK_SPEED, 0.2, 1.3);
      }

      // 落地极轻柔压缩回弹
      this.landDip = lerp(this.landDip, 0, this.reduced ? 1 : 1 - Math.exp(-dt * 12));

      const lookDamp = this.reduced ? 1 : 1 - Math.exp(-dt * 26);
      this.yaw = lerp(this.yaw, this.targetYaw, lookDamp);
      this.pitch = lerp(this.pitch, this.targetPitch, lookDamp);

      this.camPos.set(
        this.feetPos.x,
        this.feetPos.y + EYE_HEIGHT + bobY - this.landDip,
        this.feetPos.z
      );

      const dir = V(
        -Math.sin(this.yaw) * Math.cos(this.pitch),
        Math.sin(this.pitch),
        -Math.cos(this.yaw) * Math.cos(this.pitch)
      );
      this.camLook.copy(this.camPos).addScaledVector(dir, 4.0);
    }

    update(dt, paused = false) {
      if (!this.active) return null;
      const stepDt = Math.min(dt, 0.045);

      if (paused) {
        this.vel.x = lerp(this.vel.x, 0, 1 - Math.exp(-stepDt * 14));
        this.vel.z = lerp(this.vel.z, 0, 1 - Math.exp(-stepDt * 14));
        this._syncCameraOutput(stepDt);
        return {
          camPos: this.camPos,
          camLook: this.camLook,
          zoneId: this.currentZoneId,
          grounded: this.grounded,
          speed: 0,
          running: false,
        };
      }

      // 1. 采集键盘与移动端触控输入（斜向归一化）
      let fwd = 0;
      let right = 0;
      if (this.keys.has('w') || this.keys.has('arrowup')) fwd += 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) fwd -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) right += 1;
      if (this.keys.has('a') || this.keys.has('arrowleft')) right -= 1;

      fwd += this.touchMove.y;
      right += this.touchMove.x;

      const inputLen = Math.hypot(fwd, right);
      if (inputLen > 1) {
        fwd /= inputLen;
        right /= inputLen;
      }

      this.isRunning = (this.keys.has('shift') || this.keys.has('shiftleft') || this.keys.has('shiftright')) && inputLen > 0.1;
      const maxSpeed = this.isRunning ? RUN_SPEED : WALK_SPEED;

      // 基于当前视角水平前向与右向计算期望水平速度
      const forwardX = -Math.sin(this.yaw);
      const forwardZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      const wishX = (forwardX * fwd + rightX * right) * maxSpeed;
      const wishZ = (forwardZ * fwd + rightZ * right) * maxSpeed;

      // 地面自然加减速 vs 空中有限控制
      if (this.grounded) {
        const rate = inputLen > 0.05 ? 11.5 : 10.5;
        const k = 1 - Math.exp(-stepDt * rate);
        this.vel.x = lerp(this.vel.x, wishX, k);
        this.vel.z = lerp(this.vel.z, wishZ, k);
        if (inputLen <= 0.05 && Math.hypot(this.vel.x, this.vel.z) < 0.02) {
          this.vel.x = 0;
          this.vel.z = 0;
        }
      } else {
        // 空中允许微调方向，但不允许瞬间满速变向
        const airRate = 2.6;
        const k = 1 - Math.exp(-stepDt * airRate);
        this.vel.x = lerp(this.vel.x, wishX, k);
        this.vel.z = lerp(this.vel.z, wishZ, k);
      }

      // 2. 跳跃与真实重力
      if (this.jumpQueued && this.grounded) {
        this.vel.y = JUMP_VELOCITY;
        this.grounded = false;
      }
      this.jumpQueued = false;

      if (!this.grounded) {
        this.vel.y += GRAVITY * stepDt;
      }

      // 3. 子步推进与墙体/门/家具可靠防穿模碰撞
      const subSteps = 2;
      const subDt = stepDt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        this.feetPos.x += this.vel.x * subDt;
        this.feetPos.z += this.vel.z * subDt;
        this.feetPos.y += this.vel.y * subDt;

        this._resolveCollisions(this.feetPos);

        if (this.feetPos.y <= FLOOR_Y) {
          if (!this.wasGrounded && this.vel.y < -2.2) {
            this.landDip = clamp(Math.abs(this.vel.y) * 0.0085, 0.015, 0.052);
          }
          this.feetPos.y = FLOOR_Y;
          this.vel.y = 0;
          this.grounded = true;
        }
        this.wasGrounded = this.grounded;
      }

      this.currentZoneId = this.detectZone();
      this._syncCameraOutput(stepDt);

      return {
        camPos: this.camPos,
        camLook: this.camLook,
        zoneId: this.currentZoneId,
        grounded: this.grounded,
        speed: Math.hypot(this.vel.x, this.vel.z),
        running: this.isRunning,
      };
    }

    getDebugState() {
      return {
        active: this.active,
        pointerLocked: this.pointerLocked,
        pendingPointerLock: this.pendingPointerLock,
        pointerLockFailed: this.pointerLockFailed,
        userExitedLock: this.userExitedLock,
        hasStarted: this.hasStarted,
        isDraggingLook: this.isDraggingLook,
        feetPos: this.feetPos.toArray(),
        vel: this.vel.toArray(),
        grounded: this.grounded,
        running: this.isRunning,
        yaw: this.yaw,
        pitch: this.pitch,
        zoneId: this.currentZoneId,
      };
    }
  }

  window.RizetExplore = {
    FirstPersonExploreController,
    SPAWN_POINTS,
    EYE_HEIGHT,
  };
})();

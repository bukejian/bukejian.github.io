/* rizet ngan. — Spatial Experience 2.3
 * 纯第一人称自由探索控制器（FirstPersonExploreController）
 * 彻底取消第三人称小人模型与滚轮调距，基于现有 Three.js r128 Runtime 实现：
 *   1. Pointer Lock 门控：仅用户主动点击「开始探索」后才捕获鼠标；Esc 或打开面板自动释放且关闭后不自动重捕；
 *   2. 物理移动：WASD 平滑加减速行走、Shift 跑步明显加速、Space 真实重力跳跃与落地缓冲（空中移动受限）；
 *   3. 简化碰撞层：建筑墙体与地面可靠阻挡 + 大型家具简化碰撞盒 + 实体门按开合角度动态放行 + 植物/小装饰不阻挡；
 *   4. 全建筑无缝穿梭：可在无限长廊与通过打开的门自由步入四个主题房间，自动追踪所在空间；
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
  const HEAD_HEIGHT = 1.72;
  const PLAYER_RADIUS = 0.28;
  const WALK_SPEED = 2.85;
  const RUN_SPEED = 5.15;
  const GRAVITY = -16.5;
  const JUMP_VELOCITY = 6.0;
  const STEP_CLEARANCE = .08;
  const FLOOR_Y = 0.0;

  function mod(x, n) {
    return ((x % n) + n) % n;
  }
  function localZOf(z) {
    return -1 - mod(-1 - z, PERIOD);
  }

  /* ==================== 1. 按 30m 周期布置的建筑碰撞 ==================== */
  // Bounds follow the 3.3 Blender meshes in world meters: Blender (X, Y, Z) → Three.js (X, Z, -Y).
  const WALL_COLLIDERS = [
    { minX: -2.45, maxX: -1.98, minZ: -7, maxZ: -1 },
    { minX: -2.42, maxX: -1.98, minZ: -19, maxZ: -13 },
    { minX: -7.32, maxX: -7.04, minZ: -13, maxZ: -1.06 },
    { minX: -7.20, maxX: -2.36, minZ: -1.21, maxZ: -.95 },
    { minX: -7.20, maxX: -2.30, minZ: -13.04, maxZ: -12.80 },
    // Lab's interior arch keeps its full 3.04m opening.
    { minX: -7.20, maxX: -6.10, minZ: -7.17, maxZ: -6.83 },
    { minX: -3.06, maxX: -2.28, minZ: -7.17, maxZ: -6.83 },
    { minX: -7.32, maxX: -7.04, minZ: -24.95, maxZ: -19.05 },
    { minX: -7.20, maxX: -2.31, minZ: -19.20, maxZ: -18.97 },
    { minX: -7.32, maxX: -7.04, minZ: -30.95, maxZ: -25.05 },
    { minX: -7.20, maxX: -2.30, minZ: -25.20, maxZ: -24.80 },
    { minX: -7.20, maxX: -2.30, minZ: -31.04, maxZ: -30.80 },
    // The Thinking gallery only occupies the two plaster runs beside its portal.
    { minX: 2.385, maxX: 2.646, minZ: -21.98, maxZ: -17.02 },
    { minX: 2.385, maxX: 2.646, minZ: -14.98, maxZ: -12.50 },
    { minX: 11.38, maxX: 11.72, minZ: -29.80, maxZ: -2.20, maxY: 1.50 },
  ];

  for (const z of [-10, -22, -28]) {
    WALL_COLLIDERS.push({ minX: -2.42, maxX: -1.98, minZ: z - 3, maxZ: z - .95 });
    WALL_COLLIDERS.push({ minX: -2.42, maxX: -1.98, minZ: z + .95, maxZ: z + 3 });
  }

  const EAST_ARCHES = [-4, -10, -16, -22, -28];
  for (const z of EAST_ARCHES) {
    const opening = z === -16 ? .955 : 1.84;
    WALL_COLLIDERS.push({ minX: 1.96, maxX: 2.44, minZ: z - 3, maxZ: z - opening });
    WALL_COLLIDERS.push({ minX: 1.96, maxX: 2.44, minZ: z + opening, maxZ: z + 3 });
    if (z !== -16) {
      WALL_COLLIDERS.push({ minX: 2.03, maxX: 2.49, minZ: z - 1.88, maxZ: z + 1.88, maxY: .80 });
    }
  }

  // The three garden arcades have open bays between their solid pier runs.
  for (const [z, radius] of [[-8.2, 1.08], [-16.2, 1.28], [-24, 1.05]]) {
    WALL_COLLIDERS.push({ minX: 13.21, maxX: 13.69, minZ: z - 2.6, maxZ: z - radius });
    WALL_COLLIDERS.push({ minX: 13.21, maxX: 13.69, minZ: z + radius, maxZ: z + 2.6 });
  }

  const FURNITURE_COLLIDERS = [
    { minX: -5.40, maxX: -4.36, minZ: -5.26, maxZ: -2.58, maxY: .814 }, // Lab desk
    { minX: -7.04, maxX: -6.60, minZ: -5.645, maxZ: -3.595, maxY: .804 },
    { minX: -7.01, maxX: -6.51, minZ: -6.78, maxZ: -5.70 },
    { minX: -5.74, maxX: -4.98, minZ: -11.19, maxZ: -8.81, maxY: .746 }, // Lab archive table
    { minX: -4.02, maxX: -3.58, minZ: -10.96, maxZ: -9.40, maxY: .463 },
    { minX: 6.58, maxX: 7.34, minZ: -15.65, maxZ: -13.43, maxY: 1.026 },
    { minX: 6.58, maxX: 7.34, minZ: -19.64, maxZ: -17.42, maxY: 1.026 },
    { minX: 7.96, maxX: 8.88, minZ: -10.77, maxZ: -9.90, maxY: .50 },
    { minX: 4.55, maxX: 5.49, minZ: -24.20, maxZ: -23.39, maxY: .46 },
    { minX: -6.37, maxX: -5.09, minZ: -19.86, maxZ: -19.28, maxY: .783 }, // Research desk
    { minX: -7.05, maxX: -6.43, minZ: -24.47, maxZ: -19.53 },
    { minX: -6.77, maxX: -6.31, minZ: -29.38, maxZ: -26.62, maxY: .739 }, // About credenza
  ];

  // Measured at trunk bases after the 3.3 grove was moved. Branches and leaves stay passable.
  for (const [x, z, radius] of [[3.65, -4.62, .20], [5, -9.52, .20], [8.14, -23.57, .20],
    [7.67, -25.72, .20], [3.80, -28.81, .21], [8.55, -16.99, .20]]) {
    FURNITURE_COLLIDERS.push({ minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius });
  }

  const STATIC_COLLIDERS = [...WALL_COLLIDERS, ...FURNITURE_COLLIDERS];
  const LANDING_SURFACES = STATIC_COLLIDERS.filter(box => Number.isFinite(box.maxY));

  const DOOR_GATES = [
    { id: 'lab', minX: -2.30, maxX: -2.02, minZ: -10.96, maxZ: -9.04 },
    { id: 'courtyard', minX: 2.02, maxX: 2.30, minZ: -16.955, maxZ: -15.045 },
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
      if (x < -2.15 && x >= -7.32) {
        if (lz > -13) return 'lab';
        if (lz <= -19 && lz > -25) return 'notes';
        if (lz <= -25) return 'about';
      }
      if (x > 2.49 && x < 11.72) return 'courtyard';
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
        for (const box of STATIC_COLLIDERS) {
          if (posVec.y >= (box.maxY ?? Infinity) - STEP_CLEARANCE) continue;
          const hit = resolveCircleAABB(rx, rz, PLAYER_RADIUS, box);
          if (hit) {
            rx = hit.x;
            rz = hit.z;
          }
        }
        for (const gate of DOOR_GATES) {
          if (this.isDoorPassable(gate.id, (gate.minZ + gate.maxZ) / 2 + shiftZ)) continue;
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

    _limitCeiling() {
      const feet = this.feetPos;
      const x = Math.abs(feet.x);
      if (x > 2.50 + PLAYER_RADIUS || feet.y <= FLOOR_Y) return;
      const z = localZOf(feet.z);
      let ceiling = 3.65;
      if (x <= 2.34 + PLAYER_RADIUS) {
        const beamDistance = Math.abs(mod(-z - 1.25 + .75, 1.5) - .75);
        if (beamDistance < .12 + PLAYER_RADIUS) ceiling = 3.36;
      }
      if (x + PLAYER_RADIUS > 1.87 && x - PLAYER_RADIUS < 2.01) ceiling = Math.min(ceiling, 3.27);
      if (feet.x + PLAYER_RADIUS > 1.96 && feet.x - PLAYER_RADIUS < 2.44) {
        const arch = EAST_ARCHES.find(center => Math.abs(z - center) < 2);
        if (arch !== undefined) {
          const radius = arch === -16 ? .955 : 1.84;
          const spring = arch === -16 ? 2.035 : 1.66;
          const span = Math.min(radius, Math.abs(z - arch) + PLAYER_RADIUS);
          ceiling = Math.min(ceiling, spring + Math.sqrt(radius * radius - span * span));
        }
      }
      const limit = Math.max(FLOOR_Y, ceiling - HEAD_HEIGHT);
      if (feet.y > limit) {
        feet.y = limit;
        this.vel.y = Math.min(0, this.vel.y);
      }
    }

    _groundHeight(previousY) {
      const { x, y, z } = this.feetPos;
      let height = FLOOR_Y;
      const localZ = localZOf(z);
      for (const surface of LANDING_SURFACES) {
        if (surface.maxY <= height || previousY < surface.maxY - STEP_CLEARANCE || y > surface.maxY) continue;
        const dx = x - clamp(x, surface.minX, surface.maxX);
        const dz = localZ - clamp(localZ, surface.minZ, surface.maxZ);
        if (dx * dx + dz * dz < (PLAYER_RADIUS * .66) ** 2) height = surface.maxY;
      }
      return height;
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

      // 3. 子步推进与墙体/门/家具可靠防穿模碰撞
      const subSteps = 2;
      const subDt = stepDt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        const previousY = this.feetPos.y;
        this.feetPos.x += this.vel.x * subDt;
        this.feetPos.z += this.vel.z * subDt;
        if (!this.grounded) {
          this.feetPos.y += this.vel.y * subDt + .5 * GRAVITY * subDt * subDt;
          this.vel.y += GRAVITY * subDt;
        }

        this._limitCeiling();
        this._resolveCollisions(this.feetPos);
        const ground = this.vel.y <= 0 ? this._groundHeight(previousY) : FLOOR_Y;
        this.grounded = this.vel.y <= 0 && this.feetPos.y <= ground;
        if (this.grounded) {
          if (!this.wasGrounded && this.vel.y < -2.2) {
            this.landDip = clamp(Math.abs(this.vel.y) * .0085, .015, .052);
          }
          this.feetPos.y = ground;
          this.vel.y = 0;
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

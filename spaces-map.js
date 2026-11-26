/* rizet ngan. — Spatial Experience 2.3
 * Spaces · 建筑平面图空间导航引擎（C 方案：平面图 + 选中区块原地局部三维剖面转化）
 * 规则：
 *   - 占视口宽度约 75%–85%（max-width: 1120px），暖白纸面、柔和阴影、细腻建筑线稿、橄榄绿与赤陶强调；
 *   - 左侧 5 个正式空间列表（01/LAB ~ 05/ABOUT，仅编号、英文名、中文名、一句简短介绍，无计数角标）；
 *   - 右侧完整建筑平面图（双向 Hover 联动；点击 5 空间进入选中态，对应区块转化为局部三维剖面并淡化其余区域，点“进入空间”触发转场）；
 *   - Entrance 与 Corridor 支持地图直接点击跳转定位，不走正式房间预览流程、不入五房间列表、不编号。
 */
(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  // 2.9 四室建筑平面图精确比例坐标（viewBox: 0 0 680 430）
  // 南端正门双开拱门 → 6m 纯净迎宾玄关 → 01 造物工坊（12m 双开间，唯一门在 z=-10）→ 02 思考庭院 → 03 产品拆解 → 04 关于我
  const FLOORPLAN_ROOMS = {
    lab:       { x: 96,  y: 44,  w: 230, h: 126, labelX: 211, labelY: 112, side: 'north', accent: '#a56f58' },
    courtyard: { x: 298, y: 244, w: 176, h: 148, labelX: 386, labelY: 322, side: 'south', accent: '#778064' },
    notes:     { x: 422, y: 44,  w: 112, h: 126, labelX: 478, labelY: 112, side: 'north', accent: '#594536' },
    about:     { x: 540, y: 44,  w: 112, h: 126, labelX: 596, labelY: 112, side: 'north', accent: '#a56f58' },
  };

  class SpacesMapController {
    constructor(opts = {}) {
      this.store = window.RIZET_STORE;
      this.overlay = document.querySelector('#spacesOverlay');
      this.listHost = document.querySelector('#spacesList');
      this.mapHost = document.querySelector('#spacesPlanCanvas');
      this.cutawayHost = document.querySelector('#spacesCutawayStage');
      this.selectedCard = document.querySelector('#spacesSelectedPanel');

      this.onEnterRoom = opts.onEnterRoom || (() => {});
      this.onJumpWaypoint = opts.onJumpWaypoint || (() => {});
      this.onClose = opts.onClose || (() => {});

      this.isOpen = false;
      this.currentLocation = 'overview';
      this.hoveredId = null;
      this.selectedId = null;

      this.listButtons = {};
      this.mapZones = {};

      if (this.overlay && this.listHost && this.mapHost) {
        this._buildList();
        this._buildFloorplanSVG();
        this._bindChrome();
      }
    }

    _bindChrome() {
      const closeBtn = document.querySelector('#spacesClose');
      const backdrop = document.querySelector('#spacesBackdrop');
      if (closeBtn) closeBtn.addEventListener('click', () => this.close());
      if (backdrop) backdrop.addEventListener('click', () => this.close());

      const clearSelBtn = document.querySelector('#spacesBackToPlan');
      if (clearSelBtn) {
        clearSelBtn.addEventListener('click', () => this.selectRoom(null));
      }
      const enterBtn = document.querySelector('#spacesEnterBtn');
      if (enterBtn) {
        enterBtn.addEventListener('click', () => {
          if (!this.selectedId) return;
          const rid = this.selectedId;
          this.close(true);
          this.onEnterRoom(rid);
        });
      }
    }

    _buildList() {
      this.listHost.replaceChildren();
      const rooms = this.store.getRooms();

      for (const r of rooms) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'spaces-room-item';
        btn.dataset.room = r.id;
        btn.innerHTML = `
          <div class="spaces-room-head">
            <span class="spaces-room-num">${r.num} / ${r.code}</span>
            <span class="spaces-room-dot" aria-hidden="true"></span>
          </div>
          <div class="spaces-room-title">
            <strong>${r.zh}</strong>
            <span class="spaces-room-here" hidden>当前位置</span>
          </div>
          <p class="spaces-room-desc">${r.shortDesc}</p>
        `;
        btn.addEventListener('pointerenter', () => this.setHover(r.id));
        btn.addEventListener('pointerleave', () => this.setHover(null));
        btn.addEventListener('focus', () => this.setHover(r.id));
        btn.addEventListener('blur', () => this.setHover(null));
        btn.addEventListener('click', () => this.selectRoom(r.id));
        this.listHost.append(btn);
        this.listButtons[r.id] = btn;
      }
    }

    _svgEl(tag, attrs = {}) {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
      return el;
    }

    _buildFloorplanSVG() {
      this.mapHost.replaceChildren();
      const svg = this._svgEl('svg', {
        class: 'floorplan-svg',
        viewBox: '0 0 680 430',
        role: 'img',
        'aria-label': 'Rizet Ngan 建筑平面图，可点击各房间预览或直达入口与长廊',
      });

      // 细建筑制图背景网格与比例尺辅助线
      const gridG = this._svgEl('g', { class: 'fp-grid' });
      for (let gx = 40; gx <= 660; gx += 40) {
        gridG.append(this._svgEl('line', { x1: gx, y1: 18, x2: gx, y2: 410 }));
      }
      for (let gy = 30; gy <= 410; gy += 40) {
        gridG.append(this._svgEl('line', { x1: 20, y1: gy, x2: 660, y2: gy }));
      }
      svg.append(gridG);

      // 建筑外轮廓建筑底座线稿
      svg.append(this._svgEl('rect', {
        class: 'fp-plinth',
        x: 24, y: 34, width: 636, height: 368, rx: 6,
      }));

      // 庭院外部草坪与水池静态建筑语境线稿
      svg.append(this._svgEl('rect', {
        class: 'fp-lawn-bg',
        x: 96, y: 244, width: 556, height: 148, rx: 3,
      }));

      // --- Corridor · 无限长廊（地图直达，无编号，不进入 5 房间列表） ---
      const corG = this._svgEl('g', {
        class: 'fp-zone fp-waypoint',
        tabindex: '0',
        role: 'button',
        'aria-label': '直接前往无限长廊 Corridor',
        'data-waypoint': 'corridor',
      });
      corG.append(this._svgEl('rect', {
        class: 'fp-corridor-fill',
        x: 96, y: 176, width: 556, height: 62, rx: 3,
      }));
      // 拱廊列柱建筑制图符号
      for (let cx = 114; cx <= 638; cx += 42) {
        corG.append(this._svgEl('rect', { class: 'fp-pillar', x: cx - 3, y: 230, width: 6, height: 8 }));
        corG.append(this._svgEl('line', { class: 'fp-beam', x1: cx, y1: 178, x2: cx, y2: 234 }));
      }
      const corText = this._svgEl('text', { class: 'fp-waypoint-label', x: 374, y: 211, 'text-anchor': 'middle' });
      corText.textContent = 'CORRIDOR · 无限长廊（点击直达）';
      corG.append(corText);
      corG.addEventListener('click', () => {
        this.close(true);
        this.onJumpWaypoint('corridor');
      });
      corG.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.close(true);
          this.onJumpWaypoint('corridor');
        }
      });
      svg.append(corG);
      this.mapZones.corridor = corG;

      // --- Entrance · 建筑入口（仅在 Spaces 地图直达，不入底部导航、不编号） ---
      const entG = this._svgEl('g', {
        class: 'fp-zone fp-waypoint fp-entrance',
        tabindex: '0',
        role: 'button',
        'aria-label': '直接前往建筑入口 Entrance',
        'data-waypoint': 'entrance',
      });
      entG.append(this._svgEl('rect', {
        class: 'fp-entrance-fill',
        x: 34, y: 176, width: 56, height: 62, rx: 4,
      }));
      entG.append(this._svgEl('path', {
        class: 'fp-entrance-arrow',
        d: 'M48 207 L72 207 M65 200 L73 207 L65 214',
      }));
      const entEn = this._svgEl('text', { class: 'fp-ent-en', x: 62, y: 164, 'text-anchor': 'middle' });
      entEn.textContent = 'ENTRANCE';
      const entZh = this._svgEl('text', { class: 'fp-ent-zh', x: 62, y: 256, 'text-anchor': 'middle' });
      entZh.textContent = '入口直达';
      entG.append(entEn, entZh);
      entG.addEventListener('click', () => {
        this.close(true);
        this.onJumpWaypoint('entrance');
      });
      entG.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.close(true);
          this.onJumpWaypoint('entrance');
        }
      });
      svg.append(entG);
      this.mapZones.entrance = entG;

      // 北侧西向结构虚隔断（对应庭院对侧实墙段）
      svg.append(this._svgEl('rect', {
        class: 'fp-solid-wall-block',
        x: 332, y: 44, width: 84, height: 126, rx: 2,
      }));
      const wallNote = this._svgEl('text', { class: 'fp-arch-note', x: 374, y: 110, 'text-anchor': 'middle' });
      wallNote.textContent = 'ARCH WALL';
      svg.append(wallNote);

      // --- 五个正式空间建筑区块（精细家具平面符号 + 拱门弧线 + 双向高亮） ---
      const rooms = this.store.getRooms();
      for (const r of rooms) {
        const g = FLOORPLAN_ROOMS[r.id];
        const grp = this._svgEl('g', {
          class: 'fp-zone fp-room',
          tabindex: '0',
          role: 'button',
          'data-room': r.id,
          'aria-label': `${r.num} ${r.label} ${r.zh}：${r.shortDesc}`,
        });

        grp.append(this._svgEl('rect', {
          class: 'fp-room-rect',
          x: g.x, y: g.y, width: g.w, height: g.h, rx: 3,
        }));

        // 每个房间专属的 2.9 真实建筑平面家具线稿（精确呼应 4 室架构与 12m 双开间造物工坊）
        if (r.id === 'lab') {
          // 12m 双开间旗舰工坊：南翼实验大桌(左) + 中央 3.1m 圆拱过道虚线 + 北翼三联主力案例墙与过程桌(右) + 唯一门洞(z=-10)
          grp.append(this._svgEl('rect', { class: 'fp-furn', x: g.x + 24, y: g.y + 38, width: 58, height: 34, rx: 2 }));
          grp.append(this._svgEl('rect', { class: 'fp-furn', x: g.x + 88, y: g.y + 10, width: 18, height: 14, rx: 1 }));
          // 中央圆拱过道分隔线（两墩柱 + 虚线开间）
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 114, y1: g.y + 2, x2: g.x + 114, y2: g.y + 26 }));
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 114, y1: g.y + 98, x2: g.x + 114, y2: g.y + g.h - 2 }));
          grp.append(this._svgEl('line', { class: 'fp-beam', x1: g.x + 114, y1: g.y + 28, x2: g.x + 114, y2: g.y + 96 }));
          // 北翼三联主力产品案例板 + 过程档案长桌
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 128, y1: g.y + 10, x2: g.x + 154, y2: g.y + 10 }));
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 160, y1: g.y + 10, x2: g.x + 186, y2: g.y + 10 }));
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 192, y1: g.y + 10, x2: g.x + 218, y2: g.y + 10 }));
          grp.append(this._svgEl('rect', { class: 'fp-furn', x: g.x + 148, y: g.y + 42, width: 48, height: 22, rx: 2 }));
          // 唯一走廊门弧（位于北翼 z = -10.0）
          grp.append(this._svgEl('path', { class: 'fp-door-arc', d: `M${g.x + 162} ${g.y + g.h} A 20 20 0 0 1 ${g.x + 182} ${g.y + g.h - 20}` }));
        } else if (r.id === 'courtyard') {
          // Garden 2.8 干式雕塑庭院真实建筑线稿：北端 Actape 主展墙 + 中轴步道 + 东翼双独立暖石展碑（Snug / AI Workflow）+ Archive 卫星桌 + 边缘橄榄树
          grp.append(this._svgEl('rect', { class: 'fp-furn', x: g.x + 26, y: g.y + 10, width: g.w - 52, height: 112, rx: 3, 'fill-opacity': '0.18' }));
          // 北端 Actape 主展墙（右侧北缘）
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + g.w - 16, y1: g.y + 18, x2: g.x + g.w - 16, y2: g.y + 62 }));
          // 东翼两座独立建筑展碑（Snug 北碑 + AI Workflow 南碑）
          grp.append(this._svgEl('rect', { class: 'fp-furn', x: g.x + 42, y: g.y + 82, width: 32, height: 10, rx: 1 }));
          grp.append(this._svgEl('rect', { class: 'fp-furn', x: g.x + 104, y: g.y + 82, width: 32, height: 10, rx: 1 }));
          // 低矮双位斜向阅读台与南翼悬挂展架
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 34, y1: g.y + 34, x2: g.x + 76, y2: g.y + 34 }));
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 102, y1: g.y + 34, x2: g.x + 144, y2: g.y + 34 }));
          // Work Archive 卫星展桌（东北角）
          grp.append(this._svgEl('rect', { class: 'fp-furn', x: g.x + g.w - 44, y: g.y + 92, width: 24, height: 18, rx: 2 }));
          // 边缘退让的橄榄树冠与置石
          grp.append(this._svgEl('circle', { class: 'fp-tree', cx: g.x + 20, cy: g.y + 106, r: 8 }));
          grp.append(this._svgEl('circle', { class: 'fp-tree', cx: g.x + g.w - 20, cy: g.y + 22, r: 7 }));
        } else if (r.id === 'notes') {
          // Notes R3：独立杂志书架墙 + 偏南阅览圆桌
          grp.append(this._svgEl('rect', { class: 'fp-furn', x: g.x + 12, y: g.y + 8, width: g.w - 24, height: 14, rx: 1 }));
          grp.append(this._svgEl('circle', { class: 'fp-furn', cx: g.x + 46, cy: g.y + 56, r: 16 }));
          grp.append(this._svgEl('path', { class: 'fp-door-arc', d: `M${g.x + 44} ${g.y + g.h} A 20 20 0 0 1 ${g.x + 64} ${g.y + g.h - 20}` }));
        } else if (r.id === 'about') {
          // About A3：三段式陶土红主墙版画 + 细腿镂空边柜与联系铭牌
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 14, y1: g.y + 10, x2: g.x + 36, y2: g.y + 10 }));
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 42, y1: g.y + 10, x2: g.x + 70, y2: g.y + 10 }));
          grp.append(this._svgEl('line', { class: 'fp-frame-line', x1: g.x + 76, y1: g.y + 10, x2: g.x + 98, y2: g.y + 10 }));
          grp.append(this._svgEl('rect', { class: 'fp-furn', x: g.x + 22, y: g.y + 22, width: 68, height: 14, rx: 1 }));
          grp.append(this._svgEl('path', { class: 'fp-door-arc', d: `M${g.x + 44} ${g.y + g.h} A 20 20 0 0 1 ${g.x + 64} ${g.y + g.h - 20}` }));
        }

        const numTxt = this._svgEl('text', { class: 'fp-room-num', x: g.x + 12, y: g.y + g.h - 28 });
        numTxt.textContent = `${r.num} / ${r.code}`;
        const zhTxt = this._svgEl('text', { class: 'fp-room-zh', x: g.x + 12, y: g.y + g.h - 11 });
        zhTxt.textContent = r.zh;
        grp.append(numTxt, zhTxt);

        // 当前所在位置小圆点标记
        grp.append(this._svgEl('circle', {
          class: 'fp-here-dot',
          cx: g.x + g.w - 14,
          cy: g.y + 14,
          r: 4.5,
        }));

        grp.addEventListener('pointerenter', () => this.setHover(r.id));
        grp.addEventListener('pointerleave', () => this.setHover(null));
        grp.addEventListener('click', () => this.selectRoom(r.id));
        grp.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.selectRoom(r.id);
          }
        });

        svg.append(grp);
        this.mapZones[r.id] = grp;
      }

      // 建筑图纸指北针与比例标注
      const legend = this._svgEl('text', { class: 'fp-legend', x: 34, y: 416 });
      legend.textContent = 'ARCHITECTURAL FLOOR PLAN · SCALE 1:120 · 点击任意空间查看局部三维剖面';
      svg.append(legend);

      this.mapHost.append(svg);
    }

    setHover(roomId) {
      this.hoveredId = roomId;
      for (const r of this.store.getRooms()) {
        const on = r.id === roomId;
        this.listButtons[r.id]?.classList.toggle('is-hovered', on);
        this.mapZones[r.id]?.classList.toggle('is-hovered', on);
      }
    }

    // C 方案核心：点击后在地图对应区块原地转化为局部三维剖面，其余空间柔和淡化但保留完整建筑平面关系
    selectRoom(roomId) {
      this.selectedId = roomId;
      const hasSel = Boolean(roomId);
      this.mapHost.classList.toggle('has-selection', hasSel);

      for (const r of this.store.getRooms()) {
        const isSel = r.id === roomId;
        this.listButtons[r.id]?.classList.toggle('is-selected', isSel);
        this.mapZones[r.id]?.classList.toggle('is-selected', isSel);
      }

      if (!hasSel) {
        this.cutawayHost.hidden = true;
        this.selectedCard.hidden = true;
        return;
      }

      const room = this.store.getRoom(roomId);
      const box = FLOORPLAN_ROOMS[roomId];
      if (!room || !box) return;

      // 把真实局部三维剖面直接锚定到平面图该房间的对应位置（移动端居中保障 100% 完整无裁边）
      const isNarrow = window.innerWidth <= 780;
      const centerX = isNarrow ? 50 : Math.max(28, Math.min(72, ((box.x + box.w * 0.5) / 680) * 100));
      const centerY = isNarrow ? 50 : Math.max(36, Math.min(64, ((box.y + box.h * 0.5) / 430) * 100));

      this.cutawayHost.style.left = `${centerX.toFixed(1)}%`;
      this.cutawayHost.style.top = `${centerY.toFixed(1)}%`;

      const img = document.querySelector('#spacesCutawayImg');
      const badge = document.querySelector('#spacesCutawayBadge');
      if (img) {
        img.src = room.cutaway;
        img.onerror = () => { img.src = room.cover; };
        img.alt = `${room.label} ${room.zh} 局部三维建筑剖面`;
      }
      if (badge) badge.textContent = `${room.num} / ${room.code}`;
      this.cutawayHost.hidden = false;

      // 底部精致说明条呈现空间名称、简短介绍与明确的「进入空间」操作按钮
      document.querySelector('#spacesSelCode').textContent = `${room.num} / ${room.code}`;
      document.querySelector('#spacesSelTitle').textContent = `${room.label} · ${room.zh}`;
      document.querySelector('#spacesSelDesc').textContent = room.shortDesc;
      this.selectedCard.hidden = false;
    }

    open(currentLocId = 'overview') {
      this.isOpen = true;
      this.currentLocation = currentLocId;
      this.selectRoom(null);

      for (const r of this.store.getRooms()) {
        const isHere = r.id === currentLocId;
        this.listButtons[r.id]?.classList.toggle('is-current', isHere);
        const hereTag = this.listButtons[r.id]?.querySelector('.spaces-room-here');
        if (hereTag) hereTag.hidden = !isHere;
        this.mapZones[r.id]?.classList.toggle('is-current', isHere);
      }
      this.mapZones.corridor?.classList.toggle('is-current', currentLocId === 'corridor');

      this.overlay.hidden = false;
      document.body.classList.add('spaces-open');
      document.querySelector('#spacesClose')?.focus({ preventScroll: true });
    }

    close(silent = false) {
      if (!this.isOpen && this.overlay.hidden) return;
      this.isOpen = false;
      this.selectRoom(null);
      this.overlay.hidden = true;
      document.body.classList.remove('spaces-open');
      if (!silent) this.onClose();
    }
  }

  window.RizetSpacesMap = { SpacesMapController };
})();

(() => {
  'use strict';

  const locations = {
    overview: [50, 94],
    entrance: [50, 91],
    corridor: [50, 49],
    lab: [46.5, 77],
    courtyard: [53.5, 55],
    notes: [46.5, 49],
    about: [46.5, 21],
  };
  const LEAVE_DELAY = 220;

  class SpacesMapController {
    constructor({ onEnterRoom, onJumpWaypoint, onClose }) {
      this.store = window.RIZET_STORE;
      this.overlay = document.querySelector('#spacesOverlay');
      this.layout = this.overlay.querySelector('.spaces-layout');
      this.paper = this.overlay.querySelector('.spaces-paper');
      this.plan = this.overlay.querySelector('#spacesPlanCanvas');
      this.closeButton = this.overlay.querySelector('#spacesClose');
      this.cutaway = this.overlay.querySelector('#spacesSelectedPanel');
      this.bridge = this.overlay.querySelector('#spacesSeamBridge');
      this.pin = this.overlay.querySelector('#spacesPositionPin');
      this.onClose = onClose;
      this.isOpen = false;
      this.selectedId = null;
      this.leaveTimer = 0;
      this.rooms = new Map();

      for (const room of this.store.getRooms()) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'spaces-map-room';
        button.dataset.room = room.id;
        button.setAttribute('aria-pressed', 'false');
        const source = 'assets/map-v30/vignette-' + room.id;
        button.innerHTML =
          '<span class="spaces-vignette"><img src="' + source + '-sketch.svg" alt="">' +
          '<img class="spaces-vignette-color" src="' + source + '-painted.svg" alt=""></span>' +
          '<span class="spaces-map-label">' + room.num + ' ' + room.label + '</span>';
        button.style.setProperty('--room-y', locations[room.id][1] + '%');
        button.addEventListener('pointerenter', () => this.selectRoom(room.id));
        button.addEventListener('pointerleave', () => this.deferClosePreview());
        button.addEventListener('focus', () => this.selectRoom(room.id));
        button.addEventListener('click', () => onEnterRoom(room.id));
        this.plan.append(button);
        this.rooms.set(room.id, button);
      }
      for (const target of [this.cutaway, this.bridge]) {
        target.addEventListener('pointerenter', () => clearTimeout(this.leaveTimer));
        target.addEventListener('pointerleave', () => this.deferClosePreview());
      }

      this.closeButton.addEventListener('click', () => this.close());
      this.overlay.querySelector('#spacesBackdrop').addEventListener('click', () => this.close());
      this.overlay.querySelector('#spacesEnterBtn').addEventListener('click', () => {
        if (this.selectedId) onEnterRoom(this.selectedId);
      });
      for (const button of this.overlay.querySelectorAll('[data-waypoint]')) {
        button.addEventListener('click', () => {
          this.close(true);
          onJumpWaypoint(button.dataset.waypoint);
        });
      }

      this.overlay.addEventListener('focusout', event => {
        if (!event.relatedTarget?.closest('.spaces-map-room, .spaces-paper-cutaway')) this.deferClosePreview();
      });
      this.overlay.addEventListener('keydown', event => {
        if (event.key !== 'Tab') return;
        const buttons = [...this.overlay.querySelectorAll('button')].filter(el => el.offsetWidth);
        const first = buttons[0];
        const last = buttons.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      });
    }

    async loadLayout() {
      const response = await fetch('assets/map-v31/tear-layout.json');
      if (!response.ok) throw new Error('Unable to load the Spaces tear layout');
      const { centerMap, leftCard, rightCard, seamFormula } = await response.json();
      this.sides = seamFormula.roomSideMapping;
      const style = this.layout.style;
      style.setProperty('--map-height-ratio', centerMap.height / centerMap.width);
      style.setProperty('--map-width-ratio', centerMap.width / centerMap.height);
      style.setProperty('--trio-width-ratio', centerMap.width /
        (centerMap.width + leftCard.width + rightCard.width - 2 * centerMap.pad - leftCard.pad - rightCard.pad));
      // At 50% alpha the two raster edges sit one source pixel inside the nominal gap.
      style.setProperty('--seam-gap', 'calc(' + seamFormula.recommendedVisibleGapPx +
        'px + var(--map-width) / ' + centerMap.width + ')');
      style.setProperty('--map-pad-ratio', seamFormula.padRatioToCenterWidth);
      style.setProperty('--map-paper', 'url("' + centerMap.file + '")');
      for (const [side, card] of [['left', leftCard], ['right', rightCard]]) {
        style.setProperty('--' + side + '-width', card.width / centerMap.width);
        style.setProperty('--' + side + '-height', card.height / centerMap.width);
        style.setProperty('--' + side + '-pad', card.pad / centerMap.width);
        style.setProperty('--' + side + '-top', card.topOffsetRatio * centerMap.height / centerMap.width);
        style.setProperty('--' + side + '-paper', 'url("' + card.file + '")');
      }
      await Promise.all([centerMap, leftCard, rightCard].map(({ file }) => {
        const bitmap = new Image();
        bitmap.src = file;
        return bitmap.decode();
      }));
    }

    deferClosePreview() {
      clearTimeout(this.leaveTimer);
      this.leaveTimer = setTimeout(() => {
        if (this.cutaway.matches(':hover, :focus-within') || this.bridge.matches(':hover') ||
            this.rooms.get(this.selectedId)?.matches(':hover, :focus-visible')) return;
        this.selectRoom(null);
      }, LEAVE_DELAY);
    }

    selectRoom(roomId) {
      clearTimeout(this.leaveTimer);
      const room = this.store.getRoom(roomId);
      const id = room?.id ?? null;
      if (this.selectedId === id) return;
      const previousSide = this.layout.dataset.side;
      this.selectedId = id;
      for (const [key, button] of this.rooms) button.setAttribute('aria-pressed', String(key === id));
      this.cutaway.hidden = this.bridge.hidden = !room;
      if (!room) {
        delete this.layout.dataset.side;
        return;
      }
      const side = this.sides[id];
      this.layout.dataset.side = side;
      const image = this.overlay.querySelector('#spacesCutawayImg');
      image.src = room.cutaway + (id === 'notes' || id === 'courtyard' ? '?v=31' : '');
      image.alt = room.label + ' 三维建筑剖面';
      this.overlay.querySelector('#spacesSelCode').textContent = room.num + ' / ' + room.code;
      this.overlay.querySelector('#spacesSelTitle').textContent = room.label + ' · ' + room.zh;
      this.overlay.querySelector('#spacesSelDesc').textContent = room.shortDesc;
      if (side !== previousSide && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        for (const animation of this.cutaway.getAnimations()) animation.cancel();
        const direction = side === 'left' ? -1 : 1;
        this.cutaway.animate(
          [{ opacity: 0, transform: 'translateX(' + (-direction * 24) + 'px) rotateY(' + (direction * 28) + 'deg)' },
           { opacity: 1, transform: 'translateX(0) rotateY(0)' }],
          { duration: 500, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
      }
    }

    setLocation(id, corridorFraction) {
      const [x, y] = locations[id] || locations.corridor;
      const pinY = id === 'corridor' && Number.isFinite(corridorFraction) ? 91 - corridorFraction * 74 : y;
      this.pin.style.left = x + '%';
      this.pin.style.top = pinY + '%';
      if (this.currentLocation === id) return;
      this.currentLocation = id;
      for (const [roomId, button] of this.rooms) {
        if (roomId === id) button.setAttribute('aria-current', 'location');
        else button.removeAttribute('aria-current');
      }
    }

    open(id, corridorFraction) {
      this.isOpen = true;
      this.selectRoom(null);
      this.setLocation(id, corridorFraction);
      this.overlay.hidden = false;
      document.body.classList.add('spaces-open');
      this.closeButton.focus({ preventScroll: true });
    }

    close(silent = false) {
      if (!this.isOpen) return;
      this.isOpen = false;
      this.overlay.hidden = true;
      this.selectRoom(null);
      document.body.classList.remove('spaces-open');
      if (!silent) this.onClose();
    }
  }

  window.RizetSpacesMap = { SpacesMapController };
})();

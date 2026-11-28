(() => {
  'use strict';

  const locations = {
    overview: [50, 94],
    entrance: [50, 91],
    corridor: [50, 49],
    lab: [46.5, 76],
    courtyard: [53.5, 58],
    notes: [46.5, 40],
    about: [46.5, 22],
  };

  class SpacesMapController {
    constructor({ onEnterRoom, onJumpWaypoint, onClose }) {
      this.store = window.RIZET_STORE;
      this.overlay = document.querySelector('#spacesOverlay');
      this.paper = this.overlay.querySelector('.spaces-paper');
      this.plan = this.overlay.querySelector('#spacesPlanCanvas');
      this.closeButton = this.overlay.querySelector('#spacesClose');
      this.cutaway = this.overlay.querySelector('#spacesSelectedPanel');
      this.pin = this.overlay.querySelector('#spacesPositionPin');
      this.onClose = onClose;
      this.isOpen = false;
      this.selectedId = null;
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
        button.addEventListener('click', () => this.selectRoom(room.id));
        this.plan.append(button);
        this.rooms.set(room.id, button);
      }

      this.closeButton.addEventListener('click', () => this.close());
      this.overlay.querySelector('#spacesBackdrop').addEventListener('click', () => this.close());
      this.overlay.querySelector('#spacesEnterBtn').addEventListener('click', () => {
        if (!this.selectedId) return;
        onEnterRoom(this.selectedId);
      });
      for (const button of this.overlay.querySelectorAll('[data-waypoint]')) {
        button.addEventListener('click', () => {
          this.close(true);
          onJumpWaypoint(button.dataset.waypoint);
        });
      }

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

    selectRoom(roomId) {
      const room = this.store.getRoom(roomId);
      this.selectedId = room?.id ?? null;
      for (const [id, button] of this.rooms) button.setAttribute('aria-pressed', String(id === this.selectedId));
      this.cutaway.hidden = !room;
      if (!room) return;
      const image = this.overlay.querySelector('#spacesCutawayImg');
      image.src = room.cutaway;
      image.alt = room.label + ' 三维建筑剖面';
      this.overlay.querySelector('#spacesSelCode').textContent = room.num + ' / ' + room.code;
      this.overlay.querySelector('#spacesSelTitle').textContent = room.label + ' · ' + room.zh;
      this.overlay.querySelector('#spacesSelDesc').textContent = room.shortDesc;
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

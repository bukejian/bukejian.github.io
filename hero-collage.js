(() => {
  'use strict';

  const vertex = /* glsl */`
    varying vec2 vPaper;
    void main() {
      vPaper = vec2(uv.x, 1.0 - uv.y);
      gl_Position = vec4(position, 1.0);
    }
  `;
  const fragment = /* glsl */`
    uniform sampler2D master;
    uniform sampler2D sketch;
    uniform sampler2D blink;
    uniform vec2 elbow;
    uniform vec2 hand;
    uniform vec2 scarfPivot;
    uniform vec2 fringe;
    uniform float aspect;
    uniform float reveal;
    uniform float eye;
    uniform float wave;
    uniform float scarf;
    varying vec2 vPaper;

    float grain(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(grain(i), grain(i + vec2(1,0)), f.x),
                 mix(grain(i + vec2(0,1)), grain(i + vec2(1,1)), f.x), f.y);
    }
    vec2 bend(vec2 uv, vec2 pivot, vec2 tip, float angle, float width) {
      vec2 metric = vec2(aspect, 1.0);
      vec2 p = (uv - pivot) * metric;
      vec2 axis = (tip - pivot) * metric;
      float along = dot(p, axis) / dot(axis, axis);
      float radius = length(p - axis * clamp(along, 0.0, 1.0));
      float weight = smoothstep(0.0, 0.88, along) * (1.0 - smoothstep(width * 0.55, width, radius));
      float a = angle * weight, c = cos(a), s = sin(a);
      return pivot + mat2(c, s, -s, c) * p / metric;
    }
    void main() {
      vec2 p = bend(vPaper, elbow, hand, wave, 0.066);
      p = bend(p, scarfPivot, fringe, scarf, 0.053);
      vec2 uv = vec2(p.x, 1.0 - p.y);
      vec4 ink = texture2D(sketch, uv);
      vec4 paint = texture2D(master, uv);
      vec4 lid = texture2D(blink, uv);
      float diagonal = 0.52 * p.x + 0.48 * (1.0 - p.y);
      float texture = 0.20 * noise(p * vec2(30.0, 9.0)) + 0.07 * noise(p * vec2(90.0, 31.0));
      float brush = smoothstep(-0.035, 0.035, reveal * 1.45 - 0.24 - diagonal - texture);
      paint.rgb = mix(paint.rgb, lid.rgb, lid.a * eye);
      if (paint.a < 0.01) discard;
      vec3 col = mix(ink.rgb, paint.rgb, brush);
      gl_FragColor = vec4(col * paint.a, paint.a);
    }
  `;

  class HeroCollage {
    constructor(stage, reduced) {
      this.stage = stage;
      this.reduced = reduced;
      this.canvas = stage.querySelector('canvas');
      this.host = this.canvas.parentElement;
      this.speech = stage.querySelector('.collage-speech');
      this.split = 1;
      this.distance = 0;
      this.elapsed = 0;
      this.nextBlink = 3.5 + Math.random() * 1.7;
      this.visible = false;
      this.ready = false;
    }

    async load() {
      const response = await fetch('assets/avatar-v30/host-v30-rig.json');
      if (!response.ok) throw new Error('Unable to load the welcome portrait rig');
      const rig = await response.json();
      const T = window.THREE;
      const loader = new T.TextureLoader();
      const [master, sketch, blink] = await Promise.all(
        [rig.master, rig.sketch, rig.blink].map(path => loader.loadAsync(path))
      );
      this.rig = rig;
      const points = rig.anchorsNormalized;
      const framing = rig.heroFraming;
      this.host.style.setProperty('--host-height', 100 * framing.viewportHeightRatio / framing.visibleHeightRatio + 'vh');
      this.host.style.setProperty('--host-top', (100 * (1 - framing.viewportHeightRatio) + 1) + 'vh');
      this.host.style.setProperty('--host-aspect', rig.size.width / rig.size.height);
      this.layoutSpeech();
      window.addEventListener('resize', () => this.layoutSpeech());

      this.renderer = new T.WebGLRenderer({
        canvas: this.canvas, alpha: true, premultipliedAlpha: true,
        antialias: true, powerPreference: 'high-performance',
      });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setSize(rig.size.width, rig.size.height, false);
      this.scene = new T.Scene();
      this.camera = new T.Camera();
      this.uniforms = {
        master: { value: master },
        sketch: { value: sketch },
        blink: { value: blink },
        elbow: { value: points.welcomeElbowPivot },
        hand: { value: points.welcomeHandTip },
        scarfPivot: { value: points.scarfTailPivot },
        fringe: { value: points.scarfFringeEnd },
        aspect: { value: rig.size.width / rig.size.height },
        reveal: { value: 0 },
        eye: { value: 0 },
        wave: { value: 0 },
        scarf: { value: 0 },
      };
      const material = new T.ShaderMaterial({
        uniforms: this.uniforms, vertexShader: vertex, fragmentShader: fragment,
        transparent: true, premultipliedAlpha: true, depthWrite: false, depthTest: false,
      });
      const plane = new T.Mesh(new T.PlaneGeometry(2, 2), material);
      plane.frustumCulled = false;
      this.scene.add(plane);
      await this.warmPortrait();
      this.ready = true;
    }

    async warmPortrait() {
      const gl = this.renderer.getContext();
      for (let attempt = 0; attempt < 2; attempt++) {
        if (gl.isContextLost()) {
          await new Promise((resolve, reject) => {
            const restored = () => {
              clearTimeout(timeout);
              resolve();
            };
            const timeout = setTimeout(() => {
              this.canvas.removeEventListener('webglcontextrestored', restored);
              reject(new Error('The welcome portrait WebGL context could not be restored'));
            }, 8000);
            this.canvas.addEventListener('webglcontextrestored', restored, { once: true });
          });
        }
        try {
          this.renderer.compile(this.scene, this.camera);
        } catch (error) {
          if (!gl.isContextLost()) throw error;
        }
        if (!gl.isContextLost()) return;
      }
      throw new Error('The welcome portrait WebGL context was lost during shader compilation');
    }

    layoutSpeech() {
      const { speechBubbleTarget } = this.rig.anchorsNormalized;
      const height = innerHeight * this.rig.heroFraming.viewportHeightRatio / this.rig.heroFraming.visibleHeightRatio;
      const width = height * this.rig.size.width / this.rig.size.height;
      this.speech.style.setProperty('--speech-anchor-x', width * speechBubbleTarget.x + 'px');
      this.speech.style.setProperty('--speech-anchor-y', height * speechBubbleTarget.y + 'px');
    }

    reset() {
      this.elapsed = 0;
      this.nextBlink = 3.5 + Math.random() * 1.7;
      this.distance = 0;
      this.split = 1;
      this.stage.style.setProperty('--split', 1);
    }

    update(dt, available, distance, arrival = null) {
      if (!this.ready) return;
      this.distance = distance;
      const arriving = available && arrival !== null;
      const ramp = (from, to, value) => {
        const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
        return t * t * (3 - 2 * t);
      };
      const hostArrival = arriving ? ramp(0.40, 1, arrival) : 1;
      const paperArrival = arriving ? ramp(0.78, 1, arrival) : 1;
      const target = available ? distance : 1;
      this.split = available && this.visible && this.split <= distance && distance < 1
        ? distance
        : this.split + (target - this.split) * (1 - Math.exp(-dt * 14));
      if (Math.abs(target - this.split) < 0.002) this.split = target;
      if (arriving) this.split = 0;
      const visible = this.split < 0.996 && (!arriving || arrival >= 0.40) && innerWidth >= 780;
      if (visible !== this.visible) {
        this.visible = visible;
        this.stage.hidden = !visible;
      }
      if (!visible) return;

      this.stage.inert = !available || arriving || distance > 0.55;
      this.stage.style.setProperty('--paper-arrival', paperArrival.toFixed(4));
      this.stage.style.setProperty('--host-arrival', (0.72 + 0.28 * hostArrival).toFixed(4));
      this.stage.style.setProperty('--host-alpha', arriving ? ramp(0.40, 0.59, arrival).toFixed(4) : '1');
      this.stage.style.setProperty('--speech-exit', (1 - Math.min(1, this.split / 0.40)).toFixed(4));
      this.stage.style.setProperty('--split', this.split.toFixed(4));
      this.elapsed = arriving ? 0.85 * hostArrival : this.elapsed + dt;
      if (this.reduced && this.elapsed > 0.3) return;
      const t = this.elapsed;
      if (t > this.nextBlink + 0.14) this.nextBlink = t + 3.5 + Math.random() * 1.7;
      const greeting = Math.max(0, Math.min(1, (t - 0.85) / 1.38));
      this.uniforms.reveal.value = this.reduced ? 1 : Math.min(1, t / 0.85);
      this.uniforms.eye.value = !this.reduced && t >= this.nextBlink ? 1 : 0;
      this.uniforms.wave.value = this.reduced ? 0 : Math.sin(greeting * Math.PI * 2) * Math.sin(greeting * Math.PI) * 0.095;
      this.uniforms.scarf.value = this.reduced ? 0 : Math.sin(t * 1.47) * 0.028;
      this.host.style.setProperty('--breathing', this.reduced ? 1 : 1 + Math.sin(t * Math.PI * 2 / 4.2) * 0.0035);
      if (!this.renderer.getContext().isContextLost()) this.renderer.render(this.scene, this.camera);
    }
  }

  window.RizetHeroCollage = HeroCollage;
})();

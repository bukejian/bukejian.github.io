(() => {
  'use strict';

  const vertex = /* glsl */`
    varying vec2 vPaper;
    void main() {
      vPaper = vec2(uv.x, 1.0 - uv.y);
      gl_Position = vec4(position, 1.0);
    }
  `;
  const cottonNoise = /* glsl */`
    float grain(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(grain(i), grain(i + vec2(1,0)), f.x),
                 mix(grain(i + vec2(0,1)), grain(i + vec2(1,1)), f.x), f.y);
    }
    float cottonBrush(vec2 uv, float pigment) {
      float diagonal = dot(uv, vec2(0.52, 0.48));
      vec2 paper = vec2(uv.x, 1.0 - uv.y);
      float fibers = 0.20 * noise(paper * vec2(30.0, 9.0)) + 0.07 * noise(paper * vec2(90.0, 31.0));
      return smoothstep(-0.035, 0.035, pigment - 0.24 - diagonal - fibers);
    }
  `;
  const fragment = /* glsl */`
    uniform sampler2D body;
    uniform sampler2D scarfPaint;
    uniform sampler2D sketch;
    uniform sampler2D scarfSketch;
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
    ${cottonNoise}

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
    vec2 scarfSample(vec2 uv) {
      vec2 metric = vec2(aspect, 1.0);
      vec2 p = (uv - scarfPivot) * metric;
      vec2 axis = (fringe - scarfPivot) * metric;
      float along = clamp(dot(p, axis) / dot(axis, axis), 0.0, 1.0);
      float flex = smoothstep(0.08, 1.0, along);
      float a = scarf * flex * (0.90 + 0.10 * sin(along * 5.0));
      float c = cos(a), s = sin(a);
      return scarfPivot + mat2(c, s, -s, c) * p / metric;
    }
    vec4 over(vec4 top, vec4 bottom) {
      return top + bottom * (1.0 - top.a);
    }
    void main() {
      vec2 pBody = bend(vPaper, elbow, hand, wave, 0.066);
      vec2 pScarf = scarfSample(vPaper);
      vec2 bodyUv = vec2(pBody.x, 1.0 - pBody.y);
      vec2 scarfUv = vec2(pScarf.x, 1.0 - pScarf.y);
      float brush = cottonBrush(vec2(vPaper.x, 1.0 - vPaper.y), reveal * 1.45);
      vec4 paint = over(texture2D(blink, bodyUv) * eye, texture2D(body, bodyUv));
      vec4 bodyLayer = mix(texture2D(sketch, bodyUv), paint, brush);
      vec4 scarfLayer = mix(texture2D(scarfSketch, scarfUv), texture2D(scarfPaint, scarfUv), brush);
      gl_FragColor = over(scarfLayer, bodyLayer);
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

    async load(sharedRenderer) {
      const response = await fetch('assets/avatar-v33/host-v33-rig.json');
      if (!response.ok) throw new Error('Unable to load the welcome portrait rig');
      const rig = await response.json();
      const T = window.THREE;
      const loader = new T.TextureLoader();
      const [body, scarfPaint, sketch, scarfSketch, blink] = await Promise.all(
        [rig.body, rig.scarf, rig.sketch, rig.scarfSketch, rig.blink].map(async path => {
          const texture = await loader.loadAsync(path);
          texture.premultiplyAlpha = true;
          return texture;
        })
      );
      this.rig = rig;
      const points = rig.anchorsNormalized;
      const framing = rig.heroFraming;
      this.host.style.setProperty('--host-height', 100 * framing.viewportHeightRatio / framing.visibleHeightRatio + 'vh');
      this.host.style.setProperty('--host-top', (100 * (1 - framing.viewportHeightRatio) + 1) + 'vh');
      this.host.style.setProperty('--host-aspect', rig.size.width / rig.size.height);
      this.layoutSpeech();
      window.addEventListener('resize', () => this.layoutSpeech());

      this.renderer = sharedRenderer;
      this.canvas.width = rig.size.width;
      this.canvas.height = rig.size.height;
      this.compositor = this.canvas.getContext('2d');
      this.drawSize = new T.Vector2();
      this.viewport = new T.Vector4();
      this.scissor = new T.Vector4();
      this.clearColor = new T.Color();
      this.scene = new T.Scene();
      this.camera = new T.Camera();
      this.uniforms = {
        body: { value: body },
        scarfPaint: { value: scarfPaint },
        sketch: { value: sketch },
        scarfSketch: { value: scarfSketch },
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
      const contextCanvas = this.renderer.domElement;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (gl.isContextLost()) {
          await new Promise((resolve, reject) => {
            const restored = () => {
              clearTimeout(timeout);
              resolve();
            };
            const timeout = setTimeout(() => {
              contextCanvas.removeEventListener('webglcontextrestored', restored);
              reject(new Error('The welcome portrait WebGL context could not be restored'));
            }, 8000);
            contextCanvas.addEventListener('webglcontextrestored', restored, { once: true });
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

    drawPortrait() {
      const renderer = this.renderer;
      if (renderer.getContext().isContextLost()) return;
      const clearAlpha = renderer.getClearAlpha();
      const scissorEnabled = renderer.getScissorTest();
      const dpr = renderer.getPixelRatio();
      renderer.getDrawingBufferSize(this.drawSize);
      renderer.getClearColor(this.clearColor);
      renderer.getViewport(this.viewport);
      renderer.getScissor(this.scissor);
      const h = Math.min(this.canvas.height, this.drawSize.y);
      const w = Math.round(h * this.rig.size.width / this.rig.size.height);
      renderer.setViewport(0, 0, w / dpr, h / dpr);
      renderer.setScissor(0, 0, w / dpr, h / dpr);
      renderer.setScissorTest(true);
      renderer.setClearColor(0, 0);
      try {
        renderer.render(this.scene, this.camera);
        this.compositor.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.compositor.drawImage(renderer.domElement, 0, this.drawSize.y - h, w, h,
                                  0, 0, this.canvas.width, this.canvas.height);
      } finally {
        renderer.setClearColor(this.clearColor, clearAlpha);
        renderer.setViewport(this.viewport);
        renderer.setScissor(this.scissor);
        renderer.setScissorTest(scissorEnabled);
      }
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
      if (t > this.nextBlink + 0.160) this.nextBlink = t + 3.5 + Math.random() * 1.7;
      const greeting = Math.max(0, Math.min(1, (t - 0.85) / 1.38));
      this.uniforms.reveal.value = this.reduced ? 1 : Math.min(1, t / 0.85);
      const blinkTime = t - this.nextBlink;
      this.uniforms.eye.value = this.reduced ? 0
        : ramp(0, 0.065, blinkTime) * (1 - ramp(0.095, 0.160, blinkTime));
      this.uniforms.wave.value = this.reduced ? 0 : Math.sin(greeting * Math.PI * 2) * Math.sin(greeting * Math.PI) * 0.095;
      this.uniforms.scarf.value = this.reduced ? 0 : Math.sin(t * 1.47) * 0.074 + Math.sin(t * 2.13 + 0.6) * 0.007;
      this.drawPortrait();
    }
  }

  HeroCollage.cottonNoise = cottonNoise;
  window.RizetHeroCollage = HeroCollage;
})();

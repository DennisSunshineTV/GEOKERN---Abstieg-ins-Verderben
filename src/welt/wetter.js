import * as THREE from 'three';
import { spiele } from '../kern/audio.js';

// Starkregen (Regenstriche um die Kamera), Aufschläge am Boden, Gewitterblitze.
// Die Bewegung rechnet vollständig die Grafikkarte.

export class Regen {
  constructor(szene, { anzahl = 5200, bereich = 34, hoehe = 22, tempo = 26, boden = 0, spritzer = 900 } = {}) {
    const pos = new Float32Array(anzahl * 6), ende = new Float32Array(anzahl * 2);
    for (let i = 0; i < anzahl; i++) {
      const p = [Math.random() * bereich, Math.random() * hoehe, Math.random() * bereich];
      pos.set(p, i * 6);
      pos.set(p, i * 6 + 3);
      ende[i * 2 + 1] = 0.5 + Math.random() * 0.7;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('ende', new THREE.BufferAttribute(ende, 1));
    this.zeit = { value: 0 };
    this.mitte = { value: new THREE.Vector3() };
    this.hell = { value: 1 };
    const gemeinsam = { zeit: this.zeit, mitte: this.mitte, hell: this.hell, bereich: { value: bereich }, hoehe: { value: hoehe } };
    this.linien = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
      uniforms: { ...gemeinsam, wind: { value: new THREE.Vector3(1.8, -tempo, 0.8) } },
      vertexShader: `attribute float ende; uniform float zeit, bereich, hoehe; uniform vec3 mitte, wind; varying float vA;
        void main(){
          vec3 b = vec3(bereich, hoehe, bereich);
          vec3 p = mod(position + wind * zeit - mitte, b) - b * .5 + mitte + vec3(0., 4., 0.);
          float d = distance(p.xz, mitte.xz);
          p -= wind * .021 * ende;
          vA = (ende > 0. ? .06 : .5) * smoothstep(bereich * .5, bereich * .3, d) * smoothstep(.3, 2., d);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: 'uniform float hell; varying float vA; void main(){ gl_FragColor = vec4(vec3(.62,.7,.78) * hell, vA); }',
      transparent: true, depthWrite: false,
    }));
    this.linien.frustumCulled = false;
    szene.add(this.linien);

    // Aufschlagende Tropfen als kurz aufblitzende Ringe
    const sp = new Float32Array(spritzer * 3);
    for (let i = 0; i < spritzer; i++) sp.set([Math.random() * 26, Math.random(), Math.random() * 26], i * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.spritzer = new THREE.Points(sg, new THREE.ShaderMaterial({
      uniforms: { ...gemeinsam, boden: { value: boden } },
      vertexShader: `uniform float zeit, boden; uniform vec3 mitte; varying float vT; varying float vA;
        void main(){
          float t = zeit * 2.6 + position.y * 17.;
          vT = fract(t);
          vec2 q = position.xz + fract(sin(floor(t) * vec2(12.9, 78.2) + position.y * 91.) * 43758.5) * 26.;
          q = mod(q - mitte.xz, 26.) - 13. + mitte.xz;
          vec4 mv = viewMatrix * vec4(q.x, boden + .03, q.y, 1.);
          vA = (1. - vT) * smoothstep(13., 7., distance(q, mitte.xz));
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (.04 + vT * .1) * projectionMatrix[1][1] * 500. / max(-mv.z, 1.);
        }`,
      fragmentShader: `uniform float hell; varying float vT; varying float vA;
        void main(){ vec2 p = (gl_PointCoord - .5) * vec2(2., 5.); float r = length(p); float ring = smoothstep(.28, .0, abs(r - .7)); gl_FragColor = vec4(vec3(.65,.72,.8) * hell, ring * vA * .2); }`,
      transparent: true, depthWrite: false,
    }));
    this.spritzer.frustumCulled = false;
    szene.add(this.spritzer);
  }

  update(dt, mitte) {
    this.zeit.value += dt;
    this.mitte.value.copy(mitte);
  }
}

export class Gewitter {
  constructor(lichter, himmelUniform) {
    this.lichter = lichter; // [{ licht, basis }]
    this.himmel = himmelUniform;
    this.timer = 6 + Math.random() * 8;
    this.blitz = 0;
    this.flackern = 0;
  }

  update(dt) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 9 + Math.random() * 14;
      this.blitz = 1;
      this.flackern = Math.random() < 0.5 ? 0.18 : 0;
      const verzoegerung = 400 + Math.random() * 1800;
      setTimeout(() => spiele('donner'), verzoegerung);
    }
    if (this.flackern > 0) {
      this.flackern -= dt;
      if (this.flackern <= 0) this.blitz = 0.8;
    }
    this.blitz = Math.max(0, this.blitz - dt * 4);
    const s = this.blitz > 0.5 ? this.blitz : this.blitz * 0.4;
    for (const l of this.lichter) l.licht.intensity = l.basis * (1 + s * 5);
    if (this.himmel) this.himmel.value = s;
  }
}

import * as THREE from 'three';
import { spiele } from '../kern/audio.js';

// Starkregen (Regenstriche um die Kamera) und Gewitterblitze.

export class Regen {
  constructor(szene, { anzahl = 4500, bereich = 34, hoehe = 22, tempo = 26 } = {}) {
    this.bereich = bereich;
    this.hoehe = hoehe;
    this.tempo = tempo;
    this.anzahl = anzahl;
    const pos = new Float32Array(anzahl * 6);
    this.versatz = new Float32Array(anzahl * 3);
    for (let i = 0; i < anzahl; i++) {
      this.versatz[i * 3] = (Math.random() - 0.5) * bereich;
      this.versatz[i * 3 + 1] = Math.random() * hoehe;
      this.versatz[i * 3 + 2] = (Math.random() - 0.5) * bereich;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.linien = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0x9fb0c0, transparent: true, opacity: 0.35, depthWrite: false })
    );
    this.linien.frustumCulled = false;
    szene.add(this.linien);
    this.wind = new THREE.Vector3(1.8, 0, 0.8);
  }

  update(dt, mitte) {
    const p = this.linien.geometry.attributes.position.array;
    const b = this.bereich;
    const fall = this.tempo * dt;
    const laenge = 0.55;
    const wx = (this.wind.x / this.tempo) * laenge;
    const wz = (this.wind.z / this.tempo) * laenge;
    for (let i = 0; i < this.anzahl; i++) {
      const o = i * 3;
      this.versatz[o + 1] -= fall;
      this.versatz[o] += this.wind.x * dt;
      this.versatz[o + 2] += this.wind.z * dt;
      if (this.versatz[o + 1] < -2) {
        this.versatz[o + 1] += this.hoehe;
        this.versatz[o] = (Math.random() - 0.5) * b;
        this.versatz[o + 2] = (Math.random() - 0.5) * b;
      }
      // Position relativ zur Kamera, in einem wandernden Gitter verankert
      let x = this.versatz[o] + mitte.x;
      let z = this.versatz[o + 2] + mitte.z;
      x = mitte.x + ((((x - mitte.x) % b) + b * 1.5) % b) - b / 2;
      z = mitte.z + ((((z - mitte.z) % b) + b * 1.5) % b) - b / 2;
      const y = this.versatz[o + 1] + mitte.y - 4;
      const k = i * 6;
      p[k] = x; p[k + 1] = y; p[k + 2] = z;
      p[k + 3] = x - wx; p[k + 4] = y + laenge; p[k + 5] = z - wz;
    }
    this.linien.geometry.attributes.position.needsUpdate = true;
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

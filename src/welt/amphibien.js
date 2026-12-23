import * as THREE from 'three';
import { Feind } from './feinde.js';
import { platte } from './kristallwaechter.js';
import { flossenTextur } from './texturen.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// Amphibische Maschinen
//  - Lurch: vierbeinig, springt aus dem Wasser auf die Plattform, spuckt
//    Ladungen und setzt aus kurzer Entfernung zum Sprung an.
//  - Hecht: bleibt im Wasser, taucht zum Feuern auf und wechselt danach unter
//    Wasser die Stelle. Nur aufgetaucht verwundbar.
// ---------------------------------------------------------------------------

const CYAN = 0x3af0dc;
let M = null;
const stoffe = () => (M ||= {
  panzer: new THREE.MeshStandardMaterial({ color: 0x565f66, roughness: 0.32, metalness: 0.75 }),
  dunkel: new THREE.MeshStandardMaterial({ color: 0x1b2226, roughness: 0.4, metalness: 0.8 }),
  flosse: new THREE.MeshStandardMaterial({ map: flossenTextur(), emissive: 0x18b8a8, emissiveIntensity: 0.55, roughness: 0.3, side: THREE.DoubleSide }),
});

// Gebogene Flosse mit Strahlen; Ansatz bei y = 0, Spitze nach hinten (−z)
export function flosse(laenge, hoehe, neigung = 0.6) {
  const n = 6, p = [], uv = [], index = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, h = hoehe * Math.sin(Math.PI * (0.16 + t * 0.78)) ** 0.7 * (1 - t * 0.3);
    const z = laenge * (0.5 - t);
    for (const k of [0, 0.5, 1]) {
      p.push(0, h * k, z - neigung * h * k * k);
      uv.push(t, k);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) {
    const a = i * 3 + k;
    index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const setze = (eltern, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  eltern.add(m);
  return m;
};
const v1 = new THREE.Vector3();

export class Lurch extends Feind {
  // ort: Landepunkt auf der Plattform, aus: Stelle im Wasser
  constructor(level, ort, aus, optionen = {}) {
    super(level, ort, { leben: 85, radius: 0.85, ...optionen });
    const m = stoffe(), g = this.gruppe;
    this.augeMat.color.set(CYAN);
    this.augeMat.emissive.set(CYAN);
    this.koerper = new THREE.Group();
    this.koerper.position.y = 0.62;
    g.add(this.koerper);
    const K = this.koerper;
    const rumpf = setze(K, platte(0.95, 0.55, 1.5, 3), m.panzer);
    setze(K, platte(0.6, 0.4, 1.1, 5), m.dunkel, 0, -0.1, -0.9);
    setze(K, new THREE.ConeGeometry(0.2, 1.3, 6), m.panzer, 0, 0, -1.85, -Math.PI / 2);
    setze(K, flosse(1.5, 0.75), m.flosse, 0, 0.22, -0.2);
    setze(K, flosse(0.9, 0.5), m.flosse, 0, 0.1, -1.6);
    this.kopf = new THREE.Group();
    this.kopf.position.set(0, 0.08, 0.8);
    K.add(this.kopf);
    const schaedel = setze(this.kopf, platte(0.72, 0.4, 0.8, 9, 0.2), m.panzer, 0, 0.08, 0.25);
    this.kiefer = setze(this.kopf, platte(0.6, 0.18, 0.75, 11), m.dunkel, 0, -0.18, 0.25);
    for (const s of [-1, 1]) {
      setze(this.kopf, new THREE.SphereGeometry(0.09, 10, 8), this.augeMat, s * 0.27, 0.2, 0.5);
      setze(this.kopf, flosse(0.5, 0.45), m.flosse, s * 0.34, 0.05, 0, 0, 0, -s * 1.1);
    }
    this.trefferMeshes.push(rumpf, schaedel);
    this.beine = [];
    for (const s of [-1, 1]) for (const z of [0.5, -0.5]) {
      const b = new THREE.Group();
      b.position.set(s * 0.42, 0, z);
      K.add(b);
      setze(b, platte(0.62, 0.2, 0.24, 13), m.panzer, s * 0.28, 0.05, 0, 0, 0, s * 0.35);
      setze(b, platte(0.16, 0.7, 0.2, 15, 0.3), m.dunkel, s * 0.56, -0.22, 0);
      setze(b, platte(0.36, 0.08, 0.48, 17), m.panzer, s * 0.58, -0.56, 0.1);
      this.beine.push({ b, phase: (s > 0 ? 0 : Math.PI) + (z > 0 ? 0 : Math.PI) });
    }
    this.ziel = ort.clone();
    this.start = aus.clone();
    g.position.copy(aus);
    this.zustand = 'heraus';
    this.t = 0;
    this.gier = Math.atan2(ort.x - aus.x, ort.z - aus.z);
    this.phase = 0;
    this.feuer = 1.5 + Math.random();
    this.sprungPause = 1.5;
    this.seite = Math.random() < 0.5 ? 1 : -1;
    this.gespritzt = false;
  }

  mittelpunkt(ziel) {
    return this.koerper.getWorldPosition(ziel);
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.t += dt;
    this.blinken(dt);
    const g = this.gruppe, p = g.position, sp = spieler.position;
    const dx = sp.x - p.x, dz = sp.z - p.z, ab = Math.hypot(dx, dz) || 1;
    let tempo = 0, kiefer = 0.1, neig = 0;
    const drehen = (k) => {
      const d = Math.atan2(dx, dz) - this.gier;
      this.gier += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * k);
    };
    if (this.zustand === 'heraus' || this.zustand === 'sprung') {
      const dauer = this.zustand === 'heraus' ? 0.95 : 0.55, f = Math.min(1, this.t / dauer);
      if (!this.gespritzt) {
        this.gespritzt = true;
        if (this.zustand === 'heraus') level.gischtStoss?.(this.start, 26);
      }
      p.lerpVectors(this.start, this.ziel, f);
      p.y += Math.sin(f * Math.PI) * (this.zustand === 'heraus' ? 3 : 1.3);
      neig = -Math.cos(f * Math.PI) * 0.6;
      kiefer = 0.6;
      if (this.zustand === 'sprung' && !this.getroffen && ab < 1.5 && Math.abs(sp.y - p.y) < 1.7) {
        this.getroffen = true;
        level.spielerVerletzen(spieler, 15, p, 6);
      }
      if (f >= 1) {
        const boden = level.bodenHoehe(p.x, p.z, p.y + 0.8);
        // Plattform weggetaucht: Die Maschine verschwindet im Wasser
        if (boden < p.y - 3) return this.zerstoeren();
        p.y = boden;
        this.zustand = 'jagen';
        this.t = 0;
      }
    } else if (this.zustand === 'ducken') {
      drehen(5);
      this.koerper.position.y = 0.42;
      kiefer = 0.5;
      this.augeMat.emissiveIntensity = Math.sin(this.zeit * 40) > 0 ? 8 : 1;
      if (this.t > 0.55) {
        const weit = Math.min(ab + 0.4, 6);
        this.start = p.clone();
        this.ziel = new THREE.Vector3(p.x + (dx / ab) * weit, p.y, p.z + (dz / ab) * weit);
        const boden = level.bodenHoehe(this.ziel.x, this.ziel.z, p.y + 0.6);
        if (boden < p.y - 0.8) this.ziel.copy(p); // nicht über die Kante springen
        else this.ziel.y = boden;
        this.zustand = 'sprung';
        this.getroffen = false;
        this.t = 0;
        this.sprungPause = 2.6;
        spiele('feindschuss');
      }
    } else if (!spieler.tot && !spieler.gewonnen) {
      drehen(6);
      this.sprungPause -= dt;
      this.feuer -= dt;
      if (ab < 5.5 && this.sprungPause <= 0 && Math.abs(sp.y - p.y) < 1.2) {
        this.zustand = 'ducken';
        this.t = 0;
        spiele('warnung');
      }
      const w = this.gier + (ab < 6 ? this.seite * 1.5 : this.seite * 0.3), alt = v1.copy(p);
      p.x += Math.sin(w) * 3.6 * dt;
      p.z += Math.cos(w) * 3.6 * dt;
      level.kollidieren(p, 0.6, 1);
      const boden = level.bodenHoehe(p.x, p.z, p.y + 0.4);
      if (boden < alt.y - 0.8) {
        if (level.bodenHoehe(alt.x, alt.z, alt.y + 0.4) < alt.y - 3) return this.zerstoeren();
        p.copy(alt);
        this.seite *= -1;
      } else p.y = boden;
      tempo = Math.hypot(p.x - alt.x, p.z - alt.z) / Math.max(dt, 1e-4);
      if (tempo < 0.4) this.seite *= -1;
      if (this.feuer <= 0 && ab > 4 && ab < 26) {
        const o = this.kopf.localToWorld(new THREE.Vector3(0, 0, 0.8)), z = sp.clone().setY(sp.y + 1);
        if (level.sichtlinie(o, z)) {
          this.feuer = 1.9 + Math.random();
          level.feuern(o, z, { tempo: 16, schaden: 8, farbe: CYAN, groesse: 0.16 });
          spiele('feindschuss');
          kiefer = 0.7;
        }
      }
    }
    if (this.zustand !== 'ducken') this.koerper.position.y = 0.62 + Math.abs(Math.sin(this.phase)) * 0.05;
    this.phase += dt * (2 + tempo * 2.4);
    for (const { b, phase } of this.beine) b.rotation.y = Math.sin(this.phase + phase) * (tempo > 0.4 ? 0.5 : 0.05);
    this.kiefer.rotation.x += (kiefer - this.kiefer.rotation.x) * Math.min(1, dt * 12);
    this.koerper.rotation.x = neig;
    g.rotation.y = this.gier;
  }
}

export class Hecht extends Feind {
  constructor(level, ort, optionen = {}) {
    super(level, ort, { leben: 55, radius: 0.9, ...optionen });
    const m = stoffe(), g = this.gruppe;
    this.augeMat.color.set(CYAN);
    this.augeMat.emissive.set(CYAN);
    this.koerper = new THREE.Group();
    g.add(this.koerper);
    const K = this.koerper;
    const kopf = setze(K, platte(0.95, 0.8, 1.7, 21), m.panzer, 0, 0.35, 0.3);
    setze(K, platte(0.7, 0.3, 1.3, 23), m.dunkel, 0, -0.12, 0.5);
    setze(K, platte(0.75, 0.7, 1.4, 25), m.panzer, 0, 0.1, -1);
    setze(K, flosse(1.7, 1.05), m.flosse, 0, 0.62, -0.3);
    for (const s of [-1, 1]) {
      setze(K, flosse(1.1, 0.9), m.flosse, s * 0.42, 0.1, -0.2, 0, 0, -s * 1.25);
      setze(K, new THREE.SphereGeometry(0.11, 10, 8), this.augeMat, s * 0.34, 0.55, 0.9);
      setze(K, new THREE.CylinderGeometry(0.07, 0.09, 0.8, 8), m.dunkel, s * 0.3, 0.12, 1.15, Math.PI / 2);
    }
    this.trefferMeshes.push(kopf);
    this.zustand = 'unten';
    this.t = Math.random();
    this.auf = 0;
    this.schuesse = 0;
    this.gier = 0;
  }

  mittelpunkt(ziel) {
    return this.koerper.getWorldPosition(ziel);
  }

  schaden(menge, punkt, optionen) {
    if (this.auf < 0.35 && menge < 5000) return null;
    return super.schaden(menge, punkt, optionen);
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.t += dt;
    this.blinken(dt);
    const p = this.gruppe.position, sp = spieler.position;
    if (this.zustand === 'unten') {
      this.auf = Math.max(0, this.auf - dt * 1.8);
      if (this.t > 2 && this.auf === 0 && !spieler.tot) {
        // Freie Wasserstelle in Schussweite suchen
        for (let i = 0; i < 14; i++) {
          const w = Math.random() * 6.28, r = 7 + Math.random() * 7, x = sp.x + Math.sin(w) * r, z = sp.z + Math.cos(w) * r;
          if (!level.imWasser(x, z, 1.6)) continue;
          p.set(x, 0, z);
          this.zustand = 'oben';
          this.t = 0;
          this.schuesse = 0;
          level.gischtStoss(v1.set(x, level.wasserHoehe(x, z), z), 18);
          break;
        }
        if (this.zustand === 'unten') this.t = 1.2;
      }
    } else {
      this.auf = Math.min(1, this.auf + dt * 2.6);
      const d = Math.atan2(sp.x - p.x, sp.z - p.z) - this.gier;
      this.gier += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 7);
      if (this.t > 0.9 + this.schuesse * 0.55 && this.schuesse < 4) {
        this.schuesse++;
        const o = this.koerper.localToWorld(new THREE.Vector3(this.schuesse % 2 ? 0.3 : -0.3, 0.2, 1.7)), z = sp.clone().setY(sp.y + 1).addScaledVector(spieler.geschwindigkeit, 0.25);
        if (!spieler.tot && level.sichtlinie(o, z)) {
          level.feuern(o, z, { tempo: 19, schaden: 7, farbe: CYAN, groesse: 0.14 });
          spiele('feindschuss');
        }
      }
      if (this.t > 3.9) {
        this.zustand = 'unten';
        this.t = 0;
        level.gischtStoss(p, 12);
      }
    }
    p.y = level.wasserHoehe(p.x, p.z) - 2.6 + this.auf * 2.75 + Math.sin(this.zeit * 2.2) * 0.1;
    this.koerper.rotation.x = -0.25 * this.auf + Math.sin(this.zeit * 1.7) * 0.05;
    this.gruppe.rotation.y = this.gier;
    this.gruppe.visible = this.auf > 0.02;
  }
}

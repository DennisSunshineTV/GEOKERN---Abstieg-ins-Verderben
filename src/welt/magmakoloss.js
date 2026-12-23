import * as THREE from 'three';
import { spiele } from '../kern/audio.js';
import { BossGrundlage } from './bossGrundlage.js';
import { flamme } from './hitze.js';
import { verdichten, veredeln } from './grafik.js';
import { platte } from './kristallwaechter.js';

// ---------------------------------------------------------------------------
// Endboss Level 10: MAGMAKOLOSS
// Hitzebeständiger Riese auf vier Gliedmaßen, der sich langsam durch die
// Reaktorkammer schiebt.
//  - Seine Hitzeschutzplatten schlucken fast alles. Jeder Angriff heizt ihn
//    auf; Treffer in den glühenden Schlund beschleunigen das.
//  - Bei 100 % bleibt er stehen und fährt die beiden seitlichen Kühlmodule
//    aus – nur dann sind sie verwundbar.
//  - Ohne Kühlmodule liegt der Schlund dauerhaft frei, und er bricht nach
//    jeder Überhitzung zusammen.
// ---------------------------------------------------------------------------

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const winkel = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const v1 = V(0, 0, 0), v2 = V(0, 0, 0);
const GLUT = 0xff7a20;
const HOEHE = 6.7;

const TIPP = {
  faust: 'Faustschlag: Raus aus dem roten Kreis, dann über die Schockwelle springen!',
  speien: 'Magmawurf: Meide die Kreise – die Lachen brennen noch einige Sekunden nach.',
  flamme: 'Feueratem: Lauf um ihn herum, er dreht sich nur langsam!',
  beben: 'Er richtet sich auf: Zwei Schockwellen kommen – zweimal springen!',
};
const HITZE = { faust: 0.24, speien: 0.3, flamme: 0.34, beben: 0.36 };

export class Magmakoloss extends BossGrundlage {
  constructor(level, arena) {
    super(level, arena, { farbe: GLUT, beinMass: [1, 1] });
    this.name = 'MAGMAKOLOSS';
    const f = (this.faktor = level.spiel.schwierigkeit.feindLeben);
    this.modulMax = 420 * f;
    this.kernMax = this.kernLeben = 1150 * f;
    this.lebenMax = this.leben = this.modulMax * 2 + this.kernMax;
    this.radius = 4;
    this.aktiv = this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = this.zeit = this.ausgefuehrt = this.gier = this.hitze = 0;
    this.auf = this.rot = 0; // Module ausgefahren, Panzer durchgeglüht
    this.gezeigt = new Set();
    this.trefferMeshes = [];
    this.wellen = [];
    this.einschlaege = [];
    this.lachen = [];
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const { map, normalMap } = level.M.boden, haut = { map, normalMap }; // Kratzer und Ruß der Station
    this.m = {
      panzer: std({ ...haut, color: 0xb4b2ac, roughness: 0.4, metalness: 0.38, emissive: 0xff3a08, emissiveIntensity: 0 }),
      hell: std({ ...haut, color: 0xd2d0c8, roughness: 0.42, metalness: 0.32, emissive: 0xff3a08, emissiveIntensity: 0 }),
      dunkel: std({ color: 0x25211e, roughness: 0.42, metalness: 0.85 }),
      metall: std({ color: 0x6b635b, roughness: 0.3, metalness: 0.95 }),
      glut: std({ color: 0x50280c, emissive: 0xffa030, emissiveIntensity: 1.5 }),
      kern: std({ color: 0x60300c, emissive: 0xff9420, emissiveIntensity: 1.5 }),
    };
    // Die Textur ist dunkel, die Platten sollen hell bleiben
    this.m.panzer.color.setRGB(1.75, 1.7, 1.6);
    this.m.hell.color.setRGB(2.3, 2.25, 2.12);
    for (const m of [this.m.panzer, this.m.hell]) m.userData.detail = [0.5, 0.3, 0.7, 0.4];
    this.module = [-1, 1].map((s) => ({ s, leben: this.modulMax, weg: false, mat: this.m.glut.clone() }));
    this.ort = V(arena.x, this.y0, arena.z - 10);
    this.wurzel = new THREE.Group();
    this.wurzel.userData.dynamisch = true;
    level.szene.add(this.wurzel);
    this.bauen();
    verdichten(this.wurzel, this);
    veredeln(this.wurzel);
    this.verdichtet = true;
    this.marker = this.zusatz(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), 0xff4020);
    this.atem = flamme();
    this.atem.visible = false;
    level.szene.add(this.atem);
    this.licht = new THREE.PointLight(GLUT, 0, 26, 1.5);
    this.wurzel.add(this.licht);
    this.kreis = { x: this.ort.x, z: this.ort.z, r: 2.7, oben: 99, aus: false };
    level.kreise.push(this.kreis);
    this.rumpf.position.set(this.ort.x, 5, this.ort.z);
    for (const b of this.beine) this.standort(b, b.fuss);
    this.gliederStellen(0);
  }

  // ------------------------------------------------------------- Aufbau
  bauen() {
    const m = this.m, W = this.wurzel, t = (...a) => this.teil(...a);
    let nr = 700;
    const dreh = (o, x = 0, y = 0, z = 0) => {
      o.rotation.set(x, y, z);
      return o;
    };
    const R = (this.rumpf = this.gelenk(W, 0, 0, 0));
    // Rumpf: breite Schultern, schmales Becken, überlappende Schuppenplatten
    t(R, platte(5, 4, 4.4, nr++), m.dunkel, 0, 0.3, 0.2, true);
    t(R, platte(3.2, 2.8, 3.4, nr++), m.dunkel, 0, -1.3, -2, true);
    for (const [b, h, l, x, y, z, rx, ry, rz, hell] of [
      [3.6, 1.1, 2.8, 0, 2.6, 0.5, 0.2, 0, 0, 1], [3.4, 1, 2.6, 0, 2.1, -1.8, -0.35, 0, 0, 0], [2.8, 0.9, 2.2, 0, 0.9, -3.5, -0.85, 0, 0, 1],
      [2.4, 1, 3, -2.2, 2.2, 0.2, 0.05, 0, 0.45, 0], [2.4, 1, 3, 2.2, 2.2, 0.2, 0.05, 0, -0.45, 0],
      [2.3, 2.3, 0.9, -1.5, 0.9, 2.4, 0.1, -0.3, 0.1, 1], [2.3, 2.3, 0.9, 1.5, 0.9, 2.4, 0.1, 0.3, -0.1, 1],
      [1.6, 1.8, 0.8, -1, -0.9, 2, -0.25, -0.2, 0, 0], [1.6, 1.8, 0.8, 1, -0.9, 2, -0.25, 0.2, 0, 0],
      [0.8, 2, 2.4, -1.8, -1.4, -2, 0, 0, 0.1, 1], [0.8, 2, 2.4, 1.8, -1.4, -2, 0, 0, -0.1, 1],
    ]) dreh(t(R, platte(b, h, l, nr++), hell ? m.hell : m.panzer, x, y, z, true), rx, ry, rz);
    // Glutfugen und Hydraulik zwischen den Platten
    for (const s of [-1, 1]) {
      for (const [x, y, z, l, rz] of [[0.35, -0.1, 2.72, 1.1, 0.5], [0.8, -1.7, 2.2, 0.8, 0.3], [2.35, 1.4, 2.5, 0.9, -0.5]]) dreh(t(R, new THREE.BoxGeometry(0.13, l, 0.1), m.glut, s * x, y, z), 0, 0, s * rz);
      for (let i = 0; i < 4; i++) dreh(t(R, new THREE.CylinderGeometry(0.13, 0.13, 2.8, 8), m.metall, s * (0.5 + i * 0.32), -1.5, 1.2 - i * 0.5), 0.35, 0, s * 0.3);
      dreh(t(R, new THREE.TorusGeometry(0.75, 0.14, 8, 18, Math.PI * 1.2), m.metall, s * 1.4, 2.5, 1.9), 0, s * 1.2, 0);
    }
    // Drei Glutbehälter auf dem Rücken (Bild 3)
    this.schlote = [[-2.1, 3.3, -0.6, 0.45], [-1.0, 3.9, -1.1, 0.2], [1.5, 3.8, -0.9, -0.12]].map(([x, y, z, rz]) => {
      const g = this.gelenk(R, x, y, z);
      g.rotation.set(-0.2, 0, rz);
      t(g, new THREE.CylinderGeometry(0.52, 0.52, 1.7, 18), m.glut, 0, 0.4, 0);
      for (const h of [-0.45, 1.3]) t(g, new THREE.CylinderGeometry(0.68, 0.68, 0.32, 18), m.dunkel, 0, h, 0);
      t(g, new THREE.CylinderGeometry(0.4, 0.6, 0.25, 18), m.metall, 0, 1.56, 0);
      for (let k = 0; k < 6; k++) t(g, new THREE.BoxGeometry(0.09, 1.7, 0.09), m.dunkel, Math.sin(k * 1.047) * 0.58, 0.4, Math.cos(k * 1.047) * 0.58);
      for (const h of [0.05, 0.75]) dreh(t(g, new THREE.TorusGeometry(0.57, 0.05, 6, 22), m.dunkel, 0, h, 0), Math.PI / 2);
      return g;
    });
    // Tief sitzender Kopf mit Glutschlund
    const K = (this.kopf = this.gelenk(R, 0, 1.5, 2.9));
    t(K, platte(1.7, 1.2, 1.7, nr++), m.panzer, 0, 0.55, 0.1, true);
    dreh(t(K, platte(1.5, 0.5, 1.5, nr++), m.hell, 0, 1, 0.35, true), 0.25);
    for (const s of [-1, 1]) {
      dreh(t(K, new THREE.BoxGeometry(0.5, 0.13, 0.12), m.glut, s * 0.42, 0.62, 1.03), 0, 0, s * 0.35);
      dreh(t(K, platte(0.5, 1.5, 1.2, nr++), m.hell, s * 0.85, -0.25, 0.35, true), 0, 0, s * 0.18);
    }
    this.schlund = t(K, new THREE.BoxGeometry(1.15, 1.15, 0.6), m.kern, 0, -0.35, 0.6, true);
    this.schlund.userData.kern = true;
    for (let i = -2; i <= 2; i++) dreh(t(K, new THREE.ConeGeometry(0.1, 0.95, 5), m.dunkel, i * 0.24, -0.25 - Math.abs(i) * 0.05, 0.98), Math.PI);
    this.kiefer = this.gelenk(K, 0, -0.75, 0.1);
    t(this.kiefer, platte(1.3, 0.5, 1.6, nr++), m.panzer, 0, -0.25, 0.4, true);
    for (let i = -2; i <= 2; i++) t(this.kiefer, new THREE.ConeGeometry(0.09, 0.5, 5), m.dunkel, i * 0.22, 0.12, 1);
    // Seitliche Kühlmodule unter Panzerklappen
    for (const [i, d] of this.module.entries()) {
      const g = (d.gelenk = this.gelenk(R, d.s * 2, -0.2, -1.1)), s = d.s;
      dreh(t(g, new THREE.CylinderGeometry(0.55, 0.55, 1.6, 14), m.dunkel, -s * 0.3, 0, 0), 0, 0, Math.PI / 2);
      const e = (d.einsatz = this.gelenk(g, 0, 0, 0));
      for (const z of [-0.72, 0.72]) {
        const c = t(e, new THREE.CylinderGeometry(0.6, 0.6, 2.3, 20), d.mat, s * 0.55, 0, z, true);
        c.userData.modul = i;
        for (const y of [-1.2, -0.4, 0.4, 1.2]) t(e, new THREE.CylinderGeometry(0.68, 0.68, 0.14, 20), m.dunkel, s * 0.55, y, z);
      }
      const halter = t(e, new THREE.BoxGeometry(0.5, 2.7, 2.8), m.metall, s * 0.05, 0, 0, true);
      halter.userData.modul = i;
      t(e, new THREE.CylinderGeometry(0.22, 0.3, 0.8, 10), m.metall, s * 0.55, 1.6, 0);
      d.klappen = [-1, 1].map((k) => {
        const p = this.gelenk(g, s * 0.75, k * 1.5, 0);
        const q = t(p, platte(0.5, 1.75, 3.5, nr++), m.hell, s * 0.45, -k * 0.75, 0, true);
        q.userData.klappe = true;
        p.userData.k = k;
        return p;
      });
    }
    // Gliedmaßen: gewaltige Arme, kürzere Hinterbeine
    this.beine = [];
    for (const vorn of [1, 0]) for (const s of [-1, 1]) {
      const [o, u] = vorn ? [4.5, 4.7] : [3.1, 3.3], k = vorn ? 1 : 0.78;
      const b = { s, vorn, o, u, knoechel: vorn ? 1 : 0.8, huefte: vorn ? V(s * 3.2, 1.4, 0.9) : V(s * 1.6, -1.9, -2.3), stand: vorn ? V(s * 5.4, 0, 3.6) : V(s * 3.3, 0, -3.4), fuss: V(0, 0, 0), von: V(0, 0, 0), nach: V(0, 0, 0), t: 1, dauer: 1, hub: 0 };
      b.gelenk = this.gelenk(W, 0, 0, 0);
      t(b.gelenk, new THREE.SphereGeometry(1.15 * k, 18, 14), m.dunkel);
      if (vorn) {
        dreh(t(b.gelenk, platte(3, 1.5, 3.1, nr++), m.hell, s * 0.5, 0.85, 0, true), 0, 0, -s * 0.35);
        dreh(t(b.gelenk, platte(2.6, 1.2, 2.8, nr++), m.panzer, s * 1.05, 0.1, 0, true), 0, 0, -s * 0.8);
      }
      b.oben = this.gelenk(W, 0, 0, 0);
      dreh(t(b.oben, new THREE.CylinderGeometry(0.7 * k, 0.75 * k, o, 14), m.dunkel, 0, 0, o / 2), Math.PI / 2);
      for (const [f, l] of vorn ? [[0.42, 1.9], [0.78, 1.7]] : [[0.4, 2.2]]) dreh(t(b.oben, platte(2.1 * k, 1.9 * k, l, nr++), f < 0.5 ? m.panzer : m.hell, 0, 0.25, o * f, true), 0.08);
      b.knie = this.gelenk(W, 0, 0, 0);
      t(b.knie, new THREE.SphereGeometry(0.95 * k, 16, 12), m.dunkel);
      dreh(t(b.knie, new THREE.TorusGeometry(0.75 * k, 0.12, 8, 22), m.glut, 0, 0, 0), 0, Math.PI / 2);
      b.unten = this.gelenk(W, 0, 0, 0);
      dreh(t(b.unten, new THREE.CylinderGeometry(0.55 * k, 0.8 * k, u, 14), m.dunkel, 0, 0, u / 2), Math.PI / 2);
      // Mächtige Unterarmschalen, zum Handgelenk hin breiter
      for (const [f, l, w] of [[0.24, 1.8, 1.9], [0.52, 1.9, 2.35], [0.8, 1.6, 2.6]]) {
        dreh(t(b.unten, platte(w * k, w * 0.9 * k, l * (u / 4.7), nr++), f === 0.52 ? m.hell : m.panzer, 0, 0.12, u * f, true), 0.06);
        if (f < 0.8) t(b.unten, new THREE.CylinderGeometry(0.94 * w * 0.5 * k, 0.94 * w * 0.5 * k, 0.12, 16).rotateX(Math.PI / 2), m.glut, 0, 0.08, u * (f + 0.14));
      }
      b.pfote = this.gelenk(W, 0, 0, 0);
      t(b.pfote, platte(2.1 * k, 1, 1.7 * k, nr++), m.panzer, 0, -0.25 * k, 0, true);
      for (const q of vorn ? [-1.5, -0.5, 0.5, 1.5] : [-1, 0, 1]) {
        const x = q * 0.52 * k;
        t(b.pfote, platte(0.46 * k, 0.6 * k, 1.1 * k, nr++), m.metall, x, -0.35 * k, 1.15 * k, true);
        dreh(t(b.pfote, platte(0.42 * k, 0.55 * k, 1 * k, nr++, 0.3), m.dunkel, x * 1.1, -0.65 * k, 1.85 * k), 0.4);
        t(b.pfote, new THREE.BoxGeometry(0.2 * k, 0.08, 0.3), m.glut, x, -0.03 * k, 1.2 * k);
      }
      if (vorn) dreh(t(b.pfote, platte(0.6, 0.7, 1.3, nr++), m.metall, -s * 1.25, -0.5, 0.5), 0, -s * 0.8, 0);
      this.beine.push(b);
    }
  }

  standort(b, o) {
    const c = Math.cos(this.gier), s = Math.sin(this.gier), p = b.stand;
    return o.set(this.ort.x + p.x * c + p.z * s, this.y0, this.ort.z - p.x * s + p.z * c);
  }

  schreiten(b, ziel, dauer, hub, beiEnde) {
    b.von.copy(b.fuss);
    b.nach.copy(ziel);
    Object.assign(b, { t: 0, dauer, hub, beiEnde });
  }

  // Zwei-Gelenk-Rechnung für alle vier Glieder; sie schreiten nach, sobald der
  // Körper sich weit genug bewegt hat
  gliederStellen(dt) {
    this.rumpf.rotation.y = this.gier;
    this.rumpf.updateMatrixWorld(true);
    const geht = this.beine.filter((b) => b.t < 1).length, c = Math.cos(this.gier), s = Math.sin(this.gier);
    for (const [i, b] of this.beine.entries()) {
      if (b.t < 1) {
        b.t = Math.min(1, b.t + dt / b.dauer);
        const e = b.t * b.t * (3 - 2 * b.t);
        b.fuss.lerpVectors(b.von, b.nach, e);
        b.fuss.y = b.von.y + (b.nach.y - b.von.y) * e + Math.sin(b.t * Math.PI) * b.hub;
        if (b.t === 1) {
          const f = b.beiEnde;
          b.beiEnde = null;
          f?.();
        }
      } else if (!geht && !b.fest && this.zustand !== 'tod' && (this.dran || 0) % 4 === i && this.standort(b, v1).distanceTo(b.fuss) > 1.1) {
        this.schreiten(b, v1.clone(), 0.38, 1.1, () => {
          this.level.spiel.kamera.schuetteln(0.16);
          spiele('boss_schritt');
        });
      }
      const H = v1.copy(b.huefte).applyMatrix4(this.rumpf.matrixWorld), F = v2.copy(b.fuss).setY(b.fuss.y + b.knoechel);
      const r = F.clone().sub(H), d = klemme(r.length(), 1.5, b.o + b.u - 0.05);
      r.normalize();
      F.copy(H).addScaledVector(r, d);
      const a = (b.o * b.o - b.u * b.u + d * d) / (2 * d), h = Math.sqrt(Math.max(0, b.o * b.o - a * a));
      // Ellbogen nach außen hinten, Knie nach außen vorn
      const q = b.s * (b.vorn ? 1 : 0.7), l = b.vorn ? -0.45 : 0.8, auf = V(q * c + l * s, 0.35, -q * s + l * c);
      auf.addScaledVector(r, -auf.dot(r)).normalize();
      const Kn = H.clone().addScaledVector(r, a).addScaledVector(auf, h);
      b.gelenk.position.copy(H);
      b.gelenk.rotation.y = this.gier;
      b.oben.position.copy(H);
      b.oben.lookAt(Kn);
      b.knie.position.copy(Kn);
      b.knie.rotation.y = this.gier;
      b.unten.position.copy(Kn);
      b.unten.lookAt(F);
      b.pfote.position.copy(F);
      b.pfote.rotation.set(b.fuss.y > 0.6 ? 0.5 : 0, this.gier + b.s * (b.vorn ? 0.25 : 0.4), 0, 'YXZ');
    }
    if (!geht) this.dran = ((this.dran || 0) + 1) % 4;
    for (const d of this.module) {
      d.einsatz.position.x = d.s * this.auf * 0.95;
      for (const p of d.klappen) p.rotation.z = d.s * p.userData.k * this.auf * 1.75;
    }
    this.licht.position.copy(this.schlund.getWorldPosition(v1)).add(v2.set(s * 2, 0, c * 2));
    this.kreis.x = this.ort.x;
    this.kreis.z = this.ort.z;
  }

  // ------------------------------------------------------------- Zustand
  get phase2() {
    return this.module.every((d) => d.weg);
  }

  get offen() {
    return (this.zustand === 'ueberhitzt' && this.auf > 0.5) || (this.phase2 && this.aktiv && this.zustand !== 'tod');
  }

  mittelpunkt(ziel) {
    return ziel.copy(this.rumpf.position);
  }

  get statusText() {
    const h = Math.min(100, Math.round(this.hitze * 100)), n = this.module.filter((d) => !d.weg).length;
    if (this.zustand === 'tod') return 'KERNSCHMELZE';
    if (this.zustand === 'ueberhitzt') return n ? `◆ ÜBERHITZT – SEITLICHE KÜHLMODULE ZERSTÖREN (${n}) ◆` : '◆ ZUSAMMENGEBROCHEN – IN DEN SCHLUND FEUERN ◆';
    return n ? `HITZESCHUTZPLATTEN GESCHLOSSEN · HITZE ${h} %` : `KÜHLUNG AUSGEFALLEN – SCHLUND UNGESCHÜTZT · HITZE ${h} %`;
  }

  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || ['tod', 'ruhe', 'erwachen'].includes(this.zustand)) return null;
    const mesh = optionen.mesh, ueber = this.zustand === 'ueberhitzt';
    let i = mesh?.userData.modul;
    if (i === undefined && optionen.flaeche && punkt && ueber) i = this.module.findIndex((d) => !d.weg && d.einsatz.getWorldPosition(v1).distanceTo(punkt) < 3.4);
    if (i >= 0 && !this.module[i].weg && this.auf > 0.4) {
      const d = this.module[i], ab = Math.min(d.leben, menge);
      d.leben -= ab;
      this.leben -= ab;
      d.mat.emissiveIntensity = 6;
      if (d.leben <= 0) this.modulVerlieren(d);
      return 'schwach';
    }
    const kern = !!mesh?.userData.kern;
    if (!this.phase2) {
      // Der Panzer hält; Schlundtreffer heizen ihn nur schneller auf
      if (kern && !ueber) {
        this.hitze += menge * 0.0009;
        this.m.kern.emissiveIntensity = 4;
      }
      if (punkt && Math.random() < 0.25) this.level.spiel.effekte.partikelAusstossen(punkt.clone(), 3, { farbe: 0xffc890, tempo: 4, leben: 0.3, groesse: 0.06 });
      return 'panzer';
    }
    const f = kern ? (ueber ? 1.7 : 1) : optionen.flaeche ? (ueber ? 0.9 : 0.5) : ueber ? 0.5 : 0.16, ab = Math.min(this.kernLeben, menge * f);
    this.kernLeben -= ab;
    this.leben = Math.max(0, this.leben - ab);
    if (kern) this.m.kern.emissiveIntensity = 6;
    if (this.kernLeben <= 0) {
      this.leben = 0;
      this.wechsel('tod');
      this.angriffeLoeschen();
      spiele('boss_tod');
      return 'kill';
    }
    return kern ? 'schwach' : 'panzer';
  }

  // Mit ihm endet auch alles, was er noch in der Luft oder am Boden hat
  angriffeLoeschen() {
    for (const l of [...this.einschlaege, ...this.wellen, ...this.lachen]) this.wegraeumen(l.mesh);
    this.einschlaege = [];
    this.wellen = [];
    this.lachen = [];
  }

  modulVerlieren(d) {
    d.weg = true;
    const o = d.einsatz.getWorldPosition(V(0, 0, 0)), L = this.level, weg = [];
    d.einsatz.traverse((x) => weg.push(x));
    L.trefferObjekte = L.trefferObjekte.filter((x) => !weg.includes(x));
    d.einsatz.visible = false;
    L.spiel.effekte.explosion(o, 0xff8a2a, 2.4);
    L.spiel.kamera.schuetteln(0.8);
    spiele('explosion');
    if (this.phase2) {
      this.wechsel('ueberhitzt');
      this.hitze = 1;
    }
    L.bossModul?.(d, this.phase2);
  }

  aktivieren() {
    if (this.aktiv) return;
    this.aktiv = true;
    this.wechsel('erwachen');
    spiele('boss_erwachen');
  }

  wechsel(z) {
    this.zustand = z;
    this.zustandZeit = this.ausgefuehrt = 0;
    this.marker.visible = false;
    this.schlaeger = null;
    for (const b of this.beine) b.fest = false;
  }

  naechsterAngriff(spieler) {
    const ab = Math.hypot(spieler.position.x - this.ort.x, spieler.position.z - this.ort.z), da = ['speien'];
    if (ab < 14) da.push('faust', 'flamme');
    if (ab < 24) da.push('beben');
    const wahl = da.filter((a) => a !== this.letzter), a = wahl[Math.floor(Math.random() * wahl.length)] || 'speien';
    this.letzter = a;
    this.wechsel(a);
    if (!this.gezeigt.has(a)) {
      this.gezeigt.add(a);
      this.level.hinweis(TIPP[a], 5500);
    }
    spiele(a === 'flamme' ? 'boss_laden' : 'warnung');
  }

  fertig(art) {
    this.hitze += HITZE[art] * (this.phase2 ? 1.25 : 1);
    if (this.hitze < 1) return this.wechsel('gehen');
    this.hitze = 1;
    this.wechsel('ueberhitzt');
    spiele('boss_laden');
    this.level.bossUeberhitzt?.(this.phase2);
  }

  // Brennende Lache, wo ein Magmabrocken aufschlägt
  lacheLegen(o) {
    const mesh = this.zusatz(new THREE.CircleGeometry(2.1, 28).rotateX(-Math.PI / 2), 0xff5a14);
    mesh.visible = true;
    mesh.position.copy(o).setY(this.y0 + 0.06);
    this.lachen.push({ mesh, t: this.phase2 ? 6.5 : 5 });
  }

  // ------------------------------------------------------------- Update
  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit, L = this.level, fx = L.spiel.effekte, sp = spieler.position, a = this.arena, o = this.ort;
    const schnell = this.phase2 ? 1.25 : 1, dx = sp.x - o.x, dz = sp.z - o.z, ab = Math.hypot(dx, dz) || 1, soll = Math.atan2(dx, dz);
    let hoehe = HOEHE + Math.sin(this.zeit * 1.2) * 0.12, neig = 0, wende = 0, auf = 0, maul = 0.1, glut = 1.4, atem = 0;

    switch (this.zustand) {
      case 'ruhe':
        hoehe = 4.6;
        neig = 0.25;
        glut = 0.2;
        break;
      case 'erwachen': {
        const f = klemme((t - 0.5) / 1.4, 0, 1);
        hoehe = 4.6 + f * (HOEHE - 4.6);
        neig = t > 1.9 && t < 3.3 ? -0.3 : 0.25 * (1 - f);
        maul = t > 1.9 && t < 3.3 ? 1 : 0;
        glut = 0.2 + f * 2;
        if (t > 1.9 && t - dt <= 1.9) {
          L.spiel.kamera.schuetteln(1);
          spiele('boss_erwachen');
        }
        if (t > 3.8) this.wechsel('gehen');
        break;
      }
      // ---------- Heranschieben, bis der nächste Angriff passt
      case 'gehen': {
        wende = 0.8;
        if (ab > 10 && Math.abs(winkel(soll - this.gier)) < 0.7) {
          const v = 3 * schnell * dt, n = V(o.x + Math.sin(this.gier) * v, 0, o.z + Math.cos(this.gier) * v), d = Math.hypot(n.x - a.x, n.z - a.z), max = a.r - 11;
          o.set(n.x, this.y0, n.z);
          if (d > max) o.set(a.x + ((n.x - a.x) / d) * max, this.y0, a.z + ((n.z - a.z) / d) * max);
        }
        if (t > 1.7 / schnell && !spieler.tot && !spieler.gewonnen) this.naechsterAngriff(spieler);
        break;
      }
      // ---------- Faust auf die Stelle, an der der Spieler steht
      case 'faust': {
        const n = this.phase2 ? 3 : 2, vor = 0.95 / schnell;
        wende = 0.3;
        if (!this.schlaeger) {
          const quer = dx * Math.cos(this.gier) - dz * Math.sin(this.gier), b = this.beine.find((x) => x.vorn && x.s === (this.ausgefuehrt % 2 ? -1 : 1) * (quer >= 0 ? 1 : -1));
          const r = klemme(ab, 5.5, 11.5), ziel = V(o.x + (dx / ab) * r, this.y0, o.z + (dz / ab) * r);
          Object.assign(this, { schlaeger: b, schlagOrt: ziel, schlagBeginn: t });
          b.fest = true;
          this.schreiten(b, ziel, vor, 6, () => {
            if (this.zustand !== 'faust') return;
            if (Math.hypot(sp.x - ziel.x, sp.z - ziel.z) < 3 && sp.y < this.y0 + 2.4) this.verletzen(spieler, 26, ziel, 8);
            this.schockwelle(13, GLUT, ziel);
          });
        }
        const s = t - this.schlagBeginn;
        this.marker.visible = s < vor;
        this.marker.position.copy(this.schlagOrt).setY(this.y0 + 0.08);
        this.marker.scale.setScalar(3);
        this.marker.material.opacity = 0.4 + Math.abs(Math.sin(s * 16)) * 0.5;
        neig = s < vor ? -0.12 : 0.1;
        if (s > vor + 0.5) {
          this.schlaeger.fest = false;
          this.schlaeger = null;
          if (++this.ausgefuehrt >= n) this.fertig('faust');
        }
        break;
      }
      // ---------- Magmabrocken im Bogen
      case 'speien': {
        const n = this.phase2 ? 9 : 6;
        wende = 0.5;
        neig = -0.22;
        maul = 1;
        glut = 3.5;
        if (t > 0.9 + this.ausgefuehrt * 0.24 && this.ausgefuehrt < n) {
          const i = this.ausgefuehrt++, w = i * 2.4, s = i % 3 === 0 ? 0 : 2 + (i % 3) * 1.8, m = this.schlund.getWorldPosition(V(0, 0, 0));
          fx.blitz(m, GLUT, 18, 0.15, 12);
          fx.partikelAusstossen(m, 12, { farbe: 0xffa040, tempo: 11, leben: 0.6, groesse: 0.2 });
          spiele('boss_schuss');
          this.einschlagPlanen(sp.x + spieler.geschwindigkeit.x * 0.5 + Math.sin(w) * s, sp.z + spieler.geschwindigkeit.z * 0.5 + Math.cos(w) * s, 1.3, (q) => this.lacheLegen(q));
        }
        if (this.ausgefuehrt >= n && t > 1.9 + n * 0.24) this.fertig('speien');
        break;
      }
      // ---------- Feueratem, der dem Spieler träge folgt
      case 'flamme': {
        const laden = 1.15, dauer = 3 * (this.phase2 ? 1.2 : 1);
        maul = 1;
        glut = 2 + Math.min(t, laden) * 3;
        hoehe = 5.6;
        neig = 0.2;
        wende = t < laden ? 0.9 : 0.4; // langsamer, als der Spieler um ihn herumlaufen kann
        if (t < laden && Math.random() < dt * 30) fx.partikelAusstossen(this.schlund.getWorldPosition(V(0, 0, 0)), 3, { farbe: 0xffb050, tempo: 3, leben: 0.4, groesse: 0.12 });
        if (t > laden && t < laden + dauer) {
          atem = 1;
          if (Math.random() < dt * 10) spiele('bohrer');
          this.atemPause = (this.atemPause || 0) - dt;
          const m = this.schlund.getWorldPosition(v1);
          if (this.atemPause <= 0 && ab < 17 && Math.abs(winkel(soll - this.gier)) < 0.24 && L.sichtlinie(V(m.x, 2, m.z), V(sp.x, sp.y + 0.7, sp.z))) {
            this.atemPause = 0.4;
            this.verletzen(spieler, 12, V(o.x, sp.y, o.z));
          }
        }
        if (t > laden + dauer + 0.4) this.fertig('flamme');
        break;
      }
      // ---------- Aufrichten und beide Fäuste in den Boden
      case 'beben': {
        const n = this.phase2 ? 3 : 2, vor = 1.25, takt = 1.15, k = this.ausgefuehrt, s = t - k * takt;
        hoehe = s < vor ? HOEHE + 1.3 * Math.sin(Math.min(1, s / 0.7) * 1.57) : 5.6;
        neig = s < vor ? -0.45 : 0.25;
        maul = 0.7;
        for (const b of this.beine) if (b.vorn) {
          b.fest = true;
          if (b.t >= 1 && !b.gehoben && s < vor - 0.2) {
            b.gehoben = true;
            const z = this.standort(b, V(0, 0, 0));
            this.schreiten(b, z, vor - Math.max(0, s), 6.5, () => (b.gehoben = false));
          }
        }
        if (s >= vor && k < n) {
          this.ausgefuehrt++;
          this.schockwelle(32, GLUT, V(o.x + Math.sin(this.gier) * 3.6, this.y0, o.z + Math.cos(this.gier) * 3.6));
          if (ab < 6.5 && sp.y < this.y0 + 1.6) this.verletzen(spieler, 24, o, 9);
        }
        if (this.ausgefuehrt >= n && t > vor + (n - 1) * takt + 0.8) {
          for (const b of this.beine) b.gehoben = false;
          this.fertig('beben');
        }
        break;
      }
      // ---------- Überhitzt: steht still, Module draußen
      case 'ueberhitzt': {
        const dauer = this.phase2 ? 5 : 7;
        hoehe = this.phase2 ? 4.7 : 5.8;
        neig = this.phase2 ? 0.05 : 0.16;
        auf = t < dauer - 0.5 ? 1 : 0;
        maul = this.phase2 ? 0.9 : 0.4;
        glut = 2.4 + Math.sin(t * 14) * 0.8;
        this.hitze = Math.max(0, 1 - t / dauer);
        if (Math.random() < dt * 22) {
          const g = this.schlote[Math.floor(Math.random() * 3)];
          fx.partikelAusstossen(g.localToWorld(V(0, 1.7, 0)), 3, { farbe: 0xb8a898, tempo: 3, leben: 1.3, groesse: 0.55, schwerkraft: 2 });
        }
        if (t > dauer) {
          this.hitze = 0;
          // Der abgelassene Dampf stößt alles in der Nähe weg
          fx.partikelAusstossen(this.rumpf.position.clone(), 70, { farbe: 0xd8c8b8, tempo: 13, leben: 0.9, groesse: 0.6, schwerkraft: 0 });
          spiele('boss_stampfen');
          if (ab < 7.5) this.verletzen(spieler, 12, o, 9);
          this.wechsel('gehen');
        }
        break;
      }
      case 'tod': {
        const f = klemme(t / 3.6, 0, 1);
        hoehe = HOEHE - f * f * 4.4;
        neig = f * 0.3;
        auf = 1;
        maul = 1;
        glut = Math.random() * 8 * (1 - f * 0.5);
        if (Math.random() < dt * 9) {
          fx.explosion(this.rumpf.localToWorld(V((Math.random() - 0.5) * 6, (Math.random() - 0.3) * 4, (Math.random() - 0.5) * 6)), Math.random() < 0.5 ? GLUT : 0xffb040, 1.2);
          spiele('explosion');
          L.spiel.kamera.schuetteln(0.35);
        }
        if (t > 4) return this.sterben();
        break;
      }
    }

    if (wende && !spieler.tot) this.gier += klemme(winkel(soll - this.gier), -wende * dt, wende * dt);
    const w = Math.min(1, dt * 5), p = this.rumpf.position, lin = Math.min(1, dt * 7);
    p.set(o.x, p.y + (hoehe - p.y) * w, o.z);
    this.rumpf.rotation.x += (neig - this.rumpf.rotation.x) * w;
    this.auf += (auf - this.auf) * lin;
    this.kopf.rotation.y += (klemme(winkel(soll - this.gier), -0.6, 0.6) * (atem ? 0 : 1) - this.kopf.rotation.y) * w;
    this.kiefer.rotation.x += (maul * 0.5 - this.kiefer.rotation.x) * lin;
    this.m.kern.emissiveIntensity += (glut - this.m.kern.emissiveIntensity) * lin;
    // Je heißer, desto stärker glühen Fugen und Platten durch
    this.rot += (this.hitze - this.rot) * Math.min(1, dt * 3);
    this.m.glut.emissiveIntensity = this.aktiv ? 1 + this.rot * 1.8 : 0.3;
    this.m.panzer.emissiveIntensity = this.m.hell.emissiveIntensity = this.rot ** 2 * 0.16;
    for (const d of this.module) d.mat.emissiveIntensity += (1.2 + this.auf * 1.6 - d.mat.emissiveIntensity) * lin;
    this.licht.intensity = this.aktiv ? 5 + glut * 4 : 3;
    if (this.aktiv && Math.random() < dt * (2 + this.rot * 9)) fx.partikelAusstossen(this.schlote[Math.floor(Math.random() * 3)].localToWorld(V(0, 1.7, 0)), 1, { farbe: 0x8a7a6c, tempo: 1.6, leben: 1.5, groesse: 0.5, schwerkraft: 1.6 });
    this.gliederStellen(dt);

    // Feueratem vom Schlund zum Boden
    this.atemKraft = (this.atemKraft || 0) + (atem - (this.atemKraft || 0)) * Math.min(1, dt * 8);
    this.atem.visible = this.atemKraft > 0.02;
    if (this.atem.visible) {
      const m = this.schlund.getWorldPosition(v1);
      this.atem.position.copy(m);
      this.atem.lookAt(o.x + Math.sin(this.gier) * 17, this.y0 + 0.3, o.z + Math.cos(this.gier) * 17);
      this.atem.scale.set(2.7, 2.2, 15.5 * Math.min(1, this.atemKraft * 1.3));
      this.atem.stoff.uniforms.kraft.value = this.atemKraft * 1.25;
    }
    this.lachenAktualisieren(dt, spieler);
    this.wellenAktualisieren(dt, spieler);
    this.einschlaegeAktualisieren(dt, spieler);
  }

  lachenAktualisieren(dt, spieler) {
    this.lachenPause = (this.lachenPause || 0) - dt;
    for (let i = this.lachen.length - 1; i >= 0; i--) {
      const l = this.lachen[i], o = l.mesh.position;
      l.t -= dt;
      l.mesh.material.opacity = Math.min(1, l.t) * (0.6 + Math.sin(this.zeit * 7 + i) * 0.12);
      if (Math.random() < dt * 5) this.level.spiel.effekte.partikelAusstossen(V(o.x + Math.random() * 2 - 1, o.y, o.z + Math.random() * 2 - 1), 1, { farbe: 0xff9a40, tempo: 2, leben: 0.7, groesse: 0.12, schwerkraft: 2 });
      if (this.lachenPause <= 0 && l.t > 0.3 && Math.hypot(spieler.position.x - o.x, spieler.position.z - o.z) < 1.9 && spieler.position.y < o.y + 0.5) {
        this.lachenPause = 0.5;
        this.verletzen(spieler, 7, o);
      }
      if (l.t <= 0) {
        this.wegraeumen(l.mesh);
        this.lachen.splice(i, 1);
      }
    }
  }

  sterben() {
    this.zerstoert = true;
    const o = this.rumpf.position.clone(), L = this.level;
    this.wurzel.visible = this.marker.visible = this.atem.visible = false;
    this.licht.intensity = 0;
    this.kreis.aus = true;
    L.trefferObjekte = L.trefferObjekte.filter((x) => !this.trefferMeshes.includes(x));
    for (const [x, z] of [[0, 0], [4, 2], [-4, 1], [1, -4]]) L.spiel.effekte.explosion(o.clone().add(V(x, 0, z)), GLUT, 3);
    L.spiel.kamera.schuetteln(1);
    spiele('explosion');
    L.bossBesiegt?.();
  }
}

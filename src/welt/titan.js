import * as THREE from 'three';
import { spiele } from '../kern/audio.js';
import { BossGrundlage } from './bossGrundlage.js';
import { Feind } from './feinde.js';
import { verdichten, veredeln } from './grafik.js';
import { platte } from './kristallwaechter.js';
import { dazu } from './requisiten.js';

// ---------------------------------------------------------------------------
// Endboss Level 8: TITAN ALPHA
// Modulare Kampfmaschine auf vier Gliedmaßen über dem Montagesockel.
//  - Solange Reparatureinheiten fliegen, heilt er jeden Schaden sofort.
//  - Danach sind Werfer (links) und Kanone (rechts) einzeln zerstörbar; der
//    Kern in der Brust liegt nur bei geöffneter Blende frei.
//  - Bei 2/3 und 1/3 Kernenergie beginnt eine Montage: Der Kran bringt ein
//    neues Bauteil, neue Reparatureinheiten steigen auf. Werden sie rechtzeitig
//    zerstört, bricht die Montage ab und er stürzt.
// ---------------------------------------------------------------------------

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const winkel = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const GOLD = 0xffa428;
const GRUEN = 0x6aff9a;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const v1 = V(0, 0, 0), v2 = V(0, 0, 0), v3 = V(0, 0, 0);
const OBEN = 7.6, UNTEN = 9.4, KNOECHEL = 1.3;
const HOEHE = 9;
const MONTAGEZEIT = 16;

const TIPP = {
  stampfen: 'Stampfer: Raus aus dem roten Kreis, dann über die Schockwelle springen!',
  lanze: 'Kernlanze: Lauf seitlich weg oder hinter eine Schutzwand – die Blende ist jetzt offen, der Kern verwundbar!',
  raketen: 'Raketen aus dem Werfer: In Bewegung bleiben und die Kreise meiden.',
  salve: 'Schulterkanone: Seitlich ausweichen oder hinter einer Schutzwand Deckung suchen.',
};

const strahlMesh = (farbe) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.userData.dynamisch = true;
  return m;
};

// Schwebt um den Titanen und hält ihn mit einem grünen Strahl instand
export class Reparatureinheit extends Feind {
  constructor(level, titan, w) {
    const a = titan.arena;
    super(level, V(a.x + Math.sin(w) * 15, 7, a.z + Math.cos(w) * 15), { leben: 125, radius: 0.9 });
    const m = titan.m, g = this.gruppe;
    this.holen = () => titan; // als Funktion, damit verdichten() den Titanen nicht durchsucht
    this.w = w;
    this.augeMat.color.set(GRUEN);
    this.augeMat.emissive.set(0x30ff80);
    const rumpf = dazu(g, platte(1.3, 0.8, 1.5, 91), m.hell);
    dazu(g, platte(0.9, 0.5, 1.7, 93), m.dunkel, 0, -0.35, 0);
    const linse = dazu(g, new THREE.SphereGeometry(0.3, 16, 12), this.augeMat, 0, -0.05, 0.75);
    for (const s of [-1, 1]) {
      dazu(g, new THREE.TorusGeometry(0.48, 0.1, 8, 24).rotateX(Math.PI / 2), m.panzer, s * 1.15, 0.15, 0);
      dazu(g, new THREE.CylinderGeometry(0.38, 0.38, 0.05, 20), m.gold, s * 1.15, 0.12, 0, 0, 0, 0, false);
      dazu(g, new THREE.BoxGeometry(0.16, 0.16, 1.1), m.dunkel, s * 0.45, -0.5, 0.8, 0.35);
      dazu(g, new THREE.ConeGeometry(0.1, 0.4, 6), m.gold, s * 0.45, -0.75, 1.4, 1.9);
    }
    this.trefferMeshes.push(rumpf, linse);
    this.strahl = strahlMesh(GRUEN);
    level.szene.add(this.strahl);
    this.hoch = 5 + Math.random() * 2;
  }

  zerstoeren() {
    this.level.szene.remove(this.strahl);
    this.strahl.geometry.dispose();
    this.strahl.material.dispose();
    super.zerstoeren();
    this.holen().einheitVerloren(this);
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.blinken(dt);
    const t = this.holen(), p = this.gruppe.position, a = t.arena;
    this.w += dt * 0.3;
    const r = 14.5 + Math.sin(this.zeit * 0.6) * 2;
    p.lerp(v1.set(a.x + Math.sin(this.w) * r, this.hoch + Math.sin(this.zeit * 1.4) * 0.8, a.z + Math.cos(this.w) * r), Math.min(1, dt * 2));
    const ziel = v2.copy(t.rumpf.position).setY(t.rumpf.position.y + 0.5);
    this.gruppe.lookAt(ziel);
    this.strahl.position.copy(p);
    this.strahl.lookAt(ziel);
    const dick = 0.07 + Math.sin(this.zeit * 11) * 0.025;
    this.strahl.scale.set(dick, dick, p.distanceTo(ziel));
    if (Math.random() < dt * 7) level.spiel.effekte.partikelAusstossen(v3.copy(p).lerp(ziel, 0.7).clone(), 3, { farbe: 0x9affc0, tempo: 3, leben: 0.4, groesse: 0.08, schwerkraft: 0 });
  }
}

export class TitanAlpha extends BossGrundlage {
  constructor(level, arena) {
    super(level, arena, { farbe: GOLD, beinMass: [OBEN, UNTEN] });
    this.name = 'TITAN ALPHA';
    const f = (this.faktor = level.spiel.schwierigkeit.feindLeben);
    this.modulMax = 330 * f;
    this.kernMax = 1700 * f;
    this.kernLeben = this.kernMax;
    this.lebenMax = this.leben = this.modulMax * 2 + this.kernMax;
    this.radius = 5;
    this.aktiv = this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = this.zeit = this.ausgefuehrt = this.gier = 0;
    this.blende = 0; // 0 geschlossen … 1 offen
    this.montagen = 0;
    this.einheiten = [];
    this.gezeigt = new Set();
    this.trefferMeshes = [];
    this.wellen = [];
    this.einschlaege = [];
    this.m = {
      panzer: new THREE.MeshStandardMaterial({ color: 0x666a70, roughness: 0.42, metalness: 0.55 }),
      hell: new THREE.MeshStandardMaterial({ color: 0x8c9197, roughness: 0.44, metalness: 0.45 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x1f1d1b, roughness: 0.42, metalness: 0.85 }),
      metall: new THREE.MeshStandardMaterial({ color: 0x6b655e, roughness: 0.3, metalness: 0.95 }),
      gold: new THREE.MeshStandardMaterial({ color: 0x50300c, emissive: 0xff9a28, emissiveIntensity: 1.3 }),
      kern: new THREE.MeshStandardMaterial({ color: 0x60380c, emissive: 0xffa830, emissiveIntensity: 1 }),
    };
    for (const m of [this.m.panzer, this.m.hell]) m.userData.detail = [0.5, 0.25, 0.65, 0.35];
    this.module = [['Raketenwerfer', 'raketen', -1], ['Schulterkanone', 'salve', 1]].map(([name, angriff, s]) => ({ name, angriff, s, leben: this.modulMax, weg: false, gruppe: null, mat: this.m.gold.clone() }));
    this.wurzel = new THREE.Group();
    this.wurzel.userData.dynamisch = true;
    level.szene.add(this.wurzel);
    this.bauen();
    verdichten(this.wurzel, this);
    veredeln(this.wurzel);
    this.verdichtet = true;
    this.marker = this.zusatz(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), 0xff4020);
    this.strahl = strahlMesh(0xff9a20);
    this.strahlKern = strahlMesh(0xfff0c8);
    this.strahl.visible = this.strahlKern.visible = false;
    level.szene.add(this.strahl, this.strahlKern);
    this.licht = new THREE.PointLight(GOLD, 0, 26, 1.5);
    this.wurzel.add(this.licht);
    this.rumpf.position.set(arena.x, HOEHE, arena.z);
    this.stellen_(0);
  }

  // ------------------------------------------------------------- Aufbau
  bauen() {
    const m = this.m, W = this.wurzel, t = (...a) => this.teil(...a);
    let nr = 120;
    const dreh = (o, x = 0, y = 0, z = 0) => {
      o.rotation.set(x, y, z);
      return o;
    };
    const R = (this.rumpf = this.gelenk(W, 0, 0, 0));
    R.scale.setScalar(1.28);
    // Rumpf: dunkler Kern unter schweren, überlappenden Panzerplatten
    t(R, platte(7, 4.6, 6.4, nr++), m.dunkel, 0, 0.2, -0.4, true);
    t(R, platte(5, 2.2, 5, nr++), m.metall, 0, -2.2, -0.6);
    for (const [b, h, l, x, y, z, rx, ry, rz, hell] of [
      [5.4, 1.2, 3.4, 0, 3.1, 1.5, 0.3, 0, 0, 1], [6.2, 1.1, 3.2, 0, 3.3, -1.1, -0.05, 0, 0, 0], [5.4, 1.1, 2.8, 0, 2.7, -3.3, -0.45, 0, 0, 1],
      [2.5, 1.1, 5, -3.1, 2.4, -0.4, 0, 0, 0.55, 0], [2.5, 1.1, 5, 3.1, 2.4, -0.4, 0, 0, -0.55, 0],
      [1.1, 3.2, 4.4, -3.7, 0.2, -0.6, 0, 0, 0.12, 1], [1.1, 3.2, 4.4, 3.7, 0.2, -0.6, 0, 0, -0.12, 1],
      [4.4, 2.4, 1, 0, 0.6, -4.1, 0.2, 0, 0, 0], [3, 0.8, 1.8, 0, 4.0, 0.4, 0.15, 0, 0, 1],
    ]) dreh(t(R, platte(b, h, l, nr++), hell ? m.hell : m.panzer, x, y, z, true), rx, ry, rz);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      dreh(t(R, new THREE.BoxGeometry(0.12, 0.16, 1), m.gold, s * (1.6 + i * 0.5), 3.95 - i * 0.28, 1.4 - i * 0.9), 0.1, 0, -s * 0.4);
      dreh(t(R, new THREE.CylinderGeometry(0.16, 0.16, 3.4, 10), m.metall, s * (2.4 + (i % 2) * 0.5), -1.8, 1.4 - i * 1.2), 0, 0, s * 0.5);
    }
    // Kopfturm
    const K = (this.kopf = this.gelenk(R, 0, 4.5, 1.7));
    t(K, platte(1.9, 0.9, 1.8, nr++), m.hell, 0, 0.1, 0, true);
    t(K, platte(1.4, 0.4, 1.5, nr++), m.dunkel, 0, -0.35, 0.1);
    t(K, new THREE.BoxGeometry(1.1, 0.16, 0.12), m.gold, 0, 0.02, 0.92);
    for (const s of [-1, 1]) t(K, new THREE.BoxGeometry(0.1, 0.9, 0.1), m.dunkel, s * 0.6, 0.7, -0.4);
    // Kern in der Brust: gestaffelte Ringe wie in Bild 3
    const C = (this.brust = this.gelenk(R, 0, -0.1, 2.7));
    dreh(t(C, new THREE.CylinderGeometry(2.75, 3.1, 1, 28), m.dunkel, 0, 0, 0), Math.PI / 2);
    t(C, new THREE.TorusGeometry(2.72, 0.34, 10, 48), m.metall, 0, 0, 0.5);
    this.ringe = [2.25, 1.75, 1.25].map((r, i) => {
      const g = this.gelenk(C, 0, 0, 0.55 + i * 0.1);
      t(g, new THREE.TorusGeometry(r, i ? 0.09 : 0.17, 8, 48), m.kern);
      for (let k = 0; k < 8 + i * 2; k++) {
        const w = (k / (8 + i * 2)) * Math.PI * 2;
        dreh(t(g, new THREE.BoxGeometry(0.16, 0.32, 0.14), k % 2 ? m.metall : m.kern, Math.sin(w) * (r + 0.22), Math.cos(w) * (r + 0.22), 0), 0, 0, -w);
      }
      return g;
    });
    this.kern = dreh(t(C, new THREE.CylinderGeometry(1.5, 1.5, 0.5, 32), m.kern, 0, 0, 0.68, true), Math.PI / 2);
    this.kern.userData.kern = true;
    t(C, new THREE.SphereGeometry(0.55, 20, 14), m.kern, 0, 0, 0.95);
    for (let i = 0; i < 8; i++) {
      const w = ((i + 0.5) / 8) * Math.PI * 2;
      dreh(t(C, platte(1.7, 1, 0.9, nr++), i % 2 ? m.panzer : m.hell, Math.sin(w) * 3.25, Math.cos(w) * 3.25, 0.35, true), 0, 0, -w);
    }
    this.lamellen = Array.from({ length: 8 }, (_, i) => {
      const g = this.gelenk(C, 0, 0, 1.25 + (i % 2) * 0.07);
      g.rotation.z = (i / 8) * Math.PI * 2;
      const form = new THREE.Shape([new THREE.Vector2(0, -0.05), new THREE.Vector2(0.78, 1.72), new THREE.Vector2(0, 1.95), new THREE.Vector2(-0.78, 1.72)]);
      const o = t(g, new THREE.ExtrudeGeometry(form, { depth: 0.14, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 }), i % 2 ? m.panzer : m.hell, 0, 0, 0, true);
      return o;
    });
    // Schultermodule
    for (const [i, d] of this.module.entries()) {
      const g = (d.gruppe = this.gelenk(R, d.s * 3.9, 3.9, 0.3));
      const treff = (geo, mat, x, y, z) => {
        const o = t(g, geo, mat, x, y, z, true);
        o.userData.modul = i;
        return o;
      };
      t(g, new THREE.CylinderGeometry(0.7, 0.9, 1, 14), m.dunkel, 0, -0.5, 0);
      if (i === 0) {
        treff(platte(2.3, 1.9, 2.5, nr++), m.hell, 0, 0.7, -0.2);
        for (let k = 0; k < 6; k++) {
          const x = ((k % 3) - 1) * 0.62, y = 0.4 + (k > 2 ? 0.65 : 0);
          dreh(t(g, new THREE.CylinderGeometry(0.26, 0.26, 0.7, 14), m.dunkel, x, y, 1.05), Math.PI / 2);
          dreh(treff(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 12), d.mat, x, y, 1.42), Math.PI / 2);
        }
      } else {
        treff(platte(1.7, 1.6, 2.6, nr++), m.hell, 0, 0.6, -0.4);
        dreh(treff(new THREE.CylinderGeometry(0.75, 0.75, 0.5, 20), d.mat, 0, 0.6, 1), Math.PI / 2);
        for (let k = 0; k < 5; k++) dreh(t(g, new THREE.CylinderGeometry(0.13, 0.13, 2.8, 10), m.metall, Math.sin(k * 1.257) * 0.36, 0.6 + Math.cos(k * 1.257) * 0.36, 2.2), Math.PI / 2);
        dreh(t(g, new THREE.TorusGeometry(0.5, 0.1, 8, 20), m.dunkel, 0, 0.6, 3.2));
      }
      for (const s of [-1, 1]) treff(new THREE.BoxGeometry(0.12, 0.8, 1.3), d.mat, s * (i ? 0.92 : 1.2), 0.6, -0.4);
    }
    // Gliedmaßen: vorn schwere Arme, hinten kürzere Stützen
    this.beine = [];
    for (const vorn of [1, 0]) for (const s of [-1, 1]) {
      const k = vorn ? 1 : 0.8, b = { s, vorn, huefte: V(s * (vorn ? 4 : 3.3), vorn ? 0.9 : 0.4, vorn ? 0.6 : -3), stand: V(s * (vorn ? 10.8 : 8.8), 0, vorn ? 4.8 : -7.6), fuss: V(0, 0, 0), t: 1, von: V(0, 0, 0), nach: V(0, 0, 0), hub: 0 };
      b.gelenk = this.gelenk(W, 0, 0, 0);
      dreh(t(b.gelenk, new THREE.SphereGeometry(1.35 * k, 18, 14), m.dunkel));
      b.oben = this.gelenk(W, 0, 0, 0);
      dreh(t(b.oben, new THREE.CylinderGeometry(0.85 * k, 0.95 * k, OBEN, 14), m.dunkel, 0, 0, OBEN / 2), Math.PI / 2);
      for (const [z, l, g] of [[1.7, 3.3, 1], [4, 3.4, 1.14], [6.2, 3, 1.28]]) t(b.oben, platte(2.7 * k * g, 1.6 * k * g, l, nr++), z === 4 ? m.panzer : m.hell, 0, 0.55 * k, z, true);
      for (const q of [-1, 1]) {
        t(b.oben, platte(0.6 * k, 1.8 * k, 4.6, nr++), m.panzer, q * 1.25 * k, -0.2, 3.7);
        t(b.oben, new THREE.BoxGeometry(0.1, 0.24, 1.6), m.gold, q * 1.58 * k, 0.1, 4);
      }
      b.knie = this.gelenk(W, 0, 0, 0);
      t(b.knie, new THREE.SphereGeometry(1.25 * k, 18, 14), m.dunkel);
      t(b.knie, platte(2.9 * k, 1.9 * k, 2.6 * k, nr++), m.hell, 0, 0.95 * k, 0, true);
      b.unten = this.gelenk(W, 0, 0, 0);
      dreh(t(b.unten, new THREE.CylinderGeometry(0.62 * k, 0.9 * k, UNTEN, 14), m.dunkel, 0, 0, UNTEN / 2), Math.PI / 2);
      for (const [z, l, g] of [[1.7, 3.9, 1.32], [4.8, 3.8, 1.08], [7.3, 3, 0.82]]) {
        // Platten leicht schräg gestellt, damit sie wie Schuppen übereinandergreifen
      dreh(t(b.unten, platte(2.5 * k * g, 1.5 * k * g, l, nr++), z === 4.8 ? m.panzer : m.hell, 0, 0.5 * k, z, true), 0.1);
        for (const q of [-0.3, 0, 0.3]) dreh(t(b.unten, new THREE.BoxGeometry(0.9 * k, 0.12, 0.14), m.gold, 0, 0.5 * k + 0.86 * k * g, z + q), 0, 0, 0);
      }
      b.pfote = this.gelenk(W, 0, 0, 0);
      t(b.pfote, platte(2.6 * k, 1.3, 2.8 * k, nr++), m.panzer, 0, -0.55, 0, true);
      for (const q of [-1, 0, 1]) dreh(t(b.pfote, platte(0.8 * k, 0.75, 1.5 * k, nr++, 0.1), m.hell, q * 0.95 * k, -0.95, 1.5 * k), 0, q * 0.3, 0);
      t(b.pfote, new THREE.BoxGeometry(1.4 * k, 0.16, 0.1), m.gold, 0, -0.35, 1.42 * k);
      this.beine.push(b);
      this.standort(b, b.fuss);
    }
  }

  standort(b, o) {
    const c = Math.cos(this.gier), s = Math.sin(this.gier), p = b.stand;
    return o.set(this.arena.x + p.x * c + p.z * s, this.y0, this.arena.z - p.x * s + p.z * c);
  }

  // Beine schreiten nach, wenn sich der Rumpf dreht; Knie immer nach oben außen
  stellen_(dt) {
    this.rumpf.rotation.y = this.gier;
    this.rumpf.updateMatrixWorld(true);
    const laeuft = this.beine.some((b) => b.t < 1);
    this.beine.forEach((b, i) => {
      if (b.t < 1) {
        b.t = Math.min(1, b.t + dt / b.dauer);
        const e = b.t * b.t * (3 - 2 * b.t);
        b.fuss.lerpVectors(b.von, b.nach, e);
        b.fuss.y = this.y0 + (b.nach.y - this.y0) * e + Math.sin(b.t * Math.PI) * b.hub;
        if (b.t === 1) {
          b.beiEnde?.();
          b.beiEnde = null;
        }
      } else if (!laeuft && !b.fest && this.zustand !== 'tod' && this.standort(b, v1).distanceTo(b.fuss) > 2.4 && (this.dran || 0) % 4 === i) this.schreiten(b, v1.clone(), 0.42, 1.8, () => {
        this.level.spiel.kamera.schuetteln(0.14);
        spiele('boss_schritt');
      });
      const H = v1.copy(b.huefte).applyMatrix4(this.rumpf.matrixWorld), F = v2.copy(b.fuss).setY(b.fuss.y + KNOECHEL);
      const r = F.clone().sub(H), d = klemme(r.length(), 3, OBEN + UNTEN - 0.05);
      r.normalize();
      const a = (OBEN * OBEN - UNTEN * UNTEN + d * d) / (2 * d), h = Math.sqrt(Math.max(0, OBEN * OBEN - a * a));
      const auf = V(H.x - this.arena.x, 0, H.z - this.arena.z).normalize().multiplyScalar(0.3).setY(1);
      auf.addScaledVector(r, -auf.dot(r)).normalize();
      const Kn = H.clone().addScaledVector(r, a).addScaledVector(auf, h);
      b.gelenk.position.copy(H);
      b.oben.position.copy(H);
      b.oben.lookAt(Kn);
      b.knie.position.copy(Kn);
      b.knie.rotation.y = Math.atan2(F.x - H.x, F.z - H.z);
      b.unten.position.copy(Kn);
      b.unten.lookAt(F);
      b.pfote.position.copy(F);
      b.pfote.rotation.y = Math.atan2(F.x - this.arena.x, F.z - this.arena.z);
    });
    if (!laeuft) this.dran = ((this.dran || 0) + 1) % 4;
    this.lamellen.forEach((o, i) => o.position.set(0, this.blende * 2.1, -this.blende * (0.5 + (i % 2) * 0.1)));
    this.ringe.forEach((g, i) => (g.rotation.z += dt * (i % 2 ? -0.8 : 0.6) * (1 + this.blende * 3)));
    this.licht.position.copy(this.brust.getWorldPosition(v1)).add(v2.set(Math.sin(this.gier) * 3, -1, Math.cos(this.gier) * 3));
  }

  schreiten(b, ziel, dauer, hub, beiEnde) {
    b.von.copy(b.fuss);
    b.nach.copy(ziel);
    Object.assign(b, { t: 0, dauer, hub, beiEnde });
  }

  // ------------------------------------------------------------- Zustand
  get offen() {
    return ['ueberhitzt', 'zusammenbruch', 'lanze'].includes(this.zustand) && this.blende > 0.5 && !this.einheiten.length;
  }

  get phase2() {
    return this.kernLeben < this.kernMax * 0.5;
  }

  mittelpunkt(ziel) {
    return this.brust.getWorldPosition(ziel);
  }

  get statusText() {
    const n = this.einheiten.length;
    switch (this.zustand) {
      case 'tod': return 'STRUKTURVERSAGEN';
      case 'montage': return `▲ MONTAGE ${Math.floor(klemme(this.zustandZeit / MONTAGEZEIT, 0, 1) * 100)} % – REPARATUREINHEITEN ZERSTÖREN (${n})`;
      case 'zusammenbruch': return '◆ ZUSAMMENGEBROCHEN – AUF DEN KERN FEUERN ◆';
      case 'ueberhitzt': return n ? `REPARATUREINHEITEN HEILEN IHN (${n})` : '◆ KERN ÜBERHITZT – BLENDE OFFEN ◆';
      default: {
        if (n) return `UNVERWUNDBAR – REPARATUREINHEITEN: ${n}`;
        const k = this.module.filter((d) => !d.weg).length;
        return k ? `SCHULTERMODULE: ${k} · KERN NUR BEI OFFENER BLENDE` : 'MODULE ZERSTÖRT – KERN ANGREIFEN';
      }
    }
  }

  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || ['tod', 'ruhe', 'erwachen'].includes(this.zustand)) return null;
    if (this.einheiten.length) {
      if (punkt && Math.random() < 0.3) this.level.spiel.effekte.partikelAusstossen(punkt.clone(), 3, { farbe: 0x8affb0, tempo: 3, leben: 0.3, groesse: 0.07 });
      return 'panzer';
    }
    let i = optionen.mesh?.userData.modul;
    if (i === undefined && optionen.flaeche && punkt) i = this.module.findIndex((d) => !d.weg && d.gruppe.getWorldPosition(v1).distanceTo(punkt) < 3.2);
    if (i >= 0 && !this.module[i].weg) {
      const d = this.module[i], ab = Math.min(d.leben, menge);
      d.leben -= ab;
      this.leben -= ab;
      d.mat.emissiveIntensity = 5;
      if (d.leben <= 0) this.modulVerlieren(d);
      return 'schwach';
    }
    const amKern = optionen.mesh?.userData.kern && this.blende > 0.4;
    const ab = Math.min(this.kernLeben, menge * (amKern ? 1.6 : optionen.flaeche ? (this.offen ? 0.9 : 0.35) : 0.1));
    this.kernLeben -= ab;
    this.leben = Math.max(0, this.leben - ab);
    if (amKern) this.m.kern.emissiveIntensity = 5;
    if (this.kernLeben <= 0) {
      this.leben = 0;
      this.wechsel('tod');
      spiele('boss_tod');
      return 'kill';
    }
    // Schwelle erreicht: Rückzug in die Montage
    if (this.montagen < 2 && this.kernLeben < this.kernMax * (this.montagen ? 0.33 : 0.66)) this.montageBeginnen();
    return amKern ? 'schwach' : 'panzer';
  }

  modulVerlieren(d) {
    d.weg = true;
    const o = d.gruppe.getWorldPosition(V(0, 0, 0));
    d.gruppe.visible = false;
    this.modulTreffbar(d, false);
    this.level.spiel.effekte.explosion(o, 0xff8a2a, 2);
    this.level.spiel.kamera.schuetteln(0.7);
    spiele('explosion');
    if (this.zustand === d.angriff) this.wechsel('bereit');
    this.level.bossModul?.(d);
  }

  // Ausgeblendete Module dürfen auch keine Schüsse mehr abfangen
  modulTreffbar(d, an) {
    const L = this.level, eigene = this.trefferMeshes.filter((m) => this.module[m.userData.modul] === d);
    L.trefferObjekte = L.trefferObjekte.filter((m) => !eigene.includes(m));
    if (an) L.trefferObjekte.push(...eigene);
  }

  einheitenRufen(n) {
    const w0 = Math.random() * 6;
    for (let i = 0; i < n; i++) {
      const e = new Reparatureinheit(this.level, this, w0 + (i / n) * Math.PI * 2);
      e.alarmiert = true;
      this.einheiten.push(e);
      this.level.feindHinzufuegen(e);
    }
  }

  einheitVerloren(e) {
    this.einheiten = this.einheiten.filter((x) => x !== e);
    if (this.einheiten.length || this.zerstoert || this.zustand === 'tod') return;
    if (this.zustand === 'montage') this.level.montageAbbruch?.(this.mitTeil);
    this.wechsel('zusammenbruch');
    spiele('boss_stampfen');
    this.level.spiel.kamera.schuetteln(0.9);
    this.level.bossUngeschuetzt?.(this.montagen);
  }

  montageBeginnen() {
    this.montagen++;
    this.mitTeil = this.module.find((d) => d.weg) || null;
    this.wechsel('montage');
    this.einheitenRufen(this.montagen + 2);
    spiele('kran');
    this.level.bossMontage?.(this.mitTeil);
  }

  montageFertig() {
    const d = this.mitTeil;
    if (d) {
      d.weg = false;
      d.leben = this.modulMax;
      d.gruppe.visible = true;
      this.modulTreffbar(d, true);
      this.leben += this.modulMax;
    }
    const mehr = Math.min(this.kernMax - this.kernLeben, this.kernMax * 0.1);
    this.kernLeben += mehr;
    this.leben += mehr;
    this.level.montageFertig?.(d);
    for (const e of [...this.einheiten]) {
      this.einheiten = this.einheiten.filter((x) => x !== e);
      e.zerstoert = true;
      this.level.szene.remove(e.gruppe, e.strahl);
      e.strahl.geometry.dispose();
      e.strahl.material.dispose();
      this.level.feindEntfernt(e);
    }
    this.wechsel('bereit');
    spiele('boss_erwachen');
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
    this.strahl.visible = this.strahlKern.visible = false;
    this.marker.visible = false;
    for (const b of this.beine) b.fest = false;
  }

  tipp(id) {
    if (this.gezeigt.has(id)) return;
    this.gezeigt.add(id);
    this.level.hinweis(TIPP[id], 5500);
  }

  naechsterAngriff(spieler) {
    const ab = Math.hypot(spieler.position.x - this.arena.x, spieler.position.z - this.arena.z);
    const da = ['lanze', ...this.module.filter((d) => !d.weg).map((d) => d.angriff)];
    if (ab < 21) da.push('stampfen');
    const wahl = da.filter((a) => a !== this.letzter);
    this.seitLanze = (this.seitLanze || 0) + 1;
    // Spätestens jeder vierte Angriff öffnet die Blende
    const a = this.seitLanze > 3 ? 'lanze' : wahl[Math.floor(Math.random() * wahl.length)] || 'lanze';
    if (a === 'lanze') this.seitLanze = 0;
    this.letzter = a;
    this.wechsel(a);
    this.tipp(a);
    spiele(a === 'lanze' ? 'boss_laden' : 'warnung');
  }

  // ------------------------------------------------------------- Update
  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit, L = this.level, fx = L.spiel.effekte, sp = spieler.position, a = this.arena;
    const schnell = this.phase2 ? 1.2 : 1, soll = Math.atan2(sp.x - a.x, sp.z - a.z);
    let hoehe = HOEHE + Math.sin(this.zeit * 1.1) * 0.18, blende = 0, wende = 0.8, neig = 0, glut = 1;

    switch (this.zustand) {
      case 'ruhe':
        hoehe = 6.4;
        wende = 0;
        neig = 0.12;
        glut = 0.25;
        break;
      case 'erwachen':
        hoehe = 6.4 + klemme((t - 0.6) / 1.6, 0, 1) * (HOEHE - 6.4);
        wende = 0;
        blende = t > 1.8 && t < 3.4 ? 1 : 0;
        if (t > 2 && t - dt <= 2) {
          L.spiel.kamera.schuetteln(1);
          spiele('boss_erwachen');
          this.einheitenRufen(4);
        }
        if (t > 4) this.wechsel('bereit');
        break;
      case 'bereit':
        if (t > 1.1 / schnell && !spieler.tot && !spieler.gewonnen) this.naechsterAngriff(spieler);
        break;
      // ---------- Stampfer mit einer Vordergliedmaße
      case 'stampfen': {
        wende = 0.25;
        const n = this.phase2 ? 2 : 1, vor = 1.0 / schnell;
        if (!this.stampfer) {
          const q = (sp.x - a.x) * Math.cos(this.gier) - (sp.z - a.z) * Math.sin(this.gier);
          this.stampfer = this.beine.find((b) => b.vorn && b.s === (this.ausgefuehrt % 2 ? -1 : 1) * (q >= 0 ? 1 : -1));
          const d = Math.hypot(sp.x - a.x, sp.z - a.z) || 1, r = klemme(d, 9.5, 17.5);
          this.stampfOrt = V(a.x + ((sp.x - a.x) / d) * r, this.y0, a.z + ((sp.z - a.z) / d) * r);
          const b = this.stampfer;
          b.fest = true;
          this.schreiten(b, this.stampfOrt, vor, 6.5, () => {
            const o = this.stampfOrt;
            if (Math.hypot(sp.x - o.x, sp.z - o.z) < 3.3 && sp.y < 2.5) this.verletzen(spieler, 30, o, 8);
            this.schockwelle(15, GOLD, o);
          });
          this.stampfBeginn = t;
        }
        const s = t - this.stampfBeginn;
        this.marker.visible = s < vor;
        this.marker.position.copy(this.stampfOrt).setY(this.y0 + 0.08);
        this.marker.scale.setScalar(3.3);
        this.marker.material.opacity = 0.4 + Math.abs(Math.sin(s * 16)) * 0.5;
        neig = s < vor ? -0.1 : 0.06;
        if (s > vor + 0.55) {
          this.stampfer.fest = false;
          this.stampfer = null;
          if (++this.ausgefuehrt >= n) this.wechsel('bereit');
        }
        break;
      }
      // ---------- Kernlanze: folgt langsam, Schutzwände halten sie auf
      case 'lanze': {
        const laden = 1.3, dauer = 3.4, scharf = t > laden && t < laden + dauer;
        blende = 1;
        glut = 1.4 + Math.min(t, laden) * 1.2;
        wende = t < laden * 0.7 ? 1.2 : 0;
        if (t < laden * 0.7) this.lanzenWinkel = soll;
        else this.lanzenWinkel += klemme(winkel(soll - this.lanzenWinkel), -0.23 * schnell * dt, 0.23 * schnell * dt);
        if (scharf || t >= laden * 0.7) this.gier += klemme(winkel(this.lanzenWinkel - this.gier), -2 * dt, 2 * dt);
        const o = this.kern.getWorldPosition(v1).clone(), w = this.lanzenWinkel, ab = klemme(Math.hypot(sp.x - a.x, sp.z - a.z), 9, 34);
        const ziel = V(a.x + Math.sin(w) * ab, this.y0 + 0.9, a.z + Math.cos(w) * ab), r = ziel.clone().sub(o).normalize();
        if (t < laden + dauer) {
          let weit = o.distanceTo(ziel) + 1.4;
          if (scharf && !L.sichtlinie(o, ziel)) weit = L.sichtweiteBis(o, r, weit);
          for (const [m, d] of [[this.strahl, scharf ? 0.62 : 0.05], [this.strahlKern, scharf ? 0.26 : 0.015]]) {
            m.visible = true;
            m.position.copy(o);
            m.lookAt(v2.copy(o).add(r));
            m.scale.set(d * (1 + Math.sin(t * 50) * 0.08), d, weit);
          }
          const ende = o.clone().addScaledVector(r, weit);
          if (scharf) {
            if (Math.random() < dt * 50) fx.partikelAusstossen(ende.clone(), 5, { farbe: 0xffc060, tempo: 7, leben: 0.4, groesse: 0.12 });
            if (Math.random() < dt * 9) spiele('boss_schuss');
            this.lanzenPause = (this.lanzenPause || 0) - dt;
            const quer = Math.abs(winkel(soll - w)) * Math.hypot(sp.x - a.x, sp.z - a.z);
            if (this.lanzenPause <= 0 && quer < 1.0 && sp.y < 2 && weit > o.distanceTo(ziel)) {
              this.lanzenPause = 0.45;
              this.verletzen(spieler, 10, ziel);
            }
          }
        } else this.wechsel('ueberhitzt');
        break;
      }
      case 'ueberhitzt':
        blende = 1;
        wende = 0.15;
        hoehe = 7.2;
        neig = 0.08;
        glut = 2 + Math.sin(t * 16) * 0.6;
        if (Math.random() < dt * 12) fx.partikelAusstossen(this.kern.getWorldPosition(V(0, 0, 0)), 3, { farbe: 0x8a7a68, tempo: 2.5, leben: 1.2, groesse: 0.5, schwerkraft: 1.5 });
        if (t > (this.einheiten.length ? 1.2 : 3.4)) this.wechsel('bereit');
        break;
      // ---------- Raketen aus dem Werfer
      case 'raketen': {
        const n = this.phase2 ? 9 : 6;
        if (t > 0.6 + this.ausgefuehrt * 0.2 && this.ausgefuehrt < n) {
          const i = this.ausgefuehrt++, o = this.module[0].gruppe.localToWorld(V(((i % 3) - 1) * 0.6, 0.7, 1.6));
          fx.blitz(o, GOLD, 14, 0.15, 10);
          fx.partikelAusstossen(o, 8, { farbe: 0xffc070, tempo: 6, leben: 0.5, groesse: 0.2, schwerkraft: 2 });
          spiele('boss_schuss');
          const w = i * 2.4, s = i === 0 ? 0 : 1.5 + (i % 3) * 2.2;
          this.einschlagPlanen(sp.x + spieler.geschwindigkeit.x * 0.5 + Math.sin(w) * s, sp.z + spieler.geschwindigkeit.z * 0.5 + Math.cos(w) * s, 1.25);
        }
        if (this.ausgefuehrt >= n && t > 1.6 + n * 0.2) this.wechsel('bereit');
        break;
      }
      // ---------- Schulterkanone
      case 'salve': {
        wende = 1.1;
        const n = this.phase2 ? 20 : 14;
        this.module[1].mat.emissiveIntensity = 2 + Math.sin(t * 40);
        if (t > 0.9 + this.ausgefuehrt * 0.11 && this.ausgefuehrt < n) {
          const i = this.ausgefuehrt++, o = this.module[1].gruppe.localToWorld(V(Math.sin(i * 1.257) * 0.36, 0.6 + Math.cos(i * 1.257) * 0.36, 3.8));
          const z = V(sp.x + (Math.random() - 0.5) * 1.6, sp.y + 1, sp.z + (Math.random() - 0.5) * 1.6);
          if (i % 2) z.addScaledVector(spieler.geschwindigkeit, o.distanceTo(z) / 26);
          L.feuern(o, z, { tempo: 26, schaden: 6, farbe: 0xffb040, groesse: 0.17 });
          spiele('boss_schuss');
        }
        if (this.ausgefuehrt >= n && t > 1.3 + n * 0.11) this.wechsel('bereit');
        break;
      }
      // ---------- Montage neuer Komponenten
      case 'montage':
        hoehe = 7.4;
        wende = 0.1;
        glut = 0.5;
        if (this.ausgefuehrt < Math.floor(t / 3.4) && t > 2) {
          this.ausgefuehrt = Math.floor(t / 3.4);
          for (let i = 0; i < 3; i++) this.einschlagPlanen(sp.x + (Math.random() - 0.5) * 9 * (i ? 1 : 0), sp.z + (Math.random() - 0.5) * 9 * (i ? 1 : 0), 1.4 + i * 0.25);
          spiele('warnung');
        }
        if (Math.random() < dt * 16) fx.partikelAusstossen(this.rumpf.localToWorld(V((Math.random() - 0.5) * 8, 4, (Math.random() - 0.5) * 4)), 4, { farbe: 0xffc870, tempo: 5, leben: 0.6, groesse: 0.08 });
        L.montageBewegen?.(klemme(t / MONTAGEZEIT, 0, 1), this.mitTeil);
        if (t > MONTAGEZEIT) this.montageFertig();
        break;
      case 'zusammenbruch':
        hoehe = 5.6;
        blende = 1;
        wende = 0.9;
        neig = 0.16;
        glut = 2 + Math.random();
        if (Math.random() < dt * 12) fx.partikelAusstossen(this.rumpf.localToWorld(V((Math.random() - 0.5) * 8, 2, 2)), 4, { farbe: 0xffd080, tempo: 6, leben: 0.5, groesse: 0.09 });
        if (t > 5) this.wechsel('bereit');
        break;
      case 'tod': {
        const f = klemme(t / 3.6, 0, 1);
        hoehe = HOEHE - f * f * 5;
        neig = f * 0.35;
        blende = 1;
        wende = 0;
        glut = Math.random() * 7 * (1 - f * 0.5);
        if (Math.random() < dt * 9) {
          fx.explosion(this.rumpf.localToWorld(V((Math.random() - 0.5) * 9, (Math.random() - 0.3) * 5, (Math.random() - 0.5) * 6)), Math.random() < 0.5 ? GOLD : 0xff6a20, 1.2);
          spiele('explosion');
          L.spiel.kamera.schuetteln(0.35);
        }
        if (t > 4) return this.sterben();
        break;
      }
    }

    if (wende) this.gier += klemme(winkel(soll - this.gier), -wende * dt, wende * dt);
    const w = Math.min(1, dt * 5), p = this.rumpf.position;
    p.y += (hoehe - p.y) * w;
    this.rumpf.rotation.x += (neig - this.rumpf.rotation.x) * w;
    this.blende += (blende - this.blende) * Math.min(1, dt * 7);
    this.kopf.rotation.y = klemme(winkel(soll - this.gier), -1.2, 1.2);
    this.m.kern.emissiveIntensity += (glut - this.m.kern.emissiveIntensity) * Math.min(1, dt * 7);
    for (const d of this.module) d.mat.emissiveIntensity += (1.4 - d.mat.emissiveIntensity) * Math.min(1, dt * 6);
    this.licht.intensity = this.aktiv ? 8 + this.blende * 26 * Math.min(2, glut) : 6;
    this.stellen_(dt);
    this.wellenAktualisieren(dt, spieler);
    this.einschlaegeAktualisieren(dt, spieler);
  }

  sterben() {
    this.zerstoert = true;
    const o = this.rumpf.position.clone();
    this.wurzel.visible = this.strahl.visible = this.strahlKern.visible = this.marker.visible = false;
    this.licht.intensity = 0;
    for (const m of this.trefferMeshes) this.level.trefferObjekte = this.level.trefferObjekte.filter((x) => x !== m);
    for (const e of this.einschlaege) this.wegraeumen(e.mesh);
    for (const s of this.wellen) this.wegraeumen(s.mesh);
    this.einschlaege = [];
    this.wellen = [];
    for (const [x, z] of [[0, 0], [5, 2], [-5, 1], [2, -5]]) this.level.spiel.effekte.explosion(o.clone().add(V(x, 0, z)), GOLD, 3);
    this.level.spiel.kamera.schuetteln(1);
    spiele('explosion');
    this.level.bossBesiegt?.();
  }
}

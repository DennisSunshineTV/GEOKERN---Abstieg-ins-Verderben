import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { spiele } from '../kern/audio.js';
import { BossGrundlage } from './bossGrundlage.js';
import { verdichten, veredeln, weltUV } from './grafik.js';
import { kristallGeo, kristallGruppe, kristallMaterial, TUERKIS, VIOLETT } from './kristalle.js';
import { zufallsGenerator } from './texturen.js';

// ---------------------------------------------------------------------------
// Endboss Level 6: KRISTALLWÄCHTER
// Geduckte biomechanische Maschine, deren Panzerung von Kristallen durchwachsen
// ist. Vier Kristallmodule verstärken je einen Angriff und lassen sich in
// beliebiger Reihenfolge zerstören:
//   Rücken   → Splitterfächer   (drei Salven statt einer)
//   Schultern→ Resonanzwellen   (drei Wellen statt einer)
//   Unterarm → Klauensturm      (zweiter Hieb mit Kristallsplittern)
//   Helm     → Kristallsaat     (doppelt so viele Kristalle, die stehen bleiben)
// Beim Aufladen glüht das zugehörige Modul und ist besonders verwundbar.
// Ohne Module liegt das Herz frei. Bei halber Kernenergie zapft er drei
// Nährkristalle an: Erst wenn sie zerstört sind, bricht er zusammen.
// ---------------------------------------------------------------------------

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const HUEFTE = 4.15;

const MODULE = [
  { id: 'ruecken', name: 'Rückenkristalle', angriff: 'faecher', farbe: TUERKIS },
  { id: 'schulter', name: 'Schulterkristalle', angriff: 'wellen', farbe: VIOLETT },
  { id: 'arm', name: 'Armkristall', angriff: 'sturm', farbe: TUERKIS },
  { id: 'kopf', name: 'Helmkristall', angriff: 'saat', farbe: VIOLETT },
];
const ANGRIFF = { faecher: 'SPLITTERFÄCHER', wellen: 'RESONANZWELLEN', sturm: 'KLAUENSTURM', saat: 'KRISTALLSAAT' };
const TIPP = {
  faecher: 'Splitterfächer: Stell dich in eine Lücke zwischen den Splittern – oder rolle hindurch.',
  wellen: 'Resonanzwellen: jede Welle einzeln überspringen!',
  sturm: 'Klauensturm: Er rast geradeaus – seitlich ausweichen und Abstand halten.',
  saat: 'Kristallsaat: Aus den markierten Flächen brechen Kristalle – sofort weg dort!',
};

// Kantig geschliffene Panzerplatte: Quader mit unregelmäßig gebrochenen Ecken
export function platte(b, h, t, saat, spitz = 0) {
  const z = zufallsGenerator(saat * 37 + 5), p = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const k of [-1, 1]) {
    const f = 0.24 + z() * 0.24, eng = y < 0 ? 1 - spitz : 1;
    p.push(
      new THREE.Vector3((x * b * eng * (1 - f)) / 2, (y * h) / 2, (k * t * eng * (0.9 - f * 0.4)) / 2),
      new THREE.Vector3((x * b * eng) / 2, (y * h * (1 - f)) / 2, (k * t * eng * (1 - f)) / 2),
      new THREE.Vector3((x * b * eng * (1 - f * 0.8)) / 2, (y * h * (1 - f * 0.7)) / 2, (k * t * eng) / 2)
    );
  }
  p.push(new THREE.Vector3((z() - 0.5) * b * 0.3, (z() - 0.3) * h * 0.4, t * 0.56));
  return weltUV(new ConvexGeometry(p), 1.6);
}

export class Kristallwaechter extends BossGrundlage {
  constructor(level, arena) {
    super(level, arena, { farbe: VIOLETT, beinMass: [2.15, 2.35] });
    this.name = 'KRISTALLWÄCHTER';
    const f = (this.faktor = level.spiel.schwierigkeit.feindLeben);
    this.modulMax = 270 * f;
    this.kernMax = 1000 * f;
    this.kernLeben = this.kernMax;
    this.lebenMax = this.modulMax * MODULE.length + this.kernMax;
    this.leben = this.lebenMax;
    this.radius = 2.6;
    this.aktiv = this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = this.zeit = this.gier = this.schritt = 0;
    this.letzter = null;
    this.gezeigt = new Set();
    this.trefferMeshes = [];
    this.wellen = [];
    this.einschlaege = [];
    this.saat = [];
    this.naehr = [];
    this.genaehrt = false;
    this.m = {
      panzer: new THREE.MeshStandardMaterial({ color: 0x5a606c, roughness: 0.36, metalness: 0.75 }),
      hell: new THREE.MeshStandardMaterial({ color: 0x82828c, roughness: 0.38, metalness: 0.6 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x1d2027, roughness: 0.45, metalness: 0.85 }),
      gelenk: new THREE.MeshStandardMaterial({ color: 0x3c414c, roughness: 0.32, metalness: 0.9 }),
      auge: new THREE.MeshStandardMaterial({ color: TUERKIS, emissive: TUERKIS, emissiveIntensity: 0.2 }),
      ader: new THREE.MeshStandardMaterial({ color: VIOLETT, emissive: VIOLETT, emissiveIntensity: 0.4 }),
      tuerkis: kristallMaterial(TUERKIS, 0.8),
      violett: kristallMaterial(VIOLETT, 0.9),
      kern: kristallMaterial(0xc25cff, 1),
    };
    for (const m of [this.m.panzer, this.m.hell]) m.userData.detail = [0.6, 0.22, 0.6, 0.35];
    this.module = MODULE.map((d) => ({ ...d, leben: this.modulMax, kaputt: false, mat: kristallMaterial(d.farbe, 1.4), meshes: [] }));
    this.wurzel = new THREE.Group();
    this.wurzel.position.set(arena.x, this.y0, arena.z);
    this.wurzel.scale.setScalar(1.2);
    this.wurzel.userData.dynamisch = true;
    level.szene.add(this.wurzel);
    this.bauen();
    this.kollision = { x: arena.x, z: arena.z, r: 2.8, oben: 99, aus: false };
    level.kreise.push(this.kollision);
    this.marker = this.zusatz(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), 0xff4030);
    this.bahn = this.zusatz(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), 0xff4030);
    this.kernLicht = new THREE.PointLight(0xb050ff, 5, 20, 1.5);
    this.kernLicht.position.set(0, 1.9, 3.2);
    this.torso.add(this.kernLicht);
  }

  bauen() {
    const m = this.m, t = (...a) => this.teil(...a);
    const zyl = (r1, r2, h, n = 12) => new THREE.CylinderGeometry(r1, r2, h, n);
    let nr = 1;
    const dreh = (o, x, y, z) => {
      o.rotation.set(x, y, z);
      return o;
    };
    // Kristall eines Moduls: Trefferfläche und Leuchten in einem
    const modulKristall = (eltern, i, geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const k = dreh(t(eltern, geo, this.module[i].mat, x, y, z, true), rx, ry, rz);
      k.userData.modul = i;
      this.module[i].meshes.push(k);
    };
    const zier = (eltern, farbe, h, r, x, y, z, rx = 0, ry = 0, rz = 0, anzahl = 4) => dreh(t(eltern, kristallGruppe({ hoehe: h, radius: r, anzahl, spreiz: 0.6, saat: nr++ * 13 }), farbe, x, y, z), rx, ry, rz);

    // ---------- Hüfte
    const H = (this.huefte = this.gelenk(this.wurzel, 0, HUEFTE, 0));
    t(H, platte(2.1, 0.95, 1.5, nr++), m.dunkel, 0, 0, 0, true);
    t(H, platte(1.1, 1.9, 0.7, nr++, 0.75), m.hell, 0, -0.75, 0.62);
    for (const s of [-1, 1]) dreh(t(H, platte(0.95, 1.1, 0.8, nr++, 0.3), m.panzer, s * 0.95, -0.1, 0.4), 0, s * 0.35, s * 0.25);

    // ---------- Rumpf
    const T = (this.torso = this.gelenk(H, 0, 0.35, 0));
    for (let i = 0; i < 4; i++) t(T, zyl(0.5 + i * 0.06, 0.46 + i * 0.06, 0.26), m.gelenk, 0, 0.1 + i * 0.3, -0.12);
    for (const s of [-1, 1]) for (const z of [-0.45, 0.35]) dreh(t(T, zyl(0.1, 0.12, 1.5, 8), m.dunkel, s * 0.62, 0.65, z), 0, 0, -s * 0.3);
    t(T, platte(3.3, 1.9, 1.9, nr++, 0.35), m.dunkel, 0, 2.05, 0, true);
    for (const s of [-1, 1]) {
      dreh(t(T, platte(1.75, 1.5, 0.75, nr++, 0.3), m.panzer, s * 1.0, 2.45, 0.85, true), -0.2, s * 0.42, s * 0.3);
      dreh(t(T, platte(1.15, 1.35, 0.6, nr++, 0.5), m.hell, s * 0.72, 1.35, 0.85, true), 0.2, s * 0.5, -s * 0.42);
      dreh(t(T, platte(0.8, 0.9, 0.5, nr++, 0.5), m.panzer, s * 0.6, 0.55, 0.68), 0.25, s * 0.4, -s * 0.3);
      dreh(t(T, platte(1.5, 1.6, 0.8, nr++), m.panzer, s * 0.95, 2.4, -0.9), 0.15, -s * 0.3, s * 0.15);
      dreh(t(T, new THREE.BoxGeometry(0.07, 0.95, 0.06), m.ader, s * 0.52, 1.45, 1.27), 0.1, 0, -s * 0.55);
      dreh(t(T, new THREE.BoxGeometry(0.06, 0.7, 0.06), m.ader, s * 1.2, 1.75, 1.05), 0.1, 0, -s * 0.8);
      zier(T, m.violett, 1.1, 0.2, s * 1.5, 1.7, 0.4, 0.5, 0, -s * 1.2);
    }
    // Herz: großer Kristall in der Brust, von Panzersplittern umfasst
    this.kern = t(T, kristallGeo(0.62, 1.85, zufallsGenerator(7), 6), m.kern, 0, 2.75, 0.92, true);
    this.kern.rotation.x = Math.PI;
    this.kern.scale.z = 0.72;
    this.kern.userData.kern = true;
    this.klappen = [-1, 1].map((s) => {
      const k = this.gelenk(T, s * 0.72, 1.95, 1.15);
      dreh(t(k, platte(0.72, 1.7, 0.26, nr++, 0.5), m.hell, -s * 0.34, 0, 0.1, true), 0, 0, -s * 0.24);
      k.userData.seite = s;
      return k;
    });

    // Rückenfächer (Modul)
    for (const [w, h, r] of [[0, 4.7, 0.56], [0.36, 4.3, 0.52], [-0.36, 4.4, 0.52], [0.74, 3.7, 0.46], [-0.74, 3.8, 0.46]]) {
      modulKristall(T, 0, kristallGeo(r, h, zufallsGenerator(nr++), 6), Math.sin(w) * 0.9, 2.9, -0.7, -0.22, 0, -w);
    }
    zier(T, m.violett, 1.6, 0.26, 0.5, 2.6, -1.3, -0.9, 0, -0.3, 5);
    zier(T, m.violett, 1.6, 0.26, -0.5, 2.6, -1.3, -0.9, 0, 0.3, 5);

    // ---------- Kopf: spitzer Helm mit leuchtenden Sehschlitzen
    const K = (this.kopf = this.gelenk(T, 0, 3.0, 0.95));
    t(K, zyl(0.32, 0.42, 0.6, 10), m.gelenk, 0, -0.1, -0.2);
    t(K, platte(0.95, 1.5, 1.05, nr++, 0.45), m.panzer, 0, 0.55, 0.05, true);
    for (const s of [-1, 1]) {
      dreh(t(K, platte(0.36, 1.7, 0.75, nr++, 0.3), m.hell, s * 0.42, 0.75, 0.1), -0.12, s * 0.3, s * 0.12);
      dreh(t(K, new THREE.BoxGeometry(0.1, 0.72, 0.09), m.auge, s * 0.17, 0.5, 0.62), -0.05, 0, -s * 0.3);
    }
    t(K, platte(0.36, 0.7, 0.4, nr++, 0.7), m.dunkel, 0, -0.12, 0.5);
    modulKristall(K, 3, kristallGeo(0.3, 2.0, zufallsGenerator(nr++), 6), 0, 1.05, -0.1, -0.22);
    for (const s of [-1, 1]) modulKristall(K, 3, kristallGeo(0.2, 1.4, zufallsGenerator(nr++), 5), s * 0.3, 1.0, -0.15, -0.3, 0, -s * 0.35);

    // ---------- Arme mit Kristallklauen
    this.arme = [-1, 1].map((s) => {
      const S = this.gelenk(T, s * 2.05, 2.7, 0.15);
      t(S, new THREE.IcosahedronGeometry(0.62, 1), m.gelenk);
      dreh(t(S, platte(1.6, 1.15, 1.7, nr++), m.panzer, s * 0.35, 0.42, 0, true), 0, 0, -s * 0.35);
      dreh(t(S, platte(1.0, 0.9, 1.2, nr++), m.hell, s * 0.75, -0.1, 0.15), 0, 0, -s * 0.6);
      // Schulterkristall (Modul)
      modulKristall(S, 1, kristallGeo(0.78, 3.7, zufallsGenerator(nr++), 6), s * 0.45, 0.85, 0.3, 0.2, 0, -s * 0.85);
      modulKristall(S, 1, kristallGeo(0.5, 2.5, zufallsGenerator(nr++), 6), s * 0.75, 0.55, 0.45, 0.55, 0, -s * 1.25);
      t(S, zyl(0.3, 0.36, 1.9), m.dunkel, s * 0.1, -1.15, 0);
      dreh(t(S, platte(0.85, 1.35, 0.95, nr++, 0.2), m.panzer, s * 0.22, -1.2, 0.05, true), 0, 0, s * 0.06);
      dreh(t(S, new THREE.BoxGeometry(0.08, 0.8, 0.08), m.ader, s * 0.1, -1.2, 0.52), 0, 0, 0.15);
      zier(S, m.violett, 0.9, 0.17, s * 0.5, -1.2, -0.1, 0, 0, -s * 1.3);

      const E = this.gelenk(S, s * 0.1, -2.35, 0);
      dreh(t(E, zyl(0.42, 0.42, 0.8), m.gelenk), 0, 0, Math.PI / 2);
      t(E, platte(1.1, 1.7, 1.15, nr++, 0.25), m.panzer, 0, -1.0, 0.05, true);
      dreh(t(E, platte(0.7, 1.5, 0.5, nr++, 0.3), m.hell, s * 0.35, -0.85, 0.4), 0, s * 0.3, 0);
      t(E, zyl(0.28, 0.24, 0.9), m.dunkel, 0, -2.0, 0);
      if (s < 0) {
        // Armkristall (Modul) – ragt als Klinge über den Unterarm hinaus
        modulKristall(E, 2, kristallGeo(0.62, 3.5, zufallsGenerator(nr++), 6), -0.6, -1.9, 0.35, 0.16, 0, 0.42);
        modulKristall(E, 2, kristallGeo(0.4, 2.3, zufallsGenerator(nr++), 6), -0.55, -1.6, 0.6, 0.5, 0, 0.75);
      } else {
        zier(E, m.tuerkis, 1.5, 0.26, 0.45, -1.2, 0, 0, 0, -0.75, 5);
      }
      const D = this.gelenk(E, 0, -2.45, 0);
      t(D, platte(0.95, 0.6, 0.85, nr++), m.dunkel, 0, -0.1, 0);
      const finger = [];
      for (const [x, z, w] of [[-0.34, 0.3, 0.25], [0, 0.4, 0], [0.34, 0.3, -0.25], [-s * 0.4, -0.25, 0.9]]) {
        const F = this.gelenk(D, x, -0.35, z);
        F.rotation.set(z > 0 ? -0.45 : 0.5, 0, w * 0.5);
        t(F, platte(0.26, 0.75, 0.28, nr++), m.panzer, 0, -0.3, 0);
        const G = this.gelenk(F, 0, -0.65, 0);
        G.rotation.x = z > 0 ? 0.75 : -0.7;
        const kralle = t(G, kristallGeo(0.13, 1.05, zufallsGenerator(nr++), 5), m.violett, 0, 0.05, 0);
        kralle.rotation.x = Math.PI;
        finger.push(F);
      }
      const muendung = this.gelenk(D, 0, -1.2, 0);
      return { schulter: S, ellbogen: E, hand: D, finger, muendung, seite: s };
    });

    // ---------- Beine: nach unten breiter werdende Panzerpyramiden
    this.beine = [-1, 1].map((s) => {
      const A = this.gelenk(this.wurzel, s * 1.3, 0, 0);
      A.rotation.z = s * 0.13;
      A.scale.set(1.25, 1, 1.2);
      const O = this.gelenk(A, 0, HUEFTE, 0);
      t(O, new THREE.IcosahedronGeometry(0.6, 1), m.gelenk);
      t(O, platte(1.25, 1.9, 1.35, nr++, 0.1), m.panzer, s * 0.12, -0.95, 0.1, true);
      dreh(t(O, platte(0.85, 1.4, 0.5, nr++, 0.3), m.hell, s * 0.1, -0.8, 0.72), -0.08, 0, s * 0.1);
      zier(O, m.violett, 1.2, 0.22, s * 0.6, -0.7, 0.1, 0, 0, -s * 0.9);
      const N = this.gelenk(O, 0, -this.beinMass[0], 0);
      dreh(t(N, zyl(0.5, 0.5, 1.05), m.gelenk), 0, 0, Math.PI / 2);
      t(N, platte(0.9, 0.85, 0.6, nr++), m.hell, 0, 0.05, 0.5);
      const waden = weltUV(new THREE.CylinderGeometry(0.55, 1.15, 2.1, 7, 1).toNonIndexed(), 1.6);
      waden.computeVertexNormals();
      t(N, waden, m.panzer, 0, -1.2, 0, true).rotation.y = 0.3;
      dreh(t(N, platte(1.0, 1.7, 0.45, nr++, -0.3), m.hell, 0, -1.15, 0.78), -0.28, 0, 0);
      zier(N, m.tuerkis, 1.25, 0.24, s * 0.55, -1.75, 0.45, 0.35, 0, -s * 0.35, 5);
      dreh(t(N, new THREE.BoxGeometry(0.08, 1.0, 0.08), m.ader, -s * 0.3, -1.1, 1.0), -0.28, 0, -s * 0.12);
      const F = this.gelenk(N, 0, -this.beinMass[1], 0);
      t(F, platte(2.0, 0.5, 2.2, nr++), m.dunkel, 0, 0.05, 0.1);
      for (const x of [-0.6, 0, 0.6]) dreh(t(F, platte(0.6, 0.45, 1.0, nr++), m.panzer, x, 0, 1.05), 0.12, x * 0.4, 0);
      return { oben: O, knie: N, fuss: F, seite: s };
    });
    verdichten(this.wurzel, this);
    veredeln(this.wurzel);
    this.verdichtet = true;
  }

  // ------------------------------------------------------------- Zustand
  get uebrig() {
    return this.module.filter((x) => !x.kaputt).length;
  }

  get offen() {
    return this.zustand === 'ueberlastet' || this.zustand === 'zusammenbruch';
  }

  verstaerkt(angriff) {
    return this.module.some((x) => !x.kaputt && x.angriff === angriff);
  }

  mittelpunkt(ziel) {
    return this.torso.localToWorld(ziel.set(0, 1.9, 0));
  }

  get statusText() {
    if (this.zustand === 'naehren') return `◆ NÄHRKRISTALLE HEILEN IHN – ZERSTÖREN (${this.naehr.filter((n) => !n.kaputt).length}/3) ◆`;
    if (this.offen) return '◆ HERZ ÜBERLASTET – AUF DIE BRUST SCHIESSEN ◆';
    if (this.zustand === 'gestoert') return `◆ KRISTALLMODUL ZERSTÖRT – NOCH ${this.uebrig} ◆`;
    if (this.zustand === 'tod') return 'RESONANZ BRICHT ZUSAMMEN';
    if (ANGRIFF[this.zustand]) return `${this.verstaerkt(this.zustand) ? '▲ VERSTÄRKT: ' : ''}${ANGRIFF[this.zustand]}`;
    return this.uebrig ? `KRISTALLMODULE: ${this.uebrig} · ${this.module.filter((x) => !x.kaputt).map((x) => x.id.toUpperCase().replace('UE', 'Ü')).join(' · ')}` : 'HERZ FREIGELEGT';
  }

  // ------------------------------------------------------------- Schaden
  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || ['tod', 'erwachen', 'ruhe'].includes(this.zustand)) return null;
    let n = optionen.mesh?.userData.naehr;
    if (n === undefined && optionen.flaeche && punkt) n = this.naehr.findIndex((x) => !x.kaputt && x.ort.distanceTo(punkt) < 3.4);
    if (n !== undefined && n >= 0) return this.naehrSchaden(this.naehr[n], menge);

    let i = optionen.mesh?.userData.modul;
    if (i === undefined && optionen.flaeche && punkt) {
      let best = 2.6;
      this.module.forEach((mod, k) => {
        if (!mod.kaputt) for (const q of mod.meshes) {
          const d = q.getWorldPosition(v1).distanceTo(punkt);
          if (d < best) [best, i] = [d, k];
        }
      });
    }
    if (i !== undefined && !this.module[i].kaputt) {
      const mod = this.module[i], ab = Math.min(mod.leben, menge * (this.zustand === mod.angriff ? 1.5 : 1));
      mod.leben -= ab;
      this.leben -= ab;
      mod.mat.emissiveIntensity = 6;
      if (mod.leben <= 0) this.modulZerstoeren(mod);
      return 'schwach';
    }
    if (this.uebrig || this.zustand === 'naehren') {
      if (punkt && Math.random() < 0.6) this.level.spiel.effekte.partikelAusstossen(punkt, 4, { farbe: 0xc890ff, tempo: 5, leben: 0.25, groesse: 0.06, schwerkraft: 0 });
      return 'panzer';
    }
    const amKern = optionen.mesh?.userData.kern;
    const faktor = amKern ? (this.offen ? 2.3 : 0.9) : optionen.flaeche ? 0.6 : this.offen ? 0.5 : 0.2;
    const ab = Math.min(this.kernLeben, menge * faktor);
    this.kernLeben -= ab;
    this.leben = Math.max(0, this.leben - ab);
    if (amKern) this.m.kern.emissiveIntensity = 7;
    if (!this.genaehrt && this.kernLeben <= this.kernMax * 0.5) {
      // Mindestens etwas Energie bleibt: Die Nährphase wird nie übersprungen
      this.kernLeben = this.leben = Math.max(this.kernLeben, this.kernMax * 0.35);
      this.naehrenBeginnen();
      return 'schwach';
    }
    if (this.kernLeben <= 0) {
      this.leben = 0;
      this.wechsel('tod');
      spiele('boss_tod');
      return 'kill';
    }
    return amKern ? 'schwach' : 'panzer';
  }

  modulZerstoeren(mod) {
    mod.kaputt = true;
    const fx = this.level.spiel.effekte;
    for (const k of mod.meshes) {
      const o = k.getWorldPosition(new THREE.Vector3());
      fx.partikelAusstossen(o, 34, { farbe: mod.farbe, tempo: 11, leben: 1, groesse: 0.16 });
      k.visible = false;
    }
    fx.explosion(mod.meshes[0].getWorldPosition(new THREE.Vector3()), mod.farbe, 2);
    this.level.trefferObjekte = this.level.trefferObjekte.filter((o) => !mod.meshes.includes(o));
    this.level.spiel.kamera.schuetteln(0.8);
    spiele('explosion');
    this.aufraeumen();
    this.wechsel('gestoert');
    this.level.bossModulZerstoert?.(mod, this.uebrig);
  }

  aufraeumen() {
    for (const e of this.einschlaege) this.wegraeumen(e.mesh);
    this.einschlaege = [];
  }

  aktivieren() {
    if (this.aktiv) return;
    this.aktiv = true;
    this.wechsel('erwachen');
    spiele('boss_erwachen');
  }

  wechsel(z) {
    this.zustand = z;
    this.zustandZeit = 0;
    this.ausgefuehrt = 0;
    this.marker.visible = this.bahn.visible = false;
  }

  angriffEnde() {
    this.wechsel(this.uebrig ? 'bereit' : 'ueberlastet');
  }

  angriffWaehlen(abstand) {
    const wert = {
      faecher: 0.7 + klemme((abstand - 6) / 14, 0, 0.5),
      wellen: abstand < 13 ? 1.05 : 0.45,
      sturm: abstand > 11 ? 1.1 : 0.6,
      saat: 0.8,
    };
    let best = null, hoch = -1;
    for (const [a, w] of Object.entries(wert)) {
      const x = w + Math.random() * 0.7 - (a === this.letzter ? 0.9 : 0) + (this.verstaerkt(a) ? 0.15 : 0);
      if (x > hoch) [hoch, best] = [x, a];
    }
    this.letzter = best;
    this.wechsel(best);
    spiele(best === 'faecher' || best === 'saat' ? 'boss_laden' : 'warnung');
    if (!this.gezeigt.has(best)) {
      this.gezeigt.add(best);
      this.level.hinweis(TIPP[best], 4500);
    }
  }

  // ------------------------------------------------------------- Kristallsaat
  saeen(x, z, verzug, bleibt) {
    this.einschlagPlanen(x, z, verzug, (o) => {
      const mat = kristallMaterial(Math.random() < 0.5 ? VIOLETT : TUERKIS, 3);
      const mesh = new THREE.Mesh(kristallGruppe({ hoehe: 3.2, radius: 0.5, anzahl: 7, spreiz: 0.7, saat: Math.floor(Math.random() * 999) }), mat);
      mesh.position.copy(o).setY(o.y - 0.1);
      mesh.scale.setScalar(0.05);
      mesh.castShadow = true;
      mesh.userData.dynamisch = true;
      this.level.szene.add(mesh);
      const kreis = { x: o.x, z: o.z, r: 0.75, oben: 99, aus: !bleibt };
      this.level.kreise.push(kreis);
      this.saat.push({ mesh, kreis, t: 0, dauer: bleibt ? 5 : 0.9 });
    });
  }

  saatAktualisieren(dt) {
    for (let i = this.saat.length - 1; i >= 0; i--) {
      const s = this.saat[i];
      s.t += dt;
      s.mesh.scale.setScalar(klemme(Math.min(s.t * 7, (s.dauer - s.t) * 3), 0.02, 1));
      s.mesh.material.emissiveIntensity = Math.max(1, 3.5 - s.t * 4);
      if (s.t < s.dauer) continue;
      this.saatEntfernen(s);
      this.saat.splice(i, 1);
    }
  }

  saatEntfernen(s) {
    this.level.szene.remove(s.mesh);
    s.mesh.geometry.dispose();
    s.mesh.material.dispose();
    this.level.kreise = this.level.kreise.filter((k) => k !== s.kreis);
  }

  // ------------------------------------------------------------- Nährphase
  naehrenBeginnen() {
    this.genaehrt = true;
    this.aufraeumen();
    this.wechsel('naehren');
    this.saatTakt = 2.5;
    const w0 = this.gier + 0.6;
    this.naehr = [0, 1, 2].map((i) => {
      const w = w0 + (i * Math.PI * 2) / 3, a = this.arena;
      const ort = new THREE.Vector3(a.x + Math.sin(w) * 19, this.y0 + 1.6, a.z + Math.cos(w) * 19);
      const mat = kristallMaterial(TUERKIS, 3);
      const mesh = new THREE.Mesh(kristallGruppe({ hoehe: 4.4, radius: 0.75, anzahl: 8, spreiz: 0.55, saat: 71 + i }), mat);
      mesh.position.copy(ort).setY(this.y0 - 4.5);
      mesh.castShadow = true;
      Object.assign(mesh.userData, { ziel: this, naehr: i, dynamisch: true });
      this.level.szene.add(mesh);
      this.level.trefferObjekte.push(mesh);
      const strahl = this.zusatz(new THREE.CylinderGeometry(0.16, 0.16, 1, 10, 1, true).rotateX(Math.PI / 2), TUERKIS);
      const kreis = { x: ort.x, z: ort.z, r: 1.1, oben: 99, aus: false };
      this.level.kreise.push(kreis);
      return { ort, mesh, mat, strahl, kreis, leben: 150 * this.faktor, kaputt: false };
    });
    this.level.spiel.kamera.schuetteln(0.7);
    spiele('boss_laden');
    this.level.bossNaehrphase?.();
  }

  naehrSchaden(n, menge) {
    if (n.kaputt) return null;
    n.leben -= menge;
    n.mat.emissiveIntensity = 8;
    if (n.leben > 0) return 'schwach';
    this.naehrEntfernen(n);
    this.level.spiel.effekte.explosion(n.ort, TUERKIS, 1.8);
    this.level.spiel.effekte.partikelAusstossen(n.ort, 60, { farbe: TUERKIS, tempo: 11, leben: 1, groesse: 0.15 });
    spiele('explosion');
    if (this.naehr.every((x) => x.kaputt)) {
      this.aufraeumen();
      this.wechsel('zusammenbruch');
      this.level.spiel.kamera.schuetteln(1);
      spiele('boss_stampfen');
      this.level.bossZusammenbruch?.();
    }
    return 'schwach';
  }

  naehrEntfernen(n) {
    n.kaputt = true;
    this.level.szene.remove(n.mesh);
    this.level.trefferObjekte = this.level.trefferObjekte.filter((o) => o !== n.mesh);
    this.level.kreise = this.level.kreise.filter((k) => k !== n.kreis);
    n.mesh.geometry.dispose();
    n.mat.dispose();
    this.wegraeumen(n.strahl);
  }

  naehrAktualisieren(dt) {
    const herz = this.kern.getWorldPosition(v1);
    let zahl = 0;
    for (const n of this.naehr) {
      if (n.kaputt) continue;
      zahl++;
      n.mesh.position.y += (this.y0 - 0.1 - n.mesh.position.y) * Math.min(1, dt * 3);
      n.mat.emissiveIntensity += (2.4 + Math.sin(this.zeit * 8) * 0.6 - n.mat.emissiveIntensity) * Math.min(1, dt * 8);
      n.strahl.visible = this.zustandZeit > 0.9;
      const von = v2.copy(n.ort).setY(this.y0 + 3);
      n.strahl.position.copy(von).lerp(herz, 0.5);
      n.strahl.lookAt(herz);
      n.strahl.scale.set(1 + Math.sin(this.zeit * 21) * 0.3, 1 + Math.sin(this.zeit * 21) * 0.3, von.distanceTo(herz));
      n.strahl.material.opacity = 0.45 + Math.sin(this.zeit * 17) * 0.15;
    }
    if (zahl && this.zustandZeit > 1.2 && this.kernLeben < this.kernMax * 0.75) {
      this.kernLeben += dt * 7 * zahl * this.faktor;
      this.leben = this.kernLeben;
    }
  }

  // ------------------------------------------------------------- Update
  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit, fx = this.level.spiel.effekte, kamera = this.level.spiel.kamera;
    const p = this.wurzel.position, sp = spieler.position, Y = this.y0;
    const schnell = 1 + (4 - this.uebrig) * 0.08 + (this.genaehrt ? 0.12 : 0);
    const abstand = Math.hypot(sp.x - p.x, sp.z - p.z);
    let tempo = 0, hoehe = HUEFTE, neigung = 0.34, daempfung = 7, klappe = this.uebrig ? 0 : 0.6;
    let glut = this.aktiv ? 1.6 : 0.5, griff = 0;
    // [Schulter vor/zurück, Ellbogen, Abspreizen]; negativ = nach vorn
    const arm = [[-0.42, -0.42, 0.3], [-0.42, -0.42, 0.3]];
    let fuss = null, drehT = 0;

    switch (this.zustand) {
      case 'ruhe':
        hoehe = 3.1;
        neigung = 0.75;
        arm[0] = arm[1] = [-0.75, -0.25, 0.25];
        break;
      case 'erwachen':
        hoehe = 3.1 + klemme(t / 1.8, 0, 1) * (HUEFTE - 3.1);
        neigung = 0.75 - klemme(t / 1.8, 0, 1) * 0.95;
        glut = t < 1.5 ? (Math.random() > 0.5 ? 4 : 0.4) : 4;
        if (t > 1.7) arm[0] = arm[1] = [-0.5, -1.0, 1.1];
        if (t > 1.9 && t - dt <= 1.9) {
          kamera.schuetteln(1);
          spiele('boss_stampfen');
          fx.partikelAusstossen(p.clone().setY(Y + 1), 70, { farbe: VIOLETT, tempo: 12, leben: 1.1, groesse: 0.16 });
        }
        if (t > 3.3) this.wechsel('bereit');
        break;
      case 'bereit': {
        const d = this.drehen(dt, spieler, 1.5 * schnell);
        if (abstand > 8.5 && Math.abs(d) < 0.7) tempo = 2.5 * schnell;
        if (t > 1.5 / schnell && !spieler.tot && !spieler.gewonnen) this.angriffWaehlen(abstand);
        break;
      }
      // ---------- Splitterfächer aus dem Rücken
      case 'faecher': {
        this.drehen(dt, spieler, 1.3);
        neigung = t < 0.9 ? 0.34 + t * 0.45 : 0.62;
        arm[0] = arm[1] = [-0.75, -0.25, 0.4];
        hoehe = 3.7;
        const salven = this.verstaerkt('faecher') ? 3 : 1;
        if (t > 0.95 + this.ausgefuehrt * 0.55 && this.ausgefuehrt < salven) {
          const nr = this.ausgefuehrt++;
          const o = this.torso.localToWorld(new THREE.Vector3(0, 4.4, -0.8));
          const w0 = Math.atan2(sp.x - o.x, sp.z - o.z), weit = Math.max(6, Math.hypot(sp.x - o.x, sp.z - o.z));
          for (let i = -4; i <= 4; i++) {
            const w = w0 + (i + (nr % 2) * 0.5) * 0.17;
            this.level.feuern(o.clone(), new THREE.Vector3(o.x + Math.sin(w) * weit, sp.y + 0.9, o.z + Math.cos(w) * weit), { tempo: 19, schaden: 8, farbe: i % 2 ? TUERKIS : 0xc070ff, groesse: 0.2 });
          }
          fx.blitz(o, TUERKIS, 30, 0.25, 16);
          spiele('boss_schuss');
        }
        if (this.ausgefuehrt >= salven && t > 1.5 + salven * 0.55) this.angriffEnde();
        break;
      }
      // ---------- Resonanzwellen
      case 'wellen': {
        this.drehen(dt, spieler, 1);
        const zeiten = this.verstaerkt('wellen') ? [1.0, 1.75, 2.5] : [1.0];
        const naechste = zeiten[this.ausgefuehrt];
        if (naechste !== undefined) {
          const vor = klemme(1 - (naechste - t) / 0.6, 0, 1);
          arm[0] = arm[1] = vor < 0.8 ? [-2.7 * vor, -0.35, 0.35] : [-0.9, -0.15, 0.3];
          neigung = vor < 0.8 ? 0.3 - vor * 0.5 : 0.7;
          daempfung = vor < 0.8 ? 8 : 22;
          if (t >= naechste) {
            this.ausgefuehrt++;
            this.schockwelle(27, this.ausgefuehrt % 2 ? VIOLETT : TUERKIS);
            if (abstand < 4.8 && sp.y < Y + 1.2) this.verletzen(spieler, 22, p, 9);
          }
        } else {
          arm[0] = arm[1] = [-0.9, -0.15, 0.3];
          neigung = 0.66;
          hoehe = 3.6;
          if (t > zeiten[zeiten.length - 1] + 0.9) this.angriffEnde();
        }
        break;
      }
      // ---------- Klauensturm
      case 'sturm': {
        const anlauf = 0.85, hiebe = this.verstaerkt('sturm') ? 2 : 1;
        if (t < anlauf) {
          this.drehen(dt, spieler, 3.2);
          hoehe = 3.2;
          neigung = 0.6;
          arm[0] = [0.9, -0.9, 0.7];
          this.lauf = klemme(abstand - 3.4, 1, 19);
          this.gelaufen = 0;
          this.hiebZeit = -1;
          this.bahn.visible = true;
          this.bahn.position.set(p.x, Y + 0.06, p.z);
          this.bahn.rotation.y = this.gier;
          this.bahn.scale.set(3.6, 1, this.lauf + 4);
          this.bahn.material.opacity = 0.12 + Math.abs(Math.sin(t * 15)) * 0.2;
        } else if (this.gelaufen < this.lauf && this.hiebZeit < 0) {
          this.bahn.visible = false;
          tempo = 17;
          this.gelaufen += tempo * dt;
          neigung = 0.7;
          hoehe = 3.5;
          arm[0] = [0.9, -0.9, 0.7];
          if (abstand < 3.6) this.gelaufen = this.lauf;
        } else {
          if (this.hiebZeit < 0) this.hiebZeit = 0;
          this.hiebZeit += dt;
          const h = this.hiebZeit, nr = Math.min(this.ausgefuehrt, hiebe - 1), a = nr % 2, schlag = 0.28 + nr * 0.62;
          const g = klemme((h - schlag + 0.16) / 0.16, 0, 1);
          arm[a] = [-1.0 - g * 0.5, -0.5 + g * 0.35, 1.05 - g * 1.6];
          drehT = (a ? 1 : -1) * (0.55 - g * 1.1);
          neigung = 0.55;
          daempfung = 20;
          griff = g;
          if (this.ausgefuehrt < hiebe && h > schlag) {
            this.ausgefuehrt++;
            spiele('boss_stampfen');
            kamera.schuetteln(0.5);
            const vorn = v1.set(p.x + Math.sin(this.gier) * 3.8, Y + 1, p.z + Math.cos(this.gier) * 3.8).clone();
            fx.partikelAusstossen(vorn, 34, { farbe: a ? VIOLETT : TUERKIS, tempo: 9, leben: 0.6, groesse: 0.13 });
            const w = Math.abs(Math.atan2(Math.sin(Math.atan2(sp.x - p.x, sp.z - p.z) - this.gier), Math.cos(Math.atan2(sp.x - p.x, sp.z - p.z) - this.gier)));
            if (abstand < 6.2 && w < 1.15 && sp.y < Y + 3) this.verletzen(spieler, 26, p, 10);
            if (hiebe === 2) for (const q of [-0.6, 0, 0.6]) this.saeen(p.x + Math.sin(this.gier + q) * 8.5, p.z + Math.cos(this.gier + q) * 8.5, 0.75 + Math.abs(q) * 0.3, false);
          }
          if (this.ausgefuehrt >= hiebe && h > schlag + 0.85) this.angriffEnde();
        }
        break;
      }
      // ---------- Kristallsaat
      case 'saat': {
        hoehe = 3.0;
        neigung = 0.85;
        arm[0] = arm[1] = [-0.95, -0.1, 0.12];
        const stark = this.verstaerkt('saat'), n = stark ? 9 : 4;
        if (t > 0.7 + this.ausgefuehrt * 0.26 && this.ausgefuehrt < n) {
          const i = this.ausgefuehrt++, r = i % 3 === 0 ? 0 : 3.2;
          this.saeen(sp.x + spieler.geschwindigkeit.x * (i % 2 ? 0.8 : 0) + (Math.random() - 0.5) * r * 2, sp.z + spieler.geschwindigkeit.z * (i % 2 ? 0.8 : 0) + (Math.random() - 0.5) * r * 2, 1.05, stark && r > 0);
          if (i % 3 === 0) spiele('steinschlag');
        }
        if (this.ausgefuehrt >= n && t > 1.7 + n * 0.26) this.angriffEnde();
        break;
      }
      // ---------- Herz liegt offen
      case 'ueberlastet':
        hoehe = 3.55;
        neigung = -0.05;
        klappe = 1;
        glut = 4 + Math.sin(this.zeit * 15) * 1.6;
        arm[0] = arm[1] = [0.25, -0.3, 0.55];
        this.drehen(dt, spieler, 0.8);
        if (t > 2.8) this.wechsel('bereit');
        break;
      case 'zusammenbruch':
        hoehe = 2.7;
        neigung = 0.12;
        klappe = 1;
        glut = 5 + Math.sin(this.zeit * 20) * 2.5;
        arm[0] = arm[1] = [0.1, -0.1, 0.45];
        this.drehen(dt, spieler, 0.5);
        if (Math.random() < dt * 18) fx.partikelAusstossen(this.mittelpunkt(v1).add(v2.set((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 2)), 4, { farbe: 0xd8a0ff, tempo: 6, leben: 0.5, groesse: 0.1 });
        if (t > 5) this.wechsel('bereit');
        break;
      case 'naehren':
        hoehe = 3.3;
        neigung = -0.18;
        klappe = 0;
        glut = 4;
        arm[0] = arm[1] = [-0.3, -0.7, 1.35];
        this.drehen(dt, spieler, 0.7);
        this.saatTakt -= dt;
        if (this.saatTakt <= 0 && !spieler.tot) {
          this.saatTakt = 1.9;
          this.saeen(sp.x + spieler.geschwindigkeit.x * 0.7, sp.z + spieler.geschwindigkeit.z * 0.7, 1.1, false);
        }
        break;
      case 'gestoert':
        hoehe = 3.1;
        neigung = 0.8;
        glut = Math.random() * 3;
        arm[0] = [-1.2, -0.4, 0.3];
        arm[1] = [-0.1, -0.2, 0.5];
        if (Math.random() < dt * 16) fx.partikelAusstossen(this.mittelpunkt(v1).add(v2.set((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 2)), 5, { farbe: 0xc890ff, tempo: 6, leben: 0.4, groesse: 0.09 });
        if (t > 2.4) this.wechsel(this.uebrig ? 'bereit' : 'ueberlastet');
        break;
      case 'tod': {
        const a = klemme(t / 2.4, 0, 1);
        hoehe = HUEFTE - a * a * 2.5;
        neigung = 0.2 + a * 0.95;
        klappe = 1;
        glut = Math.max(0, Math.random() * 7 * (1 - t / 4));
        arm[0] = arm[1] = [-0.9 * a, -0.3, 0.5];
        daempfung = 5;
        if (Math.random() < dt * 8 && t < 3.8) {
          fx.explosion(this.mittelpunkt(new THREE.Vector3()).add(v2.set((Math.random() - 0.5) * 4, Math.random() * 3 - 1, (Math.random() - 0.5) * 4)), Math.random() < 0.5 ? TUERKIS : VIOLETT, 0.9);
          spiele('explosion');
          kamera.schuetteln(0.3);
        }
        if (t > 4) return this.sterben();
        break;
      }
    }

    // ---------- Fortbewegung
    if (tempo > 0) {
      p.x += Math.sin(this.gier) * tempo * dt;
      p.z += Math.cos(this.gier) * tempo * dt;
      const a = this.arena, d = Math.hypot(p.x - a.x, p.z - a.z), max = a.r - 5;
      if (d > max) {
        p.x = a.x + ((p.x - a.x) * max) / d;
        p.z = a.z + ((p.z - a.z) * max) / d;
        if (this.zustand === 'sturm') this.gelaufen = this.lauf;
      }
      const vorher = Math.floor(this.schritt / Math.PI);
      this.schritt += dt * Math.min(tempo, 8) * 1.1;
      if (Math.floor(this.schritt / Math.PI) !== vorher) {
        spiele('boss_schritt');
        kamera.schuetteln(0.2);
      }
    }
    this.posieren(dt, { tempo, hoehe, neigung, daempfung, arm, fuss, klappe, glut, drehT, griff });
    this.naehrAktualisieren(dt);
    this.wellenAktualisieren(dt, spieler);
    this.einschlaegeAktualisieren(dt, spieler);
    this.saatAktualisieren(dt);
  }

  posieren(dt, { tempo, hoehe, neigung, daempfung, arm, klappe, glut, drehT, griff }) {
    const k = 1 - Math.exp(-daempfung * dt), p = this.wurzel.position;
    const wippen = tempo > 0 ? Math.abs(Math.sin(this.schritt)) * 0.16 : Math.sin(this.zeit * 1.5) * 0.04;
    this.hoehe = (this.hoehe ?? hoehe) + (hoehe - (this.hoehe ?? hoehe)) * k;
    this.huefte.position.y = this.hoehe + 0.1 - wippen;
    this.torso.rotation.x += (neigung - this.torso.rotation.x) * k;
    this.torso.rotation.y += ((tempo > 0 ? Math.sin(this.schritt) * 0.1 : 0) + drehT - this.torso.rotation.y) * k;
    this.kopf.rotation.x += (-neigung * 0.75 - this.kopf.rotation.x) * k;
    this.beine.forEach((b, i) => {
      const w = this.schritt + i * Math.PI;
      const z = tempo > 0 ? Math.sin(w) * 0.95 : i ? -0.3 : 0.35, auf = tempo > 0 ? Math.max(0, Math.cos(w)) * 0.6 : 0;
      b.z = (b.z ?? z) + (z - (b.z ?? z)) * Math.min(1, dt * 14);
      b.auf = (b.auf ?? 0) + (auf - (b.auf ?? 0)) * Math.min(1, dt * 18);
      b.oben.position.y = this.hoehe - wippen;
      this.beinStellen(b, b.z, -(b.oben.position.y - 0.22 - b.auf));
    });
    this.arme.forEach((a, i) => {
      const [s, e, ab] = arm[i];
      const schwung = tempo > 0 ? Math.sin(this.schritt + (i ? 0 : Math.PI)) * 0.25 : Math.sin(this.zeit * 1.5 + i) * 0.03;
      // Die Arme gleichen die Vorneigung des Rumpfes aus und hängen nach unten
      a.schulter.rotation.x += (s + schwung - this.torso.rotation.x * 0.6 - a.schulter.rotation.x) * k;
      a.schulter.rotation.z += (a.seite * ab - a.schulter.rotation.z) * k;
      a.ellbogen.rotation.x += (e - a.ellbogen.rotation.x) * k;
      a.hand.rotation.x += (0.35 - griff * 0.5 - a.hand.rotation.x) * k;
      a.finger.forEach((f, n) => (f.rotation.x = (n < 3 ? -0.45 - griff * 0.35 : 0.5 + griff * 0.3) + Math.sin(this.zeit * 2 + n + i) * 0.06));
    });
    for (const g of this.klappen) g.rotation.y += (g.userData.seite * klappe * 1.9 - g.rotation.y) * Math.min(1, dt * 6);
    this.wurzel.rotation.y = this.gier;
    this.kollision.x = p.x;
    this.kollision.z = p.z;
    const M = this.m, an = this.aktiv && this.zustand !== 'tod', weich = Math.min(1, dt * 7);
    M.kern.emissiveIntensity += (glut - M.kern.emissiveIntensity) * weich;
    M.auge.emissiveIntensity = an ? 2.6 : 0.3;
    M.ader.emissiveIntensity += ((an ? 1.4 + Math.sin(this.zeit * 3) * 0.4 : 0.35) - M.ader.emissiveIntensity) * weich;
    M.violett.emissiveIntensity = an ? 1.1 : 0.6;
    for (const mod of this.module) {
      const laedt = this.zustand === mod.angriff;
      const soll = !this.aktiv ? 0.8 : laedt ? 3.6 + Math.sin(this.zeit * 22) * 1.2 : 1.5 + Math.sin(this.zeit * 2.5 + mod.meshes.length) * 0.35;
      mod.mat.emissiveIntensity += (soll - mod.mat.emissiveIntensity) * weich;
    }
    this.kernLicht.intensity = an ? 3 + glut * 1.6 : 3;
  }

  sterben() {
    this.zerstoert = true;
    const fx = this.level.spiel.effekte, o = this.mittelpunkt(new THREE.Vector3());
    for (const m of [this.m.auge, this.m.kern, this.m.ader, this.m.violett, this.m.tuerkis]) m.emissiveIntensity = 0.05;
    this.kernLicht.intensity = 0;
    fx.explosion(o, VIOLETT, 2.8);
    fx.partikelAusstossen(o, 140, { farbe: 0xc890ff, tempo: 15, leben: 1.6, groesse: 0.18 });
    this.level.spiel.kamera.schuetteln(1);
    spiele('explosion');
    for (const w of this.wellen) this.wegraeumen(w.mesh);
    this.aufraeumen();
    for (const s of this.saat) this.saatEntfernen(s);
    for (const n of this.naehr) if (!n.kaputt) this.naehrEntfernen(n);
    this.wellen = [];
    this.saat = [];
    this.level.bossBesiegt?.();
  }
}

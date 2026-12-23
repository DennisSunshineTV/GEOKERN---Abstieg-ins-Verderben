import * as THREE from 'three';
import { spiele } from '../kern/audio.js';
import { BossGrundlage } from './bossGrundlage.js';
import { verdichten, veredeln } from './grafik.js';
import { platte } from './kristallwaechter.js';
import { flosse } from './amphibien.js';
import { flossenTextur } from './texturen.js';

// ---------------------------------------------------------------------------
// Endboss Level 7: HYDROBESTIE
// Amphibische Seeschlange. Sie taucht ab, schwimmt sichtbar mit der Rückenflosse
// an eine andere Stelle und bricht dort wieder aus dem Wasser.
//  - Unter Wasser rammt sie die Plattform des Spielers (diese versinkt für
//    einige Sekunden) oder setzt Plattformen unter Strom: rechtzeitig wechseln!
//  - Aufgetaucht: Biss, Strahlschwenk und Flossensalve.
//  - Nach einem Biss hängt der Kiefer kurz fest: Dann liegt der Kehlkern frei.
//  - Zwei Kiemenreaktoren am Kopf: Wird einer zerstört, bricht die Bestie
//    betäubt auf der Plattform zusammen.
// ---------------------------------------------------------------------------

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const CYAN = 0x35ecd8;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const HALS = 11;
const KOPF = 1.9;
const VORWARNUNG = 3.4; // reicht, um auch die große Plattform zu verlassen

const TIPP = {
  biss: 'Biss: Raus aus dem roten Kreis! Danach hängt ihr Kiefer fest – in den leuchtenden Rachen feuern!',
  strahl: 'Wasserstrahl: Er schwenkt über das Deck – im richtigen Moment darüberspringen!',
  salve: 'Flossensalve: Seitlich ausweichen oder hinter den Pollern Deckung suchen.',
  rammen: 'Sie rammt deine Plattform! Bei rotem Blinken über den Steg auf eine andere wechseln!',
  strom: 'Rot blinkende Plattformen stehen gleich unter Strom – lauf auf eine türkis beleuchtete!',
};

export class Hydrobestie extends BossGrundlage {
  // arena: { x, z, r, y }, plattformen und stellen liefert das Level
  constructor(level, arena, plattformen, stellen, wasserY) {
    super(level, arena, { farbe: CYAN, beinMass: [1, 1] });
    this.name = 'HYDROBESTIE';
    this.plattformen = plattformen;
    this.stellen = stellen;
    this.wasserY = wasserY;
    const f = (this.faktor = level.spiel.schwierigkeit.feindLeben);
    this.kiemeMax = 360 * f;
    this.kernMax = 1900 * f;
    this.kernLeben = this.kernMax;
    this.lebenMax = this.leben = this.kiemeMax * 2 + this.kernMax;
    this.radius = 2.2;
    this.aktiv = this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = this.zeit = this.ausgefuehrt = 0;
    this.auf = 0; // 0 abgetaucht … 1 aufgetaucht
    this.maul = 0;
    this.gezeigt = new Set();
    this.trefferMeshes = [];
    this.wellen = [];
    this.einschlaege = [];
    this.stelle = stellen[0];
    this.letzter = null;
    this.runde = 0;
    this.angriffe = 0;
    this.m = {
      panzer: new THREE.MeshStandardMaterial({ color: 0x4b555b, roughness: 0.42, metalness: 0.6 }),
      hell: new THREE.MeshStandardMaterial({ color: 0x69747a, roughness: 0.45, metalness: 0.55 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x1a2226, roughness: 0.36, metalness: 0.85 }),
      flosse: new THREE.MeshStandardMaterial({ map: flossenTextur(), emissive: 0x14a898, emissiveIntensity: 0.55, roughness: 0.25, side: THREE.DoubleSide }),
      zahn: new THREE.MeshStandardMaterial({ color: 0xaab8b4, roughness: 0.25, metalness: 0.5 }),
      auge: new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: 0.4 }),
      kern: new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: 1 }),
    };
    for (const m of [this.m.panzer, this.m.hell]) m.userData.detail = [0.6, 0.25, 0.65, 0.35];
    this.kiemen = [-1, 1].map((s) => ({ s, leben: this.kiemeMax, kaputt: false, mesh: null, mat: new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: 1.6 }) }));
    // Alle Teile liegen in Weltkoordinaten unter einer ruhenden Wurzel
    this.wurzel = new THREE.Group();
    this.wurzel.userData.dynamisch = true;
    level.szene.add(this.wurzel);
    this.bauen();
    verdichten(this.wurzel, this);
    veredeln(this.wurzel);
    this.verdichtet = true;
    this.marker = this.zusatz(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), 0xff4020);
    this.strahl = this.zusatz(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), CYAN);
    this.strahlKern = this.zusatz(this.strahl.geometry, 0xffffff);
    this.kopfOrt = new THREE.Vector3(this.stelle.x, wasserY - 7, this.stelle.z);
    this.blick = new THREE.Vector3(0, 0, 1);
    this.schwimmOrt = new THREE.Vector3(this.stelle.x, wasserY, this.stelle.z);
    this.licht = new THREE.PointLight(CYAN, 0, 15, 1.5);
    this.wurzel.add(this.licht);
    this.stellen_();
  }

  // ------------------------------------------------------------- Aufbau
  bauen() {
    const m = this.m, W = this.wurzel, t = (...a) => this.teil(...a);
    let nr = 40;
    const dreh = (o, x, y, z) => {
      o.rotation.set(x, y, z);
      return o;
    };
    // Kopf: Schnauze zeigt nach +z
    const K = (this.kopf = this.gelenk(W, 0, 0, 0));
    K.scale.setScalar(KOPF);
    t(K, platte(2.5, 1.5, 3.0, nr++), m.panzer, 0, 0.75, 0.1, true);
    t(K, platte(1.7, 0.9, 2.6, nr++), m.hell, 0, 0.85, 2.0, true);
    t(K, platte(1.0, 0.5, 1.6, nr++), m.panzer, 0, 1.25, 2.1);
    for (const s of [-1, 1]) {
      dreh(t(K, platte(0.9, 0.9, 2.4, nr++), m.panzer, s * 1.0, 0.7, 1.2, true), 0, s * -0.16, s * 0.3);
      dreh(t(K, platte(0.65, 1.7, 1.5, nr++, 0.3), m.hell, s * 1.35, 0.15, -0.5), 0, s * 0.2, s * 0.2);
      dreh(t(K, platte(0.5, 0.4, 1.7, nr++), m.dunkel, s * 0.72, 1.42, 1.0), 0.12, 0, s * 0.4);
      dreh(t(K, new THREE.SphereGeometry(0.2, 14, 10), m.auge, s * 0.98, 1.2, 1.75), 0, 0, 0);
      dreh(t(K, new THREE.SphereGeometry(0.13, 12, 8), m.auge, s * 1.12, 0.95, 2.2), 0, 0, 0);
      dreh(t(K, flosse(2.4, 1.5, 1.2), m.flosse, s * 1.45, 0.9, -1.1), 0.1, 0, -s * 0.95);
      // Kiemenreaktor (Schwachstelle)
      const k = this.kiemen[s < 0 ? 0 : 1];
      k.mesh = dreh(t(K, new THREE.CylinderGeometry(0.52, 0.52, 0.34, 18), k.mat, s * 1.72, 0.2, -0.45, true), 0, 0, Math.PI / 2);
      k.mesh.userData.kieme = s < 0 ? 0 : 1;
      dreh(t(K, new THREE.TorusGeometry(0.62, 0.13, 8, 22), m.dunkel, s * 1.68, 0.2, -0.45), 0, Math.PI / 2, 0);
      for (const w of [-0.6, 0, 0.6]) dreh(t(K, new THREE.BoxGeometry(0.1, 1.05, 0.1), m.dunkel, s * 1.9, 0.2, -0.45), w, 0, 0);
    }
    // Überlappende Panzerlagen auf Schnauze und Nacken, Nüstern, Kiefergelenke
    for (let i = 0; i < 4; i++) dreh(t(K, platte(1.75 - i * 0.2, 0.3, 0.72, nr++, 0.25), i % 2 ? m.hell : m.panzer, 0, 1.36 - i * 0.05, 1.75 + i * 0.48), 0.2, 0, 0);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) dreh(t(K, platte(0.22, 0.62, 0.78, nr++, 0.25), i % 2 ? m.panzer : m.hell, s * (1.36 - i * 0.16), 0.72, 0.75 + i * 0.78), 0.1, s * -0.18, s * 0.25);
      dreh(t(K, new THREE.CylinderGeometry(0.42, 0.42, 0.3, 18), m.dunkel, s * 1.12, -0.1, -0.35), 0, 0, Math.PI / 2);
      dreh(t(K, new THREE.CylinderGeometry(0.09, 0.12, 0.16, 10), m.dunkel, s * 0.34, 1.02, 3.3), 0.9, 0, 0);
      dreh(t(K, platte(0.34, 0.34, 2.1, nr++, 0.3), m.panzer, s * 1.05, 1.5, -0.5), 0.22, s * 0.25, 0);
    }
    // Zyklopenauge auf der Stirn (Bild 3)
    dreh(t(K, new THREE.CylinderGeometry(0.5, 0.58, 0.3, 20), m.dunkel, 0, 1.5, 0.95), 0.7, 0, 0);
    dreh(t(K, new THREE.TorusGeometry(0.4, 0.07, 8, 24), m.hell, 0, 1.61, 1.08), 0.7 - Math.PI / 2, 0, 0);
    t(K, new THREE.SphereGeometry(0.31, 18, 12), m.auge, 0, 1.6, 1.05);
    t(K, flosse(2.6, 1.8, 1.2), m.flosse, 0, 1.4, -0.9);
    // Rachen mit Kehlkern
    t(K, platte(1.7, 0.7, 2.0, nr++), m.dunkel, 0, 0.1, 0.5);
    this.kern = t(K, new THREE.SphereGeometry(0.52, 20, 14), m.kern, 0, -0.32, 0.55, true);
    this.kern.userData.kern = true;
    const U = (this.kiefer = this.gelenk(K, 0, -0.15, -0.35));
    t(U, platte(1.75, 0.5, 3.3, nr++), m.hell, 0, -0.5, 1.75, true);
    t(U, platte(1.2, 0.5, 2.2, nr++), m.panzer, 0, -0.75, 1.5);
    for (const s of [-1, 1]) dreh(t(U, platte(0.4, 0.8, 1.6, nr++), m.panzer, s * 0.85, -0.3, 0.6), 0, s * 0.1, s * 0.15);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
      const z = 1.0 + i * 0.4, gross = i === 5 || i === 2 ? 1.5 : 1;
      dreh(t(K, new THREE.ConeGeometry(0.1, 0.55 * gross, 6), m.zahn, s * (0.8 - i * 0.07), 0.3 - 0.22 * gross, z), Math.PI, 0, s * 0.1);
      dreh(t(U, new THREE.ConeGeometry(0.09, 0.48 * gross, 6), m.zahn, s * (0.72 - i * 0.06), -0.15 + 0.1 * gross, z + 0.5), 0, 0, -s * 0.1);
    }

    // Halsglieder und Körperbögen
    const glied = (r, mitFlosse) => {
      const g = this.gelenk(W, 0, 0, 0);
      dreh(t(g, new THREE.CylinderGeometry(r * 0.82, r * 0.88, 1.7, 14), m.dunkel), Math.PI / 2, 0, 0);
      for (let i = 0; i < 5; i++) {
        const w = (i - 2) * 0.62;
        dreh(t(g, platte(r * 0.82, 0.36, 1.45, nr++), i % 2 ? m.panzer : m.hell, Math.sin(w) * r * 0.95, Math.cos(w) * r * 0.95, 0, i === 2 || i === 1), 0.13, 0, -w);
      }
      for (const s of [-1, 1]) dreh(t(g, new THREE.BoxGeometry(0.1, 0.1, 1.1), m.auge, s * r * 0.92, -r * 0.2, 0), 0, 0, 0);
      if (mitFlosse) {
        t(g, flosse(1.9, mitFlosse, 1.15), m.flosse, 0, r * 0.95, -0.1);
        dreh(t(g, new THREE.ConeGeometry(0.16, mitFlosse * 0.95, 5), m.panzer, 0, r * 0.95 + mitFlosse * 0.36, 0.5 - mitFlosse * 0.2), -0.55, 0, 0);
      }
      return g;
    };
    this.hals = Array.from({ length: HALS }, (_, i) => glied(2.7 - i * 0.07, i % 2 ? 2.6 - i * 0.05 : 0));
    this.boegen = [0, 1, 2].map((k) => ({ glieder: Array.from({ length: 9 }, (_, i) => glied(1.75 - k * 0.12, i % 2 === 0 ? 2.5 : 0)), hub: 0 }));
    // Rückenflosse, die beim Schwimmen aus dem Wasser ragt
    this.rueckenflosse = this.gelenk(W, 0, 0, 0);
    t(this.rueckenflosse, flosse(3.6, 2.4), m.flosse, 0, -0.2, 0);
    t(this.rueckenflosse, flosse(2, 1.4), m.flosse, 0, -0.2, -3);
    t(this.rueckenflosse, platte(1.4, 0.6, 3.6, nr++), m.panzer, 0, -0.35, 0);
  }

  // Bringt Kopf, Hals und Körperbögen in die aktuelle Lage
  stellen_() {
    const K = this.kopf, S = this.stelle, W = this.wasserY;
    K.position.copy(this.kopfOrt);
    K.lookAt(v1.copy(this.kopfOrt).add(this.blick));
    this.kiefer.rotation.x = this.maul * 0.85;
    // Bézierkurve vom Wasser zum Hinterkopf
    const r = S.richtung, A = v1.set(S.x, W - 4.5, S.z);
    const D = v2.copy(this.blick).multiplyScalar(-2.2).add(this.kopfOrt).setY(this.kopfOrt.y + 0.7 - this.blick.y * 2.2);
    const B = new THREE.Vector3(S.x - r.x * 5, W + 3 + (this.kopfOrt.y - W) * 0.7, S.z - r.z * 5);
    const C = new THREE.Vector3().copy(this.blick).multiplyScalar(-5).add(D);
    C.y += 2.2;
    const punkt = (t, o) => {
      const u = 1 - t;
      return o.set(0, 0, 0).addScaledVector(A, u * u * u).addScaledVector(B, 3 * u * u * t).addScaledVector(C, 3 * u * t * t).addScaledVector(D, t * t * t);
    };
    const oben = this.auf > 0.01;
    this.hals.forEach((g, i) => {
      const t = i / (HALS - 1);
      punkt(t, g.position);
      g.lookAt(punkt(t + 0.02, v3));
      const vor = i ? g.position.distanceTo(this.hals[i - 1].position) : 1.4;
      g.scale.z = klemme(vor / 1.35, 0.7, 1.7);
      g.visible = oben;
    });
    K.visible = oben;
    this.boegen.forEach((b, k) => {
      const quer = k < 2 ? (k ? 1 : -1) * 8.2 : 0, hinten = k < 2 ? 1.5 : 9.5;
      const da = S.boegen === undefined || k < S.boegen;
      const x = S.x + r.z * quer - r.x * hinten, z = S.z - r.x * quer - r.z * hinten;
      const lx = k < 2 ? r.z * 0.85 - r.x * 0.5 : r.x, lz = k < 2 ? -r.x * 0.85 - r.z * 0.5 : r.z;
      const wiege = Math.sin(this.zeit * 1.1 + k * 2) * 0.35, y = W - 4.2 + this.auf * 3.9 + wiege;
      b.glieder.forEach((g, i) => {
        const w = Math.PI * (0.02 + (i / 8) * 0.96), R = 3.7 - k * 0.25;
        g.position.set(x + lx * Math.cos(w) * R, y + Math.sin(w) * R * 0.95 - 0.6, z + lz * Math.cos(w) * R);
        g.lookAt(v3.set(g.position.x + lx * Math.sin(w), g.position.y - Math.cos(w), g.position.z + lz * Math.sin(w)));
        g.scale.z = 0.85;
        g.visible = da && this.auf > 0.05;
      });
    });
    this.licht.position.copy(this.kopfOrt).addScaledVector(this.blick, 6).setY(this.kopfOrt.y - 2.2);
  }

  // ------------------------------------------------------------- Zustand
  get offen() {
    return this.zustand === 'festgebissen' || this.zustand === 'betaeubt';
  }

  get phase2() {
    return this.leben < this.lebenMax * 0.5;
  }

  mittelpunkt(ziel) {
    return ziel.copy(this.kopfOrt);
  }

  get statusText() {
    switch (this.zustand) {
      case 'betaeubt': return '◆ BETÄUBT – IN DEN RACHEN FEUERN ◆';
      case 'festgebissen': return '◆ KEHLKERN OFFEN – IN DEN RACHEN FEUERN ◆';
      case 'tauchen': return this.unterwasser === 'rammen' ? '▲ RAMMT DEINE PLATTFORM – WECHSELN' : this.unterwasser === 'strom' ? '▲ STROMSTOSS – AUF TÜRKISE PLATTFORM' : 'ABGETAUCHT – ACHTE AUF DIE FLOSSE';
      case 'tod': return 'DRUCKVERLUST';
      default: {
        const n = this.kiemen.filter((k) => !k.kaputt).length;
        return n ? `KIEMENREAKTOREN: ${n} · RACHEN NUR NACH DEM BISS VERWUNDBAR` : 'KIEMEN ZERSTÖRT – RACHEN ANGREIFEN';
      }
    }
  }

  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || this.auf < 0.4 || ['tod', 'ruhe', 'erwachen'].includes(this.zustand)) return null;
    let i = optionen.mesh?.userData.kieme;
    if (i === undefined && optionen.flaeche && punkt) i = this.kiemen.findIndex((k) => !k.kaputt && k.mesh.getWorldPosition(v1).distanceTo(punkt) < 1.8);
    if (i >= 0 && !this.kiemen[i].kaputt) {
      const k = this.kiemen[i], ab = Math.min(k.leben, menge);
      k.leben -= ab;
      this.leben -= ab;
      k.mat.emissiveIntensity = 4;
      if (k.leben <= 0) this.kiemeZerstoeren(k);
      return 'schwach';
    }
    const amKern = optionen.mesh?.userData.kern && this.maul > 0.35;
    const faktor = amKern ? (this.offen ? 2.1 : 1) : optionen.flaeche ? (this.offen ? 0.9 : 0.4) : this.offen ? 0.4 : 0.12;
    const ab = Math.min(this.kernLeben, menge * faktor);
    this.kernLeben -= ab;
    this.leben = Math.max(0, this.leben - ab);
    if (amKern) this.m.kern.emissiveIntensity = 5;
    if (this.kernLeben <= 0) {
      this.leben = 0;
      this.wechsel('tod');
      spiele('boss_tod');
      return 'kill';
    }
    return amKern ? 'schwach' : 'panzer';
  }

  kiemeZerstoeren(k) {
    k.kaputt = true;
    k.mat.emissive.set(0x301008);
    k.mat.color.set(0x181412);
    const o = k.mesh.getWorldPosition(new THREE.Vector3());
    this.level.spiel.effekte.explosion(o, CYAN, 1.8);
    this.level.spiel.effekte.partikelAusstossen(o, 50, { farbe: 0x9af8f0, tempo: 11, leben: 0.9, groesse: 0.15 });
    this.level.spiel.kamera.schuetteln(0.8);
    spiele('explosion');
    this.aufraeumen();
    this.betaeuben();
    this.level.bossKieme?.(this.kiemen.filter((x) => !x.kaputt).length);
  }

  betaeuben() {
    this.wechsel('betaeubt');
    // Kopf sinkt an der Kante der nächstgelegenen Plattform nieder
    const S = this.stelle, p = S.plattform;
    this.liege = new THREE.Vector3(klemme(S.x, p.ort.x - p.b / 2 + 2, p.ort.x + p.b / 2 - 2), p.ruhe.y + 2.5, klemme(S.z, p.ort.z - p.t / 2 + 2, p.ort.z + p.t / 2 - 2));
    this.liege.lerp(v1.set(S.x, this.liege.y, S.z), 0.25);
  }

  aufraeumen() {
    for (const e of this.einschlaege) this.wegraeumen(e.mesh);
    this.einschlaege = [];
  }

  aktivieren() {
    if (this.aktiv) return;
    this.aktiv = true;
    this.stelle = this.stellen[0];
    this.wechsel('erwachen');
    spiele('boss_erwachen');
  }

  wechsel(z) {
    this.zustand = z;
    this.zustandZeit = this.ausgefuehrt = 0;
    this.marker.visible = this.strahl.visible = this.strahlKern.visible = false;
  }

  tipp(id) {
    if (this.gezeigt.has(id)) return;
    this.gezeigt.add(id);
    this.level.hinweis(TIPP[id], 5500);
  }

  plattformVon(p) {
    let best = null, nah = Infinity;
    for (const f of this.plattformen) {
      const d = Math.hypot(Math.max(0, Math.abs(p.x - f.ort.x) - f.b / 2), Math.max(0, Math.abs(p.z - f.ort.z) - f.t / 2));
      if (d < nah) [nah, best] = [d, f];
    }
    return best;
  }

  naechsterAngriff(spieler) {
    if (this.angriffe >= (this.phase2 ? 3 : 2)) return this.wechsel('abtauchen');
    this.angriffe++;
    const wahl = ['biss', 'strahl', 'salve'].filter((a) => a !== this.letzter);
    // Außer Reichweite des Halses wird nicht gebissen
    const weit = Math.hypot(spieler.position.x - this.stelle.x, spieler.position.z - this.stelle.z) > 21;
    const a = weit ? 'salve' : !this.gebissen && this.angriffe > 1 ? 'biss' : wahl[Math.floor(Math.random() * wahl.length)];
    if (a === 'biss') this.gebissen = true;
    this.letzter = a;
    this.wechsel(a);
    this.tipp(a);
    spiele(a === 'biss' ? 'warnung' : 'boss_laden');
  }

  // Vor dem Auftauchen: neue Stelle wählen und Unterwasserangriff festlegen
  tauchgang(spieler) {
    this.runde++;
    this.gebissen = false;
    this.angriffe = 0;
    this.zielPlattform = this.plattformVon(spieler.position);
    this.unterwasser = this.runde % 2 ? 'rammen' : 'strom';
    if (this.runde === 1) this.unterwasser = 'rammen';
    if (this.phase2 && this.runde % 3 === 0) this.level.bossVerstaerkung?.();
    this.alteStelle = this.schwimmOrt.clone();
    if (this.unterwasser === 'rammen') this.zielPlattform.rammen(VORWARNUNG);
    else {
      const andere = this.plattformen.filter((p) => p !== this.zielPlattform);
      const zweite = andere[Math.floor(Math.random() * andere.length)];
      const ziele = this.phase2 ? [this.zielPlattform, zweite] : [this.zielPlattform];
      for (const p of this.plattformen) p.stromMelden(ziele.includes(p), VORWARNUNG, 2.6);
    }
    this.tipp(this.unterwasser);
    spiele('warnung');
  }

  stelleWaehlen(spieler) {
    const p = this.plattformVon(spieler.position);
    const l = this.stellen.filter((s) => s.plattform === p && s !== this.stelle);
    this.stelle = l[Math.floor(Math.random() * l.length)] || this.stelle;
  }

  // ------------------------------------------------------------- Update
  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit, L = this.level, fx = L.spiel.effekte, kamera = L.spiel.kamera;
    const sp = spieler.position, W = this.wasserY, schnell = this.phase2 ? 1.22 : 1;
    const S = this.stelle, r = S.richtung;
    let auf = 1, maul = 0.12, k = 4, glut = 0.6;
    // Ruhelage: hoch über dem Wasser, Blick auf den Spieler
    const ziel = new THREE.Vector3(S.x + r.x * 4.8 + Math.sin(this.zeit * 0.9) * 0.6, W + 4.6 + Math.sin(this.zeit * 1.3) * 0.35, S.z + r.z * 4.8 + Math.cos(this.zeit * 0.8) * 0.6);
    const blick = v3.copy(sp).setY(sp.y + 1).sub(this.kopfOrt).normalize().clone();

    switch (this.zustand) {
      case 'ruhe':
        auf = 0;
        break;
      case 'erwachen':
        if (t < 1.4) {
          auf = 0;
          if (Math.random() < dt * 30) L.gischtStoss(v1.set(S.x + (Math.random() - 0.5) * 6, W, S.z + (Math.random() - 0.5) * 6), 5);
          kamera.schuetteln(0.12);
        } else {
          if (t - dt < 1.4) this.durchbruch();
          ziel.y += 2;
          maul = t > 2 && t < 3.8 ? 1 : 0.2;
          if (t > 2 && t - dt <= 2) {
            kamera.schuetteln(1);
            spiele('boss_erwachen');
          }
          if (t > 4.2) this.wechsel('bereit');
        }
        break;
      case 'bereit':
        if (t > 0.9 / schnell && !spieler.tot && !spieler.gewonnen) this.naechsterAngriff(spieler);
        break;
      // ---------- Biss aufs Deck
      case 'biss': {
        const ziele = 0.85 / schnell, sperre = ziele + 0.45;
        if (t < ziele) {
          const p = this.plattformVon(sp);
          this.bissOrt = new THREE.Vector3(klemme(sp.x, p.ort.x - p.b / 2 + 1, p.ort.x + p.b / 2 - 1), p.ort.y, klemme(sp.z, p.ort.z - p.t / 2 + 1, p.ort.z + p.t / 2 - 1));
          // Reichweite des Halses begrenzen
          const d = Math.hypot(this.bissOrt.x - S.x, this.bissOrt.z - S.z), g = Math.min(1, 18 / d);
          this.bissOrt.x = S.x + (this.bissOrt.x - S.x) * g;
          this.bissOrt.z = S.z + (this.bissOrt.z - S.z) * g;
        }
        if (t < sperre) {
          this.marker.visible = true;
          this.marker.position.copy(this.bissOrt).setY(this.bissOrt.y + 0.08);
          this.marker.scale.setScalar(3.4);
          this.marker.material.opacity = 0.35 + Math.abs(Math.sin(t * (t < ziele ? 10 : 26))) * 0.55;
          ziel.addScaledVector(r, -2.5).setY(W + 7.6);
          maul = 0.9;
          blick.copy(this.bissOrt).sub(this.kopfOrt).normalize();
        } else {
          this.marker.visible = false;
          k = 17;
          maul = 0.95;
          const ab = v1.copy(this.bissOrt).sub(v2.set(S.x, this.bissOrt.y, S.z)).setY(0).normalize();
          ziel.copy(this.bissOrt).addScaledVector(ab, -3.8).setY(this.bissOrt.y + 2.5);
          blick.copy(ab).setY(-0.16).normalize();
          if (!this.ausgefuehrt && t > sperre + 0.2) {
            this.ausgefuehrt = 1;
            if (Math.hypot(sp.x - this.bissOrt.x, sp.z - this.bissOrt.z) < 3.4 && sp.y < this.bissOrt.y + 2.4) this.verletzen(spieler, 28, this.bissOrt.clone().addScaledVector(ab, -2), 9);
            fx.partikelAusstossen(this.bissOrt.clone().setY(this.bissOrt.y + 0.4), 46, { farbe: 0xa8dcd8, tempo: 9, leben: 0.7, groesse: 0.25, schwerkraft: -10 });
            kamera.schuetteln(0.9);
            spiele('boss_stampfen');
          }
          if (t > sperre + 0.4) {
            this.liege = ziel.clone();
            this.liegeBlick = blick.clone();
            this.wechsel('festgebissen');
          }
        }
        break;
      }
      case 'festgebissen':
        ziel.copy(this.liege);
        ziel.y += Math.sin(t * 22) * 0.05;
        blick.copy(this.liegeBlick);
        // Kopf dreht sich mit, damit der Rachen erreichbar bleibt
        blick.lerp(v1.copy(sp).setY(this.kopfOrt.y - 0.3).sub(this.kopfOrt).normalize(), 0.55).normalize();
        maul = 1;
        glut = 1.8 + Math.sin(t * 14) * 0.7;
        if (t > 2.7) this.wechsel('bereit');
        break;
      case 'betaeubt':
        ziel.copy(this.liege);
        blick.copy(sp).setY(this.kopfOrt.y - 0.2).sub(this.kopfOrt).normalize();
        maul = 1;
        k = 5;
        glut = 1.4 + Math.random() * 1.2;
        if (Math.random() < dt * 14) fx.partikelAusstossen(this.kopfOrt.clone().add(v1.set((Math.random() - 0.5) * 3, 1, (Math.random() - 0.5) * 3)), 4, { farbe: 0x9af8f0, tempo: 6, leben: 0.4, groesse: 0.09 });
        if (t > 4.6) this.wechsel('abtauchen');
        break;
      // ---------- Schwenkender Hochdruckstrahl
      case 'strahl': {
        const laden = 1.0, dauer = 2.0 / schnell;
        maul = 0.85;
        glut = 1.5 + t;
        if (t < laden) {
          this.strahlMitte = Math.atan2(sp.x - S.x, sp.z - S.z);
          this.strahlWeite = Math.hypot(sp.x - S.x, sp.z - S.z);
          this.strahlSeite = spieler.geschwindigkeit.x * r.z - spieler.geschwindigkeit.z * r.x > 0 ? -1 : 1;
        }
        ziel.y = W + 5;
        const a = klemme((t - laden) / dauer, 0, 1), w = this.strahlMitte + this.strahlSeite * (a * 2 - 1) * 0.72;
        const deck = this.plattformVon(sp).ort.y;
        const punkt = new THREE.Vector3(S.x + Math.sin(w) * this.strahlWeite, deck, S.z + Math.cos(w) * this.strahlWeite);
        blick.copy(punkt).sub(this.kopfOrt).normalize();
        const scharf = t > laden && a < 1;
        if (a < 1) {
          const o = this.kopf.localToWorld(v1.set(0, -0.2, 1.4)).clone();
          for (const [m, d] of [[this.strahl, scharf ? 0.42 : 0.04], [this.strahlKern, scharf ? 0.15 : 0.012]]) {
            m.visible = true;
            m.position.copy(o);
            m.lookAt(punkt);
            m.scale.set(d, d, o.distanceTo(punkt) + 0.5);
            m.material.opacity = scharf ? 0.5 : 0.25 + Math.sin(t * 30) * 0.15;
          }
        } else this.strahl.visible = this.strahlKern.visible = false;
        if (scharf) {
          if (Math.random() < dt * 60) fx.partikelAusstossen(punkt.clone().setY(deck + 0.2), 5, { farbe: 0xa8f0ec, tempo: 6, leben: 0.5, groesse: 0.2, schwerkraft: -9 });
          if (Math.random() < dt * 12) spiele('boss_schuss');
          // Der Strahl zieht eine Linie quer über das Deck, auch vor und hinter dem Spieler
          const quer = Math.abs(Math.atan2(Math.sin(Math.atan2(sp.x - S.x, sp.z - S.z) - w), Math.cos(Math.atan2(sp.x - S.x, sp.z - S.z) - w))) * this.strahlWeite;
          if (!this.ausgefuehrt && quer < 0.75 && Math.abs(Math.hypot(sp.x - S.x, sp.z - S.z) - this.strahlWeite) < 2.6 && sp.y < deck + 0.75) {
            this.ausgefuehrt = 1;
            this.verletzen(spieler, 22, punkt, 5);
          }
        }
        if (t > laden + dauer + 0.35) this.wechsel('bereit');
        break;
      }
      // ---------- Flossensalve
      case 'salve': {
        ziel.y += 1;
        maul = 0.3;
        const n = this.phase2 ? 15 : 10;
        if (t > 0.8 + this.ausgefuehrt * 0.15 && this.ausgefuehrt < n) {
          const i = this.ausgefuehrt++, o = this.kopf.localToWorld(new THREE.Vector3((i % 2 ? 1 : -1) * 1.6, 2.2, -0.8));
          const z = sp.clone().setY(sp.y + 1);
          if (i % 3) z.addScaledVector(spieler.geschwindigkeit, o.distanceTo(z) / 21);
          z.x += (Math.random() - 0.5) * 1.6;
          z.z += (Math.random() - 0.5) * 1.6;
          L.feuern(o, z, { tempo: 21, schaden: 7, farbe: CYAN, groesse: 0.19 });
          spiele('boss_schuss');
        }
        if (this.ausgefuehrt >= n && t > 1.3 + n * 0.15) this.wechsel('bereit');
        break;
      }
      // ---------- Tauchen
      case 'abtauchen':
        auf = klemme(1 - (t - 0.25) / 0.9, 0, 1);
        ziel.set(S.x + r.x * 5, W - 6.5, S.z + r.z * 5);
        blick.set(r.x, -1.4, r.z).normalize();
        maul = 0.4;
        if (t > 0.45 && t - dt <= 0.45) this.durchbruch(0.6);
        if (t > 1.15) {
          this.schwimmOrt.set(S.x, W, S.z);
          this.wechsel('tauchen');
          this.tauchgang(spieler);
        }
        break;
      case 'tauchen': {
        auf = 0;
        // Rückenflosse zieht zur Plattform des Spielers und dann zur neuen Stelle
        const P = this.zielPlattform, a = klemme(t / VORWARNUNG, 0, 1);
        if (t < VORWARNUNG) {
          const w = Math.atan2(this.alteStelle.x - P.ruhe.x, this.alteStelle.z - P.ruhe.z) + a * 2.4, R = Math.max(P.b, P.t) / 2 + 3 - a * 1.5;
          v1.set(P.ruhe.x + Math.sin(w) * R, W, P.ruhe.z + Math.cos(w) * R);
          this.schwimmen(v1, dt, 6);
        } else {
          if (!this.neueStelle) {
            this.stelleWaehlen(spieler);
            this.neueStelle = true;
          }
          this.schwimmen(v1.set(this.stelle.x, W, this.stelle.z), dt, 5);
        }
        if (t > VORWARNUNG + 1.7) {
          this.neueStelle = false;
          // Der Spieler kann inzwischen gewechselt haben
          if (this.stelle.plattform !== this.plattformVon(sp)) this.stelleWaehlen(spieler);
          const s = this.stelle;
          this.kopfOrt.set(s.x, W - 6.5, s.z);
          this.blick.set(s.richtung.x * 0.4, 1, s.richtung.z * 0.4).normalize();
          this.wechsel('auftauchen');
        }
        break;
      }
      case 'auftauchen':
        auf = klemme(t / 0.7, 0, 1);
        ziel.y += 1.5;
        k = 6;
        maul = 0.8;
        if (t - dt <= 0.12 && t > 0.12) this.durchbruch();
        if (t > 1.3) this.wechsel('bereit');
        break;
      case 'tod': {
        const a = klemme(t / 3.6, 0, 1);
        ziel.y = W + 7 * (1 - a * a) - a * a * 2.5;
        blick.set(r.x, Math.sin(t * 5) * 0.4 * (1 - a) - a * 0.6, r.z).normalize();
        maul = 0.6 + Math.sin(t * 9) * 0.3;
        glut = Math.random() * 8 * (1 - a);
        auf = 1 - klemme((t - 2.8) / 1.4, 0, 1);
        if (Math.random() < dt * 8 && t < 3.6) {
          fx.explosion(this.kopfOrt.clone().add(v1.set((Math.random() - 0.5) * 4, Math.random() * 2, (Math.random() - 0.5) * 4)), Math.random() < 0.5 ? CYAN : 0xff8a2a, 0.9);
          spiele('explosion');
          kamera.schuetteln(0.3);
        }
        if (t > 4.3) return this.sterben();
        break;
      }
    }

    const w = 1 - Math.exp(-k * dt);
    if (this.zustand !== 'tauchen' && this.zustand !== 'ruhe') {
      this.kopfOrt.lerp(ziel, w);
      this.blick.lerp(blick, Math.min(1, w * 1.3)).normalize();
    }
    this.auf += (auf - this.auf) * Math.min(1, dt * 9);
    this.maul += (maul - this.maul) * Math.min(1, dt * 9);
    this.rueckenflosse.visible = this.zustand === 'tauchen';
    this.m.kern.emissiveIntensity += (glut - this.m.kern.emissiveIntensity) * Math.min(1, dt * 8);
    this.m.auge.emissiveIntensity = this.zustand === 'betaeubt' ? Math.random() * 2 : 1.25;
    this.m.flosse.emissiveIntensity = this.zustand === 'salve' ? 1.6 + Math.sin(t * 30) * 0.6 : 0.55 + Math.sin(this.zeit * 2) * 0.12;
    for (const g of this.kiemen) if (!g.kaputt) g.mat.emissiveIntensity += (1.15 + Math.sin(this.zeit * 4 + g.s) * 0.4 - g.mat.emissiveIntensity) * Math.min(1, dt * 8);
    this.licht.intensity = this.auf * (3 + glut * 1.1);
    this.stellen_();
    // Wasser rinnt vom Kopf
    if (this.auf > 0.6 && Math.random() < dt * 26) fx.partikelAusstossen(this.kopfOrt.clone().add(v1.set((Math.random() - 0.5) * 2.6, 0, (Math.random() - 0.5) * 2.6)), 2, { farbe: 0xa8dcdc, tempo: 1, leben: 0.8, groesse: 0.12, schwerkraft: -11 });
    this.einschlaegeAktualisieren(dt, spieler);
  }

  schwimmen(ziel, dt, tempo) {
    const o = this.schwimmOrt, alt = v2.copy(o);
    o.lerp(ziel, 1 - Math.exp(-tempo * 0.5 * dt));
    const F = this.rueckenflosse;
    F.position.set(o.x, this.wasserY + 0.1, o.z);
    if (alt.distanceToSquared(o) > 1e-5) F.rotation.y = Math.atan2(o.x - alt.x, o.z - alt.z);
    if (Math.random() < dt * 40) this.level.gischtStoss(o, 2, 0.6);
  }

  durchbruch(staerke = 1) {
    const S = this.stelle, o = new THREE.Vector3(S.x, this.wasserY, S.z);
    this.level.gischtStoss(o, 90 * staerke, 2.2);
    for (const q of [-8, 8]) this.level.gischtStoss(o.clone().add(v1.set(S.richtung.z * q, 0, -S.richtung.x * q)), 26 * staerke, 1.4);
    this.level.spiel.kamera.schuetteln(0.8 * staerke);
    spiele('boss_stampfen');
  }

  sterben() {
    this.zerstoert = true;
    this.wurzel.visible = false;
    this.licht.intensity = 0;
    const o = new THREE.Vector3(this.stelle.x, this.wasserY + 1, this.stelle.z);
    this.level.spiel.effekte.explosion(o, CYAN, 3);
    this.level.gischtStoss(o, 160, 2.6);
    this.level.spiel.kamera.schuetteln(1);
    spiele('explosion');
    this.aufraeumen();
    this.level.bossBesiegt?.();
  }
}

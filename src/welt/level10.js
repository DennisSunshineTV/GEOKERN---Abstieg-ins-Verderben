import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GlutBasis } from './glutBasis.js';
import { Geschuetzturm, Sprengdrohne } from './feinde.js';
import { Glutwaechter } from './glutwaechter.js';
import { Magmakoloss } from './magmakoloss.js';
import { felsturm, Kuehlkuppel, Schildbruecke, Bruchplatte, Transportmodul, Magmakriecher } from './magma.js';
import { lavaFlaeche, lavaRinne, Dampf } from './hitze.js';
import { hoehlenschale } from './kristalle.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import { zufallsGenerator } from './texturen.js';
import { weltUV, Schwebeteilchen, bodenSpiegel, felsbrocken } from './grafik.js';
import { dazu, haengekabel } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 10 – MAGMASTROM  (Kapitel III – Das glühende Reich)
// Forschungsplattformen über einem Lavasee (y −10), Weg nach −z:
//   A  Tunnelmund und Vorplatz (z 42 … −4), feste Brücke steigt auf y 3
//   B  Kuppelplattform (0, −53): Kühlstation 1, Treppe hinab zum Anleger
//   C  Schildbrücke 1 (z −82 … −122) zur Zentralstation (z −122 … −158):
//      Kühlstation 2, danach das Transportmodul verteidigen
//   D  Bruchfeld (z −158 … −186.7): instabile Platten meiden
//   E  Anleger (z −186.7 … −197.8), Schildbrücke 2 zur Kühlstation 3 (38, −192)
//   F  Druckschleuse (z −198 … −232)
//   G  Reaktorkammer (0, −268): Endboss MAGMAKOLOSS, danach Aufzug hinab
// Checkpoints: start · kuppel · zentrale · bruchfeld · kammer
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.06) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const zylinder = (r0, r1, h, n = 24, offen = false) => new THREE.CylinderGeometry(r1, r0, h, n, 1, offen);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const winkel = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const WARM = 0xffa848;
const LAVA = 0xff5a18;
const SEE = -10;
const ARENA = { x: 0, z: -268, r: 35, y: 0 };
const LIFT = 3.6; // Radius des Reaktoraufzugs
const STUFEN = ['start', 'kuppel', 'zentrale', 'bruchfeld', 'kammer'];
const FELD = { x: [-4.1, 0, 4.1], z0: -160.05, b: 4.1 };
// S = tragfähig, x = instabil; Reihen in Laufrichtung
const PLATTEN = ['SxS', 'Sxx', 'SSx', 'xSS', 'xxS', 'xSS', 'SSx'];
const LADEZEIT = 62;

export class Level10 extends GlutBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 10 – Magmastrom';
    this.phase = 'bruecke';
    this.kuehlung = 1;
    this.kuehlText = 'Kühlvorrat kritisch. Such eine aktive Kühlkuppel.';
    this.spawn = V(0, 0, 36);
    this.spawnGier = Math.PI;
    this.zufall = zufallsGenerator(1010);
    this.runde = [];
    this.reifen = [];
    this.spiegel = [];
    this.liftY = 0;

    this.material();
    this.baueLicht({ nebel: 0xa8542a, dichte: 0.0082, hemi: [0xdcd2ca, 0xc06a34, 2.1], sonnenFarbe: 0xffd8b4, sonnenKraft: 1.7 });
    this.baueHoehlen();
    this.baueVorplatz();
    this.baueKuppelplattform();
    this.baueZentrale();
    this.baueBruchfeld();
    this.baueSchleuse();
    this.baueArena();
    this.baueFerne();
    this.baueStimmung();

    const drohne = (x, y, z) => () => this.drohne(x, y, z);
    const spaeher = (x, z, y = 0) => () => this.spaeher(x, z, y);
    const spreng = (x, y, z) => () => new Sprengdrohne(this, V(x, y, z));
    const waechter = (x, z) => () => new Glutwaechter(this, V(x, 0, z));
    const turm = (x, z, y = 0) => () => new Geschuetzturm(this, V(x, y, z), 0, { leben: 110 });
    const kriecher = (x, z, y = 0) => () => new Magmakriecher(this, V(x, y, z));
    this.gegner = {
      a1: [drohne(-6, 5, -16), drohne(6, 6, -22)],
      b1: [spaeher(6, -50, 3), spaeher(-2.5, -43.6, 3), kriecher(9, -58, 3), kriecher(-9.5, -56, 3), drohne(0, 9, -60)],
      b2: [kriecher(-4, -79), kriecher(4, -79), drohne(5, 6, -84)],
      c1: [drohne(-9, 5, -98), drohne(9, 5, -106)],
      c2: [spaeher(-6, -131), spaeher(9, -128), turm(0, -154), drohne(-8, 6, -136)],
      v1: [kriecher(-18.5, -128), kriecher(18.5, -140), kriecher(-9, -124), drohne(14, 7, -130)],
      v2: [kriecher(18.5, -128), kriecher(-18.5, -138), kriecher(9, -124), kriecher(-10, -156.5), drohne(-14, 7, -130), drohne(0, 8, -150)],
      v3: [kriecher(-18.5, -130), kriecher(18.5, -138), kriecher(10, -124), kriecher(-9, -124), waechter(0, -152)],
      d1: [drohne(-11, 5, -174), drohne(11, 5, -180)],
      e1: [drohne(18, 6, -184), spreng(24, 4, -200)],
      e2: [spaeher(40, -187), kriecher(45, -194), kriecher(41, -199.5), kriecher(35, -199)],
      e3: [waechter(0, -192), drohne(-6, 5, -190)],
    };
    this.begegnungen = Object.fromEntries(Object.entries(this.gegner).map(([id, l]) => [id, () => l.map((f) => f())]));

    this.checkpointAnwenden(checkpoint);
    for (const o of [...this.tore.flatMap((t) => [...t.fluegel, t.sperre]), ...this.vorraete.map((v) => v.gruppe)]) o.userData.dynamisch = true;
    this.statischZusammenfassen(64);
  }

  // ================================================================ Bauhilfen
  // Schwerer Stützpfeiler bis in den Lavasee
  pfeiler(x, z, oben, b = 2.2) {
    const M = this.M, S = this.szene, h = oben - SEE + 1;
    dazu(S, box(b, h, b, 0.2), M.dunkel, x, oben - h / 2, z);
    for (const s of [-1, 1]) {
      dazu(S, box(0.4, h, b + 0.5, 0.1), M.stahl, x + s * b * 0.36, oben - h / 2, z);
      dazu(S, quader(0.16, 3.2, 0.1), M.orange, x, oben - 4.4, z + s * (b / 2 + 0.03), 0, 0, 0, false);
      dazu(S, quader(0.1, 3.2, 0.16), M.orange, x + s * (b * 0.36 + 0.22), oben - 4.4, z, 0, 0, 0, false);
    }
    dazu(S, box(b + 1.6, 0.8, b + 1.6, 0.2), M.dunkel, x, oben - 0.5, z);
    dazu(S, box(b + 1, 1.4, b + 1, 0.3), M.stahl, x, oben - 1.5, z);
    this.hoefe.dazu(x, oben - 4.4, z, WARM, 4, 0.22);
  }

  // Runde Plattform mit Leuchtkante, Rosten und Geländer;
  // luecken: [Winkel, halbe Breite] offene Stellen (0 = +z, ±π = −z)
  rundDeck(x, z, r, y, luecken = []) {
    const M = this.M, S = this.szene;
    const d = dazu(S, weltUV(zylinder(r * 0.96, r, 0.8, 48), 6, x, 0, z), M.boden, x, y - 0.4, z);
    this.trefferObjekte.push(d);
    this.kameraObjekte.push(d);
    dazu(S, zylinder(r * 0.7, r * 1.03, 1.9, 48, true), M.weiss, x, y - 1.5, z);
    dazu(S, zylinder(r * 0.4, r * 0.7, 1.2, 32), M.dunkel, x, y - 3, z);
    this.kreise.push({ x, z, r, oben: y, aus: false });
    this.runde.push({ x, z, r, y });
    for (const q of [0.55, 0.92]) dazu(S, new THREE.RingGeometry(r * q - 0.07, r * q + 0.07, 72).rotateX(-Math.PI / 2), M.dunkel, x, y + 0.008, z, 0, 0, 0, false);
    for (let i = 0; i < 12; i++) {
      const w = (i / 12) * Math.PI * 2 + 0.26, s = Math.sin(w), c = Math.cos(w);
      dazu(S, weltUV(quader(r * 0.24, 0.02, r * 0.3), 1.7), M.gitter, x + s * r * 0.735, y + 0.01, z + c * r * 0.735, 0, w, 0, false);
      dazu(S, box(0.7, 1.7, 0.5, 0.1), M.dunkel, x + s * r * 0.9, y - 1.5, z + c * r * 0.9, 0.5, w, 0);
      dazu(S, quader(r * 0.2, 0.18, 0.12), M.orange, x + s * (r + 0.02), y - 0.4, z + c * (r + 0.02), 0, w, 0, false);
      if (i % 2) this.hoefe.dazu(x + s * (r + 0.3), y - 0.4, z + c * (r + 0.3), WARM, 2.6, 0.22);
    }
    // Geländer: Holme als kurze Stücke, Lücken bleiben frei
    const n = Math.round(r * 3.4), frei = (w) => luecken.some(([g, h]) => Math.abs(winkel(w - g)) < h);
    for (let i = 0; i < n; i++) {
      const w = (i / n) * Math.PI * 2, m = w + Math.PI / n, q = r - 0.35;
      if (!frei(w)) dazu(S, box(0.14, 1.15, 0.14, 0.03), i % 4 ? M.dunkel : M.gelb, x + Math.sin(w) * q, y + 0.57, z + Math.cos(w) * q, 0, w, 0, false);
      if (frei(w) || frei(m) || frei(w + (Math.PI * 2) / n)) continue;
      const l = (Math.PI * 2 * q) / n + 0.03;
      for (const [h, d2] of [[1.12, 0.11], [0.62, 0.07]]) dazu(S, quader(l, d2, d2), M.gelb, x + Math.sin(m) * q, y + h, z + Math.cos(m) * q, 0, m, 0, false);
      if (i % 4 === 1) dazu(S, quader(l * 0.8, 0.2, 0.1), M.orange, x + Math.sin(m) * q, y + 0.36, z + Math.cos(m) * q, 0, m, 0, false);
    }
    this.reifen.push({ x, z, r: r - 0.45, y, frei });
  }

  // Stufenweise ansteigender Laufsteg von (z0, y0) nach (z1, y1)
  rampe(x, z0, z1, y0, y1, halb, stufe) {
    const n = Math.round(Math.abs(z1 - z0) / stufe);
    for (let i = 0; i < n; i++) {
      const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n, y = y0 + (y1 - y0) * ((i + (y1 > y0 ? 1 : 0)) / n);
      this.kollisionsBox(x - halb, y - 1, Math.min(a, b) - 0.02, x + halb, y, Math.max(a, b) + 0.02);
    }
    for (let i = 0, k = Math.ceil(Math.abs(z1 - z0) / 4); i < k; i++) {
      const a = z0 + ((z1 - z0) * i) / k, b = z0 + ((z1 - z0) * (i + 1)) / k, ya = y0 + ((y1 - y0) * i) / k, yb = y0 + ((y1 - y0) * (i + 1)) / k;
      for (const s of [-1, 1]) this.kollisionsBox(x + s * halb - 0.12, Math.min(ya, yb) - 0.5, Math.min(a, b), x + s * halb + 0.12, Math.max(ya, yb) + 1.15, Math.max(a, b));
    }
  }

  // Zerklüftete Kulisse ohne Schussprüfung aus der Ferne
  turmFels(...a) {
    return this.fels(felsturm(...a), this.M.stein, false);
  }

  // ================================================================ Höhlen
  baueHoehlen() {
    const S = this.szene;
    // Dunkler Fels ohne Glutadern für Türme und Stalaktiten
    this.M.stein = Object.assign(this.M.fels.clone(), { emissiveIntensity: 0.25 });
    this.M.stein.color.set(0x9a7a68);
    this.M.fels.emissiveIntensity = 0.42;
    this.M.fels.color.set(0xb08a74);
    const h1 = this.fels(hoehlenschale({
      x: 0, y: 8, z: -84, rx: 74, ry: 36, rz: 134, tief: 8, breit: 168, hoch: 62, kachel: 17,
      loch: (x, y, z) => Math.abs(x) < 7.5 && y > -4 && y < 9.5 && (z > 20 || z < -190),
      frei: (x, y, z) => (Math.abs(x) < 14 && y > -8 && y < 14 && (z > 20 || z < -196) ? 0.35 : 1),
    }));
    const h2 = this.fels(hoehlenschale({
      x: 0, y: 10, z: ARENA.z, rx: 64, ry: 36, rz: 54, tief: 7, breit: 130, hoch: 58, kachel: 16,
      loch: (x, y, z) => z > -236 && Math.abs(x) < 7.5 && y > -4 && y < 9.5,
      frei: (x, y, z) => (z > -236 && Math.abs(x) < 14 && y > -8 && y < 14 ? 0.35 : 1),
    }));
    S.add(lavaFlaeche(new THREE.PlaneGeometry(170, 290).rotateX(-Math.PI / 2), 0, SEE, -84, { helligkeit: 1.15, tempo: 1.5 }));
    S.add(lavaFlaeche(new THREE.PlaneGeometry(150, 114).rotateX(-Math.PI / 2), 0, SEE + 0.02, ARENA.z - 6, { helligkeit: 1.15, tempo: 1.5 }));
    // Lavafälle: [Achse z, Winkel, oben, Breite]
    for (const [z, w, y, b] of [[-20, -1.2, 26, 7], [-34, 1.35, 30, 6], [-64, -1.75, 24, 5], [-78, 1.7, 32, 9], [-112, -1.45, 30, 9], [-128, 1.25, 26, 6], [-160, -1.8, 28, 7], [-176, 2.2, 24, 5], [-20, 0.55, 22, 5], [-170, -2.6, 26, 6]]) S.add(lavaRinne(h1, [0, z], w, y, SEE - 1, b * 1.7, 0.01, 1.3));
    for (const [w, y, b] of [[Math.PI, 30, 13], [Math.PI - 0.5, 26, 7], [Math.PI + 0.55, 27, 8], [1.9, 26, 6], [-1.9, 26, 6], [1.1, 22, 5], [-1.05, 24, 5]]) S.add(lavaRinne(h2, [0, ARENA.z], w, y, SEE - 1, b * 1.6, 0.008, 1.3));
    for (const [x, z] of [[-34, -20], [36, -44], [-38, -78], [34, -96], [-40, -130], [46, -150], [-34, -176]]) this.licht(x, -5, z, 210, 58, LAVA);
    for (const [x, z] of [[0, -319], [-54, -262], [54, -262], [-40, -305], [40, -305]]) this.licht(x, -4, z, 190, 60, LAVA);
    // Felsnadeln im See und Stalaktiten
    const r = this.zufall;
    for (const [x, z, a, b, y] of [[-26, -12, 2, 6, -2], [24, 2, 1.6, 5, 1], [30, -26, 2.4, 8, -4], [-32, -44, 2, 7, 2], [-22, -96, 1.8, 6, -5], [20, -88, 1.6, 6, -7], [30, -112, 2, 7, 0], [-34, -112, 3, 9, 4], [-22, -170, 1.8, 6, -4], [22, -168, 2, 7, -6], [56, -170, 3, 9, 3], [-28, -192, 2, 7, 1], [-42, -250, 2.4, 8, 0], [43, -284, 2.4, 8, 1], [-40, -290, 2, 7, -3], [44, -246, 2, 7, -4]]) {
      this.turmFels(x, z, a, b, y, SEE - 2);
      this.turmFels(x + 4 + r() * 3, z + r() * 6 - 3, a * 0.6, b * 0.6, y - 5, SEE - 2);
    }
    for (let i = 0; i < 26; i++) {
      const x = (r() - 0.5) * 100, z = 12 - i * 7.6 - r() * 5, l = 7 + r() * 12;
      this.turmFels(x, z, 2.4 + r() * 2.4, 0.15, 42, 34 - l);
    }
    for (let i = 0; i < 10; i++) {
      const w = i * 0.63 + 0.3;
      this.turmFels(Math.sin(w) * 46, ARENA.z + Math.cos(w) * 38, 2 + r() * 2, 0.15, 44, 32 - r() * 11);
    }
  }

  // ================================================================ A Vorplatz (Bild 1)
  baueVorplatz() {
    const M = this.M, S = this.szene;
    this.boden(-4.6, 4.6, 43, 28);
    this.deckBauen(-10, 12, 28, -4, 0, M.orange);
    this.turmFels(0, 14, 13, 18, -0.6, SEE - 2);
    // Tunnelmund: Gang mit kaltem Licht, davor gestaffelter Panzerrahmen
    for (const s of [-1, 1]) {
      this.block(s * 5.2, 0, 35.5, 1.2, 6.4, 15, M.beton, true, false);
      for (const z of [31.5, 35.5, 39.5]) {
        dazu(S, box(0.7, 5.8, 1, 0.2), M.dunkel, s * 4.5, 2.9, z);
        dazu(S, quader(0.12, 1.8, 0.3), M.tuerkis, s * 4.12, 2.2, z, 0, 0, 0, false);
        dazu(S, box(2.2, 0.7, 1, 0.2), M.dunkel, s * 3.6, 5.6, z, 0, 0, -s * 0.6);
      }
    }
    this.kameraObjekte.push(this.block(0, 6.2, 35.5, 11.6, 0.8, 15, M.dunkel, false, false));
    this.block(0, 0, 43.2, 11.6, 7, 0.8, M.beton, true, false);
    for (const z of [30.5, 34.5, 38.5]) dazu(S, quader(2.6, 0.12, 0.5), M.tuerkis, 0, 6.08, z, 0, 0, 0, false);
    this.licht(0, 4.6, 37, 30, 16, 0xbfeaf4);
    this.licht(0, 4.6, 31, 26, 14, 0xbfeaf4);
    for (const [z, t, b, h, d, mat] of [[28.6, 2.6, 4.7, 6.3, 3, M.orange], [27.2, 1.2, 5.6, 7.4, 2.6, M.orange]]) this.bogen(z, t, b, h, d, mat);
    for (const s of [-1, 1]) {
      // Schräge Außenpfeiler
      dazu(S, box(3, 11.5, 4.2, 0.4), M.weiss, s * 9.4, 5, 28.6, 0, 0, s * 0.16);
      dazu(S, box(1.5, 9, 1, 0.2), M.dunkel, s * 8.9, 5.4, 26.4, 0, 0, s * 0.16);
      dazu(S, quader(0.4, 3.2, 0.16), M.orange, s * 9.2, 4, 25.86, 0, 0, s * 0.16, false);
      this.hoefe.dazu(s * 9.2, 4, 25.6, WARM, 5, 0.4);
      dazu(S, box(3.4, 1.6, 5, 0.3), M.stahl, s * 10, 0.7, 28);
      this.kollisionsBox(s * 9.6 - 2.4, 0, 26, s * 9.6 + 2.4, 8, 31);
      this.trefferObjekte.push(dazu(S, box(4, 9, 3.6), M.dunkel, s * 9.6, 4.5, 28.8));
    }
    dazu(S, box(17, 2.4, 3.4, 0.4), M.weiss, 0, 10.8, 28.4);
    dazu(S, box(8, 1, 1, 0.2), M.dunkel, 0, 10.4, 26.6);
    this.lampe(-3.2, 10.6, 26.1, 2.4, 0.4, 0.2, M.orange, 5);
    this.lampe(3.2, 10.6, 26.1, 2.4, 0.4, 0.2, M.orange, 5);
    // Kistenlager, Laternen, Bodenmarken
    for (const [x, z, d, g] of [[-7.4, 21, 0.1], [-7.6, 18.6, 0.05], [-7.2, 15.6, 1.45], [9.6, 6, 1.5], [9.4, 3.2, 1.6], [3, 39.6, 0.1, false], [-3.1, 40, 0.2, false]]) this.kistenstapel(x, z, d, g !== false);
    this.laterne(-8.6, 11);
    this.laterne(10.6, 13);
    this.vorrat(-6.4, 8, 0);
    this.schraffur(0, 24.6, 9, 1.4);
    this.schraffur(0, -2.6, 4.4, 1.2);
    for (const x of [-2.4, 2.4]) this.linie(x, 11, 0.14, 24);
    this.reling(12, 25.6, 12, -4, 0);
    this.reling(-10, 25.6, -10, -4, 0);
    this.reling(-10, -4, -2.3, -4, 0);
    this.reling(2.3, -4, 12, -4, 0);
    this.pfeiler(-7, 0, -0.6);
    this.pfeiler(9, 0, -0.6);

    // Feste Brücke zur Kuppelplattform, steigt von 0 auf 3
    const z0 = -4, z1 = -40, h = 3, l = Math.hypot(z1 - z0, h), w = Math.atan2(h, z0 - z1), g = new THREE.Group();
    this.rampe(0, z0, z1, 0, h, 2.3, 0.9);
    g.position.set(0, h / 2, (z0 + z1) / 2);
    g.rotation.x = w;
    S.add(g);
    const d = dazu(g, weltUV(quader(4.8, 0.36, l + 0.3), 4), M.deck, 0, -0.19, 0);
    this.trefferObjekte.push(d);
    this.kameraObjekte.push(d);
    dazu(g, weltUV(quader(2.6, 0.03, l), 1.7), M.gitter, 0, 0.004, 0, 0, 0, 0, false);
    for (const s of [-1, 1]) {
      dazu(g, box(0.5, 0.9, l, 0.1), M.stahl, s * 2.55, -0.5, 0);
      dazu(g, quader(0.08, 0.16, l * 0.98), M.orange, s * 2.28, 0.05, 0, 0, 0, 0, false);
      dazu(g, box(0.16, 0.16, l, 0.04), M.dunkel, s * 2.4, 1.15, 0, 0, 0, 0, false);
      dazu(g, quader(0.08, 0.08, l), M.gelb, s * 2.4, 0.65, 0, 0, 0, 0, false);
      for (let k = -l / 2 + 2; k < l / 2; k += 4) {
        dazu(g, box(0.9, 2.3, 1.1, 0.2), M.weiss, s * 2.75, 0.2, k, 0, 0, -s * 0.22);
        dazu(g, box(0.5, 1.2, 0.6, 0.12), M.dunkel, s * 2.5, 1.1, k, 0, 0, s * 0.35);
        dazu(g, quader(0.1, 0.5, 0.5), M.orange, s * 3.2, 0.1, k, 0, 0, -s * 0.22, false);
        for (const q of [-1, 1]) dazu(g, quader(0.08, 0.08, 1.9), M.dunkel, s * 2.4, 0.6, k + 2 + q * 0.1, q * 0.6, 0, 0, false);
      }
    }
    for (const z of [-14, -29]) {
      const y = (z0 - z) / (z0 - z1) * h;
      this.pfeiler(0, z, y - 0.7, 2.8);
      this.licht(0, y + 3, z, 14, 13, WARM);
    }
  }

  // ================================================================ B Kuppelplattform (Bild 2)
  baueKuppelplattform() {
    const M = this.M, S = this.szene, z = -53, y = 3;
    this.rundDeck(0, z, 13.5, y, [[0, 0.2], [Math.PI, 0.2]]);
    this.turmFels(0, z, 8.5, 15, y - 3.2, SEE - 2);
    this.ebene = y;
    this.kuppel1 = new Kuehlkuppel(this, 0, y, z, 10, [-5, -1.6]);
    this.schirm1 = this.terminal(-2, z + 0.4, 0.9);
    this.interaktion(-1.3, z + 0.9, 'Kühlstation 1 aktivieren', () => this.phase === 'kuehl1' && this.erledigt('b1'), () => this.kuppelStarten(1), 2.8);
    for (const [x, zz, d, g] of [[5.6, -56.6, 0.3], [6.8, -53.8, 1.2, false], [-6, -46.6, 0.8], [4.6, -59, 0.1, false]]) this.kistenstapel(x, zz, d, g !== false);
    this.vorrat(6.6, -50.4, 40, y);
    for (const [x, zz] of [[-8.6, -60], [8.6, -46]]) this.poller(x, y, zz, true);
    this.ebene = 0;

    // Treppe hinab zum Anleger
    this.rampe(0, -66, -71.6, y, 0, 2.6, 0.7);
    for (let i = 0; i < 8; i++) {
      const s = -66 - i * 0.7, h = y - (i * y) / 8;
      dazu(S, weltUV(box(5.2, 0.36, 0.86, 0.05), 3, 0, h, s), M.deck, 0, h - 0.18, s - 0.35);
      for (const q of [-1, 1]) dazu(S, quader(0.6, 0.06, 0.05), M.orange, q * 2.1, h - 0.1, s - 0.8, 0, 0, 0, false);
    }
    const w = Math.atan2(3, 5.6), l = Math.hypot(3, 5.6) + 0.6;
    for (const q of [-1, 1]) {
      dazu(S, box(0.4, 1, l, 0.1), M.stahl, q * 2.7, 1.2, -68.8, -w);
      for (const h of [2.6, 2.1]) dazu(S, quader(0.1, 0.1, l), h > 2.5 ? M.dunkel : M.gelb, q * 2.6, h, -68.8, -w, 0, 0, false);
      for (let i = 0; i < 4; i++) dazu(S, box(0.14, 1.2, 0.14, 0.03), M.dunkel, q * 2.6, 3.4 - i * 0.92 - 0.2, -66.6 - i * 1.6);
    }
    this.deckBauen(-6.5, 6.5, -71.4, -82, 0, M.orange);
    this.turmFels(0, -76, 5, 9, -0.6, SEE - 2);
    this.reling(-6.5, -71.4, -6.5, -82, 0);
    this.reling(6.5, -71.4, 6.5, -82, 0);
    this.reling(-6.5, -71.4, -2.8, -71.4, 0);
    this.reling(2.8, -71.4, 6.5, -71.4, 0);
    this.reling(-6.5, -82, -3.7, -82, 0);
    this.reling(3.7, -82, 6.5, -82, 0);
    this.schraffur(0, -81.2, 6.6, 1);
    this.poller(-5.4, 0, -80.6, true);
    this.poller(5.4, 0, -80.6);
    this.vorrat(5, -74, 40);
    this.bruecke1 = new Schildbruecke(this, 'z', 0, -86.1, -117.9);
  }

  // ================================================================ C Zentralstation
  baueZentrale() {
    const M = this.M, S = this.szene;
    this.deckBauen(-20, 20, -122, -158, 0, M.orange);
    this.turmFels(-6, -141, 14, 22, -0.6, SEE - 2);
    this.turmFels(11, -146, 10, 15, -0.7, SEE - 2);
    for (const [x, z] of [[-17.6, -125], [17.6, -125], [17.6, -155.4]]) this.pfeiler(x, z, -0.6);
    this.reling(-20, -122, -3.7, -122, 0);
    this.reling(3.7, -122, 20, -122, 0);
    this.reling(-20, -122, -20, -158, 0);
    this.reling(20, -122, 20, -130.6, 0);
    this.reling(20, -135.4, 20, -158, 0);
    this.reling(-20, -158, -6.2, -158, 0);
    this.reling(6.2, -158, 20, -158, 0);
    this.kollisionsBox(19.9, 0, -135.4, 20.1, 1.1, -130.6); // Gleistor: das Modul fährt hindurch
    this.stationsturm(-12, -145, 5.4, 0, 1);
    this.kuppel2 = new Kuehlkuppel(this, 11.5, 0, -149, 7.4, [2, -1.4]);
    this.schirm2 = this.terminal(10.2, -147.6, -0.5);
    this.interaktion(9.6, -146.6, 'Kühlstation 2 aktivieren', () => this.phase === 'kuehl2' && this.erledigt('c2'), () => this.kuppelStarten(2), 2.8);

    // Gleis und Transportmodul
    const weg = [[2, -133], [38, -133], [38, -180.4]];
    for (const s of [-1, 1]) {
      dazu(S, box(18, 0.08, 0.18, 0.03), M.metall, 11, 0.05, -133 + s * 1.1, 0, 0, 0, false);
      dazu(S, box(20.4, 0.5, 0.5, 0.08), M.stahl, 30.2, -0.3, -133 + s * 1.1);
      dazu(S, box(0.5, 0.5, 48.6, 0.08), M.stahl, 38 + s * 1.1, -0.3, -157.6);
    }
    for (let x = 22; x < 40; x += 2) dazu(S, quader(0.4, 0.2, 3), M.dunkel, x, -0.55, -133);
    for (let z = -135; z > -181; z -= 2) dazu(S, quader(3, 0.2, 0.4), M.dunkel, 38, -0.55, z);
    for (const [x, z] of [[29, -133], [38, -133], [38, -150], [38, -167]]) this.pfeiler(x, z, -0.6);
    this.schraffur(2, -135.4, 6, 0.7);
    this.schraffur(2, -130.6, 6, 0.7);
    this.modul = new Transportmodul(this, weg);
    // Verladebrücke über dem Modul
    for (const x of [-1.4, 5.4]) for (const z of [-136, -130]) dazu(S, box(0.5, 5.4, 0.5, 0.1), M.weiss, x, 2.7, z);
    for (const z of [-136, -130]) {
      dazu(S, box(7.6, 0.7, 0.8, 0.15), M.weiss, 2, 5.5, z);
      dazu(S, quader(2.4, 0.16, 0.86), M.orange, 2, 5.5, z, 0, 0, 0, false);
      for (const x of [-1.4, 5.4]) this.kollisionsBox(x - 0.28, 0, z - 0.28, x + 0.28, 5, z + 0.28);
    }
    dazu(S, box(1.2, 0.8, 7, 0.2), M.dunkel, 2, 5.7, -133);
    this.schlauch = dazu(S, zylinder(0.2, 0.2, 2.2, 14), M.tuerkis, 2, 4.2, -133, 0, 0, 0, false);
    this.schlauch.userData.dynamisch = true;
    this.isolierrohr([[2, 6, -136], [2, 6.6, -140], [8, 6.6, -146], [13.5, 6, -150.4]], 0.32, 4);
    this.schirmModul = this.terminal(-2.6, -137.6, -0.6);
    this.interaktion(-3, -138.4, 'Beladung des Transportmoduls starten', () => this.phase === 'modul', () => this.beladungStarten(), 2.8);

    for (const [x, z, d] of [[-15, -127, 0.1], [-12.6, -127.6, 1.5], [14, -127, 0.2], [15.6, -138.6, 1.5], [-6, -153.6, 0.1], [5, -141.4, 0.1]]) this.kistenstapel(x, z, d);
    this.vorrat(-16.8, -134, 30);
    this.vorrat(6, -155.6, 30);
    this.laterne(-8, -125);
    this.laterne(8.4, -125);
    this.laterne(-17.6, -155);
    this.schraffur(0, -122.9, 6.6, 1);
    this.schraffur(0, -157, 11, 1);
    this.licht(0, 7, -133, 40, 24, 0xffe0c0);
  }

  // Gestufter Forschungsturm mit Fensterband und Lichtleisten
  stationsturm(x, z, r, y, k) {
    const M = this.M, S = this.szene, t = (r0, r1, h, y0, mat, n = 8) => dazu(S, weltUV(zylinder(r0 * k, r1 * k, h * k, n), 5), mat, x, y + (y0 + h / 2) * k, z, 0, Math.PI / 8, 0);
    t(r, r * 0.92, 4.4, 0, M.weiss);
    t(r * 1.2, r * 1.06, 1.1, 4.4, M.dunkel);
    t(r * 1.02, r * 1.02, 1.9, 5.5, M.fenster, 16);
    t(r * 1.1, r * 1.24, 0.7, 7.4, M.weiss);
    t(r * 1.24, r * 0.8, 1.2, 8.1, M.weiss);
    t(r * 0.7, r * 0.62, 7, 9.3, M.dunkel);
    t(r * 0.86, r * 0.86, 0.8, 12, M.weiss);
    t(r * 0.8, r * 0.84, 1.5, 16.2, M.weiss);
    t(r * 0.72, r * 0.72, 1.3, 17.7, M.fenster, 16);
    t(r * 0.86, r * 0.5, 1.2, 19, M.weiss);
    for (let i = 0; i < 8; i++) {
      const w = (i / 8) * Math.PI * 2, s = Math.sin(w), c = Math.cos(w);
      dazu(S, box(1 * k, 7.6 * k, 0.9 * k, 0.2), M.weiss, x + s * r * 0.98 * k, y + 3.8 * k, z + c * r * 0.98 * k, 0, w, 0);
      dazu(S, quader(0.22 * k, 1.9 * k, 0.1), i % 2 ? M.orange : M.tuerkis, x + s * (r * 0.98 + 0.5) * k, y + 2.4 * k, z + c * (r * 0.98 + 0.5) * k, 0, w, 0, false);
      dazu(S, quader(0.2 * k, 4.4 * k, 0.14), i % 2 ? M.tuerkis : M.orange, x + s * r * 0.64 * k, y + 14.4 * k, z + c * r * 0.64 * k, 0, w, 0, false);
      dazu(S, box(0.4 * k, 2.1 * k, 0.4 * k), M.dunkel, x + s * r * 1.04 * k, y + 6.45 * k, z + c * r * 1.04 * k, 0, w, 0);
    }
    for (let i = 0; i < 24; i++) {
      const w = (i / 24) * Math.PI * 2;
      for (const [q, y0, h] of [[1.03, 6.45, 1.9], [0.73, 18.35, 1.3]]) dazu(S, quader(0.1 * k, h * k, 0.16 * k), M.dunkel, x + Math.sin(w) * r * q * k, y + y0 * k, z + Math.cos(w) * r * q * k, 0, w, 0, false);
    }
    for (const [a, b, h] of [[0.6, 0.3, 7], [-0.8, -0.4, 5], [0.1, -0.9, 9]]) dazu(S, zylinder(0.09 * k, 0.03, h * k, 6), M.metall, x + a * k, y + (20 + h / 2) * k, z + b * k);
    if (k === 1) {
      this.kreise.push({ x, z, r: r + 0.5, oben: 99, aus: false });
      const h = new THREE.Mesh(zylinder(r + 0.3, r + 0.3, 20, 12), M.dunkel);
      h.visible = false;
      h.position.set(x, y + 10, z);
      S.add(h);
      this.trefferObjekte.push(h);
      this.kameraObjekte.push(h);
      // Eingang und Funkschüssel
      const g = new THREE.Group();
      g.position.set(x + 1.6, y, z + r - 0.1);
      g.rotation.y = 0.3;
      S.add(g);
      dazu(g, box(3.6, 3.8, 1.2, 0.4), M.dunkel, 0, 1.9, 0);
      dazu(g, quader(2, 2.8, 0.1), M.tuerkis, 0, 1.5, 0.6, 0, 0, 0, false);
      for (const q of [-0.5, 0.5]) dazu(g, quader(0.08, 2.8, 0.14), M.dunkel, q, 1.5, 0.62);
      const sch = new THREE.Group();
      sch.position.set(x - r * 0.9, y + 11, z + 1);
      sch.rotation.set(-0.7, -0.6, 0);
      S.add(sch);
      dazu(sch, new THREE.SphereGeometry(2.3, 28, 10, 0, Math.PI * 2, 0, 0.95).rotateX(Math.PI).translate(0, 2.2, 0), M.ring);
      dazu(sch, zylinder(0.05, 0.05, 2.2, 6), M.metall, 0, 1.2, 0);
      dazu(sch, zylinder(0.3, 0.3, 1.6, 10), M.dunkel, 0, -0.7, 0);
      this.licht(x + 3, y + 3, z + r + 2, 26, 14, 0x9ae8f4);
    }
    this.hoefe.dazu(x, y + 6.4 * k, z, 0xffd8a0, 14 * k, 0.22);
    this.hoefe.dazu(x, y + 18.4 * k, z, 0xffd8a0, 9 * k, 0.25);
  }

  // ================================================================ D/E Bruchfeld und Anleger
  baueBruchfeld() {
    const M = this.M, S = this.szene, { x, z0, b } = FELD;
    this.platten = PLATTEN.flatMap((reihe, i) => [...reihe].map((a, k) => new Bruchplatte(this, x[k], z0 - i * b, b, a === 'x', i * 3 + k)));
    // Tragseile und Träger tief unter den Platten
    for (const s of [-1, 1]) dazu(S, box(0.7, 0.7, 29, 0.12), M.stahl, s * 7.1, -1.6, -172.4);
    for (let i = 0; i <= 7; i++) dazu(S, box(14.4, 0.4, 0.4, 0.08), M.dunkel, 0, -1.7, -158.2 - i * 4.05);
    for (const z of [-165, -179.5]) for (const s of [-1, 1]) this.pfeiler(s * 7.1, z, -2, 1.7);
    this.deckBauen(-9, 8, -186.8, -198.4, 0, M.orange);
    this.turmFels(-1, -193, 7, 12, -0.6, SEE - 2);
    this.reling(-9, -186.8, -9, -198, 0);
    this.reling(-9, -186.8, -6.2, -186.8, 0);
    this.reling(6.2, -186.8, 8, -186.8, 0);
    this.reling(8, -186.8, 8, -188.3, 0);
    this.reling(8, -195.7, 8, -198, 0);
    this.vorrat(-7.4, -189, 40);
    this.poller(-7.8, 0, -195.4, true);
    this.kistenstapel(-6.6, -192.4, 1.5);
    dazu(S, quader(1, 0.014, 6.6), M.warn, 7.2, 0.014, -192, 0, 0, 0, false);
    this.bruecke2 = new Schildbruecke(this, 'x', -192, 12.1, 24.9, { tempo: 2.4 });
    // Kühlstation 3
    this.rundDeck(38, -192, 9.6, 0, [[-Math.PI / 2, 0.42], [0, 0.34]]);
    this.deckBauen(29, 31.4, -188.4, -195.6, 0, M.orange);
    this.turmFels(38, -192, 6, 11, -3.4, SEE - 2);
    this.kuppel3 = new Kuehlkuppel(this, 38, 0, -193, 7.6, [2.6, -1.6]);
    this.schirm3 = this.terminal(37.4, -193, -0.6);
    this.interaktion(36.8, -192.2, 'Kühlstation 3 aktivieren', () => this.phase === 'kuehl3' && this.erledigt('e2'), () => this.kuppelStarten(3), 2.8);
    this.vorrat(35, -185.6, 40);
    this.kistenstapel(43.8, -187.6, 0.7);
    // Wand der Reaktorkammer mit Panzertor
    this.torwand(-198.8, -14, 14, -4, 13, 0, 0, 1.8);
    this.torReaktor = this.tor(0, -198.8, 'x', { massiv: true });
    this.bogen(-197.6, 0.9, 3.4, 5.4, 1.8, M.orange);
    for (const s of [-1, 1]) {
      dazu(S, box(2.6, 18, 3, 0.4), M.weiss, s * 11, 4, -198, 0, 0, s * 0.1);
      dazu(S, quader(0.4, 4, 0.2), M.orange, s * 10.8, 5, -196.4, 0, 0, s * 0.1, false);
      this.hoefe.dazu(s * 10.8, 5, -196, WARM, 6, 0.35);
      this.lampe(s * 6.4, 7.4, -197.7, 1.8, 0.4, 0.2, M.tuerkis, 3);
    }
    dazu(S, box(24, 2.4, 3, 0.4), M.weiss, 0, 12.6, -198.2);
    this.licht(0, 6, -194, 30, 18, 0xffd0a0);
  }

  // ================================================================ F Druckschleuse
  baueSchleuse() {
    const M = this.M, S = this.szene;
    this.boden(-6, 6, -198.4, -236);
    for (const s of [-1, 1]) {
      this.block(s * 6.6, 0, -215.8, 1.2, 8, 34, M.dunkel, true, false);
      for (let z = -203; z > -231; z -= 5.4) dazu(S, weltUV(box(0.4, 4.4, 4.9, 0.2), 2.6, 0, 0, z), M.weiss, s * 5.9, 3, z);
      for (let z = -205.7; z > -230; z -= 5.4) {
        dazu(S, box(0.7, 6.4, 0.6, 0.15), M.dunkel, s * 5.7, 3.2, z);
        dazu(S, quader(0.1, 2.2, 0.24), M.tuerkis, s * 5.32, 2.8, z, 0, 0, 0, false);
        this.hoefe.dazu(s * 5, 2.8, z, 0x5fe8f0, 2.4, 0.25);
      }
    }
    this.kameraObjekte.push(this.block(0, 7.4, -215.8, 14, 0.8, 34, M.dunkel, false, false));
    for (const z of [-207, -216, -225]) {
      this.bogen(z, 0.8, 5.4, 7, 0.8, M.orange);
      dazu(S, quader(2.4, 0.12, 0.6), M.tuerkis, 0, 7.3, z - 4, 0, 0, 0, false);
      this.licht(0, 5.4, z - 4, 24, 13, 0xbfe4f0);
    }
    this.isolierrohr([[-4.6, 6.4, -200], [-4.6, 6.4, -230]], 0.4, 5);
    this.vorrat(4, -212, 0);
    this.vorrat(4, -219, 0);
    this.roste(0, [[0, -216, 5, 22]]);
  }

  // ================================================================ G Reaktorkammer (Bild 3)
  baueArena() {
    const M = this.M, S = this.szene, { z: az, r } = ARENA;
    // Boden mit rundem Aufzug in der Mitte
    const b = dazu(S, weltUV(new THREE.RingGeometry(LIFT, r + 1.4, 90, 3).rotateX(-Math.PI / 2), 6, 0, 0, az), M.arena, 0, 0, az, 0, 0, 0, false);
    this.lift = new THREE.Group();
    this.lift.position.set(0, 0, az);
    this.lift.userData.dynamisch = true;
    S.add(this.lift);
    const lp = dazu(this.lift, weltUV(zylinder(LIFT - 0.1, LIFT - 0.04, 0.5, 48), 3), M.deck, 0, -0.25, 0);
    dazu(this.lift, new THREE.RingGeometry(LIFT - 0.7, LIFT - 0.5, 60).rotateX(-Math.PI / 2), M.orange, 0, 0.012, 0, 0, 0, 0, false);
    this.liftRing = M.tuerkis.clone();
    this.liftRing.emissiveIntensity = 0.1;
    dazu(this.lift, new THREE.RingGeometry(1.2, 1.5, 48).rotateX(-Math.PI / 2), this.liftRing, 0, 0.014, 0, 0, 0, 0, false);
    for (const o of [b, lp]) {
      this.trefferObjekte.push(o);
      this.kameraObjekte.push(o);
    }
    dazu(S, weltUV(zylinder(LIFT + 0.04, LIFT + 0.04, 14, 48, true), 4), M.wandInnen, 0, -7, az, 0, 0, 0, false);
    for (const y of [-2, -5, -8]) dazu(S, new THREE.TorusGeometry(LIFT, 0.07, 6, 48).rotateX(Math.PI / 2), M.orange, 0, y, az, 0, 0, 0, false);
    this.licht(0, -4, az, 0, 10, WARM);

    for (const q of [9, 17, 27]) {
      dazu(S, new THREE.RingGeometry(q - 0.14, q + 0.14, 90).rotateX(-Math.PI / 2), M.dunkel, 0, 0.008, az, 0, 0, 0, false);
      dazu(S, new THREE.RingGeometry(q + 0.3, q + 0.42, 90).rotateX(-Math.PI / 2), M.strich, 0, 0.01, az, 0, 0, 0, false);
    }
    for (let i = 0; i < 16; i++) {
      const w = (i / 16) * Math.PI * 2, s = Math.sin(w), c = Math.cos(w);
      dazu(S, weltUV(quader(3, 0.02, 7), 1.7), M.gitter, s * 22, 0.01, az + c * 22, 0, w, 0, false);
      dazu(S, quader(0.14, 0.024, 6), M.orange, s * 22 + c * 1.8, 0.012, az + c * 22 - s * 1.8, 0, w, 0, false);
      dazu(S, quader(0.08, 0.012, 17), M.dunkel, Math.sin(w + 0.196) * 18, 0.006, az + Math.cos(w + 0.196) * 18, 0, w + 0.196, 0, false);
      if (i % 2) dazu(S, quader(1.6, 0.02, 0.3), M.orange, s * 12.6, 0.012, az + c * 12.6, 0, w, 0, false);
    }
    // Unterbau, Randbrüstung mit Leuchtkästen
    dazu(S, zylinder(r * 0.72, r + 1.4, 4, 72, true), M.ring, 0, -2.2, az);
    this.turmFels(0, az, 20, 30, -3.4, SEE - 2, 14);
    this.reifen.push({ x: 0, z: az, r: r - 1.2, y: 0, frei: (w) => this.phase !== 'boss' && this.phase !== 'ausgang' && Math.abs(winkel(w)) < 0.075 });
    for (let i = 0; i < 40; i++) {
      const w = ((i + 0.5) / 40) * Math.PI * 2, s = Math.sin(w), c = Math.cos(w);
      if (Math.abs(winkel(w)) < 0.12) continue;
      const g = new THREE.Group();
      g.position.set(s * r, 0, az + c * r);
      g.rotation.y = w;
      S.add(g);
      dazu(g, box(4.3, 0.16, 0.2, 0.04), M.dunkel, 0, 1.2, 0, 0, 0, 0, false);
      dazu(g, quader(4.3, 0.08, 0.08), M.gelb, 0, 0.7, 0, 0, 0, 0, false);
      dazu(g, box(0.5, 1.3, 0.5, 0.1), M.weiss, 0, 0.6, 0);
      if (i % 2) {
        dazu(g, box(2.8, 1, 0.8, 0.2), M.dunkel, 0, 0.5, 0.2);
        dazu(g, quader(1.5, 0.3, 0.1), M.orange, 0, 0.55, -0.22, 0, 0, 0, false);
      }
    }
    // Kuppelgerüst: schräge Rippen tragen den Lichtring (Bild 3)
    for (let i = 0; i < 10; i++) {
      const w = ((i + 0.5) / 10) * Math.PI * 2, g = new THREE.Group();
      g.position.set(Math.sin(w) * (r + 5), 0, az + Math.cos(w) * (r + 5));
      g.rotation.y = w + Math.PI;
      S.add(g);
      for (const [y, z, l, rx, bb] of [[-6, 0, 18, 0, 3.4], [6.6, 0.9, 9.6, 0.2, 3], [14.6, 4.2, 9.4, 0.55, 2.7], [20.6, 9.6, 8.4, 0.98, 2.4]]) {
        dazu(g, box(bb, l, 2.2, 0.35), M.weiss, 0, y, z, rx);
        dazu(g, box(bb * 0.5, l * 0.94, 2.7, 0.25), M.dunkel, 0, y, z, rx);
      }
      dazu(g, quader(0.4, 3.4, 0.2), i % 2 ? M.orange : M.tuerkis, 0, 5.4, 2.1, 0.2, 0, 0, false);
      dazu(g, quader(0.4, 3, 0.2), M.orange, 0, 14, 5.4, 0.55, 0, 0, false);
      this.hoefe.dazu(Math.sin(w) * (r + 2.6), 5.4, az + Math.cos(w) * (r + 2.6), i % 2 ? WARM : 0x9ae8f4, 4.5, 0.3);
    }
    for (const [q, y, d] of [[27.5, 23, 1.5], [21, 25.6, 0.9]]) {
      dazu(S, new THREE.TorusGeometry(q, d, 8, 90).rotateX(Math.PI / 2).scale(1, 0.8, 1), M.dunkel, 0, y, az);
      dazu(S, new THREE.TorusGeometry(q, d * 0.8, 6, 90).rotateX(Math.PI / 2), M.weiss, 0, y + d * 0.7, az);
      for (let i = 0; i < 20; i++) {
        const w = (i / 20) * Math.PI * 2;
        dazu(S, quader(q * 0.17, 0.24, 0.5), i % 5 < 3 ? M.kalt : M.orange, Math.sin(w) * (q - 0.2), y - d * 0.82, az + Math.cos(w) * (q - 0.2), 0, w, 0, false);
      }
    }
    this.licht(0, 19, az, 120, 60, 0xffdcc0);
    this.licht(-18, 9, az + 12, 30, 34, 0xcfeaf4);
    this.licht(18, 9, az + 12, 30, 34, 0xcfeaf4);
    // Bernsteinfarbene Reaktorsäulen am Rand
    for (const w of [0.5, 1.35, 2.2, -0.5, -1.35, -2.2]) {
      const x = Math.sin(w) * (r - 3.4), z = az + Math.cos(w) * (r - 3.4), t = (r0, r1, y0, y1, mat) => dazu(S, zylinder(r0, r1, y1 - y0, 20), mat, x, (y0 + y1) / 2, z);
      t(1.9, 1.7, 0, 1.2, M.dunkel);
      t(1.5, 1.4, 1.2, 3.2, M.weiss);
      t(1.05, 1.05, 3.2, 7.6, M.bernstein);
      t(1.5, 1.8, 7.6, 8.6, M.weiss);
      t(1.8, 1.2, 8.6, 9.6, M.dunkel);
      for (let k = 0; k < 5; k++) dazu(S, new THREE.TorusGeometry(1.12, 0.09, 6, 24).rotateX(Math.PI / 2), M.dunkel, x, 3.8 + k * 0.8, z);
      for (let k = 0; k < 4; k++) dazu(S, box(0.24, 4.6, 0.24), M.metall, x + Math.sin(k * 1.571 + w) * 1.35, 5.4, z + Math.cos(k * 1.571 + w) * 1.35);
      this.kreise.push({ x, z, r: 1.9, oben: 99, aus: false });
      const h = new THREE.Mesh(zylinder(1.7, 1.7, 9.6, 10), M.dunkel);
      h.visible = false;
      h.position.set(x, 4.8, z);
      S.add(h);
      this.trefferObjekte.push(h);
      this.kameraObjekte.push(h);
      this.hoefe.dazu(x, 5.4, z, WARM, 7, 0.32);
      this.licht(x * 0.88, 5, az + (z - az) * 0.88, 34, 18, 0xffa040);
    }
    // Niedrige Panzersperren als Deckung (Bild 3, vorn)
    for (const [x, dz, d] of [[-13, 17, 0.2], [13, 17, -0.2], [-20, -2, 1.4], [20, -2, 1.75], [-11, -19, -0.3], [11, -19, 0.3]]) {
      const g = new THREE.Group();
      g.position.set(x, 0, az + dz);
      g.rotation.y = d;
      S.add(g);
      const m = dazu(g, box(4, 1.7, 1.2, 0.35), M.dunkel, 0, 0.85, 0);
      dazu(g, box(1.2, 1.9, 1.6, 0.3), M.weiss, -1.6, 0.9, 0);
      dazu(g, box(1.2, 1.9, 1.6, 0.3), M.weiss, 1.6, 0.9, 0);
      for (const q of [-1, 1]) dazu(g, quader(0.24, 0.9, 1.68), M.orange, q * 1.6, 0.95, 0, 0, 0, 0, false);
      this.trefferObjekte.push(m);
      this.kameraObjekte.push(m);
      const c = Math.abs(Math.cos(d)), s = Math.abs(Math.sin(d));
      this.kollisionsBox(x - 2 * c - 0.7 * s, 0, az + dz - 2 * s - 0.7 * c, x + 2 * c + 0.7 * s, 1.8, az + dz + 2 * s + 0.7 * c);
    }
    this.torwand(az + r + 1.6, -9, 9, 0, 13, 0, 0);
    this.torArena = this.tor(0, az + r + 1.6, 'x', { massiv: true, offen: true });
    for (const [x, z] of [[-26, az + 14], [26, az + 14], [-25, az - 13], [25, az - 13]]) this.vorrat(x, z, 30);

    this.koloss = new Magmakoloss(this, ARENA);
    this.feinde.push(this.koloss);
    for (const m of this.koloss.trefferMeshes) this.trefferObjekte.push(m);
    this.interaktionen.push({ ort: V(0, 0, az), radius: 3.2, text: 'Reaktoraufzug hinabfahren', aktiv: () => this.phase === 'ausgang', ausloesen: () => this.abfahrtBeginnen() });
  }

  // Unerreichbare Nachbarstationen und Leitungen im Dunst
  baueFerne() {
    const M = this.M, S = this.szene;
    for (const [x, z, y, k] of [[-46, -96, 3, 0.8], [52, -72, 6, 0.9], [-50, -168, 5, 0.75], [50, -118, 9, 0.6]]) {
      dazu(S, zylinder(9, 11, 1.4, 32), M.dunkel, x, y - 0.8, z);
      for (let i = 0; i < 12; i++) dazu(S, quader(1.8, 0.24, 0.2), M.orange, x + Math.sin(i * 0.5236) * 11.4, y - 0.4, z + Math.cos(i * 0.5236) * 11.4, 0, i * 0.5236, 0, false);
      dazu(S, zylinder(11.4, 11.4, 0.8, 32), M.weiss, x, y - 0.35, z);
      this.turmFels(x, z, 6, 11, y - 1.4, SEE - 2);
      this.stationsturm(x, z, 5, y, k);
    }
    for (const [a, b] of [[[-10, 8, -16], [-46, 9, -90]], [[12, 7, -8], [52, 12, -66]], [[-20, 9, -150], [-50, 10, -166]]]) haengekabel(S, M.kabel, a, b, 5, 0.12);
    for (let i = 0; i < 14; i++) {
      const w = i * 1.9, r = 5 + (i % 4) * 4, m = dazu(S, felsbrocken(1.4 + (i % 3)), M.stein, Math.sin(w) * r + (i % 2 ? 24 : -24), SEE + 0.3, -10 - i * 13);
      m.rotation.set(w, w * 2, 0);
    }
  }

  baueStimmung() {
    this.teilchen.push(
      new Schwebeteilchen(this.szene, { anzahl: 620, bereich: 38, farbe: 0xff8a34, groesse: 0.05, wind: [0.2, 1, 0.1], wirbel: 1.4, staerke: 1, funkeln: 1 }),
      new Schwebeteilchen(this.szene, { anzahl: 420, bereich: 34, farbe: 0xc8a898, groesse: 0.028, wind: [0.1, 0.25, 0.08], staerke: 0.3 })
    );
    const az = ARENA.z, q = [];
    for (const [x, z] of [[-14, -14], [15, -24], [-18, -50], [19, -64], [-12, -92], [13, -104], [-26, -128], [27, -146], [-14, -166], [14, -176], [-22, -186], [24, -178], [26, -204]]) q.push([x, SEE, z, 5, 22, 0.1]);
    for (let i = 0; i < 9; i++) q.push([Math.sin(i * 0.7) * 43, SEE, az + Math.cos(i * 0.7) * 43, 5, 26, 0.12]);
    for (const w of [0.5, 1.35, 2.2, -0.5, -1.35, -2.2]) q.push([Math.sin(w) * 31.6, 9.4, az + Math.cos(w) * 31.6, 1, 6, 0.16]);
    q.push([-8, 0, 25, 1, 5, 0.1], [9, -1, -4, 1.4, 6, 0.1], [-18, 0, -140, 1.2, 6, 0.1], [6, 0, -200, 1.2, 5, 0.1]);
    this.dampf = new Dampf(this.szene, q, 0xc88a6c);
    this.spiegel = [[-10, 12, 28, -4, 1e9, -12], [-20, 20, -122, -158, -106, -160], [-36, 36, az + 36, az - 36, -222, -1e9]].map(([x0, x1, z0, z1, ab, bis]) => ({ m: bodenSpiegel(this.szene, x0, x1, z0, z1, 0.03, 0.55), ab, bis }));
  }

  material() {
    super.material();
    const leuchte = (color, emissive, emissiveIntensity) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity });
    this.M.ring = Object.assign(this.M.weiss.clone(), { side: THREE.DoubleSide });
    this.M.fenster = leuchte(0x3a2a1a, 0xffc888, 0.62);
    this.M.arena = this.M.boden.clone();
    this.M.arena.color.set(0x5a524c);
    this.M.kalt = leuchte(0x304048, 0xc8f0ff, 1.6);
    this.M.bernstein = leuchte(0x50300c, 0xffa428, 1.7);
  }

  // ================================================================ Physik
  grundHoehe() {
    return -60;
  }

  bodenHoehe(x, z, y) {
    const h = super.bodenHoehe(x, z, y), d = Math.hypot(x - ARENA.x, z - ARENA.z);
    if (d < LIFT && this.liftY < 0) return Math.max(h, this.liftY);
    return h < 0 && y > -0.6 && d < ARENA.r + 1.4 ? 0 : h;
  }

  kollidieren(p, r, hoehe) {
    super.kollidieren(p, r, hoehe);
    // Runde Geländer halten alles auf, was nicht darüberspringt
    for (const k of this.reifen) {
      const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz), max = k.r - r;
      if (d <= max || d > k.r + 0.7 || p.y < k.y - 0.5 || p.y > k.y + (k.x || k.r < 20 ? 0.75 : 9) || k.frei(Math.atan2(dx, dz))) continue;
      p.x = k.x + (dx / d) * max;
      p.z = k.z + (dz / d) * max;
    }
    if (this.liftY < -0.4) {
      const dx = p.x, dz = p.z - ARENA.z, d = Math.hypot(dx, dz), max = LIFT - 0.1 - r;
      if (d > max && d < LIFT + 2) {
        p.x = (dx / d) * max;
        p.z = ARENA.z + (dz / d) * max;
      }
    }
  }

  punktInWand(p) {
    if (super.punktInWand(p)) return true;
    if (this.runde.some((k) => p.y < k.y && p.y > k.y - 0.7 && Math.hypot(p.x - k.x, p.z - k.z) < k.r)) return true;
    return p.y < 0 && p.y > -0.7 && Math.hypot(p.x - ARENA.x, p.z - ARENA.z) < ARENA.r;
  }

  get kuppeln() {
    return [this.kuppel1, this.kuppel2, this.kuppel3];
  }

  hitzeLast(z, p) {
    if (z > 24 || z < -197 || ['sieg', 'ausgang', 'boss'].includes(this.phase) || this.kuppeln.some((k) => k.an && k.drin(p))) return 0;
    return [this.bruecke1, this.bruecke2].some((b) => b.faehrt && b.drauf(p)) ? 1 / 38 : 1 / 80;
  }

  // ================================================================ Missionsablauf
  get auftrag() {
    const m = this.modul;
    switch (this.phase) {
      case 'bruecke': return 'Überquere die Brücke zur ersten Forschungsplattform.';
      case 'kuehl1': return this.erledigt('b1') ? 'Aktiviere Kühlstation 1 unter der Kuppel.' : 'Säubere die Plattform von Wachmaschinen.';
      case 'schiene1': return 'Fahre mit der Schildbrücke zur Zentralstation – bleib auf der türkisen Seite.';
      case 'kuehl2': return this.erledigt('c2') ? 'Aktiviere Kühlstation 2 der Zentralstation.' : 'Schalte die Wachen der Zentralstation aus.';
      case 'modul': return 'Starte die Beladung des Transportmoduls.';
      case 'verteidigen': return `Verteidige das Transportmodul! Beladung ${Math.floor(m.ladung * 100)} % · Hülle ${Math.ceil(m.leben)} %`;
      case 'bruchfeld': return 'Überquere das Plattenfeld. Rissige, glühende Platten brechen ein.';
      case 'schiene2': return 'Folge dem Transportmodul mit der zweiten Schildbrücke.';
      case 'kuehl3': return this.erledigt('e2') ? 'Aktiviere Kühlstation 3.' : 'Säubere die dritte Kühlplattform.';
      case 'reaktor': return 'Kehre zurück und betritt die zentrale Reaktorkammer.';
      case 'boss': {
        const k = this.koloss;
        if (k.zustand === 'ueberhitzt') return k.phase2 ? 'Zusammengebrochen: Feuer in den Schlund!' : 'Überhitzt: Zerstöre die ausgefahrenen Kühlmodule an seinen Seiten!';
        return k.phase2 ? 'Seine Kühlung ist zerstört. Feuere in den glühenden Schlund.' : 'Weiche aus, bis der Magmakoloss überhitzt. Treffer in den Schlund heizen ihn schneller auf.';
      }
      case 'ausgang': return 'Nimm den Reaktoraufzug in der Mitte der Kammer.';
      default: return 'Magmastrom überquert.';
    }
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten('hoehle');
    if (this.checkpoint !== 'start') {
      this.anzug('Checkpoint geladen. Kühlsystem bereit.', 3000);
      return;
    }
    this.anzug('Wärmeschleuse passiert. Vor uns: ein Magmastrom. Breite über hundert Meter.', 5500);
    this.nach(6, () => this.taven('Wer baut denn hier ein Forschungszentrum? … Ach ja. Wir.', 4500));
    this.nach(11, () => this.hinweis('Über dem Magma sinkt der Kühlvorrat. Aktive Kühlkuppeln füllen ihn wieder auf.', 7000));
  }

  checkpointAnwenden(cp) {
    const stufe = STUFEN.indexOf(cp), erledigt = (...ids) => ids.forEach((id) => this.ausgeloest.add(id));
    const an = (n) => {
      this.kuppeln[n - 1].einschalten(true);
      this.gruen(this[`schirm${n}`]);
    };
    if (stufe >= 1) {
      erledigt('a1', 'b1');
      an(1);
      this.phase = 'schiene1';
      this.spawn.set(0, 3, -57);
    }
    if (stufe >= 2) {
      erledigt('b2', 'c1');
      this.phase = 'kuehl2';
      this.spawn.set(0, 0, -125);
    }
    if (stufe >= 3) {
      erledigt('c2', 'v1', 'v2', 'v3');
      an(2);
      this.gruen(this.schirmModul);
      this.modul.ladung = 1;
      this.modul.setzen(1e9);
      this.modul.da = true;
      this.phase = 'bruchfeld';
      this.spawn.set(0, 0, -154.6);
    }
    if (stufe >= 4) {
      erledigt('d1', 'e1', 'e2', 'e3');
      an(3);
      this.torSetzen(this.torReaktor, true, true);
      this.phase = 'reaktor';
      this.spawn.set(0, 0, -206);
    }
    this.sicher.copy(this.spawn);
    this.sicherAlt.copy(this.spawn);
  }

  kuppelStarten(n) {
    this.kuppeln[n - 1].einschalten();
    this.gruen(this[`schirm${n}`]);
    this.spiel.kamera.schuetteln(0.25);
    if (n === 1) {
      this.phase = 'schiene1';
      this.spiel.checkpointErreicht?.('kuppel');
      this.anzug('Kühlstation 1 läuft. Unter der Kuppel lädt sich der Kühlvorrat auf.', 4500);
      this.nach(5.5, () => this.funk('PROTOKOLL 73 – DR. VOSS', '„Messfehler ausgeschlossen. Der Strom fließt nicht bergab. Er fließt zum Kern. Bergauf, wenn es sein muss.“', 8000));
    } else if (n === 2) {
      this.phase = 'modul';
      this.station('Kühlstation 2 aktiv. Kühlmittel für Station 3 liegt bereit. Beladung manuell starten.', 5500);
    } else {
      this.phase = 'reaktor';
      this.torSetzen(this.torReaktor, true);
      this.ausloesen('e3');
      this.station('Alle Kühlstationen aktiv. Reaktorkammer freigegeben.', 4500);
      this.nach(5, () => this.funk('PROTOKOLL 79 – DR. VOSS', '„Drei Kühlstationen, ein Reaktor. Wir dachten, wir zapfen den Strom an. Inzwischen glaube ich: Er zapft uns an.“', 8500));
    }
  }

  brueckeFaehrt(b) {
    this.einmal('schild', () => this.hinweis('Der Hitzeschild schützt immer nur eine Hälfte. Blinkt sie orange, wechsle sofort auf die andere Seite!', 8500));
    if (b === this.bruecke1) this.nach(2, () => this.ausloesen('c1'));
    else this.nach(1.5, () => this.ausloesen('e1'));
  }

  beladungStarten() {
    this.phase = 'verteidigen';
    this.ladezeit = 0;
    this.welle = 0;
    this.gruen(this.schirmModul);
    spiele('generator');
    this.anzug('Beladung läuft. Kontakte am Plattformrand – sie wollen das Modul.', 4500);
    this.hinweis('Magmakriecher brennen sich durch die Hülle des Moduls. Schalte sie aus, bevor die Hülle versagt!', 8000);
  }

  modulWarnung() {
    this.anzug('Modulhülle unter fünfzig Prozent!', 2500);
    spiele('warnung');
  }

  // Hülle versagt: Notsystem räumt auf, ein Teil der Ladung geht verloren
  modulVerloren() {
    const m = this.modul, fx = this.spiel.effekte;
    m.leben = 60;
    this.ladezeit = Math.max(0, this.ladezeit - LADEZEIT * 0.4);
    fx.blitz(m.platte.ort.clone(), 0x4fe6f0, 60, 0.6, 26);
    fx.partikelAusstossen(m.platte.ort.clone(), 120, { farbe: 0x8af4ff, tempo: 16, leben: 0.9, groesse: 0.16, schwerkraft: 0 });
    for (const f of [...this.feinde]) if (f instanceof Magmakriecher && !f.zerstoert) f.schaden(9999);
    this.spiel.kamera.schuetteln(0.7);
    this.station('Hülle durchbrochen. Notkühlung ausgelöst. Vierzig Prozent der Ladung verloren.', 5000);
    this.nachschub = 5;
  }

  verteidigen(dt) {
    const m = this.modul;
    this.ladezeit += dt;
    m.ladung = Math.min(1, this.ladezeit / LADEZEIT);
    for (const [i, t] of [1.5, 20, 40].entries()) if (this.ladezeit > t) this.ausloesen(`v${i + 1}`);
    // Nach einem Hüllenbruch kommen erneut Kriecher, solange noch geladen wird
    if (this.nachschub > 0 && (this.nachschub -= dt) <= 0 && m.ladung < 0.9) {
      for (const [x, z] of [[-18.5, -130], [18.5, -138], [9, -124]]) {
        const f = new Magmakriecher(this, V(x, 0, z));
        f.gruppeId = 'v3';
        f.alarmiert = true;
        this.feindHinzufuegen(f);
      }
    }
    if (m.ladung < 1) return;
    this.phase = 'bruchfeld';
    m.faehrt = true;
    this.schlauch.visible = false;
    spiele('erfolg');
    this.spiel.checkpointErreicht?.('bruchfeld');
    this.station('Transportmodul beladen. Abfahrt zur Kühlstation 3.', 4000);
    this.nach(4.5, () => this.taven('Der Wagen kriegt Schienen. Ich kriege die kaputten Platten. Klar.', 4500));
  }

  bossBeginn() {
    this.phase = 'boss';
    this.torSetzen(this.torArena, false);
    this.boss = this.koloss;
    this.koloss.aktivieren();
    this.nach(1.2, () => this.funk('MAGMAKOLOSS', 'REAKTORSCHUTZ AKTIV. TEMPERATURGRENZE: AUFGEHOBEN.', 3500));
    this.nach(4.6, () => this.hinweis('Seine Hitzeschutzplatten halten alles ab. Lass ihn überhitzen – dann fährt er seitlich seine Kühlmodule aus.', 8500));
    this.nach(7, () => this.taven('Großer Kerl, kleine Kühlung. Das merken wir uns.', 3500));
  }

  bossUeberhitzt(ohneModule) {
    if (ohneModule) this.einmal('kollaps', () => this.anzug('Er bricht zusammen. Schlund ungeschützt!', 3000));
    else this.einmal('heiss', () => this.anzug('Überhitzt! Kühlmodule an beiden Flanken ausgefahren – feuern!', 3500));
  }

  bossModul(d, alle) {
    this.anzug(alle ? 'Beide Kühlmodule zerstört. Er kann die Hitze nicht mehr abführen – ziel auf den Schlund!' : 'Kühlmodul zerstört. Das zweite sitzt auf der anderen Seite.', 4500);
  }

  bossBesiegt() {
    this.phase = 'ausgang';
    this.kuehlung = 1;
    this.liftRing.emissiveIntensity = 1.6;
    this.nach(2, () => {
      spiele('erfolg');
      this.taven('Zu viel Hitze, zu wenig Kühlung. Der GEOKERN hat dasselbe Problem.', 4500);
    });
    this.nach(7.5, () => this.station('Reaktorschutz ausgefallen. Aufzug zum unteren Mantel entriegelt.', 4500));
  }

  abfahrtBeginnen() {
    this.phase = 'abfahrt';
    spiele('kran');
    this.spiel.kamera.schuetteln(0.3);
  }

  verlassen() {
    this.phase = 'sieg';
    this.spieler.siegen();
    spiele('erfolg');
    this.nach(1, () => this.anzug('Kühlkreislauf stabil. Der Magmastrom unter uns hat die Richtung nicht geändert.', 4500));
    this.nach(5.5, () => this.spiel.levelGeschafft());
  }

  // ================================================================ Update
  grafikUpdate(dt, spieler, kamera) {
    const z = kamera.position.z, an = !!this.spiel.q.spiegel;
    for (const s of this.spiegel) s.m.visible = an && z <= s.ab && z > s.bis && this.liftY === 0;
    super.grafikUpdate(dt, spieler, kamera);
  }

  grafikEntsorgen() {
    super.grafikEntsorgen();
    for (const s of this.spiegel) s.m.dispose();
  }

  update(dt, spieler) {
    this.spieler = spieler;
    // Bewegliche Teile zuerst, damit der Spieler auf ihnen stehen bleibt
    this.bruecke1.aus = this.phase === 'bruecke' || this.phase === 'kuehl1';
    this.bruecke2.aus = !['schiene2', 'kuehl3', 'reaktor'].includes(this.phase);
    const p = spieler.position;
    if (p.z < -66 && p.z > -140) this.bruecke1.update(dt, spieler);
    if (p.z < -180 && p.z > -210) this.bruecke2.update(dt, spieler);
    if (p.z < -150 && p.z > -196) for (const q of this.platten) q.update(dt, spieler);
    this.modul.update(dt, spieler);
    this.basisUpdate(dt, spieler);
    this.zeitgeberAktualisieren(dt);

    switch (this.phase) {
      case 'bruecke':
        if (p.z < -5) this.ausloesen('a1');
        if (p.z < -36) {
          this.phase = 'kuehl1';
          this.ausloesen('b1');
          this.nach(1, () => this.hinweis('Magmakriecher: klein, schnell, bissig. Auf Abstand ausschalten!', 5500));
        }
        break;
      case 'schiene1':
        if (p.z < -67) this.ausloesen('b2');
        if (p.z < -123) {
          this.phase = 'kuehl2';
          this.spiel.checkpointErreicht?.('zentrale');
        }
        break;
      case 'kuehl2':
        if (p.z < -124) this.ausloesen('c2');
        break;
      case 'verteidigen':
        this.verteidigen(dt);
        break;
      case 'bruchfeld':
        if (p.z < -160) this.ausloesen('d1');
        if (p.z < -157) this.einmal('platten', () => this.hinweis('Instabile Platten erkennst du an den glühenden Rissen. Sie brechen kurz nach dem Betreten.', 6500));
        if (p.z < -187.5) this.phase = 'schiene2';
        break;
      case 'schiene2':
        if (p.x > 29) {
          this.phase = 'kuehl3';
          this.ausloesen('e2');
        }
        break;
      case 'reaktor':
        if (p.z < -203) this.einmal('kammer', () => this.spiel.checkpointErreicht?.('kammer'));
        if (p.z < ARENA.z + ARENA.r - 4) this.bossBeginn();
        break;
      case 'abfahrt':
        this.liftY = Math.max(-9, this.liftY - dt * 2);
        this.lift.position.y = this.liftY;
        // Solange der Boden absinkt, bleibt der Spieler darauf stehen
        if (spieler.amBoden && p.y < this.liftY + 0.4) p.y = this.liftY;
        if (this.liftY < -5.8) this.verlassen();
        break;
      case 'sieg':
        this.liftY = Math.max(-9, this.liftY - dt * 2);
        this.lift.position.y = this.liftY;
        break;
    }

    this.kuehlvorratAktualisieren(dt, p);
    for (const k of this.kuppeln) k.update(dt, spieler);
    this.vorraeteAktualisieren(dt, spieler);
    this.toreAktualisieren(dt);
    // Bewegliche Platten nie als sicheren Stand merken
    const wackelig = (o) => [this.bruecke1, this.bruecke2].some((b) => b.drauf(o)) || (o.z < -157.9 && o.z > -186.9);
    if (this.liftY === 0) this.rettungsleine(dt, spieler, { unsicher: wackelig, verloren: p.y < -6.5, verlust: 30 });
  }

  entsorgen() {
    umgebungStoppen();
  }
}

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GlutBasis } from './glutBasis.js';
import { Geschuetzturm, Sprengdrohne } from './feinde.js';
import { Glutwaechter } from './glutwaechter.js';
import { Glutjaeger } from './glutjaeger.js';
import { lavaFlaeche, lavaRinne, Dampf, Hitzestoss, Hitzewelle, Kuehlstation } from './hitze.js';
import { hoehlenschale } from './kristalle.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import { zufallsGenerator } from './texturen.js';
import { weltUV, Schwebeteilchen, bodenSpiegel, felsbrocken } from './grafik.js';
import { dazu, haengekabel } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 9 – FEUERGRENZE  (Kapitel III – Das glühende Reich)
// Versorgungstunnel im oberen Erdmantel. Der Weg führt durchgehend nach −z:
//   A  Vorplatz (z 48 … 0): Kühlmodul aktivieren, Haupttor öffnen
//   B  Torgang (z 0 … −24)
//   C  Galerie über der Lavaschlucht (z −24 … −104): Hitzewellen ausweichen,
//      am Ventil auf dem Seitenpfeiler die Überdruckleitung schließen
//   D  Versorgungskorridor (z −105 … −150): Flammenstöße, Kühlvorrat sinkt
//   E  Ofenhalle (z −151 … −207): zwei Kühlpumpen gegen Glutwächter anfahren
//   F  Vorkammer (z −208 … −222)
//   G  Zentrale Wärmeschleuse: Endboss GLUTJÄGER
// this.kuehlung: Kühlvorrat 0 … 1 (null, solange das Modul fehlt)
// Checkpoints: start · galerie · korridor · ofen · schleuse
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.06) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const zylinder = (r0, r1, h, n = 24, offen = false) => new THREE.CylinderGeometry(r1, r0, h, n, 1, offen);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const WARM = 0xffa848;
const ROT = 0xff4a1c;
const LAVA = 0xff5a18;
const ARENA = { x: 0, z: -259, r: 35, y: 0 };
const G0 = -24, G1 = -104, HALB = 3.6; // Galerie: Anfang, Ende, halbe Breite
const STUFEN = ['start', 'galerie', 'korridor', 'ofen', 'schleuse'];
const SCHILDE = [-36, -52, -74, -91];
const OEFFNUNG = [-66.4, -61.6]; // Lücke im Geländer zum Seitenpfeiler

// Mittellinie der geschwungenen Galerie und ihre Richtung
const mitte = (z) => -12 * Math.sin((Math.PI * klemme((G0 - z) / (G0 - G1), 0, 1))) ** 2;
const schwenk = (z) => Math.atan((mitte(z + 0.05) - mitte(z - 0.05)) / 0.1);

export class Level9 extends GlutBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 9 – Feuergrenze';
    this.phase = 'kuehlmodul';
    this.kuehlung = null;
    this.spawn = V(0, 0, 41);
    this.spawnGier = Math.PI;
    this.zufall = zufallsGenerator(909);
    this.stoesse = [];
    this.kuehler = [];
    this.pumpen = [];
    this.arenaGlut = [];
    this.spiegel = [];

    this.material();
    this.baueLicht();
    this.baueVorplatz();
    this.baueTorgang();
    this.baueGalerie();
    this.baueKorridor();
    this.baueOfenhalle();
    this.baueSchleuse();
    this.baueArena();
    this.baueStimmung();

    const drohne = (x, y, z) => () => this.drohne(x, y, z);
    const spaeher = (x, z) => () => this.spaeher(x, z, 0);
    const spreng = (x, y, z) => () => new Sprengdrohne(this, V(x, y, z));
    const waechter = (x, z) => () => new Glutwaechter(this, V(x, 0, z));
    const turm = (x, z) => () => new Geschuetzturm(this, V(x, 0, z), 0, { leben: 110 });
    this.gegner = {
      a1: [spaeher(-4, 8), spaeher(5, 6), drohne(0, 5, 10)],
      c1: [spaeher(-7, -47), drohne(3, 5, -50)],
      c2: [spaeher(14, -61), drohne(6, 5, -72), drohne(12, 6, -56)],
      c3: [spreng(-2, 3, -96), drohne(0, 5, -99)],
      d1: [waechter(0, -143), drohne(0, 4, -128)],
      e1: [waechter(-8, -168), drohne(6, 7, -165), spaeher(13, -166)],
      e2: [waechter(8, -195), waechter(-8, -198), turm(0, -203)],
      e3: [spreng(-12, 5, -186), spreng(12, 5, -186)],
    };
    this.begegnungen = Object.fromEntries(Object.entries(this.gegner).map(([id, l]) => [id, () => l.map((f) => f())]));

    this.checkpointAnwenden(checkpoint);
    for (const o of [...this.tore.flatMap((t) => [...t.fluegel, t.sperre]), ...this.vorraete.map((v) => v.gruppe)]) o.userData.dynamisch = true;
    this.statischZusammenfassen(60);
  }

  // ================================================================ A Vorplatz (Bild 1)
  baueVorplatz() {
    const M = this.M, S = this.szene;
    this.boden(-10, 14, 49, 0);
    const hoehle = this.fels(hoehlenschale({ x: 0, y: 5, z: 24, rx: 31, ry: 24, rz: 34, tief: 7, breit: 116, hoch: 58, kachel: 13, loch: (x, y, z) => z < 8 && Math.abs(x) < 15 && y > -4 && y < 17, frei: (x, y, z) => (Math.abs(x) < 15 && y < 13 && y > -6 && z > 40 ? 0.4 : 1) }));
    S.add(lavaFlaeche(new THREE.PlaneGeometry(70, 80).rotateX(-Math.PI / 2), 0, -7, 24, { helligkeit: 0.9 }));
    for (const [w, b] of [[-1.15, 2.6], [-1.5, 1.6], [1.25, 2.4], [1.62, 1.4], [2.6, 2]]) S.add(lavaRinne(hoehle, [0, 24], w + Math.PI, 23, -8, b));
    this.licht(-19, 5, 14, 90, 30, LAVA);
    this.licht(21, 7, 22, 70, 30, LAVA);
    this.licht(0, -4, 44, 40, 26, LAVA);

    // Haupttor: gestaffelte Panzerrahmen, Flügel mit Warnstreifen
    const kontur = (F, b, h, f) => {
      const s = new F();
      [[-b - 0.7, -0.1], [-b, h * 0.34], [-b, h - f], [-b + f, h], [b - f, h], [b, h - f], [b, h * 0.34], [b + 0.7, -0.1]].forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p)));
      s.closePath();
      return s;
    };
    for (const [b, h, f, lb, lh, lf, t, z, mat] of [[9.6, 13.4, 4, 6.6, 10.2, 3.1, 3.4, 0.9, M.weiss], [7.1, 10.8, 3.3, 5.2, 8.8, 2.5, 2.6, 0.2, M.dunkel], [5.9, 9.4, 2.7, 4.1, 7.9, 1.9, 1.8, -0.4, M.weiss]]) {
      const form = kontur(THREE.Shape, b, h, f);
      form.holes.push(kontur(THREE.Path, lb, lh, lf));
      dazu(S, weltUV(new THREE.ExtrudeGeometry(form, { depth: t, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.16, bevelSegments: 2 }), 4), mat, 0, 0, z - t);
    }
    for (const s of [-1, 1]) {
      // Schräge Außenpfeiler, Lichtleisten, Nebenaggregate
      dazu(S, box(2.6, 4.2, 5, 0.35), M.weiss, s * 8.7, 1.9, 0.6, 0, 0, s * 0.2);
      dazu(S, box(3, 12, 3.6, 0.3), M.weiss, s * 11.8, 5.6, -1.2, 0, 0, s * 0.12);
      dazu(S, box(1.2, 9.5, 0.5, 0.12), M.gelb, s * 10.4, 9.4, 1, 0, 0, s * 0.75);
      dazu(S, box(1.6, 9.9, 0.4, 0.12), M.dunkel, s * 10.4, 9.4, 0.9, 0, 0, s * 0.75);
      for (const [x, y, w, l] of [[6.35, 8.95, 0.785, 1.8], [7.45, 2.1, -0.2, 2.4]]) {
        dazu(S, quader(0.26, l, 0.2), M.rot, s * x, y, 1.12, 0, 0, s * w, false);
        this.hoefe.dazu(s * x, y, 1.4, ROT, 4.4, 0.42);
      }
      for (const y of [4.4, 6]) dazu(S, box(0.9, 0.7, 0.6, 0.1), M.dunkel, s * 7.3, y, 1.2);
      dazu(S, quader(0.4, 0.4, 0.66), M.orange, s * 7.3, 4.4, 1.2, 0, 0, 0, false);
      this.block(s * 9.6, 0, -1.4, 7.6, 13, 3, M.beton, true, false);
    }
    this.block(0, 8.6, -1.2, 13, 5, 2.4, M.beton, false, false);
    dazu(S, box(7.5, 2, 2.2, 0.3), M.weiss, 0, 12.4, 1);
    dazu(S, box(4.4, 1, 1.4, 0.2), M.dunkel, 0, 10.9, 1.3);
    this.lampe(0, 10.9, 2, 3, 0.34, 0.2, M.rot, 6);
    this.lampe(0, 9.2, 0.9, 2.4, 0.28, 0.2, M.rot, 5);
    for (const x of [-2.6, 2.6]) dazu(S, box(1.6, 0.7, 0.4, 0.1), M.dunkel, x, 12.6, 2.2);
    this.licht(0, 6, 5, 40, 20, 0xff7040);
    // Oberbau mit Folienkissen und gelben Leitungen
    for (const [x, y, b, h] of [[5.4, 15.8, 5.2, 4], [11.4, 14.8, 5.6, 5.4], [-1.4, 16, 6, 3.6], [15.6, 11, 3.6, 6]]) {
      dazu(S, weltUV(box(b, h, 1.6, 0.5), 3.4), M.folie, x, y, -0.6, 0, 0, x > 3 ? -0.18 : 0);
      for (const s of [-1, 1]) dazu(S, box(0.24, h + 0.4, 1.9), M.dunkel, x + (s * b) / 2, y, -0.5, 0, 0, x > 3 ? -0.18 : 0);
    }
    for (const [y, r] of [[13.9, 0.2], [14.5, 0.14]]) this.rohr([[-9, y, 1], [0, y + 0.1, 1.4], [8, y - 0.6, 1.2], [14.5, y - 3.6, 1.2], [15.6, 6, 1.4]], r, M.gelb, 5);
    // Großes Isolierrohr links, Kamin mit Dampf
    this.isolierrohr([[-16, -3, 10], [-16, 3, 9.6], [-15.4, 6.2, 8], [-13, 7, 5.6], [-9.4, 7, 2.4]], 1.25, 3.6);
    this.rohr([[-17.5, -3, 12], [-17.2, 6, 11.6], [-14, 9.2, 7], [-9.6, 9.2, 1.2]], 0.34, M.schelle, 5);
    dazu(S, zylinder(0.5, 0.5, 4.4, 20), M.stahl, -8.4, 12, 2.6);
    dazu(S, zylinder(0.68, 0.68, 0.4, 20), M.dunkel, -8.4, 14.2, 2.6);

    // Tor (Schiebeflügel) – Schnittstelle wie die übrigen Schleusentore
    const lampe = new THREE.MeshStandardMaterial({ color: 0x401008, emissive: 0xff2a14, emissiveIntensity: 2 });
    const torgruppe = new THREE.Group();
    torgruppe.position.set(0, 0, -1.6);
    S.add(torgruppe);
    dazu(torgruppe, quader(2.6, 0.22, 0.2), lampe, 0, 8.1, 1.4, 0, 0, 0, false);
    const fluegel = [-1, 1].map((s) => {
      const f = new THREE.Group();
      f.userData.seite = s;
      dazu(f, box(4.1, 7.9, 0.6, 0.12), M.stahl, s * 2.08, 3.95, 0);
      for (const [y, h] of [[1.7, 1.7], [5.3, 2.6]]) dazu(f, weltUV(quader(3.2, h, 0.08), 2.4), M.warn, s * 2.2, y, 0.32, 0, 0, 0, false);
      for (const y of [0.4, 3.3, 7.3]) dazu(f, box(3.8, 0.36, 0.8, 0.08), M.dunkel, s * 2.1, y, 0);
      dazu(f, quader(0.12, 6.4, 0.7), M.rot, s * 0.14, 3.9, 0, 0, 0, 0, false);
      torgruppe.add(f);
      return f;
    });
    const sperre = new THREE.Mesh(quader(8.4, 8, 0.5), M.dunkel);
    sperre.visible = false;
    sperre.position.set(0, 2.1, -1.6);
    S.add(sperre);
    this.trefferObjekte.push(sperre);
    this.kameraObjekte.push(sperre);
    this.haupttor = { x: 0, y: 0, z: -1.6, fluegel, lampe, sperre, kollision: this.kollisionsBox(-4.3, 0, -1.9, 4.3, 8, -1.3), offen: 0, ziel: 0, weite: 4 };
    this.tore.push(this.haupttor);

    // Rechts Containerreihe, links Fels, Kisten und Geländer
    this.reling(-9.8, 48.4, -9.8, 11, 0);
    this.reling(13.8, 48.4, 13.8, 27, 0);
    for (const [i, z] of [24.4, 20.2, 16, 11.8].entries()) {
      dazu(S, box(3, 2.5, 3.9, 0.25), M.kiste, 12.2, 1.35, z);
      for (const k of [-1.3, 0, 1.3]) dazu(S, box(3.16, 2.7, 0.3, 0.08), M.dunkel, 12.2, 1.35, z + k);
      this.lampe(10.66, 0.9 + (i % 2) * 0.7, z + 0.65, 0.12, 0.2, 0.7, M.orange, 1.6);
      this.kollisionsBox(10.6, 0, z - 2.1, 13.8, 2.7, z + 2.1);
    }
    this.reling(9.4, 9.4, 9.4, 3.6, 0);
    for (const [x, z] of [[9.6, 27.4], [9.6, 9.6], [-8.6, 30]]) this.laterne(x, z);
    for (const [x, z, r] of [[-14, 30, 3.6], [-13.4, 22, 3.2], [-14, 38, 3.8], [-12.8, 14, 2.6], [16.8, 34, 3.4], [17, 42, 3.4], [16.6, 6, 2.6]]) dazu(S, weltUV(felsbrocken(r, Math.floor(this.zufall() * 8)), 9), M.fels, x, -0.9, z, this.zufall(), this.zufall() * 6, 0);
    for (const [x, z, d, g] of [[-7.6, 36, 0.1, true], [-7.8, 33.6, 1.5, true], [-7.8, 14, 1.4, true], [7.2, 34, 0.2, true], [11.8, 40, 1.4, true]]) this.kistenstapel(x, z, d, g);
    this.roste(0, [[-4.6, 32, 4, 12], [-4.6, 17, 4, 12]]);
    for (const x of [-1.8, 5.6]) for (let z = 44; z > 4; z -= 7) this.lampe(x, 0.04, z, 0.32, 0.05, 1.5, M.rot, 2.6);
    for (const x of [-2.4, 6.2]) dazu(S, quader(0.24, 0.05, 46), M.dunkel, x, 0.02, 25, 0, 0, 0, false);
    this.vorrat(8.2, 30.6, 0);

    // Kühlmodul auf Montagesockel
    const mx = 2, mz = 26;
    dazu(S, zylinder(1.5, 1.35, 0.5, 8), M.weiss, mx, 0.25, mz);
    dazu(S, zylinder(1, 0.9, 0.5, 24), M.dunkel, mx, 0.72, mz);
    dazu(S, new THREE.TorusGeometry(1.36, 0.06, 6, 40).rotateX(Math.PI / 2), M.tuerkis, mx, 0.52, mz, 0, 0, 0, false);
    for (const s of [-1, 1]) dazu(S, box(0.26, 2.9, 0.5, 0.08), M.weiss, mx + s * 1.25, 1.6, mz);
    dazu(S, box(3, 0.4, 0.8, 0.1), M.weiss, mx, 3.1, mz);
    this.kollisionsBox(mx - 1.3, 0, mz - 0.9, mx + 1.3, 1, mz + 0.9);
    this.modul = new THREE.Group();
    this.modul.userData.dynamisch = true;
    this.modul.position.set(mx, 1.85, mz);
    dazu(this.modul, box(0.7, 0.8, 0.34, 0.1), M.weiss);
    for (const s of [-1, 1]) dazu(this.modul, zylinder(0.13, 0.13, 0.78, 14), M.tuerkis, s * 0.44, 0, 0, 0, 0, 0, false);
    dazu(this.modul, zylinder(0.2, 0.2, 0.4, 20).rotateX(Math.PI / 2), M.tuerkis, 0, 0.05, 0, 0, 0, 0, false);
    S.add(this.modul);
    this.modulLicht = this.licht(mx, 2.2, mz + 1.2, 26, 12, 0x5fe8f0);
    this.interaktion(mx, mz + 1.2, 'Kühlmodul in den Anzug einsetzen', () => this.phase === 'kuehlmodul', () => this.modulEinsetzen(), 2.8);
    this.torSchirm = this.terminal(5.9, 4.4, 0);
    this.interaktion(5.9, 5.2, 'Haupttor öffnen', () => this.phase === 'haupttor', () => this.torOeffnen(), 2.8);
    // Rückwand hinter dem Startpunkt
    this.block(2, -1, 49.6, 26, 9, 1.4, M.beton, true, false);
  }

  // ================================================================ B Torgang
  baueTorgang() {
    const M = this.M;
    this.boden(-5, 5, 0, -24);
    for (const s of [-1, 1]) {
      this.block(s * 5.6, 0, -14, 1.6, 8.6, 22, M.beton, true, false);
      this.reling(s * 3.9, -5, s * 3.9, -23, 0);
      this.rohr([[s * 4.4, 5.6, -3], [s * 4.4, 5.6, -23.4]], 0.2, M.schelle, 5);
      for (const z of [-7.5, -13.5, -19.5]) this.lampe(s * 4.74, 3.2, z, 0.12, 0.3, 1.7, M.rot, 3);
    }
    const d = this.block(0, 7.6, -14, 11, 1, 22, M.dunkel, false, false);
    this.kameraObjekte.push(d);
    for (const z of [-4, -10, -16, -22]) this.bogen(z, 1, 4.7, 7.2, 0.9, M.rot);
    for (const z of [-8, -18]) {
      this.lampe(0, 7.4, z, 2.4, 0.16, 0.5, M.rot, 4);
      this.licht(0, 6, z, 26, 15, 0xff8a5a);
    }
    this.roste(0, [[0, -12, 4.6, 20]]);
  }

  // ================================================================ C Galerie über der Schlucht (Bild 2)
  baueGalerie() {
    const M = this.M, S = this.szene;
    const schale = this.fels(hoehlenschale({ x: 15, y: -2, z: -64, rx: 34, ry: 31, rz: 50, tief: 7, breit: 124, hoch: 58, kachel: 13, loch: (x, y, z) => y > -5 && y < 9.6 && x < mitte(z) + 8 }));
    S.add(lavaFlaeche(new THREE.PlaneGeometry(90, 110).rotateX(-Math.PI / 2), 16, -21, -64, { tempo: 1.4 }));
    for (const [w, b] of [[1.75, 3], [1.35, 2], [2.1, 2.2], [1.05, 2.6], [2.5, 1.8], [0.7, 1.6]]) S.add(lavaRinne(schale, [15, -64], w, 26, -22, b));
    for (const [x, y, z] of [[36, 0, -48], [38, 2, -78], [14, -14, -42], [12, -14, -86], [22, -15, -64]]) this.licht(x, y, z, 130, 38, LAVA);

    // Gangsegmente folgen der Kurve
    const seg = (z) => {
      const g = new THREE.Group();
      g.position.set(mitte(z), 0, z);
      g.rotation.y = schwenk(z);
      S.add(g);
      return g;
    };
    const n = 40, l = (G0 - G1) / n;
    for (let i = 0; i < n; i++) {
      const z = G0 - l * (i + 0.5), g = seg(z), ll = l / Math.cos(schwenk(z)) + 0.12;
      const d = dazu(g, weltUV(quader(HALB * 2 + 0.6, 0.4, ll), 4, 0, 0, z), M.deck, 0, -0.2, 0);
      this.trefferObjekte.push(d);
      this.kameraObjekte.push(d);
      dazu(g, weltUV(quader(3.6, 0.03, ll - 0.1), 1.7, 0, 0, z), M.gitter, 0.7, 0.014, 0, 0, 0, 0, false);
      for (const x of [-1.2, 2.6]) dazu(g, quader(0.12, 0.05, ll), M.dunkel, x, 0.02, 0, 0, 0, 0, false);
      // Rückwand aus Folienpaneelen; einzelne sind aufgerissen
      const kaputt = i % 9 === 5;
      const w = dazu(g, quader(0.5, 7.6, ll), M.dunkel, -HALB - 0.75, 3.8, 0);
      this.trefferObjekte.push(w);
      this.kameraObjekte.push(w);
      if (kaputt) {
        dazu(g, weltUV(quader(0.2, 3.4, ll), 7, 0, 0, z), M.fels, -HALB - 0.42, 2.6, 0, 0, 0, 0, false);
        dazu(g, box(0.2, 1.7, ll * 0.7, 0.06), M.folie, -HALB + 0.1, 0.9, 0.2, 0.5, 0.3, -0.5);
        this.licht(mitte(z) - 2, 2.4, z, 18, 9, LAVA);
      } else dazu(g, weltUV(box(0.4, 4.4, ll - 0.16, 0.18), 2.6, 0, 0, z), M.folie, -HALB - 0.42, 3.2, 0);
      // Außenkante, Unterzug, Geländer
      dazu(g, box(0.5, 0.9, ll, 0.08), M.stahl, HALB + 0.4, -0.45, 0);
      dazu(g, quader(1.2, 1.2, ll), M.dunkel, 0, -1, 0, 0, 0, 0, false);
      if (i % 2) this.hoefe.dazu(mitte(z) + HALB + 0.6, -0.4, z, WARM, 1.8, 0.25);
      if (i % 2) dazu(g, quader(0.56, 0.16, 1), M.orange, HALB + 0.4, -0.4, 0, 0, 0, 0, false);
      if (z > OEFFNUNG[0] - 0.4 && z < OEFFNUNG[1] + 0.4) continue;
      for (const h of [0.55, 1.1]) dazu(g, zylinder(0.055, 0.055, ll, 8).rotateX(Math.PI / 2), M.gelb, HALB, h, 0, 0, 0, 0, false);
      dazu(g, quader(0.11, 1.12, 0.11), M.gelb, HALB, 0.56, 0, 0, 0, 0, false);
    }
    // Rippen, Teildecke, Pfeiler und Leitungen
    for (let i = 0; i <= 10; i++) {
      const z = G0 - 2 - i * 7.6, g = seg(z);
      dazu(g, box(0.9, 7.8, 0.8, 0.12), M.weiss, -HALB - 0.2, 3.9, 0);
      for (const [x, y, w, h] of [[-2.7, 7.9, -0.9, 2.8], [0.4, 9, -1.4, 4.2], [4, 9, -1.75, 3.6], [6.9, 7.9, -2.25, 3]]) dazu(g, box(0.8, h, 0.9, 0.12), M.weiss, x, y, 0, 0, 0, w);
      dazu(g, box(0.6, 3.2, 0.7), M.stahl, 8, 6.2, 0, 0, 0, 0.2);
      dazu(g, quader(0.12, 1.1, 0.3), M.orange, -HALB + 0.3, 5.6, 0, 0, 0, 0, false);
      this.hoefe.dazu(mitte(z) - 3, 5.6, z, WARM, 2.6, 0.3);
      if (i % 2 === 0) {
        dazu(g, quader(1.6, 0.14, 0.5), i % 4 ? M.tuerkis : M.orange, 1.4, 8.55, 0.7, 0, 0, 0, false);
        this.licht(mitte(z) + 1.4, 5.8, z, 13, 15, i % 4 ? 0xc8ecff : WARM);
      }
      if (i % 2) {
        dazu(S, box(1.6, 24, 1.6, 0.2), M.dunkel, mitte(z) + 2.2, -13, z);
        dazu(g, box(0.7, 6.4, 0.7, 0.1), M.stahl, 3.6, -3.4, 0, 0, 0, -0.7);
        dazu(S, quader(0.3, 2.6, 1.64), M.rot, mitte(z) + 2.2, -4, z, 0, 0, 0, false);
      }
    }
    const bahn = (x, y, z0 = G0 + 0.5, z1 = G1) => Array.from({ length: 17 }, (_, i) => z0 + ((z1 - z0) * i) / 16).map((z) => [mitte(z) + x * Math.cos(schwenk(z)), y, z - x * Math.sin(schwenk(z))]);
    // Teildecke aus Folienbahnen über dem Gang
    for (let i = 0; i < 20; i++) {
      const z = G0 - 4 * (i + 0.5), g = seg(z);
      const o = dazu(g, weltUV(box(4.2, 0.3, 4.15, 0.1), 2.8, 0, 0, z), M.folie, -0.6, 8.75, 0, 0, 0, 0.2);
      this.kameraObjekte.push(o);
      dazu(g, weltUV(box(4.6, 0.3, 4.15, 0.1), 2.8, 0, 0, z), i % 5 === 3 ? M.dunkel : M.folie, 3.6, 9, 0, 0, 0, -0.1);
    }
    this.isolierrohr(bahn(-2.55, 6.4), 0.85, 6.5);
    for (const [x, y, r, m] of [[-3.05, 4.95, 0.16, M.schelle], [-3.05, 4.55, 0.1, M.stahl], [6.6, 7.2, 0.3, M.schelle], [7.3, 6.5, 0.22, M.schelle], [5.6, 8.1, 0.2, M.stahl]]) this.rohr(bahn(x, y), r, m, 8);

    // Bedienpulte und Kisten an der Wand
    for (const z of [-29, -57]) {
      const g = seg(z), wx = mitte(z) - 2.6;
      dazu(g, box(1.2, 1, 2.6, 0.12), M.kiste, -2.7, 0.5, 0);
      dazu(g, box(1, 0.7, 1.1, 0.1), M.kiste, -2.75, 1.25, 0.6, 0, 0, -0.25);
      dazu(g, new THREE.PlaneGeometry(0.95, 0.62).rotateY(Math.PI / 2), M.schirm, -2.2, 1.35, 0.6, 0, 0, 0.35, false);
      dazu(g, quader(0.06, 0.3, 0.7), M.orange, -2.08, 0.45, -0.7, 0, 0, 0, false);
      this.kollisionsBox(wx - 0.8, 0, z - 1.4, wx + 0.7, 1.7, z + 1.4);
      this.licht(wx + 1.4, 2.2, z, 12, 8, WARM);
    }
    // Hitzeschilde mit türkis markierter Schutzfläche
    for (const z of SCHILDE) {
      const g = seg(z);
      dazu(g, weltUV(box(2.7, 2.7, 0.3, 0.1), 1.8, 0, 0, z), M.folie, -2.1, 1.4, 0);
      for (const x of [-3.4, -0.8]) dazu(g, box(0.24, 2.9, 0.5, 0.06), M.dunkel, x, 1.45, 0);
      dazu(g, box(2.8, 0.24, 0.56, 0.06), M.schelle, -2.1, 2.85, 0);
      dazu(g, box(2.8, 0.3, 0.8, 0.06), M.dunkel, -2.1, 0.15, 0);
      const f = dazu(g, new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), M.schutz || (M.schutz = new THREE.MeshStandardMaterial({ color: 0x0c3438, emissive: 0x4fe6f0, emissiveIntensity: 0.55, transparent: true, opacity: 0.6, depthWrite: false })), -2.1, 0.05, 1.6, 0, 0, 0, false);
      f.renderOrder = 1;
      const m = mitte(z);
      this.kollisionsBox(m - 3.5, 0, z - 0.35, m - 0.75, 2.8, z + 0.35);
      const h = new THREE.Mesh(quader(2.8, 2.8, 0.5), M.dunkel);
      h.visible = false;
      h.position.set(m - 2.1, 1.4, z);
      S.add(h);
      this.trefferObjekte.push(h);
      this.kameraObjekte.push(h);
    }
    this.kuehler.push(new Kuehlstation(this, mitte(-44) - 3.2, 0, -44, Math.PI / 2 + schwenk(-44)), new Kuehlstation(this, mitte(-84) - 3.2, 0, -84, Math.PI / 2 + schwenk(-84)));

    // Seitenpfeiler mit Ventilstand
    this.deckBauen(-8.6, 10, OEFFNUNG[1], OEFFNUNG[0], 0, M.orange);
    this.deckBauen(10, 19, -57, -71, 0, M.orange);
    for (const z of [OEFFNUNG[0], OEFFNUNG[1]]) {
      const s = z === OEFFNUNG[0] ? 0.15 : -0.15;
      this.reling(-8, z + s, 10, z + s, 0);
    }
    for (const [a, b, c, d] of [[10.15, -57.2, 10.15, -61.4], [10.15, -66.6, 10.15, -70.8], [10.2, -57.2, 18.8, -57.2], [10.2, -70.8, 18.8, -70.8], [18.8, -57.2, 18.8, -70.8]]) this.reling(a, b, c, d, 0);
    dazu(S, box(5, 24, 5, 0.4), M.dunkel, 14.5, -13, -64);
    for (const x of [-2, 5]) {
      dazu(S, box(1.2, 24, 1.2, 0.2), M.dunkel, x, -13, -64);
      dazu(S, quader(1.24, 2.4, 0.3), M.rot, x, -3.6, -64, 0, 0, 0, false);
    }
    for (const [x, z, h] of [[17.2, -59.4, 4.4], [17.2, -68.6, 4.4], [11.9, -58.6, 2.2]]) {
      dazu(S, zylinder(1, 1, h, 20), M.stahl, x, h / 2, z);
      dazu(S, zylinder(1.1, 1.1, 0.3, 20), M.dunkel, x, h, z);
      dazu(S, zylinder(1.06, 1.06, 0.2, 20), M.orange, x, h * 0.45, z, 0, 0, 0, false);
      this.kreise.push({ x, z, r: 1.05, oben: 99, aus: false });
    }
    this.ventilSchirm = this.terminal(15.8, -64, -Math.PI / 2);
    this.rad = new THREE.Group();
    this.rad.userData.dynamisch = true;
    this.rad.position.set(17.7, 1.7, -64);
    this.rad.rotation.y = -Math.PI / 2;
    dazu(this.rad, new THREE.TorusGeometry(0.85, 0.1, 10, 36), M.schelle);
    for (let i = 0; i < 5; i++) dazu(this.rad, quader(0.1, 0.85, 0.08), M.schelle, Math.sin(i * 1.257) * 0.42, Math.cos(i * 1.257) * 0.42, 0, 0, 0, -i * 1.257);
    S.add(this.rad);
    this.isolierrohr([[18.1, -6, -64], [18.1, 1.7, -64], [18.1, 6, -64], [21, 9.6, -64], [30, 11, -64]], 0.6, 4);
    this.interaktion(15.4, -64, 'Überdruckventil schließen', () => this.phase === 'galerie', () => this.ventilSchliessen(), 2.8);
    this.vorrat(12.4, -68.6, 40);
    this.vorrat(mitte(-31) + 2.4, -31, 0);
    this.kistenstapel(mitte(-99) - 2.2, -99, 1.5);
    this.licht(14, 4, -64, 26, 16, WARM);
    this.welle = new Hitzewelle(this, G1 + 1, G0 - 1, HALB * 2 + 0.6, 6, mitte, (p) => this.hinterSchild(p));
    this.torwand(-104.9, -14, 9, 0, 12, 0, 0);
    this.torKorridor = this.tor(0, -104.9, 'x', { massiv: true });
  }

  // ================================================================ D Versorgungskorridor
  baueKorridor() {
    const M = this.M, S = this.szene;
    this.boden(-6, 6, -104, -151);
    for (const s of [-1, 1]) {
      this.block(s * 6.6, 0, -128, 1.2, 8, 47, M.dunkel, true, false);
      for (let i = 0; i < 12; i++) {
        const z = -107.6 - i * 3.75, kaputt = (i * 2 + (s > 0 ? 1 : 0)) % 7 === 3;
        if (kaputt) {
          dazu(S, weltUV(quader(0.3, 4.4, 3.5), 7, 0, 0, z), M.fels, s * 5.95, 2.9, z, 0, 0, 0, false);
          dazu(S, weltUV(box(0.3, 2, 2.6, 0.1), 2.4, 0, 0, z), M.folie, s * 5.3, 0.9, z, 0.3, s * 0.2, s * 0.5);
          this.licht(s * 4.4, 2.6, z, 22, 10, LAVA);
        } else dazu(S, weltUV(box(0.4, 4.4, 3.5, 0.18), 2.6, 0, 0, z), M.folie, s * 5.9, 3, z);
      }
      dazu(S, box(0.8, 0.7, 46), M.weiss, s * 5.7, 0.35, -128);
      this.rohr([[s * 5, 6.1, -105.8], [s * 5, 6.1, -150]], 0.24, M.schelle, 6);
    }
    this.isolierrohr([[-3.6, 7.1, -105.8], [-3.6, 7.1, -128], [-3.6, 7.1, -150]], 0.75, 5);
    const d = this.block(0, 8, -128, 14, 0.8, 47, M.dunkel, false, false);
    this.kameraObjekte.push(d);
    for (let i = 0; i < 7; i++) this.bogen(-107 - i * 7, 0.9, 5.6, 7.6, 0.8, i % 2 ? M.orange : M.rot);
    for (const z of [-110, -121, -132, -143]) {
      this.lampe(1.4, 7.7, z, 2.2, 0.16, 0.5, M.rot, 4);
      this.licht(1, 6, z, 26, 14, 0xff7a40);
    }
    this.roste(0, [[0, -128, 5, 44]]);
    for (const [i, z] of [-112, -118, -124, -134, -139.4, -145].entries()) this.stoesse.push(new Hitzestoss(this, (i % 2 ? 1 : -1) * 5.7, 1.3, z, { seite: i % 2 ? -1 : 1, laenge: 11.4, takt: 4, versatz: i * 1.35 }));
    this.kuehler.push(new Kuehlstation(this, 5.9, 0, -107.4, -Math.PI / 2), new Kuehlstation(this, -5.9, 0, -129, Math.PI / 2), new Kuehlstation(this, 5.9, 0, -148.6, -Math.PI / 2));
    this.kistenstapel(4.2, -129.4, 1.5, false);
    this.vorrat(4.4, -127, 0);
  }

  // ================================================================ E Ofenhalle
  baueOfenhalle() {
    const M = this.M, S = this.szene, h = 24;
    this.torwand(-151.2, -25, 25, 0, h, 0, 0);
    this.tor(0, -151.2, 'x', { offen: true, massiv: true });
    this.boden(-24, 24, -152, -176);
    this.boden(-24, 24, -183, -207);
    for (const s of [-1, 1]) {
      this.block(s * 24.6, -8, -179.5, 1.2, h + 8, 57, M.beton, true, false);
      this.deckBauen(s * 9 - 2.6, s * 9 + 2.6, -175.8, -183.2, 0, M.orange);
      for (const x of [s * 9 - 2.45, s * 9 + 2.45]) this.reling(x, -176, x, -183, 0);
      for (const z of [-159, -169, -179.5, -190, -200]) {
        dazu(S, box(1.6, h, 1.8, 0.15), M.weiss, s * 23.6, h / 2, z);
        dazu(S, quader(0.12, 4, 0.4), M.rot, s * 22.76, 14, z, 0, 0, 0, false);
        this.hoefe.dazu(s * 22.4, 14, z, ROT, 5, 0.3);
      }
      // Industrieöfen mit glühendem Maul, Kamin und Schürze
      for (const z of [-164, -195]) this.ofen(s * 20.2, z, -s);
      this.isolierrohr([[s * 17, 17, -152.5], [s * 17, 17, -180], [s * 17, 17, -207]], 1.2, 7);
      // Mittlere Geländer entlang des Lavakanals
      this.reling(s * 6.2, -175.8, s * 0.2, -175.8, 0);
      this.reling(s * 23.6, -175.8, s * 11.8, -175.8, 0);
      this.reling(s * 6.2, -183.2, s * 0.2, -183.2, 0);
      this.reling(s * 23.6, -183.2, s * 11.8, -183.2, 0);
    }
    S.add(lavaFlaeche(new THREE.PlaneGeometry(50, 9).rotateX(-Math.PI / 2), 0, -1.7, -179.5, { tempo: 5, helligkeit: 1.1 }));
    for (const z of [-175.7, -183.3]) dazu(S, quader(48, 3, 0.5), M.dunkel, 0, -1.9, z);
    for (const x of [-16, 0, 16]) this.licht(x, 2.6, -179.5, 34, 18, LAVA);
    const d = this.block(0, h, -179.5, 50, 0.8, 57, M.dunkel, false, false);
    this.kameraObjekte.push(d);
    for (let z = -156; z > -206; z -= 7) dazu(S, box(48, 1.1, 0.9), M.weiss, 0, h - 0.7, z, 0, 0, 0, false);
    for (const z of [-163, -195]) {
      this.lampe(-6, h - 1.6, z, 4, 0.2, 0.9, M.orange, 7);
      this.lampe(6, h - 1.6, z, 4, 0.2, 0.9, M.orange, 7);
      this.licht(0, 16, z, 130, 36, 0xffc898);
    }
    // Gießkran mit Schlackenkübel über dem Kanal
    dazu(S, box(46, 1.4, 1.6, 0.15), M.gelb, 0, 18.6, -179.5);
    this.kuebel = new THREE.Group();
    this.kuebel.userData.dynamisch = true;
    dazu(this.kuebel, box(2.6, 1.2, 2.4, 0.2), M.stahl, 0, 17.4, 0);
    for (const s of [-1, 1]) dazu(this.kuebel, zylinder(0.07, 0.07, 7, 6), M.kabel, s * 1.1, 13.4, 0);
    dazu(this.kuebel, zylinder(1.3, 1.8, 2.8, 24, true), M.rost, 0, 8.6, 0).material = Object.assign(M.rost.clone(), { side: THREE.DoubleSide });
    dazu(this.kuebel, zylinder(1.86, 1.86, 0.3, 24, true), M.dunkel, 0, 9.9, 0);
    dazu(this.kuebel, new THREE.CircleGeometry(1.7, 28).rotateX(-Math.PI / 2), M.glut, 0, 9.6, 0, 0, 0, 0, false);
    S.add(this.kuebel);

    // Kühlpumpen
    for (const [x, z, dr] of [[-14.5, -160, Math.PI / 2], [14.5, -200.5, -Math.PI / 2]]) {
      const s = Math.sign(-x), mat = M.tuerkis.clone();
      mat.emissiveIntensity = 0.05;
      dazu(S, box(3, 0.6, 3.6, 0.15), M.dunkel, x, 0.3, z);
      dazu(S, zylinder(1.15, 1.15, 2.6, 28), M.weiss, x, 1.9, z);
      dazu(S, zylinder(1.3, 1.3, 0.3, 28), M.dunkel, x, 3.3, z);
      const ring = dazu(S, zylinder(1.19, 1.19, 0.5, 28), mat, x, 2.1, z, 0, 0, 0, false);
      ring.userData.dynamisch = true;
      dazu(S, zylinder(0.4, 0.4, 1.4, 16), M.stahl, x, 4, z);
      this.isolierrohr([[x, 4.4, z], [x, 9, z], [x - s * 4, 12, z], [x - s * 8.6, 12.4, z]], 0.4, 4);
      this.kollisionsBox(x - 1.5, 0, z - 1.8, x + 1.5, 4, z + 1.8);
      const huelle = dazu(S, box(2.4, 3.4, 2.4), M.dunkel, x, 1.8, z);
      this.trefferObjekte.push(huelle);
      const pumpe = { nr: this.pumpen.length + 1, x, z, mat, an: false, licht: this.licht(x + s * 1.6, 2.4, z, 0, 12, 0x5fe8f0), schirm: this.terminal(x + s * 2.3, z + 1.1, dr) };
      this.pumpen.push(pumpe);
      this.interaktion(x + s * 2.9, z + 1.1, `Kühlpumpe ${pumpe.nr} anfahren`, () => this.phase === 'ofen' && !pumpe.an, () => this.pumpeStarten(pumpe), 2.8);
    }
    this.kuehler.push(new Kuehlstation(this, -9, 0, -152.1, Math.PI), new Kuehlstation(this, 23, 0, -186.4, -Math.PI / 2));
    for (const [x, z, dr] of [[-5, -165, 0.1], [6, -171, 1.5], [3, -188.6, 0.1], [-13, -189, 1.4], [0, -159, 0.2]]) this.kistenstapel(x, z, dr);
    for (const [x, z] of [[-4, -199], [6, -192]]) {
      dazu(S, weltUV(box(4, 2.6, 0.5, 0.12), 1.9, x, 0, z), M.folie, x, 1.35, z);
      for (const s of [-1, 1]) dazu(S, box(0.3, 2.8, 0.9, 0.08), M.dunkel, x + s * 2, 1.4, z);
      this.trefferObjekte.push(dazu(S, box(3.9, 2.5, 0.46), M.dunkel, x, 1.35, z));
      this.kollisionsBox(x - 2.1, 0, z - 0.4, x + 2.1, 2.7, z + 0.4);
    }
    this.vorrat(-20.6, -172.4, 40);
    this.vorrat(20.6, -204, 40);
    this.roste(0, [[0, -169, 5, 9], [-9, -171, 4, 7], [9, -171, 4, 7], [-9, -187, 4, 6], [9, -187, 4, 6]]);
    this.schraffur(0, -204.4, 7, 1.3);
    for (const x of [-3.6, 3.6]) this.linie(x, -195, 0.16, 20);
    this.torwand(-207.8, -25, 25, 0, h, 0, 0);
    this.torSchleuse = this.tor(0, -207.8, 'x', { massiv: true });
  }

  ofen(x, z, s) {
    const M = this.M, S = this.szene;
    this.block(x - s * 0.4, 0, z, 6.4, 7.6, 8.6, M.rost, true);
    dazu(S, box(7, 1, 9.2, 0.2), M.dunkel, x - s * 0.4, 7.8, z);
    for (const k of [-3.9, 3.9]) dazu(S, box(7, 7.8, 0.7, 0.15), M.weiss, x - s * 0.3, 3.9, z + k);
    // Maul
    const v = x + s * 2.9;
    dazu(S, box(0.7, 4.4, 5.4, 0.3), M.dunkel, v, 3.1, z);
    dazu(S, quader(0.3, 3, 4), M.glut, v + s * 0.26, 3, z, 0, 0, 0, false);
    for (let k = -1.6; k <= 1.6; k += 0.8) dazu(S, quader(0.16, 3.2, 0.16), M.dunkel, v + s * 0.46, 3, z + k);
    dazu(S, box(0.4, 0.5, 5.8, 0.1), M.warn, v + s * 0.3, 5.5, z, 0, 0, 0, false);
    dazu(S, box(1.2, 0.4, 5, 0.1), M.stahl, v + s * 0.4, 0.9, z);
    for (const k of [-2, 2]) {
      dazu(S, zylinder(0.95, 0.7, 13, 20), M.rost, x - s * 1.2, 14.4, z + k);
      dazu(S, zylinder(1.05, 1.05, 0.5, 20), M.schelle, x - s * 1.2, 11, z + k);
    }
    this.kollisionsBox(v - 0.9, 0, z - 3, v + 0.9, 6, z + 3);
    this.licht(v + s * 2.6, 3.4, z, 40, 18, LAVA);
    this.hoefe.dazu(v + s * 0.8, 3, z, LAVA, 9, 0.3);
  }

  // ================================================================ F Vorkammer
  baueSchleuse() {
    const M = this.M, S = this.szene;
    this.boden(-6, 6, -207, -226);
    for (const s of [-1, 1]) {
      this.block(s * 6.6, 0, -215.4, 1.2, 8, 14.6, M.dunkel, true, false);
      for (const z of [-211, -219.6]) dazu(S, weltUV(box(0.4, 4.6, 5, 0.2), 2.6, 0, 0, z), M.folie, s * 5.9, 3, z);
      for (const z of [-212, -215.4, -218.8]) {
        dazu(S, zylinder(0.5, 0.5, 4.6, 18), M.weiss, s * 5.3, 2.3, z);
        dazu(S, zylinder(0.53, 0.53, 0.8, 18), M.tuerkis, s * 5.3, 2.4, z, 0, 0, 0, false);
        this.hoefe.dazu(s * 4.8, 2.4, z, 0x5fe8f0, 2.4, 0.3);
      }
    }
    const d = this.block(0, 7.4, -215.4, 14, 0.8, 15, M.dunkel, false, false);
    this.kameraObjekte.push(d);
    this.bogen(-210, 0.9, 5.4, 7, 0.8, M.orange);
    this.bogen(-220, 0.9, 5.4, 7, 0.8, M.rot);
    this.kuehler.push(new Kuehlstation(this, -5.9, 0, -215.4, Math.PI / 2));
    this.licht(0, 5, -215, 26, 14, 0xb8e8f0);
    this.vorrat(3.8, -213, 0);
    this.vorrat(3.8, -217.6, 0);
    this.roste(0, [[0, -215.4, 5, 10]]);
  }

  // ================================================================ G Zentrale Wärmeschleuse (Bild 3)
  baueArena() {
    const M = this.M, S = this.szene, { z: az, r } = ARENA, h = 30;
    const b = dazu(S, weltUV(new THREE.CircleGeometry(r + 2, 80).rotateX(-Math.PI / 2), 6, 0, 0, az), M.boden, 0, 0, az, 0, 0, 0, false);
    this.trefferObjekte.push(b);
    this.kameraObjekte.push(b);
    // Wand mit je einer Öffnung vorn und hinten
    for (const o of [0.13, Math.PI + 0.13]) {
      const w = dazu(S, weltUV(new THREE.CylinderGeometry(r + 1, r + 1, h, 40, 1, true, o, Math.PI - 0.26), 6), M.wandInnen, 0, h / 2, az, 0, 0, 0, false);
      this.trefferObjekte.push(w);
      this.kameraObjekte.push(w);
    }
    this.torwand(az + r + 1.2, -9, 9, 0, h, 0, 0);
    this.torArena = this.tor(0, az + r + 1.2, 'x', { massiv: true, offen: true });
    this.torwand(az - r - 1.2, -9, 9, 0, h, 0, 0);
    this.torAusgang = this.tor(0, az - r - 1.2, 'x', { massiv: true });
    this.boden(-4, 4, az - r - 1, az - r - 14);
    for (const s of [-1, 1]) this.block(s * 4.6, 0, az - r - 8, 1.2, 7, 13, M.beton, true, false);
    this.block(0, 6, az - r - 8, 10, 0.8, 13, M.dunkel, false, false);
    this.block(0, 0, az - r - 14.4, 10, 7, 0.8, M.beton, true, false);
    this.licht(0, 4, az - r - 7, 30, 14, WARM);
    this.lampe(0, 4.2, az - r - 13.8, 3, 0.4, 0.3, M.orange, 4);

    // Gebogene Rippen mit glühenden Lamellenfenstern, dazwischen Folienpaneele
    const n = 14;
    for (let i = 0; i < n; i++) {
      const w = ((i + 0.5) / n) * Math.PI * 2, s = Math.sin(w), c = Math.cos(w), g = new THREE.Group();
      g.position.set(s * (r + 0.6), 0, az + c * (r + 0.6));
      g.rotation.y = w + Math.PI;
      S.add(g);
      dazu(g, box(3.2, 13, 2.2, 0.3), M.dunkel, 0, 6.5, 0.2);
      dazu(g, box(2.4, 13.4, 1.4, 0.25), M.weiss, 0, 6.6, 1);
      for (const [y, z, l, rx] of [[15.6, 2.4, 6.4, 0.38], [20.6, 5.8, 6.6, 0.82], [24.4, 11.4, 7.4, 1.16]]) dazu(g, box(2, l, 1.5, 0.25), M.weiss, 0, y, z, rx);
      for (const [y, l] of [[2.6, 1.8], [9.6, 3.2]]) {
        dazu(g, box(1.5, l + 0.3, 0.3, 0.08), M.dunkel, 0, y, 1.66);
        for (let k = 0; k < l / 0.3; k++) dazu(g, quader(1.2, 0.16, 0.2), M.rot, 0, y - l / 2 + 0.16 + k * 0.3, 1.76, 0, 0, 0, false);
        this.hoefe.dazu(s * (r - 1.6), y, az + c * (r - 1.6), ROT, 4 + l, 0.3);
      }
      dazu(g, quader(0.4, 3.4, 0.2), M.rot, 0, 21.4, 7, 0.82, 0, 0, false);
      if (i % 3 === 0) this.licht(s * (r - 5), 8, az + c * (r - 5), 80, 28, 0xff7038);
      // Paneel zwischen den Rippen
      const w2 = ((i + 1) / n) * Math.PI * 2;
      if (Math.abs(Math.sin(w2)) > 0.25) {
        const q = new THREE.Group();
        q.position.set(Math.sin(w2) * (r + 0.4), 0, az + Math.cos(w2) * (r + 0.4));
        q.rotation.y = w2 + Math.PI;
        S.add(q);
        dazu(q, weltUV(box(8.4, 7, 0.5, 0.25), 3.4), M.folie, 0, 13.6, 0.2);
        for (const x of [-4.3, 0, 4.3]) dazu(q, box(0.3, 7.4, 0.8), M.dunkel, x, 13.6, 0.3);
        dazu(q, quader(3.4, 0.24, 0.2), i % 2 ? M.orange : M.rot, 0, 2.4, 0.6, 0, 0, 0, false);
      }
    }
    // Umlaufende Galerie
    const y = 5.4;
    for (const [k, u] of [[-1, y + 0.2], [1, y - 0.25]]) dazu(S, weltUV(new THREE.RingGeometry(r - 2.4, r + 1, 80).rotateX((k * Math.PI) / 2), 3), M.deck, 0, u, az, 0, 0, 0, false);
    dazu(S, zylinder(r - 2.4, r - 2.4, 0.6, 80, true), M.ring || (M.ring = Object.assign(M.weiss.clone(), { side: THREE.DoubleSide })), 0, y, az, 0, 0, 0, false);
    for (const k of [0.8, 1.3]) dazu(S, new THREE.TorusGeometry(r - 2.3, 0.05, 6, 110).rotateX(Math.PI / 2), M.gelb, 0, y + k, az, 0, 0, 0, false);
    for (let i = 0; i < 44; i++) {
      const w = (i / 44) * Math.PI * 2;
      dazu(S, quader(0.08, 1.1, 0.08), M.gelb, Math.sin(w) * (r - 2.3), y + 0.75, az + Math.cos(w) * (r - 2.3), 0, 0, 0, false);
      if (i % 4 === 0) dazu(S, quader(1.7, 0.2, 0.2), M.orange, Math.sin(w) * (r - 2.46), y, az + Math.cos(w) * (r - 2.46), 0, w, 0, false);
    }
    const decke = dazu(S, new THREE.RingGeometry(7, r + 3, 60).rotateX(Math.PI / 2), M.dunkel, 0, h - 0.6, az, 0, 0, 0, false);
    this.kameraObjekte.push(decke);
    for (const q of [12, 21]) {
      dazu(S, new THREE.TorusGeometry(q, 0.5, 8, 90).rotateX(Math.PI / 2), M.dunkel, 0, 25.4 - (q - 12) * 0.35, az, 0, 0, 0, false);
      dazu(S, new THREE.TorusGeometry(q, 0.17, 8, 90).rotateX(Math.PI / 2), M.rot, 0, 24.9 - (q - 12) * 0.35, az, 0, 0, 0, false);
    }
    this.licht(0, 20, az, 170, 48, 0xffc0a0);

    // Glutsäule: Lava hinter Stahlrippen
    const lx = 10, lz = az - 21, teil = (r0, r1, y0, y1, mat) => dazu(S, weltUV(zylinder(r0, r1, y1 - y0, 32), 3), mat, lx, (y0 + y1) / 2, lz);
    teil(4, 3.2, 0, 3, M.weiss);
    teil(2.7, 2.7, 3, 9.4, M.dunkel);
    teil(3.4, 4.6, 9.4, 11, M.weiss);
    teil(4.8, 4.8, 11, 11.7, M.dunkel);
    teil(3.6, 3.6, 18.4, 20, M.weiss);
    teil(3, 3, 20, h, M.dunkel);
    this.saeule = lavaFlaeche(zylinder(2.8, 2.8, 6.8, 36, true), lx, 15, lz, { helligkeit: 1.15 });
    S.add(this.saeule);
    for (let i = 0; i < 10; i++) {
      const w = (i / 10) * Math.PI * 2;
      dazu(S, box(0.3, 7.2, 0.4), M.dunkel, lx + Math.sin(w) * 3.1, 15, lz + Math.cos(w) * 3.1, 0, w, 0);
      dazu(S, quader(0.3, 4.6, 0.14), M.rot, lx + Math.sin(w) * 2.76, 6.2, lz + Math.cos(w) * 2.76, 0, w, 0, false);
    }
    this.licht(lx, 14, lz + 5, 130, 34, LAVA);
    this.hoefe.dazu(lx, 15, lz, LAVA, 16, 0.3);
    this.kreise.push({ x: lx, z: lz, r: 4.1, oben: 99, aus: false });
    const huelle = new THREE.Mesh(zylinder(4.1, 4.1, h, 16), M.dunkel);
    huelle.visible = false;
    huelle.position.set(lx, h / 2, lz);
    S.add(huelle);
    this.trefferObjekte.push(huelle);
    this.kameraObjekte.push(huelle);

    // Vier Säulen: Deckung – und Prellbock für den Sturmlauf
    for (const [x, z] of [[-14, az + 11], [14, az + 11], [-15, az - 10], [16, az - 5]]) {
      const p = dazu(S, zylinder(1.5, 1.3, 9, 8), M.weiss, x, 4.5, z);
      dazu(S, zylinder(1.9, 1.7, 1.1, 8), M.dunkel, x, 0.55, z);
      dazu(S, zylinder(1.75, 1.9, 0.8, 8), M.dunkel, x, 9, z);
      dazu(S, zylinder(0.7, 0.7, h - 9, 14), M.stahl, x, (h + 9) / 2, z);
      dazu(S, zylinder(1.52, 1.48, 0.5, 8), M.warn, x, 1.9, z, 0, 0, 0, false);
      for (let k = 0; k < 4; k++) dazu(S, quader(0.34, 3, 0.1), M.rot, x + Math.sin(k * 1.571) * 1.36, 5.4, z + Math.cos(k * 1.571) * 1.36, 0, k * 1.571, 0, false);
      this.hoefe.dazu(x, 5.4, z, ROT, 6, 0.25);
      this.trefferObjekte.push(p);
      this.kameraObjekte.push(p);
      this.kreise.push({ x, z, r: 1.75, oben: 99, aus: false });
    }
    // Bodenringe, Roste und dreieckige Glutfelder
    for (const q of [9, 18, 29]) dazu(S, new THREE.RingGeometry(q - 0.1, q + 0.1, 90).rotateX(-Math.PI / 2), M.strich, 0, 0.014, az, 0, 0, 0, false);
    for (let i = 0; i < 10; i++) {
      const w = (i / 10) * Math.PI * 2 + 0.31;
      dazu(S, quader(1.2, 0.03, 7), M.gitter, Math.sin(w) * 23.6, 0.012, az + Math.cos(w) * 23.6, 0, w, 0, false);
      dazu(S, quader(0.16, 0.035, 6.6), M.rot, Math.sin(w) * 23.6, 0.012, az + Math.cos(w) * 23.6, 0, w, 0, false);
    }
    for (let i = 0; i < 6; i++) {
      const w = (i / 6) * Math.PI * 2, x = Math.sin(w) * 13.5, z = az + Math.cos(w) * 13.5;
      const stoff = new THREE.MeshStandardMaterial({ color: 0x401808, emissive: 0xff6a1c, emissiveIntensity: 0.9 });
      const f = dazu(S, new THREE.CircleGeometry(2.5, 3).rotateX(-Math.PI / 2), stoff, x, 0.02, z, 0, w, 0, false);
      f.userData.dynamisch = true;
      // Roststäbe laufen mit der Dreiecksspitze und enden an den Kanten
      for (let k = -2; k <= 2; k++) {
        const l = 3.75 - Math.abs(k) * 1.074;
        dazu(S, quader(l, 0.05, 0.14).translate(l / 2 - 1.25, 0, k * 0.62), M.dunkel, x, 0.04, z, 0, w, 0, false);
      }
      dazu(S, new THREE.RingGeometry(2.5, 2.75, 3).rotateX(-Math.PI / 2), M.warn, x, 0.03, z, 0, w, 0, false);
      const st = new Hitzestoss(this, x, 0, z, { seite: 0, laenge: 6, takt: 7.2, versatz: i * 2.4, radius: 1.8 });
      st.aus = true;
      this.arenaGlut.push({ st, stoff });
    }
    this.schraffur(0, az + r - 4.5, 8, 1.4);
    for (const [x, z] of [[-27, az + 12], [27, az + 10], [-24, az - 19], [27, az - 14]]) this.vorrat(x, z, 28);
    for (const [x, z, d2] of [[-29, az + 4, 1.5], [29.4, az + 2, 1.5], [-29.4, az - 6, 1.4]]) this.kistenstapel(x, z, d2);
    this.jaeger = new Glutjaeger(this, { ...ARENA, z: az });
    this.jaeger.rumpf.position.z = az - 10;
    for (const f of this.jaeger.beine) this.jaeger.standort(f, f.fuss);
    this.feinde.push(this.jaeger);
    for (const m of this.jaeger.trefferMeshes) this.trefferObjekte.push(m);
    S.add(lavaFlaeche(new THREE.CircleGeometry(8, 40).rotateX(Math.PI / 2), 0, h - 0.8, az, { helligkeit: 0.6 }));
  }

  baueStimmung() {
    this.teilchen.push(
      new Schwebeteilchen(this.szene, { anzahl: 420, bereich: 32, farbe: 0xff8a34, groesse: 0.045, wind: [0.15, 0.7, 0.1], wirbel: 1.3, staerke: 0.9, funkeln: 1 }),
      new Schwebeteilchen(this.szene, { anzahl: 500, bereich: 34, farbe: 0xc8a898, groesse: 0.028, wind: [0.1, 0.2, 0.08], staerke: 0.35 })
    );
    const az = ARENA.z;
    this.dampf = new Dampf(this.szene, [
      [-8.4, 14.4, 2.6, 0.9, 9, 0.3], [10, 0, 2, 2.2, 6], [15, -2, 20, 3, 9], [-13, -2, 26, 3, 8], [3, 0, -2, 1.6, 4, 0.08],
      ...[-34, -48, -70, -86, -98].map((z) => [mitte(z) - 2.6, 0.2, z, 1, 4, 0.12]), ...[-40, -60, -80].map((z) => [9, -14, z, 5, 16, 0.12]),
      [-5, 0, -115, 1, 4], [5, 0, -137, 1, 4], [-19, 0, -179, 2.4, 8], [19, 0, -179, 2.4, 8], [0, -1, -179.5, 2.4, 7], [0, 0, -211, 1.6, 4, 0.1],
      ...[0.6, 1.7, 2.6, 3.6, 4.6, 5.6].map((w) => [Math.sin(w) * 28, 0, az + Math.cos(w) * 28, 2.6, 8, 0.12]),
    ], 0xb89080);
    this.spiegel = [[-10, 14, 49, 0, 1e9, -3], [-24, 24, -152, -176, -140, -176], [-24, 24, -183, -207, -176, -204], [-37, 37, az + 37, az - 37, -204, -1e9]].map(([x0, x1, z0, z1, ab, bis]) => ({ m: bodenSpiegel(this.szene, x0, x1, z0, z1, 0.03, 0.7), ab, bis }));
  }

  // ================================================================ Physik
  grundHoehe() {
    return -60;
  }

  aufGalerie(x, z, rand = 0.3) {
    return z < G0 + 0.4 && z > G1 - 0.6 && Math.abs(x - mitte(z)) < HALB + rand;
  }

  bodenHoehe(x, z, y) {
    const h = super.bodenHoehe(x, z, y);
    if (h >= 0 || y < -0.6) return h;
    if (this.aufGalerie(x, z)) return 0;
    return Math.hypot(x - ARENA.x, z - ARENA.z) < ARENA.r + 1.5 ? 0 : h;
  }

  kollidieren(p, r, hoehe) {
    super.kollidieren(p, r, hoehe);
    if (p.z < G0 && p.z > G1 && p.y > -1) {
      const m = mitte(p.z);
      p.x = Math.max(p.x, m - HALB + r);
      // Geländer: hält alles auf, was nicht darüberspringt
      if (p.y < 0.66 && !(p.z > OEFFNUNG[0] && p.z < OEFFNUNG[1]) && p.x < m + HALB + 0.3) p.x = Math.min(p.x, m + HALB - r);
    }
    if (p.z > ARENA.z + ARENA.r - 1 || p.z < ARENA.z - ARENA.r - 0.5) return;
    const dx = p.x - ARENA.x, dz = p.z - ARENA.z, d = Math.hypot(dx, dz), max = ARENA.r - 1.4 - r;
    // Im Kampf sind die Tornischen gesperrt, sonst stünde man dort sicher
    if (d <= max || (this.phase !== 'boss' && Math.abs(p.x) < 2.2 && Math.abs(dz) > 20)) return;
    p.x = ARENA.x + (dx / d) * max;
    p.z = ARENA.z + (dz / d) * max;
  }

  punktInWand(p) {
    if (super.punktInWand(p)) return true;
    if (p.z < G0 && p.z > G1) return p.x < mitte(p.z) - HALB || (p.y < 0 && p.y > -0.6 && this.aufGalerie(p.x, p.z));
    if (p.z < -226 && p.z > ARENA.z - ARENA.r) return p.y < 0 || Math.hypot(p.x - ARENA.x, p.z - ARENA.z) > ARENA.r + 0.5;
    return false;
  }

  hinterSchild(p) {
    return SCHILDE.some((z) => p.z > z && p.z < z + 3.1 && p.x < mitte(z) - 0.55);
  }

  // Wie schnell der Kühlvorrat sinkt (je Sekunde)
  hitzeLast(z) {
    if (z > G0 || this.phase === 'sieg' || z < -207) return 0;
    if (z > G1) return 1 / 55;
    return z > -151 ? 1 / 22 : 1 / 45;
  }

  // ================================================================ Missionsablauf
  get auftrag() {
    switch (this.phase) {
      case 'kuehlmodul': return 'Setze das neue Kühlmodul in den Kampfanzug ein.';
      case 'haupttor': return 'Öffne das Haupttor zum Versorgungstunnel.';
      case 'tunnel': return 'Durchquere den Torgang zur Galerie.';
      case 'galerie': return 'Schließe das Überdruckventil auf dem Seitenpfeiler – Schutz vor Hitzewellen bieten die Schilde.';
      case 'korridor': return 'Durchquere den überhitzten Versorgungskorridor. Türkise Lüfter füllen den Kühlvorrat auf.';
      case 'ofen': return `Fahre die Kühlpumpen in der Ofenhalle an (${this.pumpen.filter((p) => p.an).length}/2).`;
      case 'schleuse': return 'Erreiche die zentrale Wärmeschleuse.';
      case 'boss': return this.jaeger.offen ? 'Jetzt feuern: Der Glutjäger ist verwundbar!' : 'Weiche dem Glutjäger aus, bis er überhitzt und sich kühlen muss.';
      case 'ausgang': return 'Verlasse die Wärmeschleuse durch das hintere Tor.';
      default: return 'Feuergrenze durchquert.';
    }
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten('hoehle');
    if (this.checkpoint !== 'start') {
      this.anzug('Checkpoint geladen. Kühlmodul bereit.', 3000);
      return;
    }
    this.anzug('Oberer Erdmantel erreicht. Außentemperatur: 410 Grad. Standardkühlung am Limit.', 6000);
    this.nach(6.5, () => this.taven('Andere Leute fahren für so ein Klima in den Urlaub.', 4000));
    this.nach(11, () => this.phase === 'kuehlmodul' && this.anzug('Auf dem Vorplatz steht ein Kühlmodul der Wartungsmannschaft. Kompatibel.', 5000));
  }

  checkpointAnwenden(cp) {
    const stufe = STUFEN.indexOf(cp), erledigt = (...ids) => ids.forEach((id) => this.ausgeloest.add(id));
    if (stufe >= 1) {
      erledigt('a1');
      this.kuehlung = 1;
      this.modul.visible = false;
      this.modulLicht.userData.staerke = this.modulLicht.intensity = 0;
      this.gruen(this.torSchirm);
      this.torSetzen(this.haupttor, true, true);
      this.phase = 'galerie';
      this.spawn.set(0, 0, -21);
    }
    if (stufe >= 2) {
      erledigt('c1', 'c2', 'c3');
      this.gruen(this.ventilSchirm);
      this.torSetzen(this.torKorridor, true, true);
      this.phase = 'korridor';
      this.spawn.set(0, 0, -107);
    }
    if (stufe >= 3) {
      erledigt('d1');
      this.stoesseAus();
      this.phase = 'ofen';
      this.spawn.set(0, 0, -154);
    }
    if (stufe >= 4) {
      erledigt('e1', 'e2', 'e3');
      for (const p of this.pumpen) this.pumpeAn(p);
      this.torSetzen(this.torSchleuse, true, true);
      this.phase = 'schleuse';
      this.spawn.set(0, 0, -212);
    }
    this.sicher.copy(this.spawn);
    this.sicherAlt.copy(this.spawn);
  }

  modulEinsetzen() {
    this.phase = 'haupttor';
    this.kuehlung = 1;
    this.modul.visible = false;
    this.modulLicht.userData.staerke = this.modulLicht.intensity = 0;
    spiele('aufnehmen');
    const o = this.spieler.position.clone().setY(1.1);
    this.spiel.effekte.partikelAusstossen(o, 60, { farbe: 0x7af0ff, tempo: 5, leben: 0.9, groesse: 0.12, schwerkraft: 0 });
    this.spiel.effekte.blitz(o, 0x5fe8f0, 26, 0.5, 12);
    this.anzug('Erweitertes Kühlsystem aktiv. Vorrat hundert Prozent.', 4500);
    this.hinweis('In heißen Bereichen sinkt der Kühlvorrat (unten links). An türkisen Lüftern lädt er sich auf. Bei 0 % verbrennst du.', 9000);
    this.nach(1.5, () => this.ausloesen('a1'));
  }

  torOeffnen() {
    this.phase = 'tunnel';
    this.gruen(this.torSchirm);
    this.torSetzen(this.haupttor, true);
    this.spiel.kamera.schuetteln(0.35);
    this.nach(1, () => this.funk('PROTOKOLL 67 – DR. VOSS', '„Alle glauben, der Mantel heizt die Maschine. Es ist umgekehrt. Seit dem Volllastversuch heizt sie den Mantel.“', 8000));
  }

  ventilSchliessen() {
    this.phase = 'korridor';
    this.gruen(this.ventilSchirm);
    this.radDreht = 2.5;
    spiele('terminal');
    this.torSetzen(this.torKorridor, true);
    this.spiel.checkpointErreicht?.('korridor');
    this.anzug('Überdruck abgebaut. Keine weiteren Hitzewellen. Das Tor zum Versorgungskorridor ist offen.', 5500);
    this.ausloesen('c3');
  }

  stoesseAus() {
    for (const s of this.stoesse) s.aus = true;
  }

  pumpeAn(p) {
    p.an = true;
    this.gruen(p.schirm);
    p.mat.emissiveIntensity = 1.2;
    p.licht.userData.staerke = p.licht.intensity = 24;
  }

  pumpeStarten(p) {
    this.pumpeAn(p);
    spiele('generator');
    if (this.pumpen.some((q) => !q.an)) {
      this.ausloesen('e3');
      this.anzug(`Kühlpumpe ${p.nr} läuft. Eine fehlt noch.`, 3500);
      this.nach(4, () => this.funk('PROTOKOLL 71 – DR. VOSS', '„Je tiefer, desto schneller der Takt. Wir kühlen nicht mehr, um zu arbeiten. Wir kühlen, damit er nicht aufwacht.“', 8000));
      return;
    }
    this.phase = 'schleuse';
    this.torSetzen(this.torSchleuse, true);
    this.station('Kühlkreislauf geschlossen. Wärmeschleuse freigegeben. Jagdeinheit wird geweckt.', 5000);
  }

  bossBeginn() {
    this.phase = 'boss';
    this.torSetzen(this.torArena, false);
    this.boss = this.jaeger;
    this.jaeger.aktivieren();
    this.nach(1, () => this.funk('GLUTJÄGER', 'BEUTE ERFASST. KERNTEMPERATUR: STEIGEND.', 3500));
    this.nach(4, () => this.hinweis('Sein Panzer schluckt fast alles. Jeder Angriff heizt ihn auf – überhitzt muss er sich kühlen. Dann auf Rücken und Stacheln feuern!', 8500));
    this.nach(6, () => this.taven('Schnell, gereizt und zu warm angezogen. Kenn ich.', 3500));
  }

  bossKuehlt() {
    this.einmal('kuehlt', () => this.anzug('Kühlsystem des Gegners aktiv. Rückenpanzer offen – feuern!', 3500));
  }

  bossPrall() {
    this.einmal('prall', () => this.anzug('Aufprall! Er ist benommen.', 2500));
  }

  bossBesiegt() {
    this.phase = 'ausgang';
    this.kuehlung = 1;
    this.torSetzen(this.torAusgang, true);
    for (const g of this.arenaGlut) g.st.aus = true;
    this.nach(2, () => {
      spiele('erfolg');
      this.taven('Er musste sich abkühlen. Der GEOKERN kann das nicht.', 4500);
    });
    this.nach(7.5, () => this.station('Jagdeinheit verloren. Wärmeschleuse entriegelt. Abstieg in den tieferen Mantel frei.', 5000));
  }

  verlassen() {
    this.phase = 'sieg';
    this.spieler.siegen();
    spiele('erfolg');
    this.nach(1, () => this.anzug('Wärmeschleuse passiert. Außentemperatur: 690 Grad. Tendenz steigend.', 4000));
    this.nach(5.5, () => this.spiel.levelGeschafft());
  }

  // ================================================================ Update
  grafikUpdate(dt, spieler, kamera) {
    const z = kamera.position.z, an = !!this.spiel.q.spiegel;
    for (const s of this.spiegel) s.m.visible = an && z <= s.ab && z > s.bis;
    super.grafikUpdate(dt, spieler, kamera);
  }

  grafikEntsorgen() {
    super.grafikEntsorgen();
    for (const s of this.spiegel) s.m.dispose();
  }

  update(dt, spieler) {
    this.spieler = spieler;
    this.basisUpdate(dt, spieler);
    this.zeitgeberAktualisieren(dt);
    const p = spieler.position;

    switch (this.phase) {
      case 'tunnel':
        if (p.z < -20) {
          this.phase = 'galerie';
          this.spiel.checkpointErreicht?.('galerie');
        }
        break;
      case 'galerie':
        if (p.z < -30) this.einmal('ausblick', () => this.nach(1, () => this.taven('Unten Lava, oben Lava. Wenigstens ist die Aussicht konsequent.', 4500)));
        if (p.z < -33) this.ausloesen('c1');
        if (p.x > 0 && p.z < -58) this.ausloesen('c2');
        break;
      case 'korridor':
        if (p.z < -106) this.einmal('korridor', () => this.hinweis('Flammenstöße: Funken kündigen sie an. Lauf durch, sobald die Flamme erlischt.', 6500));
        if (p.z < -114) this.ausloesen('d1');
        if (p.z < -152.6) {
          this.phase = 'ofen';
          this.stoesseAus();
          this.spiel.checkpointErreicht?.('ofen');
        }
        break;
      case 'ofen':
        if (p.z < -153) this.ausloesen('e1');
        if (p.z < -178) this.ausloesen('e2');
        if (p.z < -155) this.einmal('waechter', () => this.nach(1.5, () => this.hinweis('Glutwächter: Nach dem Flammenstoß klappt er seine Kühlrippen auf – dann richtet jeder Treffer mehr Schaden an.', 7500)));
        break;
      case 'schleuse':
        if (p.z < -210) this.einmal('schleuse', () => this.spiel.checkpointErreicht?.('schleuse'));
        if (p.z < ARENA.z + ARENA.r - 4) this.bossBeginn();
        break;
      case 'ausgang':
        if (p.z < ARENA.z - ARENA.r - 6) this.verlassen();
        break;
    }

    this.kuehlvorratAktualisieren(dt, p);
    if (p.z > -112 && p.z < 0) this.welle.update(dt, spieler, this.phase === 'galerie' && p.z < G0 - 3 && p.z > G1 + 1 && Math.abs(p.x - mitte(p.z)) < 6);
    else if (this.welle.laeuft) this.welle.update(dt, spieler, false);
    if (p.z < -95 && p.z > -160) for (const s of this.stoesse) s.update(dt, spieler);
    if (p.z < -205) {
      const heiss = this.phase === 'boss' && this.jaeger.phase2 && this.jaeger.zustand !== 'tod';
      if (heiss) this.einmal('glutfelder', () => {
        this.anzug('Achtung: Die Glutfelder im Boden stehen unter Druck.', 3500);
        for (const g of this.arenaGlut) g.st.versatz -= this.zeit - 1; // beginnt mit einer Pause
      });
      for (const g of this.arenaGlut) {
        g.st.aus = !heiss;
        g.st.update(dt, spieler);
        const warnt = heiss && g.st.ruhe === 0;
        g.stoff.emissiveIntensity = warnt ? 2.4 + Math.sin(this.zeit * 26) * 1.2 : 0.8 + Math.sin(this.zeit * 1.4) * 0.15;
      }
    }
    for (const k of this.kuehler) k.update(dt, spieler);
    this.vorraeteAktualisieren(dt, spieler);
    this.toreAktualisieren(dt);
    this.rettungsleine(dt, spieler, { verloren: p.y < -3 || (p.y < -0.9 && p.z < -175 && p.z > -184), verlust: 30 });
    this.modul.rotation.y += dt * 0.8;
    this.modul.position.y = 1.85 + Math.sin(this.zeit * 1.8) * 0.06;
    this.kuebel.position.set(Math.sin(this.zeit * 0.12) * 15, 0, -179.5);
    if (this.radDreht > 0) {
      this.radDreht -= dt;
      this.rad.rotateZ(dt * 4);
    }
  }

  entsorgen() {
    umgebungStoppen();
  }
}

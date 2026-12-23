import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LevelBasis } from './levelBasis.js';
import { Aufklaerungsdrohne, Spaeher, Abbaumaschine } from './feinde.js';
import { Felsbrecher } from './felsbrecher.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import {
  gitterbodenTextur, felsTextur, betonTextur, warnstreifenTextur, bildschirmTextur, kettenTextur, zufallsGenerator,
  paneelTextur, mitRelief,
} from './texturen.js';
import { innenUmgebung, weltUV, felsbrocken, felsRelief, lichtkegel, Schwebeteilchen, tiefenNebel } from './grafik.js';
import { dazu, fass, haengekabel, rohrbuendel, schutt } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 4 – UNTER DER WELT  (Kapitel I – Der Abstieg, Kapitelabschluss)
// Riesiges unterirdisches Bergwerk. Ablauf:
//   A  Förderhof (y 0): verlassenes Bergwerk erkunden, Grubenplan im Steigerbüro
//   B  Wettertunnel (y 0): Grubengas – Tunnelbelüftung aktivieren
//   C  Große Abbaukammer (y -8): außer Kontrolle geratene Bergbaumaschinen,
//      Erzloren auf den Gleisen, zwei Sicherungsschalter
//   D  Sicherheitsbarriere zur Erdkruste öffnen (Stellung halten)
//   E  Brecherkammer: Endboss FELSBRECHER, danach der untere Transportaufzug
// Checkpoints: start · tunnel · kammer · arena
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.05) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const KAMMER = -8; // Bodenhöhe ab der Abbaukammer
const ARENA = { x: 0, z: -290, r: 24, innen: 10, mitte: 17 };
const SEKTOREN = 12;
const GESCHUETZT = new Set([3, 9]); // Nord (Aufzug) und Süd (Eingang) brechen nie
const GLEISE = [-150, -190]; // Erzlorengleise quer durch die Kammer

export class Level4 extends LevelBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 4 – Unter der Welt';
    this.sichtweite = 150;
    this.phase = 'erkunden';
    this.spawn = new THREE.Vector3(0, 0, 28);
    this.spawnGier = Math.PI;
    this.vorraete = [];
    this.timer = [];
    this.hinweiseGezeigt = new Set();
    this.ausgeloest = new Set();
    this.zufall = zufallsGenerator(404);
    this.planGelesen = false;
    this.belueftung = false;
    this.gas = 1; // Gasstärke im Wettertunnel
    this.gasSicht = 0;
    this.schalter = [];
    this.platten = [];
    this.loren = [];
    this.luefter = [];
    this.barriereFortschritt = 0;

    this.material();
    this.baueLicht();
    this.baueFoerderhof();
    this.baueTunnel();
    this.baueKammer();
    this.baueBarriere();
    this.baueArena();
    this.ausstatten();

    this.begegnungen = {
      e1: () => [this.spaeher(-3, -34, 0), this.spaeher(4, -30, 0), this.drohne(0, 6, -20)],
      t1: () => [this.maschine(0, -98, 0), this.drohne(-2, 4, -90)],
      c1: () => [this.maschine(-14, -158, KAMMER), this.maschine(12, -164, KAMMER), this.drohne(0, KAMMER + 6, -170)],
      c1b: () => [this.maschine(-44, -190, KAMMER)],
      c2: () => [this.spaeher(-6, -200, KAMMER), this.spaeher(10, -206, KAMMER), this.maschine(40, -150, KAMMER)],
      b1: () => [this.maschine(-44, -190, KAMMER), this.maschine(40, -190, KAMMER), this.drohne(-20, KAMMER + 7, -200), this.drohne(20, KAMMER + 7, -200)],
      b2: () => [this.spaeher(-44, -150, KAMMER), this.spaeher(40, -150, KAMMER), this.drohne(0, KAMMER + 8, -180)],
      b3: () => [this.maschine(40, -190, KAMMER), this.maschine(-44, -150, KAMMER)],
      p2: () => [this.drohne(-16, KAMMER + 7, -280), this.drohne(16, KAMMER + 7, -300)],
    };

    this.checkpointAnwenden(checkpoint);
    const beweglich = [
      ...this.vorraete.map((v) => v.gruppe), ...this.platten.map((p) => p.mesh), ...this.loren.map((l) => l.gruppe),
      ...this.luefter, ...this.schalter.map((s) => s.hebel), this.aufzug, this.barriereTor, this.barriereFeld,
      this.arenaTor?.mesh, this.aufzugTor?.mesh, this.baggerRad, ...this.feinde.map((f) => f.gruppe || f.wurzel),
    ];
    for (const o of beweglich) if (o) o.userData.dynamisch = true;
    this.statischZusammenfassen();
  }

  // Boden ohne Kollisionsboxen: Förderhof/Tunnel y 0, ab der Kammer y -8,
  // um die Arena herum ein tiefer Schacht, zerbrochene Platten = Abgrund.
  grundHoehe(x, z) {
    if (z > -110) return 0;
    if (z > -262) return KAMMER;
    if (z > -268 && Math.abs(x) < 5) return KAMMER; // Steg vom Tunnel
    const dx = x - ARENA.x, dz = z - ARENA.z;
    const r = Math.hypot(dx, dz);
    if (r <= ARENA.r) {
      if (r < ARENA.innen) return KAMMER;
      const p = this.platteAn(dx, dz, r);
      return p && p.zustand === 'weg' ? -200 : KAMMER;
    }
    if (Math.abs(x) < 3 && z < -312 && z > -318) return KAMMER; // Steg zum Aufzug
    return -200;
  }

  platteAn(dx, dz, r) {
    let a = Math.atan2(-dz, dx) * (180 / Math.PI) + 15;
    a = ((a % 360) + 360) % 360;
    const sektor = Math.floor(a / 30) % SEKTOREN;
    const ring = r < ARENA.mitte ? 0 : 1;
    return this.platten[ring * SEKTOREN + sektor];
  }

  // Reine Kulisse und Stimmung – ohne Einfluss auf Laufwege
  ausstatten() {
    const M = this.M, S = this.szene, z = zufallsGenerator(909), K = KAMMER;
    // Zerklüftete Decken mit Tropfsteinen
    const tropfen = (n, x0, x1, z0, z1, y, max) => {
      for (let i = 0; i < n; i++) {
        const h = 1.2 + z() * z() * max;
        dazu(S, new THREE.ConeGeometry(0.3 + h * 0.13, h, 7), M.fels, x0 + z() * (x1 - x0), y - h / 2 + 0.8, z0 + z() * (z1 - z0), Math.PI, z() * 6, 0, false);
      }
    };
    tropfen(50, -22, 22, -38, 34, 27.6, 7);
    tropfen(80, -44, 44, -220, -112, 33.6, 10);
    tropfen(46, -34, 34, -328, -264, 39.6, 11);
    // Geröll am Fuß der Wände
    const geroell = (n, ort, max) => {
      for (let i = 0; i < n; i++) {
        const g = 0.25 + z() * z() * max, [x, y, zz] = ort();
        dazu(S, felsbrocken(g), M.erz, x, y + g * 0.2, zz, z() * 3, z() * 3);
      }
    };
    geroell(60, () => [(z() < 0.5 ? -1 : 1) * (22.6 + z() * 1.2), 0, 34 - z() * 72], 1.5);
    geroell(40, () => [(z() < 0.5 ? -1 : 1) * (4.5 + z() * 0.3), 0, -62 - z() * 46], 0.45);
    geroell(80, () => [-45.4 + z() * 1.6, K, -114 - z() * 108], 1.8);
    geroell(30, () => [31.4 - z(), K, -114 - z() * 88], 1);
    for (const [x, y, zz] of [[-21, 0, 26], [21, 0, 20], [-22, 0, -36], [-40, K, -134], [-40, K, -202], [28, K, -220], [-26, K, -221]]) schutt(S, M.erz, M.dunkel, x, zz, 2.6, 34, z, y);
    // Erzadern glimmen im Fels
    for (let i = 0; i < 46; i++) {
      const s = z() < 0.5 ? -1 : 1, kammer = z() < 0.62;
      const x = kammer ? (s < 0 ? -45.3 : 45.3) : s * 23.4;
      const zz = kammer ? -116 - z() * 104 : 32 - z() * 70, y = (kammer ? (s > 0 ? 6 : K) : 0) + 1.5 + z() * 9;
      for (let k = 0; k < 4; k++) dazu(S, new THREE.OctahedronGeometry(0.12 + z() * 0.22), M.ader, x, y + (z() - 0.5) * 1.6, zz + (z() - 0.5) * 2.2, z() * 3, z() * 3, 0, false);
      if (i % 2) this.hoefe.dazu(x - s * 0.5, y, zz, 0xff7a20, 2.6, 0.2);
    }
    // Leitungen
    rohrbuendel(S, M.metall, M.dunkel, 'z', 23.3, 5.4, -20, 38, [0.3, 0.18, 0.18], [0, 1, 0]);
    rohrbuendel(S, M.rost, M.dunkel, 'z', 4.6, 3.6, -84, 50, [0.16, 0.12], [0, 1, 0]);
    rohrbuendel(S, M.rost, M.dunkel, 'z', -4.6, 2.6, -78, 60, [0.12, 0.12], [0, 1, 0]);
    for (let zz = -46; zz > -106; zz -= 6) haengekabel(S, M.dunkel, [2.4, 6.6, zz], [2.4, 6.6, zz - 6], 0.6, 0.04);
    for (let zz = -232; zz > -258; zz -= 6) haengekabel(S, M.dunkel, [2.4, K + 6.6, zz], [2.4, K + 6.6, zz - 6], 0.6, 0.04);
    for (const [a, b] of [[[7, 5, 30], [7, 5, 14]], [[7, 5, 14], [-7, 5, 0]], [[-7, 5, 0], [7, 5, -14]], [[7, 5, -14], [-7, 5, -32]], [[-7, 5, -32], [7, 5, -36]]]) haengekabel(S, M.dunkel, a, b, 1.1);
    for (const x of [-14, -18, 14, 18]) haengekabel(S, M.dunkel, [x, K + 6, x % 7 ? -160 : -132], [x, K + 6, x % 7 ? -200 : -218], 1.6, 0.035);
    for (let i = 0; i < 14; i++) {
      const x = -36 + z() * 66, zz = -116 - z() * 100;
      haengekabel(S, M.dunkel, [x, 32, zz], [x + (z() - 0.5) * 34, 31, zz + (z() - 0.5) * 24], 4 + z() * 8, 0.06);
    }
    for (const [x, y, zz, l] of [[-22, 0, 8, 0], [-21.3, 0, 8.7, 0], [20.6, 0, 26, 0], [-8, 0, -36.5, 1], [-30, K, -140, 0], [-29.2, K, -140.6, 0], [28, K, -148, 0], [-30, K, -196, 1], [26, K, -213, 0]]) fass(S, M.gelbDunkel, M.dunkel, x, y, zz, !!l);
    // Zusätzliche Lichter (der Licht-Pool wählt die nächsten aus)
    const licht = (x, y, zz, staerke, weite, farbe = 0xffd2a0) => {
      const l = new THREE.PointLight(farbe, staerke, weite, 1.5);
      l.position.set(x, y, zz);
      S.add(l);
    };
    for (const [x, zz] of [[7, 30], [7, 14], [-7, 0], [7, -14], [-7, -32], [7, -36]]) licht(x, 4.9, zz, 34, 22);
    for (const zz of [-64, -100]) licht(0, 5.6, zz, 30, 20);
    for (const [x, zz] of [[-14, -132], [14, -132], [-18, -160], [18, -160], [-18, -200], [18, -200], [-14, -218], [14, -218]]) licht(x, K + 6, zz, 52, 28);
    for (const zz of [-235, -250]) licht(0, K + 6, zz, 30, 20);
    licht(-10, 9, 14, 26, 18);
    licht(-33, 4, -212, 60, 30);
    licht(0, K - 14, -290, 260, 70, 0xff6a20);
    for (const w of [0.6, 2.5, 3.8, 5.6]) {
      const a = new THREE.Vector3(ARENA.x + Math.cos(w) * (ARENA.r + 2.2), K + 15, ARENA.z - Math.sin(w) * (ARENA.r + 2.2));
      S.add(lichtkegel(a, 30, 9, 0xffb060, 0.15, new THREE.Vector3(ARENA.x + Math.cos(w) * 5, K, ARENA.z - Math.sin(w) * 5)));
      this.hoefe.dazu(a.x, a.y, a.z, 0xffb060, 6, 0.45);
    }
    // Scheinwerfer der Muldenkipper
    for (const [x, zz, d] of [[-13, 14, 0.25], [-12, -22, -0.15]]) {
      const v = new THREE.Vector3(Math.sin(d), 0, Math.cos(d));
      const a = new THREE.Vector3(x, 2.7, zz).addScaledVector(v, 4.7);
      S.add(lichtkegel(a, 11, 3, 0xffc070, 0.18, a.clone().addScaledVector(v, 10).setY(0.4)));
      this.hoefe.dazu(a.x, a.y, a.z, 0xffb060, 4, 0.35);
    }
    this.teilchen.push(
      new Schwebeteilchen(S, { anzahl: 700, bereich: 30, farbe: 0xffc890, groesse: 0.03, wind: [0.12, 0.05, 0.1], staerke: 0.55 }),
      (this.glutStaub = new Schwebeteilchen(S, { anzahl: 320, bereich: 40, farbe: 0xff7a2a, groesse: 0.055, wind: [0.2, 1.6, 0.1], wirbel: 1.2, staerke: 0, funkeln: 1 }))
    );
    tiefenNebel(K - 3, K - 48, 0xa83c08, 0.9);
  }

  // ================================================================ Material
  material() {
    const gitter = gitterbodenTextur();
    this.M = {
      deck: new THREE.MeshStandardMaterial({ ...mitRelief(gitter, 3), color: 0xa8a49c, roughness: 0.4, metalness: 0.6 }),
      boden: new THREE.MeshStandardMaterial({ ...mitRelief(felsTextur(83), 3), color: 0x9a8c7a, roughness: 0.92 }),
      beton: new THREE.MeshStandardMaterial({ ...mitRelief(betonTextur(13), 2), color: 0x8a867e, roughness: 0.85 }),
      fels: new THREE.MeshStandardMaterial({ ...mitRelief(felsTextur(77), 4), color: 0xc8b8a4, roughness: 0.95 }),
      metall: new THREE.MeshStandardMaterial({ color: 0x5c5a56, roughness: 0.45, metalness: 0.8 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x34343a, roughness: 0.5, metalness: 0.75 }),
      kiste: new THREE.MeshStandardMaterial({ ...mitRelief(paneelTextur(1), 3), color: 0x807a70, roughness: 0.6, metalness: 0.5 }),
      ader: new THREE.MeshStandardMaterial({ color: 0xff8a30, emissive: 0xff6a10, emissiveIntensity: 1.6 }),
      rost: new THREE.MeshStandardMaterial({ color: 0x5a3e2a, roughness: 0.75, metalness: 0.5 }),
      gelb: new THREE.MeshStandardMaterial({ color: 0xb08a2a, roughness: 0.5, metalness: 0.45 }),
      gelbDunkel: new THREE.MeshStandardMaterial({ color: 0x6e5a28, roughness: 0.55, metalness: 0.5 }),
      warn: new THREE.MeshStandardMaterial({ map: warnstreifenTextur(), roughness: 0.6 }),
      lampe: new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xffa040, emissiveIntensity: 2.2 }),
      erz: new THREE.MeshStandardMaterial({ color: 0x4c4640, roughness: 0.95, flatShading: true }),
      reifen: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }),
      rot: new THREE.MeshStandardMaterial({ color: 0xa01810, emissive: 0xff2010, emissiveIntensity: 1.8 }),
      tuerkis: new THREE.MeshStandardMaterial({ color: 0x1fb8b2, emissive: 0x22d8d2, emissiveIntensity: 1.4 }),
      kette: new THREE.MeshStandardMaterial({ map: kettenTextur(), roughness: 0.85, metalness: 0.55 }),
    };
    this.M.warn.map.repeat.set(3, 1);
    this.warnLicht = new THREE.MeshStandardMaterial({ color: 0x401010, emissive: 0xff2010, emissiveIntensity: 0.2 });
  }

  // ================================================================ Licht
  baueLicht() {
    this.szene.background = new THREE.Color(0x0c0a08);
    this.szene.fog = new THREE.FogExp2(0x11151a, 0.012);
    this.himmel = innenUmgebung(this.spiel.renderer, { oben: 0x1c242e, wand: 0x161b22, unten: 0x0c0c0e, band: 0xffd8b0, helligkeit: 6, zweitband: 0x7fa8d0 });
    this.szene.environment = this.himmel.umgebung;
    this.szene.environmentIntensity = 0.85;
    this.bild = { belichtung: 1.4, kontrast: 1.1, saettigung: 1, schatten: 0xe4ecff, lichter: 0xfff6ea, vignette: 0.38 };
    this.hemi = new THREE.HemisphereLight(0x8fa3b8, 0x2a2420, 0.9);
    this.szene.add(this.hemi);
    const sonne = new THREE.DirectionalLight(0xe0e6f0, 0.5);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    const s = sonne.shadow.camera;
    s.left = -40; s.right = 40; s.top = 40; s.bottom = -40; s.near = 1; s.far = 120;
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.03;
    this.szene.add(sonne, sonne.target);
    this.sonne = sonne;
    // Feste Natriumdampf-Lichter (Anzahl bleibt konstant)
    this.lichter = [];
    for (const [x, y, z, staerke] of [
      [0, 9, 12, 60], [15, 5, -9, 26], [0, 5, -78, 34], [11, 5, -53, 30],
      [-18, 8, -150, 90], [18, 8, -195, 90], [0, 8, -225, 50], [-12, 10, -290, 110], [12, 10, -290, 110],
    ]) {
      const l = new THREE.PointLight(0xffd2a0, staerke, 48, 1.3);
      l.position.set(x, y, z);
      this.szene.add(l);
      this.lichter.push(l);
    }
    this.tunnelLicht = this.lichter[2];
  }

  // ================================================================ Bauhilfen
  boden(x0, x1, z0, z1, y, dicke = 0.6, mat = this.M.deck, kollision = true) {
    const b = Math.abs(x1 - x0), t = Math.abs(z1 - z0);
    const m = new THREE.Mesh(weltUV(new THREE.BoxGeometry(b, dicke, t), 6, (x0 + x1) / 2, 0, (z0 + z1) / 2), mat);
    m.position.set((x0 + x1) / 2, y - dicke / 2, (z0 + z1) / 2);
    m.receiveShadow = true;
    this.szene.add(m);
    this.trefferObjekte.push(m);
    if (kollision) this.kollisionsBox(Math.min(x0, x1), y - dicke, Math.min(z0, z1), Math.max(x0, x1), y, Math.max(z0, z1));
    return m;
  }

  felswand(x0, x1, z0, z1, y0, y1, kollision = true) {
    const b = Math.abs(x1 - x0), t = Math.abs(z1 - z0), h = y1 - y0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), this.M.fels);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.szene.add(m);
    // Begehbare Terrassen und enge Tunnel ruhig, hohe Kammerwände kräftig
    const niedrig = h < 9;
    this.reliefDazu(m, this.M.fels, x0, x1, y0, y1, z0, z1, { ausschlag: niedrig ? 0.35 : 0.8, oben: niedrig ? 0 : 1.7, abHoehe: 0, kachel: 11 });
    if (kollision) this.kollisionsBox(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1));
    this.kameraObjekte.push(m);
    this.trefferObjekte.push(m);
    return m;
  }

  gelaender(x0, z0, x1, z1, y = 0, hoehe = 1.1, kollision = true) {
    const M = this.M;
    const laenge = Math.hypot(x1 - x0, z1 - z0);
    const g = new THREE.Group();
    g.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    g.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    for (const h of [hoehe, hoehe * 0.55]) {
      const rohr = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, laenge, 6), M.gelb);
      rohr.rotation.x = Math.PI / 2;
      rohr.position.y = h;
      g.add(rohr);
    }
    const n = Math.max(1, Math.round(laenge / 2));
    for (let i = 0; i <= n; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, hoehe, 0.08), M.gelbDunkel);
      p.position.set(0, hoehe / 2, -laenge / 2 + (laenge * i) / n);
      g.add(p);
    }
    this.szene.add(g);
    if (!kollision) return null;
    const d = 0.12;
    return this.kollisionsBox(Math.min(x0, x1) - d, y, Math.min(z0, z1) - d, Math.max(x0, x1) + d, y + hoehe, Math.max(z0, z1) + d);
  }

  kasten(x, y, z, b, h, t, mat, drehung = 0, kollision = true) {
    const m = new THREE.Mesh(box(b, h, t, 0.06), mat);
    m.position.set(x, y + h / 2, z);
    m.rotation.y = drehung;
    m.castShadow = true;
    m.receiveShadow = true;
    this.szene.add(m);
    if (kollision) {
      const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
      const hb = (b * c + t * s) / 2, ht = (b * s + t * c) / 2;
      this.kollisionsBox(x - hb, y, z - ht, x + hb, y + h, z + ht);
      this.trefferObjekte.push(m);
      this.kameraObjekte.push(m);
    }
    return m;
  }

  lampe(x, y, z, b = 0.5, h = 0.25, t = 0.25, mat = this.M.lampe) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), mat);
    l.position.set(x, y, z);
    this.szene.add(l);
    return l;
  }

  // Lampenmast mit Natriumleuchte
  mast(x, y, z, hoehe = 5) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, hoehe, 8), this.M.dunkel);
    p.position.set(x, y + hoehe / 2, z);
    this.szene.add(p);
    this.lampe(x, y + hoehe + 0.1, z, 0.6, 0.25, 0.35);
    this.hoefe.dazu(x, y + hoehe + 0.05, z, 0xffa040, 3.2, 0.4);
    this.szene.add(lichtkegel(new THREE.Vector3(x, y + hoehe, z), hoehe, 2.4, 0xffa850, 0.16));
    this.kollisionsBox(x - 0.15, y, z - 0.15, x + 0.15, y + hoehe, z + 0.15);
  }

  terminal(ort, drehung) {
    const M = this.M;
    const g = new THREE.Group();
    g.position.copy(ort);
    g.rotation.y = drehung;
    this.szene.add(g);
    const fuss = new THREE.Mesh(box(0.9, 1.15, 0.7), M.dunkel);
    fuss.position.y = 0.58;
    fuss.castShadow = true;
    g.add(fuss);
    const pult = new THREE.Mesh(box(1.1, 0.1, 0.75, 0.03), M.metall);
    pult.position.set(0, 1.2, 0.05);
    pult.rotation.x = 0.4;
    g.add(pult);
    const schirmMat = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 1.8 });
    const schirm = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.5), schirmMat);
    schirm.position.set(0, 1.26, 0.06);
    schirm.rotation.x = -Math.PI / 2 + 0.4;
    g.add(schirm);
    const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
    const hb = 0.5 * c + 0.4 * s, ht = 0.5 * s + 0.4 * c;
    this.kollisionsBox(ort.x - hb, ort.y, ort.z - ht, ort.x + hb, ort.y + 1.2, ort.z + ht);
    this.trefferObjekte.push(fuss);
    return schirmMat;
  }

  gruen(mat) {
    mat.color.set(0x1fb8b2);
    mat.emissive.set(0x22d8d2);
  }

  vor(ort, drehung, abstand = 1.0) {
    return ort.clone().add(new THREE.Vector3(Math.sin(drehung) * abstand, 0, Math.cos(drehung) * abstand));
  }

  // Gleis entlang z (x fest) oder entlang x (z fest)
  gleis(achse, fest, von, bis, y) {
    const M = this.M;
    const laenge = Math.abs(bis - von);
    const mitte = (von + bis) / 2;
    for (const s of [-0.72, 0.72]) {
      const schiene = new THREE.Mesh(new THREE.BoxGeometry(achse === 'z' ? 0.12 : laenge, 0.14, achse === 'z' ? laenge : 0.12), M.metall);
      if (achse === 'z') schiene.position.set(fest + s, y + 0.2, mitte);
      else schiene.position.set(mitte, y + 0.2, fest + s);
      schiene.receiveShadow = true;
      this.szene.add(schiene);
    }
    const n = Math.floor(laenge / 0.9);
    const schwellenGeo = new THREE.BoxGeometry(achse === 'z' ? 2.1 : 0.22, 0.12, achse === 'z' ? 0.22 : 2.1);
    for (let i = 0; i < n; i++) {
      const w = Math.min(von, bis) + 0.45 + i * 0.9;
      const s = new THREE.Mesh(schwellenGeo, M.rost);
      if (achse === 'z') s.position.set(fest, y + 0.07, w);
      else s.position.set(w, y + 0.07, fest);
      this.szene.add(s);
    }
  }

  // Erzlore (Wagen mit Gestein)
  lore(eltern, x, y, z, drehung = 0) {
    const M = this.M;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = drehung;
    const wanne = new THREE.Mesh(box(1.9, 1.1, 2.4, 0.08), M.rost);
    wanne.position.y = 1.05;
    wanne.castShadow = true;
    g.add(wanne);
    const ladung = new THREE.Mesh(felsbrocken(0.9), M.erz);
    ladung.scale.set(1, 0.45, 1.3);
    ladung.position.y = 1.65;
    g.add(ladung);
    for (const zz of [-0.8, 0.8]) for (const xx of [-0.72, 0.72]) {
      const rad = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.18, 12), M.dunkel);
      rad.rotation.z = Math.PI / 2;
      rad.position.set(xx, 0.38, zz);
      g.add(rad);
    }
    eltern.add(g);
    return g;
  }

  // Muldenkipper (wie im ersten Bild)
  muldenkipper(x, z, drehung) {
    const M = this.M;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = drehung;
    this.szene.add(g);
    const teil = (geo, mat, px, py, pz) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    teil(box(3.6, 1.0, 8.6, 0.1), M.dunkel, 0, 1.9, 0);
    for (const zz of [-2.8, 2.6]) for (const s of [-1, 1]) {
      const r = teil(new THREE.CylinderGeometry(1.55, 1.55, 1.2, 20), M.reifen, s * 2.1, 1.55, zz);
      r.rotation.z = Math.PI / 2;
      teil(new THREE.CylinderGeometry(0.7, 0.7, 1.25, 12), M.gelbDunkel, s * 2.1, 1.55, zz).rotation.z = Math.PI / 2;
    }
    const mulde = teil(box(4.8, 2.2, 6.4, 0.15), M.gelb, 0, 3.6, -1.0);
    mulde.rotation.x = -0.05;
    teil(felsbrocken(1.8), M.erz, 0, 4.9, -1.2).scale.set(1.2, 0.45, 1.5);
    teil(box(4.9, 0.3, 1.8, 0.05), M.gelb, 0, 4.7, 2.9);
    // Fahrerhaus
    teil(box(2.0, 1.6, 1.6, 0.1), M.gelb, -1.2, 3.5, 3.0);
    teil(new THREE.BoxGeometry(1.7, 0.7, 0.05), M.lampe, -1.2, 3.7, 3.82);
    teil(box(3.4, 1.3, 1.2, 0.08), M.gelbDunkel, 0.4, 2.6, 3.9);
    for (const s of [-1.2, 1.2]) teil(new THREE.BoxGeometry(0.4, 0.3, 0.1), M.lampe, s, 2.7, 4.52);
    teil(new THREE.BoxGeometry(3.2, 0.6, 0.1), M.dunkel, 0.4, 2.2, 4.52);
    const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
    const hb = (5 * c + 9 * s) / 2, ht = (5 * s + 9 * c) / 2;
    this.kollisionsBox(x - hb, 0, z - ht, x + hb, 5, z + ht);
  }

  // ================================================================ A: Förderhof
  baueFoerderhof() {
    const M = this.M;
    this.boden(-24, 24, 36, -40, 0, 0.6, M.boden, false);
    // Felswände und Decke
    this.felswand(-30, -24, 38, -44, -1, 28);
    this.felswand(24, 30, 38, -44, -1, 28);
    this.felswand(-30, 30, 42, 36, -1, 28);
    this.felswand(-24, -5, -40, -46, -1, 28);
    this.felswand(5, 24, -40, -46, -1, 28);
    this.felswand(-5, 5, -40, -46, 7.5, 28);
    const decke = new THREE.Mesh(felsRelief(-30, 30, -1, 1, -43, 43, { ausschlag: 2.2, kachel: 11 }), M.fels);
    decke.position.set(0, 29, -3);
    this.szene.add(decke);
    // Felsbrocken am Rand
    for (let i = 0; i < 14; i++) {
      const s = 0.8 + this.zufall() * 1.8;
      const f = new THREE.Mesh(felsbrocken(s), M.fels);
      const seite = i % 2 ? 1 : -1;
      f.position.set(seite * (21 + this.zufall() * 2.5), s * 0.5, 30 - this.zufall() * 66);
      f.rotation.set(this.zufall() * 3, this.zufall() * 3, 0);
      this.szene.add(f);
    }
    // Gleise ins Bergwerk (wie im Bild)
    this.gleis('z', 1.5, 34, -110, 0);
    this.gleis('z', -2.5, 20, -40, 0);
    const loren = new THREE.Group();
    this.szene.add(loren);
    this.lore(loren, 1.5, 0.15, -14);
    this.lore(loren, 1.5, 0.15, -16.8);
    this.lore(loren, -2.5, 0.15, 6);
    this.kollisionsBox(0.4, 0, -18.3, 2.6, 2, -12.5);
    this.kollisionsBox(-3.6, 0, 4.6, -1.4, 2, 7.4);
    // Muldenkipper
    this.muldenkipper(-13, 14, 0.25);
    this.muldenkipper(-12, -22, -0.15);
    // Förderbrücke mit Erz (links oben)
    const fb = new THREE.Group();
    this.szene.add(fb);
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 70), M.rost);
    band.position.set(-19, 9, -2);
    fb.add(band);
    for (let z = 32; z > -36; z -= 2.2) {
      const erz = new THREE.Mesh(felsbrocken(0.75), M.erz);
      erz.position.set(-19 + (this.zufall() - 0.5) * 0.8, 9.55, z);
      erz.scale.set(1, 0.6, 1.2);
      fb.add(erz);
    }
    for (const s of [-1.35, 1.35]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 70), M.gelbDunkel);
      r.position.set(-19 + s, 9.6, -2);
      fb.add(r);
    }
    for (let z = 30; z > -36; z -= 11) {
      for (const s of [-1, 1]) {
        const stuetze = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 0.4), M.rost);
        stuetze.position.set(-19 + s * 1.3, 4.5, z);
        fb.add(stuetze);
        this.kollisionsBox(-19 + s * 1.3 - 0.2, 0, z - 0.2, -19 + s * 1.3 + 0.2, 9, z + 0.2);
      }
      const quer = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, 0.3), M.rost);
      quer.position.set(-19, 4, z);
      quer.rotation.z = 0.6;
      fb.add(quer);
      this.lampe(-17.6, 8.6, z, 0.3, 0.2, 0.5);
    }
    // Steigerbüro (Container) rechts
    this.kasten(19.5, 0, -2.5, 8, 3.2, 0.3, M.gelbDunkel, 0);
    this.kasten(19.5, 0, -15.5, 8, 3.2, 0.3, M.gelbDunkel, 0);
    this.kasten(23.4, 0, -9, 0.3, 3.2, 13, M.gelbDunkel, 0);
    this.kasten(15.6, 0, -4.5, 0.3, 3.2, 4.2, M.gelbDunkel, 0);
    this.kasten(15.6, 0, -13.5, 0.3, 3.2, 4.2, M.gelbDunkel, 0);
    const dach = new THREE.Mesh(box(8.4, 0.3, 13.4, 0.05), M.dunkel);
    dach.position.set(19.5, 3.35, -9);
    this.szene.add(dach);
    this.kameraObjekte.push(dach);
    this.lampe(15.4, 2.8, -9, 0.1, 0.25, 1.6);
    for (const z of [-4.5, -13.5]) {
      const fenster = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), M.lampe);
      fenster.position.set(15.42, 2.0, z);
      fenster.rotation.y = -Math.PI / 2;
      this.szene.add(fenster);
    }
    this.kasten(22, 0, -4, 1.6, 0.8, 0.8, M.dunkel, 0);
    this.kasten(22.4, 0, -14, 0.8, 2.0, 1.6, M.metall, 0);
    const ort = new THREE.Vector3(21.8, 0, -9);
    this.planSchirm = this.terminal(ort, -Math.PI / 2);
    const tafel = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2), new THREE.MeshStandardMaterial({ map: bildschirmTextur(44), emissiveMap: bildschirmTextur(44), emissive: 0xffc080, emissiveIntensity: 0.7 }));
    tafel.position.set(23.2, 1.9, -9);
    tafel.rotation.y = -Math.PI / 2;
    this.szene.add(tafel);
    this.interaktionen.push({
      ort: this.vor(ort, -Math.PI / 2),
      radius: 2.3,
      text: '[E] Grubenplan abrufen',
      aktiv: () => !this.planGelesen,
      ausloesen: () => this.planLesen(),
    });
    this.vorrat(17.5, 0, -12.5);
    // Kisten, Fässer, Masten
    for (const [x, z, d] of [[10, 22, 0.2], [12, 20.5, -0.3], [-6, 30, 0], [9, -30, 0.4], [11, -33, 0], [-20, -30, 0.2]]) this.kasten(x, 0, z, 1.6, 1.3, 1.2, M.kiste, d);
    for (const [x, z] of [[13, 24], [13.8, 22.8], [-7, -34], [8, 10]]) {
      const fass = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.1, 12), M.gelb);
      fass.position.set(x, 0.55, z);
      this.szene.add(fass);
      this.kollisionsBox(x - 0.4, 0, z - 0.4, x + 0.4, 1.1, z + 0.4);
    }
    for (const [x, z] of [[7, 30], [7, 14], [-7, 0], [7, -14], [-7, -32], [7, -36]]) this.mast(x, 0, z, 5);
    // Tunnelportal mit leuchtenden Bögen (wie im Bild)
    this.portal(-40, 0);
  }

  // Bogenrahmen mit Lampen über einem Tunnelabschnitt
  portal(z, y, breite = 10, hoehe = 7.5) {
    const M = this.M;
    for (const s of [-1, 1]) {
      const pfeiler = new THREE.Mesh(box(1.0, hoehe, 1.0, 0.08), M.metall);
      pfeiler.position.set(s * (breite / 2 - 0.5), y + hoehe / 2, z);
      this.szene.add(pfeiler);
      const schraege = new THREE.Mesh(box(1.0, 2.2, 1.0, 0.08), M.metall);
      schraege.position.set(s * (breite / 2 - 1.4), y + hoehe - 0.9, z);
      schraege.rotation.z = s * 0.8;
      this.szene.add(schraege);
      this.lampe(s * (breite / 2 - 1.0), y + hoehe - 2.2, z + 0.52, 0.25, 0.4, 0.06);
    }
    const quer = new THREE.Mesh(box(breite - 2.4, 0.8, 1.0, 0.08), M.metall);
    quer.position.set(0, y + hoehe - 0.4, z);
    this.szene.add(quer);
    this.lampe(0, y + hoehe - 0.85, z, 2.0, 0.08, 0.4);
  }

  // ================================================================ B: Wettertunnel
  baueTunnel() {
    const M = this.M;
    this.boden(-5, 5, -40, -110, 0, 0.6, M.boden, false);
    this.felswand(-8, -5, -46, -110, -1, 7.5);
    this.felswand(5, 8, -46, -50, -1, 7.5);
    this.felswand(5, 8, -56, -110, -1, 7.5);
    const decke = new THREE.Mesh(felsRelief(-8, 8, -0.5, 0.5, -35, 35, { ausschlag: 0.4, kachel: 11 }), M.fels);
    decke.position.set(0, 8, -78);
    this.szene.add(decke);
    this.kameraObjekte.push(decke);
    for (let z = -46; z > -110; z -= 6) this.portal(z, 0);
    // Lüftungskanal an der Decke
    const kanal = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 64, 14), M.metall);
    kanal.rotation.x = Math.PI / 2;
    kanal.position.set(-2.6, 6.3, -78);
    this.szene.add(kanal);
    // Warnschild vor dem Gasbereich
    const schild = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.08), this.warnLicht);
    schild.position.set(0, 5.6, -59.5);
    this.szene.add(schild);
    this.gasSchild = schild;

    // Lüftungszentrale (Nische rechts)
    this.boden(5, 17, -46, -60, 0, 0.6, M.beton, false);
    this.felswand(5, 18, -44, -46, -1, 7.5);
    this.felswand(5, 18, -60, -62, -1, 7.5);
    this.felswand(17, 20, -44, -62, -1, 7.5);
    const raumDecke = new THREE.Mesh(new THREE.BoxGeometry(13, 1, 16), M.fels);
    raumDecke.position.set(11.5, 8, -53);
    this.szene.add(raumDecke);
    // Zwei große Lüfter in der Rückwand
    for (const z of [-49.5, -56.5]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.3, 8, 28), M.gelb);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(16.8, 3.4, z);
      this.szene.add(ring);
      const rotor = new THREE.Group();
      rotor.position.set(16.6, 3.4, z);
      this.szene.add(rotor);
      for (let i = 0; i < 5; i++) {
        const blatt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.1, 0.7), M.metall);
        blatt.position.y = 1.05;
        const halter = new THREE.Group();
        halter.rotation.x = (i / 5) * Math.PI * 2;
        halter.add(blatt);
        blatt.rotation.y = 0.4;
        rotor.add(halter);
      }
      const nabe = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.5, 12), M.dunkel);
      nabe.rotation.z = Math.PI / 2;
      rotor.add(nabe);
      this.luefter.push(rotor);
    }
    const ort = new THREE.Vector3(12.5, 0, -53);
    this.lueftungsSchirm = this.terminal(ort, -Math.PI / 2);
    this.interaktionen.push({
      ort: this.vor(ort, -Math.PI / 2),
      radius: 2.3,
      text: '[E] Tunnelbelüftung aktivieren',
      aktiv: () => !this.belueftung,
      ausloesen: () => this.belueftungAn(),
    });
    for (const z of [-47.5, -58.5]) this.kasten(8, 0, z, 1.4, 1.8, 1.0, M.dunkel, 0);
    this.vorrat(6.5, 0, -56.5);
    // Abgestellte Loren im Tunnel
    const g = new THREE.Group();
    this.szene.add(g);
    this.lore(g, 1.5, 0.15, -84);
    this.kollisionsBox(0.4, 0, -85.4, 2.6, 2, -82.6);
    this.kasten(-3.4, 0, -70, 1.4, 1.2, 1.2, M.dunkel, 0.2);
    this.kasten(-3.5, 0, -96, 1.4, 1.2, 1.2, M.dunkel, -0.2);
  }

  // ================================================================ C: Große Abbaukammer
  baueKammer() {
    const M = this.M;
    const y = KAMMER;
    this.boden(-46, 46, -106, -228, y, 0.6, M.boden, false);
    // Wände der Kammer (seitlich mit Gleistunneln für die Erzloren)
    for (const s of [-1, 1]) {
      const x0 = s * 46, x1 = s * 52;
      let von = -106;
      for (const g of GLEISE) {
        this.felswand(x0, x1, von, g + 2.5, y - 1, 34);
        this.felswand(x0, x1, g + 2.5, g - 2.5, y + 4.5, 34);
        // Tunnelröhre hinter der Öffnung
        this.felswand(x1, x1 + 6, g + 2.5, g - 2.5, y - 1, y + 4.5);
        von = g - 2.5;
      }
      this.felswand(x0, x1, von, -228, y - 1, 34);
    }
    this.felswand(-46, -5, -106, -110, y - 1, 34);
    this.felswand(5, 46, -106, -110, y - 1, 34);
    this.felswand(-5, 5, -106, -110, 7.5, 34);
    const decke = new THREE.Mesh(felsRelief(-52, 52, -1, 1, -63, 63, { ausschlag: 2.2, kachel: 11 }), M.fels);
    decke.position.set(0, 35, -167);
    this.szene.add(decke);

    // Felsvorsprung am Tunnelausgang mit Treppe nach unten
    this.felswand(-10, 10, -110, -122, y, 0);
    this.boden(-10, 10, -110, -122, 0.02, 0.1, M.deck, false);
    this.gelaender(-10, -110, -10, -122, 0);
    this.gelaender(10, -110, 10, -122, 0);
    this.gelaender(-10, -122, -2, -122, 0);
    this.gelaender(2, -122, 10, -122, 0);
    for (let i = 0; i < 20; i++) {
      const top = -0.4 * (i + 1);
      const z0 = -122 - 0.6 * i, z1 = z0 - 0.6;
      const stufe = new THREE.Mesh(new THREE.BoxGeometry(4, 0.4, 0.62), M.metall);
      stufe.position.set(0, top - 0.2, (z0 + z1) / 2);
      stufe.receiveShadow = true;
      this.szene.add(stufe);
      this.kollisionsBox(-2, Math.max(y, top - 0.4), z1, 2, top, z0);
      for (const x of [-2.1, 2.1]) this.kollisionsBox(x - 0.12, top, z1, x + 0.12, top + 1.1, z0);
    }
    for (const x of [-2.1, 2.1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, Math.hypot(12, 8), 6), M.gelb);
      rail.position.set(x, -4 + 1.1, -128);
      rail.rotation.x = Math.PI / 2 - Math.atan2(8, 12);
      this.szene.add(rail);
    }
    this.lampe(-9.6, 0.05, -121.6, 0.4, 0.06, 0.4);
    this.lampe(9.6, 0.05, -121.6, 0.4, 0.06, 0.4);

    // Erzlorengleise quer durch die Kammer
    for (const gz of GLEISE) {
      this.gleis('x', gz, -58, 58, y);
      const zug = new THREE.Group();
      zug.position.set(-70, 0, gz);
      this.szene.add(zug);
      this.lore(zug, -1.4, y + 0.15, 0, Math.PI / 2);
      this.lore(zug, 1.4, y + 0.15, 0, Math.PI / 2);
      const warn = [];
      for (const x of [-4, 4, -30, 30]) {
        for (const s of [-1, 1]) {
          const pfahl = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 6), M.dunkel);
          pfahl.position.set(x, y + 1.3, gz + s * 2.2);
          this.szene.add(pfahl);
          const l = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), this.warnLicht);
          l.position.set(x, y + 2.7, gz + s * 2.2);
          this.szene.add(l);
          warn.push(l);
        }
      }
      this.loren.push({ gruppe: zug, z: gz, x: -70, richtung: 1, zustand: 'warten', timer: 4 + this.loren.length * 3.5, getroffen: false });
    }

    // Schaufelradbagger auf der Terrasse rechts (Kulisse, wie im Bild)
    for (const [z0, z1] of [[-114, -147.5], [-152.5, -187.5], [-192.5, -224]]) {
      this.felswand(32, 46, z0, z1, y - 1, -3.2);
      this.boden(32, 46, z0, z1, -3.2, 0.1, M.boden, false);
      if (z0 === -192.5) {
        this.gelaender(32, z0, 32, -204, -3.2);
        this.gelaender(32, -210, 32, z1, -3.2);
      } else this.gelaender(32, z0, 32, z1, -3.2);
      for (const z of [z0, z1]) if (z !== -114 && z !== -224) this.gelaender(32, z, 46, z, -3.2);
    }
    this.felswand(38, 46, -154, -186, -3.2, 5);
    for (let i = 0; i < 12; i++) {
      const top = y + 0.4 * (i + 1);
      const x0 = 24.8 + 0.6 * i, x1 = x0 + 0.6;
      const stufe = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.4, 6), M.metall);
      stufe.position.set((x0 + x1) / 2, top - 0.2, -207);
      this.szene.add(stufe);
      this.kollisionsBox(x0, top - 0.4, -210, x1, top, -204);
    }
    const bagger = new THREE.Group();
    bagger.position.set(42, 5, -170);
    this.szene.add(bagger);
    const haus = new THREE.Mesh(box(8, 6, 12, 0.2), M.gelb);
    haus.position.set(0, 3, 0);
    bagger.add(haus);
    const hausDach = new THREE.Mesh(box(9.4, 0.5, 12.4, 0.1), M.dunkel);
    hausDach.position.set(0, 6.2, 0);
    bagger.add(hausDach);
    for (let i = 0; i < 5; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 1.4), M.lampe);
      f.position.set(-4.52, 4.4, -4 + i * 2);
      bagger.add(f);
    }
    const ausleger = new THREE.Mesh(box(2.2, 1.6, 22, 0.1), M.gelb);
    ausleger.position.set(-10, 4, 0);
    ausleger.rotation.y = Math.PI / 2;
    ausleger.rotation.x = 0.15;
    bagger.add(ausleger);
    for (const s of [-1, 1]) {
      const seil = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 23, 5), M.dunkel);
      seil.position.set(-10, 9, s * 0.8);
      seil.rotation.z = Math.PI / 2 - 0.42;
      bagger.add(seil);
    }
    const mast = new THREE.Mesh(box(1.2, 10, 1.2, 0.1), M.gelbDunkel);
    mast.position.set(0, 10, 0);
    bagger.add(mast);
    this.baggerRad = new THREE.Group();
    this.baggerRad.position.set(42 - 20.5, 5 + 1.5, -170);
    this.szene.add(this.baggerRad);
    const scheibe = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 1.2, 28), M.gelb);
    scheibe.rotation.x = Math.PI / 2;
    this.baggerRad.add(scheibe);
    const nabe = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.2, 14), M.dunkel);
    nabe.rotation.x = Math.PI / 2;
    this.baggerRad.add(nabe);
    for (let i = 0; i < 14; i++) {
      const w = (i / 14) * Math.PI * 2;
      const schaufel = new THREE.Mesh(box(1.6, 1.3, 1.8, 0.1), M.gelbDunkel);
      schaufel.position.set(Math.cos(w) * 6.6, Math.sin(w) * 6.6, 0);
      schaufel.rotation.z = w;
      this.baggerRad.add(schaufel);
      for (const x of [-0.5, 0, 0.5]) {
        const zahn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 5), M.dunkel);
        zahn.position.set(Math.cos(w) * 7.4 + Math.cos(w + Math.PI / 2) * x, Math.sin(w) * 7.4 + Math.sin(w + Math.PI / 2) * x, 0);
        zahn.rotation.z = w - Math.PI / 2;
        this.baggerRad.add(zahn);
      }
    }

    // Hochbrücke quer durch die Kammer (Kulisse mit Stützen)
    const bruecke = new THREE.Mesh(new THREE.BoxGeometry(84, 0.8, 3.2), M.dunkel);
    bruecke.position.set(-4, 10, -172);
    this.szene.add(bruecke);
    for (const s of [-1.5, 1.5]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(84, 0.1, 0.1), M.gelb);
      r.position.set(-4, 11.2, -172 + s);
      this.szene.add(r);
    }
    for (let x = -42; x < 36; x += 6) this.lampe(x, 9.5, -172, 0.4, 0.2, 0.4);
    for (const x of [-26, -10, 10]) {
      const stuetze = new THREE.Mesh(new THREE.BoxGeometry(1.4, 18, 1.4), M.rost);
      stuetze.position.set(x, y + 9, -172);
      this.szene.add(stuetze);
      this.kollisionsBox(x - 0.7, y, -172.7, x + 0.7, 10, -171.3);
      for (let h = 2; h < 18; h += 4) {
        const strebe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 3.4), M.rost);
        strebe.position.set(x, y + h + 1, -172);
        strebe.rotation.x = 0.8;
        this.szene.add(strebe);
      }
    }
    // Turm links hinten mit beleuchteten Fenstern (wie im Bild)
    const turm = new THREE.Mesh(box(8, 36, 8, 0.2), M.dunkel);
    turm.position.set(-38, y + 18, -212);
    this.szene.add(turm);
    this.kollisionsBox(-42, y, -216, -34, y + 36, -208);
    this.kameraObjekte.push(turm);
    this.trefferObjekte.push(turm);
    for (let h = 3; h < 34; h += 4) {
      const fenster = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.2), M.lampe);
      fenster.position.set(-33.98, y + h, -212);
      fenster.rotation.y = Math.PI / 2;
      this.szene.add(fenster);
    }

    // Deckung, Erzhaufen, Masten
    for (const [x, z, d] of [[-10, -140, 0.2], [8, -142, -0.3], [-22, -168, 0], [20, -174, 0.5], [-6, -205, 0.1], [14, -212, -0.2], [-28, -132, 0.4], [24, -138, 0]]) this.kasten(x, y, z, 2.4, 1.6, 1.6, M.kiste, d);
    for (const [x, z, s] of [[-34, -128, 3], [-30, -178, 2.5], [22, -128, 2], [-18, -218, 2.2]]) {
      schutt(this.szene, M.erz, M.dunkel, x, z, s * 1.7, 40, this.zufall, y);
      const haufen = new THREE.Mesh(new THREE.ConeGeometry(s * 1.6, s * 1.3, 11, 3), M.erz);
      haufen.position.set(x, y + s * 0.65, z);
      this.szene.add(haufen);
      this.kreise.push({ x, z, r: s * 1.3, oben: 99, aus: false });
    }
    for (const [x, z] of [[-14, -132], [14, -132], [-18, -160], [18, -160], [-18, -200], [18, -200], [-14, -218], [14, -218]]) this.mast(x, y, z, 6);
    this.vorrat(-12, y, -136);
    this.vorrat(28, y, -180, 40);
    this.vorrat(-28, y, -205, 40);

    // Sicherungsschalter: links an der Wand und oben auf der Baggerterrasse
    this.schalterBauen(new THREE.Vector3(-45.4, y, -172), Math.PI / 2);
    this.schalterBauen(new THREE.Vector3(44.6, -3.2, -207), -Math.PI / 2);
  }

  schalterBauen(ort, drehung) {
    const M = this.M;
    const g = new THREE.Group();
    g.position.copy(ort);
    g.rotation.y = drehung;
    this.szene.add(g);
    const kasten = new THREE.Mesh(box(1.6, 2.2, 0.6, 0.06), M.gelbDunkel);
    kasten.position.set(0, 1.5, 0);
    g.add(kasten);
    const streifen = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.2, 0.62), M.warn);
    streifen.position.set(0, 0.5, 0);
    g.add(streifen);
    const lampeMat = this.warnLicht.clone();
    lampeMat.emissiveIntensity = 1.8;
    const lampe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), lampeMat);
    lampe.position.set(0.5, 2.4, 0.3);
    g.add(lampe);
    const hebel = new THREE.Group();
    hebel.position.set(-0.2, 1.4, 0.32);
    hebel.rotation.x = 0.7;
    g.add(hebel);
    const stange = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 8), M.metall);
    stange.position.y = 0.4;
    hebel.add(stange);
    const griff = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), M.rot);
    griff.position.y = 0.8;
    hebel.add(griff);
    const s = { nr: this.schalter.length + 1, ort, hebel, lampeMat, an: false };
    this.schalter.push(s);
    this.interaktionen.push({
      ort: this.vor(ort, drehung, 1.2),
      radius: 2.3,
      text: '[E] Sicherungsschalter umlegen',
      aktiv: () => !s.an && ['maschinen', 'schalter'].includes(this.phase),
      ausloesen: () => this.schalterUmlegen(s),
    });
  }

  // ================================================================ D: Sicherheitsbarriere
  baueBarriere() {
    const M = this.M;
    const y = KAMMER;
    this.felswand(-46, -6, -224, -230, y - 1, 34);
    this.felswand(6, 46, -224, -230, y - 1, 34);
    this.felswand(-6, 6, -224, -230, y + 8, 34);
    // Massiver Rahmen
    for (const s of [-1, 1]) {
      const pfeiler = new THREE.Mesh(box(1.6, 10, 2.4, 0.1), M.gelb);
      pfeiler.position.set(s * 6.2, y + 5, -223.6);
      this.szene.add(pfeiler);
      const warn = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.4, 2.45), M.warn);
      warn.position.set(s * 6.2, y + 1.2, -223.6);
      this.szene.add(warn);
    }
    const sturz = new THREE.Mesh(box(14, 2, 2.4, 0.1), M.gelb);
    sturz.position.set(0, y + 9, -223.6);
    this.szene.add(sturz);
    const schrift = new THREE.Mesh(new THREE.BoxGeometry(8, 0.6, 0.05), this.warnLicht);
    schrift.position.set(0, y + 9, -222.38);
    this.szene.add(schrift);
    this.barriereSchrift = schrift;
    // Tor (fährt nach oben) und Energiefeld
    this.barriereTor = new THREE.Group();
    this.barriereTor.position.set(0, y, -224.6);
    this.szene.add(this.barriereTor);
    for (let i = 0; i < 4; i++) {
      const lamelle = new THREE.Mesh(box(11, 1.9, 0.6, 0.06), i % 2 ? M.dunkel : M.gelbDunkel);
      lamelle.position.y = 1 + i * 2;
      this.barriereTor.add(lamelle);
    }
    this.barriereFeld = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 8),
      new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    this.barriereFeld.position.set(0, y + 4, -223);
    this.szene.add(this.barriereFeld);
    this.barriereKollision = this.kollisionsBox(-6, y, -225, 6, y + 8, -222.4);
    const ort = new THREE.Vector3(-9.5, y, -219.5);
    this.barriereSchirm = this.terminal(ort, 0);
    this.interaktionen.push({
      ort: this.vor(ort, 0),
      radius: 2.3,
      text: '[E] Sicherheitsbarriere entriegeln',
      aktiv: () => this.phase === 'barriereBereit',
      ausloesen: () => this.barriereStarten(),
    });
    this.barriereAnzeige = { name: 'SICHERHEITSBARRIERE', leben: 0, lebenMax: 100, aktiv: true, zerstoert: false, offen: false, statusText: 'ENTRIEGELUNG LÄUFT – STELLUNG HALTEN' };

    // Tunnel zur Brecherkammer
    this.boden(-5, 5, -228, -262, y, 0.6, M.boden, false);
    this.felswand(-8, -5, -230, -262, y - 1, y + 8);
    this.felswand(5, 8, -230, -262, y - 1, y + 8);
    const decke = new THREE.Mesh(felsRelief(-8, 8, -0.5, 0.5, -17, 17, { ausschlag: 0.4, kachel: 11 }), M.fels);
    decke.position.set(0, y + 8.5, -246);
    this.szene.add(decke);
    this.kameraObjekte.push(decke);
    for (let z = -232; z > -262; z -= 6) this.portal(z, y, 10, 7.5);
  }

  // ================================================================ E: Brecherkammer (Arena)
  baueArena() {
    const M = this.M;
    const y = KAMMER;
    const { x: cx, z: cz } = ARENA;
    // Schachtwände rund um die Arena
    this.felswand(-40, -5, -258, -262, y - 60, 40);
    this.felswand(5, 40, -258, -262, y - 60, 40);
    this.felswand(-5, 5, -258, -262, y + 8, 40);
    this.felswand(-40, -36, -262, -330, y - 60, 40);
    this.felswand(36, 40, -262, -330, y - 60, 40);
    this.felswand(-40, -6, -330, -334, y - 60, 40);
    this.felswand(6, 40, -330, -334, y - 60, 40);
    this.felswand(-6, 6, -334, -338, y - 60, 40);
    const decke = new THREE.Mesh(felsRelief(-40, 40, -1, 1, -40, 40, { ausschlag: 2.2, kachel: 11 }), M.fels);
    decke.position.set(0, 41, -296);
    this.szene.add(decke);
    // Glut tief unten im Schacht
    const glut = new THREE.Mesh(new THREE.PlaneGeometry(76, 72), new THREE.MeshBasicMaterial({ color: 0x3a1806 }));
    glut.rotation.x = -Math.PI / 2;
    glut.position.set(0, y - 55, -296);
    this.szene.add(glut);
    // Stützpfeiler unter der Arena
    const pfeiler = new THREE.Mesh(weltUV(new THREE.CylinderGeometry(ARENA.r - 1, 6, 50, 32, 6, true), 11), M.fels);
    pfeiler.position.set(cx, y - 25.6, cz);
    this.szene.add(pfeiler);

    // Mittelplatte
    const mitte = new THREE.Mesh(new THREE.CylinderGeometry(ARENA.innen, ARENA.innen, 1.2, 40), M.beton);
    mitte.position.set(cx, y - 0.6, cz);
    mitte.receiveShadow = true;
    this.szene.add(mitte);
    this.trefferObjekte.push(mitte);
    // Bodenplatten (Ringsektoren) – können zerbrechen
    const plattenMat = [M.deck.clone(), M.deck.clone()];
    plattenMat[1].color.set(0x8e8a80);
    for (let ring = 0; ring < 2; ring++) {
      const r0 = ring ? ARENA.mitte : ARENA.innen, r1 = ring ? ARENA.r : ARENA.mitte;
      for (let s = 0; s < SEKTOREN; s++) {
        const a0 = ((s * 30 - 15 + 0.6) * Math.PI) / 180, a1 = ((s * 30 + 15 - 0.6) * Math.PI) / 180;
        const form = new THREE.Shape();
        form.absarc(0, 0, r1 - 0.08, a0, a1, false);
        form.absarc(0, 0, r0 + 0.08, a1, a0, true);
        const geo = new THREE.ExtrudeGeometry(form, { depth: 1.2, bevelEnabled: false, curveSegments: 8 });
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, plattenMat[(s + ring) % 2]);
        mesh.position.set(cx, y - 1.2, cz);
        mesh.receiveShadow = true;
        this.szene.add(mesh);
        this.trefferObjekte.push(mesh);
        const mitteW = ((s * 30) * Math.PI) / 180;
        const rm = (r0 + r1) / 2;
        this.platten.push({
          ring, sektor: s, mesh, zustand: 'heil', zeit: 0, geschuetzt: GESCHUETZT.has(s),
          mitte: new THREE.Vector3(cx + Math.cos(mitteW) * rm, y, cz - Math.sin(mitteW) * rm),
        });
      }
    }
    // Gelbe Ringmarkierungen (wie im Bild)
    for (const [r, b] of [[ARENA.innen - 0.6, 0.35], [ARENA.mitte, 0.12], [ARENA.r - 0.6, 0.35], [5, 0.25]]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - b, r + b, 72).rotateX(-Math.PI / 2), M.gelb);
      ring.position.set(cx, y + 0.02, cz);
      this.szene.add(ring);
    }
    // Riss-Leuchten für die Platten
    this.rissMat = new THREE.MeshBasicMaterial({ color: 0xff6a10, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });

    // Geländer am Rand (mit Lücken für Eingang und Aufzug)
    const n = 72;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * (ARENA.r - 0.3), z0 = cz - Math.sin(a0) * (ARENA.r - 0.3);
      const x1 = cx + Math.cos(a1) * (ARENA.r - 0.3), z1 = cz - Math.sin(a1) * (ARENA.r - 0.3);
      if (Math.abs((x0 + x1) / 2 - cx) < 3.4) continue;
      this.gelaender(x0, z0, x1, z1, y, 1.1);
      if (i % 6 === 0) this.lampe(x0, y + 1.2, z0, 0.18, 0.18, 0.18);
    }
    // Flutlichtmasten
    for (const w of [0.6, 2.5, 3.8, 5.6]) {
      const x = cx + Math.cos(w) * (ARENA.r + 2.5), z = cz - Math.sin(w) * (ARENA.r + 2.5);
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.6, 70, 0.6), M.dunkel);
      mast.position.set(x, y - 20, z);
      this.szene.add(mast);
      const kopf = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.0, 0.6), M.lampe);
      kopf.position.set(x, y + 15, z);
      kopf.lookAt(cx, y, cz);
      this.szene.add(kopf);
    }
    // Stege: Eingang und Aufzug
    this.boden(-5, 5, -262, -268, y, 0.6, M.deck, false);
    this.gelaender(-5, -262, -5, -266.8, y, 1.1);
    this.gelaender(5, -262, 5, -266.8, y, 1.1);
    this.boden(-3, 3, -313, -318, y, 0.6, M.deck, false);
    this.gelaender(-3, -313.5, -3, -318, y, 1.1);
    this.gelaender(3, -313.5, 3, -318, y, 1.1);
    this.arenaTor = this.torBauen(-261.5, y, 10);
    this.arenaTor.kollision.aus = true;
    this.arenaTor.offen = this.arenaTor.ziel = 1;
    this.aufzugTor = this.torBauen(-317.6, y, 6);

    // Unterer Transportaufzug (Plattform im Schacht)
    for (const s of [-1, 1]) {
      const schiene = new THREE.Mesh(new THREE.BoxGeometry(0.6, 120, 0.6), M.metall);
      schiene.position.set(s * 5.6, y - 40, -324);
      this.szene.add(schiene);
      for (let h = -50; h < 30; h += 8) this.lampe(s * 5.25, y + h, -324, 0.1, 0.5, 0.3);
    }
    const g = (this.aufzug = new THREE.Group());
    g.position.y = y;
    this.szene.add(g);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(10, 0.6, 12), M.deck);
    deck.position.set(0, -0.3, -324);
    deck.receiveShadow = true;
    g.add(deck);
    const kante = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.3, 12.2), M.warn);
    kante.position.set(0, -0.55, -324);
    g.add(kante);
    for (const [x, z] of [[-4.8, -318.4], [4.8, -318.4], [-4.8, -329.6], [4.8, -329.6]]) {
      const pfosten = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.5, 0.35), M.gelb);
      pfosten.position.set(x, 2.25, z);
      g.add(pfosten);
    }
    const dach = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 12), M.dunkel);
    dach.position.set(0, 4.6, -324);
    g.add(dach);
    this.aufzugLampe = new THREE.Mesh(new THREE.BoxGeometry(2, 0.15, 0.6), this.warnLicht.clone());
    this.aufzugLampe.position.set(0, 4.35, -318.6);
    g.add(this.aufzugLampe);
    this.aufzugBoxen = [this.kollisionsBox(-5, y - 0.6, -330, 5, y, -318)];
    for (const [x0, z0, x1, z1] of [[-5, -330, 5, -329.7], [-5, -330, -4.7, -318], [4.7, -330, 5, -318]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.1, x1 - x0), 0.1, Math.max(0.1, z1 - z0)), M.gelb);
      r.position.set((x0 + x1) / 2, 1.1, (z0 + z1) / 2);
      g.add(r);
      this.aufzugBoxen.push(this.kollisionsBox(x0, y, z0, x1, y + 1.1, z1));
    }
    for (const b of this.aufzugBoxen) {
      b.basisMin = b.min.y - y;
      b.basisMax = b.max.y - y;
    }
    this.aufzugY = y;

    this.vorrat(-20, y, -278, 35);
    this.vorrat(20, y, -278, 35);
    this.vorrat(0, y, -306, 35);

    this.felsbrecher = new Felsbrecher(this, new THREE.Vector3(cx, y, cz - 2), { x: cx, z: cz, r: 4 });
    this.feinde.push(this.felsbrecher);
    for (const m of this.felsbrecher.trefferMeshes) this.trefferObjekte.push(m);
  }

  torBauen(z, y, breite) {
    const mesh = new THREE.Group();
    mesh.position.set(0, y, z);
    this.szene.add(mesh);
    for (let i = 0; i < 3; i++) {
      const l = new THREE.Mesh(box(breite, 1.3, 0.4, 0.05), i % 2 ? this.M.dunkel : this.M.gelbDunkel);
      l.position.y = 0.7 + i * 1.35;
      mesh.add(l);
    }
    const kollision = this.kollisionsBox(-breite / 2, y, z - 0.3, breite / 2, y + 4, z + 0.3);
    return { mesh, kollision, offen: 0, ziel: 0, basis: y };
  }

  aufzugSetzen(y) {
    const dy = y - this.aufzugY;
    this.aufzugY = y;
    this.aufzug.position.y = y;
    for (const b of this.aufzugBoxen) {
      b.min.y = b.basisMin + y;
      b.max.y = b.basisMax + y;
    }
    return dy;
  }

  // ================================================================ Bodenplatten
  plattenBrechen(ort, extra = 0) {
    if (this.platten.filter((p) => p.zustand !== 'heil').length >= 11) return;
    const dx = ort.x - ARENA.x, dz = ort.z - ARENA.z;
    const r = Math.hypot(dx, dz);
    const kandidaten = [];
    if (r >= ARENA.innen && r <= ARENA.r) {
      const p = this.platteAn(dx, dz, r);
      if (p) kandidaten.push(p);
    }
    // Zusätzlich die nächstgelegenen Nachbarplatten
    if (extra > 0) {
      const sortiert = this.platten.filter((p) => !kandidaten.includes(p)).sort((a, b) => a.mitte.distanceTo(ort) - b.mitte.distanceTo(ort));
      kandidaten.push(...sortiert.slice(0, extra));
    }
    for (const p of kandidaten) {
      if (p.zustand !== 'heil' || p.geschuetzt) continue;
      p.zustand = 'riss';
      p.zeit = 0;
      // Leuchtende Bruchkante
      const kante = new THREE.Mesh(p.mesh.geometry, this.rissMat.clone());
      kante.position.copy(p.mesh.position).setY(p.mesh.position.y + 0.03);
      this.szene.add(kante);
      p.kante = kante;
      spiele('steinschlag');
    }
    if (!this.hinweiseGezeigt.has('platten') && kandidaten.length) {
      this.hinweiseGezeigt.add('platten');
      this.hinweis('Die Bodenplatte bricht! Glühende Platten sofort verlassen – darunter liegt der Abgrund.', 5500);
    }
  }

  plattenAktualisieren(dt) {
    for (const p of this.platten) {
      if (p.zustand === 'riss') {
        p.zeit += dt;
        p.kante.material.opacity = 0.25 + Math.abs(Math.sin(p.zeit * 14)) * 0.35;
        p.mesh.position.y = KAMMER - 1.2 + Math.sin(p.zeit * 50) * 0.03 - p.zeit * 0.06;
        if (Math.random() < dt * 20) this.spiel.effekte.partikelAusstossen(p.mitte.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 0.2, (Math.random() - 0.5) * 4)), 2, { farbe: 0xffa040, tempo: 3, leben: 0.4, groesse: 0.08 });
        if (p.zeit > 1.3) {
          p.zustand = 'weg';
          p.zeit = 0;
          this.szene.remove(p.kante);
          p.kante.material.dispose();
          this.spiel.kamera.schuetteln(0.4);
          spiele('explosion');
          this.spiel.effekte.partikelAusstossen(p.mitte.clone().setY(KAMMER + 0.3), 40, { farbe: 0x7a6a58, tempo: 6, leben: 0.9, groesse: 0.35, schwerkraft: -9 });
          this.trefferObjekte = this.trefferObjekte.filter((o) => o !== p.mesh);
        }
      } else if (p.zustand === 'weg' && p.mesh.visible) {
        p.zeit += dt;
        p.mesh.position.y -= dt * (3 + p.zeit * 20);
        if (p.zeit > 3) p.mesh.visible = false;
      }
    }
  }

  // ================================================================ Erzloren
  lorenAktualisieren(dt, spieler) {
    const p = spieler.position;
    for (const l of this.loren) {
      l.timer -= dt;
      const lampenAn = l.zustand === 'warnung' || l.zustand === 'fahrt';
      if (l.zustand === 'warten' && l.timer <= 0) {
        l.zustand = 'warnung';
        l.timer = 1.8;
        l.richtung = -l.richtung;
        l.x = -l.richtung * 64;
        l.gruppe.position.x = l.x;
        if (Math.abs(p.z - l.z) < 30 && p.y < KAMMER + 4) spiele('warnung');
      } else if (l.zustand === 'warnung' && l.timer <= 0) {
        l.zustand = 'fahrt';
        l.getroffen = false;
        if (Math.abs(p.z - l.z) < 30 && p.y < KAMMER + 4) spiele('kran');
      } else if (l.zustand === 'fahrt') {
        l.x += l.richtung * 15 * dt;
        l.gruppe.position.x = l.x;
        // Treffer: Spieler und Gegner auf dem Gleis
        if (!l.getroffen && Math.abs(p.z - l.z) < 1.6 && Math.abs(p.x - l.x) < 3.2 && p.y < KAMMER + 1.4 && !spieler.tot) {
          l.getroffen = true;
          const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
          spieler.schaden(32, l.gruppe.position);
          if (!geschuetzt) {
            this.spiel.hud.schaden();
            spieler.geschwindigkeit.x += l.richtung * 8;
            spieler.geschwindigkeit.z += Math.sign(p.z - l.z || 1) * 7;
            spieler.geschwindigkeit.y = 6;
          }
          this.spiel.kamera.schuetteln(0.7);
        }
        for (const f of this.feinde) {
          if (f.zerstoert || !f.gruppe || f instanceof Aufklaerungsdrohne) continue;
          const fp = f.gruppe.position;
          if (Math.abs(fp.z - l.z) < 1.8 && Math.abs(fp.x - l.x) < 3.4 && fp.y < KAMMER + 1) {
            const art = f.schaden(120);
            if (art === 'kill' && !this.hinweiseGezeigt.has('lorenkill')) {
              this.hinweiseGezeigt.add('lorenkill');
              this.funk('TAVEN RHYL', 'Ha! Die Lore hat Vorfahrt.', 2500);
            }
          }
        }
        if (Math.abs(l.x) > 66) {
          l.zustand = 'warten';
          l.timer = 5 + Math.random() * 4;
        }
      }
      if (!l.lampen) l.lampen = true;
      l.blink = lampenAn && Math.sin(this.zeit * 14) > 0;
    }
    this.warnLicht.emissiveIntensity = this.loren.some((l) => l.blink) ? 4 : this.gasSchildAn ? 2 + Math.sin(this.zeit * 5) : 0.25;
  }

  // ================================================================ Versorgung
  vorrat(x, y, z, nachfuellen = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const kiste = new THREE.Mesh(box(0.8, 0.55, 0.55), this.M.dunkel);
    kiste.position.y = 0.28;
    const kreuzA = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.02), this.M.tuerkis);
    const kreuzB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.02), this.M.tuerkis);
    kreuzA.position.set(0, 0.3, 0.285);
    kreuzB.position.set(0, 0.3, 0.285);
    const deckelLicht = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 0.35), this.M.tuerkis.clone());
    deckelLicht.position.y = 0.57;
    g.add(kiste, kreuzA, kreuzB, deckelLicht);
    this.szene.add(g);
    this.vorraete.push({ gruppe: g, voll: true, nachfuellen, timer: 0 });
  }

  vorraeteAktualisieren(dt, spieler) {
    for (const v of this.vorraete) {
      v.gruppe.children[3].material.emissiveIntensity = v.voll ? 1.2 + Math.sin(this.zeit * 4) * 0.5 : 0;
      if (!v.voll) {
        if (v.nachfuellen > 0) {
          v.timer -= dt;
          if (v.timer <= 0) {
            v.voll = true;
            for (const c of v.gruppe.children) c.visible = true;
          }
        }
        continue;
      }
      if (spieler.position.distanceTo(v.gruppe.position) < 1.4 && !spieler.tot) {
        const braucht = spieler.leben < spieler.lebenMax || Object.values(spieler.waffen).some((w) => w.reserve < w.def.reserve);
        if (!braucht) continue;
        for (const w of Object.values(spieler.waffen)) w.reserve = Math.max(w.reserve, w.def.reserve);
        spieler.leben = Math.min(spieler.lebenMax, spieler.leben + 40);
        v.voll = false;
        v.timer = v.nachfuellen;
        for (const c of v.gruppe.children.slice(1)) c.visible = false;
        spiele('aufnehmen');
        this.hinweis('Versorgungskiste: Munition aufgefüllt, Kampfanzug repariert (+40).', 3000);
      }
    }
  }

  // ================================================================ Gegner
  drohne(x, y, z) {
    return new Aufklaerungsdrohne(this, new THREE.Vector3(x, y, z));
  }

  spaeher(x, z, y = 0) {
    return new Spaeher(this, new THREE.Vector3(x, y, z));
  }

  maschine(x, z, y = 0) {
    const m = new Abbaumaschine(this, new THREE.Vector3(x, y, z));
    m.gier = x > 30 ? -Math.PI / 2 : x < -30 ? Math.PI / 2 : Math.PI;
    return m;
  }

  ausloesen(id) {
    if (this.ausgeloest.has(id)) return;
    this.ausgeloest.add(id);
    for (const f of this.begegnungen[id]()) {
      f.gruppeId = id;
      f.alarmiert = true;
      this.feindHinzufuegen(f);
    }
  }

  nach(sekunden, fn) {
    this.timer.push({ t: sekunden, fn });
  }

  // ================================================================ Missionsablauf
  get auftrag() {
    switch (this.phase) {
      case 'erkunden': return 'Erkunde das verlassene Bergwerk – finde das Steigerbüro.';
      case 'belueftung': return 'Aktiviere die Tunnelbelüftung im Wettertunnel.';
      case 'tunnel': return 'Folge dem Wettertunnel in die große Abbaukammer.';
      case 'maschinen': {
        const n = this.lebendeFeinde('c1') + this.lebendeFeinde('c1b');
        return `Schalte die außer Kontrolle geratenen Bergbaumaschinen aus (${n}).`;
      }
      case 'schalter': return `Lege die Sicherungsschalter um (${this.schalter.filter((s) => s.an).length}/2).`;
      case 'barriereBereit': return 'Entriegle die Sicherheitsbarriere zur Erdkruste.';
      case 'barriere': return `Halte die Stellung – Barriere ${Math.floor(this.barriereFortschritt)} %.`;
      case 'weiter': return 'Durchquere die Barriere zur Brecherkammer.';
      case 'boss': return 'Zerstöre die Energiekomponenten des Felsbrechers.';
      case 'aufzug': return 'Erreiche den unteren Transportaufzug.';
      default: return 'Abstieg in die Erdkruste.';
    }
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten('hoehle');
    if (this.checkpoint === 'start') {
      this.funk('EINSATZLEITUNG', 'Willkommen unter der Welt, Rhyl. Das ist das alte Bergwerk – seit dem Ausfall verlassen. Im Steigerbüro rechts finden Sie den Grubenplan.', 8000);
      this.nach(8.5, () => this.funk('TAVEN RHYL', 'Verlassen. Das hieß in den letzten drei Leveln auch nie was Gutes.'));
    } else {
      this.funk('EINSATZLEITUNG', 'Checkpoint geladen. Die Verbindung wird schwächer, Rhyl – beeilen Sie sich.', 3500);
    }
  }

  checkpointAnwenden(cp) {
    if (cp === 'start') return;
    this.planGelesen = true;
    this.gruen(this.planSchirm);
    this.belueftung = true;
    this.gas = 0;
    this.gruen(this.lueftungsSchirm);
    this.ausgeloest.add('e1');
    this.phase = 'tunnel';
    this.spawn.set(0, 0, -62);
    if (cp === 'tunnel') return;
    this.ausgeloest.add('t1');
    this.phase = 'maschinen';
    this.spawn.set(0, KAMMER, -137);
    if (cp === 'kammer') {
      this.kammerAnkunft = true;
      this.nach(1.5, () => this.kammerBetreten());
      return;
    }
    for (const id of ['c1', 'c1b', 'c2', 'b1', 'b2', 'b3']) this.ausgeloest.add(id);
    for (const s of this.schalter) this.schalterUmlegen(s, true);
    this.barriereOeffnen(true);
    this.phase = 'weiter';
    this.spawn.set(0, KAMMER, -242);
  }

  planLesen() {
    if (this.planGelesen) return;
    this.planGelesen = true;
    this.gruen(this.planSchirm);
    spiele('erfolg');
    if (this.phase === 'erkunden') this.phase = 'belueftung';
    this.funk('EINSATZLEITUNG', 'Grubenplan empfangen. Der Weg führt durch den Wettertunnel – aber die Belüftung ist ausgefallen, der Tunnel ist voller Grubengas. Die Lüftungszentrale liegt am Tunnelanfang.', 8500);
    this.nach(3, () => this.ausloesen('e1'));
    this.nach(9, () => !this.belueftung && this.hinweis('Grubengas schädigt den Anzug – erst die Belüftung in der Nische rechts im Tunnel einschalten.', 6000));
  }

  belueftungAn() {
    if (this.belueftung) return;
    this.belueftung = true;
    this.planGelesen = true;
    this.gruen(this.lueftungsSchirm);
    this.gruen(this.planSchirm);
    spiele('generator');
    spiele('motor');
    this.spiel.kamera.schuetteln(0.3);
    if (['erkunden', 'belueftung'].includes(this.phase)) this.phase = 'tunnel';
    this.funk('EINSATZLEITUNG', 'Lüfter laufen an. Das Gas wird abgesaugt – geben Sie ihm ein paar Sekunden.', 5000);
    this.nach(7, () => {
      this.spiel.checkpointErreicht?.('tunnel');
      this.funk('TAVEN RHYL', 'Frische Luft. Na ja – frischere.', 3000);
    });
  }

  kammerBetreten() {
    if (this.ausgeloest.has('c1')) return;
    this.phase = 'maschinen';
    this.ausloesen('c1');
    this.spiel.checkpointErreicht?.('kammer');
    this.funk('EINSATZLEITUNG', 'Die große Abbaukammer. Achtung – die Abbaumaschinen arbeiten noch, aber das System hat sie umprogrammiert. Sie rammen alles, was sich bewegt!', 7500);
    this.nach(4, () => this.hinweis('Abbaumaschinen: Wenn die Rundumleuchte rot blinkt, zur Seite ausweichen! Nach dem Rammstoß sind sie benommen und verwundbar.', 8000));
    this.nach(8, () => this.ausloesen('c1b'));
    this.nach(14, () => this.hinweis('Rote Warnlichter an den Gleisen: Eine Erzlore rast heran – Gleise räumen! (Auch Gegner werden erfasst.)', 7000));
  }

  schalterUmlegen(s, still = false) {
    if (s.an) return;
    s.an = true;
    s.hebel.rotation.x = -0.7;
    s.lampeMat.color.set(0x1fb8b2);
    s.lampeMat.emissive.set(0x22d8d2);
    if (still) return;
    spiele('generator');
    const n = this.schalter.filter((x) => x.an).length;
    if (n === 1) {
      this.funk('EINSATZLEITUNG', 'Erste Sicherung aktiv. Die zweite liegt oben auf der Baggerterrasse – die Treppe ist am hinteren Ende.', 5500);
      this.ausloesen('c2');
    } else {
      this.phase = 'barriereBereit';
      this.gruen(this.barriereSchirm);
      this.barriereSchirm.color.set(0xffb040);
      this.barriereSchirm.emissive.set(0xff9a20);
      this.funk('EINSATZLEITUNG', 'Beide Sicherungen aktiv. Das Terminal an der Barriere hat jetzt Strom – entriegeln Sie den Durchgang zur Erdkruste.', 6000);
    }
  }

  barriereStarten() {
    this.phase = 'barriere';
    this.barriereFortschritt = 0;
    this.boss = this.barriereAnzeige;
    spiele('tor');
    spiele('warnung');
    this.funk('EINSATZLEITUNG', 'Entriegelung läuft. Das dauert – und das System wird es merken. Halten Sie durch!', 5500);
    this.nach(3, () => this.ausloesen('b1'));
    this.nach(11, () => this.ausloesen('b2'));
    this.nach(18, () => this.ausloesen('b3'));
  }

  barriereOeffnen(sofort = false) {
    this.barriereOffen = true;
    this.barriereKollision.aus = true;
    this.barriereFeld.visible = false;
    this.gruen(this.barriereSchirm);
    this.barriereSchrift.material = this.M.tuerkis;
    if (sofort) {
      this.barriereTor.position.y = KAMMER + 7.5;
      return;
    }
    this.boss = null;
    this.phase = 'weiter';
    spiele('tor');
    spiele('erfolg');
    this.spiel.kamera.schuetteln(0.4);
    this.funk('EINSATZLEITUNG', 'Barriere offen! Dahinter liegt die Brecherkammer und der untere Transportaufzug – Ihr Weg in die Erdkruste.', 6500);
  }

  bossBeginn() {
    this.phase = 'boss';
    this.boss = this.felsbrecher;
    this.arenaTor.ziel = 0;
    this.arenaTor.kollision.aus = false;
    this.felsbrecher.aktivieren();
    spiele('tor');
    this.funk('EINSATZLEITUNG', 'Rhyl – da – der Felsbrecher! Größte … Abbaumaschine … Anlage … Energiekomponenten … am Greifarm …', 6500);
    this.nach(7, () => this.funk('TAVEN RHYL', 'Ihr werdet leiser. Oder er wird lauter.', 3500));
    this.nach(3.5, () => this.hinweis('Rote Ringe: Einschlag! Ausweichen. Nach dem Faustschlag steckt der Greifarm fest – dann die blauen Energiekomponenten zerstören.', 9000));
  }

  bossKomponenteZerstoert(art, rest) {
    if (art === 'kern') return;
    if (rest === 1) this.funk('TAVEN RHYL', 'Eine Komponente weniger. Noch eine am Arm.', 3500);
  }

  bossPhase2() {
    this.funk('EINSATZLEITUNG', '… Arm ist … ausgefallen … Kern … überlastet … Brust …', 4500);
    this.nach(2, () => this.ausloesen('p2'));
  }

  bossBesiegt() {
    this.phase = 'aufzug';
    for (const f of this.feinde) if (!f.zerstoert && f !== this.felsbrecher) f.schaden(9999);
    this.nach(2.5, () => {
      spiele('erfolg');
      this.funk('TAVEN RHYL', 'Felsbrecher – gebrochen.');
    });
    this.nach(4.5, () => {
      this.aufzugTor.ziel = 1;
      this.aufzugTor.kollision.aus = true;
      this.gruen(this.aufzugLampe.material);
      spiele('tor');
      this.funk('EINSATZLEITUNG', '… Aufzug … frei … Rhyl, wir verlieren … Sie …', 5000);
    });
  }

  abfahrt() {
    this.phase = 'fahrt';
    this.boss = null;
    this.aufzugTor.ziel = 0;
    this.aufzugTor.kollision.aus = false;
    spiele('kran');
    spiele('tor');
    this.spiel.kamera.schuetteln(0.4);
    this.nach(1.5, () => this.funk('EINSATZLEITUNG', '… Rhyl … hören Sie … Signal … zu schwach …', 4000));
    this.nach(6, () => this.funk('TAVEN RHYL', 'Einsatzleitung? … Nur noch Rauschen. Dann eben allein.', 5000));
    this.nach(9.5, () => {
      this.spieler.siegen();
      spiele('erfolg');
    });
    this.nach(13, () => this.spiel.levelGeschafft());
  }

  beiFeindZerstoert() {}

  // ================================================================ Update
  update(dt, spieler) {
    this.spieler = spieler;
    this.basisUpdate(dt, spieler);
    const p = spieler.position;

    for (let i = this.timer.length - 1; i >= 0; i--) {
      this.timer[i].t -= dt;
      if (this.timer[i].t <= 0) {
        const fn = this.timer[i].fn;
        this.timer.splice(i, 1);
        fn();
      }
    }

    // Begegnungen und Phasen
    if (this.belueftung && p.z < -88 && p.z > -110) this.ausloesen('t1');
    if (!this.kammerAnkunft && p.y < KAMMER + 1 && p.z < -133 && p.z > -228) {
      this.kammerAnkunft = true;
      this.kammerBetreten();
    }
    if (this.phase === 'maschinen' && this.ausgeloest.has('c1b') && this.lebendeFeinde('c1') + this.lebendeFeinde('c1b') === 0) {
      this.phase = 'schalter';
      this.funk('EINSATZLEITUNG', 'Maschinen ausgeschaltet. Die Sicherheitsbarriere am Ende der Kammer braucht Strom – legen Sie die beiden Sicherungsschalter um. Einer ist an der linken Wand.', 7500);
    }
    if (this.phase === 'barriere') {
      this.barriereFortschritt = Math.min(100, this.barriereFortschritt + dt * (100 / 26));
      this.barriereAnzeige.leben = this.barriereFortschritt;
      this.barriereTor.position.y = KAMMER + Math.sin(this.zeit * 30) * 0.02;
      if (this.barriereFortschritt >= 100) this.barriereOeffnen();
    }
    if (this.barriereOffen && this.barriereTor.position.y < KAMMER + 7.5) this.barriereTor.position.y = Math.min(KAMMER + 7.5, this.barriereTor.position.y + dt * 2);
    if (this.phase === 'weiter' && p.z < -240 && !this.hinweiseGezeigt.has('cpArena')) {
      this.hinweiseGezeigt.add('cpArena');
      this.spiel.checkpointErreicht?.('arena');
      this.funk('EINSATZLEITUNG', 'Rhyl … das Signal … bricht ein. Die Erdkruste schirmt … ab …', 4500);
    }
    if (this.phase === 'weiter' && p.z < -270) this.bossBeginn();
    if (this.phase === 'aufzug' && this.aufzugTor.offen > 0.9 && p.z < -319.5 && p.y > KAMMER - 0.5) this.abfahrt();

    // Aufzug fährt hinab und nimmt den Spieler mit
    if (this.phase === 'fahrt' && this.aufzugTor.offen < 0.05) {
      const alt = this.aufzugY;
      const dy = this.aufzugSetzen(alt - dt * 3);
      if (p.z < -318 && Math.abs(p.y - alt) < 0.5) p.y += dy;
    }

    // Tore
    for (const t of [this.arenaTor, this.aufzugTor]) {
      t.offen += (t.ziel - t.offen) * Math.min(1, dt * 1.5);
      t.mesh.position.y = t.basis + t.offen * 4.2;
    }
    if (this.phase === 'weiter') this.arenaTor.ziel = 1;

    // Grubengas im Wettertunnel
    if (this.belueftung) this.gas = Math.max(0, this.gas - dt / 6);
    const imTunnel = p.z < -59 && p.z > -110 && Math.abs(p.x) < 6 && p.y > -2;
    const sicht = imTunnel ? this.gas : 0;
    this.gasSicht += (sicht - this.gasSicht) * Math.min(1, dt * 2);
    this.gasSchildAn = !this.belueftung;
    if (imTunnel && this.gas > 0.3 && !spieler.tot) {
      spieler.schaden(9 * dt * this.gas, null, true);
      if (!this.hinweiseGezeigt.has('gas')) {
        this.hinweiseGezeigt.add('gas');
        this.funk('TAVEN RHYL', 'Gas! Der Anzug filtert nicht ewig – ich brauche die Belüftung.', 4000);
      }
      if (Math.random() < dt * 10) this.spiel.effekte.partikelAusstossen(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 1 + Math.random() * 3, (Math.random() - 0.5) * 6)), 1, { farbe: 0x9a9a50, tempo: 0.4, leben: 2, groesse: 0.5, schwerkraft: 0.2 });
    }
    // Nebel und Licht je Bereich
    const inArena = p.z < -258;
    const dichte = inArena ? 0.009 : p.z < -110 ? 0.008 : 0.012;
    this.szene.fog.density = dichte + this.gasSicht * 0.11;
    this.szene.fog.color.setRGB(0.05 + this.gasSicht * 0.1, 0.034 + this.gasSicht * 0.11, 0.02 + this.gasSicht * 0.02);
    this.glutStaub.u.staerke.value = inArena ? 1 : 0;
    this.tunnelLicht.intensity = 34 * (1 - this.gas * 0.6);
    for (const l of this.luefter) l.rotation.x += dt * (this.belueftung ? 9 : 0.2);

    if (this.baggerRad) this.baggerRad.rotation.z += dt * 0.25;
    this.plattenAktualisieren(dt);
    this.lorenAktualisieren(dt, spieler);
    this.vorraeteAktualisieren(dt, spieler);

    // Staub, der von der Decke rieselt
    if (Math.random() < dt * 6) {
      this.spiel.effekte.partikelAusstossen(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 18, 4 + Math.random() * 6, (Math.random() - 0.5) * 18)), 1, { farbe: 0x8a7a66, tempo: 0.3, leben: 3, groesse: 0.08, schwerkraft: 0.6 });
    }
  }

  entsorgen() {
    umgebungStoppen();
  }
}

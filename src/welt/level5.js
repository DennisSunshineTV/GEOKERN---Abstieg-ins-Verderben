import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { StationsBasis } from './stationsBasis.js';
import { Geschuetzturm } from './feinde.js';
import { Waechter, androidFigur, androidMaterial } from './waechter.js';
import { SentinelIX } from './sentinel.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import {
  gitterbodenTextur, felsTextur, betonTextur, warnstreifenTextur, zufallsGenerator, paneelTextur, rankenTextur,
  laborSchirmTextur, glasRisseTextur, papierTextur, serverTexturen, mitRelief,
} from './texturen.js';
import { innenUmgebung, weltUV, lichtkegel, Schwebeteilchen, bodenSpiegel, felsbrocken, verdichten } from './grafik.js';
import { dazu, haengekabel, rohrbuendel } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 5 – VERLORENE STATION  (Kapitel II – Die vergessene Tiefe)
// Verlassenes Forschungslabor tief in der Erdkruste. Ablauf:
//   A  Eingangshalle: zwei Sicherungen suchen, Generator starten
//   B  Dekontaminationsschleuse
//   C  Experimentierbereich: Lichtschranken, erwachende Androiden
//   D  Datenarchiv: zwei Datenkerne bergen, Hauptarchiv übertragen
//   E  Zentraler Labortrakt: Endboss SENTINEL IX
// Checkpoints: start · labor · archiv · sentinel
// Der Funkkontakt zur Oberfläche ist seit Kapitel I abgerissen: Es sprechen
// Taven, sein Anzugcomputer, das Stationssystem und alte Protokolle.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.05) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const ARENA = { x: 0, z: -164, r: 27 };
const CYAN = 0x4fe6f0;
const WEISS = 0xd6ecff;
const ORANGE = 0xffa040;
const LASER = [-42, -54, -66]; // z der Lichtschranken
const LASER_FELDER = [-15, -5, 5, 15];

export class Level5 extends StationsBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 5 – Verlorene Station';
    this.phase = 'strom';
    this.spawn = new THREE.Vector3(-1.5, 0, 30);
    this.spawnGier = Math.PI;
    this.sichtweite = 115;
    this.sicherungen = [];
    this.roehren = [];
    this.kerne = [];
    this.schranken = [];
    this.kameras = [];
    this.strom = 0;
    this.stromZiel = 0;
    this.pegel = { immer: 1, halle: 0, labor: 0, archiv: 0, arena: 0.25 };
    this.uebertragung = 0;
    this.zufall = zufallsGenerator(505);
    this.androidMaterial = androidMaterial();

    this.material();
    this.baueLicht();
    this.baueHalle();
    this.baueMaschinenraum();
    this.baueSchleuse();
    this.baueLabor();
    this.baueArchiv();
    this.baueArena();
    this.baueStimmung();

    this.begegnungen = {
      h1: () => [this.waechter(12, 8), this.drohne(0, 6, -6)],
      h2: () => [this.waechter(2, -10), this.waechter(-3, -11), this.drohne(-4, 6, 2), this.turm(0, 4.95, -9.2)],
      l1: () => [this.erwachen(0), this.erwachen(4)],
      l2: () => [this.erwachen(1), this.erwachen(5), this.drohne(4, 6, -62)],
      l3: () => [this.erwachen(3), this.spaeher(8, -72), this.drohne(-6, 6, -70)],
      a1: () => [this.waechter(-11, -106), this.waechter(-17, -110)],
      a2: () => [this.waechter(11, -88), this.drohne(14, 5, -84), this.drohne(4, 5, -110)],
      t1: () => [this.waechter(-15, -84), this.waechter(15, -84)],
      t2: () => [this.drohne(-10, 5, -90), this.drohne(10, 5, -90), this.spaeher(0, -84)],
      t3: () => [this.waechter(-17, -112), this.waechter(17, -112), this.waechter(0, -86)],
      o1: () => [this.waechter(-11.2, -90), this.waechter(11.2, -90), this.drohne(0, 5.5, -96)],
    };

    this.checkpointAnwenden(checkpoint);
    for (const o of [
      ...this.tore.flatMap((t) => [...t.fluegel, t.sperre]), ...this.vorraete.map((v) => v.gruppe), ...this.sicherungen.map((s) => s.gruppe),
      ...this.roehren.map((r) => r.figur), ...this.kerne.map((k) => k.kern), ...this.schranken.flatMap((s) => s.strahlen), ...this.kameras.map((k) => k.kopf),
      ...this.feinde.map((f) => f.wurzel || f.gruppe), this.rotor, this.kronleuchter, this.reaktor, ...this.schloesser,
    ]) o.userData.dynamisch = true;
    this.statischZusammenfassen();
  }

  // ================================================================ Material
  material() {
    const wand = betonTextur(13, 98);
    const server = serverTexturen(1);
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const leuchte = (farbe, staerke, grund = 0x202428) => std({ color: grund, emissive: farbe, emissiveIntensity: staerke });
    this.M = {
      boden: std({ ...mitRelief(betonTextur(29, 6), 1.2, 0.5), color: 0x9aa2a8, roughness: 0.3, metalness: 0.25 }),
      gitter: std({ ...mitRelief(gitterbodenTextur(), 3), color: 0x8c949a, roughness: 0.4, metalness: 0.65 }),
      wand: std({ ...mitRelief(wand, 2), color: 0xd3d6d2, roughness: 0.62, metalness: 0.08 }),
      wandInnen: std({ ...mitRelief(wand, 2), color: 0xbfc5c4, roughness: 0.62, metalness: 0.08, side: THREE.BackSide }),
      weiss: std({ color: 0xc2c7c4, roughness: 0.42, metalness: 0.25 }),
      decke: std({ ...mitRelief(betonTextur(31), 2), color: 0x7b8288, roughness: 0.8 }),
      fels: std({ ...mitRelief(felsTextur(61), 4), color: 0x9a9a9c, roughness: 0.95 }),
      brocken: std({ color: 0x4d4f52, roughness: 0.95, flatShading: true }),
      metall: std({ color: 0x676e74, roughness: 0.4, metalness: 0.85 }),
      dunkel: std({ color: 0x252a2e, roughness: 0.45, metalness: 0.75 }),
      kabel: std({ color: 0x15181a, roughness: 0.5, metalness: 0.4 }),
      kiste: std({ ...mitRelief(paneelTextur(2, false), 2), color: 0x596068, roughness: 0.55, metalness: 0.6 }),
      gelb: std({ color: 0xb8872a, roughness: 0.5, metalness: 0.5 }),
      markierung: std({ color: 0xc8922c, roughness: 0.6 }),
      warn: std({ map: warnstreifenTextur(), roughness: 0.6 }),
      stuhl: std({ color: 0x2c3236, roughness: 0.7 }),
      papier: std({ map: papierTextur(), roughness: 0.9, side: THREE.DoubleSide }),
      pflanze: std({ map: rankenTextur(), alphaTest: 0.45, color: 0xa8b88c, roughness: 0.75, side: THREE.DoubleSide }),
      server: std({ ...server, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.5, metalness: 0.4 }),
      orange: leuchte(ORANGE, 2.2, 0x402410),
      tuerkis: leuchte(CYAN, 1.8, 0x0c3438),
      rot: leuchte(0xff2a14, 1.8, 0x401008),
      neonHalle: leuchte(WEISS, 0.03),
      neonLabor: leuchte(WEISS, 0.03),
      neonArchiv: leuchte(0x9adcf0, 0.03),
      neonArena: leuchte(0xd8f4ff, 0.6),
      glas: std({ color: 0x9fdce2, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.13, envMapIntensity: 2.2, depthWrite: false }),
      glasTank: std({ color: 0x5fe8f0, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.2, emissive: 0x1a98a8, emissiveIntensity: 0.55, envMapIntensity: 2, depthWrite: false }),
    };
    this.M.warn.map.repeat.set(3, 1);
    // Lackierte Verkleidungen und polierter Boden: glatt, nur feine Kratzer
    for (const m of [this.M.weiss, this.androidMaterial.weiss, this.M.stuhl]) m.userData.detail = [0.55, 0.1, 0.45, 0.3];
    this.M.boden.userData.detail = [0.35, 0.22, 0.5, 0.35];
    this.M.wand.userData.detail = this.M.wandInnen.userData.detail = [0.4, 0.4, 0.55, 0.25];
    const schirm = (nr, art, i = 0.95) => {
      const t = laborSchirmTextur(nr, art);
      return std({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: i, roughness: 0.25 });
    };
    this.schirme = [schirm(1, 'daten'), schirm(2, 'koerper'), schirm(3, 'kern'), schirm(4, 'daten')];
    this.schirme.forEach((m, i) => (this.M['schirm' + i] = m));
    [1, 2, 3].forEach((n) => (this.M['risse' + n] = std({ map: glasRisseTextur(n), transparent: true, opacity: 0.8, roughness: 0.2, emissive: 0x9fd0d8, emissiveIntensity: 0.12, side: THREE.DoubleSide, depthWrite: false })));
  }

  // ================================================================ Licht
  baueLicht() {
    this.szene.background = new THREE.Color(0x060a0d);
    this.szene.fog = new THREE.FogExp2(0x0d181e, 0.0115);
    this.himmel = innenUmgebung(this.spiel.renderer, { oben: 0x182228, wand: 0x10181c, unten: 0x07090b, band: 0xcfeaff, helligkeit: 5, zweitband: 0x38c8d8 });
    this.szene.environment = this.himmel.umgebung;
    this.szene.environmentIntensity = 0.5;
    this.bild = { belichtung: 1.22, kontrast: 1.1, saettigung: 1.08, schatten: 0xe0f2ff, lichter: 0xfff6ea, vignette: 0.36 };
    this.hemi = new THREE.HemisphereLight(0x9cc4d4, 0x1c1a18, 0.3);
    this.szene.add(this.hemi);
    const sonne = new THREE.DirectionalLight(0xd8ecff, 0.3);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    const s = sonne.shadow.camera;
    s.left = -40; s.right = 40; s.top = 40; s.bottom = -40; s.near = 1; s.far = 120;
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.03;
    this.szene.add(sonne, sonne.target);
    this.sonne = sonne;
  }

  // ================================================================ Bauhilfen
  boden(x0, x1, z0, z1, mat = this.M.boden) {
    const m = dazu(this.szene, weltUV(quader(x1 - x0, 0.5, z0 - z1), 5, (x0 + x1) / 2, 0, (z0 + z1) / 2), mat, (x0 + x1) / 2, -0.25, (z0 + z1) / 2, 0, 0, 0, false);
    this.trefferObjekte.push(m);
    return m;
  }

  decke(x0, x1, z0, z1, y, mat = this.M.decke) {
    const m = dazu(this.szene, weltUV(quader(x1 - x0, 0.5, z0 - z1), 6, (x0 + x1) / 2, y, (z0 + z1) / 2), mat, (x0 + x1) / 2, y + 0.25, (z0 + z1) / 2, 0, 0, 0, false);
    this.kameraObjekte.push(m);
    this.trefferObjekte.push(m);
  }

  // Wand entlang x ('x', fest = z) oder z ('z', fest = x) mit Öffnungen [mitte, breite, hoehe]
  wand(achse, fest, a0, a1, hoehe, oeffnungen = [], { mat = this.M.wand, dicke = 1, y = 0 } = {}) {
    const stueck = (von, bis, y0, y1) => {
      if (bis - von < 0.02 || y1 - y0 < 0.02) return;
      const m = (von + bis) / 2, l = bis - von;
      if (achse === 'x') this.block(m, y0, fest, l, y1 - y0, dicke, mat, true, false);
      else this.block(fest, y0, m, dicke, y1 - y0, l, mat, true, false);
    };
    let a = Math.min(a0, a1);
    for (const [m, b, h] of [...oeffnungen].sort((p, q) => p[0] - q[0])) {
      stueck(a, m - b / 2, y, y + hoehe);
      stueck(m - b / 2, m + b / 2, y + h, y + hoehe);
      a = m + b / 2;
    }
    stueck(a, Math.max(a0, a1), y, y + hoehe);
  }

  // Glasfront mit Pfosten; blockiert Schüsse, Kamera und Weg
  glasfront(achse, fest, a0, a1, y0, y1, { feld = 3.4, risse = 0.5, kollision = true } = {}) {
    const S = this.szene, x = achse === 'x', l = Math.abs(a1 - a0), m = (a0 + a1) / 2, h = y1 - y0, my = (y0 + y1) / 2;
    const setzen = (geo, mat, a, y, quer = 0) => dazu(S, geo, mat, x ? a : fest + quer, y, x ? fest + quer : a, 0, 0, 0, false);
    const scheibe = setzen(x ? quader(l, h, 0.05) : quader(0.05, h, l), this.M.glas, m, my);
    scheibe.renderOrder = 2;
    if (kollision) {
      this.trefferObjekte.push(scheibe);
      this.kameraObjekte.push(scheibe);
      if (x) this.kollisionsBox(m - l / 2, y0 - 0.5, fest - 0.12, m + l / 2, y1, fest + 0.12);
      else this.kollisionsBox(fest - 0.12, y0 - 0.5, m - l / 2, fest + 0.12, y1, m + l / 2);
    }
    for (const y of [y0, y1]) setzen(x ? quader(l, 0.16, 0.24) : quader(0.24, 0.16, l), this.M.dunkel, m, y);
    const n = Math.max(1, Math.round(l / feld));
    for (let i = 0; i <= n; i++) {
      const a = m - l / 2 + (l * i) / n;
      setzen(x ? quader(0.14, h, 0.24) : quader(0.24, h, 0.14), this.M.dunkel, a, my);
      if (i < n && this.zufall() < risse) {
        const p = setzen(new THREE.PlaneGeometry(l / n - 0.2, h - 0.2), this.M['risse' + (1 + Math.floor(this.zufall() * 3))], a + l / n / 2, my, 0.04);
        if (!x) p.rotation.y = Math.PI / 2;
        p.renderOrder = 3;
      }
    }
  }

  arbeitsplatz(x, z, drehung, { y = 0, kollision = true, stuhl = true, breit = 2.4 } = {}) {
    const M = this.M, r = this.zufall, g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = drehung;
    this.szene.add(g);
    const platte = dazu(g, box(breit, 0.08, 1.0, 0.03), M.weiss, 0, 0.78, 0);
    for (const s of [-1, 1]) dazu(g, box(0.5, 0.74, 0.9, 0.03), M.weiss, s * (breit / 2 - 0.27), 0.37, 0);
    for (const h of [0.2, 0.42, 0.62]) dazu(g, quader(0.42, 0.015, 0.02), M.dunkel, breit / 2 - 0.27, h, 0.46, 0, 0, 0, false);
    const n = 1 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const mx = n === 1 ? 0 : i ? 0.5 : -0.45, w = (r() - 0.5) * 0.5;
      const m = new THREE.Group();
      m.position.set(mx, 0.82, -0.2);
      m.rotation.y = w;
      g.add(m);
      dazu(m, box(0.86, 0.54, 0.06, 0.02), M.dunkel, 0, 0.42, 0);
      dazu(m, new THREE.PlaneGeometry(0.8, 0.48), this.schirme[Math.floor(r() * 4)], 0, 0.42, 0.034, 0, 0, 0, false);
      dazu(m, box(0.1, 0.2, 0.08), M.dunkel, 0, 0.1, -0.02);
      dazu(m, box(0.32, 0.03, 0.22), M.dunkel, 0, 0.015, 0);
    }
    dazu(g, box(0.5, 0.025, 0.17, 0.01), M.dunkel, 0, 0.835, 0.22);
    for (let i = 0; i < 2; i++) dazu(g, new THREE.PlaneGeometry(0.21, 0.3), M.papier, (r() - 0.5) * breit * 0.7, 0.825 + i * 0.003, 0.15 + r() * 0.2, -Math.PI / 2, 0, r() * 6, false);
    if (stuhl) this.stuhl(x + Math.sin(drehung) * 1.1 + (r() - 0.5) * 0.7, y, z + Math.cos(drehung) * 1.1 + (r() - 0.5) * 0.7, r() * 6);
    if (kollision) {
      const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
      const hb = (breit * c + s) / 2, ht = (breit * s + c) / 2;
      this.kollisionsBox(x - hb, y, z - ht, x + hb, y + 0.85, z + ht);
      this.trefferObjekte.push(platte);
    }
  }

  stuhl(x, y, z, drehung) {
    const g = new THREE.Group(), M = this.M;
    g.position.set(x, y, z);
    g.rotation.y = drehung;
    this.szene.add(g);
    dazu(g, box(0.48, 0.09, 0.46, 0.04), M.stuhl, 0, 0.48, 0);
    dazu(g, box(0.44, 0.58, 0.07, 0.03), M.stuhl, 0, 0.85, -0.23, -0.12);
    dazu(g, new THREE.CylinderGeometry(0.03, 0.03, 0.36, 6), M.metall, 0, 0.27, 0);
    for (let i = 0; i < 5; i++) dazu(g, quader(0.28, 0.04, 0.05), M.dunkel, Math.cos(i * 1.256) * 0.14, 0.07, -Math.sin(i * 1.256) * 0.14, 0, i * 1.256, 0, false);
  }

  papiere(x, z, radius, anzahl) {
    for (let i = 0; i < anzahl; i++) {
      const w = this.zufall() * 6.28, r = Math.sqrt(this.zufall()) * radius;
      dazu(this.szene, new THREE.PlaneGeometry(0.3, 0.42), this.M.papier, x + Math.cos(w) * r, 0.03 + i * 0.002, z + Math.sin(w) * r, -Math.PI / 2, 0, this.zufall() * 6, false);
    }
  }

  ranken(x, y, z, achse, breite, hoehe) {
    for (let i = 0; i < 3; i++) {
      const m = dazu(this.szene, new THREE.PlaneGeometry(breite * (0.7 + this.zufall() * 0.5), hoehe * (0.6 + this.zufall() * 0.6)), this.M.pflanze, x, y, z, 0, (achse === 'z' ? Math.PI / 2 : 0) + (this.zufall() - 0.5) * 0.7, 0);
      m.position.y -= m.geometry.parameters.height / 2;
      m.position[achse] += (this.zufall() - 0.5) * breite;
    }
  }

  pflanzkuebel(x, z) {
    const M = this.M;
    const k = dazu(this.szene, box(1.3, 0.85, 1.3, 0.06), M.weiss, x, 0.42, z);
    dazu(this.szene, quader(1.1, 0.04, 1.1), M.brocken, x, 0.85, z);
    for (let i = 0; i < 7; i++) {
      const w = (i / 7) * 6.28;
      dazu(this.szene, new THREE.PlaneGeometry(0.9, 1.2), M.pflanze, x + Math.cos(w) * 0.42, 0.95, z + Math.sin(w) * 0.42, 0.75, -w + Math.PI / 2, Math.PI);
    }
    this.kollisionsBox(x - 0.65, 0, z - 0.65, x + 0.65, 0.9, z + 0.65);
    this.trefferObjekte.push(k);
  }

  ueberwachungskamera(x, y, z, seite) {
    dazu(this.szene, box(0.3, 0.5, 0.4), this.M.dunkel, x, y, z);
    const kopf = new THREE.Group();
    kopf.position.set(x + seite * 0.5, y - 0.1, z);
    this.szene.add(kopf);
    dazu(kopf, box(0.42, 0.34, 0.6, 0.12), this.M.weiss, 0, 0, 0);
    dazu(kopf, new THREE.SphereGeometry(0.15, 14, 10), this.M.dunkel, 0, -0.12, 0.26);
    dazu(kopf, new THREE.SphereGeometry(0.06, 10, 8), this.M.tuerkis, 0, -0.14, 0.39, 0, 0, 0, false);
    verdichten(kopf, {});
    this.kameras.push({ kopf });
  }

  // Tunnelrippen (Bild 1, Durchgang im Hintergrund)
  rippen(x, z0, z1, breite, hoehe, abstand, mat = this.M.weiss) {
    for (let z = z0; z > z1; z -= abstand) {
      for (const s of [-1, 1]) {
        dazu(this.szene, box(0.4, hoehe - 1, 0.55), mat, x + s * (breite - 0.2), (hoehe - 1) / 2, z);
        dazu(this.szene, box(0.4, 1.75, 0.55), mat, x + s * (breite - 0.75), hoehe - 0.65, z, 0, 0, s * 0.8);
        this.leiste(x + s * (breite - 0.42), 1.7, z, 0.05, 1.1, 0.12);
      }
      dazu(this.szene, box(breite * 2 - 2.2, 0.35, 0.55), mat, x, hoehe - 0.18, z);
    }
  }

  // ================================================================ A: Eingangshalle (Bild 1)
  baueHalle() {
    const M = this.M, S = this.szene, r = this.zufall;
    this.boden(-17, 19, 35, -15);
    this.decke(-9, 19, 35, -15, 9);
    this.wand('x', 34.5, -17, 19, 9);
    // Verschlossener Aufzug, durch den Taven kam
    this.tor(-1.5, 33.6, 'x', { massiv: true });

    // Linke Seite: Fels, Kaverne mit Sicherung, dann Stationswand mit Rundtor
    const fels = (x0, x1, z0, z1, y1 = 9) => {
      const q = this.block((x0 + x1) / 2, -0.5, (z0 + z1) / 2, x1 - x0, y1 + 0.5, z0 - z1, M.fels);
      this.reliefDazu(q, M.fels, x0, x1, -0.5, y1, z1, z0, { ausschlag: 0.7, kachel: 7 });
    };
    fels(-10.5, -8.6, 34, 29);
    fels(-10.5, -8.6, 24.5, 18);
    fels(-19, -17, 34, 18);
    fels(-17, -10.5, 34.6, 32.5);
    fels(-17, -10.5, 20, 18);
    const sturz = this.block(-9.5, 4.2, 26.75, 1.9, 5, 4.6, M.fels);
    this.reliefDazu(sturz, M.fels, -10.6, -8.5, 4.1, 9, 24.4, 29.1, { ausschlag: 0.6, kachel: 7 });
    this.decke(-19, -9, 35, 18, 4.6, M.fels);
    for (let i = 0; i < 26; i++) {
      const g = 0.2 + r() * r() * 0.9, an = i % 2;
      dazu(S, felsbrocken(g), M.brocken, an ? -16.6 + r() * 1.6 : -8.1 + r() * 0.5, g * 0.3, an ? 20.5 + r() * 11 : 18.5 + r() * 14 * (r() < 0.7 ? 0.3 : 1), r() * 3, r() * 3, r() * 3);
    }
    this.wand('z', -8.5, 18, -15, 9, [[12, 6, 4.9], [-5, 3, 3.2]]);
    this.wand('z', -10, 18, 17, 9);
    this.torMaschinen = this.tor(-8.5, 12, 'z', { offen: true });
    this.ueberwachungskamera(-7.9, 6.4, 12, 1);
    this.leiste(-7.95, 5.5, 12, 0.06, 0.16, 2, M.tuerkis);
    // Nische hinter der linken Wand: Abstellraum mit Versorgung
    this.wand('x', -3, -14, -9, 4);
    this.wand('x', -7.5, -14, -9, 4);
    this.wand('z', -14, -3, -7.5, 4);
    this.decke(-14.5, -8.5, -2.5, -8, 3.6);
    this.vorrat(-12.6, -5.2);
    this.licht(-11.5, 3, -5.2, 8, 9, ORANGE);
    this.leiste(-13.4, 2.6, -5.2, 0.06, 0.1, 2);

    // Rechte Seite: verglaste Büros auf zwei Etagen
    this.block(8.3, 0, 15.5, 0.5, 0.45, 26, M.wand);
    this.glasfront('z', 8.3, 28.5, 2.5, 0.45, 3.9, { feld: 4.3, risse: 0.6 });
    this.block(8.3, 0, -9.5, 0.6, 3.9, 11, M.wand);
    this.block(8.3, 0, 31.5, 0.6, 3.9, 6, M.wand);
    this.block(8.3, 0, 1.5, 0.6, 3.9, 2, M.wand);
    this.block(8.3, 3.0, -1.75, 0.6, 0.9, 4.5, M.wand); // Türsturz
    this.block(8.2, 3.9, 9.5, 0.9, 1.5, 50, M.wand);
    this.glasfront('z', 8.3, 34, -15, 5.4, 8.3, { feld: 3.8, risse: 0.35 });
    this.block(8.3, 8.3, 9.5, 0.7, 0.7, 50, M.wand);
    this.wand('z', 18.5, 35, -15, 9);
    this.decke(8.6, 18, 34, -14.5, 4.3);
    this.wand('x', -12, 8.6, 18, 4.3);
    for (let z = 24; z > -10; z -= 6.5) {
      this.neon(13.2, 4.2, z, 3.2, 0.5, M.neonHalle, 'halle', 14, 12);
      this.neon(13.2, 8.8, z + 2, 3, 0.4, M.neonHalle, 'halle');
      this.arbeitsplatz(13, z, Math.PI, { breit: 2.8 });
      if (z > 0) this.arbeitsplatz(10.6, z + 3, Math.PI / 2, {});
      this.arbeitsplatz(11, z + 1, Math.PI / 2, { y: 4.85, kollision: false });
      dazu(S, box(0.5, 2.1, 2.4), M.dunkel, 17.6, 1.05, z + 1);
      for (let k = 0; k < 8; k++) dazu(S, quader(0.3, 0.3, 0.18 + r() * 0.3), r() < 0.5 ? M.weiss : M.kiste, 17.4, 0.5 + (k % 4) * 0.46, z + 0.2 + Math.floor(k / 4) * 1.2);
    }
    this.licht(12, 2, 20, 9, 11, CYAN);
    this.licht(12, 2, 6, 9, 11, CYAN);
    this.licht(12, 6.5, 12, 14, 14, CYAN, 'halle');
    this.licht(12, 6.5, -4, 14, 14, CYAN, 'halle');
    this.papiere(13, 3, 4, 16);
    this.papiere(6.4, 10, 2.6, 22);
    this.papiere(5.6, 20, 2, 9);
    this.pflanzkuebel(7.2, 14.5);
    this.pflanzkuebel(7.2, 4.4);
    for (const z of [25, 14.6, 13, 4.5, -3, 20]) this.ranken(7.75, 5.3 + r() * 0.4, z, 'z', 1.3, 2.6);
    for (const z of [22, 9, -7]) this.ranken(7.8, 9, z, 'z', 1.5, 3);

    // Bodenrinne, Markierungen
    this.boden(1.0, 2.1, 30, -14, M.gitter).position.y = -0.235;
    for (const x of [0.86, 2.24]) dazu(S, quader(0.08, 0.02, 44), M.dunkel, x, 0.01, 8, 0, 0, 0, false);
    for (let z = 29; z > -13; z -= 2.2) dazu(S, quader(0.09, 0.012, 1.4), M.markierung, 0.5, 0.004, z, 0, 0, 0, false);
    for (const z of [9.2, 14.8]) dazu(S, quader(6, 0.012, 0.1), M.markierung, -5, 0.004, z, 0, 0, 0, false);
    for (let i = 0; i < 9; i++) dazu(S, quader(0.12, 0.012, 1.6), M.markierung, -7.6 + i * 0.7, 0.004, 12, 0, 0.7, 0, false);

    // Decke: Träger und Lichtbänder
    for (let z = 31; z > -14; z -= 5.6) {
      dazu(S, box(17, 0.6, 0.55), M.dunkel, 0, 8.7, z);
      this.neon(-3.4, 8.55, z - 2.6, 0.55, 3.2, M.neonHalle, 'halle', 17, 18);
      this.neon(3.6, 8.55, z - 2.6, 0.55, 3.2, M.neonHalle, 'halle');
    }
    for (const x of [-6.6, -0.2, 6.6]) dazu(S, box(0.3, 0.35, 48), M.metall, x, 8.75, 10);
    rohrbuendel(S, M.metall, M.dunkel, 'z', -7.6, 7.2, 4, 26, [0.16, 0.1, 0.1], [0, 1, 0]);
    // Notlicht
    for (const [x, y, z] of [[-7.95, 2.2, 6.5], [-7.95, 2.2, 0], [-7.95, 2.2, -11], [7.9, 0.2, 24], [7.9, 0.2, 9], [7.9, 0.2, -8]]) this.leiste(x, y, z, 0.06, y < 1 ? 0.12 : 1.1, y < 1 ? 2.2 : 0.16);
    for (const [x, y, z, s] of [[-6.5, 2.4, 3, 12], [-6.5, 2.4, -10, 12], [6.2, 0.7, 24, 11], [6.2, 0.7, 9, 11], [0, 3, 31, 14], [-13, 3, 26, 12]]) this.licht(x, y, z, s, 13, ORANGE);
    this.licht(-5, 3.6, 12, 8, 13, CYAN);

    // Galerie am Hallenende, darunter das Tor zur Schleuse
    dazu(S, weltUV(quader(16.6, 0.5, 4), 5, 0, 0, -12), M.wand, 0, 4.55, -12.6);
    const galerie = this.block(0, 4.3, -11, 16.6, 0.6, 6, M.wand);
    galerie.castShadow = true;
    this.gelaender(-8, -8.1, 8, -8.1, 4.9);
    this.leiste(0, 4.6, -7.96, 3, 0.1, 0.05);
    this.leiste(-5.5, 4.6, -7.96, 1.5, 0.1, 0.05);
    this.leiste(5.5, 4.6, -7.96, 1.5, 0.1, 0.05);
    this.wand('x', -15, -9, 19, 9, [[0, 6, 4.9]]);
    this.torSchleuse = this.tor(0, -15);
    this.licht(0, 3.6, -11, 16, 12, ORANGE);
    this.neon(-4, 4.24, -11, 2.2, 0.4, M.neonHalle, 'halle', 14, 11);
    this.neon(4, 4.24, -11, 2.2, 0.4, M.neonHalle, 'halle');

    // Kisten (Deckung)
    this.kistenstapel(-6.2, 21.5, 0.25);
    this.kistenstapel(-6.6, 19.4, -0.1);
    this.kistenstapel(-4.6, -2, 0.1);
    this.kistenstapel(4.8, 0.5, 1.4);
    this.kistenstapel(5.6, 27.5, 0.2, false);
    this.kistenstapel(-13, 30.5, 0.4, false);

    // Sicherungen: Kaverne links und hinteres Büro rechts
    this.sicherung(-15, 24, 'Kaverne');
    this.sicherung(15.6, -9.5, 'Büro');
    for (const [x, z] of [[-15, 24], [15.6, -9.5]]) this.licht(x, 1.8, z, 9, 8, CYAN);
  }

  sicherung(x, z, name) {
    const M = this.M, g = new THREE.Group();
    dazu(this.szene, box(0.9, 0.7, 0.6), M.kiste, x, 0.35, z);
    this.kollisionsBox(x - 0.45, 0, z - 0.3, x + 0.45, 0.7, z + 0.3);
    g.position.set(x, 0.98, z);
    dazu(g, new THREE.CylinderGeometry(0.13, 0.13, 0.36, 14), M.tuerkis, 0, 0, 0, 0, 0, 0, false);
    for (const y of [-0.22, 0.22]) dazu(g, new THREE.CylinderGeometry(0.17, 0.17, 0.09, 14), M.metall, 0, y, 0);
    this.szene.add(g);
    const s = { gruppe: g, geholt: false, name };
    this.sicherungen.push(s);
    this.hoefe.dazu(x, 1, z, CYAN, 1.8, 0.3);
    this.interaktion(x, z, '[E] Hauptsicherung aufnehmen', () => !s.geholt && this.phase === 'strom', () => this.sicherungNehmen(s), 2);
  }

  // ================================================================ Maschinenraum
  baueMaschinenraum() {
    const M = this.M, S = this.szene;
    this.boden(-27, -9, 18, 5, M.gitter);
    this.decke(-27, -9, 18, 5, 6.5);
    this.wand('x', 17.7, -27, -9, 6.5);
    this.wand('x', 5, -27, -9, 6.5);
    this.wand('z', -26.6, 18, 5, 6.5);
    // Generator: liegender Zylinder mit Rotor
    for (const x of [-23.2, -17.2]) dazu(S, box(1, 1.6, 3.6), M.dunkel, x, 0.8, 9.4);
    const mantel = dazu(S, new THREE.CylinderGeometry(1.5, 1.5, 4.6, 28), M.weiss, -20.2, 2.1, 9.4, 0, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) dazu(S, new THREE.TorusGeometry(1.53, 0.09, 8, 32), M.dunkel, -22.2 + i * 0.8, 2.1, 9.4, 0, Math.PI / 2);
    this.rotor = new THREE.Group();
    this.rotor.position.set(-17.55, 2.1, 9.4);
    S.add(this.rotor);
    dazu(this.rotor, new THREE.CylinderGeometry(1.2, 1.2, 0.3, 24), M.metall, 0, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) dazu(this.rotor, quader(0.1, 0.12, 0.8), M.orange, 0.18, Math.sin(i * 1.047) * 0.75, Math.cos(i * 1.047) * 0.75, -i * 1.047 + 0, 0, 0, false);
    verdichten(this.rotor, {});
    this.kollisionsBox(-23.8, 0, 7.6, -16.6, 3.6, 11.2);
    this.trefferObjekte.push(mantel);
    this.kameraObjekte.push(mantel);
    // Schaltschränke und Leitungen
    for (let i = 0; i < 5; i++) {
      dazu(S, box(1.4, 2.6, 0.8), i % 2 ? M.kiste : M.weiss, -24.8 + i * 1.6, 1.3, 16.7);
      dazu(S, new THREE.PlaneGeometry(0.8, 0.5), this.schirme[i % 4], -24.8 + i * 1.6, 1.8, 16.28, 0, Math.PI, 0, false);
      this.leiste(-24.8 + i * 1.6, 0.6, 16.27, 0.9, 0.06, 0.04);
    }
    this.kollisionsBox(-25.6, 0, 16.2, -17.6, 2.6, 17.4);
    rohrbuendel(S, M.metall, M.dunkel, 'x', -18, 4.9, 5.9, 16, [0.28, 0.18, 0.18], [0, 1, 0]);
    for (let i = 0; i < 6; i++) haengekabel(S, M.kabel, [-22 + i, 3.5, 9.6], [-24 + i * 2.2, 6.4, 13 + (i % 3)], 0.6, 0.05);
    this.generatorSchirm = this.terminal(-15, 9.6, Math.PI / 2);
    this.interaktion(-14, 9.6, '[E] Sicherungen einsetzen und Generator starten', () => this.phase === 'generator', () => this.stromAn(), 2.2);
    this.kistenstapel(-11.5, 15.8, 0.1);
    this.licht(-15, 4, 12, 22, 15, ORANGE);
    this.licht(-22, 4, 14, 16, 13, CYAN);
    this.neon(-18, 6.4, 13.5, 6, 0.4, M.neonHalle, 'halle', 30, 18);
  }

  // ================================================================ B: Schleuse
  baueSchleuse() {
    const M = this.M;
    this.boden(-4.5, 4.5, -15, -28, M.gitter);
    this.wand('z', -4.3, -15.5, -27.5, 5);
    this.wand('z', 4.3, -15.5, -27.5, 5);
    this.decke(-4.8, 4.8, -15, -28, 5);
    this.rippen(0, -17.4, -26.5, 3.8, 5, 2.7);
    this.torLabor = this.tor(0, -28);
    for (const z of [-19, -24]) {
      this.neon(0, 4.72, z, 0.5, 2, M.tuerkis, 'immer');
      this.licht(0, 3.8, z, 13, 11, CYAN);
    }
    for (const s of [-1, 1]) rohrbuendel(this.szene, M.metall, M.dunkel, 'z', s * 3.65, 0.25, -21.5, 11, [0.09, 0.09], [0, 1, 0]);
  }

  // ================================================================ C: Experimentierbereich (Bild 2)
  baueLabor() {
    const M = this.M, S = this.szene, r = this.zufall;
    this.boden(-21, 21, -28, -79);
    this.decke(-21, 21, -28, -79, 10);
    this.wand('x', -28, -21, 21, 10, [[0, 6, 4.9]]);
    this.wand('z', -20.5, -28, -79, 10);
    this.wand('x', -79, -21, 21, 10, [[10, 6, 4.9]]);
    // Rechte Wand mit großem Beobachtungsfenster zum Reaktor
    this.wand('z', 20.5, -28, -39, 10);
    this.wand('z', 20.5, -67, -79, 10);
    this.block(20.5, 0, -53, 1, 2.3, 28, M.wand);
    this.block(20.5, 8.6, -53, 1, 1.4, 28, M.wand);
    this.glasfront('z', 20.4, -39, -67, 2.3, 8.6, { feld: 7, risse: 0.95 });
    for (const [y, z] of [[2.9, -39.8], [2.9, -66.2], [8, -39.8], [8, -66.2]]) dazu(S, box(1.15, 2, 2), M.wand, 20.5, y, z, Math.PI / 4, 0, 0);
    for (const y of [2.3, 8.6]) dazu(S, box(1.3, 0.35, 27), M.weiss, 20.4, y, -53);
    this.baueReaktor();

    // Röhren mit Androiden: links 4 (0–3), rechts vorn und hinten je 1 (4, 5)
    for (const [x, z, d] of [[-16, -36, 1], [-16, -47, 1], [-16, -57, 1], [-16, -70, 1], [15.5, -34, -1], [15.5, -72, -1]]) this.roehre(x, z, d);
    for (let i = 0; i < 16; i++) {
      const z = -32 - i * 2.7;
      haengekabel(S, M.kabel, [-16 + r() * 2, 5.4, z], [-13 + r() * 9, 9.8, z + (r() - 0.5) * 5], 0.8 + r() * 1.4, 0.05 + r() * 0.05);
    }
    for (const [x, z, rr] of [[-12.6, -40.5, 1.3], [-12.2, -51, 1.7], [-12.4, -62, 1.2], [15, -68, 1.3]]) for (let k = 0; k < 2; k++) dazu(S, new THREE.TorusGeometry(rr + k * 0.17, 0.05, 6, 36), M.kabel, x + k * 0.12, 0.05, z, Math.PI / 2, 0, 0, false);

    // Laborinseln
    this.laborinsel(3, -38);
    this.laborinsel(5, -49);
    this.laborinsel(-4.5, -60);
    this.laborinsel(-3, -47.5);
    for (let z = -41; z > -66; z -= 4) this.arbeitsplatz(18.8, z, -Math.PI / 2, { breit: 3 });
    this.arbeitsplatz(-8, -29.6, 0, { breit: 3 });
    this.arbeitsplatz(9, -29.6, 0, { breit: 3 });
    this.kistenstapel(1.2, -40.2, 0.2, false);
    this.kistenstapel(8.5, -61, 0.3);
    this.kistenstapel(-8.6, -51, 1.2);
    this.kistenstapel(12, -45, 0.1);
    this.kistenstapel(-5, -70.5, -0.2);
    this.kistenstapel(3.5, -70, 0.15);
    this.papiere(2, -44, 6, 22);
    this.papiere(-2, -64, 6, 16);

    // Galerie links hinten mit Treppe
    this.block(-12.5, 4.2, -76.4, 15, 0.4, 4.4, M.wand);
    this.gelaender(-20, -74.3, -5, -74.3, 4.6);
    for (let i = 0; i < 15; i++) {
      const s = this.block(3.6 - i * 0.6, 0, -77, 0.62, 0.3 * (i + 1), 2.2, M.dunkel, true, false);
      this.kameraObjekte.splice(this.kameraObjekte.indexOf(s), 1);
      dazu(S, quader(0.08, 0.03, 2.2), M.gelb, 3.87 - i * 0.6, 0.3 * (i + 1) + 0.005, -77, 0, 0, 0, false);
    }
    for (const h of [1.1, 0.6]) dazu(S, new THREE.CylinderGeometry(0.035, 0.035, 10, 6), M.gelb, -0.6, 2.4 + h, -75.85, 0, 0, Math.PI / 2 + 0.464, false);
    this.vorrat(-17, -76.6, 0, 4.6);
    this.licht(-14, 7, -75, 12, 12, ORANGE);
    this.leiste(-12, 5.6, -78.44, 2, 0.12, 0.05);

    // Bodenmarkierungen und Gitterroste (über dem Boden, ohne Kollision)
    for (let i = 0; i < 24; i++) dazu(S, quader(0.12, 0.012, 1.2), i % 2 ? M.markierung : M.dunkel, -10.6 + Math.sin(i * 0.35) * 0.8, 0.004, -31 - i * 1.9, 0, Math.cos(i * 0.35) * 0.18, 0, false);
    for (const [x, z] of [[-6, -34], [10, -40], [0, -54], [-8, -66], [9, -67]]) {
      dazu(S, weltUV(quader(3, 0.03, 2), 3), M.gitter, x, 0.004, z, 0, 0, 0, false);
      for (const s of [-1, 1]) dazu(S, quader(3.1, 0.04, 0.08), M.dunkel, x, 0.01, z + s, 0, 0, 0, false);
    }

    // Deckenlicht: große Ringleuchte und Bänder (flackern, zu wenig Strom)
    this.ringleuchte(1, 9.2, -49, 2.6, M.neonLabor);
    S.add(lichtkegel(new THREE.Vector3(1, 9, -49), 9, 5, 0xbfeaf4, 0.13));
    this.licht(1, 8, -49, 60, 22, WEISS, 'labor');
    for (const [x, z] of [[-10, -36], [10, -36], [-10, -62], [10, -58], [0, -72]]) this.neon(x, 9.9, z, 3, 0.5, M.neonLabor, 'labor', 34, 19);
    for (let x = -16; x <= 16; x += 8) dazu(S, box(0.5, 0.7, 50), M.dunkel, x, 9.7, -53.5);
    for (let z = -33; z > -78; z -= 9) dazu(S, box(41, 0.5, 0.5), M.metall, 0, 9.5, z);
    for (const [x, y, z, l] of [[-19.95, 3, -41.5, 1], [-19.95, 3, -52, 1], [-19.95, 3, -64, 1], [19.95, 3, -31, 1], [19.95, 3, -76, 1]]) {
      this.leiste(x, y, z, 0.06, 1.2, 0.18);
      this.licht(x * 0.9, y, z, 11 * l, 12, ORANGE);
    }

    // Lichtschranken zwischen Pfosten
    LASER.forEach((z, reihe) => {
      for (const x of [-20, -10, 0, 10, 20]) {
        const px = Math.max(-19.7, Math.min(19.7, x));
        const p = dazu(S, box(0.5, 3.2, 0.5, 0.08), M.weiss, px, 1.6, z);
        dazu(S, box(0.56, 0.3, 0.56), M.dunkel, px, 0.15, z);
        for (const h of [0.5, 1.2, 1.9, 2.6]) dazu(S, quader(0.54, 0.1, 0.12), M.rot, px, h, z, 0, 0, 0, false);
        this.kollisionsBox(px - 0.27, 0, z - 0.27, px + 0.27, 3.2, z + 0.27);
        this.trefferObjekte.push(p);
      }
      LASER_FELDER.forEach((x, i) => {
        const strahlen = [0.5, 1.2, 1.9, 2.6].map((h) => {
          const m = new THREE.Mesh(quader(9.4, 0.035, 0.035), new THREE.MeshBasicMaterial({ color: 0xff3018, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
          m.position.set(x, h, z);
          S.add(m);
          return m;
        });
        const l = this.licht(x, 1.4, z, 14, 9, 0xff3018);
        this.schranken.push({ x, z, strahlen, licht: l, takt: i * 1.35 + reihe * 2.1, an: true });
      });
    });

    this.torArchiv = this.tor(10, -79, 'x', { massiv: true });
    this.archivSchirm = this.terminal(5.9, -77.6 + 0.3, 0);
    this.interaktion(5.9, -76.2, '[E] Archivschleuse entriegeln', () => this.phase === 'labor', () => this.archivOeffnen());
  }

  ringleuchte(x, y, z, radius, mat) {
    const S = this.szene, M = this.M;
    dazu(S, new THREE.TorusGeometry(radius, 0.22, 10, 48), M.dunkel, x, y + 0.12, z, Math.PI / 2);
    dazu(S, new THREE.TorusGeometry(radius * 0.62, 0.14, 8, 40), M.dunkel, x, y + 0.1, z, Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      dazu(S, new THREE.TorusGeometry(radius, 0.11, 6, 12, 0.85), mat, x, y - 0.08, z, Math.PI / 2, 0, i * 1.047, false);
      dazu(S, quader(radius * 0.5, 0.12, 0.12), M.metall, x + Math.cos(i * 1.047) * radius * 0.8, y + 0.15, z + Math.sin(i * 1.047) * radius * 0.8, 0, -i * 1.047, 0);
    }
    dazu(S, new THREE.TorusGeometry(radius * 0.62, 0.07, 6, 40), mat, x, y - 0.03, z, Math.PI / 2, 0, 0, false);
    dazu(S, new THREE.CylinderGeometry(0.12, 0.12, 1.4, 8), M.dunkel, x, y + 0.8, z);
  }

  laborinsel(x, z) {
    const M = this.M, S = this.szene, r = this.zufall;
    const k = dazu(S, box(3.8, 0.86, 1.5, 0.05), M.weiss, x, 0.43, z);
    dazu(S, box(4.1, 0.09, 1.75, 0.03), M.weiss, x, 0.92, z);
    dazu(S, quader(1.5, 0.7, 1.52), M.dunkel, x + 0.2, 0.42, z);
    this.leiste(x - 1.3, 0.7, z + 0.77, 0.7, 0.07, 0.03, M.tuerkis);
    for (const h of [0.28, 0.5, 0.72]) dazu(S, quader(0.75, 0.02, 0.02), M.dunkel, x + 1.4, h, z + 0.76, 0, 0, 0, false);
    this.kollisionsBox(x - 2.05, 0, z - 0.88, x + 2.05, 0.96, z + 0.88);
    this.trefferObjekte.push(k);
    for (const [mx, w] of [[0.4, 0.2], [1.4, -0.35]]) {
      const m = new THREE.Group();
      m.position.set(x + mx, 0.97, z - 0.2);
      m.rotation.y = w;
      S.add(m);
      dazu(m, box(1.0, 0.64, 0.07, 0.02), M.dunkel, 0, 0.5, 0);
      dazu(m, new THREE.PlaneGeometry(0.93, 0.57), this.schirme[mx < 1 ? 1 : 2], 0, 0.5, 0.04, 0, 0, 0, false);
      dazu(m, box(0.12, 0.24, 0.1), M.dunkel, 0, 0.12, -0.03);
      dazu(m, box(0.4, 0.03, 0.26), M.dunkel, 0, 0.015, 0);
    }
    for (let i = 0; i < 5; i++) {
      const h = 0.2 + r() * 0.14;
      dazu(S, new THREE.CylinderGeometry(0.055, 0.055, h, 10), M.tuerkis, x - 1.5 + i * 0.17, 0.97 + h / 2, z + 0.1 + (i % 2) * 0.16, 0, 0, 0, false);
      dazu(S, new THREE.CylinderGeometry(0.035, 0.055, 0.12, 10), M.metall, x - 1.5 + i * 0.17, 1.02 + h, z + 0.1 + (i % 2) * 0.16);
    }
    dazu(S, box(0.5, 0.34, 0.4), M.kiste, x - 1.5, 1.13, z - 0.45);
    this.stuhl(x + 0.8, 0, z + 1.6, r() * 6);
  }

  roehre(x, z, seite) {
    const M = this.M, S = this.szene, g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = (seite * Math.PI) / 2;
    S.add(g);
    const zyl = (o, u, h) => new THREE.CylinderGeometry(o, u, h, 8).rotateY(Math.PI / 8);
    dazu(g, zyl(1.5, 1.75, 0.8), M.weiss, 0, 0.4, 0);
    dazu(g, zyl(1.25, 1.35, 0.35), M.dunkel, 0, 0.95, 0);
    dazu(g, zyl(1.35, 1.25, 0.4), M.dunkel, 0, 4.15, 0);
    dazu(g, zyl(1.35, 1.65, 0.9), M.weiss, 0, 4.75, 0);
    dazu(g, zyl(0.8, 1.2, 0.6), M.dunkel, 0, 5.4, 0);
    for (const s of [-1, 1]) {
      dazu(g, box(0.5, 4.2, 0.7, 0.1), M.weiss, s * 1.4, 2.5, -0.35);
      dazu(g, box(0.4, 3.0, 0.4, 0.06), M.dunkel, s * 1.45, 2.5, 0.05);
      dazu(g, quader(0.1, 0.4, 0.06), M.orange, s * 1.48, 1.5, 0.27, 0, 0, 0, false);
      dazu(g, quader(0.1, 0.4, 0.06), M.orange, s * 1.48, 3.6, 0.27, 0, 0, 0, false);
      dazu(g, box(0.8, 0.6, 0.9, 0.08), M.weiss, s * 1.1, 0.35, 1.2);
    }
    dazu(g, box(2.4, 4.4, 0.4), M.dunkel, 0, 2.6, -1.1);
    dazu(g, quader(0.7, 0.12, 0.05), M.orange, 0, 4.8, 1.55, -0.3, 0, 0, false);
    dazu(g, new THREE.CylinderGeometry(0.95, 0.95, 0.05, 24), M.tuerkis, 0, 1.15, 0, 0, 0, 0, false);
    dazu(g, new THREE.CylinderGeometry(0.95, 0.95, 0.05, 24), M.tuerkis, 0, 3.93, 0, 0, 0, 0, false);
    const glas = dazu(g, new THREE.CylinderGeometry(1.05, 1.05, 2.8, 32, 1, true), M.glasTank, 0, 2.55, 0, 0, 0, 0, false);
    glas.renderOrder = 2;
    const figur = new THREE.Group();
    figur.position.set(0, 1.35, 0);
    figur.scale.setScalar(1.12);
    g.add(figur);
    const teile = androidFigur(figur, this.androidMaterial, M.tuerkis);
    teile.kopf.rotation.x = 0.35;
    teile.arme.forEach((a, i) => (a.schulter.rotation.z = (i ? 1 : -1) * 0.12));
    verdichten(figur, {});
    this.kreise.push({ x, z, r: 1.75, oben: 6, aus: false });
    const h = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 5.6, 10), M.dunkel);
    h.visible = false;
    h.position.set(x, 2.8, z);
    S.add(h);
    this.trefferObjekte.push(h);
    this.kameraObjekte.push(h);
    this.licht(x + seite * 1.9, 2.6, z, 24, 14, CYAN);
    this.hoefe.dazu(x, 2.6, z, CYAN, 5, 0.22);
    this.roehren.push({ x, z, seite, figur, glas });
  }

  baueReaktor() {
    const M = this.M, S = this.szene, x = 36, z = -53;
    // Kulisse hinter der Scheibe
    dazu(S, weltUV(new THREE.CylinderGeometry(17, 17, 26, 32, 1, true), 6), M.wandInnen, x, 5, z, 0, 0, 0, false);
    for (const y of [-2, 5, 11]) {
      dazu(S, new THREE.TorusGeometry(15.6, 0.3, 6, 48), M.dunkel, x, y, z, Math.PI / 2, 0, 0, false);
      dazu(S, new THREE.TorusGeometry(14.8, 0.05, 6, 48), M.gelb, x, y + 1.2, z, Math.PI / 2, 0, 0, false);
      for (let i = 0; i < 14; i++) dazu(S, quader(0.14, 0.5, 0.5), M.orange, x + Math.cos(i * 0.449) * 16.5, y + 2.4, z + Math.sin(i * 0.449) * 16.5, 0, -i * 0.449, 0, false);
    }
    for (const [y, r1, r2, h] of [[-3, 5, 5.6, 2], [0.4, 3.6, 4.6, 1.4], [10.2, 4.8, 3.6, 1.2], [12, 5.6, 5.2, 1.4], [14.5, 3, 4.6, 3]]) dazu(S, new THREE.CylinderGeometry(r1, r2, h, 24), M.dunkel, x, y, z);
    this.reaktor = new THREE.Group();
    this.reaktor.position.set(x, 5.4, z);
    S.add(this.reaktor);
    for (let i = 0; i < 8; i++) dazu(this.reaktor, quader(0.22, 9, 0.22), M.tuerkis, Math.cos(i * 0.785) * 2.6, 0, Math.sin(i * 0.785) * 2.6, 0, 0, 0, false);
    dazu(this.reaktor, new THREE.OctahedronGeometry(1.3, 0), M.tuerkis, 0, 0, 0, 0, 0, 0, false).scale.set(0.8, 2.2, 0.8);
    verdichten(this.reaktor, {});
    dazu(S, new THREE.CylinderGeometry(3.2, 3.2, 9, 32, 1, true), M.glasTank, x, 5.4, z, 0, 0, 0, false);
    for (const y of [2, 8.8]) dazu(S, new THREE.TorusGeometry(3.4, 0.14, 8, 40), M.tuerkis, x, y, z, Math.PI / 2, 0, 0, false);
    this.hoefe.dazu(x, 5.4, z, CYAN, 15, 0.16);
    this.licht(29, 6, z, 46, 30, CYAN);
    this.licht(16, 5.5, z, 15, 20, CYAN);
  }

  // ================================================================ D: Datenarchiv
  baueArchiv() {
    const M = this.M, S = this.szene, r = this.zufall;
    this.boden(-21, 21, -79, -122);
    this.decke(-21, 21, -79, -122, 7);
    this.wand('z', -20.5, -79, -122, 7);
    this.wand('z', 20.5, -79, -122, 7);
    this.wand('x', -122, -21, 21, 7, [[0, 6, 4.9]]);
    this.torTrakt = this.tor(0, -122, 'x', { massiv: true });
    // Serverreihen
    const reihe = (x, z0, n) => {
      for (let i = 0; i < n; i++) {
        if (r() < 0.08) continue;
        const z = z0 - i * 1.25;
        dazu(S, box(1.25, 3.1, 1.2, 0.04), M.dunkel, x, 1.55, z);
        for (const s of [-1, 1]) dazu(S, new THREE.PlaneGeometry(1.05, 2.8), M.server, x + s * 0.635, 1.6, z, 0, (s * Math.PI) / 2, 0, false);
      }
      const l = n * 1.25, m = z0 - l / 2 + 0.6;
      dazu(S, box(1.4, 0.22, l), M.metall, x, 3.3, m);
      this.leiste(x, 3.44, m, 0.1, 0.05, l - 0.6, M.tuerkis);
      this.kollisionsBox(x - 0.65, 0, m - l / 2, x + 0.65, 3.3, m + l / 2);
      const h = new THREE.Mesh(quader(1.3, 3.3, l), M.dunkel);
      h.visible = false;
      h.position.set(x, 1.65, m);
      S.add(h);
      this.trefferObjekte.push(h);
      this.kameraObjekte.push(h);
    };
    for (const x of [-14.5, -8, 8, 14.5]) {
      reihe(x, -86, 7);
      reihe(x, -100, 7);
    }
    // Umgestürzter Schrank mit Funken
    dazu(S, box(1.25, 3.1, 1.2, 0.04), M.dunkel, 3.4, 0.62, -90, 0, 0.5, Math.PI / 2);
    this.kollisionsBox(1.9, 0, -91.2, 4.9, 1.2, -88.8);
    this.funkenOrt = new THREE.Vector3(3, 1.2, -90);
    for (let i = 0; i < 22; i++) {
      const x = -18 + r() * 36, z = -82 - r() * 38;
      haengekabel(S, M.kabel, [x, 6.9, z], [x + (r() - 0.5) * 9, 6.9, z + (r() - 0.5) * 9], 0.5 + r() * 1.6, 0.035 + r() * 0.03);
    }
    for (const x of [-11.2, 0, 11.2]) for (let z = -84; z > -120; z -= 8) this.neon(x, 6.9, z, 0.45, 3.4, M.neonArchiv, 'archiv', x ? 20 : 30, 15);
    for (const x of [-18, 18]) for (const z of [-90, -104, -116]) this.licht(x, 2.4, z, 12, 11, z === -104 ? ORANGE : CYAN);
    for (const s of [-1, 1]) for (let z = -85; z > -120; z -= 7) this.leiste(s * 19.95, 2.4, z, 0.06, 1.2, 0.16);
    for (const x of [-3, 3]) for (let z = -82; z > -110; z -= 2.4) dazu(S, quader(0.1, 0.012, 1.5), M.markierung, x, 0.004, z, 0, 0, 0, false);
    this.papiere(0, -98, 9, 26);
    this.kistenstapel(-4.4, -96, 0.1);
    this.kistenstapel(4.6, -100, -0.15);
    this.kistenstapel(-11.3, -113.5, 0.2);
    this.kistenstapel(11.3, -113.5, -0.2);
    this.kistenstapel(-18.3, -84, 1.5, false);
    this.vorrat(18.6, -83);
    this.vorrat(-18.6, -119);
    // Zwei Datenkerne in den äußeren Gängen
    this.datenkern(-18, -97, 1);
    this.datenkern(18, -108, 2);

    // Hauptarchiv: Ringpult mit Hologramm
    const px = 0, pz = -111;
    dazu(S, new THREE.CylinderGeometry(1.5, 1.8, 0.5, 8), M.weiss, px, 0.25, pz);
    dazu(S, new THREE.CylinderGeometry(1.1, 1.3, 0.55, 8), M.dunkel, px, 0.75, pz);
    dazu(S, new THREE.CylinderGeometry(0.95, 0.95, 0.06, 28), M.tuerkis, px, 1.05, pz, 0, 0, 0, false);
    this.kreise.push({ x: px, z: pz, r: 1.75, oben: 1.1, aus: false });
    this.kronleuchter = new THREE.Group();
    this.kronleuchter.position.set(px, 2.5, pz);
    S.add(this.kronleuchter);
    const holo = new THREE.MeshBasicMaterial({ color: 0x2ab8c8, wireframe: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    dazu(this.kronleuchter, new THREE.IcosahedronGeometry(1, 2), holo, 0, 0, 0, 0, 0, 0, false);
    dazu(this.kronleuchter, new THREE.IcosahedronGeometry(0.42, 1), M.orange, 0, 0, 0, 0, 0, 0, false);
    dazu(this.kronleuchter, new THREE.TorusGeometry(1.35, 0.02, 4, 60), new THREE.MeshBasicMaterial({ color: 0x4fe6f0, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, 0, 1.2, 0, 0, false);
    this.hoefe.dazu(px, 2.5, pz, CYAN, 6, 0.35);
    this.licht(px, 2.6, pz + 2, 30, 16, CYAN);
    this.kreisMat = new THREE.MeshBasicMaterial({ color: 0x2ad8e8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    dazu(S, new THREE.RingGeometry(8.75, 9, 72), this.kreisMat, px, 0.05, pz, -Math.PI / 2, 0, 0, false);
    this.interaktion(px, pz + 2.6, '[E] Hauptarchiv übertragen', () => this.phase === 'archiv', () => this.uebertragungStarten(), 2.8);

    // Verriegelung des Labortrakts: drei Schlossringe über dem Tor
    this.schloesser = [-1.6, 0, 1.6].map((x) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.11, 8, 24, 5), new THREE.MeshStandardMaterial({ color: 0x401008, emissive: 0xff2a14, emissiveIntensity: 2 }));
      m.position.set(x, 5.9, -121.3);
      S.add(m);
      return m;
    });
    this.traktSchirm = this.terminal(-4.4, -120.4, 0);
    this.interaktion(-4.4, -119.1, '[E] Zentralen Labortrakt öffnen', () => this.phase === 'freigabe', () => this.traktOeffnen());
  }

  datenkern(x, z, nr) {
    const M = this.M, S = this.szene;
    dazu(S, new THREE.CylinderGeometry(0.5, 0.65, 0.9, 8), M.weiss, x, 0.45, z);
    dazu(S, new THREE.CylinderGeometry(0.42, 0.42, 0.08, 20), M.tuerkis, x, 0.92, z, 0, 0, 0, false);
    this.kreise.push({ x, z, r: 0.65, oben: 1, aus: false });
    const kern = new THREE.Group();
    kern.position.set(x, 1.4, z);
    dazu(kern, new THREE.OctahedronGeometry(0.2, 0), M.tuerkis, 0, 0, 0, 0, 0, 0, false);
    for (const y of [-0.25, 0.25]) dazu(kern, new THREE.CylinderGeometry(0.15, 0.15, 0.05, 6), M.metall, 0, y, 0);
    S.add(kern);
    const k = { nr, kern, geholt: false };
    this.kerne.push(k);
    this.hoefe.dazu(x, 1.4, z, CYAN, 2.4, 0.35);
    this.licht(x, 2, z, 14, 9, CYAN);
    this.interaktion(x, z, `[E] Datenkern ${nr} bergen`, () => !k.geholt && this.phase === 'daten', () => this.kernBergen(k), 2.3);
  }

  // ================================================================ E: Zentraler Labortrakt (Bild 3)
  baueArena() {
    const M = this.M, S = this.szene, { x: ax, z: az, r: R } = ARENA;
    // Zugang
    this.boden(-4.5, 4.5, -122, -138);
    this.wand('z', -4.3, -122.5, -138, 5);
    this.wand('z', 4.3, -122.5, -138, 5);
    this.decke(-4.8, 4.8, -122, -137.5, 5);
    this.rippen(0, -124.5, -136, 3.8, 5, 3.4);
    for (const z of [-126, -133]) this.licht(0, 3.6, z, 14, 12, ORANGE);
    this.vorrat(-2.9, -129.5);
    this.torArena = this.tor(0, -138, 'x', { offen: true });

    // Boden und Rundwand
    const platte = dazu(S, weltUV(new THREE.CylinderGeometry(R + 0.5, R + 0.5, 0.5, 64), 5), M.boden, ax, -0.25, az, 0, 0, 0, false);
    this.trefferObjekte.push(platte);
    const spalt = Math.asin(3.1 / R);
    const bogen = (radius, y0, y1, t0, t1, mat, pruefen = true) => {
      const geo = new THREE.CylinderGeometry(radius, radius, y1 - y0, Math.max(3, Math.round((t1 - t0) * 11)), 1, true, t0, t1 - t0);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (t1 - t0) * radius) / 6, (uv.getY(i) * (y1 - y0)) / 6);
      const m = dazu(S, geo, mat, ax, (y0 + y1) / 2, az, 0, 0, 0, false);
      if (pruefen) {
        this.trefferObjekte.push(m);
        this.kameraObjekte.push(m);
      }
      return m;
    };
    bogen(R, 0, 8, spalt, Math.PI - spalt, M.wandInnen);
    bogen(R, 0, 8, Math.PI + spalt, Math.PI * 2 - spalt, M.wandInnen);
    bogen(R, 4.8, 8, -spalt, spalt, M.wandInnen);
    bogen(R, 4.8, 8, Math.PI - spalt, Math.PI + spalt, M.wandInnen);
    bogen(R + 2.5, 13, 27, 0, Math.PI * 2, M.wandInnen, false);
    // Galerie
    const ring = (i, a, y, mat, oben) => dazu(S, weltUV(new THREE.RingGeometry(i, a, 64).rotateX(oben ? -Math.PI / 2 : Math.PI / 2), 5), mat, ax, y, az, 0, 0, 0, false);
    ring(R - 3, R + 3, 8.6, M.wand, true);
    ring(R - 3, R + 3, 8, M.wand, false);
    bogen(R - 3, 8, 8.6, 0, Math.PI * 2, M.dunkel, false).material = this.rundMat = new THREE.MeshStandardMaterial({ color: 0x8b9192, roughness: 0.5, metalness: 0.4 });
    for (const y of [9.7, 9.2]) dazu(S, new THREE.TorusGeometry(R - 2.9, 0.045, 6, 96), M.gelb, ax, y, az, Math.PI / 2, 0, 0, false);
    for (let i = 0; i < 48; i++) dazu(S, quader(0.06, 1.1, 0.06), M.gelb, ax + Math.sin(i * 0.1309) * (R - 2.9), 9.15, az + Math.cos(i * 0.1309) * (R - 2.9), 0, 0, 0, false);
    // Fenster der oberen Beobachtungsräume
    for (let i = 0; i < 24; i++) {
      const w = (i + 0.5) * 0.2618, sx = Math.sin(w), cz = Math.cos(w);
      if (i % 3 === 2) {
        dazu(S, box(4.4, 4.6, 0.8), M.wand, ax + sx * (R + 2.3), 10.8, az + cz * (R + 2.3), 0, w, 0);
        this.leiste(ax + sx * (R + 1.8), 10.8, az + cz * (R + 1.8), 0.14, 1.6, 0.14);
        continue;
      }
      const g = new THREE.Group();
      g.position.set(ax + sx * (R + 2.2), 10.8, az + cz * (R + 2.2));
      g.rotation.y = w + Math.PI;
      S.add(g);
      dazu(g, new THREE.PlaneGeometry(7.4, 3.6), this.schirme[i % 4], 0, 0, -0.5, 0, 0, 0, false).scale.set(0.42, 0.62, 1);
      dazu(g, quader(7.4, 3.6, 0.04), M.glas, 0, 0, 0, 0, 0, 0, false);
      dazu(g, new THREE.PlaneGeometry(3.4, 3.4), M['risse' + (1 + (i % 3))], (i % 2 ? 1 : -1) * 1.5, 0, 0.05, 0, 0, 0, false);
      for (const y of [-1.9, 1.9]) dazu(g, quader(7.5, 0.3, 0.4), M.dunkel, 0, y, 0, 0, 0, 0, false);
    }
    // Säulen (Deckung gegen Strahl und Beschuss)
    this.saeulen = [];
    for (let i = 0; i < 8; i++) {
      const w = 0.3927 + i * 0.7854, x = ax + Math.sin(w) * 19.5, z = az + Math.cos(w) * 19.5;
      const s = dazu(S, box(1.7, 22, 1.7, 0.2), M.dunkel, x, 11, z, 0, w, 0);
      dazu(S, box(2.2, 2.6, 2.2, 0.2), M.weiss, x, 1.3, z, 0, w, 0);
      dazu(S, box(2.1, 1.6, 2.1, 0.2), M.weiss, x, 7.4, z, 0, w, 0);
      dazu(S, box(2.1, 2.2, 2.1, 0.2), M.weiss, x, 14, z, 0, w, 0);
      for (const y of [4.6, 11]) dazu(S, quader(0.14, 1.8, 1.76), M.orange, x, y, z, 0, w, 0, false);
      this.kreise.push({ x, z, r: 1.3, oben: 60, aus: false });
      this.trefferObjekte.push(s);
      this.kameraObjekte.push(s);
      for (let k = 0; k < 2; k++) haengekabel(S, M.kabel, [x, 20 - k * 3, z], [ax + Math.sin(w + 0.7854) * 19.5, 20 - k * 3, az + Math.cos(w + 0.7854) * 19.5], 2 + k, 0.06);
    }
    // Podest mit Lichtkanten
    dazu(S, weltUV(new THREE.CylinderGeometry(9, 9.35, 0.35, 48), 4), M.dunkel, ax, 0.175, az);
    this.kreise.push({ x: ax, z: az, r: 9.3, oben: 0.35, aus: false });
    dazu(S, new THREE.TorusGeometry(9.12, 0.05, 6, 96), M.tuerkis, ax, 0.27, az, Math.PI / 2, 0, 0, false);
    dazu(S, new THREE.TorusGeometry(6, 0.05, 4, 72), M.orange, ax, 0.33, az, Math.PI / 2, 0, 0, false);
    for (let i = 0; i < 8; i++) {
      const w = i * 0.7854;
      dazu(S, weltUV(quader(3.4, 0.03, 2.2), 3), M.gitter, ax + Math.sin(w) * 13, 0.005, az + Math.cos(w) * 13, 0, w, 0, false);
      dazu(S, quader(1.2, 0.03, 0.16), M.orange, ax + Math.sin(w + 0.39) * 14.5, 0.01, az + Math.cos(w + 0.39) * 14.5, 0, w + 0.39, 0, false);
    }
    // Lichtkranz unter der Kuppel
    dazu(S, new THREE.CylinderGeometry(R + 3, R + 3, 0.4, 48), M.dunkel, ax, 27, az, 0, 0, 0, false);
    for (const [r, y] of [[15, 21], [10.5, 23.5], [6, 25.5]]) {
      dazu(S, new THREE.TorusGeometry(r, 0.7, 6, 64), M.dunkel, ax, y + 0.5, az, Math.PI / 2, 0, 0, false);
      for (let i = 0; i < 10; i++) dazu(S, new THREE.TorusGeometry(r, 0.22, 6, 14, 0.5), M.neonArena, ax, y - 0.15, az, Math.PI / 2, 0, i * 0.6283, false);
    }
    for (let i = 0; i < 6; i++) {
      const w = i * 1.047 + 0.3;
      S.add(lichtkegel(new THREE.Vector3(ax + Math.sin(w) * 10.5, 23, az + Math.cos(w) * 10.5), 23, 5, 0xa8e8f4, 0.09, new THREE.Vector3(ax + Math.sin(w) * 8, 0, az + Math.cos(w) * 8)));
      this.licht(ax + Math.sin(w) * 9, 13, az + Math.cos(w) * 9, 62, 34, 0xcdeeff, 'arena');
      this.licht(ax + Math.sin(w + 0.5) * 24, 3, az + Math.cos(w + 0.5) * 24, 18, 14, i % 2 ? ORANGE : CYAN);
    }
    // Deckung und Versorgung am Rand
    for (const [w, d] of [[0.75, 23], [2.35, 23.5], [3.95, 23], [5.5, 23.5]]) this.kistenstapel(ax + Math.sin(w) * d, az + Math.cos(w) * d, w + 0.2);
    for (const w of [1.57, 4.71]) this.vorrat(ax + Math.sin(w) * 24.5, az + Math.cos(w) * 24.5, 35);
    // Ausgang
    this.torAusgang = this.tor(0, -190, 'x', { massiv: true });
    this.boden(-4.5, 4.5, -189, -204);
    this.wand('z', -4.3, -190.5, -204, 5);
    this.wand('z', 4.3, -190.5, -204, 5);
    this.wand('x', -203.5, -4.5, 4.5, 5);
    // Lücken zwischen Torrahmen und Gangwänden schließen
    this.wand('x', -190.2, -5, 5, 5, [[0, 6, 4.9]]);
    this.wand('x', -137.8, -5, 5, 5, [[0, 6, 4.9]]);
    this.decke(-4.8, 4.8, -190, -204, 5);
    this.rippen(0, -193, -202, 3.8, 5, 3);
    this.licht(0, 3.4, -196, 30, 16, CYAN);

    this.sentinel = new SentinelIX(this, ARENA);
    this.feinde.push(this.sentinel);
    for (const m of this.sentinel.trefferMeshes) this.trefferObjekte.push(m);
  }

  // Runde Arenawand (die übrigen Räume bestehen aus Quadern)
  kollidieren(p, r, hoehe) {
    super.kollidieren(p, r, hoehe);
    // Neben den Toren reicht der Kreis etwas über die Torebenen hinaus
    const rand = Math.abs(p.x) > 4 ? 3 : 0;
    if (p.z > -138 + rand || p.z < -190 - rand) return;
    const dx = p.x - ARENA.x, dz = p.z - ARENA.z, d = Math.hypot(dx, dz), max = ARENA.r - r - 0.1;
    if (d <= max || Math.abs(p.x) < 2.2) return;
    p.x = ARENA.x + (dx / d) * max;
    p.z = ARENA.z + (dz / d) * max;
  }

  punktInWand(p) {
    if (super.punktInWand(p)) return true;
    return p.z < -139 && p.z > -189 && p.y < 8 && Math.hypot(p.x - ARENA.x, p.z - ARENA.z) > ARENA.r;
  }

  // ================================================================ Stimmung
  baueStimmung() {
    this.teilchen.push(
      new Schwebeteilchen(this.szene, { anzahl: 750, bereich: 26, farbe: 0xb8dce8, groesse: 0.022, wind: [0.08, -0.05, 0.05], staerke: 0.5 }),
      new Schwebeteilchen(this.szene, { anzahl: 90, bereich: 20, farbe: CYAN, groesse: 0.035, wind: [0.05, 0.16, 0.04], wirbel: 1.2, staerke: 0.5, funkeln: 1 })
    );
    this.spiegel = bodenSpiegel(this.szene, -28, 28, 36, -204, 0.014, 0.75);
  }

  // ================================================================ Versorgung
  // ================================================================ Gegner
  waechter(x, z, gier = 0) {
    return new Waechter(this, new THREE.Vector3(x, 0, z), { gier });
  }

  turm(x, y, z) {
    return new Geschuetzturm(this, new THREE.Vector3(x, y, z), 0, { leben: 110 });
  }

  // Ein Android tritt aus seiner Röhre
  erwachen(nr) {
    const r = this.roehren[nr];
    r.figur.visible = r.glas.visible = false;
    const x = r.x + r.seite * 2.3;
    const fx = this.spiel.effekte;
    if (fx) {
      const ort = new THREE.Vector3(x - r.seite, 2.2, r.z);
      fx.partikelAusstossen(ort, 70, { farbe: 0x9af0f8, tempo: 7, leben: 0.9, groesse: 0.11 });
      fx.partikelAusstossen(ort, 24, { farbe: 0xb8d8e0, tempo: 2, leben: 1.6, groesse: 0.6, schwerkraft: 1 });
      fx.blitz(ort, CYAN, 24, 0.35, 12);
    }
    spiele('explosion');
    return this.waechter(x, r.z, (r.seite * Math.PI) / 2);
  }

  // ================================================================ Missionsablauf
  get auftrag() {
    switch (this.phase) {
      case 'strom': return `Stelle die Stromversorgung wieder her: Finde die Hauptsicherungen (${this.sicherungen.filter((s) => s.geholt).length}/2).`;
      case 'generator': return 'Setze die Sicherungen im Maschinenraum ein und starte den Generator.';
      case 'schleuse': return 'Durchquere die Sicherheitsschleuse am Ende der Halle.';
      case 'dekon': return 'Dekontamination läuft …';
      case 'labor': return 'Durchquere den Experimentierbereich und entriegle die Archivschleuse.';
      case 'daten': return `Berge die geheimen Forschungsdaten (${this.kerne.filter((k) => k.geholt).length}/2 Datenkerne).`;
      case 'archiv': return 'Übertrage das Hauptarchiv am Ringpult.';
      case 'uebertragung': return `Halte die Stellung am Ringpult – Übertragung ${Math.floor(this.uebertragung)} %.`;
      case 'freigabe': return 'Öffne den zentralen Labortrakt.';
      case 'oeffnen': return 'Die Verriegelung löst sich – halte durch!';
      case 'trakt': return 'Betritt den zentralen Labortrakt.';
      case 'boss': return this.sentinel.stufe < 3 ? `Zerstöre die Schutzmodule (${this.sentinel.stufe}/3).` : 'Zerstöre den freigelegten Kern.';
      case 'ausgang': return 'Verlasse die Station durch das hintere Tor.';
      default: return 'Verlorene Station durchquert.';
    }
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten('hoehle');
    if (this.checkpoint !== 'start') {
      this.anzug('Checkpoint geladen. Alle Systeme bereit.', 3000);
      return;
    }
    this.anzug('Tiefe: 11,4 Kilometer. Kein Signal zur Oberfläche. Unbekannte Forschungsstation voraus – sie ist auf keiner Karte verzeichnet.', 7500);
    this.nach(8, () => this.taven('Eine Station, die es nicht gibt. Mit Zimmerpflanzen. Das wird interessant.', 5500));
    this.nach(3, () => this.hinweis('Der Strom ist ausgefallen. Suche zwei türkis leuchtende Hauptsicherungen: in der Felskaverne links und im hinteren Büro rechts.', 8000));
  }

  checkpointAnwenden(cp) {
    if (cp === 'start') return;
    for (const s of this.sicherungen) {
      s.geholt = true;
      s.gruppe.visible = false;
    }
    this.strom = this.stromZiel = 1;
    this.gruen(this.generatorSchirm);
    for (const id of ['h1', 'h2']) this.ausgeloest.add(id);
    this.torSetzen(this.torSchleuse, false, true);
    this.torSetzen(this.torLabor, true, true);
    this.phase = 'labor';
    this.spawn.set(0, 0, -30.5);
    if (cp === 'labor') return;
    for (const id of ['l1', 'l2', 'l3']) this.ausgeloest.add(id);
    for (const i of [0, 1, 3, 4, 5]) this.roehren[i].figur.visible = this.roehren[i].glas.visible = false;
    this.schrankenAus = true;
    this.gruen(this.archivSchirm);
    this.torSetzen(this.torArchiv, true, true);
    this.phase = 'daten';
    this.spawn.set(10, 0, -81.5);
    if (cp === 'archiv') return;
    for (const id of ['a1', 'a2', 't1', 't2', 't3', 'o1']) this.ausgeloest.add(id);
    for (const k of this.kerne) {
      k.geholt = true;
      k.kern.visible = false;
    }
    this.gruen(this.traktSchirm);
    for (const s of this.schloesser) this.gruen(s.material);
    this.torSetzen(this.torTrakt, true, true);
    this.phase = 'trakt';
    this.spawn.set(0, 0, -126);
  }

  sicherungNehmen(s) {
    if (s.geholt) return;
    s.geholt = true;
    s.gruppe.visible = false;
    spiele('aufnehmen');
    if (this.sicherungen.every((x) => x.geholt)) {
      this.phase = 'generator';
      this.anzug('Beide Sicherungen geborgen. Der Generator steht im Maschinenraum hinter dem Rundtor links in der Halle.', 5500);
    } else this.taven('Eine habe ich. Fehlt noch die andere.', 3500);
    this.ausloesen('h1');
    this.einmal('waechter', () => this.nach(2, () => this.hinweis('Sicherheitsandroid: Sein Schild fängt Treffer von vorn ab. Schieß, wenn er ihn zum Feuern senkt, von der Seite – oder nutze den Plasmawerfer!', 8000)));
  }

  stromAn() {
    this.phase = 'schleuse';
    this.stromZiel = 1;
    this.gruen(this.generatorSchirm);
    spiele('generator');
    this.spiel.kamera.schuetteln(0.4);
    this.station('Energie wiederhergestellt. Willkommen in Station Neun. Unbefugte Person erkannt. Sicherheitsprotokoll aktiv.', 6500);
    this.nach(7, () => this.taven('Licht an, Alarm an. Wie immer.', 3500));
    this.nach(2.2, () => {
      this.ausloesen('h2');
      this.torSetzen(this.torSchleuse, true);
    });
  }

  schleuseBetreten() {
    this.phase = 'dekon';
    this.torSetzen(this.torSchleuse, false);
    this.dekonZeit = 5;
    this.station('Dekontamination. Bitte stehen bleiben. Restbelegschaft der Station: null.', 5000);
    this.nach(5, () => {
      this.phase = 'labor';
      this.torSetzen(this.torLabor, true);
      this.spiel.checkpointErreicht?.('labor');
      this.taven('Null. Das klingt nicht nach einem Betriebsausflug.', 4000);
    });
  }

  archivOeffnen() {
    this.phase = 'daten';
    this.schrankenAus = true;
    this.gruen(this.archivSchirm);
    this.torSetzen(this.torArchiv, true);
    this.spiel.checkpointErreicht?.('archiv');
    this.station('Archivschleuse entriegelt. Lichtschranken deaktiviert.', 4500);
    this.nach(5, () => this.anzug('Zwei tragbare Datenkerne geortet, dazu ein Hauptarchiv in der Raummitte.', 5000));
  }

  kernBergen(k) {
    if (k.geholt) return;
    k.geholt = true;
    k.kern.visible = false;
    spiele('aufnehmen');
    if (k.nr === 1) {
      this.funk('PROTOKOLL 11 – DR. VOSS', '„Der Öffentlichkeit sagen wir: saubere Energie. In Wahrheit hat der GEOKERN nie Energie geliefert. Er hört zu.“', 8500);
      this.ausloesen('a1');
    } else {
      this.funk('PROTOKOLL 27 – DR. VOSS', '„Das Signal aus der Tiefe antwortet auf unsere Bohrungen. Der Vorstand will weitergraben. Ich habe Nein gesagt.“', 8500);
      this.ausloesen('a2');
    }
    if (this.kerne.every((x) => x.geholt)) {
      this.phase = 'archiv';
      this.nach(9, () => this.phase === 'archiv' && this.anzug('Beide Kerne gesichert. Das Hauptarchiv lässt sich jetzt am Ringpult entschlüsseln.', 5000));
    }
  }

  uebertragungStarten() {
    this.phase = 'uebertragung';
    this.uebertragung = 0;
    spiele('terminal');
    this.station('Unerlaubter Datenabruf. Alle Einheiten zum Hauptarchiv.', 4500);
    this.hinweis('Bleib im leuchtenden Kreis: Nur dort läuft die Übertragung weiter!', 6500);
    this.ausloesen('t1');
  }

  uebertragungFertig() {
    this.phase = 'freigabe';
    spiele('erfolg');
    this.funk('DIREKTIVE IX – VERTRAULICH', '„Bei Kontakt mit der Kernintelligenz ist die Station zu versiegeln. Das Personal gilt als Verlust. Sentinel überwacht die Einhaltung.“', 9000);
    this.nach(9.5, () => this.taven('Sie haben ihre eigenen Leute hier unten eingesperrt.', 5000));
    this.nach(3, () => this.hinweis('Forschungsdaten geborgen. Das Terminal links neben dem großen Tor öffnet den zentralen Labortrakt.', 6500));
  }

  traktOeffnen() {
    this.phase = 'oeffnen';
    this.gruen(this.traktSchirm);
    this.schlossZeit = 0;
    this.schlossStufe = 0;
    this.station('Freigabe durch Dr. Voss akzeptiert. Dr. Voss gilt als verstorben. Verriegelung wird dennoch gelöst.', 6000);
    this.ausloesen('o1');
  }

  bossBeginn() {
    this.phase = 'boss';
    this.torSetzen(this.torArena, false);
    this.boss = this.sentinel;
    this.sentinel.aktivieren();
    this.funk('SENTINEL IX', 'Direktive Neun. Kein Zeuge verlässt die Station. Analysiere Bewegungsmuster.', 6000);
    this.nach(6.5, () => this.taven('Dann analysier mal schön. Ich weiß selbst nie, was ich als Nächstes tue.', 4500));
    this.nach(3.2, () => this.hinweis('Zerstöre die drei Schutzmodule nacheinander – immer nur das hell leuchtende ist verwundbar!', 7500));
    this.nach(14, () => this.phase === 'boss' && this.anzug('Warnung: Er lernt. Stillstand, Distanz, Sprünge – er wählt den Angriff passend zu Ihrem Verhalten. Wechseln Sie die Taktik!', 7500));
  }

  bossModulZerstoert(anzahl) {
    if (anzahl === 1) this.funk('SENTINEL IX', 'Schutzmodul verloren. Reaktionszeit wird angepasst.', 4000);
    else if (anzahl === 2) this.funk('SENTINEL IX', 'Zweites Modul verloren. Bewegungsmuster zu 84 Prozent erfasst.', 4500);
    else {
      this.anzug('Alle Schutzmodule zerstört – der Kern in seiner Brust liegt frei!', 5000);
      this.hinweis('Nach jedem Angriff überhitzt der Kern: Dann auf die Brust feuern!', 7000);
    }
  }

  bossBesiegt() {
    this.phase = 'ausgang';
    for (const f of this.feinde) if (!f.zerstoert && f !== this.sentinel) f.schaden(9999);
    this.nach(2.5, () => {
      spiele('erfolg');
      this.taven('Muster erkannt: Du liegst am Boden.', 4000);
    });
    this.nach(4.5, () => {
      this.torSetzen(this.torAusgang, true);
      this.torSetzen(this.torArena, true);
      this.anzug('Hinteres Tor entriegelt. Dahinter: natürliche Hohlräume, starke Kristallstrahlung – und Wasser.', 6000);
    });
  }

  verlassen() {
    this.phase = 'sieg';
    this.spieler.siegen();
    spiele('erfolg');
    this.nach(1.5, () => this.taven('Der GEOKERN hört also zu. Gut. Dann hört er mich kommen.', 5000));
    this.nach(6, () => this.spiel.levelGeschafft());
  }

  beiFeindZerstoert() {}

  grafikUpdate(dt, spieler, kamera) {
    this.spiegel.visible = !!this.spiel.q.spiegel;
    super.grafikUpdate(dt, spieler, kamera);
  }

  // ================================================================ Update
  update(dt, spieler) {
    this.spieler = spieler;
    this.basisUpdate(dt, spieler);
    const p = spieler.position, fx = this.spiel.effekte;
    this.zeitgeberAktualisieren(dt);

    switch (this.phase) {
      case 'schleuse':
        if (p.z < -17.6 && this.lebendeFeinde('h2') + this.lebendeFeinde('h1') > 0) this.einmal('rest', () => this.anzug('Schleuse verweigert den Start: Bewaffnete Einheiten in der Halle. Schalten Sie sie zuerst aus.', 5000));
        else if (p.z < -18 && p.z > -26) this.schleuseBetreten();
        break;
      case 'dekon':
        this.dekonZeit -= dt;
        if (Math.random() < dt * 45) {
          const s = Math.random() < 0.5 ? -1 : 1;
          fx.partikelAusstossen(new THREE.Vector3(s * 3.3, 0.4 + Math.random() * 3.6, -17.5 - Math.random() * 8.5), 3, { farbe: 0xcfe8ee, tempo: 4, leben: 1.1, groesse: 0.55, schwerkraft: 0.6 });
        }
        break;
      case 'labor':
        if (p.z < -34) this.ausloesen('l1');
        if (p.z < -45) this.ausloesen('l2');
        if (p.z < -57) this.ausloesen('l3');
        if (p.z < -33) this.einmal('laser', () => this.hinweis('Lichtschranken: Die Felder schalten im Wechsel ab – im richtigen Moment hindurch!', 7000));
        if (p.z < -46) this.einmal('roehren', () => this.taven('Sie haben die Maschinen in Tanks gezüchtet. Oder die Leute darin ersetzt.', 5500));
        break;
      case 'uebertragung': {
        const drin = Math.hypot(p.x, p.z + 111) < 9;
        if (drin) this.uebertragung = Math.min(100, this.uebertragung + dt * 3.6);
        else this.einmal('kreis' + Math.floor(this.zeit / 8), () => this.hinweis('Übertragung unterbrochen – zurück in den Kreis!', 3000));
        if (this.uebertragung > 30) this.ausloesen('t2');
        if (this.uebertragung > 62) this.ausloesen('t3');
        if (this.uebertragung >= 100) this.uebertragungFertig();
        break;
      }
      case 'oeffnen':
        this.schlossZeit += dt;
        if (this.schlossStufe < 3 && this.schlossZeit > (this.schlossStufe + 1) * 4) {
          this.gruen(this.schloesser[this.schlossStufe++].material);
          spiele('tor');
          this.spiel.kamera.schuetteln(0.3);
        }
        if (this.schlossStufe === 3 && this.erledigt('o1')) {
          this.phase = 'trakt';
          this.torSetzen(this.torTrakt, true);
          this.spiel.checkpointErreicht?.('sentinel');
        }
        break;
      case 'trakt':
        if (p.z < -145) this.bossBeginn();
        break;
      case 'ausgang':
        if (p.z < -192.5) this.verlassen();
        break;
    }

    this.lichtAktualisieren(dt);
    this.schrankenAktualisieren(dt, spieler);
    this.vorraeteAktualisieren(dt, spieler);

    // Bewegliche Teile
    this.toreAktualisieren(dt);
    for (const s of this.sicherungen) s.gruppe.rotation.y += dt * 1.2;
    for (const k of this.kerne) {
      k.kern.rotation.y += dt * 1.5;
      k.kern.position.y = 1.4 + Math.sin(this.zeit * 2 + k.nr) * 0.06;
    }
    for (const k of this.kameras) k.kopf.rotation.y = this.strom > 0.5 ? Math.atan2(p.x - k.kopf.position.x, p.z - k.kopf.position.z) : 1.2;
    this.rotor.rotation.x += dt * this.strom * 14;
    this.reaktor.rotation.y += dt * 0.35;
    this.kronleuchter.rotation.y += dt * (this.phase === 'uebertragung' ? 2.2 : 0.4);
    this.schloesser.forEach((s, i) => {
      if (this.phase === 'oeffnen' && i >= this.schlossStufe) s.rotation.z += dt * (i % 2 ? -4 : 4);
    });
    this.roehren.forEach((r, i) => (r.figur.position.y = 1.35 + Math.sin(this.zeit * 0.7 + i) * 0.05));
    const soll = this.phase === 'uebertragung' ? 0.65 + Math.sin(this.zeit * 5) * 0.2 : 0;
    this.kreisMat.opacity += (soll - this.kreisMat.opacity) * Math.min(1, dt * 4);

    if (p.z < -80 && p.z > -121 && Math.random() < dt * 2.5) {
      fx.partikelAusstossen(this.funkenOrt, 9, { farbe: 0xaef0ff, tempo: 5, leben: 0.45, groesse: 0.06 });
      fx.blitz(this.funkenOrt, 0x9ae8ff, 7, 0.08, 8);
    }
    if (p.z < -138 && Math.random() < dt * 5) {
      const w = Math.random() * 6.28;
      fx.partikelAusstossen(new THREE.Vector3(ARENA.x + Math.sin(w) * 21, 0.3, ARENA.z + Math.cos(w) * 21), 2, { farbe: 0x2c4650, tempo: 1, leben: 3, groesse: 1.3, schwerkraft: 0.35 });
    }
  }

  lichtAktualisieren(dt) {
    if (this.strom < this.stromZiel) this.strom = Math.min(1, this.strom + dt * 0.6);
    const s = this.strom, t = this.zeit, G = this.pegel, M = this.M;
    const anlauf = s > 0 && s < 1 && Math.random() < 0.3 ? 0.15 : 1;
    const flackern = Math.sin(t * 11) * Math.sin(t * 3.7) * Math.sin(t * 1.3) > 0.32 ? 0.2 : 1;
    G.halle = s * anlauf;
    G.labor = s * 0.42 * flackern;
    G.archiv = s * 0.6;
    const arena = ['boss', 'ausgang', 'sieg'].includes(this.phase) ? 1 : 0.35;
    G.arena += (arena - G.arena) * Math.min(1, dt * 1.2);
    M.neonHalle.emissiveIntensity = 0.03 + G.halle * 1.35;
    M.neonLabor.emissiveIntensity = 0.03 + G.labor * 3.4;
    M.neonArchiv.emissiveIntensity = 0.03 + G.archiv * 2;
    M.neonArena.emissiveIntensity = 0.35 + G.arena * 0.95;
    M.server.emissiveIntensity = 0.25 + s * (1.3 + Math.sin(t * 6) * 0.2);
    for (const l of this.lichter) l.intensity = l.userData.staerke * G[l.userData.stromkreis];
    this.hemi.intensity = 0.3 + s * 0.22;
    this.sonne.intensity = 0.22 + s * 0.4;
  }

  schrankenAktualisieren(dt, spieler) {
    const p = spieler.position;
    this.laserPause = Math.max(0, (this.laserPause || 0) - dt);
    for (const s of this.schranken) {
      const takt = (this.zeit + s.takt) % 5.4;
      s.an = !this.schrankenAus && takt < 3.1;
      const warnt = !this.schrankenAus && takt > 4.7; // kurzes Vorglimmen
      const o = s.an ? 0.75 + Math.random() * 0.2 : warnt && Math.sin(this.zeit * 40) > 0 ? 0.18 : 0;
      for (const m of s.strahlen) {
        m.visible = o > 0;
        m.material.opacity = o;
      }
      s.licht.intensity = s.an ? 14 : 0;
      if (s.an && !this.laserPause && !spieler.tot && Math.abs(p.z - s.z) < 0.4 && Math.abs(p.x - s.x) < 4.9 && p.y < 2.6) {
        this.laserPause = 0.8;
        const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
        spieler.schaden(18, new THREE.Vector3(p.x, 1, s.z));
        if (!geschuetzt) {
          this.spiel.hud.schaden();
          spieler.geschwindigkeit.z = (p.z >= s.z ? 1 : -1) * 9;
        }
        spiele('einschlag');
      }
    }
  }

  grafikEntsorgen() {
    super.grafikEntsorgen();
    this.spiegel.dispose();
  }

  entsorgen() {
    umgebungStoppen();
  }
}

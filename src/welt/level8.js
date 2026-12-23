import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { StationsBasis } from './stationsBasis.js';
import { Geschuetzturm, Sprengdrohne, Abbaumaschine } from './feinde.js';
import { Waechter, androidMaterial, androidFigur } from './waechter.js';
import { Elitelaeufer, eliteBauen, eliteStoffe } from './elite.js';
import { TitanAlpha } from './titan.js';
import { Foerderband, Roboterarm, Presse, Transportwagen, Schutzfeld, Laserkreisel, zusammenbacken } from './fabrik.js';
import { hoehlengang, wasserNebel } from './kristalle.js';
import { platte } from './kristallwaechter.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import { felsTextur, betonTextur, gitterbodenTextur, paneelTextur, warnstreifenTextur, rostTextur, laborSchirmTextur, zufallsGenerator, mitRelief } from './texturen.js';
import { innenUmgebung, weltUV, Schwebeteilchen, bodenSpiegel, felsbrocken, STIMMUNG } from './grafik.js';
import { dazu, haengekabel } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 8 – VERBOTENE ZONE  (Kapitel II – Die vergessene Tiefe, Abschluss)
// Geheimer Maschinenkomplex. Der Weg führt durchgehend nach −z:
//   A  Zugangsportal (z 60 … 22): Sicherheitsfeld abschalten
//   B  Verteilerhalle (z 22 … −42): Leitstand auf der Galerie, Tor öffnen
//   C  Fertigungshalle (z −43 … −128): drei Fertigungsstationen stilllegen
//   D  Versuchshalle (z −129 … −176): Schutzkuppel aufheben, Codes bergen
//   E  Pressenstraße (z −177 … −225) auf einem gegenläufigen Förderband
//   F  Montagehalle: Endboss TITAN ALPHA, danach der Schacht zum Erdmantel
// Checkpoints: start · halle · fertigung · versuch · montage
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.06) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const zylinder = (r0, r1, h, n = 24, offen = false) => new THREE.CylinderGeometry(r1, r0, h, n, 1, offen);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const WARM = 0xffa848;
const ARENA = { x: 0, z: -264, r: 37, y: 0 };
const GALERIE = 5;
const SOCKEL = 2.2;
const STUFEN = ['start', 'halle', 'fertigung', 'versuch', 'montage'];
const strahl = new THREE.Raycaster();

export class Level8 extends StationsBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 8 – Verbotene Zone';
    this.phase = 'eindringen';
    this.spawn = V(0, 0, 54);
    this.spawnGier = Math.PI;
    this.zufall = zufallsGenerator(808);
    this.baender = [];
    this.arme = [];
    this.pressen = [];
    this.wagen = [];
    this.felder = [];
    this.stationen = [];
    this.projektoren = [];
    this.bereiche = { vorn: [], fertigung: [], arena: [] }; // durchscheinende Teile je Raum
    this.androidMaterial = androidMaterial();
    this.androidMaterial.weiss.color.set(0x8d877c);

    this.material();
    this.baueLicht();
    this.bauePortal();
    this.baueVerteilerhalle();
    this.baueFertigung();
    this.baueVersuchshalle();
    this.bauePressenstrasse();
    this.baueMontagehalle();
    this.baueStimmung();

    const elite = (x, z, y = 0, heraus = null) => () => new Elitelaeufer(this, V(x, y, z), { heraus });
    const android = (x, z, y = 0) => () => new Waechter(this, V(x, y, z));
    const drohne = (x, y, z) => () => this.drohne(x, y, z);
    const spaeher = (x, z, y = 0) => () => this.spaeher(x, z, y);
    const spreng = (x, y, z) => () => new Sprengdrohne(this, V(x, y, z));
    this.gegner = {
      a1: [spaeher(-3.5, 30), spaeher(4, 26.5)],
      b1: [elite(4, 0), android(-3, -6), drohne(8, 7, 4)],
      b2: [android(-28, -14, GALERIE), drohne(-20, 10, -4), drohne(-2, 9, -16)],
      c1: [android(-10, -62, GALERIE), drohne(-2, 9, -58), drohne(6, 10, -66)],
      c2: [spreng(-6, 4, -100), spreng(8, 4, -96)],
      c3: [elite(-4, -112), elite(5, -118), () => new Abbaumaschine(this, V(0, 0, -122))],
      d1: [android(-7, -138), android(7, -140)],
      d2: [drohne(-10, 6, -160), drohne(10, 6, -160)],
      f1: [elite(-20.4, -152, 0, V(1, 0, 0)), elite(20.4, -152, 0, V(-1, 0, 0)), () => new Geschuetzturm(this, V(-9, 0, -171), 0, { leben: 120 }), () => new Geschuetzturm(this, V(9, 0, -171), 0, { leben: 120 })],
      g1: [drohne(-2, 5, -200), drohne(2, 5.4, -212)],
    };
    this.begegnungen = Object.fromEntries(Object.entries(this.gegner).map(([id, l]) => [id, () => l.map((f) => f())]));

    this.checkpointAnwenden(checkpoint);
    for (const o of [...this.tore.flatMap((t) => [...t.fluegel, t.sperre]), ...this.vorraete.map((v) => v.gruppe)]) o.userData.dynamisch = true;
    this.statischZusammenfassen(60);
  }

  // ================================================================ Material
  material() {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const leuchte = (farbe, staerke, grund = 0x402410) => std({ color: grund, emissive: farbe, emissiveIntensity: staerke });
    this.M = {
      fels: std({ ...mitRelief(felsTextur(61), 4.5), color: 0x7a7168, roughness: 0.7, metalness: 0.05 }),
      boden: std({ ...mitRelief(betonTextur(31, 8), 1.3, 0.5), color: 0x77736c, roughness: 0.28, metalness: 0.45 }),
      beton: std({ ...mitRelief(paneelTextur(6, false), 1.8), color: 0x8d8982, roughness: 0.55, metalness: 0.35 }),
      deck: std({ ...mitRelief(betonTextur(29, 6), 1.2, 0.5), color: 0x4c4843, roughness: 0.32, metalness: 0.7 }),
      gitter: std({ ...mitRelief(gitterbodenTextur(), 4), color: 0x423e3a, roughness: 0.36, metalness: 0.75 }),
      rost: std({ ...mitRelief(rostTextur(71), 1.6), color: 0x9c948a, roughness: 0.4, metalness: 0.75 }),
      stahl: std({ ...mitRelief(rostTextur(71), 1.6), color: 0x8f8880, roughness: 0.38, metalness: 0.8 }),
      weiss: std({ ...mitRelief(paneelTextur(4, false), 2), color: 0x9a958d, roughness: 0.45, metalness: 0.45 }),
      metall: std({ color: 0x6a645c, roughness: 0.32, metalness: 0.88 }),
      dunkel: std({ color: 0x34322f, roughness: 0.45, metalness: 0.65 }),
      kabel: std({ color: 0x15130f, roughness: 0.45, metalness: 0.5 }),
      kiste: std({ ...mitRelief(paneelTextur(2, false), 2), color: 0x7c7872, roughness: 0.48, metalness: 0.5 }),
      gelb: std({ color: 0xc08a14, roughness: 0.4, metalness: 0.35 }),
      strich: std({ color: 0xb98a1c, roughness: 0.5, metalness: 0.25 }),
      warn: std({ map: warnstreifenTextur(), roughness: 0.5, metalness: 0.2 }),
      orange: leuchte(0xffa436, 1.5),
      glut: leuchte(0xffb040, 2.1),
      tuerkis: leuchte(0x4fe6f0, 1.2, 0x0c3438),
      schirm: std({ color: 0x161006, emissive: 0xffc890, emissiveMap: laborSchirmTextur(11), emissiveIntensity: 1.2 }),
      glas: std({ color: 0xffd8a0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.15, envMapIntensity: 2, depthWrite: false }),
    };
    this.M.wandInnen = Object.assign(this.M.beton.clone(), { side: THREE.BackSide });
    this.M.warn.map.repeat.set(1, 1);
    for (const m of [this.M.deck, this.M.boden]) m.userData.detail = [0.35, 0.2, 0.55, 0.35];
  }

  baueLicht() {
    STIMMUNG.nass.value = 0.35;
    const f = 0x6e675e;
    this.szene.background = new THREE.Color(f);
    this.szene.fog = new THREE.FogExp2(f, 0.0112);
    wasserNebel(this.szene.fog);
    this.himmel = innenUmgebung(this.spiel.renderer, { oben: 0x77716a, wand: 0x4a4640, unten: 0x2a2724, band: 0xffb050, helligkeit: 6, zweitband: 0xffd8a0 });
    this.szene.environment = this.himmel.umgebung;
    this.szene.environmentIntensity = 1.15;
    this.bild = { belichtung: 1.15, kontrast: 1.08, saettigung: 1.0, schatten: 0xeceae6, lichter: 0xfff4e4, vignette: 0.28 };
    this.hemi = new THREE.HemisphereLight(0xe2ded8, 0x6a6258, 2.3);
    const sonne = new THREE.DirectionalLight(0xfff0dc, 1.8);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    Object.assign(sonne.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 130 });
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.05;
    this.szene.add(this.hemi, sonne, sonne.target);
    this.sonne = sonne;
  }

  // ================================================================ Bauhilfen
  lampe(x, y, z, b, h, t, hof = 2.4) {
    dazu(this.szene, box(b + 0.16, h + 0.16, t * 0.7), this.M.dunkel, x, y, z, 0, 0, 0, false);
    dazu(this.szene, quader(b, h, t), this.M.orange, x, y, z, 0, 0, 0, false);
    this.hoefe.dazu(x, y, z, WARM, hof, 0.3);
  }

  // Polierter Hallenboden mit Fugen
  boden(x0, x1, z0, z1) {
    const b = x1 - x0, t = z0 - z1, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const m = dazu(this.szene, weltUV(quader(b, 0.4, t), 6, mx, 0, mz), this.M.boden, mx, -0.2, mz, 0, 0, 0, false);
    this.trefferObjekte.push(m);
    this.kameraObjekte.push(m);
    for (let x = Math.ceil(x0 / 6) * 6; x < x1; x += 6) dazu(this.szene, quader(0.06, 0.012, t), this.M.dunkel, x, 0.004, mz, 0, 0, 0, false);
    for (let z = Math.ceil(z1 / 6) * 6; z < z0; z += 6) dazu(this.szene, quader(b, 0.012, 0.06), this.M.dunkel, mx, 0.004, z, 0, 0, 0, false);
  }

  // Schraffierte Markierungsfläche
  schraffur(x, z, b, t) {
    dazu(this.szene, weltUV(quader(b, 0.014, t), 2.6, x, 0, z), this.M.warn, x, 0.012, z, 0, 0, 0, false);
  }

  linie(x, z, b, t) {
    dazu(this.szene, quader(b, 0.014, t), this.M.strich, x, 0.01, z, 0, 0, 0, false);
  }

  // Längswände, Decke und Strebepfeiler einer Halle
  halle(x0, x1, z0, z1, h, { schritt = 9, stege = [] } = {}) {
    const M = this.M, S = this.szene, l = z0 - z1, mz = (z0 + z1) / 2, n = Math.max(1, Math.round(l / schritt));
    this.boden(x0, x1, z0, z1);
    for (const [x, s] of [[x0, 1], [x1, -1]]) {
      this.block(x - s * 0.6, 0, mz, 1.2, h, l, M.beton, true, false);
      for (let i = 0; i <= n; i++) {
        const z = z0 - 1 - ((l - 2) * i) / n;
        dazu(S, box(1.4, h, 1.6, 0.15), M.dunkel, x + s * 0.5, h / 2, z);
        dazu(S, box(2.2, 2.6, 2.2, 0.3), M.weiss, x + s * 0.8, 1.3, z);
        dazu(S, box(1, h * 0.7, 0.9, 0.1), M.weiss, x + s * 1.1, h * 0.52, z);
        for (const y of [h * 0.3, h * 0.6]) {
          dazu(S, quader(0.12, h * 0.14, 0.34), M.orange, x + s * 1.64, y, z, 0, 0, 0, false);
          this.hoefe.dazu(x + s * 1.9, y, z, WARM, h * 0.2, 0.25);
        }
        this.kollisionsBox(Math.min(x, x + s * 1.9), 0, z - 1.1, Math.max(x, x + s * 1.9), 2.6, z + 1.1);
      }
      for (const y of stege) {
        dazu(S, box(3, 0.4, l), M.deck, x + s * 1.6, y, mz);
        for (const k of [0.6, 1.1]) dazu(S, zylinder(0.04, 0.04, l, 6), M.gelb, x + s * 3, y + 0.2 + k, mz, Math.PI / 2, 0, 0, false);
        for (let z = z0 - 1; z > z1; z -= 3) dazu(S, quader(0.07, 1.1, 0.07), M.gelb, x + s * 3, y + 0.75, z, 0, 0, 0, false);
        for (let z = z0 - 5; z > z1; z -= 10) this.lampe(x + s * 3.12, y, z, 0.1, 0.2, 2, 2.6);
      }
    }
    const d = this.block((x0 + x1) / 2, h, mz, x1 - x0 + 2, 0.8, l, M.dunkel, false, false);
    this.kameraObjekte.push(d);
    for (let i = 0; i <= n; i++) {
      const z = z0 - 1 - ((l - 2) * i) / n;
      dazu(S, box(x1 - x0, 1.1, 0.8), M.weiss, (x0 + x1) / 2, h - 0.6, z, 0, 0, 0, false);
    }
  }

  // Gerade Treppe entlang z mit Geländer
  treppe(x0, x1, zUnten, zOben, yUnten, yOben) {
    const M = this.M, S = this.szene, n = Math.round((yOben - yUnten) / 0.25), dz = (zOben - zUnten) / n, mx = (x0 + x1) / 2, w = Math.atan2(yOben - yUnten, Math.abs(zOben - zUnten)) * Math.sign(-dz);
    for (let i = 0; i < n; i++) {
      const z = zUnten + dz * (i + 0.5), y = yUnten + (i + 1) * 0.25;
      dazu(S, box(x1 - x0, 0.12, Math.abs(dz) + 0.06, 0.03), M.gitter, mx, y - 0.06, z);
      dazu(S, quader(x1 - x0, 0.03, 0.07), M.strich, mx, y - 0.005, z - dz * 0.45, 0, 0, 0, false);
      this.kollisionsBox(x0, y - 0.6, z - Math.abs(dz) / 2 - 0.01, x1, y, z + Math.abs(dz) / 2 + 0.01);
    }
    const l = Math.hypot(yOben - yUnten, zOben - zUnten), my = (yUnten + yOben) / 2, mz = (zUnten + zOben) / 2;
    for (const x of [x0 - 0.12, x1 + 0.12]) {
      dazu(S, box(0.24, 0.55, l, 0.05), M.dunkel, x, my - 0.1, mz, w);
      for (const h of [0.6, 1.1]) dazu(S, zylinder(0.045, 0.045, l, 8), M.gelb, x, my + h + 0.1, mz, Math.PI / 2 + w, 0, 0, false);
      const p = Math.round(l / 1.8);
      for (let i = 0; i <= p; i++) dazu(S, quader(0.07, 1.1, 0.07), M.gelb, x, yUnten + ((yOben - yUnten) * i) / p + 0.65, zUnten + ((zOben - zUnten) * i) / p, 0, 0, 0, false);
      this.kollisionsBox(x - 0.12, yUnten, Math.min(zUnten, zOben), x + 0.12, yOben + 1.1, Math.max(zUnten, zOben));
    }
  }

  // Schwere Schutzwand als Deckung; quer: entlang x
  schutzwand(x, z, quer = true) {
    const M = this.M, S = this.szene, g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = quer ? 0 : Math.PI / 2;
    S.add(g);
    const k = dazu(g, platte(4, 2.7, 1.1, 301), M.weiss, 0, 1.35, 0);
    dazu(g, box(4.2, 0.5, 1.5, 0.1), M.dunkel, 0, 0.25, 0);
    for (const s of [-1, 1]) {
      dazu(g, box(0.5, 2.6, 1.3, 0.1), M.dunkel, s * 1.5, 1.3, 0);
      dazu(g, quader(1.6, 0.16, 0.1), M.orange, 0, 2.1, s * 0.62, 0, 0, 0, false);
      dazu(g, quader(4.1, 0.2, 0.1), M.warn, 0, 0.38, s * 0.74, 0, 0, 0, false);
    }
    const b = quer ? 2.05 : 0.7, t = quer ? 0.7 : 2.05;
    this.kollisionsBox(x - b, 0, z - t, x + b, 2.6, z + t);
    this.trefferObjekte.push(k);
    this.kameraObjekte.push(k);
  }

  arm(x, y, z, optionen) {
    this.arme.push(new Roboterarm(this, x, y, z, { saat: this.arme.length + 1, ...optionen }));
    return this.arme.at(-1);
  }

  regal(x, z, seite) {
    const M = this.M, S = this.szene;
    for (const k of [-1, 1]) for (const q of [-1, 1]) dazu(S, quader(0.18, 9, 0.18), M.gelb, x + q * 1.1, 4.5, z + k * 3);
    for (const y of [0.5, 3.2, 5.9, 8.6]) {
      dazu(S, box(2.4, 0.2, 6.2), M.gelb, x, y, z);
      if (y < 8) for (const k of [-2, 0, 2]) {
        dazu(S, box(1.7, 1.4 + this.zufall() * 0.5, 1.6, 0.1), M.kiste, x, y + 0.95, z + k);
        dazu(S, quader(0.06, 0.4, 0.14), M.orange, x + seite * 0.88, y + 0.8, z + k + 0.4, 0, 0, 0, false);
      }
    }
    this.kollisionsBox(x - 1.3, 0, z - 3.2, x + 1.3, 9, z + 3.2);
  }

  // ================================================================ A Portal (Bild 1)
  bauePortal() {
    const M = this.M, S = this.szene;
    this.boden(-10, 10, 64, 22);
    const g = this.fels(hoehlengang([0, 3.4, 65], [0, 4.6, 40], 8.6, 7.6, { tief: 2, trichter: 0.25 }), M.fels);
    M.felsInnen = Object.assign(M.fels.clone(), { side: THREE.DoubleSide });
    g.material = M.felsInnen;
    g.castShadow = false;
    for (const s of [-1, 1]) this.kollisionsBox(s > 0 ? 6 : -12, 0, 40, s > 0 ? 12 : -6, 12, 66);
    this.ebene = 0;
    this.torwand(60, -12, 12, 0, 14, 0, 0);
    this.tor(0, 59.6, 'x', { massiv: true });
    this.licht(0, 5, 55, 16, 14, WARM);
    for (const [x, z, r] of [[-5.8, 50, 1.5], [5.9, 47, 1.7], [-6.2, 43, 1.9], [6, 53.5, 1.1], [5.6, 41.6, 1.2]]) dazu(S, weltUV(felsbrocken(r, Math.floor(this.zufall() * 8)), 4), M.fels, x, r * 0.3, z, 0, this.zufall() * 6, 0);

    // Kantige Rippen, die sich nach innen staffeln
    const kontur = (F, b, h, f) => {
      const s = new F();
      [[-b, -0.1], [-b - 0.6, h * 0.35], [-b, h - f], [-b + f, h], [b - f, h], [b, h - f], [b + 0.6, h * 0.35], [b, -0.1]].forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p)));
      s.closePath();
      return s;
    };
    for (const [z, t, i] of [[39, 2.2, 0], [34.4, 2.2, 0.5], [29.8, 2.2, 0.2], [25, 3, 0.7]]) {
      const form = kontur(THREE.Shape, 11.6, 13.4, 3.6);
      form.holes.push(kontur(THREE.Path, 8 - i * 0.4, 10 - i * 0.7, 3.4));
      dazu(S, weltUV(new THREE.ExtrudeGeometry(form, { depth: t, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.14, bevelSegments: 2 }), 3.4, 0, 0, z), M.weiss, 0, 0, z - t);
      for (const s of [-1, 1]) {
        dazu(S, box(1.7, 2.2, t + 0.5, 0.3), M.weiss, s * 7.9, 1.1, z - t / 2, 0, 0, s * 0.16);
        dazu(S, box(0.5, 3.4, t + 0.4, 0.12), M.dunkel, s * 7.95, 4.2, z - t / 2);
        this.lampe(s * 7.0, 0.62, z - t / 2, 0.1, 0.32, t * 0.62, 3);
        for (const k of [-0.25, 0.25]) dazu(S, quader(0.16, 1.7, 0.16), M.orange, s * (6.5 - i * 0.4), 7.8 - i * 0.6, z + 0.2 + k * 0.1, 0, 0, s * 0.78, false).position.x += k * 0.7;
        this.hoefe.dazu(s * 6.4, 7.8, z + 0.4, WARM, 3.4, 0.35);
        dazu(S, quader(0.12, 1.1, 0.3), M.orange, s * 7.66, 4.4, z + 0.18, 0, 0, 0, false);
      }
      this.lampe(0, 9.6 - i * 0.7, z - t / 2, 2.6, 0.16, 0.5, 5);
      this.licht(0, 7.6, z - t / 2, 24, 16, WARM);
    }
    for (const s of [-1, 1]) this.block(s * 9.4, 0, 31, 2.2, 13, 18.4, M.beton, true, false);
    this.block(0, 11, 31, 20, 2, 18.4, M.dunkel, false, false);
    dazu(S, weltUV(quader(14.6, 1.3, 0.3), 3.6), M.warn, 0, 9.6, 21.7);
    this.rohr([[-6.9, 0, 41.2], [-6.9, 6.4, 41.2], [-5.6, 9, 41], [-2, 11, 41.6]], 0.34, M.stahl, 2.4);
    this.rohr([[-6, 0, 41.6], [-6, 5.6, 41.6], [-5, 7.8, 41.4], [-2, 9.8, 42]], 0.22, M.stahl, 2.4);
    this.poller(-5.6, 0, 39.6);
    this.kistenstapel(5.4, 37, 1.5);
    this.kistenstapel(-5.6, 27.4, 0.1);
    this.kistenstapel(-5.4, 34.8, 1.5, false);
    this.kistenstapel(5.8, 24.4, 0.1, false);
    this.vorrat(5.6, 33.6, 0);
    this.schraffur(-4.6, 23.4, 3.4, 1.1);
    this.schraffur(4.6, 23.4, 3.4, 1.1);
    for (const s of [-1, 1]) this.linie(s * 3.2, 33, 0.16, 18);
    this.roste(0, [[-5.4, 31, 0.8, 9], [2.4, 31, 0.8, 9]]);
    this.feld = new Schutzfeld(this, 0, 22.6, { breite: 15.6, hoehe: 9.8 });
    this.felder.push(this.feld);
    this.portalSchirm = this.terminal(6, 29.2, -Math.PI / 2);
    this.interaktion(6, 29.2, 'Sicherheitsfeld überbrücken', () => this.phase === 'eindringen', () => this.feldOeffnen(), 2.6);
  }

  // ================================================================ B Verteilerhalle
  baueVerteilerhalle() {
    const M = this.M, S = this.szene, h = 36;
    this.halle(-36, 36, 22, -42, h, { schritt: 10, stege: [15, 23] });
    // Stirnwand mit Portalöffnung
    for (const s of [-1, 1]) this.block(s * 22.5, 0, 21.6, 29, h, 1, M.beton, true, false);
    this.block(0, 10.4, 21.6, 16, h - 10.4, 1, M.beton, true, false);

    // Zentraler Energieturm
    const tx = 14, tz = -21, tr = (r0, r1, y0, y1, mat) => dazu(S, weltUV(zylinder(r0, r1, y1 - y0, 36), 3), mat, tx, (y0 + y1) / 2, tz);
    tr(6.6, 6.2, 0, 2.2, M.weiss);
    tr(5.4, 5.4, 2.2, 4.4, M.dunkel);
    tr(6.8, 7.2, 4.4, 5.6, M.weiss);
    tr(5, 5, 5.6, 8.2, M.dunkel);
    tr(6.4, 6.4, 8.2, 9, M.weiss);
    tr(3, 3, 9, 26, M.glut);
    for (const y of [12.4, 16, 19.6, 23.2]) tr(4.2, 4.2, y, y + 0.9, M.weiss);
    tr(4.6, 5.6, 26, 28, M.weiss);
    tr(5, 5, 28, 36, M.stahl);
    for (let i = 0; i < 12; i++) {
      const w = (i / 12) * Math.PI * 2, s = Math.sin(w), c = Math.cos(w);
      dazu(S, box(0.5, 17, 0.7), M.dunkel, tx + s * 3.7, 17.4, tz + c * 3.7, 0, w, 0);
      dazu(S, quader(0.7, 1.4, 0.2), M.orange, tx + s * 5.45, 3.3, tz + c * 5.45, 0, w, 0, false);
      dazu(S, quader(0.8, 1.6, 0.2), M.glut, tx + s * 5.05, 6.9, tz + c * 5.05, 0, w, 0, false);
      dazu(S, quader(1.5, 0.16, 0.16), M.orange, tx + s * 7.1, 5, tz + c * 7.1, 0, w, 0, false);
      dazu(S, quader(0.07, 1.1, 0.07), M.gelb, tx + s * 6.2, 9.55, tz + c * 6.2, 0, 0, 0, false);
    }
    for (const y of [9.6, 10.1]) dazu(S, new THREE.TorusGeometry(6.2, 0.05, 6, 60).rotateX(Math.PI / 2), M.gelb, tx, y, tz, 0, 0, 0, false);
    this.hoefe.dazu(tx, 17, tz, 0xffb040, 26, 0.32);
    this.licht(tx, 17, tz + 6, 190, 46, 0xffb850);
    this.licht(tx - 7, 6, tz + 3, 46, 22, WARM);
    this.licht(tx + 7, 6, tz - 3, 36, 20, WARM);
    const huelle = new THREE.Mesh(zylinder(6.6, 6.6, 36, 20), M.dunkel);
    huelle.visible = false;
    huelle.position.set(tx, 18, tz);
    S.add(huelle);
    this.trefferObjekte.push(huelle);
    this.kameraObjekte.push(huelle);
    this.kreise.push({ x: tx, z: tz, r: 6.8, oben: 99, aus: false });
    // Vier Stützarme und Ringleuchten
    for (let i = 0; i < 4; i++) {
      const w = i * 1.571 + 0.78, s = Math.sin(w), c = Math.cos(w), g = new THREE.Group();
      g.position.set(tx, 0, tz);
      g.rotation.y = w;
      S.add(g);
      dazu(g, box(2, 9, 1.9, 0.3), M.weiss, 0, 4.5, 11.4);
      dazu(g, box(1.7, 6.6, 1.5, 0.25), M.weiss, 0, 11.2, 10, -0.5);
      dazu(g, box(1.6, 1.5, 5.6, 0.25), M.weiss, 0, 14, 6.2, 0.12);
      dazu(g, zylinder(1.2, 1.2, 2.3, 18), M.dunkel, 0, 9, 11.3, 0, 0, Math.PI / 2);
      dazu(g, quader(0.3, 5, 0.1), M.orange, 0, 4.8, 12.4, 0, 0, 0, false);
      dazu(g, quader(0.3, 3.6, 0.1), M.orange, 0, 11.4, 10.9, -0.5, 0, 0, false);
      this.kreise.push({ x: tx + s * 11.4, z: tz + c * 11.4, r: 1.4, oben: 99, aus: false });
    }
    for (const [r, y] of [[11, 27], [17, 31], [21, 21]]) {
      dazu(S, new THREE.TorusGeometry(r, 0.42, 8, 80).rotateX(Math.PI / 2), M.dunkel, tx - 6, y + 0.4, tz + 4, 0, 0, 0, false);
      dazu(S, new THREE.TorusGeometry(r, 0.18, 8, 80).rotateX(Math.PI / 2), M.glut, tx - 6, y, tz + 4, 0, 0, 0, false);
    }

    // Galerie mit Leitstand; die Treppe beginnt nahe dem Portal
    this.treppe(-12, -8, 8, -4, 0, GALERIE);
    this.deckBauen(-14, -6, -4, -42, GALERIE, M.orange);
    this.deckBauen(-34, -14, -10, -20, GALERIE, M.orange);
    this.roste(GALERIE, [[-10, -9, 5, 6], [-10, -18, 5, 6], [-10, -27, 5, 6], [-10, -36, 5, 6], [-20, -15, 7, 6], [-29, -15, 6, 6]]);
    for (const [x, z] of [[-13.2, -5.4], [-6.8, -5.4], [-6.8, -20], [-13.2, -24], [-6.8, -34], [-13.2, -38], [-22, -10.8], [-32.4, -10.8], [-22, -19.2]]) {
      dazu(S, box(1.2, GALERIE - 0.4, 1.2, 0.15), M.weiss, x, (GALERIE - 0.4) / 2, z);
      dazu(S, quader(0.3, 2.2, 1.24), M.orange, x, 2.4, z, 0, 0, 0, false);
      this.kollisionsBox(x - 0.6, 0, z - 0.6, x + 0.6, GALERIE - 0.5, z + 0.6);
    }
    for (const [x0, z0, x1, z1] of [[-13.9, -4.2, -12.3, -4.2], [-7.7, -4.2, -6.1, -4.2], [-6.1, -4.2, -6.1, -41.6], [-13.9, -4.2, -13.9, -9.8], [-13.9, -20.2, -13.9, -41.6], [-33.8, -10.2, -14.2, -10.2], [-33.8, -19.8, -14.2, -19.8]]) this.reling(x0, z0, x1, z1, GALERIE);
    this.ebene = GALERIE;
    this.leitSchirm = this.terminal(-31, -15, Math.PI / 2);
    for (const z of [-18, -15, -12]) {
      dazu(S, box(0.24, 1.8, 2.7), M.dunkel, -33.4, GALERIE + 2.4, z);
      dazu(S, new THREE.PlaneGeometry(2.4, 1.5).rotateY(Math.PI / 2), M.schirm, -33.26, GALERIE + 2.4, z, 0, 0, 0, false);
    }
    this.licht(-29, GALERIE + 3.4, -15, 26, 15, WARM);
    this.licht(-10, GALERIE + 3.4, -28, 22, 15, WARM);
    this.licht(-10, 4, 4, 18, 14, WARM);
    this.interaktion(-30.2, -15, 'Fertigungstor entriegeln', () => this.phase === 'leitstand', () => this.torFreigeben(), 2.6);
    this.vorrat(-15.5, -18.6, 0);
    this.kistenstapel(-25, -18.4, 0, false);
    this.torwand(-42.5, -37, 37, 0, h, -10, GALERIE);
    this.torFertigung = this.tor(-10, -42.5, 'x', { massiv: true });

    // Werktische mit Armen unter und neben der Galerie, Kisten, Bodenmarken
    this.ebene = 0;
    for (const [x, z, d] of [[-27, 2, 0.6], [-22, 2, -0.6], [-28, -30, 2.4], [28, 6, -2.2], [30, -4, -1.6]]) {
      this.arm(x, 0, z, { drehung: d });
      const tx2 = x + Math.sin(d) * 3.6, tz2 = z + Math.cos(d) * 3.6;
      dazu(S, box(3, 0.95, 1.9, 0.1), M.kiste, tx2, 0.48, tz2);
      dazu(S, quader(2.2, 0.12, 1.94), M.orange, tx2, 0.62, tz2, 0, 0, 0, false);
      this.kollisionsBox(tx2 - 1.5, 0, tz2 - 0.95, tx2 + 1.5, 0.95, tz2 + 0.95);
      this.kreise.push({ x, z, r: 0.9, oben: 99, aus: false });
      const k = zusammenbacken(this.eliteRohling(0.6));
      k.position.set(tx2, 0.95, tz2);
      k.rotation.y = d;
      S.add(k);
    }
    for (const [x, z, d, gross] of [[9, 16, 0.1, true], [11.4, 16.4, 1.5, true], [22, 14, 0.2, true], [-18, 15, 1.4, true], [-3, -14, 0.1, true], [2, -30, 1.5, true], [5, 3, 0, false], [26, -34, 0.3, true], [-20, -36, 0, true], [-4.6, 10, 1.5, false]]) this.kistenstapel(x, z, d, gross);
    this.vorrat(24, -12, 30);
    for (const z of [12, -2]) this.schraffur(0, z, 9, 1.2);
    for (const x of [-4.6, 4.6]) this.linie(x, -10, 0.16, 62);
    this.roste(0, [[-2.6, -10, 0.8, 40], [2.6, -10, 0.8, 40]]);
    this.wagen.push(new Transportwagen(this, 7.4, 14, -8, 0.3));
    for (let i = 0; i < 6; i++) haengekabel(S, M.kabel, [-30 + i * 10, 33, 10], [-24 + i * 10, 33, -34], 5 + (i % 3) * 2, 0.08);
    this.rohr([[-34, 30, 20], [-34, 30, -20], [-30, 28, -30], [-20, 28, -41]], 0.8, M.stahl, 5);
  }

  // Halb fertiger Elitelaeufer als Band- und Tischware
  eliteRohling(fertig) {
    const g = new THREE.Group();
    eliteBauen(g, eliteStoffe().gold, fertig);
    return g;
  }

  // ================================================================ C Fertigungshalle (Bild 2)
  baueFertigung() {
    const M = this.M, S = this.szene, h = 25;
    this.halle(-32, 32, -43, -128, h, { schritt: 10.5, stege: [11] });
    this.ebene = GALERIE;
    this.deckBauen(-14, -6, -43.2, -70, GALERIE, M.orange);
    this.roste(GALERIE, [[-10, -48, 5.4, 6], [-10, -56, 5.4, 6], [-10, -64, 5.4, 6]]);
    this.reling(-6.1, -43.8, -6.1, -69.8, GALERIE);
    this.reling(-13.9, -43.8, -13.9, -69.8, GALERIE);
    this.reling(-13.9, -69.9, -12.3, -69.9, GALERIE);
    this.reling(-7.7, -69.9, -6.1, -69.9, GALERIE);
    this.treppe(-12, -8, -82, -70, 0, GALERIE);
    for (const z of [-47, -57, -67]) for (const x of [-13.2, -6.8]) {
      dazu(S, box(1.2, GALERIE - 0.4, 1.2, 0.15), M.weiss, x, (GALERIE - 0.4) / 2, z);
      dazu(S, quader(1.24, 2.2, 0.3), M.orange, x, 2.4, z, 0, 0, 0, false);
      this.kollisionsBox(x - 0.6, 0, z - 0.6, x + 0.6, GALERIE - 0.5, z + 0.6);
    }
    this.poller(-6.8, GALERIE, -44.6, true);
    this.kistenstapel(-12.4, -51, 1.5);
    this.vorrat(-12.8, -60, 0);
    this.licht(-10, GALERIE + 3, -58, 20, 14, WARM);

    // Zwei Fertigungsbänder mit wachsendem Bauzustand
    this.ebene = 0;
    const ware = [0.4, 0.8, 1, 1].map((f) => zusammenbacken(this.eliteRohling(f)));
    const l1 = new Foerderband(this, 4, -54, -108, { ladung: ware, anzahl: 9, tempo: 1.1 });
    const l2 = new Foerderband(this, 15.5, -108, -54, { ladung: ware, anzahl: 9, tempo: 1.1 });
    this.baender.push(l1, l2);
    for (const x of [4, 15.5]) for (const z of [-53.2, -108.8]) {
      dazu(S, box(4.4, 3.6, 2.6, 0.25), M.weiss, x, 1.8, z);
      dazu(S, box(3.2, 1.9, 2.7), M.dunkel, x, 1.95, z);
      this.lampe(x, 3.2, z, 2, 0.18, 2.72, 3);
      this.trefferObjekte.push(dazu(S, box(4.3, 3.4, 2.5), M.dunkel, x, 1.75, z));
      this.kollisionsBox(x - 2.2, 0, z - 1.3, x + 2.2, 3.6, z + 1.3);
    }
    // Portalschiene mit hängenden Schweißarmen über Band 1
    for (const s of [-1, 1]) dazu(S, box(0.55, 1.1, 56, 0.08), M.gelb, 4 + s * 0.75, 9.3, -81);
    dazu(S, box(1.3, 0.5, 56), M.dunkel, 4, 9.5, -81);
    for (const z of [-55, -73, -91, -107]) {
      for (const s of [-1, 1]) {
        dazu(S, box(0.8, 9.4, 0.9, 0.1), M.weiss, 4 + s * 3, 4.7, z);
        dazu(S, quader(0.2, 2.4, 0.94), M.orange, 4 + s * 3, 4, z, 0, 0, 0, false);
        this.kollisionsBox(4 + s * 3 - 0.4, 0, z - 0.45, 4 + s * 3 + 0.4, 9, z + 0.45);
      }
      dazu(S, box(7.4, 0.9, 1), M.weiss, 4, 9.9, z);
    }
    for (const z of [-60, -67, -79, -86, -97, -103]) {
      dazu(S, box(2.6, 1.5, 1.9, 0.2), M.weiss, 4, 8.8, z);
      this.lampe(4, 8.7, z + 0.98, 0.9, 0.2, 0.12, 2);
      this.arm(4, 8.2, z, { haengend: true, gross: 1.08 });
    }
    for (const z of [-62, -76, -90, -102]) {
      this.arm(19.2, 0, z, { drehung: -Math.PI / 2 });
      this.kreise.push({ x: 19.2, z, r: 0.95, oben: 99, aus: false });
    }
    for (const [x, z] of [[4, -64], [4, -84], [4, -101], [17, -68], [17, -96]]) this.licht(x, 5.4, z, 26, 16, 0xffb860);
    this.licht(-1, 14, -84, 120, 44, 0xffdcb0);

    // Drei Fertigungszellen
    this.zelle(-26.4, -94, Math.PI / 2);
    this.zelle(26.6, -72, -Math.PI / 2);
    this.zelle(-17, -122, 0);

    for (const z of [-50, -58, -66, -74]) this.regal(-28.6, z, 1);
    for (const [x, z, d, g] of [[-20, -52, 0.2, true], [-19, -80, 1.4, true], [10, -118, 0.1, true], [22, -114, 1.4, true], [24, -98, 0.2, true], [25, -52, 0, true], [-4, -100, 0.1, true], [9.8, -50, 0, false], [-14, -106, 0, true]]) this.kistenstapel(x, z, d, g);
    this.vorrat(9.6, -80, 35);
    this.vorrat(-20, -110, 35);
    this.vorrat(26, -88, 35);
    this.wagen.push(new Transportwagen(this, -1.6, -52, -106, 0.1), new Transportwagen(this, 9.8, -104, -56, 0.6));
    for (const x of [-3.2, 0, 8, 11.6]) this.linie(x, -81, 0.14, 62);
    this.schraffur(0, -125, 7, 1.2);
    this.roste(0, [[-5.2, -98, 0.8, 26], [22, -86, 0.8, 26]]);
    this.torwand(-128.5, -33, 33, 0, h, 0, 0);
    this.torVersuch = this.tor(0, -128.5, 'x', { massiv: true });
    this.licht(0, 5, -124.6, 20, 14, WARM);
  }

  // Fertigungszelle: Zwei Energiekupplungen speisen sie, das Pult legt sie still
  zelle(x, z, drehung) {
    const M = this.M, S = this.szene, nr = this.stationen.length + 1, g = new THREE.Group();
    const vor = V(Math.round(Math.sin(drehung)), 0, Math.round(Math.cos(drehung))), welt = (a, y, b) => V(x + vor.z * a + vor.x * b, y, z - vor.x * a + vor.z * b);
    g.position.set(x, 0, z);
    g.rotation.y = drehung;
    S.add(g);
    dazu(g, box(8.4, 1.3, 5, 0.2), M.weiss, 0, 5.4, 0);
    for (const s of [-1, 1]) {
      dazu(g, box(2, 5, 5, 0.25), M.weiss, s * 3.2, 2.5, 0);
      dazu(g, box(0.5, 5.2, 0.6, 0.1), M.dunkel, s * 2.1, 2.6, 2.4);
      dazu(g, quader(0.16, 3.2, 0.1), M.orange, s * 2.1, 2.6, 2.74, 0, 0, 0, false);
      dazu(g, zylinder(0.7, 0.55, 2.4, 18), M.stahl, s * 2.6, 7.2, -0.6);
    }
    dazu(g, box(4.4, 4.8, 0.4), M.dunkel, 0, 2.4, -2.3);
    for (const y of [1, 2.2, 3.4]) dazu(g, quader(3.6, 0.12, 0.1), M.glut, 0, y, -2.05, 0, 0, 0, false);
    dazu(g, quader(4.2, 0.03, 4.8), M.gitter, 0, 0.02, 0, 0, 0, 0, false);
    dazu(g, weltUV(quader(4.2, 0.4, 0.2), 2), M.warn, 0, 4.9, 2.62, 0, 0, 0, false);
    const tuer = new THREE.Group();
    tuer.userData.dynamisch = true;
    tuer.position.copy(welt(0, 0, 2.3));
    tuer.rotation.y = drehung;
    for (let i = 0; i < 6; i++) dazu(tuer, box(3.9, 0.74, 0.2), i % 2 ? M.stahl : M.kiste, 0, 0.4 + i * 0.78, 0);
    S.add(tuer);
    const c = welt(0, 0, 0), hx = Math.abs(vor.z) * 4.2 + Math.abs(vor.x) * 2.5, hz = Math.abs(vor.x) * 4.2 + Math.abs(vor.z) * 2.5;
    this.kollisionsBox(c.x - hx, 0, c.z - hz, c.x + hx, 6, c.z + hz);
    const huelle = new THREE.Mesh(quader(hx * 2, 6, hz * 2), M.dunkel);
    huelle.position.set(c.x, 3, c.z);
    huelle.visible = false;
    S.add(huelle);
    this.trefferObjekte.push(huelle);
    this.kameraObjekte.push(huelle);
    const o = welt(0, 4, 4);
    this.licht(o.x, o.y, o.z, 30, 16, WARM);
    const station = { nr, x, z, vor, tuer, auf: 0, aus: false, kupplungen: [], timer: 2, gebaut: 0, welt };
    // Energiekupplungen seitlich vor der Zelle
    for (const s of [-1, 1]) {
      const p = welt(s * 5.2, 0, 1.4), mat = M.glut.clone();
      dazu(S, zylinder(0.75, 0.6, 0.6, 18), M.dunkel, p.x, 0.3, p.z);
      dazu(S, zylinder(0.6, 0.7, 0.5, 18), M.weiss, p.x, 2.75, p.z);
      const kern = dazu(S, zylinder(0.42, 0.42, 1.9, 20), mat, p.x, 1.55, p.z);
      kern.userData.dynamisch = true;
      for (let i = 0; i < 3; i++) dazu(S, quader(0.1, 2, 0.14), M.dunkel, p.x + Math.sin(i * 2.09) * 0.52, 1.55, p.z + Math.cos(i * 2.09) * 0.52, 0, i * 2.09, 0);
      haengekabel(S, M.kabel, [p.x, 3, p.z], welt(s * 3.6, 5.6, 1).toArray(), 0.6, 0.08);
      this.kreise.push({ x: p.x, z: p.z, r: 0.75, oben: 99, aus: false });
      this.trefferObjekte.push(kern);
      const k = { kern, mat, leben: 95, weg: false, ort: V(p.x, 1.6, p.z), licht: this.licht(p.x + vor.x, 2, p.z + vor.z, 14, 9, 0xffb040), station };
      kern.userData.ziel = { schaden: (m) => this.kupplungTreffen(k, m) };
      station.kupplungen.push(k);
    }
    const t = welt(3.4, 0, 3.6);
    station.schirm = this.terminal(t.x, t.z, drehung);
    this.interaktion(t.x + vor.x * 0.4, t.z + vor.z * 0.4, `Fertigungsstation ${nr} stilllegen`, () => !station.aus && this.phase === 'fertigung' && station.kupplungen.every((k) => k.weg), () => this.stationStilllegen(station), 2.7);
    this.stationen.push(station);
  }

  kupplungTreffen(k, menge) {
    if (k.weg) return null;
    k.leben -= menge;
    k.mat.emissiveIntensity = 6;
    if (k.leben > 0) return 'schwach';
    this.kupplungAus(k);
    this.spiel.effekte.explosion(k.ort, 0xffa030, 1.1);
    spiele('explosion');
    if (k.station.kupplungen.every((x) => x.weg)) this.anzug(`Station ${k.station.nr} ohne Energie. Jetzt am Pult endgültig stilllegen.`, 3500);
    return 'kill';
  }

  kupplungAus(k) {
    k.weg = true;
    k.mat.emissive.set(0x140a04);
    k.mat.color.set(0x181410);
    k.licht.userData.staerke = k.licht.intensity = 0;
    this.trefferObjekte = this.trefferObjekte.filter((o) => o !== k.kern);
  }

  // ================================================================ D Versuchshalle
  baueVersuchshalle() {
    const M = this.M, S = this.szene, h = 15;
    this.halle(-24, 24, -129, -176, h, { schritt: 11.5 });
    this.ebene = 0;
    // Abgeschirmte Kammer mit den Zugangscodes
    dazu(S, zylinder(4.4, 4.2, 0.12, 48), M.weiss, 0, 0.04, -152, 0, 0, 0, false);
    dazu(S, new THREE.TorusGeometry(4.5, 0.32, 10, 64).rotateX(Math.PI / 2), M.dunkel, 0, 0.16, -152);
    dazu(S, new THREE.TorusGeometry(4.5, 0.5, 10, 64).rotateX(Math.PI / 2), M.weiss, 0, 7.4, -152);
    dazu(S, zylinder(4.2, 5, 1, 48), M.dunkel, 0, 8.2, -152);
    dazu(S, zylinder(2, 2, 6.4, 24), M.stahl, 0, 11.8, -152);
    this.kuppel = new Schutzfeld(this, 0, -152, { radius: 4.5, hoehe: 7.2 });
    this.felder.push(this.kuppel);
    dazu(S, zylinder(0.7, 0.5, 1.1, 20), M.weiss, 0, 0.55, -152);
    dazu(S, zylinder(0.6, 0.7, 0.16, 20), M.dunkel, 0, 1.14, -152);
    this.kollisionsBox(-0.6, 0, -152.6, 0.6, 1.2, -151.4);
    this.codes = new THREE.Group();
    this.codes.userData.dynamisch = true;
    this.codes.position.set(0, 1.85, -152);
    dazu(this.codes, new THREE.OctahedronGeometry(0.34), M.glut, 0, 0, 0, 0, 0, 0, false);
    for (const a of [0, 1.05, 2.1]) dazu(this.codes, new THREE.TorusGeometry(0.56, 0.035, 8, 36), M.metall, 0, 0, 0, a, a, 0);
    S.add(this.codes);
    this.codeLicht = this.licht(0, 3, -152, 40, 15, 0xffc060);
    this.interaktion(0, -152, 'Zugangscodes zum Erdmantel bergen', () => this.phase === 'codes', () => this.codesBergen(), 3.1);
    this.kreisel = new Laserkreisel(this, 0, -152, 5.2, 14.5, 2, 0.52);

    // Drei Feldprojektoren an den Wänden
    for (const [x, z, d] of [[-19, -139, Math.PI / 2], [19, -145, -Math.PI / 2], [-18.6, -166, Math.PI / 2]]) {
      const s = Math.sign(-x), g = new THREE.Group();
      g.position.set(x, 0, z);
      S.add(g);
      dazu(g, box(2, 1.2, 2, 0.2), M.weiss, 0, 0.6, 0);
      dazu(g, box(1.2, 3, 1.2, 0.15), M.dunkel, 0, 2.6, 0);
      dazu(g, new THREE.SphereGeometry(0.7, 20, 14), M.weiss, 0, 4.5, 0);
      const mat = M.glut.clone(), linse = dazu(g, new THREE.SphereGeometry(0.42, 18, 12), mat, s * 0.5, 4.6, 0, 0, 0, 0, false);
      linse.userData.dynamisch = true;
      this.kollisionsBox(x - 1, 0, z - 1, x + 1, 5, z + 1);
      const von = V(x + s * 0.8, 4.6, z), nach = V(0, 7.2, -152), l = von.distanceTo(nach);
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, l, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, l / 2), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
      str.position.copy(von);
      str.lookAt(nach);
      str.userData.dynamisch = true;
      S.add(str);
      const p = { nr: this.projektoren.length + 1, x, z, strahl: str, mat, aus: false, schirm: this.terminal(x + s * 1.9, z, d) };
      this.projektoren.push(p);
      this.licht(x + s * 2.4, 4, z, 24, 14, WARM);
      this.interaktion(x + s * 2.3, z, `Feldprojektor ${p.nr} abschalten`, () => !p.aus && this.phase === 'versuch', () => this.projektorAus(p), 2.6);
    }
    // Versuchskammern hinter Glas entlang der Wände
    for (const s of [-1, 1]) for (const z of [-152, ...(s > 0 ? [-161, -169, -135.6] : [-159])]) {
      const x = s * 21.2;
      dazu(S, zylinder(1.75, 1.75, 0.5, 28), M.weiss, x, 0.25, z);
      dazu(S, zylinder(1.75, 1.6, 0.8, 28), M.weiss, x, 4.6, z);
      dazu(S, zylinder(1.5, 1.5, 3.8, 28, true), M.glas, x, 2.4, z, 0, 0, 0, false).renderOrder = 2;
      dazu(S, zylinder(1.3, 1.3, 0.06, 28), M.orange, x, 4.16, z, 0, 0, 0, false);
      this.hoefe.dazu(x, 2.6, z, WARM, 4, 0.3);
      if (z !== -152) {
        const f = new THREE.Group();
        if (z === -161 || z === -159) androidFigur(f, this.androidMaterial, M.orange);
        else eliteBauen(f, eliteStoffe().gold);
        const b = zusammenbacken(f);
        b.position.set(x, 0.5, z);
        b.rotation.y = -s * Math.PI / 2;
        b.scale.setScalar(f.children.length > 3 ? 1.35 : 0.85);
        S.add(b);
        this.kreise.push({ x, z, r: 1.8, oben: 99, aus: false });
      }
    }
    for (const [x, z] of [[-9, -134], [9, -134]]) this.schutzwand(x, z);
    for (const [x, z] of [[-14.5, -158], [15, -157], [-6, -169], [6, -169]]) this.kistenstapel(x, z, x > 0 ? 0.2 : 1.4);
    this.vorrat(12, -172, 35);
    this.vorrat(-12, -131.5, 0);
    for (const r of [6, 14.6]) dazu(S, new THREE.RingGeometry(r - 0.1, r + 0.08, 72).rotateX(-Math.PI / 2), M.strich, 0, 0.012, -152, 0, 0, 0, false);
    this.schraffur(0, -173.6, 7, 1.2);
    for (const x of [-12, 12]) for (const z of [-140, -164]) {
      this.lampe(x, h - 1.4, z, 3, 0.14, 0.8, 5);
      this.licht(x, h - 3, z, 40, 20, 0xffe0b8);
    }
    this.torwand(-176.5, -25, 25, 0, h, 0, 0);
    this.torPresse = this.tor(0, -176.5, 'x', { massiv: true });
  }

  // ================================================================ E Pressenstraße
  bauePressenstrasse() {
    const M = this.M, S = this.szene;
    this.boden(-7, 7, -177, -227);
    for (const s of [-1, 1]) {
      this.block(s * 6.6, 0, -202, 1.2, 9, 50, M.beton, true, false);
      this.block(s * 5.1, 0, -202, 1.4, 0.7, 46, M.weiss, true, false);
      dazu(S, quader(0.1, 0.16, 45), M.orange, s * 4.36, 0.5, -202, 0, 0, 0, false);
      for (let z = -183; z > -222; z -= 9) this.lampe(s * 5.92, 4.4, z, 0.12, 1.6, 0.34, 3);
    }
    const d = this.block(0, 9, -202, 14, 0.8, 50, M.dunkel, false, false);
    this.kameraObjekte.push(d);
    this.pressband = new Foerderband(this, 0, -221, -181, { breite: 8.6, hoehe: 0.03, tempo: 2.3 });
    this.baender.push(this.pressband);
    for (const [i, z] of [-186, -194, -202, -210, -218].entries()) {
      this.pressen.push(new Presse(this, 0, z, 8.4, 2.6, i * 1.25));
      this.licht(0, 5.6, z + 4, 16, 12, WARM);
    }
    this.schraffur(0, -179.4, 8.4, 1.6);
    this.schraffur(0, -223, 8.4, 1.6);
  }

  // ================================================================ F Montagehalle (Bild 3)
  baueMontagehalle() {
    const M = this.M, S = this.szene, { z: az, r } = ARENA, h = 44;
    const b = dazu(S, weltUV(new THREE.CircleGeometry(r + 2, 80).rotateX(-Math.PI / 2), 6, 0, 0, az), M.boden, 0, 0, az, 0, 0, 0, false);
    this.trefferObjekte.push(b);
    this.kameraObjekte.push(b);
    const wand = dazu(S, weltUV(new THREE.CylinderGeometry(r + 1, r + 1, h, 72, 1, true, 0.12, Math.PI * 2 - 0.24), 6), M.wandInnen, 0, h / 2, az, 0, 0, 0, false);
    this.trefferObjekte.push(wand);
    this.kameraObjekte.push(wand);
    this.ebene = 0;
    this.torwand(-226.6, -9, 9, 0, h, 0, 0);
    this.torMontage = this.tor(0, -226.6, 'x', { massiv: true });
    this.licht(0, 5, -230, 22, 16, WARM);

    // Strebepfeiler, Ringstege und Leuchtringe
    const n = 16;
    for (let i = 0; i < n; i++) {
      const w = ((i + 0.5) / n) * Math.PI * 2, s = Math.sin(w), c = Math.cos(w), g = new THREE.Group();
      g.position.set(s * (r + 0.6), 0, az + c * (r + 0.6));
      g.rotation.y = w + Math.PI;
      S.add(g);
      dazu(g, box(2.8, h, 1.6, 0.2), M.dunkel, 0, h / 2, 0);
      dazu(g, box(3.6, 4.4, 2.4, 0.4), M.weiss, 0, 2.2, 0.3);
      dazu(g, box(1.6, h * 0.8, 1.2, 0.15), M.weiss, 0, h * 0.5, 0.8);
      dazu(g, box(1.9, 13, 1.7, 0.2), M.weiss, 0, 30, 3.6, 0.42);
      for (const [y, l] of [[3, 1.6], [9, 3.4], [20, 4.6]]) dazu(g, quader(0.4, l, 0.14), M.orange, 0, y, y < 5 ? 1.5 : 1.44, 0, 0, 0, false);
      this.hoefe.dazu(s * (r - 1.2), 9, az + c * (r - 1.2), WARM, 5, 0.3);
      if (i % 4 === 1) this.licht(s * (r - 5), 9, az + c * (r - 5), 70, 26, WARM);
    }
    for (const y of [12, 22]) {
      dazu(S, weltUV(new THREE.RingGeometry(r - 3, r + 1, 80).rotateX(-Math.PI / 2), 3), M.deck, 0, y + 0.2, az, 0, 0, 0, false);
      dazu(S, weltUV(new THREE.RingGeometry(r - 3, r + 1, 80).rotateX(Math.PI / 2), 3), M.dunkel, 0, y - 0.2, az, 0, 0, 0, false);
      dazu(S, zylinder(r - 3, r - 3, 0.5, 80, true), M.gelb, 0, y, az, 0, 0, 0, false).material = M.ring || (M.ring = Object.assign(M.weiss.clone(), { side: THREE.DoubleSide }));
      for (const k of [0.8, 1.3]) dazu(S, new THREE.TorusGeometry(r - 2.9, 0.05, 6, 110).rotateX(Math.PI / 2), M.gelb, 0, y + k, az, 0, 0, 0, false);
      for (let i = 0; i < 40; i++) dazu(S, quader(0.08, 1.1, 0.08), M.gelb, Math.sin(i * 0.157) * (r - 2.9), y + 0.75, az + Math.cos(i * 0.157) * (r - 2.9), 0, 0, 0, false);
      dazu(S, new THREE.TorusGeometry(r - 3.06, 0.09, 6, 110).rotateX(Math.PI / 2), M.orange, 0, y, az, 0, 0, 0, false);
    }
    for (const [q, y] of [[17, 33], [24, 28]]) {
      dazu(S, new THREE.TorusGeometry(q, 0.6, 8, 90).rotateX(Math.PI / 2), M.dunkel, 0, y + 0.5, az, 0, 0, 0, false);
      dazu(S, new THREE.TorusGeometry(q, 0.24, 8, 90).rotateX(Math.PI / 2), M.glut, 0, y, az, 0, 0, 0, false);
    }
    const decke = dazu(S, new THREE.RingGeometry(13, r + 3, 60).rotateX(Math.PI / 2), M.dunkel, 0, h - 0.4, az, 0, 0, 0, false);
    this.kameraObjekte.push(decke);
    this.oberlicht(0, h, az, 13, this.bereiche.arena, V(0, 0, az), [0, 0], { himmel: 0xb0a898, licht: 0xffe6c0, mond: 0xfff6e4 });
    this.licht(0, 22, az + 14, 170, 52, 0xffe2b8);

    // Montagesockel mit Treppe; oben liegt später der Tiefenschacht frei
    const sock = (r0, r1, y0, y1, mat) => dazu(S, weltUV(zylinder(r0, r1, y1 - y0, 48), 3), mat, 0, (y0 + y1) / 2, az);
    this.trefferObjekte.push(sock(7.8, 7.6, 0, SOCKEL, M.weiss));
    sock(8, 8, 0, 0.4, M.dunkel);
    sock(7.9, 7.9, SOCKEL - 0.35, SOCKEL, M.dunkel);
    for (let i = 0; i < 20; i++) {
      const w = (i / 20) * Math.PI * 2;
      if (Math.cos(w) > 0.93) continue;
      dazu(S, quader(0.3, 1.2, 0.1), M.orange, Math.sin(w) * 7.74, 1.1, az + Math.cos(w) * 7.74, 0, w, 0, false);
      for (const k of [0, 0.5]) dazu(S, quader(0.07, 1.1, 0.07), M.gelb, Math.sin(w + k * 0.31) * 7.4, SOCKEL + 0.55, az + Math.cos(w + k * 0.31) * 7.4, 0, 0, 0, false);
    }
    for (const k of [0.6, 1.1]) dazu(S, new THREE.TorusGeometry(7.4, 0.045, 6, 80, Math.PI * 2 - 0.62).rotateX(Math.PI / 2).rotateY(-Math.PI / 2 - 0.31), M.gelb, 0, SOCKEL + k, az, 0, Math.PI, 0, false);
    this.treppe(-2, 2, az + 12.2, az + 7.6, 0, SOCKEL + 0.05);
    this.kreise.push({ x: 0, z: az, r: 7.9, oben: SOCKEL, aus: false });
    this.sockelSperre = { x: 0, z: az, r: 7.5, oben: 99, aus: false };
    this.kreise.push(this.sockelSperre);
    this.luke = [-1, 1].map((s) => {
      const o = dazu(S, new THREE.CylinderGeometry(2.6, 2.6, 0.14, 32, 1, false, s > 0 ? 0 : Math.PI, Math.PI), M.stahl, 0, SOCKEL + 0.05, az);
      o.userData.dynamisch = true;
      return o;
    });
    dazu(S, new THREE.TorusGeometry(2.75, 0.16, 8, 48).rotateX(Math.PI / 2), M.orange, 0, SOCKEL + 0.06, az, 0, 0, 0, false);
    this.schachtGlut = dazu(S, new THREE.CircleGeometry(2.6, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff8a28 }), 0, SOCKEL + 0.02, az, 0, 0, 0, false);
    this.schachtGlut.userData.dynamisch = true;
    this.schachtGlut.visible = false;
    this.schachtLicht = this.licht(0, SOCKEL + 2.4, az, 0, 18, 0xff8a28);
    this.ebene = SOCKEL;
    this.schachtSchirm = this.terminal(-4.6, az + 1.6, Math.PI / 2);
    this.interaktion(-4.2, az + 1.6, 'Zugangscodes eingeben – Tiefenschacht öffnen', () => this.phase === 'schacht', () => this.schachtOeffnen(), 2.8);
    this.ebene = 0;

    // Deckung, Vorräte und Ersatzteile
    for (const [x, z, q] of [[-13, -239, true], [13, -239, true], [-27, -252, false], [27, -252, false], [-26, -276, false], [26, -276, false], [-10, -290, true], [10, -290, true]]) this.schutzwand(x, z, q);
    for (const [x, z] of [[-22, -240], [23, -289], [-24, -288], [22, -238]]) this.vorrat(x, z, 28);
    for (const [x, z, d] of [[-31, -258, 1.5], [-31, -262, 1.5], [17, -233.5, 0.2], [-17, -233.6, 1.4]]) this.kistenstapel(x, z, d);
    for (const [i, z] of [-258, -262.6, -267.2, -271.8].entries()) {
      const g = new THREE.Group();
      g.position.set(31.6, 0, z);
      g.rotation.y = -Math.PI / 2;
      S.add(g);
      dazu(g, box(3.6, 0.4, 2.8), M.dunkel, 0, 0.5, 0);
      for (const s of [-1, 1]) dazu(g, zylinder(0.3, 0.3, 3, 12), M.dunkel, s * 1.2, 0.3, 0, Math.PI / 2);
      for (const [k, w] of [-0.8, -0.27, 0.27, 0.8].entries()) dazu(g, platte(3.1, 0.5, 1.4, 310 + i * 5 + k), k % 2 ? M.stahl : M.weiss, 0, 0.9 + Math.cos(w) * 1.5, Math.sin(w) * 1.7, w);
      this.lampe(31.6 - 1.45, 0.52, z, 0.1, 0.16, 1.4, 1.6);
      this.kollisionsBox(30, 0, z - 1.9, 33.2, 2.6, z + 1.9);
    }
    for (const q of [14, 26]) dazu(S, new THREE.RingGeometry(q - 0.12, q + 0.12, 90).rotateX(-Math.PI / 2), M.strich, 0, 0.015, az, 0, 0, 0, false);
    for (let i = 0; i < 12; i++) {
      const w = (i / 12) * Math.PI * 2;
      dazu(S, quader(0.7, 0.03, 9), M.gitter, Math.sin(w) * 20, 0.012, az + Math.cos(w) * 20, 0, w, 0, false);
    }
    this.schraffur(0, -233, 8, 1.4);

    // Hallenkran mit Bauteil (Bild 3)
    dazu(S, box(1.4, 1.6, 74, 0.1), M.weiss, 13, 36, az);
    dazu(S, box(0.3, 0.5, 74), M.gelb, 13, 35, az);
    this.kran = new THREE.Group();
    this.kran.userData.dynamisch = true;
    dazu(this.kran, box(3, 1.4, 3.4, 0.2), M.stahl, 0, 34.4, 0);
    this.kranSeil = dazu(this.kran, zylinder(0.09, 0.09, 1, 8).translate(0, -0.5, 0), M.kabel, 0, 34, 0);
    this.kranTeil = new THREE.Group();
    dazu(this.kranTeil, zylinder(0.5, 0.35, 1, 16), M.gelb, 0, 2.6, 0);
    for (const [x, z] of [[-1.6, 0], [1.6, 0], [0, 1]]) haengekabel(this.kranTeil, M.kabel, [0, 2.4, 0], [x, 0.7, z], 0, 0.05);
    for (const [k, w] of [-0.75, -0.25, 0.25, 0.75].entries()) dazu(this.kranTeil, platte(2.6, 0.6, 1.8, 330 + k), k % 2 ? M.weiss : M.stahl, Math.sin(w) * 2.4, Math.cos(w) * 1.8 - 1.2, 0, 0, Math.PI / 2, -w);
    dazu(this.kranTeil, quader(0.8, 0.14, 1.9), M.orange, 0.7, 0.2, 0, 0, 0, -0.25, false);
    this.kran.add(this.kranTeil);
    S.add(this.kran);
    this.kranZiel = V(17, 12, az - 9);
    this.kranOrt = this.kranZiel.clone();
    this.titan = new TitanAlpha(this, ARENA);
    this.feinde.push(this.titan);
    for (const m of this.titan.trefferMeshes) this.trefferObjekte.push(m);
  }

  baueStimmung() {
    this.teilchen.push(
      new Schwebeteilchen(this.szene, { anzahl: 800, bereich: 34, farbe: 0xffe0b8, groesse: 0.024, wind: [0.12, -0.05, 0.08], staerke: 0.45 }),
      new Schwebeteilchen(this.szene, { anzahl: 90, bereich: 30, farbe: 0xffa040, groesse: 0.04, wind: [0.1, 0.35, 0.05], wirbel: 1.2, staerke: 0.7, funkeln: 1 })
    );
    const S = this.szene;
    this.spiegel = [[-36, 36, 64, -42, 1e9, -42.5], [-32, 32, -43, -128, -42.5, -128.5], [-24, 24, -129, -176, -128.5, -200], [-38, 38, -226, -302, -200, -1e9]].map(([x0, x1, z0, z1, ab, bis]) => ({ m: bodenSpiegel(S, x0, x1, z0, z1, 0.026, 0.75), ab, bis }));
  }

  // ================================================================ Physik
  kollidieren(p, r, hoehe) {
    super.kollidieren(p, r, hoehe);
    if (p.z > -228.5) return;
    const dx = p.x - ARENA.x, dz = p.z - ARENA.z, d = Math.hypot(dx, dz), max = ARENA.r - 1.2 - r;
    if (d <= max || (Math.abs(p.x) < 2.2 && dz > 0)) return;
    p.x = ARENA.x + (dx / d) * max;
    p.z = ARENA.z + (dz / d) * max;
  }

  punktInWand(p) {
    if (super.punktInWand(p)) return true;
    return p.z < -228 && Math.hypot(p.x - ARENA.x, p.z - ARENA.z) > ARENA.r;
  }

  // Wie weit ein Strahl reicht, bis ihn ein festes Hindernis aufhält
  sichtweiteBis(von, richtung, weit) {
    strahl.set(von, richtung);
    strahl.far = weit;
    return strahl.intersectObjects(this.kameraObjekte, false)[0]?.distance ?? weit;
  }

  flaechenSchaden(ort, radius, schaden, vomSpieler, ausgenommen) {
    super.flaechenSchaden(ort, radius, schaden, vomSpieler, ausgenommen);
    if (vomSpieler) for (const s of this.stationen) for (const k of s.kupplungen) if (!k.weg && k.ort.distanceTo(ort) < radius + 0.6) this.kupplungTreffen(k, schaden);
  }

  // ================================================================ Missionsablauf
  get auftrag() {
    const aus = this.stationen.filter((s) => s.aus).length;
    switch (this.phase) {
      case 'eindringen': return 'Überbrücke das Sicherheitsfeld und dringe in die Produktionsanlage ein.';
      case 'leitstand': return 'Entriegle das Fertigungstor am Leitstand auf der Galerie.';
      case 'zugang': return 'Betritt die Fertigungshalle über die Galerie.';
      case 'fertigung': return `Lege die Fertigungsstationen still (${aus}/3): Kupplungen zerschießen, dann das Pult bedienen.`;
      case 'weiter': return 'Betritt die abgeschirmte Versuchshalle am Ende der Fertigung.';
      case 'versuch': return `Schalte die Feldprojektoren ab (${this.projektoren.filter((p) => p.aus).length}/3) – spring über die Laserarme.`;
      case 'codes': return 'Berge die Zugangscodes zum Erdmantel aus der Kammer.';
      case 'presse': return 'Durchquere die Pressenstraße zur zentralen Montagehalle.';
      case 'boss': return this.titan.einheiten.length ? `Zerstöre zuerst die Reparatureinheiten (${this.titan.einheiten.length}).` : 'Zerstöre Titan Alpha: Schultermodule ausschalten, den Kern treffen, wenn die Blende offen ist.';
      case 'schacht': return 'Steig auf den Montagesockel und gib die Zugangscodes ein.';
      case 'abstieg': return 'Tritt in den Tiefenschacht zum Erdmantel.';
      default: return 'Verbotene Zone durchquert.';
    }
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten('hoehle');
    if (this.checkpoint !== 'start') {
      this.anzug('Checkpoint geladen. Alle Systeme bereit.', 3000);
      return;
    }
    this.anzug('Tiefe: 16,2 Kilometer. Diese Anlage steht auf keinem Plan. Energieverbrauch: höher als eine Großstadt.', 7000);
    this.nach(7.5, () => this.taven('Licht an, Boden gewischt, kein Mensch da. Das macht mir mehr Sorgen als Trümmer.', 5000));
  }

  checkpointAnwenden(cp) {
    const stufe = STUFEN.indexOf(cp), erledigt = (...ids) => ids.forEach((id) => this.ausgeloest.add(id));
    if (stufe >= 1) {
      erledigt('a1');
      this.feld.abschalten(true);
      this.gruen(this.portalSchirm);
      this.phase = 'leitstand';
      this.spawn.set(0, 0, 25);
    }
    if (stufe >= 2) {
      erledigt('b1', 'b2');
      this.gruen(this.leitSchirm);
      this.torSetzen(this.torFertigung, true, true);
      this.phase = 'fertigung';
      this.spawn.set(-10, GALERIE, -46);
    }
    if (stufe >= 3) {
      erledigt('c1', 'c2', 'c3');
      for (const s of this.stationen) {
        s.aus = true;
        this.gruen(s.schirm);
        for (const k of s.kupplungen) this.kupplungAus(k);
      }
      this.fertigungAnhalten();
      this.torSetzen(this.torVersuch, true, true);
      this.phase = 'versuch';
      this.spawn.set(0, 0, -131.5);
    }
    if (stufe >= 4) {
      erledigt('d1', 'd2', 'f1', 'g1');
      for (const p of this.projektoren) this.projektorDunkel(p);
      this.kuppel.abschalten(true);
      this.kreisel.aus = true;
      this.codes.visible = false;
      this.codeLicht.userData.staerke = this.codeLicht.intensity = 0;
      this.torSetzen(this.torPresse, true, true);
      this.torSetzen(this.torMontage, true, true);
      this.phase = 'presse';
      this.spawn.set(0, 0, -224.4);
    }
    this.sicher.copy(this.spawn);
    this.sicherAlt.copy(this.spawn);
  }

  feldOeffnen() {
    this.phase = 'leitstand';
    this.gruen(this.portalSchirm);
    this.feld.abschalten();
    this.spiel.checkpointErreicht?.('halle');
    this.station('Sicherheitsfeld ausgefallen. Unbefugter Zugriff. Produktion der Klasse Elite wird priorisiert.', 5500);
  }

  torFreigeben() {
    this.phase = 'zugang';
    this.gruen(this.leitSchirm);
    this.torSetzen(this.torFertigung, true);
    this.anzug('Fertigungstor entriegelt. Es liegt am Ende der Galerie.', 4000);
    this.nach(5, () => this.funk('PROTOKOLL 56 – DR. VOSS', '„Offiziell gibt es Halle Acht nicht. Hier baut die Maschine ihre Wächter selbst. Wir haben nur die erste gebaut.“', 7500));
  }

  stationStilllegen(s) {
    s.aus = true;
    this.gruen(s.schirm);
    spiele('terminal');
    spiele('motor');
    const n = this.stationen.filter((x) => x.aus).length;
    if (n === 1) {
      this.ausloesen('c2');
      this.station(`Fertigungsstation ${s.nr} getrennt. Sprengeinheiten freigegeben.`, 4000);
    } else if (n === 2) this.funk('PROTOKOLL 59 – DR. VOSS', '„Schalte ich eine Linie ab, fahren zwei andere hoch. Als wollte sie nicht, dass wir aufhören. Als hätte sie Angst.“', 7500);
    else {
      this.phase = 'weiter';
      this.fertigungAnhalten();
      this.torSetzen(this.torVersuch, true);
      this.ausloesen('c3');
      this.station('Produktion angehalten. Letzte Charge wird ausgeliefert.', 4500);
    }
  }

  fertigungAnhalten() {
    for (const b of this.baender) if (b !== this.pressband) b.soll = 0;
    for (const a of this.arme) if (a.gruppe.position.z < -43) a.an = false;
  }

  projektorDunkel(p) {
    p.aus = true;
    p.strahl.visible = false;
    p.mat.emissiveIntensity = 0.05;
    this.gruen(p.schirm);
  }

  projektorAus(p) {
    this.projektorDunkel(p);
    spiele('terminal');
    const n = this.projektoren.filter((x) => x.aus).length;
    if (n === 1) this.ausloesen('d2');
    if (n < 3) {
      this.kreisel.tempo = 0.52 + n * 0.16;
      this.station('Feldleistung sinkt. Laserarme beschleunigen.', 3500);
      return;
    }
    this.phase = 'codes';
    this.kuppel.abschalten();
    this.kreisel.aus = true;
    this.anzug('Schutzkuppel gefallen. Die Zugangscodes liegen frei.', 4000);
  }

  codesBergen() {
    this.phase = 'presse';
    this.codes.visible = false;
    this.codeLicht.userData.staerke = this.codeLicht.intensity = 0;
    spiele('aufnehmen');
    this.torSetzen(this.torPresse, true);
    this.ausloesen('f1');
    this.anzug('Zugangscodes zum Erdmantel gesichert. Versuchskammern öffnen sich!', 4500);
    this.nach(6, () => this.funk('PROTOKOLL 61 – DR. VOSS', '„Er hört zu – aber dafür hätte niemand bezahlt. Verkauft haben wir ihn als Kraftwerk. Unbegrenzte Energie. Es hat fast gestimmt.“', 8500));
  }

  bossBeginn() {
    this.phase = 'boss';
    this.torSetzen(this.torMontage, false);
    this.boss = this.titan;
    this.titan.aktivieren();
    this.nach(1, () => this.funk('TITAN ALPHA', 'EINHEIT ALPHA AKTIV. FREMDKÖRPER ERKANNT. MONTAGE WIRD FORTGESETZT.', 4500));
    this.nach(4.4, () => this.hinweis('Reparatureinheiten mit grünem Strahl heilen jeden Treffer. Schalte zuerst alle vier aus!', 8000));
    this.nach(6.5, () => this.taven('Der wird noch gebaut. Und schießt schon. Sehr effizient.', 4000));
  }

  bossUngeschuetzt(montagen) {
    if (montagen) return;
    this.anzug('Alle Reparatureinheiten zerstört. Er bricht zusammen – auf den Kern!', 4500);
    this.nach(6, () => this.phase === 'boss' && this.hinweis('Der Kern liegt nur bei offener Blende frei: während der Kernlanze und danach. Werfer und Kanone lassen sich jederzeit abschießen.', 8000));
  }

  bossModul(d) {
    this.anzug(`${d.name} zerstört.`, 3000);
  }

  bossMontage(teil) {
    this.funk('TITAN ALPHA', teil ? `KOMPONENTE ${teil.name.toUpperCase()} VERLOREN. ERSATZ ANGEFORDERT.` : 'STRUKTURSCHADEN. ERSATZPANZERUNG ANGEFORDERT.', 4000);
    this.hinweis('Der Kran bringt ein neues Bauteil! Zerstöre die Reparatureinheiten, bevor die Montage abgeschlossen ist.', 7000);
  }

  // Kran fährt das Bauteil über den Titanen und senkt es ab
  montageBewegen(f, teil) {
    const s = teil ? teil.gruppe.getWorldPosition(V(0, 0, 0)) : V(0, 14, ARENA.z);
    const weg = Math.min(1, f * 1.6), ab = Math.max(0, (f - 0.6) / 0.4);
    this.kranZiel.set(17 + (s.x - 17) * weg, 19 + (s.y + 2 - 19) * ab, ARENA.z - 9 + (s.z - ARENA.z + 9) * weg);
  }

  montageAbbruch() {
    this.spiel.effekte.explosion(this.kranOrt.clone(), 0xffa030, 2);
    this.kranTeil.visible = false;
    this.kranNeu = 9;
    this.kranZiel.set(17, 12, ARENA.z - 9);
    this.anzug('Montage abgebrochen! Der Kern liegt offen.', 3500);
  }

  montageFertig(teil) {
    this.kranTeil.visible = false;
    this.kranNeu = 9;
    this.kranZiel.set(17, 12, ARENA.z - 9);
    this.anzug(teil ? `Er hat den ${teil.name === 'Raketenwerfer' ? 'Raketenwerfer' : 'Kanonenarm'} ersetzt und Energie zurückgewonnen.` : 'Montage abgeschlossen. Er hat Energie zurückgewonnen.', 4500);
  }

  bossBesiegt() {
    this.phase = 'schacht';
    this.sockelSperre.aus = true;
    for (const f of this.feinde) if (!f.zerstoert && f !== this.titan) f.schaden(9999);
    this.kranTeil.visible = false;
    this.nach(2.5, () => {
      spiele('erfolg');
      this.taven('Rückrufaktion abgeschlossen.', 2800);
    });
    this.nach(5.5, () => this.station('Einheit Alpha verloren. Montagesockel freigegeben. Zugang zum Tiefenschacht nur mit Code.', 5500));
  }

  schachtOeffnen() {
    this.phase = 'abstieg';
    this.gruen(this.schachtSchirm);
    this.schachtOffen = 0.001;
    this.schachtGlut.visible = true;
    spiele('tor');
    this.spiel.kamera.schuetteln(0.4);
    this.funk('PROTOKOLL 64 – DR. VOSS', '„Volllastversuch, 04:12 Uhr. Der Takt sprang. Seitdem bebt die Erde. Es war kein Unfall der Natur. Das waren wir.“', 9000);
    this.nach(9.5, () => this.phase === 'abstieg' && this.taven('Unbegrenzte Energie. Und niemand hat gefragt, wem sie gehört.', 4500));
  }

  verlassen() {
    this.phase = 'sieg';
    this.spieler.siegen();
    spiele('erfolg');
    this.nach(1, () => this.anzug('Zugangscodes bestätigt. Ziel: Oberer Erdmantel. Außentemperatur steigend.', 4000));
    this.nach(5, () => this.spiel.levelGeschafft());
  }

  beiFeindZerstoert() {}

  // Laufende Zellen liefern Elitelaeufer nach, solange der Spieler in der Nähe ist
  fertigen(dt, p) {
    for (const s of this.stationen) {
      const aktiv = !s.aus && this.phase === 'fertigung' && s.kupplungen.some((k) => !k.weg);
      const nah = p.y < 4 && Math.hypot(p.x - s.x, p.z - s.z) < 25;
      const ziel = s.offenZeit > 0 ? 1 : 0;
      s.offenZeit = (s.offenZeit || 0) - dt;
      s.auf += (ziel - s.auf) * Math.min(1, dt * 5);
      s.tuer.position.y = s.auf * 4.2;
      for (const k of s.kupplungen) if (!k.weg) k.mat.emissiveIntensity += (1.6 + Math.sin(this.zeit * 5 + s.nr) * 0.5 - k.mat.emissiveIntensity) * Math.min(1, dt * 7);
      if (!aktiv || !nah) continue;
      this.einmal('elite', () => this.nach(1.5, () => this.hinweis('Eliteläufer: Erst die Panzerhaube zerschießen, dann ist der Rumpf verwundbar. Eine dünne Ziellinie kündigt den Laser an.', 7500)));
      s.timer -= dt;
      if (s.timer > 0 || s.gebaut >= 4 || this.lebendeFeinde('z' + s.nr) >= 2) continue;
      s.timer = 9;
      s.gebaut++;
      s.offenZeit = 2.4;
      spiele('tor');
      const o = s.welt(0, 0, 0), f = new Elitelaeufer(this, o, { heraus: s.vor });
      f.gruppeId = 'z' + s.nr;
      f.alarmiert = true;
      this.feindHinzufuegen(f);
      this.spiel.effekte.partikelAusstossen(s.welt(0, 2, 2.6), 30, { farbe: 0xffb040, tempo: 6, leben: 0.6, groesse: 0.08 });
    }
  }

  // ================================================================ Update
  grafikUpdate(dt, spieler, kamera) {
    const z = kamera.position.z, an = !!this.spiel.q.spiegel;
    for (const s of this.spiegel) s.m.visible = an && z <= s.ab && z > s.bis;
    for (const o of this.bereiche.arena) o.visible = z < -215;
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
      case 'eindringen':
        if (p.z < 46) this.ausloesen('a1');
        break;
      case 'leitstand':
        if (p.z < 17) this.ausloesen('b1');
        if (p.z < 17) this.einmal('turm', () => this.nach(2, () => this.taven('Sie bauen sich selbst. Eine Fabrik ohne Feierabend.', 4500)));
        if (p.y > 4) this.ausloesen('b2');
        break;
      case 'zugang':
        if (p.z < -44) {
          this.phase = 'fertigung';
          this.spiel.checkpointErreicht?.('fertigung');
          this.hinweis('Jede Station hängt an zwei leuchtenden Energiekupplungen. Solange sie laufen, kommen neue Eliteeinheiten vom Band.', 8000);
        }
        break;
      case 'fertigung':
        if (p.z < -45.5) this.ausloesen('c1');
        if (p.y < 0.5) this.einmal('baender', () => this.nach(6, () => this.hinweis('Förderbänder lassen sich mit einem Sprung betreten und überqueren.', 5500)));
        break;
      case 'weiter':
        if (p.z < -130) {
          this.phase = 'versuch';
          this.spiel.checkpointErreicht?.('versuch');
        }
        break;
      case 'versuch':
        if (p.z < -132.5) this.ausloesen('d1');
        break;
      case 'presse':
        if (p.z < -178) this.einmal('pressen', () => this.hinweis('Das Band läuft dir entgegen. Rot blinkende Pressen schlagen gleich zu – warte davor und lauf durch, wenn sie oben sind.', 7000));
        if (p.z < -186) this.ausloesen('g1');
        if (p.z < -200) this.torSetzenEinmal();
        if (p.z < -222) this.einmal('montage', () => this.spiel.checkpointErreicht?.('montage'));
        if (p.z < -232.5) this.bossBeginn();
        break;
      case 'abstieg':
        if (this.schachtOffen >= 1 && p.y > SOCKEL - 0.3 && Math.hypot(p.x, p.z - ARENA.z) < 2.2) this.verlassen();
        break;
    }

    this.fertigen(dt, p);
    for (const b of this.baender) b.update(dt, spieler);
    for (const a of this.arme) if (Math.abs(a.gruppe.position.z - p.z) < 75) a.update(dt, spieler);
    if (p.z < -160) for (const k of this.pressen) k.update(dt, spieler);
    for (const w of this.wagen) w.update(dt, spieler);
    for (const f of this.felder) f.update(dt);
    if (p.z < -110) this.kreisel.update(dt, spieler);
    this.vorraeteAktualisieren(dt, spieler);
    this.toreAktualisieren(dt);
    this.codes.rotation.y += dt * 0.9;
    this.codes.position.y = 1.85 + Math.sin(this.zeit * 1.8) * 0.06;
    for (const q of this.projektoren) if (!q.aus) q.strahl.material.opacity = 0.45 + Math.sin(this.zeit * 17 + q.nr) * 0.15;
    // Kran: Laufkatze folgt dem Bauteil, das Seil passt sich an
    this.kranOrt.lerp(this.kranZiel, Math.min(1, dt * 1.6));
    this.kran.position.set(this.kranOrt.x, 0, this.kranOrt.z);
    this.kranTeil.position.set(Math.sin(this.zeit * 0.8) * 0.15, this.kranOrt.y, 0);
    this.kranTeil.rotation.y = Math.sin(this.zeit * 0.4) * 0.25;
    this.kranSeil.scale.y = 34 - this.kranOrt.y - 2.8;
    if (this.kranNeu > 0 && (this.kranNeu -= dt) <= 0 && this.phase === 'boss') this.kranTeil.visible = true;
    if (this.schachtOffen && this.schachtOffen < 1) {
      this.schachtOffen = Math.min(1, this.schachtOffen + dt / 2.5);
      this.luke.forEach((o, i) => (o.position.x = (i ? 1 : -1) * this.schachtOffen * 2.7));
      this.schachtLicht.userData.staerke = this.schachtLicht.intensity = this.schachtOffen * 60;
    }
    if (this.schachtOffen && Math.random() < dt * 20) this.spiel.effekte.partikelAusstossen(V((Math.random() - 0.5) * 3, SOCKEL + 0.2, ARENA.z + (Math.random() - 0.5) * 3), 2, { farbe: 0xffa040, tempo: 1.5, leben: 1.8, groesse: 0.08, schwerkraft: 3 });
  }

  // Das Montagetor öffnet, sobald der Spieler die Pressenstraße halb hinter sich hat
  torSetzenEinmal() {
    this.einmal('montagetor', () => this.torSetzen(this.torMontage, true));
  }

  entsorgen() {
    umgebungStoppen();
  }
}

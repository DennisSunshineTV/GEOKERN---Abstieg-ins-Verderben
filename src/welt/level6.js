import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { StationsBasis } from './stationsBasis.js';
import { Abbaumaschine, Geschuetzturm } from './feinde.js';
import { Splitterlaeufer, kristallVerstaerken } from './kristallgegner.js';
import { Kristallwaechter } from './kristallwaechter.js';
import {
  TUERKIS, VIOLETT, kristallMaterial, kristallGruppe, felsinsel, pfadPunkte, felspfadGeo, hoehlenschale, hoehlengang, felsbogen,
  wasserNebel, flussBauen, wasserfall, InstabilerKristall, Resonanzfeld,
} from './kristalle.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import { felsTextur, betonTextur, gitterbodenTextur, paneelTextur, warnstreifenTextur, rissbodenTexturen, zufallsGenerator, mitRelief } from './texturen.js';
import { innenUmgebung, weltUV, lichtkegel, Schwebeteilchen, bodenSpiegel, felsbrocken, tiefenNebel, rauschen3 } from './grafik.js';
import { dazu, haengekabel } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 6 – KRISTALLABGRUND  (Kapitel II – Die vergessene Tiefe)
// Gewaltige Naturhöhle mit Energiekristallen, Fluss und Forschungsplattformen.
//   A  Höhlenmund (y 0) und schmale Felsbrücke
//   B  Außenposten (y −2): Energiemodul 1 öffnet die Hängebrücke
//   C  Forschungsturm (y −2): Kristallsperre zerschießen, Energiemodul 2
//   D  Laternenpfad hinab, instabiles Kristallfeld (y −12)
//   E  Felsbrücke über den Fluss, Radarplattform: Energiemodul 3
//   F  Lichtbrücke und Stollen (y −18) zur tiefsten Forschungskammer:
//      Endboss KRISTALLWÄCHTER
// Checkpoints: start · turm · radar · kammer
// Wer abstürzt, den zieht die Rettungsleine des Anzugs zurück (kostet Energie).
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.06) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const glatt = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const ARENA = { x: -22, z: -186, r: 27, y: -18 };
const WASSER = -27.5;
const WARM = 0xffa860;
const LICHTBRUECKE = { z0: -113.6, z1: -136 };

const flussMitte = (z) => 12 + 14 * Math.sin(z * 0.045 + 0.6);
function talHoehe(x, z) {
  const d = Math.abs(x - flussMitte(z));
  const n = rauschen3(x * 0.09, 2, z * 0.09) * 2.2 + rauschen3(x * 0.3, 5, z * 0.3) * 0.9 + Math.abs(rauschen3(x * 0.8, 8, z * 0.8)) * 0.35;
  return -31 + glatt(5.5, 12, d) * 4.6 + glatt(20, 58, d) * 11 + n * (0.25 + glatt(4, 11, d) * 0.9);
}

export class Level6 extends StationsBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 6 – Kristallabgrund';
    this.phase = 'bruecke';
    this.spawn = V(0, 0, 36);
    this.spawnGier = Math.PI;
    this.zufall = zufallsGenerator(606);
    this.baender = []; // begehbare Felspfade { st, aus }
    this.modulListe = [];
    this.instabil = [];
    this.felder = [];
    this.sperren = [];
    this.halle = []; // nur sichtbar außerhalb der Kammer
    this.kammer = []; // nur sichtbar in ihrer Nähe
    this.brueckenBau = 0;
    this.sicher.copy(this.spawn);
    this.sicherAlt.copy(this.spawn);

    this.material();
    this.baueLicht();
    this.baueHoehle();
    this.baueHoehlenmund();
    this.baueAussenposten();
    this.baueTurm();
    this.baueKristallfeld();
    this.baueRadar();
    this.baueStollen();
    this.baueKammer();
    this.baueKulisse();
    this.baueStimmung();

    const spaeher = (x, z, y, f) => () => kristallVerstaerken(this.spaeher(x, z, y), f);
    const drohne = (x, y, z, f) => () => kristallVerstaerken(this.drohne(x, y, z), f);
    const splitter = (x, z, y) => () => new Splitterlaeufer(this, V(x, y, z));
    const turm = (x, y, z) => () => new Geschuetzturm(this, V(x, y, z), 0, { leben: 110 });
    this.gegner = {
      b1: [drohne(-12, 5, -4, TUERKIS)],
      c1: [spaeher(-6, -26, -2, TUERKIS), spaeher(-9.4, -31, -2, VIOLETT), () => this.drohne(2, 5, -36)],
      d1: [drohne(22, 4, -12, VIOLETT), drohne(26, 3, -38, TUERKIS)],
      e1: [splitter(44, -18, -2), splitter(47, -31, -2), splitter(50, -34, -2), spaeher(45, -34, -2, TUERKIS)],
      e2: [spaeher(42, -19, -2, VIOLETT), spaeher(44, -35.4, -2, TUERKIS), splitter(44, -17, -2), splitter(40, -30, -2)],
      g1: [() => this.spaeher(44, -83, -12), () => this.spaeher(37, -86, -12), splitter(50, -88, -12)],
      g2: [spaeher(48, -101, -12, VIOLETT), () => kristallVerstaerken(new Abbaumaschine(this, V(34, -12, -98)), VIOLETT)],
      h1: [drohne(8, -4, -88, TUERKIS), drohne(0, -4, -112, VIOLETT)],
      i1: [spaeher(-20, -95, -12, TUERKIS), spaeher(-29, -106, -12, VIOLETT), turm(-31.5, -12, -90.5)],
      o1: [splitter(-13, -92, -12), splitter(-12, -95, -12), splitter(-12, -98, -12), drohne(-6, -6, -104, TUERKIS), drohne(-38, -5, -112, VIOLETT)],
      o2: [spaeher(-14, -92, -12, VIOLETT), splitter(-12, -96, -12), splitter(-12, -100, -12)],
    };
    this.begegnungen = Object.fromEntries(Object.entries(this.gegner).map(([id, l]) => [id, () => l.map((f) => f())]));

    this.checkpointAnwenden(checkpoint);
    for (const o of [...this.tore.flatMap((t) => [...t.fluegel, t.sperre]), ...this.vorraete.map((v) => v.gruppe), ...this.modulListe.map((m) => m.gruppe), this.schuessel, this.bruecke]) o.userData.dynamisch = true;
    this.statischZusammenfassen(60);
  }

  // ================================================================ Material
  material() {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const leuchte = (farbe, staerke, grund = 0x202428) => std({ color: grund, emissive: farbe, emissiveIntensity: staerke });
    const fels = mitRelief(felsTextur(61), 4.5);
    this.M = {
      fels: std({ ...fels, color: 0x8f98a8, roughness: 0.62, metalness: 0.08 }),
      wand: std({ ...fels, color: 0x7d8aa2, roughness: 0.7, metalness: 0.05 }),
      weg: std({ ...mitRelief(felsTextur(29), 3.2), color: 0xa3a6ad, roughness: 0.55, metalness: 0.08 }),
      brocken: std({ ...fels, color: 0x747d8c, roughness: 0.6, metalness: 0.08 }),
      deck: std({ ...mitRelief(betonTextur(29, 6), 1.2, 0.5), color: 0x5d646e, roughness: 0.34, metalness: 0.65 }),
      gitter: std({ ...mitRelief(gitterbodenTextur(), 3), color: 0x7d868e, roughness: 0.4, metalness: 0.7 }),
      weiss: std({ color: 0x565d68, roughness: 0.42, metalness: 0.6 }),
      platte: std({ ...mitRelief(paneelTextur(4, false), 2), color: 0x6a727e, roughness: 0.45, metalness: 0.65 }),
      metall: std({ color: 0x5b626c, roughness: 0.4, metalness: 0.85 }),
      dunkel: std({ color: 0x20252b, roughness: 0.45, metalness: 0.8 }),
      kabel: std({ color: 0x14171a, roughness: 0.5, metalness: 0.5 }),
      kiste: std({ ...mitRelief(paneelTextur(2, false), 2), color: 0x555c66, roughness: 0.5, metalness: 0.65 }),
      gelb: std({ color: 0x4a4e54, roughness: 0.45, metalness: 0.75 }),
      warn: std({ map: warnstreifenTextur(), roughness: 0.6 }),
      orange: leuchte(0xff9c3c, 1.35, 0x402410),
      fenster: leuchte(0xffa858, 0.85, 0x402818),
      tuerkis: leuchte(0x4fe6f0, 1.9, 0x0c3438),
      glas: std({ color: 0xffd0a0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.16, envMapIntensity: 2, depthWrite: false }),
      kristallT: kristallMaterial(TUERKIS, 1.15),
      kristallV: kristallMaterial(VIOLETT, 1.3),
      riss: std({ ...rissbodenTexturen(), color: 0x8a93a6, emissive: 0xffffff, emissiveIntensity: 1.25, roughness: 0.22, metalness: 0.2 }),
    };
    this.M.warn.map.repeat.set(3, 1);
    this.M.deck.userData.detail = [0.35, 0.22, 0.55, 0.35];
    this.M.riss.userData.detail = [0.35, 0.3, 0.5, 0.3];
    for (const m of [this.M.weiss, this.M.metall]) m.userData.detail = [0.55, 0.14, 0.55, 0.3];
  }

  baueLicht() {
    this.szene.background = new THREE.Color(0x356d8e);
    this.szene.fog = new THREE.FogExp2(0x356d8e, 0.0088);
    wasserNebel(this.szene.fog);
    tiefenNebel(-13, -36, 0x2f8a9c, 0.4);
    this.himmel = innenUmgebung(this.spiel.renderer, { oben: 0x2a4658, wand: 0x1a2c3e, unten: 0x0c3038, band: 0x58e8dc, helligkeit: 5, zweitband: 0xa05cff });
    this.szene.environment = this.himmel.umgebung;
    this.szene.environmentIntensity = 0.85;
    this.bild = { belichtung: 1.2, kontrast: 1.12, saettigung: 1.12, schatten: 0xd4e6ff, lichter: 0xfff4e6, vignette: 0.34 };
    this.hemi = new THREE.HemisphereLight(0xa4d2f2, 0x37929c, 1.9);
    this.szene.add(this.hemi);
    const sonne = new THREE.DirectionalLight(0xc8e8ff, 2.1);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    const s = sonne.shadow.camera;
    s.left = -42; s.right = 42; s.top = 42; s.bottom = -42; s.near = 1; s.far = 130;
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.05;
    this.szene.add(sonne, sonne.target);
    this.sonne = sonne;
  }

  // ================================================================ Bauhilfen
  insel(x0, x1, z0, z1, y, tiefe, optionen) {
    this.fels(felsinsel(x0, x1, z0, z1, y, tiefe, optionen));
    this.kollisionsBox(Math.min(x0, x1), y - tiefe, Math.min(z0, z1), Math.max(x0, x1), y, Math.max(z0, z1));
  }

  pfad(punkte, optionen) {
    const st = pfadPunkte(punkte);
    this.fels(felspfadGeo(st, optionen), this.M.weg);
    const xs = st.map((s) => s.x), zs = st.map((s) => s.z), b = Math.max(...st.map((s) => s.b)) / 2 + 0.3;
    const band = { st, aus: false, x0: Math.min(...xs) - b, x1: Math.max(...xs) + b, z0: Math.min(...zs) - b, z1: Math.max(...zs) + b };
    this.baender.push(band);
    return st;
  }

  laterne(x, y, z, { hoehe = 1.05, licht = true } = {}) {
    const M = this.M;
    dazu(this.szene, new THREE.CylinderGeometry(0.17, 0.22, 0.2, 10), M.dunkel, x, y + 0.1, z);
    dazu(this.szene, new THREE.CylinderGeometry(0.11, 0.11, hoehe - 0.35, 12), M.orange, x, y + 0.18 + (hoehe - 0.35) / 2, z, 0, 0, 0, false);
    for (const w of [0, 1, 2]) dazu(this.szene, quader(0.04, hoehe - 0.3, 0.05), M.dunkel, x + Math.sin(w * 2.09) * 0.14, y + hoehe / 2, z + Math.cos(w * 2.09) * 0.14, 0, w * 2.09, 0, false);
    dazu(this.szene, new THREE.CylinderGeometry(0.2, 0.17, 0.18, 10), M.dunkel, x, y + hoehe - 0.05, z);
    this.hoefe.dazu(x, y + hoehe * 0.6, z, WARM, 1.5, 0.16);
    if (licht) this.licht(x, y + hoehe + 0.25, z, 7, 11, WARM);
  }

  // Kristallgruppe mit Lichthof, auf Wunsch mit Lichtquelle und Kollision
  kristalle(x, y, z, hoehe, farbe, { normal = V(0, 1, 0), anzahl = 7, radius = hoehe * 0.17, spreiz = 0.7, licht = 0, weite = 0, kollision = 0, schatten = true } = {}) {
    const m = new THREE.Mesh(kristallGruppe({ hoehe, radius, anzahl, normal, spreiz, saat: Math.floor(this.zufall() * 9999) + 1 }), farbe === TUERKIS ? this.M.kristallT : this.M.kristallV);
    m.position.set(x, y, z);
    m.castShadow = schatten;
    this.szene.add(m);
    const n = normal.clone().normalize(), o = V(x, y, z).addScaledVector(n, hoehe * 0.45);
    this.hoefe.dazu(o.x, o.y, o.z, farbe, hoehe * 2.4, 0.075);
    if (licht) this.licht(o.x + n.x, o.y + n.y, o.z + n.z, licht, weite || hoehe * 4 + 7, farbe);
    if (kollision) {
      this.kreise.push({ x, z, r: kollision, oben: y + hoehe * 0.7, aus: false });
      this.trefferObjekte.push(m);
    }
    return m;
  }

  brocken(x, y, z, g, kollision = false) {
    const m = dazu(this.szene, weltUV(felsbrocken(g, Math.floor(this.zufall() * 8)), 5, x, y, z), this.M.brocken, x, y, z, this.zufall() * 0.4, this.zufall() * 6, this.zufall() * 0.4);
    if (kollision) {
      this.kreise.push({ x, z, r: g * 0.78, oben: y + g * 0.7, aus: false });
      this.trefferObjekte.push(m);
      this.kameraObjekte.push(m);
    }
  }

  // Gebäudemodul mit abgeschrägtem Profil, warmen Fenstern und Leuchtstreifen
  modulhaus(x, z, b, h, t, y, vorn = 1) {
    const M = this.M, S = this.szene, f = Math.min(1.1, h * 0.3);
    const form = new THREE.Shape();
    [[-t / 2, 0], [t / 2, 0], [t / 2, h - f * 1.5], [t / 2 - f, h], [-t / 2 + f, h], [-t / 2, h - f * 1.5]].forEach((p, i) => (i ? form.lineTo(...p) : form.moveTo(...p)));
    const g = new THREE.ExtrudeGeometry(form, { depth: b - 0.2, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 2 }).translate(0, 0, -b / 2 + 0.1).rotateY(-Math.PI / 2);
    const k = dazu(S, weltUV(g, 3.2), M.platte, x, y, z);
    this.trefferObjekte.push(k);
    this.kameraObjekte.push(k);
    this.kollisionsBox(x - b / 2, y - 1, z - t / 2, x + b / 2, y + h, z + t / 2);
    for (let i = 0; i <= Math.round(b / 2.6); i++) {
      const px = x - b / 2 + (b * i) / Math.round(b / 2.6);
      dazu(S, box(0.26, h - f, t + 0.36), M.dunkel, px, y + (h - f) / 2, z);
      dazu(S, box(0.3, 0.24, t - f), M.dunkel, px, y + h + 0.04, z);
    }
    for (const s of [vorn, -vorn]) {
      const zz = z + s * (t / 2 + 0.1);
      const n = Math.max(1, Math.round(b / 2.6));
      for (let i = 0; i < n; i++) {
        const px = x - b / 2 + (b * (i + 0.5)) / n;
        dazu(S, box(1.75, 1.0, 0.12), M.dunkel, px, y + h * 0.47, zz - s * 0.02);
        dazu(S, quader(1.5, 0.72, 0.06), M.fenster, px, y + h * 0.47, zz + s * 0.05, 0, 0, 0, false);
        for (const q of [-0.4, 0.1]) dazu(S, quader(0.06, 0.74, 0.05), M.dunkel, px + q, y + h * 0.47, zz + s * 0.08, 0, 0, 0, false);
        this.hoefe.dazu(px, y + h * 0.47, zz + s * 0.5, WARM, 2.6, 0.16);
      }
      dazu(S, quader(b - 1, 0.09, 0.06), M.tuerkis, x, y + 0.34, zz + s * 0.02, 0, 0, 0, false);
    }
    this.licht(x, y + h * 0.5, z + vorn * (t / 2 + 1.8), 16, 13, WARM);
    dazu(S, box(b * 0.4, 0.5, t * 0.4), M.metall, x + b * 0.12, y + h + 0.25, z);
  }

  antenne(x, y, z, h) {
    const M = this.M;
    dazu(this.szene, new THREE.CylinderGeometry(0.05, 0.13, h, 8), M.dunkel, x, y + h / 2, z);
    for (const k of [0.35, 0.55, 0.75]) dazu(this.szene, box(0.5 - k * 0.3, 0.3, 0.26), M.metall, x, y + h * k, z);
    dazu(this.szene, new THREE.SphereGeometry(0.08, 8, 6), M.orange, x, y + h, z, 0, 0, 0, false);
    this.hoefe.dazu(x, y + h, z, 0xff6030, 1.1, 0.4);
  }

  // Tragbares Energiemodul in einer Halterung
  energiemodul(x, y, z, nr) {
    const M = this.M;
    dazu(this.szene, box(0.9, 0.75, 0.9, 0.1), M.dunkel, x, y + 0.37, z);
    dazu(this.szene, box(1.05, 0.12, 1.05), M.metall, x, y + 0.78, z);
    this.kollisionsBox(x - 0.45, y, z - 0.45, x + 0.45, y + 0.85, z + 0.45);
    const g = new THREE.Group();
    g.position.set(x, y + 1.32, z);
    dazu(g, new THREE.CylinderGeometry(0.17, 0.17, 0.66, 16), M.tuerkis);
    for (const h of [-0.36, 0.36]) dazu(g, new THREE.CylinderGeometry(0.25, 0.25, 0.13, 10), M.metall, 0, h, 0);
    for (let i = 0; i < 4; i++) dazu(g, box(0.07, 0.72, 0.07, 0.02), M.dunkel, Math.sin(i * 1.57) * 0.22, 0, Math.cos(i * 1.57) * 0.22);
    this.szene.add(g);
    const licht = this.licht(x, y + 1.9, z, 14, 9, 0x4fe6f0);
    const m = { nr, gruppe: g, licht, geholt: false, y: y + 1.32 };
    this.modulListe.push(m);
    this.interaktionen.push({ ort: V(x, y, z), radius: 2.7, text: `Energiemodul ${nr} bergen`, aktiv: () => !m.geholt, ausloesen: () => this.modulNehmen(m) });
  }

  // ================================================================ Haupthöhle
  baueHoehle() {
    const M = this.M;
    const nahe = (x, y, z, ox, oy, oz, r) => Math.hypot(x - ox, y - oy, z - oz) < r;
    const mund = (x, y, z) => z > 4 && Math.abs(x) < 10.5 && y > -9 && y < 10;
    const stollen = (x, y, z) => z < -128 && Math.abs(x + 22) < 5.6 && y > -13.5 && y < -2.5;
    const schacht = (x, y, z) => y > 32 && Math.hypot(x - 25, z + 118) < 14;
    const schale = this.fels(hoehlenschale({
      x: 6, y: 5, z: -62, rx: 80, ry: 47, rz: 84, tief: 11, breit: 250, hoch: 74,
      loch: (x, y, z) => mund(x, y, z) || stollen(x, y, z) || schacht(x, y, z),
      frei: (x, y, z) => (nahe(x, y, z, 0, 0, 21, 15) || nahe(x, y, z, -22, -9, -144, 13) ? 0.12 : y > 20 && Math.hypot(x - 25, z + 118) < 24 ? 0.3 : 1),
    }), M.wand);
    schale.castShadow = false;
    this.schale = schale;

    // Talgrund mit Flussbett
    const g = new THREE.PlaneGeometry(166, 172, 150, 156).rotateX(-Math.PI / 2).translate(6, 0, -62);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, talHoehe(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const tal = this.fels(weltUV(g, 8), M.fels);
    tal.castShadow = false;
    this.fluss = flussBauen(-34, 60, 22, -148, WASSER, (x, z) => WASSER - talHoehe(x, z), flussMitte);
    this.szene.add(this.fluss);
    this.halle.push(this.fluss);

    // Lichtschacht mit hohem Wasserfall
    const sx = 25, sz = -118;
    const kegel = lichtkegel(V(sx, 56, sz), 88, 34, 0x9fd8ff, 0.5);
    const innen = lichtkegel(V(sx - 2, 56, sz + 1), 88, 15, 0xd8f2ff, 0.4);
    this.szene.add(kegel, innen);
    this.halle.push(kegel, innen);
    dazu(this.szene, new THREE.CircleGeometry(24, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdff5ff }), sx, 62, sz, 0, 0, 0, false);
    this.licht(sx, 30, sz, 900, 95, 0xbfe6ff);
    this.licht(sx, -14, sz + 4, 240, 48, 0x9fe4ff);
    const fall = (...a) => {
      const w = wasserfall(...a);
      this.szene.add(w);
      this.halle.push(w);
      this.gischt.push(V(a[0], WASSER + 0.5, a[2] + 1));
    };
    this.gischt = [];
    fall(sx, 57, sz, 5, 84.5, 0, 0.5);
    // Felsstufen am Ufer mit kleineren Fällen
    for (const [x, z, h, b, w] of [[flussMitte(-52) - 13, -52, 10, 6, 1.25], [flussMitte(-74) + 13, -74, 9, 5, -1.3], [flussMitte(-22) - 13.5, -22, 11, 5, 1.35], [flussMitte(-132) - 9, -132, 13, 6, 0.6]]) {
      const s = Math.sign(w);
      this.fels(felsinsel(x - 6 - s * 3, x + 6 - s * 3, z + 6, z - 6, WASSER + h, h + 6, { schwund: -0.12, ausschlag: 1.4 }), M.fels, false);
      fall(x + s * 3.3, WASSER + h + 0.15, z, b, h + 0.3, w, 1.8);
    }
  }

  // ================================================================ A Höhlenmund
  baueHoehlenmund() {
    const M = this.M;
    this.insel(-8.6, 8.6, 46, 16.5, 0, 15, { schwund: 0.2 });
    const gang = this.fels(hoehlengang([0, 1.6, 47], [0, 2.6, 12.5], 9.6, 7.2, { tief: 2.1, trichter: 0.28 }), M.fels);
    gang.material = M.fels.clone();
    gang.material.side = THREE.DoubleSide;
    this.M.felsBeidseitig = gang.material;
    for (const s of [-1, 1]) this.kollisionsBox(s > 0 ? 7.1 : -12, -3, 16, s > 0 ? 12 : -7.1, 9, 47);
    // Hinteres Tor der Station Neun, durch das Taven kam
    this.block(0, 0, 43.2, 20, 11, 1, M.platte);
    this.tor(0, 42.4, 'x', { massiv: true });
    this.leiste(0, 5.3, 41.6, 3, 0.12, 0.1);
    this.licht(0, 4.4, 39, 16, 13, WARM);
    for (const [x, z, g] of [[-5.9, 30, 1.7], [-6.4, 24, 1.3], [6.2, 27, 1.5], [6.6, 21, 1.6], [-6.7, 18.6, 1.1], [5.6, 34, 1]]) this.brocken(x, 0.1, z, g, true);
    for (let i = 0; i < 26; i++) this.brocken((this.zufall() - 0.5) * 13, 0.02, 18 + this.zufall() * 22, 0.12 + this.zufall() * 0.22);
    // Kristalle rahmen den Blick in den Abgrund
    this.kristalle(-5.4, 0, 21.2, 2.3, TUERKIS, { licht: 26, kollision: 0.8 });
    this.kristalle(-3.9, 0, 17.5, 0.9, TUERKIS, { anzahl: 9 });
    this.kristalle(6.1, 0, 18.4, 2.8, VIOLETT, { licht: 30, kollision: 0.9 });
    this.kristalle(4.6, 0, 29.8, 1.1, VIOLETT, { anzahl: 8 });
    this.kristalle(-5.8, 0, 35.2, 1.4, TUERKIS, { licht: 14, kollision: 0.5 });
    this.kristalle(5.2, 7.9, 17.2, 3.6, VIOLETT, { normal: V(-0.35, -1, -0.1), licht: 26, anzahl: 9 });
    this.kristalle(-2.6, 8.7, 17.6, 2.6, TUERKIS, { normal: V(0.2, -1, -0.1), licht: 18 });
    this.kristalle(-7.6, 4.4, 24, 1.7, TUERKIS, { normal: V(1, -0.3, 0), licht: 12 });
    this.kristalle(7.6, 5, 31, 1.9, VIOLETT, { normal: V(-1, -0.4, 0), licht: 12 });
    // Schmale Felsbrücke mit einer Lücke
    this.pfad([[0, 0, 17.6, 4.6], [2.6, -0.3, 12.5, 2.5], [2.9, -0.7, 7, 2.2], [1.6, -1, 2.6, 2.4]], { dicke: 1.7, bogen: 2.4 });
    this.pfad([[0.5, -1.15, 0.5, 2.5], [-1.8, -1.5, -4, 2.2], [-4.4, -1.85, -9.5, 2.5], [-4.6, -2, -14.4, 4]], { dicke: 1.7, bogen: 2.4 });
    this.laterne(1.6, 0, 17.4);
    this.laterne(-5.8, -1.98, -13.2);
    this.kristalle(3.7, -0.7, 6.6, 0.75, TUERKIS, { anzahl: 5 });
    this.kristalle(-3.4, -1.6, -5.4, 0.8, VIOLETT, { anzahl: 5, licht: 7 });
  }

  // ================================================================ B Außenposten
  baueAussenposten() {
    const M = this.M;
    this.insel(-20.5, 7.5, -12.8, -37.5, -2.45, 27, { schwund: 0.3, ausschlag: 1.7 });
    this.insel(-7, -2, -12, -15, -2.02, 4);
    this.deckBauen(-19, 6, -14.6, -36, -2);
    this.ebene = -2;
    this.modulhaus(-13.4, -18, 9.6, 4.3, 5, -2, -1);
    this.modulhaus(-14.9, -33, 7, 3.4, 4.4, -2, 1);
    this.modulhaus(2.3, -33.6, 4.6, 2.8, 3.2, -2, 1);
    this.antenne(-17.6, 2.3, -17, 7);
    this.antenne(-10, 2.3, -19, 4.2);
    this.antenne(4.9, -2, -15.6, 9);
    this.antenne(-17.6, 1.4, -34, 5);
    for (const [x0, z0, x1, z1] of [[-8.6, -14.7, -6.9, -14.7], [-2.2, -14.7, 5.9, -14.7], [5.9, -14.7, 5.9, -22.2], [5.9, -27.8, 5.9, -31.9], [-11, -35.9, -0.2, -35.9], [-18.9, -20.8, -18.9, -30.6]]) this.gelaender(x0, z0, x1, z1, -2);
    for (const [x, z] of [[-2.2, -15.2], [5.4, -21.6], [5.4, -28.4], [-10.6, -35.4], [-18.4, -26]]) this.laterne(x, -2, z);
    this.kistenstapel(1.2, -17.2, 0.1);
    this.kistenstapel(3.6, -18.2, 1.5);
    this.kistenstapel(-4.5, -33.8, 0.3);
    this.kistenstapel(-7.5, -28.4, 1.2, false);
    this.kistenstapel(-0.8, -23.6, 0.7);
    this.vorrat(-17.4, -23, 0);
    this.energiemodul(-16.6, -2, -27.4, 1);
    this.hinweisSchirm = this.terminal(4.4, -23.2, Math.PI / 2);
    // Hängebrücke zum Turm
    this.torBruecke = this.tor(6.6, -25, 'z');
    this.haengebruecke();
    for (const [x, z, h, f] of [[-20.6, -14, 2.4, VIOLETT], [7.4, -36.6, 2.2, TUERKIS], [-20.4, -36.4, 3, TUERKIS]]) this.kristalle(x, -2.7, z, h, f, { licht: 16 });
  }

  haengebruecke() {
    const M = this.M, S = this.szene, x0 = 6, x1 = 38.4, z = -25, y = -2, l = x1 - x0;
    for (let x = x0 + 0.7; x < x1; x += 1.4) dazu(S, weltUV(box(1.32, 0.16, 3), 1.5, x), M.gitter, x, y - 0.08, z);
    for (const s of [-1, 1]) {
      dazu(S, box(l, 0.42, 0.22), M.dunkel, (x0 + x1) / 2, y - 0.3, z + s * 1.55);
      dazu(S, quader(l - 0.5, 0.07, 0.07), M.orange, (x0 + x1) / 2, y + 1.08, z + s * 1.55, 0, 0, 0, false);
      dazu(S, quader(l - 0.5, 0.06, 0.06), M.dunkel, (x0 + x1) / 2, y + 0.55, z + s * 1.55, 0, 0, 0, false);
      for (let x = x0 + 1; x < x1; x += 2.1) {
        dazu(S, quader(0.09, 1.15, 0.09), M.dunkel, x, y + 0.55, z + s * 1.55);
        this.hoefe.dazu(x, y + 1.08, z + s * 1.55, WARM, 0.8, 0.2);
      }
      this.kollisionsBox(x0, y - 0.4, z + s * 1.55 - 0.1, x1, y + 1.1, z + s * 1.55 + 0.1);
      // Tragseile zu den Pylonen
      const px = 22.2;
      haengekabel(S, M.kabel, [x0 + 0.5, y + 1.6, z + s * 1.75], [px, y + 9.4, z + s * 1.75], 2, 0.07);
      haengekabel(S, M.kabel, [px, y + 9.4, z + s * 1.75], [x1 - 0.5, y + 1.6, z + s * 1.75], 2, 0.07);
      for (let k = 1; k < 14; k++) {
        const x = x0 + (l * k) / 14, t = 1 - Math.abs(x - px) / (l / 2), h = Math.max(0.3, 1.6 + 7.8 * t - Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) * 2 - 1.1);
        dazu(S, new THREE.CylinderGeometry(0.02, 0.02, h, 5), M.kabel, x, y + 1.1 + h / 2, z + s * 1.72, 0, 0, 0, false);
      }
      dazu(S, box(0.75, 36, 0.75, 0.12), M.dunkel, px, y - 8.4, z + s * 2.2);
      for (let h = -22; h < 9; h += 3.4) dazu(S, box(0.95, 0.35, 0.95), M.metall, px, y + h, z + s * 2.2);
      dazu(S, quader(0.08, 2.4, 0.08), M.orange, px - 0.4, y + 5, z + s * 2.2, 0, 0, 0, false);
      dazu(S, quader(0.08, 2.4, 0.08), M.orange, px + 0.4, y + 5, z + s * 2.2, 0, 0, 0, false);
    }
    for (const h of [9.3, -3, -9, -15]) dazu(S, box(0.6, 0.55, 5), M.dunkel, 22.2, y + h, z);
    for (const x of [12, 22.2, 32]) this.licht(x, y + 1.9, z, 10, 11, WARM);
    const d = dazu(S, quader(l, 0.3, 3), M.dunkel, (x0 + x1) / 2, y - 0.2, z, 0, 0, 0, false);
    this.trefferObjekte.push(d);
    this.kollisionsBox(x0, y - 0.4, z - 1.5, x1, y, z + 1.5);
  }

  // ================================================================ C Forschungsturm
  baueTurm() {
    const M = this.M, S = this.szene;
    this.ebene = -2;
    this.deckBauen(38, 62, -13, -38, -2);
    for (const [x, z] of [[41, -16], [59, -16], [41, -35], [59, -35], [50, -25]]) {
      dazu(S, box(2.6, 27, 2.6, 0.3), M.platte, x, -15.8, z);
      for (const h of [-6, -12, -18, -24]) dazu(S, box(3.1, 0.7, 3.1, 0.15), M.dunkel, x, h, z);
      for (const s of [-1, 1]) {
        dazu(S, quader(0.1, 5, 0.3), M.tuerkis, x + s * 1.33, -9, z, 0, 0, 0, false);
        dazu(S, box(0.5, 6.5, 0.5), M.dunkel, x + s * 2.6, -4.6, z, 0, 0, s * 0.75);
      }
      this.hoefe.dazu(x - 1.8, -9, z, 0x4fe6f0, 4, 0.2);
    }
    // Turmschaft: gestaffelte Trommeln, unten eine verglaste Halle
    const tx = 54, tz = -20, trommel = (r0, r1, y0, y1, mat) => dazu(S, weltUV(new THREE.CylinderGeometry(r1, r0, y1 - y0, 28), 3.5), mat, tx, (y0 + y1) / 2, tz);
    const kern = trommel(5.2, 5.2, -2, 0.1, M.dunkel);
    this.trefferObjekte.push(kern);
    trommel(4.3, 4.3, 0, 3.6, M.fenster);
    dazu(S, new THREE.CylinderGeometry(4.75, 4.75, 3.4, 28, 1, true), M.glas, tx, 1.8, tz, 0, 0, 0, false);
    trommel(5.5, 5.5, 3.5, 4.4, M.dunkel);
    trommel(5.0, 4.6, 4.4, 8, M.platte);
    trommel(5.3, 5.3, 8, 8.6, M.dunkel);
    trommel(4.4, 4.4, 8.6, 11.4, M.fenster);
    trommel(5.4, 4.4, 11.3, 12.6, M.dunkel);
    trommel(3.6, 3.3, 12.6, 21, M.platte);
    trommel(4.1, 4.1, 21, 22, M.dunkel);
    trommel(2.4, 2.1, 22, 33, M.metall);
    const huelle = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 24, 20), M.dunkel);
    huelle.position.set(tx, 10, tz);
    huelle.visible = false;
    S.add(huelle);
    this.trefferObjekte.push(huelle);
    this.kameraObjekte.push(huelle);
    this.kreise.push({ x: tx, z: tz, r: 5.3, oben: 99, aus: false });
    for (let i = 0; i < 14; i++) {
      const w = (i / 14) * Math.PI * 2, sx = Math.sin(w), cz = Math.cos(w);
      dazu(S, box(0.3, 3.6, 0.5), M.dunkel, tx + sx * 4.8, 1.8, tz + cz * 4.8, 0, w, 0);
      dazu(S, box(0.24, 2.9, 0.4), M.dunkel, tx + sx * 4.5, 10, tz + cz * 4.5, 0, w, 0);
      if (i % 2) {
        dazu(S, box(0.5, 9, 0.6), M.dunkel, tx + sx * 3.7, 16.6, tz + cz * 3.7, 0, w, 0);
        dazu(S, quader(0.1, 2.4, 0.1), M.orange, tx + sx * 4.05, 17, tz + cz * 4.05, 0, w, 0, false);
      } else dazu(S, quader(1.3, 0.1, 0.08), M.tuerkis, tx + sx * 5.55, 3.95, tz + cz * 5.55, 0, w, 0, false);
    }
    for (const w of [-2.4, -1.4, 0.4, 3]) {
      this.hoefe.dazu(tx + Math.sin(w) * 5.6, 1.6, tz + Math.cos(w) * 5.6, WARM, 5, 0.22);
      this.licht(tx + Math.sin(w) * 6.6, 1.2, tz + Math.cos(w) * 6.6, 26, 15, WARM);
    }
    this.licht(tx - 5, 10, tz - 4, 40, 22, WARM);
    this.antenne(tx, 33, tz, 8);
    this.antenne(60.5, -2, -14.4, 12);

    // Labor mit überwucherter Tür
    this.ebene = -2;
    const L = { x0: 53.2, x1: 61.8, z0: -28.4, z1: -37.6 };
    const wand = (x, z, b, t) => {
      this.block(x, -2, z, b, 3.6, t, M.platte);
      dazu(S, box(b + 0.2, 0.3, t + 0.2), M.dunkel, x, 1.75, z);
      dazu(S, box(b + 0.12, 0.35, t + 0.12), M.dunkel, x, -1.8, z);
    };
    wand((L.x0 + L.x1) / 2, L.z0, 8.6, 0.5);
    wand((L.x0 + L.x1) / 2, L.z1, 8.6, 0.5);
    wand(L.x1, (L.z0 + L.z1) / 2, 0.5, 9.2);
    wand(L.x0, -30.1, 0.5, 3);
    wand(L.x0, -36, 0.5, 3.3);
    const dach = this.block((L.x0 + L.x1) / 2, 1.6, (L.z0 + L.z1) / 2, 9, 0.5, 9.6, M.dunkel, false);
    this.kameraObjekte.push(dach);
    for (const z of [-30.1, -36]) {
      dazu(S, quader(0.08, 0.7, 1.7), M.fenster, L.x0 - 0.28, 0.1, z, 0, 0, 0, false);
      dazu(S, quader(0.08, 0.1, 2), M.tuerkis, L.x0 - 0.28, -0.9, z, 0, 0, 0, false);
    }
    this.licht(57.4, 0.9, -33, 20, 11, WARM);
    dazu(S, quader(4, 0.08, 0.3), M.orange, 57.4, 1.5, -33, 0, 0, 0, false);
    this.kristalle(60.6, -2, -29.6, 1.5, VIOLETT, { kollision: 0.5, licht: 8 });
    this.kristalle(54.3, -2, -36.6, 1.2, TUERKIS, { kollision: 0.4 });
    this.kistenstapel(57.6, -36.6, 0, false);
    this.energiemodul(59.4, -2, -33, 2);
    this.sperre = this.kollisionsBox(52.6, -2, -34.4, 53.6, 2, -31.6);
    for (const [z, h, f] of [[-32.1, 2.6, VIOLETT], [-33, 3.2, TUERKIS], [-33.9, 2.4, VIOLETT]]) this.sperrkristall(53.1, z, h, f);

    for (const [x0, z0, x1, z1] of [[38.1, -13.1, 48.8, -13.1], [38.1, -13.1, 38.1, -22.9], [38.1, -27.1, 38.1, -37.9], [38.1, -37.9, 42.7, -37.9], [49.3, -37.9, 53, -37.9]]) this.gelaender(x0, z0, x1, z1, -2);
    for (const [x, z] of [[38.8, -22.6], [38.8, -27.5], [42.2, -37.2], [49.8, -37.2], [44, -14]]) this.laterne(x, -2, z);
    this.kistenstapel(41, -15.5, 0.2);
    this.kistenstapel(43.4, -15.2, 1.4, false);
    this.kistenstapel(40.6, -32.8, 1.5);
    this.kistenstapel(48.6, -29.2, 0.5);
    this.vorrat(47.8, -14.6, 0);
    this.torPfad = this.tor(46, -38.4, 'x');
    // Laternenpfad hinab
    this.pfad([[46, -2, -37.8, 4], [47.5, -2.7, -42.5, 3.2], [54, -4.6, -48.5, 3], [57.5, -7, -56, 3], [52.5, -9.6, -63.5, 3], [44, -11.7, -70, 3.4], [42, -12, -75, 5]], { dicke: 2.4, bogen: 5 });
    for (const [x, y, z] of [[49.2, -2.9, -42.6], [55.4, -4.9, -48], [59.3, -7, -56.2], [54.4, -9.6, -64.2], [43.4, -11.4, -68.2]]) this.laterne(x, y, z);
    for (const [x, z, o] of [[54.5, -49, -5.6], [55.5, -61, -8.6]]) this.fels(felsinsel(x - 4, x + 4, z + 4, z - 4, o, 24, { schwund: 0.1, ausschlag: 1.9 }));
  }

  sperrkristall(x, z, h, farbe) {
    const mat = kristallMaterial(farbe, 1.6);
    const mesh = new THREE.Mesh(kristallGruppe({ hoehe: h, radius: 0.42, anzahl: 5, spreiz: 0.4, saat: Math.round(z * -10) }), mat);
    mesh.position.set(x, -2, z);
    mesh.castShadow = true;
    mesh.userData.dynamisch = true;
    this.szene.add(mesh);
    this.trefferObjekte.push(mesh);
    const s = { mesh, mat, leben: 90, weg: false, ort: V(x, -0.6, z) };
    this.sperren.push(s);
    mesh.userData.ziel = { schaden: (m) => this.sperreTreffen(s, m) };
  }

  sperreTreffen(s, menge) {
    if (s.weg) return null;
    s.leben -= menge;
    s.mat.emissiveIntensity = 6;
    if (s.leben > 0) return 'schwach';
    s.weg = true;
    this.szene.remove(s.mesh);
    this.trefferObjekte = this.trefferObjekte.filter((o) => o !== s.mesh);
    this.spiel.effekte.explosion(s.ort, s.mat.emissive.getHex(), 1);
    this.spiel.effekte.partikelAusstossen(s.ort, 40, { farbe: s.mat.emissive.getHex(), tempo: 8, leben: 0.9, groesse: 0.13 });
    s.mesh.geometry.dispose();
    s.mat.dispose();
    spiele('explosion');
    if (this.sperren.every((x) => x.weg)) this.sperre.aus = true;
    return 'kill';
  }

  // ================================================================ D Kristallfeld
  baueKristallfeld() {
    const M = this.M;
    this.insel(25.5, 59, -72, -108, -12, 21, { schwund: 0.22, ausschlag: 2 });
    this.ebene = -12;
    // [x, z, Höhe]
    for (const [i, [x, z, h]] of [[39.5, -79.5, 1.7], [47.5, -80, 1.9], [34, -80.5, 1.6], [52.5, -84, 2.1], [42.5, -87.5, 1.8], [46, -90.5, 1.7], [36.5, -91, 2], [30.5, -87.5, 1.8], [52.5, -93.5, 1.8], [42, -96.5, 2], [47.5, -98.5, 1.7], [35, -101.5, 1.7], [38.5, -104.5, 1.9], [29.5, -94.5, 1.6]].entries()) {
      this.instabil.push(new InstabilerKristall(this, V(x, -12, z), { farbe: i % 3 === 2 ? TUERKIS : VIOLETT, hoehe: h, saat: i + 3 }));
    }
    this.felder.push(new Resonanzfeld(this, 41.5, -12, -83, 3, 0), new Resonanzfeld(this, 33.5, -12, -96.5, 3.2, 1.5, VIOLETT), new Resonanzfeld(this, 49, -12, -86.5, 2.8, 2.6), new Resonanzfeld(this, 41, -12, -100.6, 3, 3.2, VIOLETT));
    for (const [x, z, g] of [[56.5, -76, 1.9], [57, -88, 1.6], [56, -101, 2], [28, -75.5, 1.7], [27.6, -84, 1.4], [40, -92.6, 1.3], [45.5, -84.4, 1.1], [32.5, -91.3, 1], [48, -106, 1.7], [28.2, -106, 1.6], [53, -106.5, 1.3]]) this.brocken(x, -11.8, z, g, true);
    for (let i = 0; i < 46; i++) this.brocken(27 + this.zufall() * 30, -12, -73.5 - this.zufall() * 33, 0.12 + this.zufall() * 0.28);
    this.kristalle(57, -12, -82, 6.5, TUERKIS, { licht: 60, kollision: 1.5, anzahl: 9 });
    this.kristalle(56.6, -12, -95, 8, VIOLETT, { licht: 70, kollision: 1.8, anzahl: 9 });
    this.kristalle(27.8, -12, -79.6, 4.4, VIOLETT, { licht: 34, kollision: 1 });
    this.kristalle(44, -12, -107, 5, TUERKIS, { licht: 40, kollision: 1.2 });
    this.kristalle(35.5, -12, -106.6, 3.4, VIOLETT, { licht: 22, kollision: 0.8 });
    this.laterne(39.6, -12, -74.4);
    this.laterne(44.8, -12, -74.6);
    this.laterne(27.2, -12, -97.2);
    this.laterne(27.2, -12, -102.6);
    this.vorrat(47.6, -75.4, 0);
    this.kistenstapel(50.6, -75.6, 0.4);
    // Felsbrücke nach Westen mit zwei Lücken
    this.pfad([[26.4, -12, -100, 4], [21, -11.7, -100.4, 2.4], [15.4, -11.4, -99, 2.4]], { dicke: 1.7, bogen: 2.6 });
    this.pfad([[13.2, -11.5, -98.6, 2.5], [9, -11.3, -97.6, 2.2], [4.4, -11.4, -98.4, 2.5]], { dicke: 1.6, bogen: 1.8 });
    this.pfad([[2.2, -11.5, -98.9, 2.5], [-3, -11.8, -100.2, 2.4], [-10.6, -12, -100, 4.4]], { dicke: 1.7, bogen: 2.6 });
    this.fels(felsinsel(5.5, 11.5, -94.5, -101, -13.2, 18, { schwund: 0.05, ausschlag: 1.4 }));
    this.kristalle(9.4, -11.3, -96.9, 0.8, TUERKIS, { anzahl: 6, licht: 9 });
    this.kristalle(20, -11.7, -101.4, 0.7, VIOLETT, { anzahl: 5, licht: 8 });
    this.kristalle(-4, -11.8, -99.2, 0.7, VIOLETT, { anzahl: 5 });
  }

  // ================================================================ E Radarplattform
  baueRadar() {
    const M = this.M, S = this.szene;
    this.insel(-35.5, -9.4, -86.8, -113.8, -12.4, 20, { schwund: 0.24, ausschlag: 1.9 });
    this.insel(-12, -8.6, -96, -104, -12.02, 5);
    this.deckBauen(-34, -11, -88, -113, -12);
    this.ebene = -12;
    this.modulhaus(-28.5, -109.6, 9, 3.8, 5, -12, 1);
    this.modulhaus(-17.6, -90.4, 6, 3, 3.6, -12, -1);
    // Radarschüssel
    dazu(S, new THREE.CylinderGeometry(1.1, 1.6, 1.2, 12), M.dunkel, -30, -11.4, -96);
    dazu(S, new THREE.CylinderGeometry(0.45, 0.6, 3.6, 12), M.platte, -30, -9.4, -96);
    this.kreise.push({ x: -30, z: -96, r: 1.5, oben: 99, aus: false });
    this.schuessel = new THREE.Group();
    this.schuessel.position.set(-30, -7.2, -96);
    S.add(this.schuessel);
    const profil = Array.from({ length: 12 }, (_, i) => new THREE.Vector2((i / 11) * 3.3 + 0.01, (i / 11) ** 2 * 1.15));
    const schale = new THREE.Group();
    schale.rotation.x = 0.85;
    this.schuessel.add(schale);
    const schuesselMat = (M.schuessel = new THREE.MeshStandardMaterial({ color: 0x9aa2ac, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }));
    dazu(schale, new THREE.LatheGeometry(profil, 40), schuesselMat, 0, 0.5, 0);
    dazu(schale, new THREE.TorusGeometry(3.3, 0.07, 8, 48).rotateX(Math.PI / 2), M.dunkel, 0, 1.65, 0);
    for (let i = 0; i < 3; i++) dazu(schale, new THREE.CylinderGeometry(0.03, 0.03, 2.9, 5), M.dunkel, Math.sin(i * 2.09) * 0.95, 2.05, Math.cos(i * 2.09) * 0.95, Math.cos(i * 2.09) * -0.75, 0, Math.sin(i * 2.09) * 0.75);
    dazu(schale, box(0.3, 0.4, 0.3), M.dunkel, 0, 3.05, 0);
    dazu(schale, new THREE.SphereGeometry(0.12, 10, 8), M.orange, 0, 3.32, 0, 0, 0, 0, false);
    dazu(this.schuessel, box(0.9, 0.9, 0.9), M.metall);

    this.antenne(-33.2, -12, -88.8, 8);
    this.antenne(-12, -12, -112, 6);
    for (const [x0, z0, x1, z1] of [[-33.9, -88.1, -20.8, -88.1], [-14.4, -88.1, -11.1, -88.1], [-11.1, -88.1, -11.1, -97.4], [-11.1, -102.6, -11.1, -112.9], [-33.9, -88.1, -33.9, -107], [-11.1, -112.9, -19.9, -112.9]]) this.gelaender(x0, z0, x1, z1, -12);
    for (const [x, z] of [[-11.6, -97], [-11.6, -103], [-20, -112.3], [-23.9, -112.3], [-33.3, -100], [-21, -88.7]]) this.laterne(x, -12, z);
    this.kistenstapel(-14, -106.4, 0.3);
    this.kistenstapel(-16.4, -108, 1.4);
    this.kistenstapel(-25, -91, 0.2);
    this.kistenstapel(-24.6, -100.4, 0.8, false);
    this.kistenstapel(-17.8, -98.2, 1.2);
    this.vorrat(-13, -90, 40);
    this.vorrat(-32.4, -103.6, 40);
    this.energiemodul(-32.2, -12, -93, 3);
    // Pult mit drei Steckplätzen
    this.brueckenSchirm = this.terminal(-18.6, -111.4, Math.PI);
    this.steckplaetze = [0, 1, 2].map((i) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0x401008, emissive: 0xff3018, emissiveIntensity: 1.8 });
      dazu(S, box(0.42, 1.5, 0.42), M.dunkel, -17.4 + i * 0.6, -11.25, -112);
      dazu(S, new THREE.CylinderGeometry(0.1, 0.1, 0.6, 10), mat, -17.4 + i * 0.6, -10.2, -112, 0, 0, 0, false);
      return mat;
    });
    this.kollisionsBox(-17.7, -12, -112.3, -15.9, -10.4, -111.7);
    this.interaktion(-18.6, -111.4, 'Drei Energiemodule einsetzen – Lichtbrücke starten', () => this.phase === 'pult', () => this.brueckeStarten());

    // Lichtbrücke: entsteht erst mit den drei Modulen
    const { z0, z1 } = LICHTBRUECKE, l = z0 - z1;
    this.bruecke = new THREE.Mesh(new THREE.PlaneGeometry(3.4, l).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { zeit: { value: 0 }, fertig: { value: 0 }, laenge: { value: l } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform float zeit, fertig, laenge; varying vec2 vU;
        float hex(vec2 p){ p *= vec2(1.1547, 1.); p.y += mod(floor(p.x), 2.) * .5; p = abs(fract(p) - .5); return abs(max(p.x * 1.5 + p.y, p.y * 2.) - 1.); }
        void main(){ if (vU.y > fertig) discard;
          float h = 1. - smoothstep(.04, .13, hex(vec2(vU.x * 3.4, vU.y * laenge) * 1.35));
          float rand = smoothstep(.07, .0, min(vU.x, 1. - vU.x));
          float front = smoothstep(.05, .0, fertig - vU.y) * step(fertig, .999);
          float puls = .7 + .3 * sin(vU.y * laenge * 1.3 - zeit * 5.);
          vec3 c = vec3(.18,.95,.88) * (.28 + h * .75 * puls + rand * 1.6 + front * 2.5);
          gl_FragColor = vec4(c, .30 + h * .4 + rand * .5 + front * .5); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    this.bruecke.position.set(-22, -12.03, (z0 + z1) / 2);
    this.bruecke.visible = false;
    S.add(this.bruecke);
    this.brueckenBox = this.kollisionsBox(-23.7, -12.3, z1 - 0.4, -20.3, -12.03, z0 + 0.8);
    this.brueckenBox.aus = true;
    this.brueckenLicht = this.licht(-22, -10, -124, 0, 26, 0x38f0e0);
    for (const [x, z] of [[-24.2, -113.3], [-19.8, -113.3], [-24.2, -136.4], [-19.8, -136.4]]) {
      dazu(S, box(0.5, 2.6, 0.7), M.dunkel, x, -10.9, z);
      dazu(S, quader(0.12, 2, 0.74), M.tuerkis, x, -10.8, z, 0, 0, 0, false);
      this.hoefe.dazu(x, -10.8, z, 0x4fe6f0, 2.2, 0.2);
    }
    // Vor dem Bau hält ein Geländer an der Kante
    this.kante = this.kollisionsBox(-23.9, -12, -113.1, -20, -10.9, -112.9);
    this.kristalle(-35, -12.6, -88, 3.4, VIOLETT, { licht: 26 });
    this.kristalle(-35.4, -12.6, -111, 4.6, TUERKIS, { licht: 34 });
    this.kristalle(-10.2, -12.6, -112.6, 3, VIOLETT, { licht: 20 });
  }

  // ================================================================ F Stollen
  baueStollen() {
    const M = this.M, S = this.szene;
    this.insel(-27.5, -16.5, -135, -143, -12, 12, { schwund: 0.2, ausschlag: 1.5 });
    this.pfad([[-22, -12, -140, 9], [-22, -12.3, -143, 9], [-22, -15.2, -149.5, 9], [-22, -17.8, -155, 9], [-22, -18, -158, 9]], { dicke: 1.5, bogen: 0 });
    const gang = this.fels(hoehlengang([-22, -9.3, -137.6], [-22, -15.2, -158.5], 6.3, 5.6, { tief: 1.5, trichter: 0.2 }), M.felsBeidseitig);
    gang.castShadow = false;
    for (const s of [-1, 1]) this.kollisionsBox(-22 + (s > 0 ? 4.1 : -9), -24, -158, -22 + (s > 0 ? 9 : -4.1), 0, -138);
    for (const [x, y, z] of [[-25.4, -12, -137.4], [-18.6, -12, -137.4], [-25.2, -14.2, -147], [-18.7, -16.6, -152.4]]) this.laterne(x, y, z);
    this.kristalle(-25.6, -12.6, -143.2, 1.8, VIOLETT, { licht: 16 });
    this.kristalle(-18.3, -15, -148.8, 1.6, TUERKIS, { licht: 14 });
    this.kristalle(-25.2, -9.6, -151, 1.7, TUERKIS, { normal: V(1, -0.4, 0), licht: 12 });
    this.kristalle(-19.4, -8, -143, 1.9, VIOLETT, { normal: V(-0.5, -1, 0), licht: 12 });
    this.torKammer = this.schottwand(-158.6, 1);
  }

  // Metallschott, das einen Felsgang rund um ein Tor verschließt
  schottwand(z, seite) {
    const M = this.M;
    this.ebene = -18;
    for (const s of [-1, 1]) this.block(-22 + s * 6.4, -18.5, z, 6.6, 12.5, 0.8, M.platte);
    this.block(-22, -13.1, z, 6.4, 7, 0.8, M.platte, false);
    for (const s of [-1, 1]) {
      dazu(this.szene, box(0.5, 8, 1.3), M.dunkel, -22 + s * 3.9, -14, z);
      dazu(this.szene, quader(0.1, 3.4, 1.36), M.orange, -22 + s * 3.9, -14.6, z, 0, 0, 0, false);
    }
    dazu(this.szene, box(8.4, 0.6, 1.3), M.dunkel, -22, -10.6, z);
    this.licht(-22, -12.4, z + seite * 2.4, 16, 12, WARM);
    return this.tor(-22, z, 'x', { massiv: true });
  }

  baueKammer() {
    const M = this.M, S = this.szene, { x: ax, z: az, r, y } = ARENA;
    const boden = dazu(S, weltUV(new THREE.CircleGeometry(39, 72).rotateX(-Math.PI / 2), 19, ax, 0, az), M.riss, ax, y, az, 0, 0, 0, false);
    this.trefferObjekte.push(boden);
    const schale = this.fels(hoehlenschale({
      x: ax, y: y + 7, z: az, rx: 38, ry: 23, rz: 37, tief: 6, breit: 130, hoch: 44, runde: 2.6, kachel: 6,
      loch: (px, py, pz) => Math.abs(px - ax) < 6.6 && py < -10.4 && (pz > -160 || pz < -212),
      frei: (px, py, pz) => (Math.abs(px - ax) < 12 && py < -4 && (pz > -166 || pz < -206) ? 0.25 : 1),
    }), M.wand);
    schale.castShadow = false;
    this.torKammer.arena = true;

    // Pylonenring mit Verbindungsträgern
    const n = 12, ring = r + 2.2, punkt = (i, q = ring) => {
      const w = ((i + 0.5) / n) * Math.PI * 2;
      return [ax + Math.sin(w) * q, az + Math.cos(w) * q, w];
    };
    for (let i = 0; i < n; i++) {
      const [x, z, w] = punkt(i);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = w + Math.PI;
      S.add(g);
      dazu(g, box(3.2, 0.9, 3, 0.15), M.platte, 0, 0.45, 0);
      dazu(g, box(2.1, 10.6, 1.9, 0.2), M.platte, 0, 5.3, 0);
      dazu(g, box(2.4, 1.1, 2.2, 0.2), M.dunkel, 0, 10.7, 0);
      for (const s of [-1, 1]) {
        dazu(g, box(0.42, 11.4, 2.2, 0.1), M.dunkel, s * 0.98, 5.7, 0.05);
        dazu(g, quader(0.1, 3.2, 0.08), M.orange, s * 0.5, 7.7, 1.0, 0, 0, 0, false);
        dazu(g, box(0.5, 3, 0.7), M.dunkel, s * 1.5, 1.6, 0.3, 0, 0, s * 0.35);
      }
      dazu(g, new THREE.CylinderGeometry(0.42, 0.42, 0.1, 4).rotateX(Math.PI / 2), M.orange, 0, 3.7, 1.0, 0, 0, 0, false);
      dazu(g, quader(1.5, 0.12, 0.08), M.orange, 0, 0.62, 1.52, 0, 0, 0, false);
      this.hoefe.dazu(x - Math.sin(w) * 1.3, y + 7.7, z - Math.cos(w) * 1.3, WARM, 4.4, 0.26);
      if (i % 2 === 0) this.licht(x - Math.sin(w) * 2.4, y + 5.6, z - Math.cos(w) * 2.4, 34, 17, WARM);
      const [x2, z2] = punkt(i + 1), l = Math.hypot(x2 - x, z2 - z), T = new THREE.Group();
      T.position.set((x + x2) / 2, y + 7.4, (z + z2) / 2);
      T.rotation.y = Math.atan2(x2 - x, z2 - z) + Math.PI / 2;
      S.add(T);
      dazu(T, box(l - 2, 0.45, 1.2), M.dunkel, 0, 0.9, 0);
      dazu(T, box(l - 2, 0.45, 1.2), M.dunkel, 0, -0.5, 0);
      dazu(T, box(l - 2, 1.1, 0.5), M.platte, 0, 0.2, 0);
      for (const s of [-1, 1]) for (const k of [-1, 0, 1]) dazu(T, quader(1.7, 0.1, 0.06), M.orange, k * l * 0.24, 0.35, s * 0.3, 0, 0, 0, false);
    }
    // Kristalle zwischen den Pylonen, an Wänden und Decke
    schale.updateMatrixWorld();
    const sucher = new THREE.Raycaster();
    const anWand = (dx, dy, dz, h, f, optionen) => {
      sucher.set(V(ax, y + 6, az), V(dx, dy, dz).normalize());
      const t = sucher.intersectObject(schale)[0];
      if (!t) return;
      this.kristalle(t.point.x, t.point.y, t.point.z, h, f, { normal: t.face.normal.clone().add(V(0, -0.5, 0)), schatten: false, ...optionen });
      this.brocken(t.point.x, t.point.y, t.point.z, h * 0.24);
    };
    for (let i = 0; i < n; i++) {
      const w = (i / n) * Math.PI * 2;
      if (Math.abs(Math.sin(w)) < 0.2) continue;
      const f = i % 2 ? TUERKIS : VIOLETT, q = r + 1.8 + (i % 3);
      this.kristalle(ax + Math.sin(w) * q, y - 0.3, az + Math.cos(w) * q, 3.2 + (i % 4), f, { licht: 46, weite: 24, anzahl: 9, normal: V(-Math.sin(w) * 0.25, 1, -Math.cos(w) * 0.25) });
      anWand(Math.sin(w + 0.2), 0.16 + (i % 3) * 0.2, Math.cos(w + 0.2), 9 + (i % 3) * 2.5, i % 2 ? VIOLETT : TUERKIS, { anzahl: 11, radius: 1.25, spreiz: 0.5 });
    }
    for (const [w, d] of [[0.7, 15], [2.5, 16], [3.9, 15], [5.5, 17]]) anWand(Math.sin(w) * d, 15, Math.cos(w) * d, 9, w > 3 ? TUERKIS : VIOLETT, { anzahl: 10, radius: 1, licht: 60, weite: 30 });
    for (let i = 0; i < 44; i++) {
      const w = this.zufall() * 6.28, d = 25.6 + this.zufall() * 6;
      if (Math.abs(Math.sin(w)) * d > 4) this.brocken(ax + Math.sin(w) * d, y - 0.1, az + Math.cos(w) * d, 0.3 + this.zufall() * 0.9);
    }
    this.ebene = y;
    this.vorrat(ax - 17, az + 14, 28);
    this.vorrat(ax + 17, az - 14, 28);
    this.licht(ax, y + 15, az, 160, 48, 0x86b8ff);

    this.torAusgang = this.schottwand(-213.4, -1);
    this.kollisionsBox(ax - 9, -24, -232, ax - 3.4, 0, -214.2);
    this.kollisionsBox(ax + 3.4, -24, -232, ax + 9, 0, -214.2);
    const gang = this.fels(hoehlengang([ax, -15.4, -212.6], [ax, -16.6, -236], 5.6, 5.4, { tief: 1.4 }), M.felsBeidseitig);
    gang.castShadow = false;
    dazu(S, weltUV(quader(12, 0.4, 24), 5), M.weg, ax, -18.18, -225, 0, 0, 0, false);
    this.licht(ax, -14.4, -224, 26, 16, 0xff7a40);
    this.waechter = new Kristallwaechter(this, ARENA);
    this.feinde.push(this.waechter);
    for (const m of this.waechter.trefferMeshes) this.trefferObjekte.push(m);
  }

  // ================================================================ Kulisse
  baueKulisse() {
    const M = this.M, z = this.zufall;
    // Riesenkristalle aus der Tiefe
    for (const [x, zz, h, f, l] of [[24, -6, 33, TUERKIS, 1], [27, -51, 39, TUERKIS, 1], [-13, -56, 27, VIOLETT, 1], [-34, -46, 40, TUERKIS, 1], [-38, -74, 33, VIOLETT, 1], [4, -72, 13, TUERKIS, 0], [70, -58, 34, VIOLETT, 1], [70, -96, 36, TUERKIS, 1], [44, -127, 32, VIOLETT, 1], [2, -128, 35, TUERKIS, 1], [-46, -114, 19, TUERKIS, 1], [20, 6, 13, VIOLETT, 1], [-20, 2, 16, VIOLETT, 1], [72, -28, 24, TUERKIS, 1], [14, -118, 9, VIOLETT, 0], [32, -30, 11, VIOLETT, 1], [44, -5, 16, VIOLETT, 0], [30, -66, 11, VIOLETT, 1], [-6, -84, 10, VIOLETT, 1]]) {
      const y = Math.max(talHoehe(x, zz), WASSER - 1);
      this.kristalle(x, y - 1, zz, h, f, { radius: h * (h > 25 ? 0.085 : 0.13), anzahl: 9, spreiz: h > 25 ? 0.3 : 0.55, licht: l ? Math.min(h, 24) * 9 : 0, weite: Math.min(h, 26) * 1.9 + 8 });
      for (let i = 0; i < 3; i++) this.brocken(x + (z() - 0.5) * h * 0.5, y, zz + (z() - 0.5) * h * 0.5, 1 + z() * 2.4);
    }
    // Wand- und Deckenkristalle: Strahlen aus der Höhlenmitte suchen die Wand
    this.szene.updateMatrixWorld(true);
    const strahl = new THREE.Raycaster(), n = V(0, 0, 0);
    for (let i = 0; i < 74; i++) {
      const w = i * 2.39996 + z() * 0.4, h = -0.42 + 1.25 * ((i * 0.618) % 1);
      const mitte = V(6 + (z() - 0.5) * 20, -2, -62 + (z() - 0.5) * 80);
      strahl.set(mitte, V(Math.sin(w), h, Math.cos(w)).normalize());
      const t = strahl.intersectObject(this.schale)[0];
      if (!t) continue;
      // Sichtachse und Wege freihalten
      if (Math.hypot(t.point.x, t.point.y, t.point.z - 20) < 13 || Math.hypot(t.point.x + 22, t.point.y + 9, t.point.z + 140) < 10) continue;
      n.copy(t.face.normal).lerp(V(0, 0.35, 0), 0.25).normalize();
      const gross = 5.5 + z() * 9;
      this.brocken(t.point.x, t.point.y, t.point.z, gross * 0.34);
      this.kristalle(t.point.x, t.point.y, t.point.z, gross, i % 5 < 2 ? TUERKIS : VIOLETT, { normal: n, anzahl: 9, radius: gross * 0.13, spreiz: 0.8, schatten: false, licht: i % 3 === 0 ? 70 : 0, weite: 26 });
    }
    // Felsbögen und ferne Säulen
    for (const [a, b, h, d] of [[[-60, -10, -98], [70, -8, -114], 25, 4.6], [[-60, -12, -58], [-14, -16, -76], 6, 2.6], [[34, -14, -128], [74, -6, -104], 8, 3], [[60, -16, -44], [74, -10, -70], 5, 2.4]]) this.fels(felsbogen(a, b, h, d), M.wand, false);
    for (const [x, zz, r, y0, y1] of [[-44, -26, 6, -32, 20], [-48, -90, 7, -32, 26], [14, -138, 6, -34, 8], [66, -76, 6, -30, -8], [30, 8, 6, -32, -6], [-28, -10, 5, -32, -9]]) this.fels(felsinsel(x - r, x + r, zz + r, zz - r, y1, y1 - y0, { schwund: -0.35, ausschlag: 3 }), M.fels, false);
    for (let i = 0; i < 130; i++) {
      const zz = 14 - z() * 156, s = z() < 0.5 ? -1 : 1, x = flussMitte(zz) + s * (6.5 + z() * 14), y = talHoehe(x, zz);
      this.brocken(x, y + 0.1, zz, 0.5 + z() * 2);
      if (i % 5 === 0) this.kristalle(x + 2, y, zz + 1, 1.6 + z() * 3, i % 2 ? TUERKIS : VIOLETT, { schatten: false, anzahl: 6 });
    }
    // Verlassene Nebenplattform am Ostufer
    const y = -19;
    this.fels(felsinsel(-6, 8, -40, -52, y - 0.4, 12, { schwund: 0.05, ausschlag: 1.5 }), M.fels, false);
    dazu(this.szene, weltUV(quader(12, 0.4, 9), 4), M.deck, 1, y - 0.2, -46);
    dazu(this.szene, box(4.4, 2.6, 3.2, 0.2), M.platte, -2, y + 1.3, -47.6);
    dazu(this.szene, quader(2.8, 1.1, 0.1), M.fenster, -2, y + 1.4, -45.95, 0, 0, 0, false);
    this.hoefe.dazu(-2, y + 1.4, -45.4, WARM, 5, 0.3);
    this.licht(-1, y + 2, -44, 40, 18, WARM);
    for (const x of [-4.6, 0.8, 6.4]) this.laterne(x, y, -42, { licht: false });
  }

  baueStimmung() {
    this.teilchen.push(
      new Schwebeteilchen(this.szene, { anzahl: 900, bereich: 34, farbe: 0xa8dcf0, groesse: 0.024, wind: [0.1, -0.04, 0.06], staerke: 0.5 }),
      new Schwebeteilchen(this.szene, { anzahl: 190, bereich: 30, farbe: 0x4ff0dc, groesse: 0.045, wind: [0.05, 0.22, 0.03], wirbel: 1.5, staerke: 0.75, funkeln: 1 }),
      new Schwebeteilchen(this.szene, { anzahl: 190, bereich: 30, farbe: 0xb070ff, groesse: 0.045, wind: [-0.05, 0.18, 0.05], wirbel: 1.5, staerke: 0.75, funkeln: 1 })
    );
    this.spiegelFluss = bodenSpiegel(this.szene, -30, 56, 20, -146, WASSER + 0.03, 0.45);
    this.spiegelKammer = bodenSpiegel(this.szene, ARENA.x - 34, ARENA.x + 34, ARENA.z + 28, ARENA.z - 28, ARENA.y + 0.02, 0.95);
  }

  // ================================================================ Physik
  grundHoehe(x, z) {
    return z < -156 ? ARENA.y : -500;
  }

  bodenHoehe(x, z, y) {
    let h = super.bodenHoehe(x, z, y);
    for (const b of this.baender) {
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      let best = Infinity, hoehe = 0;
      for (let i = 0; i < b.st.length - 1; i++) {
        const p = b.st[i], q = b.st[i + 1], dx = q.x - p.x, dz = q.z - p.z;
        const t = Math.min(1, Math.max(0, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz)));
        const d = Math.hypot(x - p.x - dx * t, z - p.z - dz * t) - (p.b + (q.b - p.b) * t) / 2;
        if (d < best) [best, hoehe] = [d, p.y + (q.y - p.y) * t];
      }
      if (best < 0.12 && hoehe <= y + 0.45 && hoehe > h) h = hoehe;
    }
    return h;
  }

  kollidieren(p, r, hoehe) {
    super.kollidieren(p, r, hoehe);
    if (p.z > -159 || p.z < -213 || Math.abs(p.x - ARENA.x) < 2.2) return;
    const dx = p.x - ARENA.x, dz = p.z - ARENA.z, d = Math.hypot(dx, dz), max = ARENA.r - r - 0.1;
    if (d <= max) return;
    p.x = ARENA.x + (dx / d) * max;
    p.z = ARENA.z + (dz / d) * max;
  }

  punktInWand(p) {
    if (super.punktInWand(p)) return true;
    return p.z < -158 && p.z > -214 && p.y < -4 && Math.hypot(p.x - ARENA.x, p.z - ARENA.z) > ARENA.r + 1;
  }

  flaechenSchaden(ort, radius, schaden, vomSpieler, ausgenommen) {
    super.flaechenSchaden(ort, radius, schaden, vomSpieler, ausgenommen);
    for (const k of this.instabil) if (!k.weg && k.ort.distanceTo(ort) < radius + 0.6) k.zuenden(0.4);
    for (const s of this.sperren) if (!s.weg && s.ort.distanceTo(ort) < radius + 0.8) this.sperreTreffen(s, schaden);
  }

  // ================================================================ Missionsablauf
  get geborgen() {
    return this.modulListe.filter((m) => m.geholt).length;
  }

  get auftrag() {
    switch (this.phase) {
      case 'bruecke': return 'Überquere die schmale Felsbrücke zum Außenposten.';
      case 'modul1': return `Berge das erste Energiemodul im Außenposten (${this.geborgen}/3).`;
      case 'haengebruecke': return 'Überquere die Hängebrücke zum Forschungsturm.';
      case 'modul2': return this.sperre.aus ? `Berge das Energiemodul im Labor (${this.geborgen}/3).` : 'Zerschieße die Kristalle, die das Labor am Turm versperren.';
      case 'abstieg': return 'Folge dem Laternenpfad hinab zum Kristallfeld.';
      case 'feld': return 'Durchquere das instabile Kristallfeld – halte Abstand zu flackernden Kristallen.';
      case 'fluss': return 'Überquere den Fluss über die westliche Felsbrücke.';
      case 'modul3': return `Berge das letzte Energiemodul auf der Radarplattform (${this.geborgen}/3).`;
      case 'pult': return 'Setze die drei Energiemodule in das Brückenpult ein.';
      case 'aufbau': return `Halte die Plattform, bis die Lichtbrücke steht – ${Math.floor(this.brueckenBau * 100)} %.`;
      case 'stollen': return 'Überquere die Lichtbrücke und erreiche die tiefste Forschungskammer.';
      case 'boss': return this.waechter.uebrig ? `Zerstöre die Kristallmodule (${4 - this.waechter.uebrig}/4).` : this.waechter.zustand === 'naehren' ? 'Zerstöre die drei Nährkristalle.' : 'Zerstöre das freigelegte Kristallherz.';
      case 'ausgang': return 'Verlasse die Kammer durch das hintere Tor.';
      default: return 'Kristallabgrund durchquert.';
    }
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten('hoehle');
    if (this.checkpoint !== 'start') {
      this.anzug('Checkpoint geladen. Alle Systeme bereit.', 3000);
      return;
    }
    this.anzug('Tiefe: 12,9 Kilometer. Natürliche Höhle, Ausdehnung über 160 Meter. Die Kristalle geben Energie ab – das Spektrum ist unbekannt.', 7500);
    this.nach(8, () => this.taven('Und mittendrin steht ein Turm. Wer baut hier unten einen Turm?', 5000));
    this.nach(3, () => this.hinweis('Schmale Felsbrücken: Lücken mit Anlauf überspringen. Bei einem Sturz zieht dich die Rettungsleine zurück – das kostet Energie.', 8000));
  }

  checkpointAnwenden(cp) {
    if (cp === 'start') return;
    const nehmen = (i) => {
      const m = this.modulListe[i];
      m.geholt = true;
      m.gruppe.visible = false;
      m.licht.intensity = 0;
    };
    const erledigt = (...ids) => ids.forEach((id) => this.ausgeloest.add(id));
    nehmen(0);
    erledigt('b1', 'c1', 'd1');
    this.torSetzen(this.torBruecke, true, true);
    this.gruen(this.hinweisSchirm);
    this.phase = 'modul2';
    this.spawn.set(41, -2, -25);
    this.spawnGier = Math.PI / 2;
    if (cp !== 'turm') {
      nehmen(1);
      erledigt('e1', 'e2', 'g1', 'g2', 'h1');
      for (const s of this.sperren) {
        s.weg = true;
        this.szene.remove(s.mesh);
      }
      this.trefferObjekte = this.trefferObjekte.filter((o) => !this.sperren.some((s) => s.mesh === o));
      this.sperre.aus = true;
      this.torSetzen(this.torPfad, true, true);
      this.phase = 'modul3';
      this.spawn.set(-10.6, -12, -100);
      this.spawnGier = -Math.PI / 2;
    }
    if (cp === 'kammer') {
      nehmen(2);
      erledigt('i1', 'o1', 'o2');
      this.brueckeFertig();
      this.phase = 'stollen';
      this.spawn.set(-22, -12, -139);
      this.spawnGier = Math.PI;
      this.torSetzen(this.torKammer, true, true);
    }
    this.sicher.copy(this.spawn);
    this.sicherAlt.copy(this.spawn);
  }

  modulNehmen(m) {
    if (m.geholt) return;
    m.geholt = true;
    m.gruppe.visible = false;
    m.licht.intensity = 0;
    spiele('aufnehmen');
    if (m.nr === 1) {
      this.phase = 'haengebruecke';
      this.gruen(this.hinweisSchirm);
      this.torSetzen(this.torBruecke, true);
      this.anzug('Energiemodul geborgen. Das Brückentor erkennt seine Signatur und gibt den Weg zum Turm frei.', 5500);
      this.nach(6.5, () => this.funk('PROTOKOLL 33 – DR. VOSS', '„Die Kristalle wachsen dort, wo wir gebohrt haben. Nicht zufällig. Sie wachsen auf uns zu.“', 7500));
    } else if (m.nr === 2) {
      this.phase = 'abstieg';
      this.torSetzen(this.torPfad, true);
      this.ausloesen('e2');
      this.anzug('Zweites Modul gesichert. Das Tor zum Laternenpfad ist offen.', 4500);
      this.nach(6, () => this.funk('PROTOKOLL 38 – DR. VOSS', '„Die Wartungsmaschinen tragen jetzt Kristalle. Niemand hat das programmiert. Der Vorstand nennt es Fehlfunktion. Ich nenne es Handschrift.“', 8500));
    } else {
      this.phase = 'pult';
      this.anzug('Alle drei Module geborgen. Das Brückenpult an der Südkante kann sie aufnehmen.', 5000);
      this.nach(6, () => this.funk('PROTOKOLL 41 – DR. VOSS', '„Wir hielten es für Gestein. Es sind Leitungen. Nerven. Wir haben nicht in Fels gebohrt.“', 7500));
    }
  }

  brueckeStarten() {
    this.phase = 'aufbau';
    this.gruen(this.brueckenSchirm);
    for (const m of this.steckplaetze) this.gruen(m);
    this.bruecke.visible = true;
    spiele('generator');
    this.spiel.kamera.schuetteln(0.4);
    this.station('Lichtbrücke wird aufgebaut. Energieanstieg zieht Einheiten an.', 5000);
    this.ausloesen('o1');
  }

  brueckeFertig() {
    this.brueckenBau = 1;
    this.bruecke.visible = true;
    this.bruecke.material.uniforms.fertig.value = 1;
    this.brueckenBox.aus = false;
    this.kante.aus = true;
    this.brueckenLicht.userData.staerke = this.brueckenLicht.intensity = 40;
  }

  bossBeginn() {
    this.phase = 'boss';
    this.torSetzen(this.torKammer, false);
    this.boss = this.waechter;
    this.waechter.aktivieren();
    this.nach(1.2, () => this.funk('KRISTALLWÄCHTER', '… Resonanz … fremd … Ihr … bohrt … Wir … wachsen …', 5500));
    this.nach(7, () => this.taven('Es redet. Natürlich redet es.', 3500));
    this.nach(3.4, () => this.hinweis('Vier Kristallmodule verstärken seine Angriffe: Rücken, Schultern, Unterarm und Helm. Zerstöre sie – die Reihenfolge bestimmst du!', 8500));
    this.nach(13, () => this.phase === 'boss' && this.waechter.uebrig && this.anzug('Analyse: Vor jedem Angriff glüht das zuständige Modul auf. In diesem Moment ist es besonders verwundbar.', 7000));
  }

  bossModulZerstoert(modul, uebrig) {
    const folge = { faecher: 'Sein Splitterfächer feuert nur noch eine Salve.', wellen: 'Er erzeugt nur noch eine einzelne Resonanzwelle.', sturm: 'Der zweite Klauenhieb fällt weg.', saat: 'Seine Kristallsaat ist deutlich schwächer.' }[modul.angriff];
    this.anzug(`${modul.name} zerstört. ${folge}`, 4500);
    if (!uebrig) this.nach(2.5, () => this.hinweis('Alle Module zerstört: Das violette Herz liegt frei! Nach jedem Angriff überlastet es – dann auf die Brust feuern.', 7000));
  }

  bossNaehrphase() {
    this.funk('KRISTALLWÄCHTER', '… Adern … öffnen … nähren …', 4000);
    this.hinweis('Drei Nährkristalle heilen ihn! Folge den Energiestrahlen und zerstöre sie.', 7000);
  }

  bossZusammenbruch() {
    this.anzug('Energiezufuhr unterbrochen. Er bricht zusammen – jetzt auf das Herz!', 4500);
  }

  bossBesiegt() {
    this.phase = 'ausgang';
    for (const f of this.feinde) if (!f.zerstoert && f !== this.waechter) f.schaden(9999);
    this.nach(2.5, () => {
      spiele('erfolg');
      this.taven('Kristallklar.', 2800);
    });
    this.nach(5, () => {
      this.torSetzen(this.torAusgang, true);
      this.torSetzen(this.torKammer, true);
      this.anzug('Hinteres Tor entriegelt. Der Gang dahinter führt steil nach unten. Die Temperatur steigt.', 6000);
    });
  }

  verlassen() {
    this.phase = 'sieg';
    this.spieler.siegen();
    spiele('erfolg');
    this.nach(1.5, () => this.taven('Nerven also. Dann weiß da unten längst jemand, dass ich komme.', 5000));
    this.nach(6, () => this.spiel.levelGeschafft());
  }

  beiFeindZerstoert() {}

  grafikUpdate(dt, spieler, kamera) {
    const z = kamera.position.z, spiegel = !!this.spiel.q.spiegel;
    this.spiegelFluss.visible = spiegel && z > -138;
    this.spiegelKammer.visible = spiegel && z < -157;
    for (const o of this.halle) o.visible = z > -152;
    super.grafikUpdate(dt, spieler, kamera);
  }

  grafikEntsorgen() {
    super.grafikEntsorgen();
    this.spiegelFluss.dispose();
    this.spiegelKammer.dispose();
  }

  // ================================================================ Update
  update(dt, spieler) {
    this.spieler = spieler;
    this.basisUpdate(dt, spieler);
    this.zeitgeberAktualisieren(dt);
    this.rettungsleine(dt, spieler, { unsicher: (p) => this.instabil.some((k) => !k.weg && k.ort.distanceTo(p) < 3.6) });
    const p = spieler.position, fx = this.spiel.effekte;

    switch (this.phase) {
      case 'bruecke':
        if (p.z < 4) this.ausloesen('b1');
        if (p.z < 8) this.einmal('verstaerkt', () => this.nach(1, () => this.hinweis('Kristallverstärkte Maschine: Der aufgesetzte Kristall schirmt sie ab. Zerschieß zuerst den Kristall!', 7000)));
        if (p.z < -14.5) {
          this.phase = 'modul1';
          this.ausloesen('c1');
          this.taven('Licht in den Fenstern. Aber keiner winkt.', 4000);
        }
        break;
      case 'haengebruecke':
        if (p.x > 13) this.ausloesen('d1');
        if (p.x > 38.6) {
          this.phase = 'modul2';
          this.spiel.checkpointErreicht?.('turm');
        }
        break;
      case 'modul2':
        if (p.x > 39.5) this.ausloesen('e1');
        if (p.x > 39.5) this.einmal('splitter', () => this.nach(1, () => this.hinweis('Splitterläufer stürmen heran und explodieren – auf Abstand ausschalten!', 6000)));
        break;
      case 'abstieg':
        if (p.y < -9.5) {
          this.phase = 'feld';
          this.anzug('Warnung: instabiles Kristallfeld. Bei Annäherung oder Beschuss entladen sich die Kristalle.', 6000);
          this.hinweis('Flackernde Kristalle explodieren – lock Gegner in ihre Nähe! Leuchtende Bodenadern entladen sich im festen Takt.', 8500);
        }
        break;
      case 'feld':
        if (p.z < -76) this.ausloesen('g1');
        if (p.z < -90) this.ausloesen('g2');
        if (p.x < 25) this.phase = 'fluss';
        break;
      case 'fluss':
        if (p.x < 20) this.ausloesen('h1');
        if (p.x < -9.8) {
          this.phase = 'modul3';
          this.spiel.checkpointErreicht?.('radar');
        }
        break;
      case 'modul3':
        if (p.x < -11.4) this.ausloesen('i1');
        break;
      case 'aufbau':
        this.brueckenBau = Math.min(1, this.brueckenBau + dt / 24);
        this.bruecke.material.uniforms.fertig.value = this.brueckenBau;
        this.brueckenLicht.intensity = this.brueckenBau * 40;
        if (this.brueckenBau > 0.5) this.ausloesen('o2');
        if (this.brueckenBau >= 1) {
          this.brueckeFertig();
          this.phase = 'stollen';
          this.torSetzen(this.torKammer, true);
          spiele('erfolg');
          this.taven('Eine Brücke aus Licht. Bloß nicht drüber nachdenken.', 4500);
        }
        break;
      case 'stollen':
        if (p.z < -137) this.einmal('kammer', () => this.spiel.checkpointErreicht?.('kammer'));
        if (p.z < -165) this.bossBeginn();
        break;
      case 'ausgang':
        if (p.z < -217) this.verlassen();
        break;
    }

    for (const k of this.instabil) k.update(dt, spieler);
    for (const f of this.felder) f.update(dt, spieler);
    for (const s of this.sperren) if (!s.weg) s.mat.emissiveIntensity += (1.6 - s.mat.emissiveIntensity) * Math.min(1, dt * 7);
    this.vorraeteAktualisieren(dt, spieler);
    this.toreAktualisieren(dt);
    this.bruecke.material.uniforms.zeit.value = this.zeit;
    this.schuessel.rotation.y += dt * 0.22;
    for (const m of this.modulListe) if (!m.geholt) {
      m.gruppe.rotation.y += dt * 1.2;
      m.gruppe.position.y = m.y + Math.sin(this.zeit * 2 + m.nr) * 0.06;
    }
    // Gischt am Fuß der Wasserfälle, Bodennebel in der Kammer
    if (p.z > -140) {
      for (const g of this.gischt) if (Math.random() < dt * 9) fx.partikelAusstossen(g.clone().add(V((Math.random() - 0.5) * 5, 0, Math.random() * 2)), 2, { farbe: 0x9fd8de, tempo: 2.4, leben: 1.8, groesse: 1.5, schwerkraft: 0.5 });
    } else if (p.z < -155 && Math.random() < dt * 6) {
      const w = Math.random() * 6.28;
      fx.partikelAusstossen(V(ARENA.x + Math.sin(w) * 24, ARENA.y + 0.4, ARENA.z + Math.cos(w) * 24), 2, { farbe: Math.random() < 0.5 ? 0x24485a : 0x34265a, tempo: 1, leben: 3, groesse: 1.5, schwerkraft: 0.3 });
    }
  }

  entsorgen() {
    umgebungStoppen();
  }
}

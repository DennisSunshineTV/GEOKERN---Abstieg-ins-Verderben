import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { StationsBasis } from './stationsBasis.js';
import { Geschuetzturm } from './feinde.js';
import { Lurch, Hecht } from './amphibien.js';
import { Hydrobestie } from './hydrobestie.js';
import { Wasserflaeche, BeweglichePlattform, Stromflaeche, Stromvorhang } from './wasser.js';
import { hoehlenschale, wasserNebel, wasserfall } from './kristalle.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import { felsTextur, betonTextur, gitterbodenTextur, paneelTextur, warnstreifenTextur, rostTextur, laborSchirmTextur, zufallsGenerator, mitRelief } from './texturen.js';
import { innenUmgebung, weltUV, lichtkegel, Schwebeteilchen, bodenSpiegel, felsbrocken, verdichten, STIMMUNG } from './grafik.js';
import { dazu, haengekabel } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 7 – FLUTKAMMER  (Kapitel II – Die vergessene Tiefe)
// Überflutete Forschungsanlage. Der Weg führt durchgehend nach −z:
//   A  Dammbecken (z 34 … −12): Pontons zum Schieberad, das Wehr drosseln
//   B  Pumpenhalle (z −30 … −126): zwei Pumpen starten, Halle entwässern,
//      versinkende Plattformen, drei Stromverteiler, Lastenaufzug,
//      Druckausgleich an der zentralen Druckschleuse
//   C  Flutkammer (z −146 … −232): Endboss HYDROBESTIE
// Checkpoints: start · halle · entwaessert · mast · schleuse · bestie
// Tiefes Wasser zieht die Rettungsleine, flaches Wasser bremst nur.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.06) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const zylinder = (r0, r1, h, n = 20, offen = false) => new THREE.CylinderGeometry(r1, r0, h, n, 1, offen);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const glatt = (t) => t * t * (3 - 2 * t);
const WARM = 0xffa04a;
const CYAN = 0x3ae6dc;
const PEGEL = { damm: -0.9, voll: 2.2, leer: -0.3, kammer: 5.45 };
const ARENA = { x: 0, z: -184, r: 46, y: 6 };
const LABORE = [{ x: -26, z: -38, seite: 1 }, { x: 27, z: -40, seite: -1 }]; // seite: Richtung des Stegs
const STUFEN = ['start', 'halle', 'entwaessert', 'mast', 'schleuse', 'bestie'];

// Versinkt im festen Takt; die Lampen warnen vorher
class Sinkplattform extends BeweglichePlattform {
  constructor(level, x, z, versatz) {
    super(level, x, 0, z, 3.6, 3.6);
    this.versatz = versatz;
    this.lampen = level.pontonBauen(this);
  }

  update(spieler) {
    const f = (this.level.zeit + this.versatz) % 8;
    const tief = f < 4.6 ? 0 : f < 5.5 ? glatt((f - 4.6) / 0.9) : f < 6.7 ? 1 : 1 - glatt((f - 6.7) / 1.3);
    this.oben = f < 3.9;
    const warnt = f > 3.4 && f < 5.5;
    this.lampen.emissive.set(warnt ? 0xff3010 : WARM);
    this.lampen.emissiveIntensity = warnt ? 1 + Math.sin(f * 24) * 1.5 + 1 : 1.35;
    this.bewegen(this.ort.x, tief * -2, this.ort.z, spieler);
  }
}

// Kampfplattform der Flutkammer: kann gerammt und unter Strom gesetzt werden
class Kampfplattform extends BeweglichePlattform {
  constructor(level, x, z, b, t) {
    super(level, x, ARENA.y, z, b, t, 0.7);
    this.lampen = level.M.orange.clone();
    this.strom = new Stromflaeche(level, 0, 0.03, 0, b, t, { eltern: this.gruppe });
    this.warnzeit = this.unten = this.sicherzeit = this.pause = 0;
    this.traegt = [];
  }

  rammen(warnzeit) {
    this.warnzeit = warnzeit;
    this.gerammt = true;
  }

  stromMelden(getroffen, warnzeit, dauer) {
    if (getroffen) this.strom.ausloesen(warnzeit, dauer);
    else this.sicherzeit = warnzeit + dauer;
  }

  update(dt, spieler) {
    const L = this.level;
    if (this.warnzeit > 0 && (this.warnzeit -= dt) <= 0) {
      this.unten = 6;
      L.gischtStoss(V(this.ort.x, PEGEL.kammer, this.ort.z), 90, 2);
      L.spiel.kamera.schuetteln(0.9);
      spiele('boss_stampfen');
      if (this.drauf(spieler.position, 0.6)) L.spielerVerletzen(spieler, 12, this.ort, 0);
    }
    const ziel = this.unten > 0 ? -1.15 : 0, hub = this.ort.y - this.ruhe.y;
    this.unten -= dt;
    const beben = this.warnzeit > 0 ? Math.sin(L.zeit * 45) * 0.025 : 0;
    this.bewegen(this.ort.x, this.ruhe.y + hub + klemme(ziel + beben - hub, -dt * 3.2, dt * 1.1), this.ort.z, spieler);
    for (const v of this.traegt) v.gruppe.position.y = this.ort.y;
    // Die Strömung über dem versunkenen Deck zehrt am Anzug
    this.pause -= dt;
    if (hub < -0.7 && this.pause <= 0 && this.drauf(spieler.position)) {
      this.pause = 1.1;
      L.spielerVerletzen(spieler, 6, this.ort, 0);
    }
    this.strom.update(dt, spieler);
    this.sicherzeit -= dt;
    const rot = this.warnzeit > 0 || this.strom.u.warnung.value > 0, sicher = this.sicherzeit > 0;
    this.lampen.emissive.set(rot ? 0xff2008 : sicher || this.strom.aktiv ? 0x28ffe0 : WARM);
    this.lampen.emissiveIntensity = rot ? 2.5 + Math.sin(L.zeit * 18) * 2 : sicher ? 3 : 1.35;
  }
}

export class Level7 extends StationsBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 7 – Flutkammer';
    this.phase = 'ventil';
    this.spawn = V(-2, 0, 30);
    this.spawnGier = Math.PI;
    this.zufall = zufallsGenerator(707);
    this.pegel = PEGEL.voll;
    this.drossel = 0; // 0 Wehr offen … 1 gedrosselt
    this.druck = 0;
    this.pumpen = [];
    this.verteiler = [];
    this.ventile = [];
    this.sinker = [];
    this.stromfelder = [];
    this.beweglich = [];
    this.raeder = [];
    this.gischt = []; // { ort, breite, damm }
    this.bereiche = { damm: [], halle: [], kammer: [] }; // durchscheinende Teile je Raum
    this.waten = 0;

    this.material();
    this.baueLicht();
    this.baueDammbecken();
    this.baueTunnel();
    this.baueHalle();
    this.baueLabore();
    this.baueHallenweg();
    this.baueAufzug();
    this.baueSchleuse();
    this.baueKammer();
    this.baueStimmung();

    const lurch = (x, y, z, ax, az) => () => new Lurch(this, V(x, y, z), V(ax, this.wasserHoehe(ax, az) - 0.6, az));
    const hecht = (x, z) => () => new Hecht(this, V(x, this.wasserHoehe(x, z) - 3, z));
    const drohne = (x, y, z) => () => this.drohne(x, y, z);
    const spaeher = (x, z, y) => () => this.spaeher(x, z, y);
    const turm = (x, y, z) => () => new Geschuetzturm(this, V(x, y, z), 0, { leben: 110 });
    this.gegner = {
      a1: [lurch(-1, 0, 12, 7, 6), lurch(1.5, 0, 21, 7.2, 21)],
      a2: [hecht(16, 17), drohne(22, 5, 1)],
      a3: [lurch(36, 0, 8, 31, 10), lurch(41, 0, 12, 41, 19.5), hecht(26, 18)],
      a4: [drohne(30, 5, 20), drohne(14, 5, 2)],
      c1: [spaeher(-9, -34, 3), spaeher(8, -36, 3), drohne(0, 8, -48)],
      d1: [lurch(-31.6, 3, -32.4, -38.5, -37), lurch(-28, 3, -45.9, -29, -51)],
      d2: [lurch(32.6, 3, -34.2, 39.5, -38), spaeher(29, -47.9, 3)],
      e1: [lurch(-4, 3, -36, -8, -45), lurch(5, 3, -35, 8, -46), hecht(8, -52), hecht(-9, -50)],
      f1: [lurch(-3, 0, -55, -8, -60), lurch(3.5, 0, -53, 9, -55)],
      f2: [lurch(-20, 0, -54.6, -25.6, -55), hecht(-13, -61)],
      g1: [lurch(-4, 0, -84, -9, -83), lurch(4, 0, -82, 9.5, -79), hecht(10, -76)],
      g2: [lurch(20, 0, -84, 26, -84), drohne(14, 6, -80)],
      g3: [lurch(-20, 0, -90, -26, -91), hecht(-12, -80)],
      h1: [drohne(-9, 8, -104), drohne(9, 9, -106), drohne(0, 11, -114)],
      i1: [spaeher(-7, -120, 6), spaeher(7, -119, 6), turm(0, 6, -122.6)],
      i2: [lurch(-8, 6, -115, -10, -107), lurch(8, 6, -115, 10, -107), lurch(3, 6, -118, 16, -115), drohne(-6, 11, -108)],
    };
    this.begegnungen = Object.fromEntries(Object.entries(this.gegner).map(([id, l]) => [id, () => l.map((f) => f())]));

    this.checkpointAnwenden(checkpoint);
    this.pegelSetzen(this.pegel);
    this.wehrSetzen();
    for (const o of [...this.tore.flatMap((t) => [...t.fluegel, t.sperre]), ...this.vorraete.map((v) => v.gruppe), ...this.raeder, this.zeiger]) o.userData.dynamisch = true;
    this.statischZusammenfassen(60);
  }

  // ================================================================ Material
  material() {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const leuchte = (farbe, staerke, grund = 0x202428) => std({ color: grund, emissive: farbe, emissiveIntensity: staerke });
    this.M = {
      fels: std({ ...mitRelief(felsTextur(61), 4.5), color: 0x5f7078, roughness: 0.72, metalness: 0.04 }),
      beton: std({ ...mitRelief(betonTextur(33, 4), 2.6), color: 0x84928f, roughness: 0.55, metalness: 0.08 }),
      moos: std({ ...mitRelief(betonTextur(35, 0), 3), color: 0x5f7a5c, roughness: 0.62, metalness: 0.05 }),
      deck: std({ ...mitRelief(betonTextur(29, 6), 1.2, 0.5), color: 0x4c545a, roughness: 0.3, metalness: 0.7 }),
      gitter: std({ ...mitRelief(gitterbodenTextur(), 4), color: 0x3a4146, roughness: 0.36, metalness: 0.75 }),
      rost: std({ ...mitRelief(rostTextur(70), 2.4), color: 0xe6c4a4, roughness: 0.6, metalness: 0.45 }),
      stahl: std({ ...mitRelief(rostTextur(71), 1.8), color: 0x8c959a, roughness: 0.42, metalness: 0.75 }),
      weiss: std({ ...mitRelief(paneelTextur(4, false), 2), color: 0x59626a, roughness: 0.4, metalness: 0.7 }),
      metall: std({ color: 0x5b646a, roughness: 0.35, metalness: 0.85 }),
      dunkel: std({ color: 0x20272b, roughness: 0.4, metalness: 0.8 }),
      kabel: std({ color: 0x12171a, roughness: 0.4, metalness: 0.5 }),
      kiste: std({ ...mitRelief(paneelTextur(2, false), 2), color: 0x555e64, roughness: 0.45, metalness: 0.7 }),
      gelb: std({ color: 0xb07d12, roughness: 0.42, metalness: 0.35 }),
      strich: std({ color: 0xc08a18, roughness: 0.5, metalness: 0.3 }),
      warn: std({ map: warnstreifenTextur(), roughness: 0.5 }),
      orange: leuchte(0xff9c3c, 1.35, 0x402410),
      tuerkis: leuchte(0x34d8d0, 0.95, 0x0c3438),
      pflanze: std({ color: 0x1c7a58, emissive: 0x20d8a0, emissiveIntensity: 0.55, roughness: 0.4, side: THREE.DoubleSide }),
      schirm: std({ color: 0x04161a, emissive: 0xffffff, emissiveMap: laborSchirmTextur(7), emissiveIntensity: 1.2 }),
      glas: std({ color: 0x8ff4ea, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.17, envMapIntensity: 2, depthWrite: false }),
      tank: std({ color: 0x18b0a4, emissive: 0x0c8078, emissiveIntensity: 0.5, transparent: true, opacity: 0.3, depthWrite: false }),
    };
    this.M.warn.map.repeat.set(3, 1);
    this.M.deck.userData.detail = [0.35, 0.22, 0.55, 0.35];
  }

  baueLicht() {
    STIMMUNG.nass.value = 0.6;
    const f = 0x1f5662;
    this.szene.background = new THREE.Color(f);
    this.szene.fog = new THREE.FogExp2(f, 0.0105);
    wasserNebel(this.szene.fog);
    this.himmel = innenUmgebung(this.spiel.renderer, { oben: 0x24485a, wand: 0x16323c, unten: 0x0a3434, band: 0xffa850, helligkeit: 5, zweitband: 0x40e8dc });
    this.szene.environment = this.himmel.umgebung;
    this.szene.environmentIntensity = 0.85;
    this.bild = { belichtung: 1.2, kontrast: 1.14, saettigung: 1.12, schatten: 0xc8ecff, lichter: 0xfff0dc, vignette: 0.36 };
    this.hemi = new THREE.HemisphereLight(0x9ed4e6, 0x2a7f7c, 1.55);
    const sonne = new THREE.DirectionalLight(0xc4e4ff, 2);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    Object.assign(sonne.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 130 });
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.05;
    this.szene.add(this.hemi, sonne, sonne.target);
    this.sonne = sonne;
  }

  // ================================================================ Bauhilfen
  poller(x, y, z, licht = false) {
    const M = this.M, S = this.szene;
    dazu(S, box(1, 0.3, 1), M.dunkel, x, y + 0.15, z);
    this.trefferObjekte.push(dazu(S, box(0.8, 1.3, 0.8, 0.12), M.weiss, x, y + 0.7, z));
    dazu(S, box(0.92, 0.22, 0.92, 0.08), M.dunkel, x, y + 1.36, z);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      dazu(S, box(0.4, 0.66, 0.08), M.dunkel, x + a * 0.41, y + 0.8, z + b * 0.41, 0, a ? Math.PI / 2 : 0, 0);
      dazu(S, quader(0.22, 0.5, 0.06), M.orange, x + a * 0.44, y + 0.8, z + b * 0.44, 0, a ? Math.PI / 2 : 0, 0, false);
    }
    this.kollisionsBox(x - 0.46, y, z - 0.46, x + 0.46, y + 1.4, z + 0.46);
    this.hoefe.dazu(x, y + 0.8, z, WARM, 2.2, 0.2);
    if (licht) this.licht(x, y + 1.9, z, 13, 12, WARM);
  }

  // Gitterroste mit gelb lackiertem Rahmen auf einem Deck
  roste(y, liste) {
    for (const [x, z, b, t] of liste) {
      dazu(this.szene, weltUV(quader(b, 0.03, t), 1.7, x, 0, z), this.M.gitter, x, y + 0.014, z, 0, 0, 0, false);
      for (const s of [-1, 1]) {
        dazu(this.szene, quader(b + 0.3, 0.02, 0.14), this.M.strich, x, y + 0.02, z + s * (t / 2 + 0.07), 0, 0, 0, false);
        dazu(this.szene, quader(0.14, 0.02, t), this.M.strich, x + s * (b / 2 + 0.07), y + 0.02, z, 0, 0, 0, false);
      }
    }
  }

  // Geländer mit Leuchtkästen am mittleren Holm
  reling(x0, z0, x1, z1, y) {
    this.gelaender(x0, z0, x1, z1, y);
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(l / 4.5), quer = Math.abs(x1 - x0) < 0.01;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      dazu(this.szene, box(0.9, 0.26, 0.14), this.M.gelb, x, y + 0.6, z, 0, quer ? Math.PI / 2 : 0, 0, false);
      dazu(this.szene, quader(0.68, 0.13, 0.18), this.M.orange, x, y + 0.6, z, 0, quer ? Math.PI / 2 : 0, 0, false);
      this.hoefe.dazu(x, y + 0.6, z, WARM, 1.5, 0.22);
    }
  }

  // Rohrleitung mit verschraubten Flanschen entlang eines Linienzugs
  rohr(punkte, r, mat = this.M.rost, abstand = 5) {
    const kurve = new THREE.CatmullRomCurve3(punkte.map((p) => V(...p)), false, 'centripetal'), l = kurve.getLength();
    dazu(this.szene, weltUV(new THREE.TubeGeometry(kurve, Math.ceil(l / 0.7), r, 20), 4), mat);
    const n = Math.max(1, Math.round(l / abstand)), q = new THREE.Quaternion();
    for (let i = 0; i <= n; i++) {
      const o = kurve.getPointAt(i / n);
      q.setFromUnitVectors(V(0, 1, 0), kurve.getTangentAt(i / n));
      for (const s of [-0.16, 0.16]) {
        const f = dazu(this.szene, zylinder(r * 1.2, r * 1.2, 0.22, 24), mat, 0, 0, 0);
        f.quaternion.copy(q);
        f.position.copy(V(0, s, 0).applyQuaternion(q).add(o));
      }
      for (let k = 0; k < 14; k++) {
        const w = (k / 14) * Math.PI * 2, b = dazu(this.szene, zylinder(0.055 * Math.sqrt(r) + 0.02, 0.055 * Math.sqrt(r) + 0.02, 0.72, 6), this.M.dunkel, 0, 0, 0, 0, 0, 0, false);
        b.quaternion.copy(q);
        b.position.copy(V(Math.cos(w) * r * 1.12, 0, Math.sin(w) * r * 1.12).applyQuaternion(q).add(o));
      }
    }
  }

  // Aufbauten einer kleinen schwimmenden Plattform; liefert das Lampenmaterial
  pontonBauen(p) {
    const M = this.M, g = p.gruppe, { b, t } = p, lampe = M.orange.clone();
    const d = dazu(g, box(b, 0.3, t), M.deck, 0, -0.15, 0);
    dazu(g, weltUV(quader(b - 0.7, 0.03, t - 0.7), 1.7), M.gitter, 0, 0.012, 0, 0, 0, 0, false);
    for (const s of [-1, 1]) {
      dazu(g, quader(b, 0.22, 0.08), M.warn, 0, -0.14, s * (t / 2 + 0.02));
      dazu(g, quader(0.08, 0.22, t), M.warn, s * (b / 2 + 0.02), -0.14, 0);
      dazu(g, zylinder(0.34, 0.34, t - 0.3, 14), M.stahl, s * (b / 2 - 0.5), -0.55, 0, Math.PI / 2);
      for (const k of [-1, 1]) {
        dazu(g, box(0.34, 0.16, 0.34), M.dunkel, s * (b / 2 - 0.2), 0.04, k * (t / 2 - 0.2));
        dazu(g, quader(0.2, 0.1, 0.2), lampe, s * (b / 2 - 0.2), 0.14, k * (t / 2 - 0.2), 0, 0, 0, false);
        dazu(g, quader(0.8, 0.09, 0.05), lampe, k * b * 0.25, -0.14, s * (t / 2 + 0.07), 0, 0, 0, false);
      }
    }
    p.pruefen(d);
    verdichten(g, { d });
    return lampe;
  }

  handrad(x, y, z, r = 0.55, drehung = 0) {
    const M = this.M, g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = drehung;
    const rad = new THREE.Group();
    g.add(rad);
    dazu(rad, new THREE.TorusGeometry(r, 0.07, 10, 28), M.gelb);
    for (const w of [0, 1, 2]) dazu(rad, zylinder(0.035, 0.035, r * 2, 8), M.gelb, 0, 0, 0, 0, 0, (w * Math.PI) / 3);
    dazu(rad, zylinder(0.12, 0.12, 0.24, 12), M.dunkel, 0, 0, 0, Math.PI / 2);
    this.szene.add(g);
    this.raeder.push(g);
    return { rad, drehen: 0 };
  }

  // Runde Deckenöffnung mit Glaskuppel, Mond und Lichtbahnen
  oberlicht(x, y, z, r, liste, ziel, mondVersatz = [0, 0]) {
    const M = this.M, S = this.szene;
    const himmel = dazu(S, new THREE.CircleGeometry(r * 2.6, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3d7ea0, fog: false }), x, y + 22, z, 0, 0, 0, false);
    const mond = dazu(S, new THREE.SphereGeometry(r * 0.24, 28, 20), new THREE.MeshBasicMaterial({ color: 0xf2fbff, fog: false }), x + mondVersatz[0], y + 15, z + mondVersatz[1], 0, 0, 0, false);
    this.hoefe.dazu(mond.position.x, mond.position.y, mond.position.z, 0xbfe8ff, r * 1.5, 0.4);
    for (const [q, h, d] of [[1, 0, 0.55], [1.12, -0.7, 0.45], [0.72, r * 0.24, 0.2], [0.36, r * 0.32, 0.18]]) dazu(S, new THREE.TorusGeometry(r * q, d, 8, 56).rotateX(Math.PI / 2), M.stahl, x, y + h, z);
    for (let i = 0; i < 7; i++) {
      const t = dazu(S, new THREE.TorusGeometry(r, 0.2, 6, 28, Math.PI), M.stahl, x, y, z, 0, (i / 7) * Math.PI, 0);
      t.scale.y = 0.35;
    }
    const o = V(x + mondVersatz[0] * 0.5, y + 8, z + mondVersatz[1] * 0.5), l = o.distanceTo(ziel);
    const kegel = [lichtkegel(o, l, r * 1.5, 0x9fdcf0, 0.3, ziel), lichtkegel(o, l, r * 0.7, 0xd4f4ff, 0.26, ziel)];
    S.add(...kegel);
    liste.push(...kegel, himmel, mond);
    this.licht(x, y - 4, z, 420, 70, 0xaee0f4);
  }

  brocken(x, y, z, g) {
    dazu(this.szene, weltUV(felsbrocken(g, Math.floor(this.zufall() * 8)), 5, x, y, z), this.M.fels, x, y, z, this.zufall() * 0.4, this.zufall() * 6, this.zufall() * 0.4);
  }

  // Betonwand quer zum Weg mit Durchgang für ein Schleusentor
  torwand(z, x0, x1, y0, y1, tx, ty, dicke = 1.6) {
    const M = this.M;
    this.block((x0 + tx - 3.1) / 2, y0, z, tx - 3.1 - x0, y1 - y0, dicke, M.beton, true, false);
    this.block((x1 + tx + 3.1) / 2, y0, z, x1 - tx - 3.1, y1 - y0, dicke, M.beton, true, false);
    this.block(tx, ty + 4.9, z, 6.2, y1 - ty - 4.9, dicke, M.beton, true, false);
    if (ty > y0) this.block(tx, y0, z, 6.2, ty - y0 - 0.05, dicke, M.beton, true, false);
  }

  // Achteckiger Rahmen mit Leuchten rund um ein Tor
  portal(x, y, z, seite) {
    const M = this.M, S = this.szene, ringe = [[4.4, 6.2, 0.9], [3.8, 5.6, 1.5]];
    for (const [b, h, t] of ringe) {
      const form = new THREE.Shape(), innen = new THREE.Path();
      const eck = (f, bb, hh, k) => [[-bb, 0], [-bb, hh - k], [-bb + k, hh], [bb - k, hh], [bb, hh - k], [bb, 0]].forEach((p, i) => (i ? f.lineTo(...p) : f.moveTo(...p)));
      eck(form, b, h, 1.7);
      eck(innen, b - 0.75, h - 0.7, 1.4);
      form.holes.push(innen);
      const g = new THREE.ExtrudeGeometry(form, { depth: t, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
      dazu(S, weltUV(g, 3), b > 4 ? M.beton : M.weiss, x, y, seite > 0 ? z : z - t);
    }
    const v = z + seite * 1.72;
    dazu(S, box(2, 0.4, 0.3), M.dunkel, x, y + 5.25, v);
    dazu(S, quader(1.7, 0.2, 0.34), M.orange, x, y + 5.25, v + seite * 0.02, 0, 0, 0, false);
    this.hoefe.dazu(x, y + 5.25, v + seite * 0.4, WARM, 4, 0.35);
    for (const s of [-1, 1]) {
      dazu(S, box(0.36, 0.9, 0.3), M.dunkel, x + s * 3.45, y + 2.6, v);
      dazu(S, quader(0.18, 0.66, 0.34), M.orange, x + s * 3.45, y + 2.6, v + seite * 0.02, 0, 0, 0, false);
      this.hoefe.dazu(x + s * 3.45, y + 2.6, v + seite * 0.4, WARM, 2.4, 0.35);
    }
    this.licht(x, y + 4.2, z + seite * 3, 24, 15, WARM);
  }

  // ================================================================ A Dammbecken
  baueDammbecken() {
    const M = this.M, S = this.szene;
    this.fels(hoehlenschale({
      x: 17, y: 8, z: 12, rx: 38, ry: 29, rz: 29, tief: 5, breit: 112, hoch: 42,
      loch: (x, y, z) => (y > 27 && Math.hypot(x - 33, z - 4) < 12.5) || (z < -10 && Math.abs(x + 3.5) < 6 && y > 0 && y < 11),
      frei: (x, y, z) => (y > 18 && Math.hypot(x - 33, z - 4) < 18 ? 0.15 : x < -4 ? 0.3 : 1),
    }), M.fels).castShadow = false;
    this.oberlicht(33, 31, 4, 11, this.bereiche.damm, V(22, -2, 10), [4, -5]);

    // Betondeck mit Treppe zum Tunnel
    this.deckBauen(-9, 4.5, 34, 2, 0, M.orange);
    this.block(-2.25, -9, 18, 13, 8.4, 31.6, M.moos, false);
    for (const x of [-8.6, 4.15]) dazu(S, quader(0.28, 0.02, 31.4), M.strich, x, 0.012, 18, 0, 0, 0, false);
    for (let i = 0; i < 12; i++) {
      const z = 2 - (i + 0.5) * (8 / 12), h = (i + 1) * 0.25;
      dazu(S, box(6, 0.12, 0.74, 0.03), M.gitter, -3.5, h - 0.06, z);
      dazu(S, quader(6, 0.03, 0.08), M.strich, -3.5, h - 0.01, z + 0.33, 0, 0, 0, false);
      this.kollisionsBox(-6.5, h - 0.5, z - 0.34, -0.5, h, z + 0.34);
    }
    this.block(-3.5, -4, -2.6, 5.6, 4.4, 6.6, M.moos, false);
    for (const x of [-6.7, -0.3]) {
      dazu(S, box(0.3, 0.6, 9, 0.05), M.dunkel, x, 1.35, -2, Math.atan2(3, 8));
      for (const h of [0.6, 1.1]) dazu(S, zylinder(0.05, 0.05, 8.6, 8), M.gelb, x, 1.5 + h, -2, Math.PI / 2 + Math.atan2(3, 8), 0, 0, false);
      for (let i = 0; i < 6; i++) dazu(S, quader(0.08, 1.15, 0.08), M.gelb, x, 0.35 + i * 0.55 + 0.4, 1.4 - i * 1.45, 0, 0, 0, false);
      this.kollisionsBox(x - 0.15, 0, -6, x + 0.15, 4.2, 2);
    }
    this.block(-3.5, -4, -8.8, 10, 6.95, 5.6, M.moos);
    dazu(S, weltUV(quader(10, 0.06, 5.6), 3), M.deck, -3.5, 2.98, -8.8);
    dazu(S, weltUV(quader(5, 0.03, 4), 1.7), M.gitter, -3.5, 3.015, -8.6, 0, 0, 0, false);
    this.roste(0, [[-2.2, 8, 4.6, 4], [-2.2, 14.6, 4.6, 4], [-2.2, 21.2, 4.6, 4], [-2.2, 27.8, 4.6, 4], [2.6, 12, 2, 6]]);
    this.reling(-8.4, -6.1, -6.8, -6.1, 3);
    this.reling(-0.2, -6.1, 1.4, -6.1, 3);
    this.reling(1.4, -6.1, 1.4, -11, 3);
    this.reling(-8.4, -6.1, -8.4, -11, 3);
    this.ebene = 3;
    this.torwand(-12, -22, 7.4, -6, 26, -3.5, 3);
    this.torTunnel = this.tor(-3.5, -12, 'x', { massiv: true });
    this.portal(-3.5, 3, -11.2, 1);

    // Hinteres Zugangstor (aus dem Kristallabgrund) und Reling
    this.ebene = 0;
    this.torwand(33.6, -22, 20, -6, 30, -2, 0);
    this.tor(-2, 33.4, 'x', { massiv: true });
    this.licht(-2, 4.6, 30.4, 16, 13, WARM);
    this.block(-9.8, -6, 11, 1.4, 34, 47, M.beton, true, false);
    for (let z = 28; z > -10; z -= 9) this.block(-8.9, 0, z, 0.9, 26, 1.6, M.beton, true, false);
    for (const [x0, z0, x1, z1] of [[4.3, 32.6, 4.3, 16.6], [4.3, 7.7, 4.3, 2.2], [-8.4, 2.2, -6.8, 2.2], [-0.2, 2.2, 4.3, 2.2]]) this.reling(x0, z0, x1, z1, 0);
    for (const [x, z, l] of [[3.8, 17.1, 1], [3.8, 7.2, 1], [-7.6, 2.8, 1], [0.6, 2.8, 0], [3.8, 26, 0]]) this.poller(x, 0, z, !!l);
    this.kistenstapel(-6.6, 25.5, 0.2);
    this.kistenstapel(-6.8, 16.4, 1.4);
    this.kistenstapel(1.4, 26.4, 1.5, false);
    this.vorrat(-7, 9.6, 0);

    // Große Rohre über dem Deck
    this.rohr([[-7.6, -7, 21], [-7.6, 5, 21], [-7, 9.4, 18], [-6.6, 10.4, 12], [-6.6, 10.4, -11]], 1.25);
    this.rohr([[-7.6, 13, 32], [-7.4, 13.4, 14], [-4, 13.6, 2], [6, 13.8, -4], [9, 13.8, -12]], 1, M.rost, 6);
    this.kreise.push({ x: -7.6, z: 21, r: 1.5, oben: 99, aus: false });
    this.rohr([[-8.4, 6.6, 33], [-8.4, 6.6, -11]], 0.28, M.stahl, 7);
    haengekabel(S, M.kabel, [-8, 12, 8], [4, 14, -10], 2.4, 0.06);

    // Wehr: drei rostige Tore zwischen Betonpfeilern mit Hubwinden
    this.block(28, -8, -14.6, 42, 13, 6, M.beton, true, false);
    this.block(28, 12, -14.6, 42, 18, 6, M.beton, true, false);
    this.wehr = [];
    for (const x of [12, 22, 32, 42]) {
      this.block(x, -8, -10.6, 2.6, 21.4, 5.6, M.beton, true, false);
      this.block(x, -8, -7.4, 1.9, 13, 1.4, M.moos, true, false);
      for (const s of [-1, 1]) {
        dazu(S, box(0.4, 9, 0.6), M.dunkel, x + s * 0.75, 13.6, -7.7);
        dazu(S, zylinder(0.12, 0.12, 8, 10), M.metall, x + s * 0.35, 13.4, -7.4);
      }
      dazu(S, zylinder(0.95, 0.95, 2.4, 22), M.stahl, x, 8.4, -7.1, 0, 0, Math.PI / 2);
      dazu(S, zylinder(1.15, 1.15, 0.3, 22), M.rost, x, 8.4, -7.1, 0, 0, Math.PI / 2);
      dazu(S, box(0.7, 1, 0.5), M.dunkel, x - 0.6, 7, -6.4);
      dazu(S, quader(0.44, 0.7, 0.54), M.orange, x - 0.6, 7, -6.38, 0, 0, 0, false);
      this.hoefe.dazu(x - 0.6, 7, -6, WARM, 3.4, 0.4);
      this.licht(x, 7.4, -4.6, 26, 16, WARM);
      this.brocken(x - 0.4, -1.4, -5.4, 1.8);
      this.brocken(x + 1.4, -1.5, -5.9, 1.2);
    }
    for (const [i, x] of [17, 27, 37].entries()) {
      dazu(S, weltUV(quader(7.6, 7, 0.4), 4), M.rost, x, 8.4, -10);
      for (let k = -3; k <= 3; k += 1.5) dazu(S, box(0.28, 7, 0.5), M.rost, x + k, 8.4, -9.7);
      for (const h of [5.2, 7.4, 9.6]) dazu(S, box(7.5, 0.34, 0.6), M.rost, x, h, -9.68);
      const w = wasserfall(x, 5.1, -9.2, 6.8, 6.3, 0, 2.2);
      S.add(w);
      this.bereiche.damm.push(w);
      this.wehr.push(w);
      this.gischt.push({ ort: V(x, PEGEL.damm + 0.2, -6.6), breite: 6, damm: true });
      for (const [y, z] of [[12, -8.6], [17, -10.6]]) {
        dazu(S, box(7.6, 0.3, 1.6), M.deck, x, y, z);
        this.gelaender(x - 3.7, z + 0.7, x + 3.7, z + 0.7, y + 0.15);
        dazu(S, box(1.8, 0.3, 0.16), M.dunkel, x, y - 0.5, z + 0.82);
        dazu(S, quader(1.5, 0.15, 0.2), M.orange, x, y - 0.5, z + 0.84, 0, 0, 0, false);
        this.hoefe.dazu(x, y - 0.5, z + 1, WARM, 3, 0.3);
      }
    }
    // Betonbogen neben der Treppe, von dem Wasser läuft
    const bogen = new THREE.Shape();
    bogen.moveTo(0, -4);
    bogen.lineTo(0, 24);
    bogen.lineTo(9, 24);
    bogen.absarc(9, 13, 6.6, Math.PI / 2, Math.PI, false);
    bogen.lineTo(3.4, -4);
    dazu(S, weltUV(new THREE.ExtrudeGeometry(bogen, { depth: 3, bevelEnabled: false }), 6), M.beton, 3.4, 0, -11.4);
    const rinnsal = [wasserfall(6.9, 11, -9.2, 1.6, 12, 0.5, 0.6), wasserfall(4.6, 2.8, -9, 3, 3.8, Math.PI / 2, 0.4)];
    S.add(...rinnsal);
    this.bereiche.damm.push(...rinnsal);

    // Schwimmende Pontons und Schieberkanzel
    this.pontons = [[8.2, 10], [13.3, 8.2], [18.4, 9.8], [23.5, 7.8], [28.6, 9]].map(([x, z], i) => {
      const p = new BeweglichePlattform(this, x, -0.15, z, 3.4, 3.4);
      this.pontonBauen(p);
      p.phase = i * 1.9;
      p.last = 0;
      return p;
    });
    this.deckBauen(33, 44, 17, 2, 0, M.orange);
    this.roste(0, [[36, 10, 4, 5], [40.6, 10, 3, 5]]);
    this.block(38.5, -9, 9.5, 10.4, 8.4, 14.4, M.moos, false);
    for (const [x0, z0, x1, z1] of [[33.2, 16.8, 43.8, 16.8], [33.2, 2.2, 43.8, 2.2], [43.8, 2.2, 43.8, 16.8], [33.2, 2.2, 33.2, 6.8]]) this.reling(x0, z0, x1, z1, 0);
    this.poller(33.7, 0, 6.4, true);
    this.poller(43.2, 0, 16.2, true);
    this.kistenstapel(41.6, 14.2, 0.3);
    this.kistenstapel(35.4, 3.6, 0.1, false);
    this.vorrat(42.8, 9, 0);
    this.rohr([[39.5, -6, 3.8], [39.5, 0.9, 3.8], [40.8, 2, 3.8], [48, 2, 3.8]], 0.55, M.stahl, 3);
    this.kreise.push({ x: 39.5, z: 3.8, r: 0.8, oben: 99, aus: false });
    dazu(S, box(1, 1.4, 0.7), M.weiss, 38, 0.7, 4);
    this.kollisionsBox(37.5, 0, 3.6, 38.5, 1.6, 4.4);
    this.wehrRad = this.handrad(38, 1.55, 4.5, 0.6);
    this.interaktion(38, 5.2, 'Wehrschieber zudrehen', () => this.phase === 'ventil', () => this.wehrDrosseln(), 2.7);
    // Fähre als kurzer Rückweg
    this.faehre = new BeweglichePlattform(this, 30.6, 0, 14, 4, 4);
    this.pontonBauen(this.faehre);
    this.beweglich.push(this.faehre);
    this.faehreT = 0;

    const ufer = [[-9, 4.7, 2, 34], [-8.6, 1.6, -11.6, 2], [33, 44, 2, 17], ...[12, 22, 32, 42].map((x) => [x - 1.6, x + 1.6, -13, -5.4]), ...[17, 27, 37].map((x) => [x - 3.4, x + 3.4, -11, -6.2])];
    this.wasserA = new Wasserflaeche(S, -9, 54, 40, -14, PEGEL.damm, { ufer, wellen: 1.1, spiegel: bodenSpiegel(S, 4.6, 52, 32, -8, 0, 0.5) });
    for (let i = 0; i < 26; i++) this.brocken(46 + this.zufall() * 6, -1.5 + this.zufall(), -6 + this.zufall() * 38, 0.8 + this.zufall() * 2.2);
  }

  // Betongang mit achteckigen Rippen
  gang(x, z0, z1, y) {
    const M = this.M, S = this.szene, l = z0 - z1, mz = (z0 + z1) / 2;
    const d = dazu(S, weltUV(quader(6.4, 0.4, l), 3), M.deck, x, y - 0.2, mz);
    this.trefferObjekte.push(d);
    this.kameraObjekte.push(d);
    this.kollisionsBox(x - 3.2, y - 0.5, z1, x + 3.2, y, z0);
    dazu(S, weltUV(quader(2.6, 0.03, l - 0.6), 1.7), M.gitter, x, y + 0.012, mz, 0, 0, 0, false);
    for (const s of [-1, 1]) {
      this.block(x + s * 3.4, y - 0.5, mz, 0.6, 5.6, l, M.weiss, true, false);
      dazu(S, zylinder(0.16, 0.16, l, 12), M.rost, x + s * 2.85, y + 3.7, mz, Math.PI / 2);
      dazu(S, zylinder(0.09, 0.09, l, 10), M.stahl, x + s * 2.9, y + 3.3, mz, Math.PI / 2);
    }
    this.block(x, y + 4.7, mz, 7.4, 0.5, l, M.dunkel, true, false);
    const n = Math.round(l / 4);
    for (let i = 0; i <= n; i++) {
      const z = z0 - 0.3 - ((l - 0.6) * i) / n;
      for (const s of [-1, 1]) {
        dazu(S, box(0.5, 4.9, 0.6), M.dunkel, x + s * 3, y + 2.3, z);
        dazu(S, box(0.5, 1.9, 0.6), M.dunkel, x + s * 2.5, y + 4.1, z, 0, 0, s * 0.8);
        dazu(S, quader(0.1, 0.8, 0.2), M.orange, x + s * 2.72, y + 1.9, z, 0, 0, 0, false);
        this.hoefe.dazu(x + s * 2.6, y + 1.9, z, WARM, 1.8, 0.3);
      }
      if (i % 2 === 1) {
        dazu(S, quader(1.6, 0.08, 0.4), M.tuerkis, x, y + 4.6, z + 2, 0, 0, 0, false);
        this.licht(x, y + 3.6, z, 14, 12, i % 4 === 1 ? WARM : 0x9fe8f0);
      }
    }
  }

  baueTunnel() {
    this.gang(-3.5, -12.8, -30.2, 3);
    this.ebene = 3;
  }

  // ================================================================ B Pumpenhalle
  baueHalle() {
    const M = this.M, S = this.szene;
    this.fels(hoehlenschale({
      x: 0, y: 8, z: -79, rx: 54, ry: 32, rz: 53, tief: 6, breit: 160, hoch: 50,
      loch: (x, y, z) => (z > -36 && Math.abs(x + 3.5) < 6 && y > 0 && y < 11) || (z < -120 && Math.abs(x) < 7 && y > 3 && y < 15) || (y > 32 && Math.hypot(x - 14, z + 84) < 11),
      frei: (x, y, z) => ((z > -38 && Math.abs(x) < 16) || (z < -118 && Math.abs(x) < 16) || (y > 26 && Math.hypot(x - 14, z + 84) < 17) ? 0.15 : 1),
    }), M.fels).castShadow = false;
    this.oberlicht(14, 36, -84, 9, this.bereiche.halle, V(10, -3, -74), [-2, 3]);

    // Eingangsbalkon mit Hauptsteuerung
    this.torwand(-31, -16, 14, -8, 24, -3.5, 3, 1.4);
    this.portal(-3.5, 3, -31.6, -1);
    this.deckBauen(-12, 12, -31.6, -42, 3, M.orange);
    this.roste(3, [[-7, -36.6, 5, 4], [0, -37.6, 4.4, 5.4], [7, -37, 5, 4]]);
    this.ebene = 3;
    for (const x of [-10, 0, 10]) this.stuetze(x, -39, 2.5, -9);
    for (const [x0, z0, x1, z1] of [[-11.9, -41.9, -3.2, -41.9], [3.2, -41.9, 11.9, -41.9], [-11.9, -32, -11.9, -35.9], [-11.9, -40.1, -11.9, -41.9], [11.9, -32, 11.9, -37.9]]) this.reling(x0, z0, x1, z1, 3);
    for (const [x, z, l] of [[-3.6, -41.4, 1], [3.6, -41.4, 1], [-11.4, -35.4, 1], [11.4, -37.4, 1], [-11.4, -41.4, 0]]) this.poller(x, 3, z, !!l);
    this.kistenstapel(8.6, -33.4, 0.1);
    this.kistenstapel(-9.8, -33, 1.4, false);
    this.vorrat(5.2, -33, 0);
    this.hauptSchirm = this.terminal(-7, -40.6, Math.PI);
    dazu(S, box(3, 1.9, 0.3), M.dunkel, -7, 5.1, -41.8);
    dazu(S, new THREE.PlaneGeometry(2.7, 1.6), M.schirm, -7, 5.1, -41.63, 0, 0, 0, false);
    for (const s of [-1, 1]) dazu(S, quader(0.14, 2.4, 0.14), M.dunkel, -7 + s * 1.2, 4, -41.8);
    this.interaktion(-7, -40.6, 'Entwässerungsanlage starten', () => this.phase === 'haupt', () => this.entwaessern(), 2.7);

    // Treppe hinab: liegt anfangs unter Wasser
    for (let i = 0; i < 12; i++) {
      const z = -42 - (i + 0.5) * (8 / 12), h = 3 - (i + 1) * 0.25;
      dazu(S, box(6, 0.14, 0.76, 0.03), M.gitter, 0, h - 0.07, z);
      dazu(S, quader(6, 0.03, 0.08), M.strich, 0, h - 0.01, z - 0.33, 0, 0, 0, false);
      this.kollisionsBox(-3, h - 0.5, z - 0.34, 3, h, z + 0.34);
    }
    for (const x of [-3.15, 3.15]) {
      dazu(S, box(0.3, 0.6, 9, 0.05), M.dunkel, x, 1.2, -46, -Math.atan2(3, 8));
      dazu(S, zylinder(0.05, 0.05, 8.6, 8), M.gelb, x, 2.5, -46, Math.PI / 2 - Math.atan2(3, 8), 0, 0, false);
      for (let i = 0; i < 6; i++) dazu(S, quader(0.08, 1.15, 0.08), M.gelb, x, 3.3 - i * 0.55, -42.4 - i * 1.45, 0, 0, 0, false);
      this.kollisionsBox(x - 0.15, 0, -50, x + 0.15, 4.2, -42);
    }

    // Halb versunkene Turbine und Rohrbögen
    const tx = 28, ty = -0.4, tz = -68;
    for (const [d, r, h, m] of [[-6, 2.2, 2, M.stahl], [-4, 3.1, 1.4, M.dunkel], [-1.6, 2.8, 3.6, M.stahl], [0.6, 3.3, 0.9, M.rost], [2.8, 2.9, 3.4, M.stahl], [4.9, 3.3, 0.9, M.dunkel], [7, 2.1, 3.2, M.stahl]]) dazu(S, weltUV(zylinder(r, r, h, 30), 3), m, tx + d, ty, tz, 0, 0, Math.PI / 2);
    for (const d of [-1.6, 2.8]) for (const w of [-0.9, -0.25, 0.4, 1.05]) {
      dazu(S, box(1.6, 0.95, 0.3), M.dunkel, tx + d, ty + Math.cos(w) * 2.85, tz + Math.sin(w) * 2.85, w);
      dazu(S, box(1.2, 0.6, 0.36), M.tuerkis, tx + d, ty + Math.cos(w) * 2.86, tz + Math.sin(w) * 2.86, w, 0, 0, false);
    }
    this.hoefe.dazu(tx, 1.6, tz + 2, CYAN, 12, 0.35);
    this.licht(tx, 3.6, tz + 4, 45, 24, CYAN);
    this.licht(tx - 4, 2, tz - 6, 30, 20, CYAN);
    this.rohr([[tx + 8, 0, tz], [tx + 14, 0.4, tz], [tx + 16, 3, tz - 2], [tx + 16, 9, tz - 4], [tx + 20, 11, tz - 8]], 1.3, M.stahl);
    this.rohr([[17.5, -8, -52], [17.5, 5, -52], [19, 7.6, -53], [24, 8.4, -56], [46, 8.6, -60]], 1.2, M.stahl);
    this.rohr([[14.6, -8, -56], [14.6, 1.4, -56], [16.4, 4, -57], [22, 4.6, -61], [46, 5, -66]], 1.2, M.rost);
    this.rohr([[-48, 21, -58], [-20, 22, -60], [10, 22, -56], [48, 21, -50]], 1.3);
    this.rohr([[-48, 17, -100], [-24, 17, -100], [-15, 18, -112], [-14, 17, -124]], 1);
    for (let i = 0; i < 9; i++) haengekabel(S, M.kabel, [-34 + i * 8, 23, -48 - (i % 3) * 14], [-26 + i * 8, 24, -62 - (i % 3) * 12], 4 + (i % 2) * 2, 0.07);
    // Pfeiler und ferne Stege machen die Halle zur Anlage
    for (const [x, z] of [[-38, -60], [-38, -84], [-38, -108], [40, -84], [40, -108], [-22, -72], [22, -104]]) {
      this.block(x, -10, z, 3, 40, 3, M.beton, true, false);
      for (const h of [1, 8, 15]) dazu(S, box(3.4, 0.7, 3.4), M.dunkel, x, h, z);
      for (const s of [-1, 1]) {
        dazu(S, quader(0.3, 1.6, 0.12), M.orange, x, 5.4, z + s * 1.56, 0, 0, 0, false);
        dazu(S, quader(0.12, 1.6, 0.3), M.orange, x + s * 1.56, 5.4, z, 0, 0, 0, false);
      }
      this.hoefe.dazu(x, 5.4, z, WARM, 6, 0.3);
    }
    for (const s of [-1, 1]) {
      dazu(S, box(3, 0.4, 62), M.deck, s * 38, 6.2, -84);
      for (const k of [-1, 1]) this.reling(s * 38 + k * 1.5, -54, s * 38 + k * 1.5, -114, 6.4);
      for (const z of [-66, -96]) this.licht(s * 35, 7.6, z, 40, 20, WARM);
    }
    // Ferne Leitwarte
    this.rundbau(-27, -108, 9, 6, 6.4, 'buero');
    this.stuetze(-27, -108, 6, -9, 2.4);

    const inseln = [[-12, 12, -42, -31], [-3, 3, -50, -42], [-5, 5, -58, -50], [-23, -17, -56, -50], [-6, 6, -92, -79.5], [17, 23, -89, -83], [-23, -17, -91.4, -85.4], [21, 36, -71, -65]];
    for (const [x, z] of [[-38, -60], [-38, -84], [-38, -108], [40, -84], [40, -108], [-22, -72], [22, -104], [17.5, -52], [14.6, -56]]) inseln.push([x - 1.5, x + 1.5, z - 1.5, z + 1.5]);
    for (const l of LABORE) inseln.push([l.x - 6, l.x + 6, l.z - 6, l.z + 6]);
    this.wasserB = new Wasserflaeche(S, -56, 56, -28, -134, PEGEL.voll, { ufer: inseln, wellen: 0.6, spiegel: bodenSpiegel(S, -48, 48, -32, -128, 0, 0.5) });
    for (const [x, z, y] of [[-46, -72, 14], [47, -98, 16]]) {
      const w = wasserfall(x, y, z, 4, y + 1.5, x < 0 ? Math.PI / 2 : -Math.PI / 2, 2.4);
      S.add(w);
      this.bereiche.halle.push(w);
      this.gischt.push({ ort: V(x - Math.sign(x) * 2.4, 0, z), breite: 4 });
    }
  }

  // Verglastes Rundgebäude (Bild 2) auf Höhe y
  rundbau(x, z, r, y, h, art) {
    const M = this.M, S = this.szene, tr = (r0, r1, y0, y1, mat, n = 40) => dazu(S, weltUV(zylinder(r0, r1, y1 - y0, n), 3), mat, x, (y0 + y1) / 2, z);
    tr(r, r, y - 0.6, y + 0.7, M.weiss);
    const glas = dazu(S, zylinder(r - 0.12, r - 0.12, h - 1.7, 40, true), M.glas, x, y + 0.7 + (h - 1.7) / 2, z, 0, 0, 0, false);
    glas.renderOrder = 2;
    tr(r + 0.5, r + 0.7, y + h - 1.1, y + h - 0.3, M.dunkel);
    tr(r + 0.7, r * 0.72, y + h - 0.3, y + h + 1.1, M.stahl);
    tr(r * 0.72, r * 0.68, y + h + 1.1, y + h + 1.7, M.dunkel);
    tr(r * 0.3, r * 0.26, y + h + 1.7, y + h + 2.6, M.metall);
    for (let i = 0; i < 14; i++) {
      const w = (i / 14) * Math.PI * 2, s = Math.sin(w), c = Math.cos(w);
      dazu(S, box(0.28, h - 1.4, 0.4), M.dunkel, x + s * r, y + h / 2 - 0.2, z + c * r, 0, w, 0);
      if (i % 2) {
        dazu(S, box(1.5, 0.3, 0.2), M.dunkel, x + s * (r + 0.68), y + h - 0.72, z + c * (r + 0.68), 0, w, 0);
        dazu(S, quader(1.2, 0.14, 0.24), M.orange, x + s * (r + 0.7), y + h - 0.72, z + c * (r + 0.7), 0, w, 0, false);
        this.hoefe.dazu(x + s * (r + 0.9), y + h - 0.72, z + c * (r + 0.9), WARM, 2.4, 0.3);
      }
    }
    dazu(S, zylinder(r * 0.8, r * 0.8, 0.1, 32), M.tuerkis, x, y + h - 1.2, z, 0, 0, 0, false);
    this.licht(x, y + h * 0.5, z, 24, r * 2.4, 0x8fe8e4);
    if (art === 'pflanzen') {
      dazu(S, zylinder(r - 0.5, r - 0.5, h - 2, 36), M.tank, x, y + h / 2 - 0.3, z, 0, 0, 0, false).renderOrder = 1;
      for (let i = 0; i < 46; i++) {
        const w = this.zufall() * 6.28, d = Math.sqrt(this.zufall()) * (r - 1.4), l = 1.6 + this.zufall() * (h - 3.6);
        const g = new THREE.PlaneGeometry(0.4 + this.zufall() * 0.35, l, 2, 8).translate(0, l / 2, 0), p = g.attributes.position;
        for (let k = 0; k < p.count; k++) {
          const t = p.getY(k) / l;
          p.setX(k, p.getX(k) * Math.sin(Math.PI * Math.min(0.96, t + 0.12)) + Math.sin(t * 4 + i) * 0.22);
          p.setZ(k, t * t * l * 0.35);
        }
        g.computeVertexNormals();
        dazu(S, g, M.pflanze, x + Math.sin(w) * d, y + 0.7, z + Math.cos(w) * d, 0, w, 0, false);
      }
      for (let i = 0; i < 7; i++) dazu(S, weltUV(felsbrocken(0.5 + this.zufall() * 0.7, i), 3), M.fels, x + (this.zufall() - 0.5) * r, y + 0.7, z + (this.zufall() - 0.5) * r);
    } else {
      dazu(S, zylinder(r * 0.22, r * 0.22, h - 1.8, 16), M.weiss, x, y + h / 2 - 0.2, z);
      for (let i = 0; i < 9; i++) {
        const w = (i / 9) * Math.PI * 2, s = Math.sin(w), c = Math.cos(w), d = r * 0.66;
        dazu(S, box(2, 0.1, 0.9), M.metall, x + s * d, y + 1.5, z + c * d, 0, w, 0);
        dazu(S, box(1.7, 0.75, 0.6), M.dunkel, x + s * d, y + 1.1, z + c * d, 0, w, 0);
        for (const q of [-0.5, 0.45]) {
          const m = dazu(S, box(0.8, 0.52, 0.06), M.dunkel, x + s * d + c * q, y + 1.92, z + c * d - s * q, 0, w, 0);
          dazu(S, new THREE.PlaneGeometry(0.72, 0.44), M.schirm, m.position.x + s * 0.04, y + 1.92, m.position.z + c * 0.04, 0, w, 0, false);
        }
      }
    }
    const huelle = new THREE.Mesh(zylinder(r, r, h + 1.5, 20), M.dunkel);
    huelle.position.set(x, y + h / 2, z);
    huelle.visible = false;
    S.add(huelle);
    this.trefferObjekte.push(huelle);
    this.kameraObjekte.push(huelle);
  }

  baueLabore() {
    const M = this.M, S = this.szene;
    this.ebene = 3;
    for (const [i, { x, z, seite }] of LABORE.entries()) {
      const r = 9.5;
      dazu(S, weltUV(zylinder(6, 5.4, 12, 32), 5), M.beton, x, -3.6, z);
      this.rundbau(x, z, 6.7, 3, 6, i ? 'buero' : 'pflanzen');
      const ring = dazu(S, weltUV(zylinder(r, r, 0.4, 56), 3, x, 0, z), M.deck, x, 2.8, z);
      this.trefferObjekte.push(ring);
      this.kameraObjekte.push(ring);
      dazu(S, new THREE.TorusGeometry(r, 0.2, 8, 64).rotateX(Math.PI / 2), M.dunkel, x, 2.75, z);
      this.kreise.push({ x, z, r: r + 0.3, oben: 3, aus: false }, { x, z, r: 6.9, oben: 99, aus: false });
      // Reling mit Öffnung zum Steg
      const mitte = seite > 0 ? 0 : Math.PI, luecke = 0.22;
      for (const h of [0.6, 1.1]) dazu(S, new THREE.TorusGeometry(r - 0.12, 0.04, 6, 72, Math.PI * 2 - luecke * 2).rotateX(Math.PI / 2).rotateY(-(mitte + luecke)), M.gelb, x, 3 + h, z, 0, 0, 0, false);
      for (let k = 0; k <= 26; k++) {
        const w = mitte + luecke + ((Math.PI * 2 - luecke * 2) * k) / 26, px = x + Math.cos(w) * (r - 0.12), pz = z + Math.sin(w) * (r - 0.12);
        dazu(S, quader(0.07, 1.1, 0.07), M.gelb, px, 3.55, pz, 0, 0, 0, false);
        if (k % 4 === 2) {
          dazu(S, box(0.9, 0.26, 0.16), M.dunkel, px, 3.6, pz, 0, -w + Math.PI / 2, 0, false);
          dazu(S, quader(0.7, 0.13, 0.2), M.orange, px, 3.6, pz, 0, -w + Math.PI / 2, 0, false);
          this.hoefe.dazu(px, 3.6, pz, WARM, 1.6, 0.3);
        }
      }
      for (const w of [0.6, 2.2, 3.7, 5.3]) this.stuetze(x + Math.cos(w) * 7.7, z + Math.sin(w) * 7.7, 2.6, -9, 0.4);
      // Steg zum Balkon
      const x0 = seite > 0 ? -18 : 12, x1 = seite > 0 ? -12 : 19;
      this.deckBauen(x0, x1, z + 2, z - 2, 3, M.orange);
      const a = seite > 0 ? -16.8 : 12, b = seite > 0 ? -12 : 17.8;
      for (const s of [-1, 1]) this.reling(a, z + s * 1.9, b, z + s * 1.9, 3);
      this.licht((x0 + x1) / 2, 5.2, z, 16, 13, WARM);
      // Pumpe mit Bedienpult an der Außenseite des Rings
      const w = (seite > 0 ? Math.PI : 0) + 0.5 * seite, px = x + Math.cos(w), pz = z + Math.sin(w);
      const pult = this.terminal(x + (px - x) * 7.4, z + (pz - z) * 7.4, Math.atan2(px - x, pz - z));
      const g = new THREE.Group();
      g.position.set(x + (px - x) * 11.6, 3, z + (pz - z) * 11.6);
      S.add(g);
      dazu(g, zylinder(1.5, 1.7, 13, 18), M.stahl, 0, -6.4, 0);
      dazu(g, zylinder(1.35, 1.35, 2.4, 24), M.rost, 0, 1.2, 0);
      dazu(g, zylinder(1.6, 1.6, 0.3, 24), M.dunkel, 0, 2.4, 0);
      dazu(g, zylinder(1, 0.8, 1.2, 24), M.stahl, 0, 3, 0);
      for (let k = 0; k < 8; k++) dazu(g, quader(0.16, 1.6, 0.1), M.tuerkis, Math.sin(k * 0.785) * 1.36, 1.3, Math.cos(k * 0.785) * 1.36, 0, k * 0.785, 0, false);
      const rotor = new THREE.Group();
      rotor.position.set(g.position.x, 6.75, g.position.z);
      for (let k = 0; k < 4; k++) dazu(rotor, box(1.7, 0.14, 0.36), M.gelb, 0, 0, 0, 0, (k * Math.PI) / 4, 0);
      S.add(rotor);
      this.raeder.push(rotor);
      const p = { an: false, pult, rotor, tempo: 0, ort: g.position.clone() };
      this.pumpen.push(p);
      this.interaktionen.push({ ort: V(x + (px - x) * 7.8, 3, z + (pz - z) * 7.8), radius: 2.5, text: `Pumpe ${i + 1} starten`, aktiv: () => this.phase === 'pumpen' && !p.an, ausloesen: () => this.pumpeStarten(p) });
    }
  }

  // ================================================================ Versunkener Weg
  baueHallenweg() {
    const M = this.M, S = this.szene;
    this.ebene = 0;
    this.deckBauen(-5, 5, -50, -58, 0, M.orange);
    this.roste(0, [[-1, -53.6, 5, 4]]);
    this.reling(4.8, -50.2, 4.8, -57.8, 0);
    this.reling(-4.8, -54.9, -4.8, -57.8, 0);
    this.poller(4.3, 0, -57.3, true);
    this.poller(-4.3, 0, -57.3, true);
    this.kistenstapel(3.4, -51.4, 0.1, false);
    this.vorrat(4, -54.6, 0);
    // Überspülte Stege, die im Takt unter Strom stehen
    const steg = (x0, x1, z0, z1, versatz) => {
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, l = (x1 - x0 - 1.4) / 2;
      const d = dazu(S, weltUV(quader(x1 - x0, 0.3, z0 - z1), 2), M.gitter, mx, -0.55, mz);
      this.trefferObjekte.push(d);
      this.kollisionsBox(x0, -0.8, z1, x1, -0.4, z0);
      dazu(S, box(1.4, 0.4, z0 - z1), M.deck, mx, -0.2, mz);
      dazu(S, quader(1.4, 0.03, z0 - z1), M.warn, mx, 0.01, mz, 0, 0, 0, false);
      this.kollisionsBox(mx - 0.7, -0.5, z1, mx + 0.7, 0, z0);
      for (const s of [-1, 1]) this.stromfelder.push(new Stromflaeche(this, mx + s * (0.7 + l / 2), -0.2, mz, l, z0 - z1, { takt: 5, versatz: versatz + s * 1.1 }));
      for (let x = x0 + 0.4; x < x1; x += 2.6) for (const s of [z0, z1]) {
        dazu(S, quader(0.12, 1, 0.12), M.gelb, x, -0.1, s, 0, 0, 0, false);
        dazu(S, new THREE.SphereGeometry(0.09, 8, 6), M.tuerkis, x, 0.45, s, 0, 0, 0, false);
      }
    };
    const kanzel = (x0, x1, z0, z1, sz, nr) => {
      this.deckBauen(x0, x1, z0, z1, 0, M.orange);
      const mx = (x0 + x1) / 2, aussen = mx < 0 ? x0 + 0.2 : x1 - 0.2, innen = mx < 0 ? x1 - 0.2 : x0 + 0.2;
      this.reling(aussen, z0 - 0.2, aussen, z1 + 0.2, 0);
      this.reling(x0 + 0.2, z1 + 0.2, x1 - 0.2, z1 + 0.2, 0);
      this.poller(innen, 0, z1 + 0.6);
      const x = aussen + (mx < 0 ? 1 : -1), mat = new THREE.MeshStandardMaterial({ color: 0x401008, emissive: 0xff3018, emissiveIntensity: 1.8 });
      this.trefferObjekte.push(dazu(S, box(0.7, 2, 1.3, 0.1), M.weiss, x, 1, sz));
      const s = mx < 0 ? 1 : -1;
      dazu(S, box(0.12, 1.5, 1), M.dunkel, x + s * 0.36, 1.1, sz);
      dazu(S, quader(0.06, 0.5, 0.7), mat, x + s * 0.43, 1.5, sz, 0, 0, 0, false);
      dazu(S, box(0.1, 0.5, 0.12), M.gelb, x + s * 0.5, 0.85, sz, 0, 0, s * 0.5);
      dazu(S, zylinder(0.18, 0.18, 3, 10), M.stahl, x, 3.4, sz);
      for (const k of [2.4, 3, 3.6]) dazu(S, new THREE.TorusGeometry(0.3, 0.06, 8, 18).rotateX(Math.PI / 2), M.tuerkis, x, k, sz, 0, 0, 0, false);
      this.hoefe.dazu(x, 3, sz, CYAN, 3, 0.4);
      this.licht(x + s * 1.4, 2.6, sz, 22, 13, CYAN);
      this.kollisionsBox(x - 0.4, 0, sz - 0.7, x + 0.4, 2, sz + 0.7);
      const v = { nr, mat, aus: false };
      this.verteiler.push(v);
      this.interaktion(x + s * 0.8, sz, `Stromverteiler ${nr} abschalten`, () => !v.aus && (nr === 1 ? this.phase === 'strom1' : this.phase === 'strom2'), () => this.verteilerAus(v), 2.5);
    };
    steg(-17, -5, -52, -54.6, 0);
    kanzel(-23, -17, -50, -56, -53, 1);
    this.vorhaenge = [this.vorhang(-57.7, 5), this.vorhang(-91.2, 6)];
    // Im Takt versinkende Plattformen
    [[0, -61.2], [-3.4, -66.2], [1.4, -71], [-0.6, -75.9]].forEach(([x, z], i) => this.sinker.push(new Sinkplattform(this, x, z, 8 - i * 1.5)));

    // Mastinsel
    this.deckBauen(-6, 6, -79.5, -92, 0, M.orange);
    this.roste(0, [[0, -82.6, 4.6, 3.6], [0, -87.4, 4.6, 3.6]]);
    this.reling(-5.8, -79.7, -5.8, -86.9, 0);
    this.reling(5.8, -79.7, 5.8, -84.5, 0);
    this.reling(5.8, -87.4, 5.8, -91.8, 0);
    this.reling(-5.8, -89.8, -5.8, -91.8, 0);
    for (const [x, z, l] of [[-5.3, -80.1, 1], [5.3, -80.1, 1], [-5.3, -86.4, 0], [5.3, -84, 0]]) this.poller(x, 0, z, !!l);
    this.kistenstapel(2.2, -89.4, 0.3);
    this.kistenstapel(-2.6, -82.4, 1.3, false);
    this.vorrat(4.6, -88.6, 35);
    steg(6, 17, -84.7, -87.2, 1.4);
    kanzel(17, 23, -83, -89, -86, 2);
    steg(-17, -6, -87.1, -89.6, 3);
    kanzel(-23, -17, -85.4, -91.4, -88.4, 3);
  }

  vorhang(z, breite) {
    const M = this.M;
    for (const s of [-1, 1]) {
      dazu(this.szene, box(0.6, 4, 0.7), M.dunkel, s * breite, 2, z);
      for (let k = 0; k < 5; k++) dazu(this.szene, new THREE.TorusGeometry(0.34, 0.07, 8, 16).rotateY(Math.PI / 2), M.tuerkis, s * (breite - 0.34), 0.5 + k * 0.72, z, 0, 0, 0, false);
      this.kollisionsBox(s * breite - 0.35, 0, z - 0.35, s * breite + 0.35, 4, z + 0.35);
    }
    dazu(this.szene, box(breite * 2 + 0.6, 0.5, 0.8), M.dunkel, 0, 4.1, z);
    this.licht(0, 2.4, z + 1.5, 13, 13, 0x90dcff);
    return new Stromvorhang(this, 0, 0, z, breite * 2, 3.7);
  }

  // ================================================================ Lastenaufzug
  baueAufzug() {
    const M = this.M, S = this.szene;
    // Gittermasten mit Kranbahn (Bild 2)
    for (const z of [-93.6, -99, -106]) for (const s of [-1, 1]) {
      this.stuetze(s * 4.3, z, 15, -9, 0.75);
      for (const h of [3, 7, 11]) dazu(S, quader(0.16, 0.9, 0.16), M.orange, s * 3.4, h, z + 0.9, 0, 0, 0, false);
      this.hoefe.dazu(s * 3.4, 7, z + 1, WARM, 2.4, 0.4);
      this.kollisionsBox(s * 4.3 - 0.9, -9, z - 0.9, s * 4.3 + 0.9, 15, z + 0.9);
    }
    for (const s of [-1, 1]) dazu(S, box(0.5, 0.9, 22), M.rost, s * 4.3, 15.4, -101);
    for (const z of [-93.6, -99, -106]) this.licht(0, 11, z, 26, 18, WARM);
    const p = new BeweglichePlattform(this, 0, 0, -95.1, 5, 5);
    this.pontonBauen(p);
    this.beweglich.push(p);
    const g = p.gruppe;
    for (const s of [-1, 1]) {
      p.kasten(s * 2.4 - 0.1, 0, -2.5, s * 2.4 + 0.1, 1.1, 2.5);
      for (const h of [0.6, 1.1]) dazu(g, zylinder(0.04, 0.04, 5, 8), M.gelb, s * 2.4, h, 0, Math.PI / 2, 0, 0, false);
      for (const z of [-2.4, 0, 2.4]) dazu(g, quader(0.08, 1.1, 0.08), M.gelb, s * 2.4, 0.55, z, 0, 0, 0, false);
      for (const z of [-0.5, 0.5]) dazu(g, box(0.5, 1.7, 0.4), M.dunkel, s * 2.6, 0.7, z);
      dazu(g, quader(0.1, 0.9, 0.3), M.orange, s * 2.88, 0.8, 0.5, 0, 0, 0, false);
    }
    // Katze mit Ketten, deren Länge der Hubhöhe folgt
    this.katze = new THREE.Group();
    this.katze.userData.dynamisch = true;
    this.katze.position.set(0, 15.9, -95.1);
    dazu(this.katze, box(9.4, 0.7, 1.8), M.stahl);
    dazu(this.katze, zylinder(0.7, 0.7, 3, 20), M.dunkel, 0, 0.6, 0, 0, 0, Math.PI / 2);
    this.ketten = [-1, 1].flatMap((s) => [-0.5, 0.5].map((z) => dazu(this.katze, zylinder(0.07, 0.07, 1, 6).translate(0, -0.5, 0), M.kabel, s * 2.6, 0, z)));
    S.add(this.katze);
    this.aufzug = { p, t: 0, richtung: 0, warte: 0, verlassen: false };
    this.aufzugStellen(null);
  }

  aufzugStellen(spieler) {
    const a = this.aufzug, h = glatt(klemme(a.t / 0.42, 0, 1)) * 6, z = -95.1 - glatt(klemme((a.t - 0.42) / 0.58, 0, 1)) * 13.8;
    a.p.bewegen(0, h, z, spieler);
    this.katze.position.z = z;
    for (const k of this.ketten) k.scale.y = 14.4 - h;
  }

  aufzugAktualisieren(dt, spieler) {
    const a = this.aufzug, drauf = a.p.drauf(spieler.position);
    if (a.richtung) {
      a.t = klemme(a.t + (a.richtung * dt) / 11, 0, 1);
      this.aufzugStellen(spieler);
      if (a.t === 0 || a.t === 1) {
        a.richtung = a.warte = 0;
        a.verlassen = false;
        spiele('tor');
      }
      return;
    }
    if (!drauf) a.verlassen = true;
    a.warte = drauf ? a.warte + dt : 0;
    const start = a.t === 0 ? drauf && this.phaseAb('aufzug') && a.warte > 0.8 : (drauf && a.verlassen && a.warte > 1.5) || (!drauf && spieler.position.z > -104 && spieler.position.y < 3);
    if (!start) return;
    a.richtung = a.t === 0 ? 1 : -1;
    spiele('kran');
    if (a.richtung > 0 && this.phase === 'aufzug') this.nach(2.5, () => this.ausloesen('h1'));
  }

  // ================================================================ Zentrale Druckschleuse
  baueSchleuse() {
    const M = this.M, S = this.szene;
    this.ebene = 6;
    this.deckBauen(-12, 12, -112, -124.6, 6, M.orange);
    this.roste(6, [[0, -115.6, 5, 4], [0, -120.6, 5, 3.4], [-8.4, -119, 4, 4], [8.4, -119.6, 4, 4]]);
    for (const x of [-9, 9]) for (const z of [-114.5, -122]) this.stuetze(x, z, 5.6, -9);
    for (const [x0, z0, x1, z1] of [[-11.8, -112.2, -2.9, -112.2], [2.9, -112.2, 11.8, -112.2], [-11.8, -112.2, -11.8, -124], [11.8, -112.2, 11.8, -124]]) this.reling(x0, z0, x1, z1, 6);
    this.poller(-3.4, 6, -112.8, true);
    this.poller(3.4, 6, -112.8, true);
    this.kistenstapel(-6.5, -115.6, 0.2);
    this.kistenstapel(6.8, -116.4, 1.4);
    this.kistenstapel(-3, -119.6, 0.1, false);
    this.vorrat(10.6, -113.4, 35);
    this.vorrat(-10.6, -113.4, 35);
    this.torwand(-125.4, -16, 16, -8, 26, 0, 6);
    this.torSchleuse = this.tor(0, -125.4, 'x', { massiv: true });
    // Mächtiger Schleusenring mit Riegeln und Druckanzeige
    dazu(S, new THREE.TorusGeometry(5.6, 0.75, 14, 56), M.rost, 0, 8.6, -124.5);
    dazu(S, new THREE.TorusGeometry(4.85, 0.3, 10, 56), M.dunkel, 0, 8.6, -124.1);
    for (let i = 0; i < 16; i++) {
      const w = (i / 16) * Math.PI * 2;
      if (Math.cos(w) < -0.35) continue;
      dazu(S, box(0.7, 1.5, 0.7), M.stahl, Math.sin(w) * 5.6, 8.6 + Math.cos(w) * 5.6, -124, 0, 0, -w);
      if (i % 2) dazu(S, quader(0.24, 0.7, 0.1), M.orange, Math.sin(w) * 5.6, 8.6 + Math.cos(w) * 5.6, -123.6, 0, 0, -w, false);
    }
    this.licht(0, 11.4, -121, 36, 20, WARM);
    dazu(S, zylinder(1.2, 1.2, 0.3, 32), M.dunkel, 0, 15.8, -124.2, Math.PI / 2);
    dazu(S, zylinder(1, 1, 0.34, 32), M.tuerkis, 0, 15.8, -124.18, Math.PI / 2, 0, 0, false);
    this.zeiger = new THREE.Group();
    this.zeiger.position.set(0, 15.8, -123.95);
    dazu(this.zeiger, quader(0.12, 0.85, 0.06), M.dunkel, 0, 0.4, 0);
    S.add(this.zeiger);
    for (const s of [-1, 1]) {
      this.rohr([[s * 10, -4, -123.4], [s * 10, 9, -123.4], [s * 9.4, 11, -123.6], [s * 7.4, 12.3, -124.4], [s * 7, 12.4, -126]], 0.5, M.rost, 4);
      dazu(S, box(1, 1.3, 0.6), M.weiss, s * 10, 6.65, -122.6);
      this.kollisionsBox(s * 10 - 0.6, 6, -124, s * 10 + 0.6, 8, -122.3);
      const v = { auf: false, rad: this.handrad(s * 10, 7.5, -122.1, 0.55) };
      this.ventile.push(v);
      this.interaktion(s * 10, -121.4, 'Druckventil öffnen', () => this.phase === 'druck' && !v.auf, () => this.ventilOeffnen(v), 2.6);
    }
    this.gang(0, -126.2, -145, 6);
  }

  // ================================================================ C Flutkammer
  baueKammer() {
    const M = this.M, S = this.szene, { z: az, y } = ARENA;
    this.fels(hoehlenschale({
      x: 0, y: 14, z: az, rx: 49, ry: 34, rz: 50, tief: 5, breit: 144, hoch: 50,
      loch: (px, py, pz) => (pz > -152 && Math.abs(px) < 7 && py > 3 && py < 15) || (px > 36 && Math.abs(pz + 210) < 6 && py > 3 && py < 14) || (py > 40 && Math.hypot(px, pz - az) < 15),
      frei: (px, py, pz) => ((pz > -152 && Math.abs(px) < 18) || (px > 30 && Math.abs(pz + 210) < 10) || (py > 34 && Math.hypot(px, pz - az) < 22) ? 0.12 : 1),
    }), M.fels).castShadow = false;
    this.oberlicht(0, 46, az, 13, this.bereiche.kammer, V(0, 2, az + 2), [2, -4]);
    this.ebene = y;
    this.torwand(-145.8, -20, 20, -6, 30, 0, 6);
    this.torArena = this.tor(0, -145.8, 'x', { massiv: true });
    this.portal(0, 6, -146.4, -1);
    this.deckBauen(-3.2, 3.2, -146.4, -147.9, y, M.orange);

    // Vier Kampfplattformen, verbunden durch feste Brücken
    const P = (this.plattformen = [new Kampfplattform(this, 0, -157, 34, 18), new Kampfplattform(this, -20, -185.5, 13, 13), new Kampfplattform(this, 20, -185.5, 13, 13), new Kampfplattform(this, 0, -210, 34, 12)]);
    this.kampfdeck(P[0], { n: [[-3.4, 3.4]], s: [[-17, -13.4], [13.4, 17]] });
    this.kampfdeck(P[1], { n: [[3, 6.5]], s: [[3, 6.5]] });
    this.kampfdeck(P[2], { n: [[-6.5, -3]], s: [[-6.5, -3]] });
    this.kampfdeck(P[3], { n: [[-17, -13.4], [13.4, 17]], o: [[-2, 2]] });
    for (const s of [-1, 1]) for (const [z0, z1] of [[-166, -179], [-192, -204]]) {
      const x0 = s > 0 ? 13.6 : -17, x1 = s > 0 ? 17 : -13.6;
      this.deckBauen(x0, x1, z0 - 0.05, z1 + 0.05, y, M.orange);
      for (const x of [x0 + 0.1, x1 - 0.1]) this.reling(x, z0 - 0.4, x, z1 + 0.4, y);
      this.licht((x0 + x1) / 2, y + 2.4, (z0 + z1) / 2, 14, 13, WARM);
    }
    const kiste = (p, x, z) => {
      this.vorrat(p.ort.x + x, p.ort.z + z, 30, y);
      p.traegt.push(this.vorraete.at(-1));
    };
    kiste(P[0], -14.6, 7);
    kiste(P[1], -4.6, 0);
    kiste(P[2], 4.6, 0);
    kiste(P[3], 0, -4.4);

    // Pfeilerkranz, Ringbühnen und Rohre (Bild 3)
    for (let i = 0; i < 12; i++) {
      const w = ((i + 0.5) / 12) * Math.PI * 2, x = Math.sin(w) * 42, z = az + Math.cos(w) * 42;
      if (Math.abs(x) < 14 && z > az) continue;
      if (x > 30 && Math.abs(z + 210) < 6) continue;
      dazu(S, weltUV(zylinder(2, 2, 40, 22), 5), M.stahl, x, 14, z);
      dazu(S, weltUV(zylinder(2.3, 2.3, 5, 22), 4), M.rost, x, 13, z);
      for (const h of [6.4, 10.2, 15.8, 24]) dazu(S, zylinder(2.6, 2.6, 0.6, 22), M.dunkel, x, h, z);
      const g = new THREE.Group();
      g.position.set(x - Math.sin(w) * 2.4, 0, z - Math.cos(w) * 2.4);
      g.rotation.y = w;
      S.add(g);
      for (const h of [8.4, 18]) {
        dazu(g, box(1.8, 0.5, 0.5), M.dunkel, 0, h, 0);
        dazu(g, quader(1.4, 0.24, 0.56), M.orange, 0, h, -0.02, 0, 0, 0, false);
        this.hoefe.dazu(g.position.x - Math.sin(w) * 0.4, h, g.position.z - Math.cos(w) * 0.4, WARM, 4, 0.35);
      }
      if (i % 2) this.licht(x - Math.sin(w) * 5, 11, z - Math.cos(w) * 5, 60, 24, WARM);
      this.kreise.push({ x, z, r: 2.4, oben: 99, aus: false });
    }
    for (const [r0, r1, h] of [[17, 22, 30], [33, 37, 21]]) {
      const profil = [[r0, h], [r0 + 0.5, h - 1.3], [r1 - 0.5, h - 1.3], [r1, h], [r1, h + 0.4], [r0, h + 0.4], [r0, h]].map((p) => new THREE.Vector2(...p));
      const g = weltUV(new THREE.LatheGeometry(profil, 72), 4), ring = dazu(S, g, M.ring || (M.ring = Object.assign(M.stahl.clone(), { side: THREE.DoubleSide })), 0, 0, az);
      ring.castShadow = false;
      for (const r of [r0 + 0.2, r1 - 0.2]) for (const k of [1, 1.6]) dazu(S, new THREE.TorusGeometry(r, 0.06, 6, 90).rotateX(Math.PI / 2), M.gelb, 0, h + k, az, 0, 0, 0, false);
      const n = r0 > 20 ? 20 : 14;
      for (let i = 0; i < n; i++) {
        const w = (i / n) * Math.PI * 2, s = Math.sin(w), c = Math.cos(w);
        for (const r of [r0 + 0.2, r1 - 0.2]) dazu(S, quader(0.08, 1.6, 0.08), M.gelb, s * r, h + 0.9, az + c * r, 0, w, 0, false);
        dazu(S, box(0.7, 0.4, r1 - r0), M.dunkel, s * (r0 + r1) / 2, h - 1.4, az + c * (r0 + r1) / 2, 0, w, 0);
        dazu(S, box(1.5, 0.5, 0.3), M.dunkel, s * (r0 + 0.1), h - 0.8, az + c * (r0 + 0.1), 0, w, 0);
        dazu(S, quader(1.1, 0.24, 0.4), M.orange, s * r0, h - 0.8, az + c * r0, 0, w, 0, false);
        this.hoefe.dazu(s * (r0 - 0.4), h - 0.8, az + c * (r0 - 0.4), WARM, 3.4, 0.35);
        if (r0 < 20 && i % 2) for (const q of [-0.3, 0.3]) dazu(S, zylinder(0.07, 0.07, 18, 6), M.kabel, s * 19.5 + q, h + 9, az + c * 19.5, 0, 0, 0, false);
      }
    }
    this.rohr([[-46, 12, -160], [-38, 12, -158], [-35, 14, -166], [-35, 24, -172], [-36, 34, -174]], 1.4);
    this.rohr([[46, 26, -170], [36, 26, -166], [33, 22, -160], [33, 4, -158], [33, -4, -158]], 1.3);
    this.rohr([[-30, -4, -214], [-30, 18, -214], [-26, 22, -218], [0, 24, -226], [24, 22, -220]], 1.1, M.stahl);
    this.licht(0, 17, az, 130, 50, 0x9fd4ea);

    // Ausgang: Der Steg taucht erst nach dem Sieg auf
    this.torAusgang = this.tor(41, -210, 'z', { massiv: true });
    for (const s of [-1, 1]) this.block(41, -4, -210 + s * 7.1, 1.6, 26, 8, M.beton, true, false);
    this.block(41, 10.9, -210, 1.6, 11, 6.2, M.beton, true, false);
    this.block(41, -4, -210, 1.6, 9.9, 6.2, M.beton, true, false);
    this.licht(38, 10, -210, 24, 16, WARM);
    const f = dazu(S, weltUV(quader(14, 0.4, 6), 3), M.deck, 48, 5.8, -210);
    this.trefferObjekte.push(f);
    this.kollisionsBox(40.2, 5.4, -213, 55, 6, -207);
    for (const s of [-1, 1]) this.block(48, 5.5, -210 + s * 3.2, 14, 5.4, 0.5, M.weiss, true, false);
    this.block(48, 10.6, -210, 14, 0.5, 7, M.dunkel, true, false);
    this.licht(47, 9, -210, 20, 14, 0xff7a40);
    this.ausgangSteg = new BeweglichePlattform(this, 28.65, 2, -210, 23, 4);
    this.pontonBauen(this.ausgangSteg);
    this.beweglich.push(this.ausgangSteg);

    const ufer = P.map((p) => [p.ort.x - p.b / 2, p.ort.x + p.b / 2, p.ort.z - p.t / 2, p.ort.z + p.t / 2]);
    this.wasserC = new Wasserflaeche(S, -52, 52, -132, -236, PEGEL.kammer, { ufer, wellen: 1.25, spiegel: bodenSpiegel(S, -48, 48, -138, -230, 0, 0.55) });

    const stelle = (p, x, z, rx, rz, boegen) => ({ plattform: P[p], x, z, richtung: V(rx, 0, rz), boegen });
    this.bestie = new Hydrobestie(this, ARENA, P, [
      stelle(0, 0, -174, 0, 1), stelle(0, -24.5, -157, 1, 0, 2), stelle(0, 24.5, -157, -1, 0, 2),
      stelle(1, -6.4, -185.5, -1, 0), stelle(1, -34, -185.5, 1, 0, 2),
      stelle(2, 6.4, -185.5, 1, 0), stelle(2, 34, -185.5, -1, 0, 2),
      stelle(3, 0, -196.6, 0, -1), stelle(3, -5, -223.5, 0, 1, 2), stelle(3, 7, -223.5, 0, 1, 2),
    ], PEGEL.kammer);
    this.feinde.push(this.bestie);
    for (const m of this.bestie.trefferMeshes) this.trefferObjekte.push(m);
  }

  // Deck einer Kampfplattform; luecken: Öffnungen der Randbarriere je Seite
  kampfdeck(p, luecken) {
    const M = this.M, g = p.gruppe, { b, t } = p, L = p.lampen;
    const d = dazu(g, weltUV(quader(b, 0.5, t), 5, p.ort.x, 0, p.ort.z), M.deck, 0, -0.25, 0);
    for (let x = -b / 2 + 2.4; x < b / 2 - 1; x += 4.2) for (let z = -t / 2 + 2.4; z < t / 2 - 1; z += 4.2) {
      if ((Math.round(x * 3 + z * 5) & 3) === 1) dazu(g, weltUV(quader(3.4, 0.03, 2.2), 1.6), M.gitter, x, 0.012, z, 0, 0, 0, false);
      dazu(g, quader(4.1, 0.012, 0.05), M.dunkel, x, 0.004, z + 2, 0, 0, 0, false);
      dazu(g, quader(0.05, 0.012, 4.1), M.dunkel, x + 2, 0.004, z, 0, 0, 0, false);
    }
    // Gelbe Kreismarkierung
    const r = Math.min(b, t) * 0.36;
    for (const q of [r, r * 0.62]) dazu(g, new THREE.RingGeometry(q - 0.12, q + 0.06, 64).rotateX(-Math.PI / 2), M.strich, 0, 0.032, 0, 0, 0, 0, false);
    for (const w of [0, 1, 2, 3]) dazu(g, quader(0.16, 0.012, r * 0.5), M.strich, Math.sin((w * Math.PI) / 2) * r, 0.03, Math.cos((w * Math.PI) / 2) * r, 0, (w * Math.PI) / 2, 0, false);
    const teile = [];
    for (const [s, lang, quer] of [['n', b, t / 2], ['s', b, -t / 2], ['o', t, b / 2], ['w', t, -b / 2]]) {
      const waag = s === 'n' || s === 's', nach = Math.sign(quer);
      dazu(g, waag ? quader(b + 0.3, 0.9, 0.3) : quader(0.3, 0.9, t + 0.3), M.dunkel, waag ? 0 : quer, -0.55, waag ? quer : 0);
      let a = -lang / 2;
      for (const [l0, l1] of [...(luecken[s] || []), [lang / 2, lang / 2]]) {
        const l = l0 - a, m = (a + l0) / 2;
        if (l > 0.6) {
          const q = quer - nach * 0.35, ort = waag ? [m, q] : [q, m], dreh = waag ? 0 : Math.PI / 2;
          teile.push(dazu(g, box(l - 0.1, 0.5, 0.55, 0.12), M.weiss, ort[0], 0.3, ort[1], 0, dreh, 0));
          dazu(g, box(l - 0.3, 0.16, 0.34), M.dunkel, ort[0], 0.6, ort[1], 0, dreh, 0);
          if (waag) p.kasten(a, 0, q - 0.3, l0, 0.7, q + 0.3);
          else p.kasten(q - 0.3, 0, a, q + 0.3, 0.7, l0);
          const n = Math.max(1, Math.round(l / 3.4));
          for (let i = 0; i < n; i++) {
            const k = a + (l * (i + 0.5)) / n, i0 = quer - nach * 0.64;
            dazu(g, box(1.3, 0.34, 0.1), M.dunkel, waag ? k : i0, 0.3, waag ? i0 : k, 0, dreh, 0);
            dazu(g, quader(1, 0.18, 0.14), L, waag ? k : i0, 0.3, waag ? i0 : k, 0, dreh, 0, false);
            dazu(g, quader(1, 0.14, 0.1), L, waag ? k : quer + nach * 0.17, -0.4, waag ? quer + nach * 0.17 : k, 0, dreh, 0, false);
          }
        }
        a = l1;
      }
    }
    // Deckung
    const deckung = b > 20 ? [[-8.5, 1.5], [8.5, -1.5]] : [[0.2, -1.6]];
    for (const [x, z] of deckung) {
      teile.push(dazu(g, box(2.2, 1.35, 1, 0.14), M.weiss, x, 0.67, z));
      dazu(g, box(2.4, 0.24, 1.2), M.dunkel, x, 1.36, z);
      for (const s of [-1, 1]) dazu(g, quader(1.4, 0.2, 0.1), L, x, 0.85, z + s * 0.5, 0, 0, 0, false);
      p.kasten(x - 1.15, 0, z - 0.55, x + 1.15, 1.45, z + 0.55);
    }
    for (const m of [d, ...teile]) p.pruefen(m);
    verdichten(g, { d, teile, s: p.strom.mesh });
  }

  baueStimmung() {
    this.teilchen.push(
      new Schwebeteilchen(this.szene, { anzahl: 700, bereich: 30, farbe: 0xa8e4ee, groesse: 0.03, wind: [0.1, -7, 0.05], wirbel: 0.05, staerke: 0.5 }),
      new Schwebeteilchen(this.szene, { anzahl: 700, bereich: 34, farbe: 0x9fdce4, groesse: 0.026, wind: [0.15, 0.06, 0.1], staerke: 0.45 })
    );
  }

  // ================================================================ Physik
  // Wasserspiegel an dieser Stelle (−∞: trockener Gang)
  wasserHoehe(x, z) {
    if (z > -12.8) return PEGEL.damm;
    if (z < -30 && z > -126) return this.pegel;
    return z < -146 && x < 40 ? PEGEL.kammer : -Infinity;
  }

  imWasser(x, z, rand) {
    const w = this.wasserHoehe(x, z);
    if (w === -Infinity) return false;
    if (z > -12.8 ? x < 6 || x > 44 || z < -5 || z > 28 : z > -130 ? Math.abs(x) > 40 || z > -34 || z < -120 : Math.hypot(x, z - ARENA.z) > 38) return false;
    for (const b of this.boxen) if (b.max.y > w - 1.2 && b.min.y < w + 1.5 && x > b.min.x - rand && x < b.max.x + rand && z > b.min.z - rand && z < b.max.z + rand) return false;
    return !this.kreise.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + rand);
  }

  grundHoehe() {
    return -60;
  }

  punktInWand(p) {
    return p.y < this.wasserHoehe(p.x, p.z) - 0.15 || super.punktInWand(p);
  }

  kollidieren(p, r, hoehe) {
    super.kollidieren(p, r, hoehe);
    // Runde Relings der Labore, offen nur zum Steg
    if (p.y < 2.4 || p.y > 4.1 || p.z < -52 || p.z > -26) return;
    for (const l of LABORE) {
      const dx = p.x - l.x, dz = p.z - l.z, d = Math.hypot(dx, dz), max = 9.3 - r;
      if (d <= max || d > 10.2 || (Math.abs(dz) < 1.95 && dx * l.seite > 0)) continue;
      p.x = l.x + (dx / d) * max;
      p.z = l.z + (dz / d) * max;
    }
  }

  gischtStoss(ort, anzahl, gross = 1) {
    const fx = this.spiel.effekte, o = V(ort.x, this.wasserHoehe(ort.x, ort.z) + 0.1, ort.z);
    if (o.y === -Infinity) return;
    fx.partikelAusstossen(o, Math.round(anzahl), { farbe: 0xbfe8ea, tempo: 5 * Math.sqrt(gross), leben: 0.9, groesse: 0.2 * gross, schwerkraft: -9, richtung: V(0, 1, 0) });
    fx.partikelAusstossen(o, Math.ceil(anzahl / 8), { farbe: 0x7fb8bc, tempo: 1.6 * gross, leben: 1.2, groesse: 0.9 * gross, schwerkraft: 0.4 });
  }

  pegelSetzen(y) {
    this.pegel = y;
    this.wasserB.setzen(y);
  }

  wehrSetzen() {
    for (const w of this.wehr) w.scale.x = 1 - this.drossel * 0.72;
  }

  // ================================================================ Missionsablauf
  get auftrag() {
    const an = this.pumpen.filter((p) => p.an).length, aus = this.verteiler.filter((v) => v.aus).length;
    switch (this.phase) {
      case 'ventil': return 'Überquere die Pontons und schließe den Wehrschieber auf der anderen Seite des Beckens.';
      case 'tunnel': return 'Kehre zurück – die Fähre bringt dich zum Deck – und betritt den Tunnel zur Pumpenhalle.';
      case 'pumpen': return `Starte die Pumpen an den beiden Rundlaboren (${an}/2).`;
      case 'haupt': return 'Aktiviere die Entwässerungsanlage an der Hauptsteuerung.';
      case 'absenken': return `Halte den Balkon, bis die Halle entwässert ist – ${Math.floor(((PEGEL.voll - this.pegel) / (PEGEL.voll - PEGEL.leer)) * 100)} %.`;
      case 'strom1': return 'Steige hinab und schalte Stromverteiler 1 ab.';
      case 'versunken': return 'Überquere die versinkenden Plattformen zur Mastinsel.';
      case 'strom2': return `Schalte die Stromverteiler neben der Mastinsel ab (${aus}/3).`;
      case 'aufzug': return 'Fahre mit dem Lastenaufzug hinauf zur zentralen Druckschleuse.';
      case 'druck': return `Öffne beide Druckventile (${this.ventile.filter((v) => v.auf).length}/2).`;
      case 'ausgleich': return `Halte die Stellung bis zum Druckausgleich – ${Math.floor(this.druck * 100)} %.`;
      case 'zugang': return 'Betritt die Flutkammer hinter der Druckschleuse.';
      case 'boss': return 'Besiege die Hydrobestie – wechsle rechtzeitig die Plattform.';
      case 'ausgang': return 'Verlasse die Flutkammer über den aufgetauchten Steg.';
      default: return 'Flutkammer durchquert.';
    }
  }

  phaseAb(id) {
    const f = ['ventil', 'tunnel', 'pumpen', 'haupt', 'absenken', 'strom1', 'versunken', 'strom2', 'aufzug', 'druck', 'ausgleich', 'zugang', 'boss', 'ausgang', 'sieg'];
    return f.indexOf(this.phase) >= f.indexOf(id);
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten('hoehle');
    if (this.checkpoint !== 'start') {
      this.anzug('Checkpoint geladen. Alle Systeme bereit.', 3000);
      return;
    }
    this.anzug('Tiefe: 14,6 Kilometer. Überflutete Forschungsanlage. Wassertemperatur 31 Grad – das Wasser kommt nicht von oben.', 7500);
    this.nach(8, () => this.taven('Vierzehn Kilometer Fels über mir, und ich hole mir nasse Füße.', 5000));
    this.nach(3, () => this.hinweis('Tiefes Wasser reißt dich mit: Die Rettungsleine zieht dich zurück, das kostet Energie. Flaches Wasser bremst nur.', 8000));
  }

  checkpointAnwenden(cp) {
    const stufe = STUFEN.indexOf(cp), erledigt = (...ids) => ids.forEach((id) => this.ausgeloest.add(id));
    if (stufe >= 1) {
      erledigt('a1', 'a2', 'a3', 'a4');
      this.drossel = 1;
      this.torSetzen(this.torTunnel, true, true);
      this.phase = 'pumpen';
      this.spawn.set(-3.5, 3, -29);
    }
    if (stufe >= 2) {
      erledigt('c1', 'd1', 'd2', 'e1');
      for (const p of this.pumpen) {
        p.an = true;
        this.gruen(p.pult);
      }
      this.gruen(this.hauptSchirm);
      this.pegel = PEGEL.leer;
      this.phase = 'strom1';
      this.spawn.set(0, 3, -40);
    }
    if (stufe >= 3) {
      erledigt('f1', 'f2');
      this.verteilerAus(this.verteiler[0], true);
      this.phase = 'strom2';
      this.spawn.set(0, 0, -81);
    }
    if (stufe >= 4) {
      erledigt('g1', 'g2', 'g3', 'h1');
      for (const v of this.verteiler) if (!v.aus) this.verteilerAus(v, true);
      this.aufzug.t = 1;
      this.aufzugStellen(null);
      this.phase = 'druck';
      this.spawn.set(0, 6, -114);
    }
    if (stufe >= 5) {
      erledigt('i1', 'i2');
      this.druck = 1;
      for (const v of this.ventile) v.auf = true;
      this.torSetzen(this.torSchleuse, true, true);
      this.torSetzen(this.torArena, true, true);
      this.phase = 'zugang';
      this.spawn.set(0, 6, -139);
    }
    this.sicher.copy(this.spawn);
    this.sicherAlt.copy(this.spawn);
  }

  wehrDrosseln() {
    this.phase = 'tunnel';
    this.wehrRad.drehen = 3;
    spiele('motor');
    this.torSetzen(this.torTunnel, true);
    this.station('Zulauf gedrosselt. Tunnel zur Pumpenhalle entriegelt. Fährbetrieb aufgenommen.', 5500);
    this.ausloesen('a4');
    this.nach(6.5, () => this.funk('PROTOKOLL 44 – DR. VOSS', '„Wir haben die Kammern nicht geflutet. Eines Morgens stand das Wasser einfach da. Es war warm. Wie Körperwärme.“', 8000));
  }

  pumpeStarten(p) {
    if (p.an) return;
    p.an = true;
    this.gruen(p.pult);
    spiele('generator');
    if (this.pumpen.every((x) => x.an)) {
      this.phase = 'haupt';
      this.station('Beide Pumpen laufen. Entwässerung kann an der Hauptsteuerung ausgelöst werden.', 5000);
    } else {
      this.anzug('Pumpe eins läuft. Die zweite steht am gegenüberliegenden Rundlabor.', 4500);
    }
  }

  entwaessern() {
    this.phase = 'absenken';
    this.gruen(this.hauptSchirm);
    spiele('generator');
    this.spiel.kamera.schuetteln(0.5);
    this.station('Entwässerung läuft. Warnung: Bewegung im Becken.', 4500);
    this.nach(1.5, () => this.ausloesen('e1'));
  }

  verteilerAus(v, still = false) {
    v.aus = true;
    this.gruen(v.mat);
    if (v.nr === 1) this.vorhaenge[0].abschalten();
    for (const f of this.stromfelder.slice((v.nr - 1) * 2, v.nr * 2)) f.aus = true;
    const alle = this.verteiler.every((x) => x.aus);
    if (alle) this.vorhaenge[1].abschalten();
    if (still) return;
    spiele('terminal');
    if (v.nr === 1) {
      this.phase = 'versunken';
      this.station('Verteiler 1 getrennt. Feld am unteren Deck abgeschaltet.', 4000);
      this.hinweis('Die Plattformen versinken im festen Takt. Rotes Blinken: sofort weiterspringen!', 7000);
      this.nach(5, () => this.funk('PROTOKOLL 47 – DR. VOSS', '„Die Wartungsmaschinen gehen freiwillig ins Wasser. Sie kommen mit Flossen zurück. Wir haben ihnen keine Flossen gebaut.“', 8000));
    } else if (alle) {
      this.phase = 'aufzug';
      this.station('Alle Verteiler getrennt. Lastenaufzug freigegeben.', 4500);
    } else this.anzug('Verteiler getrennt. Einer speist das Feld vor dem Aufzug noch.', 4000);
  }

  ventilOeffnen(v) {
    v.auf = true;
    v.rad.drehen = 2.5;
    spiele('motor');
    if (!this.ventile.every((x) => x.auf)) return;
    this.phase = 'ausgleich';
    this.station('Druckausgleich der zentralen Schleuse eingeleitet. Bitte Abstand halten.', 4500);
    this.ausloesen('i2');
  }

  bossBeginn() {
    this.phase = 'boss';
    this.torSetzen(this.torArena, false);
    this.boss = this.bestie;
    this.bestie.aktivieren();
    this.nach(1.5, () => this.funk('HYDROBESTIE', '… Druck … steigt … Eindringling … im … Kreislauf …', 5000));
    this.nach(6.5, () => this.taven('Kreislauf. Es hält sich für ein Organ.', 3800));
    this.nach(4, () => this.hinweis('Zwei Kiemenreaktoren leuchten seitlich am Kopf – zerstöre sie, um die Bestie zu betäuben. Der Kehlkern liegt nur bei offenem Rachen frei.', 8500));
    this.nach(14, () => this.phase === 'boss' && this.anzug('Vier Plattformen, verbunden durch Stege. Taucht sie ab, achte auf die Lampen am Deckrand.', 6500));
  }

  bossKieme(uebrig) {
    this.anzug(uebrig ? 'Kiemenreaktor zerstört. Sie ist betäubt – in den Rachen feuern!' : 'Beide Reaktoren zerstört. Der Kehlkern ist ihre letzte Energiequelle!', 4500);
  }

  bossVerstaerkung() {
    const p = this.plattformen.find((x) => x.drauf(this.spieler.position, 3)) || this.plattformen[0];
    if (this.feinde.filter((f) => !f.zerstoert && f !== this.bestie).length > 1) return;
    for (const s of [-1, 1]) {
      const x = p.ort.x + s * (p.b / 2 - 2.5), f = new Lurch(this, V(x, p.ruhe.y, p.ort.z), V(p.ort.x + s * (p.b / 2 + 4), PEGEL.kammer - 0.6, p.ort.z));
      f.alarmiert = true;
      this.feindHinzufuegen(f);
    }
    this.anzug('Zwei Lurche folgen ihr an Deck.', 3000);
  }

  bossBesiegt() {
    this.phase = 'ausgang';
    for (const f of this.feinde) if (!f.zerstoert && f !== this.bestie) f.schaden(9999);
    this.nach(2.5, () => {
      spiele('erfolg');
      this.taven('Und bleib unten.', 2800);
    });
    this.nach(5, () => {
      this.stegHebt = true;
      this.torSetzen(this.torAusgang, true);
      this.station('Druck normalisiert. Wartungssteg an der Ostseite wird angehoben.', 5000);
    });
    this.nach(11, () => this.funk('PROTOKOLL 52 – DR. VOSS', '„Das Wasser fließt nicht ab. Es wird gepumpt. Im Takt. Zweiundfünfzig Schläge pro Minute.“', 8000));
  }

  verlassen() {
    this.phase = 'sieg';
    this.spieler.siegen();
    spiele('erfolg');
    this.nach(1.5, () => this.taven('Zweiundfünfzig Schläge. Das ist kein Pumpwerk. Das ist ein Puls.', 5000));
    this.nach(6, () => this.spiel.levelGeschafft());
  }

  beiFeindZerstoert() {}

  // ================================================================ Update
  grafikUpdate(dt, spieler, kamera) {
    const z = kamera.position.z, spiegel = !!this.spiel.q.spiegel;
    const damm = z > -31, halle = z < -13 && z > -146, kammer = z < -126;
    this.wasserA.mesh.visible = damm;
    this.wasserB.mesh.visible = halle;
    this.wasserC.mesh.visible = kammer;
    // Immer nur eine Spiegelung gleichzeitig
    this.wasserA.spiegel.visible = spiegel && z > -20;
    this.wasserB.spiegel.visible = spiegel && z <= -20 && z > -136;
    this.wasserC.spiegel.visible = spiegel && z <= -136;
    for (const o of this.bereiche.damm) o.visible = damm;
    for (const o of this.bereiche.halle) o.visible = halle;
    for (const o of this.bereiche.kammer) o.visible = kammer;
    super.grafikUpdate(dt, spieler, kamera);
  }

  grafikEntsorgen() {
    super.grafikEntsorgen();
    for (const w of [this.wasserA, this.wasserB, this.wasserC]) w.spiegel.dispose();
  }

  plattformenBewegen(dt, spieler) {
    const p = spieler.position;
    for (const q of this.pontons) {
      q.last += ((q.drauf(p) ? 0.16 : 0) - q.last) * Math.min(1, dt * 3);
      q.bewegen(q.ort.x, -0.15 + Math.sin(this.zeit * 1.1 + q.phase) * 0.07 - q.last, q.ort.z, spieler);
    }
    for (const s of this.sinker) s.update(spieler);
    if (this.phase === 'tunnel') {
      // Pendelt zwischen Kanzel und Deck, mit Halt an beiden Seiten
      this.faehreT = (this.faehreT + dt) % 24;
      const t = this.faehreT, f = t < 4 ? 0 : t < 12 ? (t - 4) / 8 : t < 16 ? 1 : 1 - (t - 16) / 8;
      this.faehre.bewegen(30.6 - glatt(f) * 23.8, Math.sin(this.zeit) * 0.04, 14, spieler);
    }
    this.aufzugAktualisieren(dt, spieler);
    for (const k of this.plattformen) k.update(dt, spieler);
    if (this.stegHebt) this.ausgangSteg.bewegen(28.65, Math.min(6, this.ausgangSteg.ort.y + dt * 1.2), -210, spieler);
  }

  update(dt, spieler) {
    this.spieler = spieler;
    this.basisUpdate(dt, spieler);
    this.zeitgeberAktualisieren(dt);
    this.plattformenBewegen(dt, spieler);
    const p = spieler.position, fx = this.spiel.effekte, tiefe = this.wasserHoehe(p.x, p.z) - p.y;
    this.rettungsleine(dt, spieler, {
      verloren: tiefe > 1.15,
      verlust: 18,
      unsicher: (q) => tiefe > 0.15 || this.sinker.some((s) => s.drauf(q, 1)) || this.beweglich.some((s) => s.drauf(q, 1)) || this.stromfelder.some((s) => !s.aus && Math.abs(q.x - s.mesh.position.x) < s.b / 2 + 0.3 && Math.abs(q.z - s.mesh.position.z) < s.t / 2),
    });
    // Waten: bremst und spritzt
    if (tiefe > 0.25 && spieler.amBoden) {
      const k = Math.exp(-dt * 9 * klemme(tiefe, 0, 1));
      spieler.geschwindigkeit.x *= k;
      spieler.geschwindigkeit.z *= k;
    }
    if (tiefe > 0.03 && spieler.amBoden && (this.waten += Math.hypot(spieler.geschwindigkeit.x, spieler.geschwindigkeit.z) * dt) > 0.8) {
      this.waten = 0;
      this.gischtStoss(p, 7, 0.6);
    }

    switch (this.phase) {
      case 'ventil':
        if (p.z < 22) this.ausloesen('a1');
        if (p.z < 22) this.einmal('lurch', () => this.nach(1, () => this.hinweis('Lurche springen aus dem Wasser an Deck. Ducken sie sich mit flackernden Augen, folgt ein Sprung – seitlich ausweichen!', 7000)));
        if (p.x > 10) this.ausloesen('a2');
        if (p.x > 10) this.einmal('hecht', () => this.nach(2, () => this.hinweis('Hechte tauchen nur zum Feuern auf. Unter Wasser sind sie nicht zu treffen – warte den Moment ab.', 6500)));
        if (p.x > 32) this.ausloesen('a3');
        break;
      case 'tunnel':
        if (p.z < -28) {
          this.phase = 'pumpen';
          this.spiel.checkpointErreicht?.('halle');
          this.taven('Eine ganze Halle, bis zum Hals unter Wasser. Und irgendwo da unten geht es weiter.', 5000);
        }
        break;
      case 'pumpen':
        if (p.z < -32.5) this.ausloesen('c1');
        if (p.x < -17) this.ausloesen('d1');
        if (p.x > 18) this.ausloesen('d2');
        break;
      case 'absenken':
        this.pegelSetzen(Math.max(PEGEL.leer, this.pegel - (dt * (PEGEL.voll - PEGEL.leer)) / 13));
        if (this.pegel <= PEGEL.leer) {
          this.phase = 'strom1';
          this.spiel.checkpointErreicht?.('entwaessert');
          spiele('erfolg');
          this.station('Wasserstand auf Wartungsniveau. Achtung: Die unteren Stege stehen unter Spannung.', 5500);
        }
        break;
      case 'strom1':
        if (p.z < -48) this.ausloesen('f1');
        if (p.z < -50) this.einmal('strom', () => this.hinweis('Überspülte Stege stehen im Takt unter Strom. Rotes Blinken warnt – der gestreifte Absatz in der Mitte ist sicher.', 7500));
        if (p.x < -11) this.ausloesen('f2');
        break;
      case 'versunken':
        if (p.z < -79.6 && p.y > -0.2) {
          this.phase = 'strom2';
          this.spiel.checkpointErreicht?.('mast');
          this.ausloesen('g1');
        }
        break;
      case 'strom2':
        if (p.z < -81.5) this.ausloesen('g1');
        if (p.x > 11) this.ausloesen('g2');
        if (p.x < -11) this.ausloesen('g3');
        break;
      case 'aufzug':
        if (p.z < -112.3 && p.y > 5.5) {
          this.phase = 'druck';
          this.spiel.checkpointErreicht?.('schleuse');
          this.ausloesen('i1');
        }
        break;
      case 'druck':
        if (p.z < -115) this.ausloesen('i1');
        break;
      case 'ausgleich':
        this.druck = Math.min(1, this.druck + dt / 15);
        if (Math.random() < dt * 14) {
          const s = Math.random() < 0.5 ? -1 : 1;
          fx.partikelAusstossen(V(s * 5.6, 8.6 + Math.random() * 4, -123.6), 5, { farbe: 0xbfe4e6, tempo: 4, leben: 0.9, groesse: 0.6, schwerkraft: 0.8 });
        }
        if (this.druck >= 1) {
          this.phase = 'zugang';
          this.torSetzen(this.torSchleuse, true);
          this.torSetzen(this.torArena, true);
          this.spiel.kamera.schuetteln(0.6);
          spiele('erfolg');
          this.station('Druckausgleich abgeschlossen. Zentrale Druckschleuse geöffnet.', 4500);
        }
        break;
      case 'zugang':
        if (p.z < -130) this.einmal('bestie', () => {
          this.spiel.checkpointErreicht?.('bestie');
          this.anzug('Große Masse unter der Oberfläche. Sie bewegt sich. Sie bewegt sich schnell.', 5000);
        });
        if (p.z < -151) this.bossBeginn();
        break;
      case 'ausgang':
        if (p.x > 43.5 && p.z < -200) this.verlassen();
        break;
    }

    for (const f of this.stromfelder) f.update(dt, spieler);
    for (const v of this.vorhaenge) v.update(dt, spieler);
    this.vorraeteAktualisieren(dt, spieler);
    this.toreAktualisieren(dt);
    for (const q of this.pumpen) {
      q.tempo += ((q.an ? 7 : 0) - q.tempo) * Math.min(1, dt);
      q.rotor.rotation.y += q.tempo * dt;
    }
    for (const r of [this.wehrRad, ...this.ventile.map((v) => v.rad)]) if (r.drehen > 0) {
      r.drehen -= dt;
      r.rad.rotation.z -= dt * 5;
    }
    this.zeiger.rotation.z = 2.2 - this.druck * 4.4 + (this.phase === 'ausgleich' ? Math.sin(this.zeit * 21) * 0.05 : 0);
    if (this.phaseAb('tunnel') && this.drossel < 1) {
      this.drossel = Math.min(1, this.drossel + dt / 4);
      this.wehrSetzen();
    }
    const an = this.vorhaenge.some((v) => !v.aus) && p.z < -46;
    this.wasserB.u.strom.value += ((an ? 0.05 : 0) - this.wasserB.u.strom.value) * Math.min(1, dt * 2);
    // Gischt an den Wasserfällen in Hörweite
    for (const g of this.gischt) {
      if (Math.abs(g.ort.z - p.z) > 48 || Math.random() > dt * (g.damm ? 16 - this.drossel * 11 : 8)) continue;
      const b = g.breite * (g.damm ? 1 - this.drossel * 0.7 : 1), o = V(g.ort.x + (Math.random() - 0.5) * b, this.wasserHoehe(g.ort.x, g.ort.z) + 0.2, g.ort.z + (Math.random() - 0.5) * 2);
      fx.partikelAusstossen(o, 2, { farbe: 0x9fd0d4, tempo: 2.6, leben: 1.6, groesse: 1.3, schwerkraft: 0.4 });
    }
  }

  entsorgen() {
    umgebungStoppen();
  }
}

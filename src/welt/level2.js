import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LevelBasis } from './levelBasis.js';
import { Aufklaerungsdrohne, Spaeher, Geschuetzturm } from './feinde.js';
import { Grabenkoloss } from './grabenkoloss.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import {
  gitterbodenTextur, felsTextur, betonTextur, warnstreifenTextur, wasserfallTextur,
  bildschirmTextur, zufallsGenerator, punktTextur, paneelTextur, mitRelief,
} from './texturen.js';
import { himmelBauen, innenUmgebung, weltUV, felsRelief, felsbrocken, lichtkegel, Schwebeteilchen, tiefenNebel, STIMMUNG } from './grafik.js';
import { dazu, fass, haengekabel, rohrbuendel, schutt } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 2 – TIEFENTOR  (Kapitel I – Der Abstieg)
// Gewaltige Tiefbohranlage im Gebirge. Ablauf:
//   A  Bohrplattformen am Steilhang (Lücke im Deck, Gleisbrücke, Kran)
//   B  Förderstollen: drei feindliche Kontrollsysteme deaktivieren (Geschütztürme)
//   C  Abbaugalerie: beweglichen Bohrmaschinen ausweichen
//   D  Kaverne: Steuerkabine – unterirdischen Zugang aktivieren (Kran senkt Brücke)
//   E  Grabensohle vor dem zentralen Tiefentor: Endboss GRABENKOLOSS
// Checkpoints: start · stollen · kaverne · arena
// Koordinaten: „vorwärts“ = -Z. Abgründe: grundHoehe() liefert -200.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.05) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const glatt = (a, b, x) => {
  const t = klemme((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Stollen (runder Querschnitt)
const STOLLEN_X = 2.5;
const STOLLEN_R = 10.5;

export class Level2 extends LevelBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 2 – Tiefentor';
    this.sichtweite = 125;
    this.phase = 'plattform';
    this.spawn = new THREE.Vector3(1, 0, 9);
    this.spawnGier = Math.PI;
    this.tore = [];
    this.vorraete = [];
    this.knoten = [];
    this.bohrer = [];
    this.erzBrocken = [];
    this.wasserfaelle = [];
    this.hinweiseGezeigt = new Set();
    this.timer = [];
    this.zufall = zufallsGenerator(77);
    this.drinnen = 0;

    // Begehbare Flächen über Abgründen (Rechtecke) und Abgrund-Zonen
    this.boeden = [];
    this.abgruende = [
      { x0: -80, x1: -9, z0: -47, z1: 40 }, // links der Bohrplattform
      { x0: -9, x1: 7.5, z0: -18.8, z1: -16 }, // eingestürztes Deck
      { x0: -45, x1: 45, z0: -224, z1: -160.5 }, // Kaverne
    ];

    this.material();
    this.baueHimmelUndLicht();
    this.bauePlattform();
    this.baueStollen();
    this.baueGalerie();
    this.baueKaverne();
    this.baueArena();
    this.baueHintergrund();
    this.ausstatten();

    this.begegnungen = {
      e1: () => [this.drohne(-4, 9, -14), this.drohne(6, 10, -22), this.spaeher(2, -11)],
      e2: () => [this.spaeher(-3, -36), this.spaeher(6, -41), this.drohne(0, 10, -44)],
      e3: () => [this.spaeher(-2, -80), this.spaeher(5, -86)],
      e4: () => [this.drohne(-2, 8, -102), this.drohne(8, 8, -97), this.spaeher(2, -105)],
      e5: () => [this.drohne(0, 9, -140), this.drohne(12, 9, -152)],
      e6: () => [this.spaeher(13, -181), this.spaeher(-6, -195), this.drohne(2, 9, -196)],
      e7: () => [this.drohne(-8, 11, -186), this.drohne(12, 11, -206), this.drohne(2, 13, -218)],
      e8: () => [this.drohne(-20, 12, -250), this.drohne(22, 12, -276)],
    };
    this.ausgeloest = new Set();

    this.checkpointAnwenden(checkpoint);
    // Bewegliche Teile von der Zusammenfassung ausnehmen
    const beweglich = [
      this.kranPendel, this.bruecke, this.barriere, this.bohrkopf,
      ...this.bohrer.map((b) => b.gruppe), ...this.torSegmente.map((s) => s.gruppe),
      ...this.tore.map((t) => t.gruppe), ...this.vorraete.map((v) => v.gruppe),
      ...this.feinde.map((f) => f.gruppe || f.wurzel),
    ];
    for (const o of beweglich) if (o) o.userData.dynamisch = true;
    this.statischZusammenfassen();
  }

  // ================================================================ Abgründe
  grundHoehe(x, z) {
    for (const b of this.boeden) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b.y || 0;
    for (const a of this.abgruende) if (x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1) return -200;
    return 0;
  }

  boden(x0, x1, z0, z1, y = 0) {
    const b = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y };
    this.boeden.push(b);
    return b;
  }

  // Reine Kulisse und Stimmung – ohne Einfluss auf Laufwege
  ausstatten() {
    const M = this.M, S = this.szene, z = zufallsGenerator(505);
    // Im Berg gilt eine eigene, dunkle Umgebungsreflexion
    this.umgebungAussen = this.himmel.umgebung;
    const innen = innenUmgebung(this.spiel.renderer, { oben: 0x1a1816, wand: 0x14110e, unten: 0x0c0a08, band: 0xffc080, helligkeit: 7, zweitband: 0xff9040 });
    this.umgebungInnen = innen.umgebung;
    const alt = this.himmel.entsorgen;
    this.himmel.entsorgen = () => { alt(); innen.entsorgen(); };
    // A: Bohrplattform – Fässer, Rohre, Schneereste, Leitungen
    for (const [x, zz, l] of [[12.4, 6, 0], [11.7, 6.7, 0], [12.5, 7.4, 1], [-7.6, -30.5, 0], [-7.8, -31.4, 0], [12.4, -24, 0], [5.6, -40.5, 0], [6.4, -41, 1]]) fass(S, M.gelb, M.metallDunkel, x, 0, zz, !!l);
    rohrbuendel(S, M.metall, M.metallDunkel, 'z', 13.4, 4.2, -15, 60, [0.3, 0.18, 0.18], [0, 1, 0]);
    rohrbuendel(S, M.metall, M.metallDunkel, 'z', -8.4, -1.9, -16, 58, [0.28, 0.2], [0, -1, 0]);
    for (const zz of [6, -8, -24, -38]) haengekabel(S, M.metallDunkel, [13.4, 9, zz], [-5, 13, zz - 4], 3, 0.035);
    for (let i = 0; i < 26; i++) {
      const links = z() < 0.35;
      const r = 0.5 + z() * 1.3;
      dazu(S, felsbrocken(r), M.schnee, links ? -8.2 + z() * 0.6 : 12.4 + z() * 1.4, -r * 0.52, 12 - z() * 56, 0, z() * 6, 0, false).scale.y = 0.62;
    }
    // B: Stollen – Schutt am Rand, Kabelbühnen, sichtbares Licht
    for (const zz of [-54, -72, -91, -104]) for (const x of [-6.6, 11.8]) schutt(S, M.erz, M.metallDunkel, x, zz + z() * 6, 1.2, 16, z);
    for (let zz = -50; zz > -112; zz -= 14) S.add(lichtkegel(new THREE.Vector3(STOLLEN_X, STOLLEN_R - 1, zz), 8.4, 3.2, 0xcfe4ff, 0.075));
    for (let zz = -50; zz > -108; zz -= 7) {
      haengekabel(S, M.metallDunkel, [-3, 8.6, zz], [-3, 8.6, zz - 7], 0.5);
      haengekabel(S, M.metallDunkel, [-3.4, 8.3, zz], [-3.4, 8.3, zz - 7], 0.8, 0.045);
    }
    for (const zz of [-79, -108]) {
      const l = new THREE.PointLight(0xffb070, 85, 36, 1.6);
      l.position.set(STOLLEN_X, 8, zz);
      S.add(l);
    }
    // C: Galerie – Geröll und Stempel
    for (let i = 0; i < 22; i++) {
      const g = 0.4 + z() * 1.3, rechts = z() < 0.6;
      dazu(S, felsbrocken(g), M.felsFlach, rechts ? 19.4 - z() * 0.6 : -13.6 + z() * 0.5, g * 0.3, -114 - z() * 44, z() * 3, z() * 3);
    }
    for (const zz of [-117, -141, -157]) {
      S.add(lichtkegel(new THREE.Vector3(3, 16.6, zz), 16, 5, 0xffe0b0, 0.07));
      const l = new THREE.PointLight(0xffd0a0, 60, 30, 1.5);
      l.position.set(3, 12, zz);
      S.add(l);
    }
    // D: Kaverne – Tragseile, Tropfsteine, zusätzliches Kabinenlicht
    for (let i = 0; i < 42; i++) {
      const h = 2 + z() * 8;
      dazu(S, new THREE.ConeGeometry(0.4 + z() * 1.2, h, 7), M.felsDunkel, -38 + z() * 76, 30.4 - h / 2, -162 - z() * 60, Math.PI, z() * 6, 0, false);
    }
    for (const [x, zz] of [[2, -164], [13, -181], [-6, -194], [3, -218], [18, -205]]) {
      const l = new THREE.PointLight(0xffb060, 34, 26, 1.5);
      l.position.set(x, 6, zz);
      S.add(l);
      dazu(S, new THREE.BoxGeometry(0.9, 0.16, 0.5), M.orange, x, 7, zz, 0, 0, 0, false);
      dazu(S, new THREE.CylinderGeometry(0.02, 0.02, 24, 4), M.metallDunkel, x, 19, zz, 0, 0, 0, false);
      this.hoefe.dazu(x, 6.9, zz, 0xffa040, 3.4, 0.35);
      S.add(lichtkegel(new THREE.Vector3(x, 6.9, zz), 7, 3, 0xffa040, 0.12));
    }
    // E: Grabensohle – Geröll am Fuß der Wände, Lichtkegel der Flutlichter
    for (let i = 0; i < 54; i++) {
      const g = 0.5 + z() * z() * 2.4, w = z();
      const x = w < 0.4 ? -35.4 + z() : w < 0.7 ? 35.4 - z() : -34 + z() * 68;
      const hinten = w >= 0.7;
      if (hinten && Math.abs(x - 2) < 13) continue;
      dazu(S, felsbrocken(g), M.felsFlach, x, g * 0.25, hinten ? -297.4 + z() : -234 - z() * 62, z() * 3, z() * 3);
    }
    for (const [x, zz] of [[-33, -236], [33, -236], [-33, -292], [33, -292]]) {
      S.add(lichtkegel(new THREE.Vector3(x * 0.98, 18.5, zz), 34, 11, 0xdce8ff, 0.1, new THREE.Vector3(x * 0.15, 0, -264)));
      this.hoefe.dazu(x * 0.97, 18.6, zz, 0xe0ecff, 7, 0.45);
    }
    for (const x of [-13, 17]) {
      const l = new THREE.PointLight(0xe8f0ff, 95, 60, 1.35);
      l.position.set(x, 15, -254);
      S.add(l);
    }
    for (const [x, zz] of [[-8.4, 8], [-8.4, -6], [-8.4, -14], [-8.4, -21], [-8.4, -30], [-8.4, -40]]) this.hoefe.dazu(x, 1.76, zz, 0xff3018, 1.8, 0.4);
    // Schneefall draußen, Staub im Berg, Glut aus der Kaverne
    this.schnee = new Schwebeteilchen(S, { anzahl: 1100, bereich: 32, farbe: 0xf4f8ff, groesse: 0.055, wind: [1.1, -1.5, 0.5], wirbel: 0.5, staerke: 0.85, additiv: false });
    this.staub = new Schwebeteilchen(S, { anzahl: 500, bereich: 24, farbe: 0xffd8a8, groesse: 0.028, wind: [0.12, 0.04, 0.16], staerke: 0.5 });
    this.glutStaub = new Schwebeteilchen(S, { anzahl: 420, bereich: 40, farbe: 0xff7a2a, groesse: 0.06, wind: [0.2, 1.4, 0.1], wirbel: 1.2, staerke: 1, funkeln: 1 });
    this.teilchen.push(this.schnee, this.staub, this.glutStaub);
    tiefenNebel(-3, -42, 0x9a3406, 0);
  }

  // ================================================================ Material
  material() {
    const gitter = gitterbodenTextur();
    const fels = felsTextur(41);
    const felsDunkel = felsTextur(43);
    this.M = {
      deck: new THREE.MeshStandardMaterial({ ...mitRelief(gitter, 3), color: 0xc0c4c8, roughness: 0.35, metalness: 0.6 }),
      beton: new THREE.MeshStandardMaterial({ ...mitRelief(betonTextur(7), 2), roughness: 0.85, metalness: 0.05 }),
      fels: new THREE.MeshStandardMaterial({ ...mitRelief(fels, 4), color: 0xc4beb6, roughness: 0.95 }),
      felsDunkel: new THREE.MeshStandardMaterial({ ...mitRelief(felsDunkel, 4), color: 0xa09890, roughness: 0.95 }),
      felsFlach: new THREE.MeshStandardMaterial({ color: 0x5c5650, roughness: 0.95, flatShading: true }),
      metall: new THREE.MeshStandardMaterial({ color: 0x55585b, roughness: 0.45, metalness: 0.8 }),
      metallDunkel: new THREE.MeshStandardMaterial({ color: 0x27292b, roughness: 0.5, metalness: 0.75 }),
      container: new THREE.MeshStandardMaterial({ ...mitRelief(paneelTextur(1), 3), color: 0x6c757c, roughness: 0.6, metalness: 0.6 }),
      gelb: new THREE.MeshStandardMaterial({ color: 0xb08a2a, roughness: 0.5, metalness: 0.5 }),
      gelbDunkel: new THREE.MeshStandardMaterial({ color: 0x6e5a28, roughness: 0.55, metalness: 0.5 }),
      warn: new THREE.MeshStandardMaterial({ map: warnstreifenTextur(), roughness: 0.6 }),
      orange: new THREE.MeshStandardMaterial({ color: 0xe08020, emissive: 0xff9a30, emissiveIntensity: 1.8 }),
      orangeSchwach: new THREE.MeshStandardMaterial({ color: 0x804010, emissive: 0xff8a20, emissiveIntensity: 0.7 }),
      weiss: new THREE.MeshStandardMaterial({ color: 0xdde8f0, emissive: 0xcfe4ff, emissiveIntensity: 2.2 }),
      tuerkis: new THREE.MeshStandardMaterial({ color: 0x1fb8b2, emissive: 0x22d8d2, emissiveIntensity: 1.4 }),
      rot: new THREE.MeshStandardMaterial({ color: 0xa01810, emissive: 0xff2010, emissiveIntensity: 1.8 }),
      schiene: new THREE.MeshStandardMaterial({ color: 0x6a6660, roughness: 0.3, metalness: 0.9 }),
      schwelle: new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.9 }),
      erz: new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.9, flatShading: true }),
      schnee: new THREE.MeshStandardMaterial({ color: 0xc8d2da, roughness: 1, flatShading: true }),
      berg: new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 1, flatShading: true }),
      laser: new THREE.MeshBasicMaterial({ color: 0xff2a10, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      glut: new THREE.MeshBasicMaterial({ color: 0xff6a18 }),
    };
    this.M.warn.map.repeat.set(3, 1);
  }

  // ================================================================ Himmel & Licht
  baueHimmelUndLicht() {
    // Winterlicher Gebirgshimmel (einmalig gebacken, inklusive Bergketten)
    this.himmel = himmelBauen(this.spiel.renderer, {
      oben: 0x3e5874, horizont: 0x8d9ba8, wolken: 0xa9b4be, wolkenSchatten: 0x566574, deckung: 0.6,
      sonne: [-0.6, 0.42, -0.5], sonnenFarbe: 0x8a6a48, berg: 0x2c343e, schnee: 0x73859a, berghoehe: 0.34, dunst: 0.5,
    });
    this.himmel.mesh.position.set(0, -30, -20);
    this.szene.add(this.himmel.mesh);
    this.szene.environment = this.himmel.umgebung;
    this.bild = { belichtung: 1.0, kontrast: 1.12, saettigung: 1.1, schatten: 0xeaf2ff, lichter: 0xfff6ea };
    this.nebelAussen = new THREE.Color(0x76838f);
    this.nebelInnen = new THREE.Color(0x2a231c);
    this.nebelKaverne = new THREE.Color(0x45200e);
    this.nebelArena = new THREE.Color(0x35322f);
    this.szene.fog = new THREE.FogExp2(this.nebelAussen.clone(), 0.009);

    this.hemi = new THREE.HemisphereLight(0xb0c0d0, 0x3a3630, 0.6);
    this.szene.add(this.hemi);
    const sonne = new THREE.DirectionalLight(0xffeedd, 1.9);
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
  gelaender(x0, z0, x1, z1, hoehe = 1.1) {
    const M = this.M;
    const laenge = Math.hypot(x1 - x0, z1 - z0);
    const winkel = Math.atan2(x1 - x0, z1 - z0);
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    for (const y of [hoehe, hoehe * 0.55]) {
      const rohr = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, laenge, 6), M.gelb);
      rohr.rotation.x = Math.PI / 2;
      rohr.position.set(0, y, 0);
      const g = new THREE.Group();
      g.position.set(mx, 0, mz);
      g.rotation.y = winkel;
      g.add(rohr);
      this.szene.add(g);
    }
    const n = Math.max(1, Math.round(laenge / 2));
    for (let i = 0; i <= n; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, hoehe, 0.08), M.gelbDunkel);
      p.position.set(x0 + ((x1 - x0) * i) / n, hoehe / 2, z0 + ((z1 - z0) * i) / n);
      this.szene.add(p);
    }
    const d = 0.12;
    this.kollisionsBox(Math.min(x0, x1) - d, 0, Math.min(z0, z1) - d, Math.max(x0, x1) + d, hoehe, Math.max(z0, z1) + d);
  }

  warnlampe(x, z, hoehe = 1.6) {
    const M = this.M;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, hoehe, 8), M.metallDunkel);
    mast.position.set(x, hoehe / 2, z);
    this.szene.add(mast);
    const kopf = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.22), M.rot);
    kopf.position.set(x, hoehe + 0.16, z);
    this.szene.add(kopf);
    this.kollisionsBox(x - 0.12, 0, z - 0.12, x + 0.12, hoehe, z + 0.12);
  }

  transportkiste(x, z, drehung = 0, gross = false) {
    const M = this.M;
    const b = gross ? 2.4 : 1.5, h = gross ? 1.5 : 1.0, t = gross ? 1.4 : 1.0;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = drehung;
    const k = new THREE.Mesh(box(b, h, t, 0.06), M.container);
    k.position.y = h / 2;
    k.castShadow = true;
    k.receiveShadow = true;
    g.add(k);
    const front = new THREE.Mesh(new THREE.BoxGeometry(b * 0.55, h * 0.5, 0.04), M.gelb);
    front.position.set(b * 0.12, h * 0.5, t / 2 + 0.01);
    g.add(front);
    for (const sx of [-1, 1]) {
      const kante = new THREE.Mesh(new THREE.BoxGeometry(0.08, h + 0.02, t + 0.04), M.metallDunkel);
      kante.position.set(sx * (b / 2 - 0.05), h / 2, 0);
      g.add(kante);
    }
    this.szene.add(g);
    const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
    const hb = (b * c + t * s) / 2, ht = (b * s + t * c) / 2;
    this.kollisionsBox(x - hb, 0, z - ht, x + hb, h, z + ht);
    this.trefferObjekte.push(k);
    this.kameraObjekte.push(k);
    return g;
  }

  gleis(x, z0, z1) {
    const M = this.M;
    const laenge = Math.abs(z1 - z0);
    const mz = (z0 + z1) / 2;
    for (const s of [-0.75, 0.75]) {
      const schiene = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, laenge), M.schiene);
      schiene.position.set(x + s, 0.07, mz);
      schiene.receiveShadow = true;
      this.szene.add(schiene);
    }
    const n = Math.floor(laenge / 1.2);
    const geo = new THREE.BoxGeometry(2.3, 0.08, 0.35);
    const schwellen = new THREE.InstancedMesh(geo, M.schwelle, n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      m.makeTranslation(x, 0.04, Math.max(z0, z1) - 0.6 - i * 1.2);
      schwellen.setMatrixAt(i, m);
    }
    schwellen.receiveShadow = true;
    this.szene.add(schwellen);
  }

  erzwagen(x, z) {
    const M = this.M;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const wanne = new THREE.Mesh(box(2.3, 1.5, 4.6, 0.1), M.container);
    wanne.position.y = 1.25;
    wanne.castShadow = true;
    wanne.receiveShadow = true;
    g.add(wanne);
    for (const s of [-1, 1]) {
      const streifen = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.9, 1.0), M.gelb);
      streifen.position.set(s * 1.17, 1.3, -1.2);
      g.add(streifen);
    }
    const rahmen = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 4.8), M.metallDunkel);
    rahmen.position.y = 0.45;
    g.add(rahmen);
    for (const zz of [-1.5, 1.5]) for (const s of [-1, 1]) {
      const rad = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 12), M.metallDunkel);
      rad.rotation.z = Math.PI / 2;
      rad.position.set(s * 0.75, 0.32, zz);
      g.add(rad);
    }
    const ladung = new THREE.Mesh(felsbrocken(1.0), M.erz);
    ladung.scale.set(1, 0.4, 2);
    ladung.position.y = 2.0;
    g.add(ladung);
    const lampe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.18, 0.05), M.orange);
    lampe.position.set(0.6, 1.5, 2.33);
    g.add(lampe);
    this.szene.add(g);
    this.kollisionsBox(x - 1.15, 0, z - 2.4, x + 1.15, 2.0, z + 2.4);
    this.trefferObjekte.push(wanne);
    this.kameraObjekte.push(wanne);
  }

  fels(x, y, z, groesse, kollision = true, mat = this.M.felsFlach) {
    const m = new THREE.Mesh(felsbrocken(groesse), mat);
    m.position.set(x, y + groesse * 0.4, z);
    m.scale.y = 0.7;
    m.rotation.set(this.zufall() * 3, this.zufall() * 3, 0);
    m.castShadow = true;
    m.receiveShadow = true;
    this.szene.add(m);
    if (kollision) {
      this.kreise.push({ x, z, r: groesse * 0.85, oben: y + groesse * 1.0, aus: false });
      this.trefferObjekte.push(m);
    }
    return m;
  }

  // Felswand als großer Block mit Felstextur
  felswand(x0, x1, z0, z1, hoehe, y0 = 0, mat = this.M.fels) {
    const b = Math.abs(x1 - x0), t = Math.abs(z1 - z0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(b, hoehe, t), mat);
    m.position.set((x0 + x1) / 2, y0 + hoehe / 2, (z0 + z1) / 2);
    m.castShadow = true;
    this.szene.add(m);
    this.kollisionsBox(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y0 + hoehe, Math.max(z0, z1));
    this.trefferObjekte.push(m);
    this.kameraObjekte.push(m);
    // Dünne Durchgangswände bleiben ruhig, große Wände bekommen kräftiges Relief
    const duenn = Math.min(b, t) < 1;
    this.reliefDazu(m, mat, x0, x1, y0, y0 + hoehe, z0, z1, { ausschlag: duenn ? 0.25 : 0.75, oben: duenn ? 0 : 1.6, abHoehe: 4, kachel: 11 });
    return m;
  }

  deckPlatte(x0, x1, z0, z1, dicke = 1.2, mat = this.M.deck) {
    const m = new THREE.Mesh(weltUV(new THREE.BoxGeometry(x1 - x0, dicke, z0 - z1), 6, (x0 + x1) / 2, 0, (z0 + z1) / 2), mat);
    m.position.set((x0 + x1) / 2, -dicke / 2, (z0 + z1) / 2);
    m.receiveShadow = true;
    this.szene.add(m);
    this.trefferObjekte.push(m);
    return m;
  }

    terminalBauen(ort, drehung, beschriftung = true) {
    const M = this.M;
    const g = new THREE.Group();
    g.position.copy(ort);
    g.rotation.y = drehung;
    this.szene.add(g);
    const fuss = new THREE.Mesh(box(0.9, 1.15, 0.7), M.metallDunkel);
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
    if (beschriftung) {
      const kasten = new THREE.Mesh(box(0.9, 1.6, 0.5), M.container);
      kasten.position.set(0, 0.8, -0.65);
      g.add(kasten);
      const balken = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.02), schirmMat);
      balken.position.set(0, 1.45, -0.39);
      g.add(balken);
    }
    const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
    const hb = 0.5 * c + 0.9 * s, ht = 0.5 * s + 0.9 * c;
    this.kollisionsBox(ort.x - hb, 0, ort.z - ht, ort.x + hb, 1.2, ort.z + ht);
    this.trefferObjekte.push(fuss);
    return schirmMat;
  }

  torBauen(x, z, breite, hoehe) {
    const M = this.M;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    this.szene.add(g);
    const blatt = new THREE.Mesh(box(breite, hoehe, 0.5, 0.05), M.metall);
    blatt.position.y = hoehe / 2;
    blatt.castShadow = true;
    g.add(blatt);
    const streifen = new THREE.Mesh(new THREE.BoxGeometry(breite, 0.4, 0.52), M.warn);
    streifen.position.y = 0.4;
    g.add(streifen);
    const licht = new THREE.Mesh(new THREE.BoxGeometry(breite * 0.6, 0.12, 0.54), M.rot.clone());
    licht.position.y = hoehe - 0.5;
    g.add(licht);
    const kollision = this.kollisionsBox(x - breite / 2, 0, z - 0.4, x + breite / 2, hoehe, z + 0.4);
    this.trefferObjekte.push(blatt);
    this.kameraObjekte.push(blatt);
    const tor = { gruppe: g, kollision, licht, offen: 0, ziel: 0, hoehe, blatt };
    this.tore.push(tor);
    return tor;
  }

  torOeffnen(tor, sofort = false) {
    tor.ziel = 1;
    tor.licht.material.color.set(0x1fb8b2);
    tor.licht.material.emissive.set(0x22d8d2);
    if (sofort) tor.offen = 1;
    else spiele('tor');
  }

  torSchliessen(tor) {
    tor.ziel = 0;
    tor.kollision.aus = false;
    tor.licht.material.color.set(0xa01810);
    tor.licht.material.emissive.set(0xff2010);
    spiele('tor');
  }

  // ================================================================ A: Bohrplattform
  bauePlattform() {
    const M = this.M;
    // Decks (das zweite Deck ist durch eine Lücke getrennt)
    this.deckPlatte(-9, 14, 14, -16);
    this.deckPlatte(-9, 14, -18.8, -47);
    // Gleisbrücke über die Lücke
    this.deckPlatte(7.5, 14, -16, -18.8, 0.5, M.deck);
    for (const x of [7.7, 13.8]) {
      const traeger = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.4, 3.2), M.gelbDunkel);
      traeger.position.set(x, -0.9, -17.4);
      this.szene.add(traeger);
    }
    // Abgebrochene Kanten mit verbogenen Trägern
    for (const z of [-16.1, -18.7]) {
      for (let x = -8; x < 7; x += 1.6) {
        const stummel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.9 + this.zufall() * 0.8), M.metallDunkel);
        stummel.position.set(x, -0.5 - this.zufall() * 0.4, z + (z > -17 ? -0.4 : 0.4));
        stummel.rotation.x = (z > -17 ? 1 : -1) * (0.2 + this.zufall() * 0.5);
        this.szene.add(stummel);
      }
    }
    // Unterbau des Decks: Stützen, die in die Tiefe reichen
    for (const z of [10, -4, -24, -38]) {
      for (const x of [-7, 2, 10]) {
        const stuetze = new THREE.Mesh(new THREE.BoxGeometry(0.9, 40, 0.9), M.metallDunkel);
        stuetze.position.set(x, -21, z);
        this.szene.add(stuetze);
      }
      const quer = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 0.6), M.metallDunkel);
      quer.position.set(1.5, -5, z);
      quer.rotation.z = 0.15;
      this.szene.add(quer);
    }
    // Geländer an der Abgrundseite
    this.gelaender(-8.9, 14, -8.9, -15.9);
    this.gelaender(-8.9, -18.9, -8.9, -46);
    // Felswand rechts
    this.felswand(14, 22, 20, -47, 32);
    for (let z = 10; z > -46; z -= 7) this.fels(13.6, 0, z + this.zufall() * 3, 1.4 + this.zufall(), true);
    // Erzgleis mit Wagen (wie im Bild)
    this.gleis(9.75, 14, -112);
    this.erzwagen(9.75, -4);
    this.erzwagen(9.75, -29);
    this.erzwagen(9.75, -34.4);
    // Warnlampen und Kisten
    for (const z of [8, -6, -14, -21, -30, -40]) this.warnlampe(-8.4, z);
    this.transportkiste(-6.5, 4, 0.1, true);
    this.transportkiste(-6.8, 1.8, -0.05);
    this.transportkiste(-3, -6, 0.3);
    this.transportkiste(4.5, -9, -0.2, true);
    this.transportkiste(-6, -24, 0, true);
    this.transportkiste(-2.5, -28, 0.15);
    this.transportkiste(3, -31, -0.1, true);
    this.transportkiste(-6.5, -38, 0.05);
    // Warnmarkierung vor der Lücke
    for (const z of [-15.3, -19.5]) {
      const streifen = new THREE.Mesh(new THREE.PlaneGeometry(16, 0.6), M.warn);
      streifen.rotation.x = -Math.PI / 2;
      streifen.position.set(-0.75, 0.01, z);
      this.szene.add(streifen);
    }
    // Kran (Ausleger ragt über den Abgrund, Container schwingt)
    this.baueKran(-5.5, -8);
    this.vorrat(12, -12);
    this.vorrat(-7.5, -43);

    // Stollenportal: Wand mit runder Öffnung
    const form = new THREE.Shape();
    form.moveTo(-15, -2);
    form.lineTo(20, -2);
    form.lineTo(20, 22);
    form.lineTo(-15, 22);
    form.lineTo(-15, -2);
    const loch = new THREE.Path();
    loch.absarc(STOLLEN_X, 0, STOLLEN_R, 0, Math.PI, false);
    loch.lineTo(STOLLEN_X + STOLLEN_R, 0);
    form.holes.push(loch);
    const portalGeo = new THREE.ExtrudeGeometry(form, { depth: 3, bevelEnabled: false });
    const portalMat = M.beton.clone();
    portalMat.map = M.beton.map.clone();
    portalMat.map.needsUpdate = true;
    portalMat.map.repeat.set(1 / 8, 1 / 8);
    portalMat.normalMap = M.beton.normalMap.clone();
    portalMat.normalMap.repeat.set(1 / 8, 1 / 8);
    const portal = new THREE.Mesh(portalGeo, portalMat);
    portal.position.set(0, 0, -49);
    portal.castShadow = true;
    portal.receiveShadow = true;
    this.szene.add(portal);
    this.kameraObjekte.push(portal);
    this.trefferObjekte.push(portal);
    this.kollisionsBox(-15, 0, -49, STOLLEN_X - STOLLEN_R + 0.3, 22, -46);
    this.kollisionsBox(STOLLEN_X + STOLLEN_R - 0.3, 0, -49, 20, 22, -46);
    // Gestufte Bogenrahmen und Lichtstreifen am Portal
    for (const [r, d, z] of [[STOLLEN_R + 1.2, 0.9, -45.6], [STOLLEN_R + 0.4, 0.5, -45.9]]) {
      const bogen = new THREE.Mesh(new THREE.TorusGeometry(r, d, 8, 40, Math.PI), M.metall);
      bogen.position.set(STOLLEN_X, 0, z);
      bogen.castShadow = true;
      this.szene.add(bogen);
    }
    for (let i = 1; i < 8; i++) {
      const w = (i / 8) * Math.PI;
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.2), M.orange);
      l.position.set(STOLLEN_X + Math.cos(w) * (STOLLEN_R + 1.3), Math.sin(w) * (STOLLEN_R + 1.3), -44.6);
      l.rotation.z = w + Math.PI / 2;
      this.szene.add(l);
    }
    // Pfeiler beidseits des Portals (wie im Bild)
    for (const x of [-11, 16]) {
      const p = new THREE.Mesh(box(4, 18, 4, 0.2), M.beton);
      p.position.set(x, 9, -44.5);
      p.castShadow = true;
      this.szene.add(p);
      this.kollisionsBox(x - 2, 0, -46.5, x + 2, 18, -42.5);
      this.kameraObjekte.push(p);
      const kopf = new THREE.Mesh(box(4.4, 1.2, 4.4, 0.1), M.metallDunkel);
      kopf.position.set(x, 18.6, -44.5);
      this.szene.add(kopf);
      const lampe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.1), M.orange);
      lampe.position.set(x, 12, -42.45);
      this.szene.add(lampe);
      const warn = new THREE.Mesh(new THREE.BoxGeometry(4.05, 1.4, 4.05), M.warn);
      warn.position.set(x, 3, -44.5);
      this.szene.add(warn);
    }
  }

  baueKran(x, z) {
    const M = this.M;
    const hoehe = 16;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    this.szene.add(g);
    for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
      const pfosten = new THREE.Mesh(new THREE.BoxGeometry(0.22, hoehe, 0.22), M.gelb);
      pfosten.position.set(dx, hoehe / 2, dz);
      pfosten.castShadow = true;
      g.add(pfosten);
    }
    for (let y = 1.5; y < hoehe; y += 2) {
      for (const r of [0, Math.PI / 2]) {
        const strebe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.1), M.gelbDunkel);
        strebe.position.y = y;
        strebe.rotation.set(0, r, 0.7);
        g.add(strebe);
      }
    }
    this.kollisionsBox(x - 1, 0, z - 1, x + 1, hoehe, z + 1);
    const kabine = new THREE.Mesh(box(2.2, 2, 2.2, 0.1), M.gelb);
    kabine.position.set(0.6, hoehe + 1, 0);
    g.add(kabine);
    const fenster = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, 1.6), M.orangeSchwach);
    fenster.position.set(-0.52, hoehe + 1.3, 0);
    g.add(fenster);
    // Ausleger über den Abgrund (nach -X)
    const ausleger = new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 1.2), M.gelb);
    ausleger.position.set(-7, hoehe + 2.4, 0);
    ausleger.castShadow = true;
    g.add(ausleger);
    const gegen = new THREE.Mesh(box(3, 1.6, 1.8, 0.1), M.beton);
    gegen.position.set(4.5, hoehe + 2.4, 0);
    g.add(gegen);
    // Schwingender Container am Seil
    this.kranPendel = new THREE.Group();
    this.kranPendel.position.set(x - 12, hoehe + 1.8, z);
    this.szene.add(this.kranPendel);
    const seil = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 6, 4), M.metallDunkel);
    seil.position.y = -3;
    this.kranPendel.add(seil);
    const haken = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), M.gelb);
    haken.position.y = -6.2;
    this.kranPendel.add(haken);
    const last = new THREE.Mesh(box(3.2, 1.8, 2.0, 0.08), M.container);
    last.position.y = -7.6;
    last.castShadow = true;
    this.kranPendel.add(last);
    const band = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.5, 2.05), M.gelb);
    band.position.y = -7.4;
    this.kranPendel.add(band);
  }

  // ================================================================ B: Förderstollen
  baueStollen() {
    const M = this.M;
    const z0 = -46, z1 = -112;
    const laenge = z0 - z1;
    // Boden
    const boden = new THREE.Mesh(new THREE.PlaneGeometry(STOLLEN_R * 2, laenge), M.deck.clone());
    boden.material.map = M.deck.map.clone();
    boden.material.map.needsUpdate = true;
    boden.material.map.repeat.set(3.5, laenge / 6);
    boden.material.normalMap = M.deck.normalMap.clone();
    boden.material.normalMap.repeat.set(3.5, laenge / 6);
    boden.rotation.x = -Math.PI / 2;
    boden.position.set(STOLLEN_X, 0.005, (z0 + z1) / 2);
    boden.receiveShadow = true;
    this.szene.add(boden);
    // Gewölbe (halber Zylinder)
    const gewoelbeMat = M.beton.clone();
    gewoelbeMat.map = M.beton.map.clone();
    gewoelbeMat.map.needsUpdate = true;
    gewoelbeMat.map.repeat.set(8, 6);
    gewoelbeMat.normalMap = M.beton.normalMap.clone();
    gewoelbeMat.normalMap.repeat.set(8, 6);
    gewoelbeMat.side = THREE.DoubleSide;
    gewoelbeMat.color.set(0x8a8a88);
    const gewoelbe = new THREE.Mesh(new THREE.CylinderGeometry(STOLLEN_R, STOLLEN_R, laenge, 32, 1, true, Math.PI / 2, Math.PI), gewoelbeMat);
    gewoelbe.rotation.x = Math.PI / 2;
    gewoelbe.position.set(STOLLEN_X, 0, (z0 + z1) / 2);
    gewoelbe.receiveShadow = true;
    gewoelbe.castShadow = true;
    this.szene.add(gewoelbe);
    this.kameraObjekte.push(gewoelbe);
    // Seitenwände (Kollision)
    this.kollisionsBox(STOLLEN_X - STOLLEN_R - 2, 0, z1, STOLLEN_X - STOLLEN_R + 0.6, 12, z0);
    this.kollisionsBox(STOLLEN_X + STOLLEN_R - 0.6, 0, z1, STOLLEN_X + STOLLEN_R + 2, 12, z0);
    // Rippen mit Lichtbändern (wie im Bild)
    for (let z = z0 - 4; z > z1; z -= 7) {
      const rippe = new THREE.Mesh(new THREE.TorusGeometry(STOLLEN_R - 0.3, 0.45, 6, 32, Math.PI), M.metallDunkel);
      rippe.position.set(STOLLEN_X, 0, z);
      this.szene.add(rippe);
      for (const w of [0.55, Math.PI - 0.55]) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.3), M.orange);
        l.position.set(STOLLEN_X + Math.cos(w) * (STOLLEN_R - 0.9), Math.sin(w) * (STOLLEN_R - 0.9), z);
        l.rotation.z = w + Math.PI / 2;
        this.szene.add(l);
      }
      const decke = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 1.6), M.weiss);
      decke.position.set(STOLLEN_X, STOLLEN_R - 0.85, z);
      this.szene.add(decke);
    }
    for (const z of [-62, -96]) {
      const l = new THREE.PointLight(0xffb070, 85, 36, 1.6);
      l.position.set(STOLLEN_X, 8, z);
      this.szene.add(l);
    }
    // Rohrleitungen entlang der Wand
    for (const [x, y, r] of [[-6.4, 3.2, 0.35], [-6.0, 4.1, 0.25], [11.3, 3.6, 0.3]]) {
      const rohr = new THREE.Mesh(new THREE.CylinderGeometry(r, r, laenge, 10), M.metall);
      rohr.rotation.x = Math.PI / 2;
      rohr.position.set(x, y, (z0 + z1) / 2);
      this.szene.add(rohr);
    }
    // Erzwagen und Deckung
    this.erzwagen(9.75, -58);
    this.erzwagen(9.75, -63.4);
    this.transportkiste(-3.5, -57, 0.2, true);
    this.transportkiste(5.5, -66, -0.1, true);
    this.transportkiste(-4, -76, 0, true);
    this.transportkiste(0.5, -84, 0.3);
    this.transportkiste(6, -94, 0.1, true);
    this.transportkiste(-4.5, -96, -0.2);
    this.vorrat(-5.5, -70);

    // Drei Kontrollknoten, jeder versorgt einen Geschützturm
    const knotenDaten = [
      { ort: new THREE.Vector3(-6.6, 0, -62), drehung: Math.PI / 2, turm: new THREE.Vector3(4, 0, -74) },
      { ort: new THREE.Vector3(12.0, 0, -80), drehung: -Math.PI / 2, turm: new THREE.Vector3(-2, 0, -91) },
      { ort: new THREE.Vector3(-6.6, 0, -99), drehung: Math.PI / 2, turm: new THREE.Vector3(6, 0, -106) },
    ];
    knotenDaten.forEach((d, i) => {
      const schirm = this.terminalBauen(d.ort, d.drehung);
      // Antennenmast mit rotem Leuchtring
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3, 6), M.metallDunkel);
      const nach = new THREE.Vector3(Math.sin(d.drehung) * -0.65, 0, Math.cos(d.drehung) * -0.65);
      mast.position.copy(d.ort).add(nach).setY(3);
      this.szene.add(mast);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.05, 6, 16), schirm);
      ring.position.copy(mast.position).setY(4.4);
      this.szene.add(ring);
      const turm = new Geschuetzturm(this, d.turm, 0);
      turm.gruppeId = 'tuerme';
      this.feindHinzufuegen(turm);
      const knoten = { nr: i + 1, schirm, turm, aus: false };
      this.knoten.push(knoten);
      const ort = d.ort.clone().add(new THREE.Vector3(Math.sin(d.drehung) * 1.0, 0, Math.cos(d.drehung) * 1.0));
      this.interaktionen.push({
        ort,
        radius: 2.2,
        text: '[E] Kontrollsystem deaktivieren',
        aktiv: () => !knoten.aus && (this.phase === 'kontrolle' || this.phase === 'plattform'),
        ausloesen: () => this.knotenAus(knoten),
      });
    });

    // Laserbarriere am Stollenende
    this.barriere = new THREE.Group();
    this.szene.add(this.barriere);
    for (let i = 0; i < 6; i++) {
      const strahl = new THREE.Mesh(new THREE.PlaneGeometry(STOLLEN_R * 2 - 1.6, 0.06), M.laser);
      strahl.position.set(STOLLEN_X, 0.4 + i * 0.55, -110);
      this.barriere.add(strahl);
    }
    const flaeche = new THREE.Mesh(new THREE.PlaneGeometry(STOLLEN_R * 2 - 1.6, 3.4), new THREE.MeshBasicMaterial({ color: 0xff2a10, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    flaeche.position.set(STOLLEN_X, 1.7, -110);
    this.barriere.add(flaeche);
    for (const x of [STOLLEN_X - STOLLEN_R + 0.6, STOLLEN_X + STOLLEN_R - 0.6]) {
      const saeule = new THREE.Mesh(box(0.6, 3.6, 0.6), M.metallDunkel);
      saeule.position.set(x, 1.8, -110);
      this.szene.add(saeule);
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3, 0.2), M.rot);
      l.position.set(x + (x < STOLLEN_X ? 0.31 : -0.31), 1.8, -110);
      this.szene.add(l);
    }
    this.barriereKollision = this.kollisionsBox(STOLLEN_X - STOLLEN_R, 0, -110.3, STOLLEN_X + STOLLEN_R, 6, -109.7);
  }

  // ================================================================ C: Abbaugalerie
  baueGalerie() {
    const M = this.M;
    const z0 = -112, z1 = -161;
    // Boden
    const boden = new THREE.Mesh(new THREE.PlaneGeometry(34, z0 - z1), M.beton.clone());
    boden.material.map = M.beton.map.clone();
    boden.material.map.needsUpdate = true;
    boden.material.map.repeat.set(5, 7);
    boden.material.normalMap = M.beton.normalMap.clone();
    boden.material.normalMap.repeat.set(5, 7);
    boden.material.color.set(0x9a9288);
    boden.rotation.x = -Math.PI / 2;
    boden.position.set(3, 0.004, (z0 + z1) / 2);
    boden.receiveShadow = true;
    this.szene.add(boden);
    // Wände und Decke aus Fels
    this.felswand(-16, -14, z0, z1, 18);
    this.felswand(20, 22, z0, z1, 18);
    this.felswand(-16, STOLLEN_X - STOLLEN_R, z0 + 1.5, z0, 18);
    this.felswand(STOLLEN_X + STOLLEN_R, 22, z0 + 1.5, z0, 18);
    this.felswand(STOLLEN_X - STOLLEN_R, STOLLEN_X + STOLLEN_R, z0 + 1.5, z0, 7.5, 10.5);
    const decke = this.felswand(-16, 22, z0 + 1.5, z1 - 1, 3, 18, M.felsDunkel);
    decke.castShadow = true;
    // Ausgang zur Kaverne (Öffnung x -1..7)
    this.felswand(-16, -1, z1, z1 - 1.5, 18);
    this.felswand(7, 22, z1, z1 - 1.5, 18);
    this.felswand(-1, 7, z1, z1 - 1.5, 11, 7);
    const sturz = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.6, 1.7), M.warn);
    sturz.position.set(3, 7.1, z1 - 0.75);
    this.szene.add(sturz);
    // Stützbalken an den Wänden
    for (let z = z0 - 5; z > z1; z -= 8) {
      for (const x of [-13.6, 19.6]) {
        const balken = new THREE.Mesh(new THREE.BoxGeometry(0.6, 18, 0.6), M.metallDunkel);
        balken.position.set(x, 9, z);
        this.szene.add(balken);
      }
      const traeger = new THREE.Mesh(new THREE.BoxGeometry(34, 0.7, 0.6), M.metallDunkel);
      traeger.position.set(3, 17.3, z);
      this.szene.add(traeger);
      const lampe = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 0.5), M.weiss);
      lampe.position.set(3, 16.8, z);
      this.szene.add(lampe);
    }
    const licht = new THREE.PointLight(0xffc890, 40, 40, 1.5);
    licht.position.set(3, 12, -136);
    this.szene.add(licht);
    // Erhöhtes Förderband mit Erzbrocken (links)
    const bandLaenge = z0 - z1;
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, bandLaenge), M.metallDunkel);
    band.position.set(-11.5, 6, (z0 + z1) / 2);
    this.szene.add(band);
    const bandOben = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, bandLaenge), M.warn.clone());
    bandOben.material.map = M.warn.map.clone();
    bandOben.material.map.needsUpdate = true;
    bandOben.material.map.repeat.set(1, bandLaenge / 2);
    bandOben.material.color.set(0x606060);
    bandOben.position.set(-11.5, 6.28, (z0 + z1) / 2);
    this.szene.add(bandOben);
    this.bandTextur = bandOben.material.map;
    for (let z = z0 - 3; z > z1; z -= 9) {
      const stuetze = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6, 0.3), M.gelbDunkel);
      stuetze.position.set(-11.5, 3, z);
      this.szene.add(stuetze);
      this.kollisionsBox(-11.7, 0, z - 0.2, -11.3, 6, z + 0.2);
    }
    for (let i = 0; i < 12; i++) {
      const b = new THREE.Mesh(felsbrocken(0.35 + this.zufall() * 0.25), M.erz);
      b.position.set(-11.5 + (this.zufall() - 0.5) * 1.2, 6.55, z0 - (i / 12) * bandLaenge);
      b.userData.dynamisch = true;
      this.szene.add(b);
      this.erzBrocken.push({ mesh: b, z0, z1 });
    }
    // Bewegliche Bohrmaschinen auf Quergleisen
    this.bohrmaschine(-123, 4.0, 0);
    this.bohrmaschine(-135, 5.4, 0.55);
    this.bohrmaschine(-147, 4.6, 0.2);
    // Nischen mit Deckung zwischen den Spuren
    this.transportkiste(-11, -129, 0, true);
    this.transportkiste(17, -141, 0.1, true);
    this.transportkiste(-10.5, -154, 0.2);
    this.vorrat(17.5, -157);
  }

  bohrmaschine(z, tempo, startPhase) {
    const M = this.M;
    const minX = -10.6, maxX = 16.6;
    // Quergleis und Warnstreifen
    for (const dz of [-1.4, 1.4]) {
      const schiene = new THREE.Mesh(new THREE.BoxGeometry(34, 0.12, 0.14), M.schiene);
      schiene.position.set(3, 0.06, z + dz);
      this.szene.add(schiene);
    }
    for (const dz of [-2.8, 2.8]) {
      const streifen = new THREE.Mesh(new THREE.PlaneGeometry(34, 0.5), M.warn);
      streifen.rotation.x = -Math.PI / 2;
      streifen.position.set(3, 0.012, z + dz);
      this.szene.add(streifen);
    }
    const g = new THREE.Group();
    g.position.set(minX + (maxX - minX) * startPhase, 0, z);
    this.szene.add(g);
    const wagen = new THREE.Mesh(box(3.2, 2.3, 3.8, 0.12), M.gelb);
    wagen.position.y = 1.85;
    wagen.castShadow = true;
    g.add(wagen);
    const dach = new THREE.Mesh(box(2.6, 0.4, 3.2, 0.06), M.metallDunkel);
    dach.position.y = 3.2;
    g.add(dach);
    const warn = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.45, 3.85), M.warn);
    warn.position.y = 0.95;
    g.add(warn);
    const rundumlicht = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.35, 10), M.orange.clone());
    rundumlicht.position.y = 3.6;
    g.add(rundumlicht);
    for (const dz of [-1.4, 1.4]) for (const dx of [-1.1, 1.1]) {
      const rad = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12), M.metallDunkel);
      rad.rotation.x = Math.PI / 2;
      rad.position.set(dx, 0.4, dz);
      g.add(rad);
    }
    // Fräswalzen an beiden Enden (drehen sich um die Z-Achse)
    const walzen = [];
    for (const s of [-1, 1]) {
      const walze = new THREE.Group();
      walze.position.set(s * 2.3, 1.45, 0);
      g.add(walze);
      const trommel = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 3.6, 16), M.metall);
      trommel.rotation.x = Math.PI / 2;
      walze.add(trommel);
      for (let i = 0; i < 16; i++) {
        const w = (i / 16) * Math.PI * 2;
        const zahn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 5), M.metallDunkel);
        zahn.position.set(Math.cos(w) * 1.3, Math.sin(w) * 1.3, ((i % 4) - 1.5) * 0.85);
        zahn.rotation.z = w - Math.PI / 2;
        walze.add(zahn);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.06, 6, 24), M.orange);
      ring.position.z = 1.85;
      walze.add(ring);
      const ring2 = ring.clone();
      ring2.position.z = -1.85;
      walze.add(ring2);
      walzen.push(walze);
    }
    const kreise = [-1.3, 1.3].map((dx) => {
      const k = { x: g.position.x + dx, z, r: 2.1, oben: 3.4, aus: false, dx };
      this.kreise.push(k);
      return k;
    });
    this.trefferObjekte.push(wagen);
    this.bohrer.push({ gruppe: g, walzen, kreise, rundumlicht, z, tempo, minX, maxX, richtung: startPhase > 0.5 ? -1 : 1, pause: 0, abklingen: 0, geraeusch: 0 });
  }

  bohrmaschinenAktualisieren(dt, spieler) {
    const sp = spieler.position;
    const fx = this.spiel.effekte;
    for (const b of this.bohrer) {
      const g = b.gruppe;
      if (b.pause > 0) b.pause -= dt;
      else {
        g.position.x += b.richtung * b.tempo * dt;
        if (g.position.x > b.maxX || g.position.x < b.minX) {
          g.position.x = klemme(g.position.x, b.minX, b.maxX);
          b.richtung *= -1;
          b.pause = 0.9;
          if (Math.abs(sp.z - b.z) < 14) spiele('boss_schritt');
        }
      }
      for (const w of b.walzen) w.rotation.z -= dt * 9 * (b.pause > 0 ? 0.4 : 1);
      for (const k of b.kreise) k.x = g.position.x + k.dx;
      b.rundumlicht.rotation.y += dt * 8;
      b.rundumlicht.material.emissiveIntensity = 1.2 + Math.max(0, Math.sin(this.zeit * 10)) * 2.5;
      // Funken und Staub an den Walzen
      if (Math.random() < dt * 14) {
        const vorne = g.position.x + b.richtung * 3.4;
        fx.partikelAusstossen(new THREE.Vector3(vorne, 0.3, b.z + (Math.random() - 0.5) * 3), 2, { farbe: 0xffb050, tempo: 4, leben: 0.3, groesse: 0.07 });
        fx.partikelAusstossen(new THREE.Vector3(vorne, 0.4, b.z + (Math.random() - 0.5) * 3), 1, { farbe: 0x6a6056, tempo: 1.5, leben: 1, groesse: 0.5, schwerkraft: 1 });
      }
      // Geräusch in der Nähe
      b.geraeusch -= dt;
      const nah = Math.hypot(sp.x - g.position.x, sp.z - b.z);
      if (nah < 13 && b.geraeusch <= 0) {
        b.geraeusch = 1.1;
        spiele('bohrer');
      }
      // Kontakt: Schaden und Rückstoß
      b.abklingen -= dt;
      if (!spieler.tot && b.abklingen <= 0 && Math.abs(sp.x - g.position.x) < 3.7 && Math.abs(sp.z - b.z) < 2.3 && sp.y < 3) {
        b.abklingen = 1.0;
        const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
        spieler.schaden(25, g.position.clone().setY(1.4));
        if (!geschuetzt) {
          this.spiel.hud.schaden();
          this.spiel.kamera.schuetteln(0.5);
          spieler.geschwindigkeit.y = 5;
          sp.z += Math.sign(sp.z - b.z || 1) * 1.5;
          fx.partikelAusstossen(sp.clone().setY(1.2), 16, { farbe: 0xffb050, tempo: 6, leben: 0.35, groesse: 0.08 });
        }
      }
    }
  }

  // ================================================================ D: Kaverne
  baueKaverne() {
    const M = this.M;
    // Felswände und Decke
    this.felswand(-46, -40, -158, -226, 92, -60);
    this.felswand(40, 46, -158, -226, 92, -60);
    this.felswand(-46, -1, -159.5, -161, 92, -60);
    this.felswand(7, 46, -159.5, -161, 92, -60);
    this.felswand(-1, 7, -159.5, -161, 60, -60);
    this.felswand(-46, 0, -224, -226, 92, -60);
    this.felswand(6, 46, -224, -226, 92, -60);
    this.felswand(0, 6, -224, -226, 60, -60);
    this.felswand(-46, 46, -158, -226, 4, 30, M.felsDunkel);
    // Glühender Abgrund in der Tiefe
    const glut = new THREE.Mesh(new THREE.PlaneGeometry(90, 70), new THREE.MeshBasicMaterial({ color: 0x8a3008, fog: false }));
    glut.rotation.x = -Math.PI / 2;
    glut.position.set(0, -45, -192);
    this.szene.add(glut);
    const tiefenLicht = new THREE.PointLight(0xff7a28, 120, 90, 1.2);
    tiefenLicht.position.set(4, -6, -194);
    const scheinTex = punktTextur();
    for (let i = 0; i < 14; i++) {
      const schein = new THREE.Sprite(new THREE.SpriteMaterial({ map: scheinTex, color: 0xff6a20, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
      schein.position.set(-36 + this.zufall() * 72, -14 - this.zufall() * 18, -166 - this.zufall() * 54);
      schein.scale.setScalar(18 + this.zufall() * 16);
      this.szene.add(schein);
    }

    this.szene.add(tiefenLicht);
    this.tiefenLicht = tiefenLicht;
    // Stahlgerüste, die aus der Tiefe aufragen
    for (const [x, z] of [[-8, -172], [12, -170], [-14, -206], [18, -214], [-24, -186], [28, -180], [0, -206]]) {
      const turm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 48, 1.2), M.metallDunkel);
      turm.position.set(x, -24, z);
      this.szene.add(turm);
      for (let y = -40; y < -2; y += 7) {
        const quer = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, 0.3), M.metallDunkel);
        quer.position.set(x, y, z);
        quer.rotation.z = 0.5;
        this.szene.add(quer);
        const lampe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 0.35), y % 2 ? M.weiss : M.orange);
        lampe.position.set(x + 0.75, y + 2, z);
        this.szene.add(lampe);
      }
    }

    // Plattformen und Laufstege (begehbar)
    const flaeche = (x0, x1, z0, z1) => {
      this.boden(x0, x1, z0, z1);
      this.deckPlatte(x0, x1, z0, z1, 0.6);
      // Träger darunter
      const traeger = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 1.2, 0.4), M.metallDunkel);
      traeger.position.set((x0 + x1) / 2, -1.2, (z0 + z1) / 2);
      this.szene.add(traeger);
    };
    flaeche(-4, 8, -160.5, -168); // P1 Eingang
    flaeche(1, 5, -168, -190); // W1 Laufsteg
    flaeche(5, 10, -180, -183.5); // Verbindung zu P4
    flaeche(10, 16, -176, -187); // P4 Seitenplattform
    flaeche(-13, 7, -190, -200); // P2 Steuerplattform
    flaeche(-3, 9, -212, -224); // P3 vor dem Durchgang
    flaeche(12, 24, -194, -216); // P5 Bohrkopf (nicht erreichbar)

    // Geländer
    this.gelaender(-4, -160.6, -4, -168);
    this.gelaender(8, -160.6, 8, -168);
    this.gelaender(-4, -168, 1, -168);
    this.gelaender(5, -168, 8, -168);
    this.gelaender(1, -168, 1, -190);
    this.gelaender(5, -168, 5, -180);
    this.gelaender(5, -183.5, 5, -190);
    this.gelaender(5, -180, 10, -180);
    this.gelaender(5, -183.5, 10, -183.5);
    this.gelaender(10, -176, 16, -176);
    this.gelaender(16, -176, 16, -187);
    this.gelaender(10, -187, 16, -187);
    this.gelaender(10, -176, 10, -180);
    this.gelaender(10, -183.5, 10, -187);
    this.gelaender(-13, -190, 1, -190);
    this.gelaender(5, -190, 7, -190);
    this.gelaender(7, -190, 7, -200);
    this.gelaender(-13, -190, -13, -200);
    this.gelaender(-13, -200, 1, -200);
    this.gelaender(5, -200, 7, -200);
    this.gelaender(-3, -212, 1, -212);
    this.gelaender(5, -212, 9, -212);
    this.gelaender(-3, -212, -3, -224);
    this.gelaender(9, -212, 9, -224);
    // Fehlendes Brückenstück: provisorische Absperrung, bis der Kran es absenkt
    this.brueckenSperre = [
      this.kollisionsBox(1, 0, -200.3, 5, 1.1, -199.8),
      this.kollisionsBox(1, 0, -212.2, 5, 1.1, -211.7),
    ];
    for (const z of [-200.05, -211.95]) {
      const kette = new THREE.Mesh(new THREE.BoxGeometry(4, 0.12, 0.12), M.rot);
      kette.position.set(3, 0.9, z);
      kette.userData.dynamisch = true;
      this.szene.add(kette);
      this.brueckenSperre.push(kette);
    }

    // Steuerkabine auf P2 (links, wie im Bild)
    this.block(-13.5, 0, -195, 0.6, 5, 10.5, M.container);
    this.block(-12.6, 0, -190.6, 2, 5, 0.4, M.container);
    this.block(-12.6, 0, -199.4, 2, 5, 0.4, M.container);
    const kabinenDach = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.4, 10.6), M.metallDunkel);
    kabinenDach.position.set(-12.3, 5.2, -195);
    this.szene.add(kabinenDach);
    const dachLicht = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 8), M.orange);
    dachLicht.position.set(-10.62, 4.9, -195);
    this.szene.add(dachLicht);
    for (let i = 0; i < 3; i++) {
      const tex = bildschirmTextur(60 + i, i === 2);
      const schirm = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.1 }));
      schirm.position.set(-13.15, 2.4, -192.5 - i * 2.2);
      schirm.rotation.y = Math.PI / 2;
      this.szene.add(schirm);
    }
    this.zugangsSchirm = this.terminalBauen(new THREE.Vector3(-10.5, 0, -195), Math.PI / 2, false);
    this.interaktionen.push({
      ort: new THREE.Vector3(-9.3, 0, -195),
      radius: 2.3,
      text: '[E] Unterirdischen Zugang aktivieren',
      aktiv: () => this.phase === 'kaverne',
      ausloesen: () => this.zugangAktivieren(),
    });
    this.transportkiste(-7, -198.3, 0, true);
    this.transportkiste(-3, -191.4, 0.1);
    this.vorrat(-11.8, -198.5);
    this.vorrat(7.6, -222.6);
    const kabinenLicht = new THREE.PointLight(0x7fd8ff, 10, 16, 1.6);
    kabinenLicht.position.set(-11, 3.5, -195);
    this.szene.add(kabinenLicht);

    // Laufkran über der Kaverne mit dem Brückenstück am Haken
    const kranbahn = new THREE.Mesh(new THREE.BoxGeometry(84, 1.4, 1.2), M.gelbDunkel);
    kranbahn.position.set(0, 20, -206);
    this.szene.add(kranbahn);
    const katze = new THREE.Mesh(box(3, 1.6, 2.4, 0.1), M.gelb);
    katze.position.set(3, 19, -206);
    this.szene.add(katze);
    this.kranSeile = [];
    for (const dx of [-1.2, 1.2]) {
      const seil = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 4), M.metallDunkel);
      seil.position.set(3 + dx, 0, -206);
      seil.userData.dynamisch = true;
      this.szene.add(seil);
      this.kranSeile.push(seil);
    }
    this.bruecke = new THREE.Group();
    this.bruecke.position.set(3, 9, -206);
    this.szene.add(this.bruecke);
    const steg = new THREE.Mesh(new THREE.BoxGeometry(4, 0.5, 11.6), M.deck.clone());
    steg.material.map = M.deck.map.clone();
    steg.material.map.needsUpdate = true;
    steg.material.map.repeat.set(0.7, 2);
    steg.position.y = -0.25;
    steg.receiveShadow = true;
    steg.castShadow = true;
    this.bruecke.add(steg);
    for (const dx of [-1.95, 1.95]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 11.6), M.gelb);
      rail.position.set(dx, 1.1, 0);
      this.bruecke.add(rail);
      for (let z = -5.5; z <= 5.5; z += 2.2) {
        const pfosten = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), M.gelbDunkel);
        pfosten.position.set(dx, 0.55, z);
        this.bruecke.add(pfosten);
      }
    }
    const haken = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 0.25), M.gelb);
    haken.position.y = 1.6;
    this.bruecke.add(haken);
    this.brueckeHoehe = 9;
    this.brueckeZiel = 9;

    // Riesiger Bohrkopf hinter Schutzgittern (rechts, wie im Bild)
    const kopf = new THREE.Group();
    kopf.position.set(30, 10, -205);
    this.szene.add(kopf);
    const scheibe = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 2.5, 32), M.metall);
    scheibe.rotation.z = Math.PI / 2;
    kopf.add(scheibe);
    this.bohrkopf = new THREE.Group();
    kopf.add(this.bohrkopf);
    for (let i = 0; i < 10; i++) {
      const w = (i / 10) * Math.PI * 2;
      const segment = new THREE.Mesh(box(1.2, 3.6, 2.6, 0.1), M.container);
      segment.position.set(-1.6, Math.cos(w) * 7, Math.sin(w) * 7);
      segment.rotation.x = -w;
      this.bohrkopf.add(segment);
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.3), M.orange);
      l.position.set(-2.25, Math.cos(w) * 8.4, Math.sin(w) * 8.4);
      this.bohrkopf.add(l);
    }
    const nabe = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3.6, 20), M.metallDunkel);
    nabe.rotation.z = Math.PI / 2;
    nabe.position.x = -1.2;
    this.bohrkopf.add(nabe);
    for (let z = -214; z <= -196; z += 3.6) {
      const gitter = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.6, 3.3), new THREE.MeshStandardMaterial({ color: 0x8a7a40, roughness: 0.6, metalness: 0.5, wireframe: true }));
      gitter.position.set(13.5, 1.3, z);
      this.szene.add(gitter);
      const pfosten = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.8, 0.3), M.gelb);
      pfosten.position.set(13.5, 1.4, z - 1.7);
      this.szene.add(pfosten);
      const lampe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.2), M.orange);
      lampe.position.set(13.5, 2.95, z - 1.7);
      this.szene.add(lampe);
    }
    this.transportkiste(16, -200, 0, true);
    this.transportkiste(18, -208, 0.3, true);

    // Durchgang zur Grabensohle
    this.felswand(-0.6, 0, -224, -232, 8);
    this.felswand(6, 6.6, -224, -232, 8);
    this.felswand(-0.6, 6.6, -224, -232, 3, 7, M.felsDunkel);
    this.tor3 = this.torBauen(3, -230, 6, 7);
  }

  // ================================================================ E: Grabensohle & Tiefentor
  baueArena() {
    const M = this.M;
    const z0 = -232, z1 = -298;
    const boden = new THREE.Mesh(new THREE.PlaneGeometry(72, z0 - z1), M.deck.clone());
    boden.material.map = M.deck.map.clone();
    boden.material.map.needsUpdate = true;
    boden.material.map.repeat.set(12, 11);
    boden.material.normalMap = M.deck.normalMap.clone();
    boden.material.normalMap.repeat.set(12, 11);
    boden.material.color.set(0xb0aca6);
    boden.material.roughness = 0.7;
    boden.material.metalness = 0.3;
    boden.rotation.x = -Math.PI / 2;
    boden.position.set(0, 0.004, (z0 + z1) / 2);
    boden.receiveShadow = true;
    this.szene.add(boden);
    // Begrenzung
    this.felswand(-40, -36, z0, z1, 40);
    this.felswand(36, 40, z0, z1, 40);
    this.felswand(-40, -0.6, z0, z0 + 1, 40);
    this.felswand(6.6, 40, z0, z0 + 1, 40);
    this.felswand(-0.6, 6.6, z0, z0 + 1, 33, 7);
    this.felswand(-40, 40, z0 + 1, z1 - 4, 4, 40, M.felsDunkel);
    // Rückwand mit dem Tiefentor (runde Öffnung)
    const form = new THREE.Shape();
    form.moveTo(-40, -2);
    form.lineTo(40, -2);
    form.lineTo(40, 40);
    form.lineTo(-40, 40);
    form.lineTo(-40, -2);
    const loch = new THREE.Path();
    loch.absarc(2, 9, 9, 0, Math.PI * 2, false);
    form.holes.push(loch);
    const wandMat = M.fels.clone();
    wandMat.map = M.fels.map.clone();
    wandMat.map.needsUpdate = true;
    wandMat.map.repeat.set(1 / 12, 1 / 12);
    wandMat.normalMap = M.fels.normalMap.clone();
    wandMat.normalMap.repeat.set(1 / 12, 1 / 12);
    const wand = new THREE.Mesh(new THREE.ExtrudeGeometry(form, { depth: 3, bevelEnabled: false }), wandMat);
    wand.position.set(0, 0, z1 - 3);
    wand.receiveShadow = true;
    this.szene.add(wand);
    this.kameraObjekte.push(wand);
    this.trefferObjekte.push(wand);
    this.kollisionsBox(-40, 0, z1 - 3, -7, 40, z1);
    this.kollisionsBox(11, 0, z1 - 3, 40, 40, z1);
    // Torrahmen
    const rahmen = new THREE.Mesh(new THREE.TorusGeometry(9.6, 1.0, 10, 48), M.metall);
    rahmen.position.set(2, 9, z1 + 0.2);
    this.szene.add(rahmen);
    const rahmen2 = new THREE.Mesh(new THREE.TorusGeometry(10.8, 0.4, 8, 48), M.gelbDunkel);
    rahmen2.position.set(2, 9, z1 + 0.4);
    this.szene.add(rahmen2);
    for (let i = 0; i < 16; i++) {
      const w = (i / 16) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.2), M.orange);
      l.position.set(2 + Math.cos(w) * 10.2, 9 + Math.sin(w) * 10.2, z1 + 1.0);
      l.rotation.z = w + Math.PI / 2;
      this.szene.add(l);
    }
    // Torsegmente (fahren beim Öffnen radial auseinander)
    this.torSegmente = [];
    const segGeo = new THREE.CylinderGeometry(8.9, 8.9, 1.2, 12, 1, false, 0, Math.PI / 4);
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(segGeo, i % 2 ? M.container : M.metall);
      seg.rotation.x = Math.PI / 2;
      const gruppe = new THREE.Group();
      gruppe.position.set(2, 9, z1 - 0.8);
      gruppe.rotation.z = (i / 8) * Math.PI * 2;
      gruppe.add(seg);
      const streifen = new THREE.Mesh(new THREE.BoxGeometry(0.3, 8, 0.1), M.warn);
      streifen.position.set(0, 4.5, 0.65);
      gruppe.add(streifen);
      this.szene.add(gruppe);
      this.torSegmente.push({ gruppe, winkel: (i / 8) * Math.PI * 2 + Math.PI / 8 });
    }
    this.tiefentorKollision = this.kollisionsBox(-7, 0, z1 - 1.5, 11, 18, z1);
    this.tiefentorOffen = 0;
    this.tiefentorZiel = 0;
    // Dahinter: Schacht in die Tiefe
    const schacht = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 8.8, 40, 24, 1, true), M.metallDunkel);
    schacht.material = M.metallDunkel.clone();
    schacht.material.side = THREE.BackSide;
    schacht.rotation.x = Math.PI / 2;
    schacht.position.set(2, 9, z1 - 22);
    this.szene.add(schacht);
    for (let z = z1 - 6; z > z1 - 42; z -= 6) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(8.5, 0.12, 6, 32), M.orange);
      ring.position.set(2, 9, z);
      this.szene.add(ring);
    }
    // Abschluss des Schachts: dunkel glühende Tiefe statt offenem Himmel
    const tiefe = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshBasicMaterial({ color: 0x2a0e04, fog: false }));
    tiefe.position.set(2, 9, z1 - 41.5);
    this.szene.add(tiefe);
    const tiefeSchein = new THREE.Sprite(new THREE.SpriteMaterial({ map: punktTextur(), color: 0xff6a20, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    tiefeSchein.position.set(2, 6, z1 - 38);
    tiefeSchein.scale.setScalar(16);
    this.szene.add(tiefeSchein);
    const torLicht = new THREE.PointLight(0xff9a40, 25, 30, 1.5);
    torLicht.position.set(2, 6, z1 + 3);
    this.szene.add(torLicht);

    // Flutlichtmasten (wie im Bild)
    for (const [x, z] of [[-33, -236], [33, -236], [-33, -292], [33, -292]]) {
      const mast = new THREE.Group();
      mast.position.set(x, 0, z);
      this.szene.add(mast);
      for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.18, 18, 0.18), M.metallDunkel);
        p.position.set(dx, 9, dz);
        mast.add(p);
      }
      for (let y = 2; y < 18; y += 2.5) {
        const q = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.08), M.metallDunkel);
        q.position.y = y;
        q.rotation.z = 0.7;
        mast.add(q);
      }
      const kopf = new THREE.Mesh(box(3.2, 1.6, 0.5, 0.05), M.metallDunkel);
      kopf.position.y = 18.6;
      kopf.lookAt(new THREE.Vector3(-x, -10, -264 - z).normalize().add(kopf.position));
      mast.add(kopf);
      for (const dx of [-1, 0, 1]) for (const dy of [-0.4, 0.4]) {
        const strahler = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.6), M.weiss);
        strahler.position.set(dx, dy, 0.27);
        kopf.add(strahler);
      }
      this.kollisionsBox(x - 0.8, 0, z - 0.8, x + 0.8, 18, z + 0.8);
    }
    for (const [x, z] of [[-30, -240], [30, -290]]) {
      const flut = new THREE.PointLight(0xe8f0ff, 90, 80, 1.35);
      flut.position.set(x * 0.6, 17, z + (z < -260 ? 8 : -8));
      this.szene.add(flut);
    }
    // Absperrungen als Deckung
    const absperrung = (x, z, drehung) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = drehung;
      const k = new THREE.Mesh(box(3.6, 1.1, 0.7, 0.08), M.metallDunkel);
      k.position.y = 0.55;
      k.castShadow = true;
      g.add(k);
      const w = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.5, 0.72), M.warn);
      w.position.y = 0.55;
      g.add(w);
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.2, 0.15), M.rot);
      l.position.set(1.6, 1.2, 0);
      g.add(l);
      this.szene.add(g);
      const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
      const hb = 1.8 * c + 0.35 * s, ht = 1.8 * s + 0.35 * c;
      this.kollisionsBox(x - hb, 0, z - ht, x + hb, 1.1, z + ht);
      this.trefferObjekte.push(k);
    };
    absperrung(-14, -244, 0.1);
    absperrung(18, -246, -0.15);
    absperrung(-22, -262, Math.PI / 2);
    absperrung(24, -264, Math.PI / 2 - 0.1);
    absperrung(-12, -282, -0.2);
    absperrung(14, -284, 0.2);
    this.transportkiste(-30, -252, 0.2, true);
    this.transportkiste(-29, -276, -0.1, true);
    this.transportkiste(29.5, -252, 0.1, true);
    // Abraumhalde mit Glut (rechts)
    for (let i = 0; i < 9; i++) this.fels(30 + this.zufall() * 4, 0, -262 - i * 2.6, 2 + this.zufall() * 1.6, true, M.felsFlach);
    for (let i = 0; i < 6; i++) {
      const glut = new THREE.Mesh(felsbrocken(0.4), M.orange);
      glut.position.set(31 + this.zufall() * 3, 0.5 + this.zufall(), -262 - i * 3.5);
      this.szene.add(glut);
    }
    this.vorrat(-33, -246, 35);
    this.vorrat(33, -246, 35);
    this.vorrat(0, -235, 50);

    // Der Grabenkoloss parkt vor dem Tor (Blick zum Eingang)
    this.koloss = new Grabenkoloss(this, new THREE.Vector3(2, 0, -272), { minX: -26, maxX: 26, minZ: -286, maxZ: -242 }, 0);
    this.boss = this.koloss;
    this.feinde.push(this.koloss);
    for (const m of this.koloss.trefferMeshes) this.trefferObjekte.push(m);
  }

  // ================================================================ Hintergrund
  baueHintergrund() {
    const M = this.M;
    // Steilhang unter der Plattform
    for (let i = 0; i < 9; i++) {
      const z = 30 - i * 11;
      const h = 70 + this.zufall() * 20;
      const fels = new THREE.Mesh(felsRelief(-7, 7, -h / 2, h / 2, -6, 6, { ausschlag: 2.6, kachel: 12 }), M.fels);
      fels.position.set(-16 - this.zufall() * 6, -h / 2 - 6, z);
      fels.rotation.y = this.zufall() * 0.4;
      this.szene.add(fels);
    }
    // Gegenüberliegende Bergflanke mit Wasserfällen und Bohrtürmen
    for (let i = 0; i < 8; i++) {
      const z = 40 - i * 22;
      const h = 60 + this.zufall() * 40;
      const fels = new THREE.Mesh(felsRelief(-15, 15, -h / 2, h / 2, -12, 12, { ausschlag: 6, kachel: 14 }), M.fels);
      fels.position.set(-95 - this.zufall() * 20, h / 2 - 50, z);
      fels.rotation.y = (this.zufall() - 0.5) * 0.6;
      this.szene.add(fels);
    }
    const wasserTex = wasserfallTextur();
    for (const [x, z, b, h] of [[-80, -10, 9, 60], [-82, -48, 6, 45], [-79, 18, 5, 40]]) {
      const mat = new THREE.MeshBasicMaterial({ map: wasserTex.clone(), transparent: true, opacity: 0.75, depthWrite: false });
      mat.map.needsUpdate = true;
      mat.map.repeat.set(1, h / 20);
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(b, h), mat);
      fall.position.set(x, 2 - h / 2 + 10, z);
      fall.rotation.y = Math.PI / 2;
      this.szene.add(fall);
      this.wasserfaelle.push(mat.map);
    }
    // Ferne Bohrplattformen am Hang
    for (const [x, z, h] of [[-72, -70, 22], [-66, -30, 16], [-88, 10, 26]]) {
      const turm = new THREE.Mesh(new THREE.BoxGeometry(6, h, 6), M.container);
      turm.position.set(x, h / 2 + 2, z);
      this.szene.add(turm);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(14, 0.8, 12), M.metallDunkel);
      deck.position.set(x, 2, z);
      this.szene.add(deck);
      for (let y = 4; y < h; y += 4) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.2, 6.1), M.orangeSchwach);
        l.position.set(x, y + 2, z);
        this.szene.add(l);
      }
      const kranArm = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 0.5), M.gelbDunkel);
      kranArm.position.set(x + 4, h + 3, z);
      kranArm.rotation.z = 0.2;
      this.szene.add(kranArm);
    }
    // Berg über dem Stollenportal (damit die Anlage im Fels steckt)
    this.felswand(-15, 60, -49, -300, 70, 22, M.fels);
    this.felswand(20, 60, -40, -49, 90, 0, M.fels);
  }

  // ================================================================ Versorgung
  vorrat(x, z, nachfuellen = 0) {
    const g = new THREE.Group();
    g.position.set(x, this.grundHoehe(x, z) > -1 ? 0 : 0, z);
    const kiste = new THREE.Mesh(box(0.8, 0.55, 0.55), this.M.metallDunkel);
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
      const d = spieler.position.distanceTo(v.gruppe.position);
      if (d < 1.4 && !spieler.tot) {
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

  ausloesen(id) {
    if (this.ausgeloest.has(id)) return;
    this.ausgeloest.add(id);
    for (const f of this.begegnungen[id]()) {
      f.gruppeId = id;
      f.alarmiert = true;
      this.feindHinzufuegen(f);
    }
  }

  erledigt(id) {
    return this.ausgeloest.has(id) && this.lebendeFeinde(id) === 0;
  }

  // ================================================================ Missionsablauf
  get auftrag() {
    const n = (id) => this.lebendeFeinde(id);
    switch (this.phase) {
      case 'plattform': {
        const rest = n('e1') + n('e2');
        return 'Durchquere die stillgelegten Bohrplattformen.' + (rest ? ` (Gegner: ${rest})` : '');
      }
      case 'kontrolle': {
        const aus = this.knoten.filter((k) => k.aus).length;
        return `Deaktiviere die feindlichen Kontrollsysteme (${aus}/3).`;
      }
      case 'bohrer': return 'Weiche den Bohrmaschinen aus und durchquere die Abbaugalerie.';
      case 'kaverne': {
        const rest = n('e6');
        return 'Aktiviere den unterirdischen Zugang in der Steuerkabine.' + (rest ? ` (Gegner: ${rest})` : '');
      }
      case 'bruecke': return 'Halte durch, bis der Kran die Brücke abgesenkt hat.';
      case 'zugang': return 'Erreiche das zentrale Tiefentor.';
      case 'vorplatz': return 'Erreiche das zentrale Tiefentor.';
      case 'boss': return 'Besiege den Grabenkoloss.';
      case 'tiefentor': return 'Betritt das Tiefentor.';
      default: return 'Das Tiefentor ist offen.';
    }
  }

  nach(sekunden, fn) {
    this.timer.push({ t: sekunden, fn });
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten(this.spawn.z < -48 ? 'hoehle' : 'wind');
    if (this.checkpoint === 'start') {
      this.funk('EINSATZLEITUNG', 'Willkommen an der Tiefbohranlage, Rhyl. Das zentrale Tiefentor liegt im Inneren des Berges – der einzige Weg nach unten.', 7000);
      this.nach(7.5, () => this.funk('TAVEN RHYL', 'Ein Loch im Berg, bewacht von Maschinen. Klingt nach einem ganz normalen Dienstag.'));
    } else {
      this.funk('EINSATZLEITUNG', 'Checkpoint geladen. Weiter, Rhyl.', 3000);
    }
  }

  checkpointAnwenden(cp) {
    if (cp === 'start') return;
    for (const id of ['e1', 'e2']) this.ausgeloest.add(id);
    this.phase = 'kontrolle';
    this.hinweiseGezeigt.add('luecke'); // Hinweis gehört zum Levelanfang
    this.spawn.set(STOLLEN_X, 0, -50);
    if (cp === 'stollen') return;
    for (const id of ['e3', 'e4', 'e5']) this.ausgeloest.add(id);
    for (const k of this.knoten) this.knotenAus(k, true);
    this.barriereAus(true);
    this.phase = 'kaverne';
    this.spawn.set(3, 0, -163);
    if (cp === 'kaverne') return;
    for (const id of ['e6', 'e7']) this.ausgeloest.add(id);
    this.zugangAn(true);
    this.phase = 'vorplatz';
    this.torOeffnen(this.tor3, true);
    this.spawn.set(3, 0, -218);
  }

  knotenAus(knoten, still = false) {
    if (knoten.aus) return;
    if (!still && this.phase === 'plattform') this.phase = 'kontrolle';
    knoten.aus = true;
    knoten.schirm.color.set(0x1fb8b2);
    knoten.schirm.emissive.set(0x22d8d2);
    if (still) knoten.turm.strom = false;
    else knoten.turm.abschalten();
    if (still) return;
    spiele('terminal');
    const rest = this.knoten.filter((k) => !k.aus).length;
    if (rest === 2) this.funk('EINSATZLEITUNG', 'Erstes Kontrollsystem offline. Der zugehörige Geschützturm fährt herunter.', 4500);
    else if (rest === 1) this.funk('TAVEN RHYL', 'Zwei erledigt. Einer noch, dann ist der Laden blind.', 4000);
    else {
      this.funk('EINSATZLEITUNG', 'Alle Kontrollsysteme offline – die Laserbarriere fällt. Dahinter liegt die Abbaugalerie. Vorsicht, die Bohrmaschinen laufen noch!', 6500);
      this.barriereAus();
      this.phase = 'bohrer';
    }
  }

  barriereAus(sofort = false) {
    this.barriereKollision.aus = true;
    this.barriereZiel = 0;
    if (sofort) this.barriere.visible = false;
    else spiele('tor');
  }

  zugangAktivieren() {
    if (this.lebendeFeinde('e6') > 0) {
      this.funk('TAVEN RHYL', 'Erst die Späher. Ich bediene ungern Kräne mit Publikum.');
      spiele('warnung');
      return;
    }
    this.phase = 'bruecke';
    this.zugangsSchirm.color.set(0x1fb8b2);
    this.zugangsSchirm.emissive.set(0x22d8d2);
    this.brueckeZiel = 0;
    spiele('kran');
    spiele('generator');
    this.funk('EINSATZLEITUNG', 'Zugang aktiviert. Der Kran senkt das Brückenstück ab – das dauert. Und Sie haben Besuch.', 6000);
    this.nach(1.5, () => this.ausloesen('e7'));
    this.nach(3, () => spiele('kran'));
  }

  zugangAn(sofort) {
    this.brueckeZiel = 0;
    if (sofort) {
      this.brueckeHoehe = 0;
      this.brueckeFertig();
    }
    this.zugangsSchirm.color.set(0x1fb8b2);
    this.zugangsSchirm.emissive.set(0x22d8d2);
  }

  brueckeFertig() {
    if (this.brueckeAngelegt) return;
    this.brueckeAngelegt = true;
    this.bruecke.position.y = 0;
    this.boden(1, 5, -200, -212);
    for (const s of this.brueckenSperre) {
      if (s.isMesh) s.visible = false;
      else s.aus = true;
    }
    this.kollisionsBox(0.85, 0, -212, 1.05, 1.1, -200);
    this.kollisionsBox(4.95, 0, -212, 5.15, 1.1, -200);
  }

  bossBeginn() {
    this.phase = 'boss';
    this.torSchliessen(this.tor3);
    this.funk('EINSATZLEITUNG', 'Bewegung vor dem Tiefentor! Das ist eine umgebaute Abbaumaschine – der Grabenkoloss. Die Panzerung ist zu dick. Zielen Sie auf die glühenden Bohrmodule an der Front!', 8500);
    this.nach(1.2, () => this.koloss.aktivieren());
    this.nach(4.5, () => this.hinweis('Bohrmodule zerstören · Rote Kreise: Steinschlag – ausweichen · Springen über Schockwellen · Roter Streifen: Rammstoß – zur Seite!', 9000));
    this.nach(9, () => this.funk('TAVEN RHYL', 'Ein Bagger. Ich werde von einem Bagger bedroht. Großartig.'));
  }

  bossModulZerstoert(rest) {
    if (rest === 1) this.funk('EINSATZLEITUNG', 'Ein Bohrmodul ist zerstört! Noch eins.', 4000);
  }

  bossPhase2() {
    this.funk('EINSATZLEITUNG', 'Beide Bohrmodule zerstört – er sprengt die Reaktorabdeckung! Der Reaktor am Heck liegt frei!', 6000);
    this.nach(2, () => this.funk('TAVEN RHYL', 'Hinten rum also. Wie immer.'));
    this.nach(1, () => this.hinweis('Reaktor am Heck: Schwachstelle! Umgehe den Koloss und ziele auf den glühenden Kern.', 7000));
    this.nach(2.5, () => this.ausloesen('e8'));
  }

  bossBesiegt() {
    this.phase = 'tiefentor';
    for (const f of this.feinde) if (!f.zerstoert && f !== this.koloss) f.schaden(9999);
    this.nach(2.5, () => {
      spiele('erfolg');
      this.funk('TAVEN RHYL', 'Abbaumaschine abgebaut.');
    });
    this.nach(5, () => {
      this.tiefentorZiel = 1;
      this.tiefentorKollision.aus = true;
      spiele('tor');
      spiele('generator');
      this.spiel.kamera.schuetteln(0.4);
      this.funk('EINSATZLEITUNG', 'Das Tiefentor öffnet sich. Dahinter beginnt die vergessene Tiefe, Rhyl. Ab hier sind Sie auf sich gestellt.', 7000);
    });
  }

  tiefentorBetreten() {
    this.phase = 'sieg';
    this.spieler.siegen();
    spiele('erfolg');
    this.nach(1.5, () => this.funk('TAVEN RHYL', 'Abwärts. Natürlich abwärts. Es geht immer abwärts.'));
    this.nach(6, () => this.spiel.levelGeschafft());
  }

  beiFeindZerstoert() {}

  // ================================================================ Update
  update(dt, spieler) {
    this.spieler = spieler;
    this.basisUpdate(dt, spieler);
    const p = spieler.position;
    const z = p.z;

    for (let i = this.timer.length - 1; i >= 0; i--) {
      this.timer[i].t -= dt;
      if (this.timer[i].t <= 0) {
        const fn = this.timer[i].fn;
        this.timer.splice(i, 1);
        fn();
      }
    }

    // Begegnungen und Hinweise
    if (z < 2) this.ausloesen('e1');
    if (z < -9 && !this.hinweiseGezeigt.has('luecke')) {
      this.hinweiseGezeigt.add('luecke');
      this.funk('TAVEN RHYL', 'Das Deck ist eingestürzt. Entweder Anlauf nehmen … oder die Gleisbrücke rechts.', 5000);
      this.hinweis('Umschalt + Leertaste – mit Anlauf über die Lücke springen · oder rechts über die Gleisbrücke', 6500);
    }
    if (z < -20) this.ausloesen('e2');
    if (z < -54) this.ausloesen('e3');
    if (z < -86) this.ausloesen('e4');
    if (z < -118) this.ausloesen('e5');
    if (z < -166) this.ausloesen('e6');

    switch (this.phase) {
      case 'plattform':
        if (z < -50) {
          this.phase = 'kontrolle';
          this.spiel.checkpointErreicht?.('stollen');
          umgebungStarten('hoehle');
          this.funk('EINSATZLEITUNG', 'Die Anlage wird von drei Kontrollsystemen gesteuert. Sie versorgen die Geschütztürme und die Laserbarriere am Stollenende. Schalten Sie sie ab.', 7500);
          this.nach(3, () => this.hinweis('Kontrollsysteme: rote Terminals an den Stollenwänden – [E] zum Deaktivieren', 6000));
        }
        break;
      case 'bohrer':
        if (z < -114 && !this.hinweiseGezeigt.has('bohrer')) {
          this.hinweiseGezeigt.add('bohrer');
          this.hinweis('Bohrmaschinen: Abwarten, dann zwischen den Spuren durchlaufen · Q – Rolle macht kurz unverwundbar', 6500);
          this.funk('TAVEN RHYL', 'Riesige Fräswalzen. Natürlich auf meinem Weg.', 4000);
        }
        if (z < -162) {
          this.phase = 'kaverne';
          this.spiel.checkpointErreicht?.('kaverne');
          this.funk('EINSATZLEITUNG', 'Das ist die Hauptkaverne. Die Brücke zum Tiefentor fehlt – die Steuerkabine links kann den Kran bedienen.', 6500);
        }
        break;
      case 'bruecke':
        if (this.brueckeAngelegt && this.erledigt('e7')) {
          this.phase = 'zugang';
          this.funk('EINSATZLEITUNG', 'Brücke liegt. Der Weg zum Tiefentor ist frei.', 4000);
        }
        break;
      case 'zugang':
        if (z < -214) {
          this.phase = 'vorplatz';
          this.spiel.checkpointErreicht?.('arena');
          this.torOeffnen(this.tor3);
          this.funk('TAVEN RHYL', 'Da vorne ist es. Und irgendwas da drin ist sehr, sehr groß.', 4500);
        }
        break;
      case 'vorplatz':
        if (z < -238) this.bossBeginn();
        break;
      case 'tiefentor':
        if (this.tiefentorOffen > 0.9 && Math.hypot(p.x - 2, z + 296) < 7) this.tiefentorBetreten();
        break;
    }

    // Tore
    for (const t of this.tore) {
      t.offen += Math.sign(t.ziel - t.offen) * Math.min(Math.abs(t.ziel - t.offen), dt * 0.5);
      t.gruppe.position.y = t.offen * (t.hoehe - 0.3);
      if (t.offen > 0.6) t.kollision.aus = true;
    }
    // Laserbarriere ausblenden
    if (this.barriereKollision.aus && this.barriere.visible) {
      this.barriere.children.forEach((c) => (c.scale.x = Math.max(0.001, c.scale.x - dt * 1.5)));
      if (this.barriere.children[0].scale.x <= 0.01) this.barriere.visible = false;
    } else if (this.barriere.visible) {
      for (const c of this.barriere.children) c.position.y += Math.sin(this.zeit * 30 + c.position.y * 5) * 0.0015;
    }
    // Brücke absenken
    if (this.brueckeHoehe > this.brueckeZiel) {
      this.brueckeHoehe = Math.max(this.brueckeZiel, this.brueckeHoehe - dt * 1.1);
      if (this.brueckeHoehe <= 0) {
        this.brueckeFertig();
        spiele('boss_stampfen');
        this.spiel.kamera.schuetteln(0.4);
      }
    }
    this.bruecke.position.y = this.brueckeHoehe;
    for (const s of this.kranSeile) {
      const unten = this.brueckeHoehe + 1.7;
      const laenge = 19 - unten;
      s.scale.y = laenge;
      s.position.y = unten + laenge / 2;
    }
    // Tiefentor öffnen
    this.tiefentorOffen += (this.tiefentorZiel - this.tiefentorOffen) * Math.min(1, dt * 0.6);
    for (const s of this.torSegmente) {
      const r = this.tiefentorOffen * 9.5;
      s.gruppe.position.x = 2 + Math.cos(s.winkel) * r;
      s.gruppe.position.y = 9 + Math.sin(s.winkel) * r;
    }

    // Lichtstimmung: draußen hell, im Berg dunkel
    const innen = glatt(-44, -56, z);
    const kaverne = glatt(-158, -166, z) * (1 - glatt(-224, -230, z));
    const arena = glatt(-226, -234, z);
    this.sonne.intensity = 1.9 * (1 - innen) + 0.08 * innen;
    this.hemi.intensity = 0.6 * (1 - innen) + innen * (0.5 + kaverne * 0.15 + arena * 0.4);
    this.szene.environment = innen > 0.5 ? this.umgebungInnen : this.umgebungAussen;
    this.szene.environmentIntensity = innen > 0.5 ? (innen - 0.5) * 2 * 0.75 : 0.25 + (0.5 - innen) * 0.9;
    this.himmel.mesh.visible = innen < 0.98;
    this.schnee.u.staerke.value = 0.85 * (1 - glatt(0, 0.7, innen));
    this.staub.u.staerke.value = 0.5 * innen;
    this.glutStaub.u.staerke.value = kaverne;
    STIMMUNG.nebelStaerke.value = kaverne * 0.85;
    this.hemi.color.setRGB(0.69 - innen * 0.2 + kaverne * 0.25, 0.75 - innen * 0.3, 0.82 - innen * 0.4 - kaverne * 0.15);
    this.szene.fog.color.copy(this.nebelAussen).lerp(this.nebelInnen, innen).lerp(this.nebelKaverne, kaverne).lerp(this.nebelArena, arena);
    this.szene.fog.density = 0.0065 + innen * 0.0105 - arena * 0.006;
    if (innen < 0.3) umgebungStarten('wind');
    else if (innen > 0.7) umgebungStarten('hoehle');

    // Umgebung animieren
    this.vorraeteAktualisieren(dt, spieler);
    this.bohrmaschinenAktualisieren(dt, spieler);
    if (this.kranPendel) {
      this.kranPendel.rotation.z = Math.sin(this.zeit * 0.7) * 0.08;
      this.kranPendel.rotation.x = Math.sin(this.zeit * 0.5 + 1) * 0.05;
    }
    for (const t of this.wasserfaelle) t.offset.y += dt * 0.9;
    if (this.bandTextur) this.bandTextur.offset.y -= dt * 0.6;
    for (const b of this.erzBrocken) {
      b.mesh.position.z -= dt * 1.2;
      if (b.mesh.position.z < b.z1) b.mesh.position.z = b.z0;
    }
    this.bohrkopf.rotation.x += dt * (this.brueckeAngelegt ? 0.5 : 0.08);
    this.tiefenLicht.intensity = 55 + Math.sin(this.zeit * 1.3) * 8 + Math.sin(this.zeit * 4.1) * 4;
    // Staub im Berg
    if (innen > 0.5 && Math.random() < dt * 6) {
      this.spiel.effekte.partikelAusstossen(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 16, 2 + Math.random() * 5, (Math.random() - 0.5) * 16)), 1, { farbe: 0x8a7a66, tempo: 0.3, leben: 3, groesse: 0.12, schwerkraft: 0.2 });
    }
    // Nebel über dem Abgrund
    if (innen < 0.5 && Math.random() < dt * 4) {
      this.spiel.effekte.partikelAusstossen(new THREE.Vector3(-12 - Math.random() * 10, -3 + Math.random() * 4, z - 20 + Math.random() * 30), 1, { farbe: 0xb8c0c8, tempo: 0.5, leben: 4, groesse: 2.5, schwerkraft: -0.3 });
    }
  }

  entsorgen() {
    umgebungStoppen();
  }
}

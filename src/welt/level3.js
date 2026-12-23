import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LevelBasis } from './levelBasis.js';
import { Aufklaerungsdrohne, Spaeher, Geschuetzturm, Sprengdrohne } from './feinde.js';
import { Schachtjaeger } from './schachtjaeger.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import {
  gitterbodenTextur, felsTextur, betonTextur, warnstreifenTextur, bildschirmTextur,
  zufallsGenerator, punktTextur, paneelTextur, mitRelief,
} from './texturen.js';
import { innenUmgebung, weltUV, lichtkegel, Schwebeteilchen, tiefenNebel } from './grafik.js';
import { dazu, fass, haengekabel, rohrbuendel } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 3 – SCHWARZER SCHACHT  (Kapitel I – Der Abstieg)
// Gigantischer vertikaler Aufzugsschacht. Ablauf:
//   A  Obere Station (y 0): Notbeleuchtung aktivieren
//   B  Beschädigte Stahlbrücken (Lücken, einstürzende Segmente)
//   C  Drei Aufzugsmodule reparieren (Ebene 0 und -10)
//   D  Fahrende Transportplattform verteidigen (y -10 → -90, Sprengdrohnen)
//   E  Untere Aufzugsstation (y -90): Endboss SCHACHTJÄGER
// Checkpoints: start · module · plattform · station
// Böden sind Kollisionsboxen (mehrere Ebenen übereinander), außerhalb: Abgrund.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.05) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const UNTEN = -90; // Boden der unteren Station
const PLATT = { x0: -18, x1: -6, z0: -56, z1: -68 }; // Transportplattform (Grundriss)

export class Level3 extends LevelBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 3 – Schwarzer Schacht';
    this.phase = 'dunkel';
    this.spawn = new THREE.Vector3(0, 0, 36);
    this.spawnGier = Math.PI;
    this.tore = [];
    this.vorraete = [];
    this.module = [];
    this.broeckel = [];
    this.notlichter = [];
    this.lichtStufe = 0; // 0 = dunkel, 1 = Notbeleuchtung an
    this.lichtZiel = 0;
    this.hinweiseGezeigt = new Set();
    this.timer = [];
    this.zufall = zufallsGenerator(303);
    this.wellen = [];

    this.material();
    this.baueLicht();
    this.baueSchacht();
    this.baueObereStation();
    this.baueBruecken();
    this.baueEbenen();
    this.bauePlattform();
    this.baueUntereStation();
    this.ausstatten();

    this.begegnungen = {
      e1: () => [this.drohne(-6, 8, -14), this.drohne(8, 9, -22)],
      e2: () => [this.spaeher(8, -29, 0), this.drohne(0, 6, -38)],
      m1: () => [this.drohne(-12, 5, -20), this.drohne(10, 6, -40), this.spaeher(12, -26, 0)],
      e3: () => [this.spaeher(6, -54, -10), this.drohne(10, -2, -62)],
      m2: () => [this.drohne(-8, -4, -44), this.drohne(6, -3, -62)],
      e4: () => [this.spaeher(-24, -44, -10)],
      m3: () => [this.drohne(-20, -3, -36), this.drohne(-4, -4, -66)],
      b2: () => [this.drohne(-20, UNTEN + 12, -40), this.drohne(20, UNTEN + 12, -80)],
    };
    this.ausgeloest = new Set();

    this.checkpointAnwenden(checkpoint);
    const beweglich = [
      this.plattform, ...this.broeckel.map((b) => b.mesh), ...this.module.map((m) => m.spule),
      ...this.tore.map((t) => t.gruppe), ...this.vorraete.map((v) => v.gruppe),
      ...this.feinde.map((f) => f.gruppe || f.wurzel), this.tuer?.gruppe,
    ];
    for (const o of beweglich) if (o) o.userData.dynamisch = true;
    for (const l of this.notlichter) l.userData.dynamisch = true;
    this.statischZusammenfassen();
  }

  // Außerhalb der Böden: tiefer Abgrund
  grundHoehe() {
    return -500;
  }

  // Reine Kulisse und Stimmung – ohne Einfluss auf Laufwege
  ausstatten() {
    const M = this.M, S = this.szene, z = zufallsGenerator(808);
    const oben = 40, unten = UNTEN - 6, hoehe = oben - unten, mitteY = (oben + unten) / 2;
    // Rohr- und Kabeltrassen über die volle Schachthöhe
    for (const [x, zz, a] of [[-29.2, -18, [0, 0, -1]], [-29.2, -62, [0, 0, -1]], [29.2, -8, [0, 0, -1]], [29.2, -54, [0, 0, -1]], [29.2, -84, [0, 0, -1]]]) {
      rohrbuendel(S, M.metall, M.metallDunkel, 'y', x, mitteY, zz, hoehe, [0.42, 0.22, 0.22, 0.3], a);
    }
    rohrbuendel(S, M.metall, M.metallDunkel, 'y', 16, mitteY, -95, hoehe, [0.5, 0.25, 0.25], [1, 0, 0]);
    // Ringanker: umlaufende Stahlträger gliedern den Schacht
    for (let y = -84; y < 36; y += 15) {
      for (const x of [-29.4, 29.4]) dazu(S, new THREE.BoxGeometry(0.9, 0.9, 100), M.metallDunkel, x, y, -46, 0, 0, 0, false);
      dazu(S, new THREE.BoxGeometry(60, 0.9, 0.9), M.metallDunkel, 0, y, -95.2, 0, 0, 0, false);
      for (let zz = -4; zz > -94; zz -= 18) for (const x of [-28.9, 28.9]) {
        dazu(S, new THREE.BoxGeometry(0.12, 0.35, 1.1), M.notlicht, x, y, zz, 0, 0, 0, false);
      }
    }
    // Lose Kabel hängen in den Schacht
    for (let i = 0; i < 26; i++) {
      const x = -24 + z() * 48, zz = -6 - z() * 84, y = 34 - z() * 12;
      haengekabel(S, M.kabel, [x, y, zz], [x + (z() - 0.5) * 26, y - z() * 5, zz + (z() - 0.5) * 22], 3 + z() * 7, 0.05);
    }
    // Kabel und Leitungen in der oberen Halle
    for (const x of [-4.4, -4.1, 4.2]) for (let zz = 38; zz > 6; zz -= 5) haengekabel(S, M.kabel, [x, 7.4, zz], [x, 7.4, zz - 5], 0.35 + z() * 0.4, 0.04);
    rohrbuendel(S, M.metall, M.metallDunkel, 'z', -6.7, 3.4, 22, 34, [0.16, 0.1, 0.1], [0, 1, 0]);
    for (const [x, y, zz, l] of [[-6.2, 0, 29, 0], [-5.6, 0, 28.3, 0], [6.1, 0, 10.4, 0], [-15, 0, 2.6, 0], [-14.2, 0, 3, 1], [12.8, 0, -31.6, 0], [14.6, -10, -49.4, 0], [-19, -10, -58.8, 0], [-27, -10, -43.2, 0]]) fass(S, M.gelbDunkel, M.metallDunkel, x, y, zz, !!l);
    // Untere Station: Fässer, Rohre am Rand, Lichtkegel der Türme
    for (const [x, zz, l] of [[-28.5, -20, 0], [-27.8, -20.8, 0], [28.6, -28, 0], [28, -90, 0], [-28, -92, 1], [5, 1.8, 0]]) fass(S, M.gelb, M.metallDunkel, x, UNTEN, zz, !!l);
    for (const [x, zz] of [[-20, -32], [20, -30], [22, -86], [-22, -84]]) {
      const sx = -Math.sign(x);
      S.add(lichtkegel(new THREE.Vector3(x + sx * 4, UNTEN + 17.6, zz), 24, 7, 0x9ad0ff, 0.16, new THREE.Vector3(x + sx * 13, UNTEN, zz - Math.sign(zz + 58) * 12)));
      this.hoefe.dazu(x + sx * 4, UNTEN + 17.7, zz, 0xa8d8ff, 5, 0.5);
      dazu(S, new THREE.BoxGeometry(1.2, 0.4, 0.8), M.blau, x + sx * 4, UNTEN + 17.8, zz, 0, 0, 0, false);
      const l = new THREE.PointLight(0x9ad0ff, 0, 34, 1.35);
      l.position.set(x + sx * 7, UNTEN + 9, zz - Math.sign(zz + 58) * 5);
      l.userData.staerke = 60;
      S.add(l);
      this.raumLichter.push(l);
    }
    // Blaue Lichtbänder werfen auch ohne Notstrom schwachen Schein in den Schacht
    for (const [x, y, zz] of [[-26, 2, -10], [26, 2, -20], [-26, -6, -40], [26, -6, -66], [-14, UNTEN + 8, -90], [-26, UNTEN + 6, -40], [26, UNTEN + 6, -66], [0, 6.5, 1]]) {
      const l = new THREE.PointLight(0x3a98ff, 34, 36, 1.35);
      l.position.set(x, y, zz);
      S.add(l);
    }
    // Restlicht der Bildschirme in der Halle – man soll den Weg zum Terminal sehen
    for (const [x, zz] of [[4.6, 32], [4.6, 21], [-3.6, 22.5], [0, 37]]) {
      const l = new THREE.PointLight(x < 0 ? 0xff5030 : 0x9ad0ff, x < 0 ? 9 : 16, 16, 1.5);
      l.position.set(x, 2.8, zz);
      S.add(l);
    }
    this.teilchen.push(
      new Schwebeteilchen(S, { anzahl: 650, bereich: 30, farbe: 0x9ac8f0, groesse: 0.028, wind: [0.1, -0.25, 0.06], staerke: 0.55 }),
      new Schwebeteilchen(S, { anzahl: 260, bereich: 30, farbe: 0xbfe0ff, groesse: 0.022, wind: [0, -7, 0], wirbel: 0, staerke: 0.5 })
    );
  }

  // ================================================================ Material
  material() {
    const gitter = gitterbodenTextur();
    this.M = {
      deck: new THREE.MeshStandardMaterial({ ...mitRelief(gitter, 3), color: 0xa8b0b8, roughness: 0.35, metalness: 0.65 }),
      beton: new THREE.MeshStandardMaterial({ ...mitRelief(betonTextur(13), 2), color: 0x8a9098, roughness: 0.85, metalness: 0.05 }),
      fels: new THREE.MeshStandardMaterial({ ...mitRelief(felsTextur(61), 4), color: 0xaab4c0, roughness: 0.95 }),
      metall: new THREE.MeshStandardMaterial({ color: 0x5a5e62, roughness: 0.45, metalness: 0.8 }),
      metallDunkel: new THREE.MeshStandardMaterial({ color: 0x25282b, roughness: 0.5, metalness: 0.75 }),
      container: new THREE.MeshStandardMaterial({ ...mitRelief(paneelTextur(1), 3), color: 0x7a848c, roughness: 0.6, metalness: 0.6 }),
      gelb: new THREE.MeshStandardMaterial({ color: 0xb08a2a, roughness: 0.5, metalness: 0.5 }),
      gelbDunkel: new THREE.MeshStandardMaterial({ color: 0x6e5a28, roughness: 0.55, metalness: 0.5 }),
      warn: new THREE.MeshStandardMaterial({ map: warnstreifenTextur(), roughness: 0.6 }),
      notlicht: new THREE.MeshStandardMaterial({ color: 0x402010, emissive: 0xff9a30, emissiveIntensity: 0.05 }),
      blau: new THREE.MeshStandardMaterial({ color: 0x1a4a6a, emissive: 0x3aa8ff, emissiveIntensity: 1.6 }),
      tuerkis: new THREE.MeshStandardMaterial({ color: 0x1fb8b2, emissive: 0x22d8d2, emissiveIntensity: 1.4 }),
      rot: new THREE.MeshStandardMaterial({ color: 0xa01810, emissive: 0xff2010, emissiveIntensity: 1.8 }),
      kabel: new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.4, metalness: 0.9 }),
      schaden: new THREE.MeshStandardMaterial({ color: 0x5a3a2a, roughness: 0.7, metalness: 0.5 }),
    };
    this.M.warn.map.repeat.set(3, 1);
  }

  // ================================================================ Licht
  baueLicht() {
    this.szene.background = new THREE.Color(0x0a1a28);
    this.szene.fog = new THREE.FogExp2(0x0e2334, 0.016);
    this.himmel = innenUmgebung(this.spiel.renderer, { oben: 0x16222e, wand: 0x0c141c, unten: 0x060a0e, band: 0x5ab4ff, helligkeit: 5, zweitband: 0x3a8ae0 });
    this.szene.environment = this.himmel.umgebung;
    this.szene.environmentIntensity = 0.9;
    this.bild = { belichtung: 1.4, kontrast: 1.1, saettigung: 1.08, schatten: 0xe2efff, lichter: 0xfff4e6, vignette: 0.4 };
    this.hemi = new THREE.HemisphereLight(0x6a9ac8, 0x14100c, 0.3);
    this.szene.add(this.hemi);
    // Kaltes Licht von der Schachtöffnung weit oben (für Schatten)
    const sonne = new THREE.DirectionalLight(0x8ab8e8, 0.35);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    const s = sonne.shadow.camera;
    s.left = -40; s.right = 40; s.top = 40; s.bottom = -40; s.near = 1; s.far = 120;
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.03;
    this.szene.add(sonne, sonne.target);
    this.sonne = sonne;
    // Feste Punktlichter (werden mit der Notbeleuchtung hochgefahren)
    this.raumLichter = [];
    for (const [x, y, z, staerke, farbe] of [
      [0, 6, 24, 30, 0xffb070], [2, 6, -28, 40, 0xffb070], [9, -4, -52, 34, 0xffb070],
      [-23, -4, -52, 34, 0xffb070], [0, UNTEN + 14, -58, 120, 0x9ad0ff], [-12, -6, -62, 30, 0xffc080],
    ]) {
      const l = new THREE.PointLight(farbe, 0, 40, 1.4);
      l.position.set(x, y, z);
      l.userData.staerke = staerke;
      this.szene.add(l);
      this.raumLichter.push(l);
    }
    this.plattformLicht = this.raumLichter[5];
  }

  // ================================================================ Bauhilfen
  boden(x0, x1, z0, z1, y, dicke = 0.6, mat = this.M.deck) {
    const b = Math.abs(x1 - x0), t = Math.abs(z1 - z0);
    const m = new THREE.Mesh(weltUV(new THREE.BoxGeometry(b, dicke, t), 6, (x0 + x1) / 2, 0, (z0 + z1) / 2), mat);
    m.position.set((x0 + x1) / 2, y - dicke / 2, (z0 + z1) / 2);
    m.receiveShadow = true;
    m.castShadow = true;
    this.szene.add(m);
    this.trefferObjekte.push(m);
    const kollision = this.kollisionsBox(Math.min(x0, x1), y - dicke, Math.min(z0, z1), Math.max(x0, x1), y, Math.max(z0, z1));
    return { mesh: m, kollision };
  }

  gelaender(x0, z0, x1, z1, y = 0, hoehe = 1.1) {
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
    const d = 0.12;
    return this.kollisionsBox(Math.min(x0, x1) - d, y, Math.min(z0, z1) - d, Math.max(x0, x1) + d, y + hoehe, Math.max(z0, z1) + d);
  }

  felswand(x0, x1, z0, z1, y0, y1) {
    const b = Math.abs(x1 - x0), t = Math.abs(z1 - z0), h = y1 - y0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), this.M.fels);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.szene.add(m);
    // Hallenwände ruhig, Schachtwände mit tiefem Relief
    this.reliefDazu(m, this.M.fels, x0, x1, y0, y1, z0, z1, { ausschlag: h > 60 ? 1.5 : 0.45, kachel: 13 });
    this.kollisionsBox(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1));
    this.kameraObjekte.push(m);
    this.trefferObjekte.push(m);
    return m;
  }

  kiste(x, y, z, drehung = 0, gross = false) {
    const M = this.M;
    const b = gross ? 2.2 : 1.4, h = gross ? 1.4 : 0.95, t = gross ? 1.3 : 0.95;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = drehung;
    const k = new THREE.Mesh(box(b, h, t, 0.06), M.container);
    k.position.y = h / 2;
    k.castShadow = true;
    k.receiveShadow = true;
    g.add(k);
    const front = new THREE.Mesh(new THREE.BoxGeometry(b * 0.5, h * 0.12, 0.04), M.notlicht);
    front.position.set(0, h * 0.75, t / 2 + 0.01);
    g.add(front);
    this.szene.add(g);
    const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
    const hb = (b * c + t * s) / 2, ht = (b * s + t * c) / 2;
    const kol = this.kollisionsBox(x - hb, y, z - ht, x + hb, y + h, z + ht);
    this.trefferObjekte.push(k);
    this.kameraObjekte.push(k);
    return { gruppe: g, kollision: kol };
  }

  notlampe(x, y, z, b = 0.5, h = 0.25, t = 0.25) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), this.M.notlicht);
    l.position.set(x, y, z);
    this.szene.add(l);
    if (Math.max(b, h, t) >= 0.45) this.hoefe.dazu(x, y, z, 0xffa040, 1.5 + Math.max(b, t) * 0.5, 0.22);
    return l;
  }

  terminal(ort, drehung) {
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
    const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
    const hb = 0.5 * c + 0.4 * s, ht = 0.5 * s + 0.4 * c;
    this.kollisionsBox(ort.x - hb, ort.y, ort.z - ht, ort.x + hb, ort.y + 1.2, ort.z + ht);
    this.trefferObjekte.push(fuss);
    return schirmMat;
  }

  // Interaktionspunkt vor einem Terminal
  vor(ort, drehung, abstand = 1.0) {
    return ort.clone().add(new THREE.Vector3(Math.sin(drehung) * abstand, 0, Math.cos(drehung) * abstand));
  }

  kabel(x, z, y0, y1, dicke = 0.09) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(dicke, dicke, y1 - y0, 6), this.M.kabel);
    m.position.set(x, (y0 + y1) / 2, z);
    this.szene.add(m);
    return m;
  }

  // ================================================================ Schacht
  baueSchacht() {
    const M = this.M;
    const oben = 40, unten = UNTEN - 6;
    // Wände (der Schacht reicht weit über und unter den Spielbereich)
    this.felswand(-34, -30, 6, -98, unten, oben);
    this.felswand(30, 34, 6, -98, unten, oben);
    this.felswand(-34, 34, -96, -100, unten, oben);
    this.felswand(-34, -7, 4, 8, unten, oben);
    this.felswand(7, 34, 4, 8, unten, oben);
    this.felswand(-7, 7, 4, 8, 8, oben);
    this.felswand(-7, 7, 4, 8, unten, -1);
    // Decke (verdeckt den Himmel)
    const decke = new THREE.Mesh(new THREE.BoxGeometry(70, 2, 110), M.metallDunkel);
    decke.position.set(0, oben + 1, -46);
    this.szene.add(decke);

    // Blaue Lichtbänder an den Wänden (wie im Bild)
    for (const [x, z] of [[-29.6, -10], [-29.6, -40], [-29.6, -78], [29.6, -20], [29.6, -66], [8, -95.6], [-14, -95.6]]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(x === 8 || x === -14 ? 0.8 : 0.15, 120, x === 8 || x === -14 ? 0.15 : 0.8), M.blau);
      band.position.set(x, -25, z);
      this.szene.add(band);
    }
    // Lichtstrahlen (additiv) – kaltes Licht fällt durch den Schacht
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const g = c.getContext('2d');
    const verlauf = g.createLinearGradient(0, 0, 64, 0);
    verlauf.addColorStop(0, 'rgba(0,0,0,0)');
    verlauf.addColorStop(0.5, 'rgba(255,255,255,1)');
    verlauf.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = verlauf;
    g.fillRect(0, 0, 64, 256);
    const ausblenden = g.createLinearGradient(0, 0, 0, 256);
    ausblenden.addColorStop(0, 'rgba(0,0,0,1)');
    ausblenden.addColorStop(0.2, 'rgba(0,0,0,0)');
    ausblenden.addColorStop(0.8, 'rgba(0,0,0,0)');
    ausblenden.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = ausblenden;
    g.fillRect(0, 0, 64, 256);
    const strahlTex = new THREE.CanvasTexture(c);
    for (const [x, z, b] of [[-22, -24, 6], [18, -40, 8], [-4, -84, 7], [24, -80, 5], [-26, -70, 5]]) {
      for (const r of [0, Math.PI / 2]) {
        const strahl = new THREE.Mesh(new THREE.PlaneGeometry(b, 130), new THREE.MeshBasicMaterial({ map: strahlTex, color: 0x2a6a9a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        strahl.position.set(x, -25, z);
        strahl.rotation.y = r;
        this.szene.add(strahl);
      }
    }

    // Aufzugsschienen und Tragseile über die ganze Höhe
    for (const [x, z] of [[10, -1], [12, -1], [-2, -76], [0, -76], [2, -76], [24, -60], [-14, -88]]) this.kabel(x, z, unten, oben, 0.12);
    for (const [x, z] of [[15, -12], [-20, -14], [22, -90]]) {
      const schiene = new THREE.Mesh(new THREE.BoxGeometry(0.8, oben - unten, 0.8), M.metallDunkel);
      schiene.position.set(x, (oben + unten) / 2, z);
      this.szene.add(schiene);
      for (let y = unten + 4; y < oben; y += 9) this.notlampe(x, y, z + 0.45, 0.3, 0.5, 0.1);
    }
    // Querbrücken weit oben und unten (Kulisse, nicht begehbar)
    for (const [y, z] of [[22, -30], [16, -70], [-40, -24], [-58, -86]]) {
      const steg = new THREE.Mesh(new THREE.BoxGeometry(60, 0.6, 3), M.metallDunkel);
      steg.position.set(0, y, z);
      this.szene.add(steg);
      for (const s of [-1.4, 1.4]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(60, 0.08, 0.08), M.gelbDunkel);
        rail.position.set(0, y + 1.1, z + s);
        this.szene.add(rail);
      }
      for (let x = -26; x <= 26; x += 8) this.notlampe(x, y - 0.4, z, 0.4, 0.15, 0.4);
    }
    // Wartungsräume an den Felswänden (wie im Bild)
    const raeume = [[29, -6, -30], [29, -26, -48], [29, -48, -22], [-29, -30, -80], [-29, -52, -28], [29, -70, -80], [-29, -18, -88]];
    raeume.forEach(([x, y, z], i) => {
      const s = Math.sign(x);
      const raum = new THREE.Mesh(box(4, 4, 8, 0.1), M.container);
      raum.position.set(x - s * 1.5, y + 2, z);
      this.szene.add(raum);
      const tex = bildschirmTextur(80 + i);
      const fenster = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.2), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0x9ad8ff, emissiveIntensity: 0.8 }));
      fenster.position.set(x - s * 3.52, y + 2.2, z);
      fenster.rotation.y = -s * Math.PI / 2;
      this.szene.add(fenster);
      const balkon = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, 9), M.metallDunkel);
      balkon.position.set(x - s * 5, y, z);
      this.szene.add(balkon);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 9), M.gelb);
      rail.position.set(x - s * 6.4, y + 1.1, z);
      this.szene.add(rail);
      this.notlampe(x - s * 3.6, y + 4.2, z, 0.2, 0.2, 2);
    });
    // Großes Rohr an der Wand
    const rohr = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, oben - unten, 14), M.metall);
    rohr.position.set(28.6, (oben + unten) / 2, -36);
    this.szene.add(rohr);
  }

  // ================================================================ A: Obere Station
  baueObereStation() {
    const M = this.M;
    // Halle (Tunnel mit Rippen, Konsolen) – wie im ersten Bild links
    this.boden(-7, 7, 40, 4, 0, 1, M.deck);
    this.felswand(-10, -7, 42, 4, -1, 9);
    this.felswand(7, 10, 42, 4, -1, 9);
    this.felswand(-10, 10, 44, 40, -1, 9);
    const decke = new THREE.Mesh(new THREE.BoxGeometry(14, 0.8, 36), M.metallDunkel);
    decke.position.set(0, 8.4, 22);
    this.szene.add(decke);
    this.kameraObjekte.push(decke);
    for (let z = 38; z > 5; z -= 5) {
      for (const s of [-1, 1]) {
        const pfeiler = new THREE.Mesh(box(1.0, 6, 1.0, 0.1), M.metall);
        pfeiler.position.set(s * 6.3, 3, z);
        this.szene.add(pfeiler);
        const schraege = new THREE.Mesh(box(1.0, 2.8, 1.0, 0.1), M.metall);
        schraege.position.set(s * 5.2, 6.9, z);
        schraege.rotation.z = s * 0.8;
        this.szene.add(schraege);
        this.notlampe(s * 5.7, 4.6, z, 0.12, 0.7, 0.3);
      }
      const quer = new THREE.Mesh(box(8.6, 0.8, 1.0, 0.1), M.metall);
      quer.position.set(0, 7.6, z);
      this.szene.add(quer);
      this.notlampe(0, 7.15, z, 2.2, 0.08, 0.4);
    }
    // Konsolen mit Bildschirmen
    for (let i = 0; i < 4; i++) {
      const z = 32 - i * 5;
      const pult = new THREE.Mesh(box(1.2, 1.0, 2.4, 0.05), M.container);
      pult.position.set(5.6, 0.5, z);
      this.szene.add(pult);
      this.kollisionsBox(5.0, 0, z - 1.2, 6.2, 1.0, z + 1.2);
      const tex = bildschirmTextur(90 + i, i === 2);
      const schirm = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.0), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0x9ad8ff, emissiveIntensity: 0.9 }));
      schirm.position.set(6.9, 2.1, z);
      schirm.rotation.y = -Math.PI / 2;
      this.szene.add(schirm);
    }
    this.kiste(-5.4, 0, 34, 0.1, true);
    this.kiste(-5.6, 0, 12, -0.1);
    this.kiste(4.6, 0, 8, 0.2, true);
    // Notbeleuchtung-Terminal
    const ort = new THREE.Vector3(-5.6, 0, 22);
    this.notlichtSchirm = this.terminal(ort, Math.PI / 2);
    this.interaktionen.push({
      ort: this.vor(ort, Math.PI / 2),
      radius: 2.3,
      text: '[E] Notbeleuchtung aktivieren',
      aktiv: () => this.phase === 'dunkel',
      ausloesen: () => this.notlichtAn(),
    });
    this.vorrat(5.4, 15);

    // Oberer Anleger am Schachtrand
    this.boden(-16, 16, 4, -3, 0, 1);
    this.gelaender(-16, -3, -1.8, -3);
    this.gelaender(1.8, -3, 16, -3);
    this.gelaender(-16, 4, -16, -3);
    this.gelaender(16, 4, 16, -3);
    // Seilwinden-Anlage (wie im Bild rechts)
    for (const x of [9, 13]) {
      const pfeiler = new THREE.Mesh(box(1.4, 14, 1.4, 0.1), M.metall);
      pfeiler.position.set(x, 7, 2.5);
      pfeiler.castShadow = true;
      this.szene.add(pfeiler);
      this.kollisionsBox(x - 0.7, 0, 1.8, x + 0.7, 14, 3.2);
      this.notlampe(x, 5, 1.75, 0.3, 0.5, 0.1);
      const warn = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.2, 1.45), M.warn);
      warn.position.set(x, 1.4, 2.5);
      this.szene.add(warn);
    }
    const winde = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 3, 16), M.metallDunkel);
    winde.rotation.z = Math.PI / 2;
    winde.position.set(11, 1.5, -1);
    this.szene.add(winde);
    const windeGehaeuse = new THREE.Mesh(box(4.6, 1.6, 2.2, 0.1), M.container);
    windeGehaeuse.position.set(11, 0.8, 0.6);
    this.szene.add(windeGehaeuse);
    this.kollisionsBox(8.7, 0, -2.2, 13.3, 2.4, 1.8);
    this.kiste(-12, 0, 1, 0, true);
    this.kiste(-9, 0, 2, 0.3);
    for (const x of [-14, -6, 6, 14]) this.notlampe(x, 0.03, -2.6, 0.3, 0.04, 0.12);
  }

  // ================================================================ B: Brücken
  // Brücke aus Segmenten. typ: 'fest' | 'luecke' | 'broeckel'
  bruecke(achse, y, fest, von, segmente, breite = 3.6) {
    // achse 'z': läuft entlang -z bei x-Bereich fest=[x0,x1]; achse 'x': entlang -x bei z-Bereich fest=[z0,z1]
    let pos = von;
    for (const [laenge, typ] of segmente) {
      const a = pos, b = pos - laenge;
      pos = b;
      if (typ === 'luecke') {
        // Abgerissene Kanten
        for (let i = 0; i < 4; i++) {
          const s = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.7 + this.zufall() * 0.6), this.M.metallDunkel);
          const quer = fest[0] + 0.4 + i * (breite - 0.8) / 3;
          if (achse === 'z') s.position.set(quer, y - 0.5, a - 0.3);
          else {
            s.position.set(a - 0.3, y - 0.5, quer);
            s.rotation.y = Math.PI / 2;
          }
          s.rotation.x = 0.5;
          this.szene.add(s);
        }
        continue;
      }
      const [x0, x1, z0, z1] = achse === 'z' ? [fest[0], fest[1], a, b] : [a, b, fest[0], fest[1]];
      const teil = this.boden(x0, x1, z0, z1, y, 0.5, typ === 'broeckel' ? this.M.schaden : this.M.deck);
      // Träger unter der Brücke
      const traeger = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0), 0.7, Math.abs(z1 - z0)), this.M.metallDunkel);
      traeger.scale.set(achse === 'z' ? 0.25 : 1, 1, achse === 'z' ? 1 : 0.25);
      traeger.position.set((x0 + x1) / 2, y - 0.85, (z0 + z1) / 2);
      this.szene.add(traeger);
      if (typ === 'broeckel') {
        traeger.userData.dynamisch = true;
        teil.mesh.userData.dynamisch = true;
        this.broeckel.push({ mesh: teil.mesh, traeger, kollision: teil.kollision, zustand: 'heil', zeit: 0, x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y });
        continue;
      }
      // Geländer an festen Segmenten
      if (achse === 'z') {
        this.gelaender(x0, z0, x0, z1, y);
        this.gelaender(x1, z0, x1, z1, y);
      } else {
        this.gelaender(x0, z0, x1, z0, y);
        this.gelaender(x0, z1, x1, z1, y);
      }
      const lmitte = achse === 'z' ? [x0 + 0.2, y + 0.05, (z0 + z1) / 2] : [(x0 + x1) / 2, y + 0.05, Math.min(z0, z1) + 0.2];
      this.notlampe(lmitte[0], lmitte[1] - 0.03, lmitte[2], 0.12, 0.04, 0.12);
    }
  }

  baueBruecken() {
    // B1: vom Anleger zur Plattform P1 (entlang -z)
    this.bruecke('z', 0, [-1.8, 1.8], -3, [[6, 'fest'], [2.6, 'luecke'], [3.4, 'fest'], [1.75, 'broeckel'], [1.75, 'broeckel'], [5.5, 'fest']]);
    // B2: von P2 nach P3 (entlang -x)
    this.bruecke('x', -10, [-53.6, -50], 2, [[5, 'fest'], [2.6, 'luecke'], [3.4, 'fest'], [1.75, 'broeckel'], [1.75, 'broeckel'], [5.5, 'fest']]);
  }

  broeckelAktualisieren(dt, spieler) {
    const p = spieler.position;
    for (const b of this.broeckel) {
      if (b.zustand === 'heil') {
        if (p.x > b.x0 - 0.2 && p.x < b.x1 + 0.2 && p.z > b.z0 - 0.2 && p.z < b.z1 + 0.2 && Math.abs(p.y - b.y) < 0.6) {
          b.zustand = 'knackt';
          b.zeit = 0;
          spiele('warnung');
          this.spiel.kamera.schuetteln(0.15);
        }
      } else if (b.zustand === 'knackt') {
        b.zeit += dt;
        b.mesh.position.y = b.y - 0.25 + Math.sin(b.zeit * 60) * 0.03 - b.zeit * 0.08;
        if (Math.random() < dt * 25) this.spiel.effekte.partikelAusstossen(new THREE.Vector3(b.x0 + Math.random() * (b.x1 - b.x0), b.y, b.z0 + Math.random() * (b.z1 - b.z0)), 2, { farbe: 0xffb050, tempo: 3, leben: 0.3, groesse: 0.07 });
        if (b.zeit > 0.75) {
          b.zustand = 'faellt';
          b.kollision.aus = true;
          b.zeit = 0;
          spiele('steinschlag');
        }
      } else if (b.zustand === 'faellt') {
        b.zeit += dt;
        b.mesh.position.y -= dt * (4 + b.zeit * 18);
        b.mesh.rotation.x += dt * 0.8;
        b.traeger.position.y -= dt * (4 + b.zeit * 18);
        if (b.zeit > 4) {
          b.zustand = 'weg';
          b.mesh.visible = false;
          b.traeger.visible = false;
        }
      }
    }
  }

  // ================================================================ C: Ebenen mit Aufzugsmodulen
  baueEbenen() {
    const M = this.M;
    // P1 (y 0)
    this.boden(-10, 14, -24, -33, 0, 1);
    this.gelaender(-10, -24, -1.8, -24);
    this.gelaender(1.8, -24, 14, -24);
    this.gelaender(-10, -24, -10, -33);
    this.gelaender(-10, -33, 10, -33);
    this.gelaender(14, -24, 14, -33);
    this.kiste(4, 0, -30, 0.1, true);
    this.kiste(-2, 0, -26.5, -0.2);
    this.vorrat(12.5, -25.5);
    this.modul(new THREE.Vector3(-6.5, 0, -30.5), 0);

    // Treppe P1 → P2 (x 10..14, z -33 → -48, y 0 → -10)
    for (let i = 0; i < 25; i++) {
      const top = -0.4 * (i + 1);
      const z0 = -33 - 0.6 * i, z1 = z0 - 0.6;
      const stufe = new THREE.Mesh(new THREE.BoxGeometry(4, 0.4, 0.62), M.metall);
      stufe.position.set(12, top - 0.2, (z0 + z1) / 2);
      stufe.receiveShadow = true;
      this.szene.add(stufe);
      this.kollisionsBox(10, top - 0.4, z1, 14, top, z0);
      for (const x of [9.9, 14.1]) this.kollisionsBox(x - 0.12, top, z1, x + 0.12, top + 1.1, z0);
    }
    for (const x of [9.9, 14.1]) {
      const laenge = Math.hypot(15, 10);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, laenge, 6), M.gelb);
      rail.position.set(x, -5 + 1.1, -40.5);
      rail.rotation.x = Math.PI / 2 - Math.atan2(10, 15);
      this.szene.add(rail);
    }
    const wange = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 18), M.metallDunkel);
    wange.position.set(12, -5.4, -40.5);
    wange.rotation.x = -Math.atan2(10, 15);
    this.szene.add(wange);

    // P2 (y -10)
    this.boden(2, 16, -48, -57, -10, 1);
    this.gelaender(2, -48, 10, -48, -10);
    this.gelaender(14, -48, 16, -48, -10);
    this.gelaender(2, -48, 2, -50, -10);
    this.gelaender(2, -53.6, 2, -57, -10);
    this.gelaender(2, -57, 16, -57, -10);
    this.gelaender(16, -48, 16, -57, -10);
    this.kiste(7, -10, -55.5, 0, true);
    this.kiste(4, -10, -49.5, 0.3);
    this.modul(new THREE.Vector3(13.5, -10, -54), -Math.PI / 2);

    // P3 (y -10)
    this.boden(-28, -18, -42, -60, -10, 1);
    this.gelaender(-28, -42, -18, -42, -10);
    this.gelaender(-18, -42, -18, -50, -10);
    this.gelaender(-18, -53.6, -18, -56, -10);
    this.gelaender(-28, -60, -18, -60, -10);
    this.kiste(-21, -10, -45, 0.2, true);
    this.vorrat(-26.5, -10, -58.5);
    this.modul(new THREE.Vector3(-26, -10, -48), Math.PI / 2);
    // Geschützturm auf P3 bewacht die Brücke
    const turm = new Geschuetzturm(this, new THREE.Vector3(-24, -10, -54.5), Math.PI / 2);
    turm.gruppeId = 'turm';
    this.feindHinzufuegen(turm);
  }

  // Aufzugsmodul: Seilwinde mit Funken, Reparatur am Terminal daneben
  modul(ort, drehung) {
    const M = this.M;
    const g = new THREE.Group();
    g.position.copy(ort);
    g.rotation.y = drehung;
    this.szene.add(g);
    const sockel = new THREE.Mesh(box(2.6, 1.0, 2.0, 0.08), M.container);
    sockel.position.y = 0.5;
    g.add(sockel);
    const spule = new THREE.Group();
    spule.position.set(0, 1.9, 0);
    g.add(spule);
    const trommel = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.8, 16), M.metallDunkel);
    trommel.rotation.z = Math.PI / 2;
    spule.add(trommel);
    for (const x of [-0.95, 0.95]) {
      const scheibe = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.12, 16), M.metall);
      scheibe.rotation.z = Math.PI / 2;
      scheibe.position.x = x;
      spule.add(scheibe);
    }
    for (const x of [-1.25, 1.25]) {
      const stuetze = new THREE.Mesh(box(0.25, 2.6, 0.6, 0.04), M.metall);
      stuetze.position.set(x, 1.3, 0);
      g.add(stuetze);
    }
    const lampenMat = M.rot.clone();
    const lampe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.25, 0.1), lampenMat);
    lampe.position.set(0, 0.7, 1.02);
    g.add(lampe);
    // Seile nach oben und unten
    for (const x of [-0.4, 0.4]) {
      const seil = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 60, 5), M.kabel);
      seil.position.set(x, 30, -0.6);
      g.add(seil);
    }
    const w = Math.abs(Math.cos(drehung)) > 0.5;
    const hb = w ? 1.4 : 1.1, ht = w ? 1.1 : 1.4;
    this.kollisionsBox(ort.x - hb, ort.y, ort.z - ht, ort.x + hb, ort.y + 2.8, ort.z + ht);
    this.trefferObjekte.push(sockel);
    const tOrt = ort.clone().add(new THREE.Vector3(Math.sin(drehung) * 2.0 + Math.cos(drehung) * 0.0, 0, Math.cos(drehung) * 2.0));
    const schirm = this.terminal(tOrt, drehung);
    const modul = { nr: this.module.length + 1, ort, spule, lampenMat, schirm, repariert: false, funkenOrt: ort.clone().add(new THREE.Vector3(0, 2, 0)) };
    this.module.push(modul);
    this.interaktionen.push({
      ort: this.vor(tOrt, drehung, 1.0),
      radius: 2.3,
      text: '[E] Aufzugsmodul reparieren',
      aktiv: () => !modul.repariert && this.lichtZiel === 1,
      ausloesen: () => this.modulReparieren(modul),
    });
  }

  // ================================================================ D: Transportplattform
  bauePlattform() {
    const M = this.M;
    const P = PLATT;
    const g = (this.plattform = new THREE.Group());
    this.szene.add(g);
    this.plattformY = -10;
    this.plattformBoxen = [];
    const mitteX = (P.x0 + P.x1) / 2, mitteZ = (P.z0 + P.z1) / 2;
    const breite = P.x1 - P.x0, tiefe = P.z0 - P.z1;
    const deckMat = M.deck.clone();
    deckMat.map = M.deck.map.clone();
    deckMat.map.needsUpdate = true;
    deckMat.map.repeat.set(2, 2);
    deckMat.normalMap = M.deck.normalMap.clone();
    deckMat.normalMap.repeat.set(2, 2);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(breite, 0.6, tiefe), deckMat);
    deck.position.set(mitteX, -0.3, mitteZ);
    deck.receiveShadow = true;
    deck.castShadow = true;
    g.add(deck);
    const rahmen = new THREE.Mesh(new THREE.BoxGeometry(breite + 0.4, 1.0, tiefe + 0.4), M.metallDunkel);
    rahmen.position.set(mitteX, -0.9, mitteZ);
    g.add(rahmen);
    const kante = new THREE.Mesh(new THREE.BoxGeometry(breite + 0.42, 0.25, tiefe + 0.42), M.warn);
    kante.position.set(mitteX, -0.55, mitteZ);
    g.add(kante);
    this.plattformBoxen.push(this.kollisionsBox(P.x0, -0.6, P.z1, P.x1, 0, P.z0));
    // Geländer (lokal zur Plattform)
    const rail = (x0, z0, x1, z1) => {
      const laenge = Math.hypot(x1 - x0, z1 - z0);
      const r = new THREE.Group();
      r.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
      r.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      for (const h of [1.1, 0.6]) {
        const rohr = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, laenge, 6), M.gelb);
        rohr.rotation.x = Math.PI / 2;
        rohr.position.y = h;
        r.add(rohr);
      }
      for (let i = 0; i <= Math.round(laenge / 2); i++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), M.gelbDunkel);
        p.position.set(0, 0.55, -laenge / 2 + (laenge * i) / Math.round(laenge / 2));
        r.add(p);
      }
      g.add(r);
      const kol = this.kollisionsBox(Math.min(x0, x1) - 0.12, 0, Math.min(z0, z1) - 0.12, Math.max(x0, x1) + 0.12, 1.1, Math.max(z0, z1) + 0.12);
      this.plattformBoxen.push(kol);
      return kol;
    };
    rail(P.x0, P.z1, P.x1, P.z1);
    rail(P.x0, P.z0, P.x1, P.z0);
    rail(P.x1, P.z0, P.x1, P.z1);
    rail(P.x0, -60, P.x0, P.z1);
    // Einstiegstor (offen solange angedockt)
    const torMesh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.1, 4), M.warn);
    torMesh.position.set(P.x0, 0.55, -58);
    torMesh.visible = false;
    g.add(torMesh);
    this.plattformTor = { mesh: torMesh, kollision: this.kollisionsBox(P.x0 - 0.12, 0, -60, P.x0 + 0.12, 1.1, -56) };
    this.plattformTor.kollision.aus = true;
    this.plattformBoxen.push(this.plattformTor.kollision);
    // Seilwinden (Ziele der Sprengdrohnen)
    this.winden = [];
    for (const [x, z] of [[-16.2, -66.2], [-7.8, -57.8]]) {
      const w = new THREE.Group();
      w.position.set(x, 0, z);
      g.add(w);
      const gehaeuse = new THREE.Mesh(box(1.8, 1.4, 1.8, 0.1), M.container);
      gehaeuse.position.y = 0.7;
      w.add(gehaeuse);
      const trommel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.5, 14), M.metallDunkel);
      trommel.rotation.z = Math.PI / 2;
      trommel.position.y = 1.75;
      w.add(trommel);
      const lampe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.06), M.tuerkis.clone());
      lampe.position.set(0, 1.0, 0.92);
      w.add(lampe);
      const seil = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 5), M.kabel);
      seil.position.y = 2;
      w.add(seil);
      this.plattformBoxen.push(this.kollisionsBox(x - 0.9, 0, z - 0.9, x + 0.9, 1.4, z + 0.9));
      this.trefferObjekte.push(gehaeuse);
      this.winden.push({ gruppe: w, seil, lampe, trommel });
    }
    // Deckung in der Mitte
    const deckung = new THREE.Mesh(box(2.4, 1.3, 1.4, 0.06), M.container);
    deckung.position.set(-12, 0.65, -63.5);
    g.add(deckung);
    this.plattformBoxen.push(this.kollisionsBox(-13.2, 0, -64.2, -10.8, 1.3, -62.8));
    this.trefferObjekte.push(deckung);
    const lampen = [[-17.6, -56.4], [-6.4, -56.4], [-17.6, -67.6], [-6.4, -67.6]];
    for (const [x, z] of lampen) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), M.notlicht);
      l.position.set(x, 1.3, z);
      g.add(l);
    }
    // Alle Plattform-Boxen relativ zur Ausgangshöhe merken
    for (const b of this.plattformBoxen) {
      b.basisMin = b.min.y;
      b.basisMax = b.max.y;
    }
    this.plattformAnzeige = { name: 'TRANSPORTPLATTFORM', leben: 100, lebenMax: 100, aktiv: true, zerstoert: false, offen: false, statusText: 'INTEGRITÄT DER SEILWINDEN' };
    this.plattformSetzen(-10);
  }

  plattformSetzen(y) {
    const dy = y - this.plattformY;
    this.plattformY = y;
    this.plattform.position.y = y;
    for (const b of this.plattformBoxen) {
      b.min.y = b.basisMin + y;
      b.max.y = b.basisMax + y;
    }
    // Seile reichen bis weit nach oben
    for (const w of this.winden) {
      const laenge = 45 - y;
      w.seil.scale.y = laenge;
      w.seil.position.y = 2 + laenge / 2;
    }
    if (this.plattformLicht) this.plattformLicht.position.y = y + 4;
    return dy;
  }

  imPlattformBereich(p) {
    return p.x > PLATT.x0 + 0.1 && p.x < PLATT.x1 - 0.1 && p.z < PLATT.z0 - 0.1 && p.z > PLATT.z1 + 0.1;
  }

  // ================================================================ E: Untere Station
  baueUntereStation() {
    const M = this.M;
    const y = UNTEN;
    this.boden(-30, 30, 4, -96, y, 2, M.deck);
    // Kreisförmige Markierungen am Boden (wie im Bild)
    for (const r of [9, 14, 19]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.12, r + 0.12, 64).rotateX(-Math.PI / 2), M.notlicht);
      ring.position.set(2, y + 0.02, -58);
      this.szene.add(ring);
    }
    // Rundes Stationsgebäude mit Tür (Bild 3)
    const sx = 12, sz = -64, sr = 6.5;
    this.station = { x: sx, z: sz, r: sr };
    const huelle = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr + 0.6, 6, 28), M.metall);
    huelle.position.set(sx, y + 3, sz);
    huelle.castShadow = true;
    this.szene.add(huelle);
    this.kameraObjekte.push(huelle);
    this.trefferObjekte.push(huelle);
    this.kreise.push({ x: sx, z: sz, r: sr + 0.3, oben: y + 6, aus: false });
    const dach = new THREE.Mesh(new THREE.CylinderGeometry(sr + 0.4, sr, 0.8, 28), M.metallDunkel);
    dach.position.set(sx, y + 6.4, sz);
    this.szene.add(dach);
    for (let i = 0; i < 14; i++) {
      const w = (i / 14) * Math.PI * 2;
      const rippe = new THREE.Mesh(box(0.5, 6.2, 0.9, 0.05), M.metallDunkel);
      rippe.position.set(sx + Math.cos(w) * (sr + 0.3), y + 3.1, sz + Math.sin(w) * (sr + 0.3));
      rippe.rotation.y = -w;
      this.szene.add(rippe);
      this.notlampe(sx + Math.cos(w) * (sr + 0.62), y + 5.4, sz + Math.sin(w) * (sr + 0.62), 0.2, 0.3, 0.2);
    }
    const gelaenderRing = new THREE.Mesh(new THREE.TorusGeometry(sr + 0.2, 0.05, 6, 40), M.gelb);
    gelaenderRing.rotation.x = Math.PI / 2;
    gelaenderRing.position.set(sx, y + 7.9, sz);
    this.szene.add(gelaenderRing);
    // Tür zur Station (Richtung -x)
    const tuerX = sx - sr - 0.05;
    const rahmen = new THREE.Mesh(box(1.0, 4.4, 4.0, 0.08), M.metallDunkel);
    rahmen.position.set(tuerX, y + 2.2, sz);
    this.szene.add(rahmen);
    const tuerGruppe = new THREE.Group();
    tuerGruppe.position.set(tuerX - 0.4, y, sz);
    this.szene.add(tuerGruppe);
    const blatt = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 2.8), M.container);
    blatt.position.y = 1.8;
    tuerGruppe.add(blatt);
    const tuerLicht = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 1.8), M.rot.clone());
    tuerLicht.position.y = 3.4;
    tuerGruppe.add(tuerLicht);
    const glut = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.4), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
    glut.position.set(tuerX - 0.2, y + 1.75, sz);
    glut.rotation.y = -Math.PI / 2;
    this.szene.add(glut);
    this.tuer = { gruppe: tuerGruppe, licht: tuerLicht, offen: 0, ziel: 0 };
    // Treppe/Rampe vor der Tür
    const rampe = new THREE.Mesh(box(3, 0.3, 5, 0.05), M.metall);
    rampe.position.set(tuerX - 1.6, y + 0.15, sz);
    this.szene.add(rampe);

    // Stahltürme – Kletterpunkte des Schachtjägers
    this.turmAnker = [];
    for (const [x, z] of [[-20, -32], [20, -30], [22, -86], [-22, -84]]) {
      const h = 18;
      for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
        const pfosten = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, 0.5), M.metall);
        pfosten.position.set(x + dx, y + h / 2, z + dz);
        pfosten.castShadow = true;
        this.szene.add(pfosten);
      }
      for (let yy = 2; yy < h; yy += 3) {
        for (const [dx, dz, r] of [[0, -1.6, 0], [0, 1.6, 0], [-1.6, 0, Math.PI / 2], [1.6, 0, Math.PI / 2]]) {
          const strebe = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.15, 0.15), M.metallDunkel);
          strebe.position.set(x + dx, y + yy, z + dz);
          strebe.rotation.set(0, r, 0.65);
          this.szene.add(strebe);
        }
        this.notlampe(x + 1.86, y + yy + 1.2, z, 0.1, 0.4, 0.3);
      }
      this.kollisionsBox(x - 1.9, y, z - 1.9, x + 1.9, y + h, z + 1.9);
      const kopf = new THREE.Mesh(new THREE.BoxGeometry(8, 0.6, 8), M.metallDunkel);
      kopf.position.set(x, y + h + 0.3, z);
      kopf.castShadow = true;
      this.szene.add(kopf);
      const warn = new THREE.Mesh(new THREE.BoxGeometry(8.05, 0.3, 8.05), M.warn);
      warn.position.set(x, y + h + 0.3, z);
      this.szene.add(warn);
      this.turmAnker.push(new THREE.Vector3(x, y + h + 0.6, z));
    }
    // Deckung und Versorgung
    this.kiste(-8, y, -36, 0.2, true);
    this.kiste(10, y, -40, -0.1, true);
    this.kiste(-4, y, -82, 0.4, true);
    this.kiste(14, y, -82, 0, true);
    this.kiste(-24, y, -60, Math.PI / 2, true);
    this.kiste(24, y, -58, Math.PI / 2, true);
    this.vorrat(-27, y, -44, 35);
    this.vorrat(27, y, -44, 35);
    this.vorrat(0, y, -92, 35);

    this.jaeger = new Schachtjaeger(this, this.turmAnker, { minX: -26, maxX: 26, minZ: -90, maxZ: -24, hoehe: y, meiden: [{ x: sx, z: sz, r: sr }, ...this.turmAnker.map((a) => ({ x: a.x, z: a.z, r: 2 }))] });
    this.feinde.push(this.jaeger);
    for (const m of this.jaeger.trefferMeshes) this.trefferObjekte.push(m);
  }

  // ================================================================ Versorgung
  vorrat(x, y, z, nachfuellen = 0) {
    if (z === undefined) {
      z = y;
      y = 0;
    }
    const g = new THREE.Group();
    g.position.set(x, y, z);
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

  feindeHinzu(liste, id) {
    for (const f of liste) {
      f.gruppeId = id;
      f.alarmiert = true;
      this.feindHinzufuegen(f);
    }
  }

  // ================================================================ Missionsablauf
  get auftrag() {
    switch (this.phase) {
      case 'dunkel': return 'Aktiviere die Notbeleuchtung in der Halle.';
      case 'bruecken': return 'Überquere die beschädigten Stahlbrücken.';
      case 'module': {
        const n = this.module.filter((m) => m.repariert).length;
        return `Repariere die Aufzugsmodule (${n}/3).`;
      }
      case 'einsteigen': return 'Betritt die Transportplattform.';
      case 'start': return 'Die Plattform setzt sich in Bewegung …';
      case 'fahrt': return `Verteidige die Transportplattform – Seilwinden ${Math.max(0, Math.round(this.integritaet))} %.`;
      case 'station': return 'Erreiche die untere Aufzugsstation.';
      case 'boss': return 'Besiege den Schachtjäger.';
      case 'tuer': return 'Betritt die untere Aufzugsstation.';
      case 'absturz': return 'Die Seilwinden sind gerissen!';
      default: return 'Untere Aufzugsstation erreicht.';
    }
  }

  nach(sekunden, fn) {
    this.timer.push({ t: sekunden, fn });
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten('hoehle');
    if (this.checkpoint === 'start') {
      this.funk('EINSATZLEITUNG', 'Hinter dem Tiefentor liegt der Schwarze Schacht – der Hauptaufzug der Anlage. Kein Strom, keine Beleuchtung. Die Notbeleuchtung lässt sich in der Halle zuschalten.', 8000);
      this.nach(8.5, () => this.funk('TAVEN RHYL', 'Dunkel, tief und voller Maschinen, die mich hassen. Langsam fühle ich mich hier zu Hause.'));
      this.nach(2, () => this.hinweis('Suche das rote Terminal an der linken Hallenwand – [E] Notbeleuchtung', 6000));
    } else {
      this.funk('EINSATZLEITUNG', 'Checkpoint geladen. Weiter, Rhyl.', 3000);
    }
  }

  checkpointAnwenden(cp) {
    if (cp === 'start') return;
    this.notlichtAn(true);
    for (const id of ['e1', 'e2']) this.ausgeloest.add(id);
    this.phase = 'module';
    this.spawn.set(2, 0, -28);
    for (const b of this.broeckel.slice(0, 2)) this.broeckelEntfernen(b);
    if (cp === 'module') return;
    for (const id of ['m1', 'e3', 'm2', 'e4', 'm3']) this.ausgeloest.add(id);
    for (const m of this.module) this.modulReparieren(m, true);
    for (const b of this.broeckel) this.broeckelEntfernen(b);
    for (const f of this.feinde) if (f.gruppeId === 'turm') f.strom = false;
    this.phase = 'einsteigen';
    this.spawn.set(-23, -10, -51);
    this.spawnGier = Math.PI / 2;
    if (cp === 'plattform') return;
    this.plattformSetzen(UNTEN + 0.4);
    this.phase = 'station';
    this.spawn.set(-12, UNTEN + 0.4, -60);
    this.spawnGier = Math.PI;
  }

  broeckelEntfernen(b) {
    b.zustand = 'weg';
    b.kollision.aus = true;
    b.mesh.visible = false;
    b.traeger.visible = false;
  }

  notlichtAn(sofort = false) {
    this.lichtZiel = 1;
    this.notlichtSchirm.color.set(0x1fb8b2);
    this.notlichtSchirm.emissive.set(0x22d8d2);
    if (sofort) {
      this.lichtStufe = 1;
      return;
    }
    this.phase = 'bruecken';
    spiele('generator');
    this.spiel.kamera.schuetteln(0.3);
    this.funk('EINSATZLEITUNG', 'Notbeleuchtung aktiv. Die Aufzugsmodule im Schacht sind beschädigt – ohne sie fährt die Transportplattform nicht nach unten.', 6500);
    this.nach(7, () => this.funk('TAVEN RHYL', 'Und das Licht hat natürlich die Nachbarn geweckt.'));
    this.nach(2, () => this.ausloesen('e1'));
  }

  modulReparieren(modul, still = false) {
    if (modul.repariert) return;
    modul.repariert = true;
    modul.lampenMat.color.set(0x1fb8b2);
    modul.lampenMat.emissive.set(0x22d8d2);
    modul.schirm.color.set(0x1fb8b2);
    modul.schirm.emissive.set(0x22d8d2);
    if (still) return;
    spiele('generator');
    const n = this.module.filter((m) => m.repariert).length;
    if (this.phase === 'bruecken') this.phase = 'module';
    if (n === 1) {
      this.funk('EINSATZLEITUNG', 'Erstes Aufzugsmodul läuft. Die anderen beiden liegen tiefer – die Treppe führt zur Wartungsebene.', 5500);
      this.nach(2, () => this.ausloesen('m1'));
    } else if (n === 2) {
      this.funk('TAVEN RHYL', 'Zwei von drei. Ich hätte Mechaniker werden sollen. Weniger Drohnen.', 4500);
      this.nach(2, () => this.ausloesen('m2'));
    } else {
      this.funk('EINSATZLEITUNG', 'Alle Module repariert! Die Transportplattform ist bereit. Steigen Sie ein – sie bringt Sie zur unteren Station.', 6500);
      this.nach(1.5, () => this.ausloesen('m3'));
      this.phase = 'einsteigen';
      this.spiel.checkpointErreicht?.('plattform');
      for (const f of this.feinde) if (f.gruppeId === 'turm' && !f.zerstoert) f.abschalten();
    }
  }

  fahrtStarten() {
    this.phase = 'start';
    this.plattformTor.kollision.aus = false;
    this.plattformTor.mesh.visible = true;
    this.integritaet = 100;
    this.boss = this.plattformAnzeige;
    this.plattformAnzeige.leben = 100;
    spiele('tor');
    spiele('kran');
    this.funk('EINSATZLEITUNG', 'Plattform startet. Achtung – Sprengdrohnen im Anflug! Sie zielen auf die Seilwinden. Schießen Sie sie ab, bevor sie einschlagen!', 7000);
    this.nach(2.5, () => {
      this.phase = 'fahrt';
      this.fahrtZeit = 0;
      this.hinweis('Rot blinkende Sprengdrohnen zuerst abschießen – sie fliegen auf die Seilwinden zu!', 7000);
    });
    // Angriffswellen während der Fahrt (Zeit in Sekunden ab Start)
    this.wellen = [
      { t: 4, f: () => this.sprengWelle(3) },
      { t: 15, f: () => { this.sprengWelle(2); this.drohnenWelle(2); } },
      { t: 29, f: () => { this.sprengWelle(2); this.spaeherAbseilen(); } },
      { t: 44, f: () => this.sprengWelle(4) },
      { t: 57, f: () => { this.sprengWelle(3); this.drohnenWelle(2); } },
    ];
  }

  sprengWelle(anzahl) {
    const liste = [];
    for (let i = 0; i < anzahl; i++) {
      const w = Math.random() * Math.PI * 2;
      const r = 18 + Math.random() * 6;
      const x = THREE.MathUtils.clamp(-12 + Math.cos(w) * r, -27, 27);
      const z = THREE.MathUtils.clamp(-62 + Math.sin(w) * r, -93, 0);
      const y = this.plattformY + (Math.random() < 0.5 ? -10 - Math.random() * 6 : 8 + Math.random() * 8);
      liste.push(new Sprengdrohne(this, new THREE.Vector3(x, y, z)));
    }
    this.feindeHinzu(liste, 'fahrt');
    spiele('warnung');
  }

  drohnenWelle(anzahl) {
    const liste = [];
    for (let i = 0; i < anzahl; i++) liste.push(this.drohne(-12 + (i ? 14 : -12), this.plattformY + 9, -62 + (i ? -14 : 10)));
    this.feindeHinzu(liste, 'fahrt');
  }

  spaeherAbseilen() {
    const liste = [this.spaeher(-9, -66, this.plattformY), this.spaeher(-15, -58.5, this.plattformY)];
    this.feindeHinzu(liste, 'fahrt');
    for (const s of liste) this.spiel.effekte.partikelAusstossen(s.gruppe.position.clone().setY(this.plattformY + 1), 20, { farbe: 0x9aa4ac, tempo: 4, leben: 0.6, groesse: 0.2 });
    spiele('boss_schritt');
    this.funk('TAVEN RHYL', 'Blinde Passagiere. Ohne Fahrkarte.', 3500);
  }

  // Ziel einer Sprengdrohne: die nächste intakte Seilwinde
  sprengZiel(drohne) {
    let best = null, d = Infinity;
    for (const w of this.winden) {
      const p = w.gruppe.getWorldPosition(new THREE.Vector3()).setY(this.plattformY + 1.2);
      const a = p.distanceTo(drohne.gruppe.position);
      if (a < d) {
        d = a;
        best = p;
      }
    }
    return best || this.spieler.position;
  }

  sprengdrohneDetoniert(drohne, ort) {
    if (this.phase !== 'fahrt' && this.phase !== 'start') return;
    if (Math.abs(ort.y - this.plattformY) > 4 || !this.imPlattformBereich(ort)) return;
    const schaden = 14 * this.spiel.schwierigkeit.schadenErhalten;
    this.integritaet -= schaden;
    this.plattformAnzeige.leben = Math.max(0, this.integritaet);
    this.spiel.kamera.schuetteln(0.6);
    spiele('explosion');
    for (const w of this.winden) w.lampe.material.emissiveIntensity = 6;
    if (this.integritaet <= 30 && !this.hinweiseGezeigt.has('kritisch')) {
      this.hinweiseGezeigt.add('kritisch');
      this.funk('EINSATZLEITUNG', 'Seilwinden kritisch! Noch ein paar Treffer und die Plattform stürzt ab!', 4500);
    }
    if (this.integritaet <= 0) this.absturz();
  }

  absturz() {
    if (this.phase === 'absturz') return;
    this.phase = 'absturz';
    this.absturzTempo = 0;
    spiele('boss_tod');
    this.funk('EINSATZLEITUNG', 'Die Seile reißen! Rhyl!', 3000);
    this.nach(1.6, () => this.spieler.schaden(9999, null, true));
  }

  ankunft() {
    this.phase = 'station';
    this.boss = this.jaeger;
    this.plattformTor.kollision.aus = true;
    this.plattformTor.mesh.visible = false;
    for (const f of this.feinde) if (!f.zerstoert && f.gruppeId === 'fahrt' && f instanceof Sprengdrohne) f.schaden(9999);
    spiele('boss_stampfen');
    this.spiel.kamera.schuetteln(0.5);
    this.spiel.checkpointErreicht?.('station');
    this.funk('EINSATZLEITUNG', 'Sie sind unten. Die Aufzugsstation liegt vor Ihnen – dahinter geht es weiter in die Tiefe.', 5500);
  }

  bossBeginn() {
    this.phase = 'boss';
    this.boss = this.jaeger;
    this.jaeger.aktivieren();
    this.funk('EINSATZLEITUNG', 'Über Ihnen! Ein Schachtjäger – Kletterroboter für Wartungsarbeiten, umprogrammiert. Er springt zwischen den Türmen!', 7000);
    this.nach(7.5, () => this.funk('TAVEN RHYL', 'Ein Roboter-Spinne. Natürlich. Warum auch nicht.', 4000));
    this.nach(4, () => this.hinweis('Rote Markierung: Landepunkt – ausweichen! Springen über Schockwellen · Nach der Landung: Antriebsmodule am Rücken angreifbar', 9000));
  }

  bossPhase2() {
    this.funk('EINSATZLEITUNG', 'Er ist beschädigt – aber jetzt springt er öfter!', 4500);
    this.nach(2, () => this.ausloesen('b2'));
  }

  bossBesiegt() {
    this.phase = 'tuer';
    for (const f of this.feinde) if (!f.zerstoert && f !== this.jaeger) f.schaden(9999);
    this.nach(2.5, () => {
      spiele('erfolg');
      this.funk('TAVEN RHYL', 'Die Spinne ist aus dem Netz.');
    });
    this.nach(4.5, () => {
      this.tuer.ziel = 1;
      this.tuer.licht.material.color.set(0x1fb8b2);
      this.tuer.licht.material.emissive.set(0x22d8d2);
      spiele('tor');
      this.funk('EINSATZLEITUNG', 'Die Station öffnet sich. Dahinter liegt der Weg in die vergessene Tiefe.', 5500);
    });
  }

  stationBetreten() {
    this.phase = 'sieg';
    this.spieler.siegen();
    spiele('erfolg');
    this.nach(1.5, () => this.funk('TAVEN RHYL', 'Unten angekommen. Und es geht trotzdem weiter runter.'));
    this.nach(6, () => this.spiel.levelGeschafft());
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

    // Begegnungen
    if (this.lichtZiel === 1) {
      if (p.z < -8 && p.y > -2) this.ausloesen('e2');
      if (p.y < -6 && p.x > 1 && p.z < -46) this.ausloesen('e3');
      if (p.y < -6 && p.x < -6 && p.z < -46 && p.z > -58) this.ausloesen('e4');
    }
    if (p.z < -4 && p.y > -2 && !this.hinweiseGezeigt.has('bruecke')) {
      this.hinweiseGezeigt.add('bruecke');
      this.hinweis('Beschädigte Brücke: Lücken überspringen (Umschalt + Leertaste) · Rostrote Segmente brechen weg – nicht stehen bleiben!', 7000);
    }

    switch (this.phase) {
      case 'bruecken':
        if (p.z < -24.5) {
          this.phase = 'module';
          this.spiel.checkpointErreicht?.('module');
          this.funk('EINSATZLEITUNG', 'Das ist das erste Aufzugsmodul. Reparieren Sie es am Terminal.', 4500);
        }
        break;
      case 'einsteigen':
        if (this.imPlattformBereich(p) && Math.abs(p.y - this.plattformY) < 0.6 && this.lebendeFeinde('m3') === 0) this.fahrtStarten();
        else if (this.imPlattformBereich(p) && !this.hinweiseGezeigt.has('m3warte')) {
          this.hinweiseGezeigt.add('m3warte');
          this.funk('TAVEN RHYL', 'Erst die Drohnen. Ich fahre nicht mit Gesellschaft.', 3500);
        }
        break;
      case 'fahrt': {
        this.fahrtZeit += dt;
        for (const w of this.wellen) {
          if (!w.erledigt && this.fahrtZeit >= w.t) {
            w.erledigt = true;
            w.f();
          }
        }
        break;
      }
      case 'station':
        if (Math.hypot(p.x - (this.station.x - this.station.r), p.z - this.station.z) < 16 && p.y < UNTEN + 2) this.bossBeginn();
        break;
      case 'tuer':
        if (this.tuer.offen > 0.9 && Math.hypot(p.x - (this.station.x - this.station.r - 1), p.z - this.station.z) < 2.6) this.stationBetreten();
        break;
    }

    // Plattform bewegen und alles mitnehmen, was darauf steht
    let ziel = this.plattformY;
    if (this.phase === 'fahrt') ziel = Math.max(UNTEN + 0.4, this.plattformY - dt * 1.1);
    if (this.phase === 'absturz') {
      this.absturzTempo += dt * 20;
      ziel = Math.max(-400, this.plattformY - dt * this.absturzTempo);
      if (ziel <= -400) this.plattform.visible = false;
    }
    if (ziel !== this.plattformY) {
      const alt = this.plattformY;
      const dy = this.plattformSetzen(ziel);
      if (this.imPlattformBereich(p) && Math.abs(p.y - alt) < 0.5) p.y += dy;
      for (const f of this.feinde) {
        if (f.zerstoert || !f.gruppe || f instanceof Aufklaerungsdrohne || f instanceof Sprengdrohne) continue;
        if (this.imPlattformBereich(f.gruppe.position) && Math.abs(f.gruppe.position.y - alt) < 0.8) f.gruppe.position.y += dy;
      }
      for (const w of this.winden) w.trommel.rotation.x += dt * 3;
      if (this.phase === 'fahrt' && Math.random() < dt * 2) this.spiel.kamera.schuetteln(0.05);
      if (this.phase === 'fahrt' && this.plattformY <= UNTEN + 0.41) this.ankunft();
    }

    // Notbeleuchtung hochfahren
    if (this.lichtStufe < this.lichtZiel) this.lichtStufe = Math.min(this.lichtZiel, this.lichtStufe + dt * 0.7);
    const l = this.lichtStufe;
    const flackern = l > 0 && l < 1 ? (Math.random() > 0.3 ? 1 : 0.2) : 1;
    this.M.notlicht.emissiveIntensity = (0.05 + l * 1.9) * flackern;
    this.hemi.intensity = 0.34 + l * 0.3;
    // Dunst sammelt sich unterhalb des Spielers und verliert sich in der Tiefe
    tiefenNebel(p.y - 14, p.y - 62, 0x123a58, 0.8);
    if (this.hoefe.pegel) this.hoefe.pegel.value = 0.3 + l * 0.7;
    this.sonne.intensity = 0.35 + l * 0.25;
    for (const r of this.raumLichter) r.intensity = r.userData.staerke * l * flackern;
    this.szene.fog.density = 0.016 - l * 0.004;

    // Tür der Station
    this.tuer.offen += (this.tuer.ziel - this.tuer.offen) * Math.min(1, dt * 1.2);
    this.tuer.gruppe.position.y = UNTEN + this.tuer.offen * 3.5;

    // Module drehen nach der Reparatur, sonst Funken
    for (const m of this.module) {
      if (m.repariert) m.spule.rotation.x += dt * 1.5;
      else if (Math.random() < dt * 6) {
        this.spiel.effekte.partikelAusstossen(m.funkenOrt, 6, { farbe: 0xffc060, tempo: 5, leben: 0.35, groesse: 0.07 });
        m.lampenMat.emissiveIntensity = Math.random() > 0.5 ? 2 : 0.2;
      }
    }
    for (const w of this.winden) w.lampe.material.emissiveIntensity += (1.4 - w.lampe.material.emissiveIntensity) * Math.min(1, dt * 3);

    this.broeckelAktualisieren(dt, spieler);
    this.vorraeteAktualisieren(dt, spieler);

    // Tropfendes Wasser und Staub im Licht
    if (Math.random() < dt * 8) {
      this.spiel.effekte.partikelAusstossen(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 18, 3 + Math.random() * 6, (Math.random() - 0.5) * 18)), 1, { farbe: 0x7aa8c8, tempo: 0.3, leben: 3, groesse: 0.1, schwerkraft: 0.3 });
    }
  }

  entsorgen() {
    umgebungStoppen();
  }
}

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spiele } from '../kern/audio.js';
import { warnstreifenTextur, kettenTextur } from './texturen.js';

// ---------------------------------------------------------------------------
// Endboss Level 4: FELSBRECHER
// Gewaltige Bergbaumaschine auf vier Kettenfüßen mit einem riesigen Greifarm.
// Ihre Angriffe zerschlagen die Bodenplatten der Arena.
//  - Phase 1: Faustschlag – der Greifarm kracht auf den Boden (Platte bricht)
//    und steckt fest. Dann öffnen sich die Abdeckungen an Schulter und
//    Ellbogen: die Energiekomponenten liegen frei.
//    Wischen – der Arm fegt flach über den Boden (springen oder rollen).
//    Felsregen – Schlag gegen die Kammerwand, Gestein fällt von der Decke.
//  - Phase 2: Der Arm ist tot. Er stampft (Schockwelle, zerbrechende Platten,
//    Steinschlag) und überhitzt danach: die Brustklappen öffnen sich und der
//    Energiekern ist verwundbar. Zusätzlich schleudert er Gesteinsbrocken.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.12) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const SCHWERKRAFT = new THREE.Vector3(0, -18, 0);
const OBERARM = 6.2;
const UNTERARM = 7.6; // Unterarm + Greifer
const SCHULTER = new THREE.Vector3(4.6, 8.2, 0.6);

export class Felsbrecher {
  constructor(level, ort, grenzen) {
    this.level = level;
    this.name = 'FELSBRECHER';
    this.grenzen = grenzen; // { x, z, r } – Bewegungsbereich (Mittelplatte)
    this.boden = ort.y;
    const f = level.spiel.schwierigkeit.feindLeben;
    this.zellen = [];
    this.lebenMax = 0;
    this.aktiv = false;
    this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = 0;
    this.phase2 = false;
    this.gier = Math.PI; // blickt zum Eingang (+z)
    this.zeit = 0;
    this.radius = 4.5;
    this.trefferMeshes = [];
    this.steine = [];
    this.schockwellen = [];
    this.ziel = new THREE.Vector3();
    this.letzteAktion = '';
    this.hinweise = new Set();
    // Armhaltung (Schulterhub, Ellbogen, Schwenk)
    this.arm = { hub: 0.2, ellbogen: -1.6, schwenk: 0 };
    this.armSoll = { hub: 0.2, ellbogen: -1.6, schwenk: 0 };
    this.armTempo = 3;

    this.m = {
      gelb: new THREE.MeshStandardMaterial({ color: 0xb8902c, roughness: 0.5, metalness: 0.45 }),
      gelbDunkel: new THREE.MeshStandardMaterial({ color: 0x7a6024, roughness: 0.6, metalness: 0.5 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.55, metalness: 0.75 }),
      stahl: new THREE.MeshStandardMaterial({ color: 0x6a6c6e, roughness: 0.4, metalness: 0.85 }),
      warn: new THREE.MeshStandardMaterial({ map: warnstreifenTextur(), roughness: 0.6 }),
      kette: new THREE.MeshStandardMaterial({ map: kettenTextur(), roughness: 0.85, metalness: 0.55 }),
      lampe: new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xffa040, emissiveIntensity: 0.2 }),
      ring: new THREE.MeshStandardMaterial({ color: 0xff9a30, emissive: 0xff7a10, emissiveIntensity: 0.4 }),
      zelle: new THREE.MeshStandardMaterial({ color: 0x40e0ff, emissive: 0x20c8ff, emissiveIntensity: 1.2 }),
      kern: new THREE.MeshStandardMaterial({ color: 0xffd060, emissive: 0xffa020, emissiveIntensity: 1.0 }),
    };
    this.m.warn.map.repeat.set(2, 1);
    this.m.kette.map.repeat.set(1, 3);

    this.wurzel = new THREE.Group();
    this.wurzel.position.copy(ort);
    this.wurzel.rotation.y = this.gier;
    level.szene.add(this.wurzel);
    this.bauen();
    for (const z of this.zellen) {
      z.max = (z.art === 'kern' ? 900 : 450) * f;
      z.leben = z.max;
      this.lebenMax += z.max;
    }
    this.leben = this.lebenMax;
    this.kernLicht = new THREE.PointLight(0xffa040, 0, 30, 1.5);
    this.kernLicht.position.set(0, 7, 4);
    this.wurzel.add(this.kernLicht);

    this.kreis = { x: ort.x, z: ort.z, r: 4.3, oben: 99, aus: false };
    level.kreise.push(this.kreis);

    this.steinGeo = new THREE.DodecahedronGeometry(1, 0);
    this.steinMat = new THREE.MeshStandardMaterial({ color: 0x5c5248, roughness: 0.9, flatShading: true });
    this.markerGeo = new THREE.RingGeometry(0.75, 1, 28).rotateX(-Math.PI / 2);
    // Warnfläche für das Wischen (Ringsektor)
    this.wischMarker = new THREE.Mesh(
      new THREE.RingGeometry(4.5, 14.5, 40, 1, 0, Math.PI * 0.9).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff3010, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    this.wischMarker.visible = false;
    level.szene.add(this.wischMarker);
    this.armSetzen();
  }

  teil(eltern, geo, mat, x = 0, y = 0, z = 0, treffbar = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    eltern.add(m);
    if (treffbar) {
      m.userData.ziel = this;
      this.trefferMeshes.push(m);
    }
    return m;
  }

  gelenk(eltern, x = 0, y = 0, z = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    eltern.add(g);
    return g;
  }

  // Energiekomponente mit Abdeckklappe (Scharnier an der Kante)
  zelleBauen(eltern, art, x, y, z, klappeRichtung) {
    const halter = this.gelenk(eltern, x, y, z);
    this.teil(halter, new THREE.CylinderGeometry(0.95, 1.05, 0.5, 16), this.m.dunkel, 0, -0.2, 0);
    const kern = this.teil(halter, new THREE.CylinderGeometry(0.62, 0.62, 0.9, 16), this.m.zelle, 0, 0.3, 0);
    for (let i = 0; i < 2; i++) this.teil(halter, new THREE.TorusGeometry(0.66, 0.06, 6, 20), this.m.stahl, 0, 0.15 + i * 0.35, 0, false).rotation.x = Math.PI / 2;
    const scharnier = this.gelenk(halter, 0, 0.85, -1.05 * klappeRichtung);
    const klappe = this.teil(scharnier, box(2.3, 0.3, 2.2, 0.08), this.m.gelb, 0, 0, 1.05 * klappeRichtung);
    this.teil(scharnier, new THREE.BoxGeometry(2.0, 0.06, 0.4), this.m.warn, 0, 0.17, 1.05 * klappeRichtung, false);
    const zelle = { art, halter, kern, scharnier, richtung: klappeRichtung, kaputt: false, meshes: [kern], auf: 0 };
    kern.userData.zelle = zelle;
    klappe.userData.klappe = true;
    this.zellen.push(zelle);
    return zelle;
  }

  bauen() {
    const m = this.m;
    const W = this.wurzel;
    // ---------------- Vier Kettenfüße
    this.fuesse = [];
    for (const [x, z] of [[-3.6, 3.2], [3.6, 3.2], [-3.6, -3.2], [3.6, -3.2]]) {
      const fuss = this.gelenk(W, x, 0, z);
      this.teil(fuss, box(2.2, 1.7, 3.8, 0.3), m.kette, 0, 0.85, 0);
      this.teil(fuss, box(2.4, 0.9, 3.0, 0.15), m.gelb, 0, 1.9, 0);
      this.teil(fuss, new THREE.BoxGeometry(2.42, 0.3, 2.4), m.warn, 0, 2.2, 0, false);
      // Bein zur Hüfte
      const bein = this.teil(fuss, box(1.1, 3.4, 1.1, 0.1), m.dunkel, -x * 0.12, 3.6, -z * 0.12);
      bein.rotation.z = x * 0.08;
      bein.rotation.x = -z * 0.08;
      this.teil(fuss, new THREE.CylinderGeometry(0.22, 0.22, 3.0, 8), m.stahl, -x * 0.04, 3.4, -z * 0.04 + 0.7, false);
      this.fuesse.push(fuss);
    }
    // ---------------- Hüfte mit leuchtendem Drehkranz (wie im Bild)
    this.teil(W, new THREE.CylinderGeometry(3.4, 3.8, 1.4, 28), m.dunkel, 0, 5.2, 0);
    this.ringMesh = this.teil(W, new THREE.TorusGeometry(3.55, 0.16, 8, 40), m.ring, 0, 5.3, 0, false);
    this.ringMesh.rotation.x = Math.PI / 2;
    // ---------------- Oberkörper
    const O = (this.oberkoerper = this.gelenk(W, 0, 5.9, 0));
    this.teil(O, box(7.6, 3.6, 6.0, 0.35), m.gelb, 0, 1.8, -0.4);
    this.teil(O, box(6.8, 1.2, 5.0, 0.2), m.dunkel, 0, 3.9, -0.6);
    this.teil(O, box(8.0, 0.6, 1.2, 0.1), m.gelbDunkel, 0, 0.3, 2.6);
    for (const s of [-1, 1]) {
      this.teil(O, new THREE.BoxGeometry(0.08, 0.5, 4.6), m.warn, s * 3.82, 1.0, -0.4, false);
      this.teil(O, new THREE.BoxGeometry(0.08, 0.25, 2.2), m.lampe, s * 3.82, 2.6, 0.4, false);
    }
    // Führerhaus mit Scheinwerfern
    const kabine = this.gelenk(O, -1.6, 4.5, 0.6);
    this.teil(kabine, box(3.4, 1.8, 2.8, 0.15), m.gelb, 0, 0.9, 0);
    this.teil(kabine, new THREE.BoxGeometry(2.8, 0.55, 0.05), m.lampe, 0, 1.1, 1.42, false);
    for (const x of [-1.2, -0.4, 0.4, 1.2]) this.teil(kabine, new THREE.BoxGeometry(0.5, 0.35, 0.25), m.lampe, x, 2.0, 1.2, false);
    // Abgasrohre
    for (const x of [1.6, 2.6]) this.teil(O, new THREE.CylinderGeometry(0.25, 0.3, 3, 10), m.dunkel, x, 5.6, -2.4, false);
    this.auspuff = [new THREE.Vector3(1.6, 7.2, -2.4), new THREE.Vector3(2.6, 7.2, -2.4)];
    // Energiekern in der Brust hinter zwei Schiebeklappen
    const brust = this.gelenk(O, 0, 1.8, 2.65);
    this.kernMesh = this.teil(brust, new THREE.CylinderGeometry(1.2, 1.2, 0.6, 20), m.kern, 0, 0, 0);
    this.kernMesh.rotation.x = Math.PI / 2;
    this.kernZelle = { art: 'kern', halter: brust, kern: this.kernMesh, kaputt: false, meshes: [this.kernMesh], auf: 0 };
    this.kernMesh.userData.zelle = this.kernZelle;
    this.zellen.push(this.kernZelle);
    this.brustKlappen = [];
    for (const s of [-1, 1]) {
      const k = this.teil(brust, box(1.5, 2.8, 0.4, 0.08), m.gelbDunkel, s * 0.75, 0, 0.35);
      this.teil(k, new THREE.BoxGeometry(0.2, 2.6, 0.05), m.warn, -s * 0.6, 0, 0.21, false);
      k.userData.seite = s;
      this.brustKlappen.push(k);
    }
    // Linker Hilfsarm mit Brechhammer (Deko, schwingt beim Stampfen)
    this.hilfsarm = this.gelenk(O, -4.1, 2.4, 1.0);
    this.teil(this.hilfsarm, box(1.2, 1.2, 3.2, 0.1), m.gelb, 0, 0, 1.4);
    this.teil(this.hilfsarm, new THREE.CylinderGeometry(0.4, 0.5, 2.6, 10), m.dunkel, 0, -0.9, 3.0);
    this.teil(this.hilfsarm, new THREE.ConeGeometry(0.4, 0.9, 10), m.stahl, 0, -2.6, 3.0).rotation.x = Math.PI;

    // ---------------- Großer Greifarm (rechts)
    // Gelenkkette: schwenk (y) → hub (x) → Oberarm → ellbogen (x) → Unterarm → Greifer
    this.schwenk = this.gelenk(W, SCHULTER.x, SCHULTER.y, SCHULTER.z);
    this.teil(this.schwenk, new THREE.SphereGeometry(1.5, 16, 12), m.dunkel, 0, 0, 0);
    this.hub = this.gelenk(this.schwenk);
    this.teil(this.hub, box(1.9, 1.9, OBERARM, 0.2), m.gelb, 0, 0, OBERARM / 2);
    this.teil(this.hub, new THREE.BoxGeometry(1.95, 0.4, OBERARM - 1.4), m.warn, 0, 0.8, OBERARM / 2, false);
    for (const s of [-1, 1]) this.teil(this.hub, new THREE.CylinderGeometry(0.2, 0.2, OBERARM - 1, 8), m.stahl, s * 1.1, -0.6, OBERARM / 2, false).rotation.x = Math.PI / 2;
    // Schulterzelle (oben auf dem Oberarm)
    this.zelleBauen(this.hub, 'schulter', 0, 1.15, 1.8, 1);
    this.ellbogen = this.gelenk(this.hub, 0, 0, OBERARM);
    this.teil(this.ellbogen, new THREE.CylinderGeometry(1.2, 1.2, 2.2, 16), m.dunkel, 0, 0, 0).rotation.z = Math.PI / 2;
    // Ellbogenzelle (außen am Gelenk)
    const ez = this.zelleBauen(this.ellbogen, 'ellbogen', 1.2, 0, 0, -1);
    ez.halter.rotation.z = -Math.PI / 2;
    this.teil(this.ellbogen, box(1.7, 1.7, 5.2, 0.2), m.gelb, 0, 0, 2.8);
    this.teil(this.ellbogen, new THREE.BoxGeometry(1.75, 0.35, 3.6), m.warn, 0, 0.75, 2.8, false);
    // Greifer (Handfläche + fünf Krallen)
    const greifer = (this.greifer = this.gelenk(this.ellbogen, 0, 0, 5.6));
    this.teil(greifer, box(3.0, 2.4, 1.8, 0.2), m.stahl, 0, 0, 0.6);
    this.krallen = [];
    for (let i = 0; i < 5; i++) {
      const w = (i / 5) * Math.PI * 2 + 0.3;
      const basis = this.gelenk(greifer, Math.cos(w) * 1.1, Math.sin(w) * 0.9, 1.4);
      basis.rotation.set(-Math.sin(w) * 0.5, Math.cos(w) * 0.5, 0);
      this.teil(basis, box(0.6, 0.6, 1.4, 0.08), m.gelb, 0, 0, 0.6);
      const spitze = this.gelenk(basis, 0, 0, 1.3);
      this.teil(spitze, box(0.5, 0.5, 1.0, 0.06), m.stahl, 0, 0, 0.45);
      this.teil(spitze, new THREE.ConeGeometry(0.28, 0.8, 6), m.dunkel, 0, 0, 1.2).rotation.x = Math.PI / 2;
      this.krallen.push({ basis, spitze, w });
    }
    this.wurzel.traverse((o) => o.isMesh && (o.castShadow = true));
  }

  mittelpunkt(ziel) {
    return this.oberkoerper.localToWorld(ziel.set(0, 1.8, 0));
  }

  // ------------------------------------------------------------- Zustände
  get offen() {
    return this.zellen.some((z) => !z.kaputt && this.zelleOffen(z));
  }

  zelleOffen(z) {
    if (z.art === 'kern') return this.zustand === 'ueberhitzt';
    return this.zustand === 'festgeklemmt';
  }

  get statusText() {
    if (this.zustand === 'festgeklemmt') return '◆ GREIFARM BLOCKIERT – ENERGIEKOMPONENTEN FREIGELEGT ◆';
    if (this.zustand === 'ueberhitzt') return '◆ ÜBERHITZT – ENERGIEKERN IN DER BRUST FREIGELEGT ◆';
    const rest = this.zellen.filter((z) => !z.kaputt).length;
    return `PANZERUNG AKTIV · ENERGIEKOMPONENTEN: ${rest}`;
  }

  aktivieren() {
    if (this.aktiv) return;
    this.aktiv = true;
    this.wechsel('erwachen');
    spiele('boss_erwachen');
    spiele('motor');
  }

  wechsel(z) {
    this.zustand = z;
    this.zustandZeit = 0;
    this.wischMarker.visible = false;
    if (this.marker) {
      this.level.szene.remove(this.marker);
      this.marker.material.dispose();
      this.marker = null;
    }
  }

  // ------------------------------------------------------------- Schaden
  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || this.zustand === 'tod' || this.zustand === 'erwachen') return null;
    let zelle = optionen.mesh?.userData.zelle || null;
    if (!zelle && optionen.flaeche && punkt) {
      for (const z of this.zellen) {
        if (!z.kaputt && this.zelleOffen(z) && z.kern.getWorldPosition(v1).distanceTo(punkt) < 3) zelle = z;
      }
    }
    let art;
    if (zelle && !zelle.kaputt && this.zelleOffen(zelle)) {
      art = 'schwach';
      const abzug = Math.min(zelle.leben, menge * (optionen.flaeche ? 0.8 : 1));
      zelle.leben -= abzug;
      this.leben -= abzug;
      zelle.blitz = 0.1;
      if (zelle.leben <= 0) this.zelleZerstoeren(zelle);
    } else {
      art = 'panzer';
      // Etwas Schaden geht an die nächste Komponente, aber nie unter 50 %
      const naechste = this.zellen.find((z) => !z.kaputt && (this.phase2 ? z.art === 'kern' : z.art !== 'kern'));
      if (naechste) {
        const abzug = Math.max(0, Math.min(menge * 0.06, naechste.leben - naechste.max * 0.5));
        naechste.leben -= abzug;
        this.leben -= abzug;
      }
      if (punkt && Math.random() < 0.5) this.level.spiel.effekte.partikelAusstossen(punkt, 4, { farbe: 0xdddddd, tempo: 5, leben: 0.25, groesse: 0.06 });
    }
    if (this.leben <= 0.5 && this.zustand !== 'tod') {
      this.leben = 0;
      this.sterben();
      return 'kill';
    }
    return art;
  }

  zelleZerstoeren(zelle) {
    zelle.kaputt = true;
    const ort = zelle.kern.getWorldPosition(new THREE.Vector3());
    const fx = this.level.spiel.effekte;
    fx.explosion(ort, 0x40c8ff, 1.8);
    fx.partikelAusstossen(ort, 40, { farbe: 0x9ae8ff, tempo: 9, leben: 0.7, groesse: 0.12 });
    this.level.spiel.kamera.schuetteln(0.8);
    spiele('explosion');
    zelle.kern.material = this.m.dunkel;
    this.level.trefferObjekte = this.level.trefferObjekte.filter((o) => o !== zelle.kern);
    const rest = this.zellen.filter((z) => !z.kaputt && z.art !== 'kern').length;
    this.level.bossKomponenteZerstoert?.(zelle.art, rest);
    if (zelle.art !== 'kern' && rest === 0) {
      this.phase2 = true;
      this.wechsel('armAus');
      spiele('boss_erwachen');
      this.level.bossPhase2?.();
    } else if (zelle.art !== 'kern' && this.zustand === 'festgeklemmt') {
      // Komponente zerstört: Arm reißt sich sofort los
      this.zustandZeit = Math.max(this.zustandZeit, this.klemmDauer() - 0.6);
    }
  }

  sterben() {
    this.wechsel('tod');
    spiele('boss_tod');
    for (const s of this.steine) {
      this.level.szene.remove(s.mesh, s.marker);
      s.marker.material.dispose();
    }
    this.steine = [];
  }

  klemmDauer() {
    return 3.8;
  }

  // ------------------------------------------------------------- Hilfen
  abstand(spieler) {
    return Math.hypot(spieler.position.x - this.wurzel.position.x, spieler.position.z - this.wurzel.position.z);
  }

  drehen(dt, tempo, zielX, zielZ) {
    const soll = Math.atan2(zielX - this.wurzel.position.x, zielZ - this.wurzel.position.z);
    let d = soll - this.gier;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.gier += klemme(d, -tempo * dt, tempo * dt);
    return d;
  }

  // Armhaltung, um mit der Greiferspitze einen Bodenpunkt zu treffen (2-Gelenk-IK)
  armZiel(punkt, hoehe = 0) {
    this.wurzel.updateMatrixWorld(true);
    const p = this.wurzel.worldToLocal(v1.copy(punkt));
    const dx = p.x - SCHULTER.x, dz = p.z - SCHULTER.z;
    const pose = this.ikEbene(Math.hypot(dx, dz), p.y + hoehe - SCHULTER.y);
    pose.schwenk = klemme(Math.atan2(dx, dz), -1.7, 1.7);
    return pose;
  }

  // Zwei-Gelenk-IK in der Armebene: horizontaler Abstand dh, Höhenunterschied dy
  ikEbene(dh, dy) {
    const c = klemme(Math.hypot(dh, dy), Math.abs(OBERARM - UNTERARM) + 0.2, OBERARM + UNTERARM - 0.2);
    const phi = Math.atan2(dy, dh);
    const a1 = Math.acos(klemme((OBERARM ** 2 + c ** 2 - UNTERARM ** 2) / (2 * OBERARM * c), -1, 1));
    const e = Math.acos(klemme((OBERARM ** 2 + UNTERARM ** 2 - c ** 2) / (2 * OBERARM * UNTERARM), -1, 1));
    return { hub: phi + a1, ellbogen: -(Math.PI - e) };
  }

  armSetzen() {
    this.schwenk.rotation.y = this.arm.schwenk;
    this.hub.rotation.x = -this.arm.hub;
    this.ellbogen.rotation.x = -this.arm.ellbogen;
  }

  // Weltpunkte entlang Unterarm und Greifer (für Treffer beim Wischen/Schlag)
  armPunkte() {
    return [
      this.ellbogen.localToWorld(new THREE.Vector3(0, 0, 2.5)),
      this.ellbogen.localToWorld(new THREE.Vector3(0, 0, 5)),
      this.greifer.localToWorld(new THREE.Vector3(0, 0, 2.2)),
    ];
  }

  greiferSpitze(ziel) {
    return this.greifer.localToWorld(ziel.set(0, 0, 2.4));
  }

  spielerTreffen(spieler, menge, quelle, stoss = 8) {
    if (spieler.tot) return;
    const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
    spieler.schaden(menge, quelle);
    if (!geschuetzt) {
      this.level.spiel.hud.schaden();
      const r = v2.set(spieler.position.x - quelle.x, 0, spieler.position.z - quelle.z).normalize();
      spieler.geschwindigkeit.x += r.x * stoss;
      spieler.geschwindigkeit.z += r.z * stoss;
      spieler.geschwindigkeit.y = 5;
    }
  }

  markerErzeugen(ort, radius, farbe = 0xff4020) {
    const marker = new THREE.Mesh(this.markerGeo, new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    marker.position.copy(ort).setY(this.boden + 0.06);
    marker.scale.setScalar(radius);
    this.level.szene.add(marker);
    return marker;
  }

  naechsteAktion(spieler) {
    const d = this.abstand(spieler);
    let wahl;
    if (!this.phase2) {
      if (d < 13.5 && Math.random() < 0.4) wahl = 'wischen';
      else if (d > 16) wahl = Math.random() < 0.5 ? 'felsregen' : 'schleudern';
      else wahl = 'faust';
      if (wahl === this.letzteAktion && wahl !== 'faust') wahl = d > 16 ? (wahl === 'felsregen' ? 'schleudern' : 'felsregen') : 'faust';
      // Wer dauerhaft auf Abstand bleibt, bekommt einen Hinweis
      this.fernAngriffe = d > 16 ? (this.fernAngriffe || 0) + 1 : 0;
      if (this.fernAngriffe >= 3 && !this.hinweise.has('naeher')) {
        this.hinweise.add('naeher');
        this.level.hinweis('Aus der Ferne ist er nicht zu knacken: Geh näher heran – nur nach einem Faustschlag liegen seine Energiekomponenten frei.', 7000);
      }
    } else {
      wahl = Math.random() < 0.6 ? 'stampfen' : 'schleudern';
      if (wahl === this.letzteAktion) wahl = wahl === 'stampfen' ? 'schleudern' : 'stampfen';
    }
    this.letzteAktion = wahl;
    this.wechsel(wahl);
    if (wahl === 'faust') spiele('boss_laden');
    if (wahl === 'schleudern') {
      this.wuerfe = 6;
      this.wurfTimer = 0.6;
    }
    if (wahl === 'wischen') {
      spiele('warnung');
      this.wischRichtung = Math.random() < 0.5 ? 1 : -1;
      if (!this.hinweise.has('wischen')) {
        this.hinweise.add('wischen');
        this.level.hinweis('Der Greifarm fegt über den Boden – SPRINGEN oder mit Q durchrollen!', 5000);
      }
    }
  }

  // ------------------------------------------------------------- Update
  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit;
    const fx = this.level.spiel.effekte;
    const kamera = this.level.spiel.kamera;
    let licht = 1;
    let ringGlut = 0.6;
    let tempo = 0;
    let duck = 0; // Oberkörper absenken
    this.armTempo = 3;
    const sp = spieler.position;
    const tf = this.phase2 ? 1.25 : 1;

    switch (this.zustand) {
      case 'ruhe':
        licht = 0.1;
        ringGlut = 0.1;
        duck = 0.6;
        Object.assign(this.armSoll, { hub: -0.3, ellbogen: -1.9, schwenk: 0.3 });
        break;
      case 'erwachen':
        licht = t < 1.5 ? (Math.random() > 0.5 ? 1 : 0.1) : 1;
        duck = Math.max(0, 0.6 - t * 0.3);
        Object.assign(this.armSoll, t < 1.5 ? { hub: -0.3, ellbogen: -1.9, schwenk: 0.3 } : { hub: 1.1, ellbogen: -0.6, schwenk: 0.2 });
        this.armTempo = 1.5;
        if (t > 1.6 && t - dt <= 1.6) {
          kamera.schuetteln(0.7);
          spiele('boss_stampfen');
        }
        if (Math.random() < dt * 20) for (const a of this.auspuff) fx.partikelAusstossen(this.oberkoerper.localToWorld(v1.copy(a)), 2, { farbe: 0x2a2826, tempo: 2.5, leben: 1.6, groesse: 0.8, schwerkraft: 3 });
        if (t > 3.5) this.wechsel('bereit');
        break;
      case 'bereit': {
        const d = this.drehen(dt, 0.7 * tf, sp.x, sp.z);
        const ab = this.abstand(spieler);
        if (ab > 14 && Math.abs(d) < 0.8) tempo = 1.6 * tf;
        if (this.phase2) Object.assign(this.armSoll, { hub: -0.9, ellbogen: -0.4, schwenk: 0.5 });
        else Object.assign(this.armSoll, { hub: 0.35, ellbogen: -1.5, schwenk: Math.sin(this.zeit * 0.8) * 0.15 });
        if (t > (this.phase2 ? 1.6 : 2.1)) this.naechsteAktion(spieler);
        break;
      }
      // ---------------- Faustschlag
      case 'faust': {
        const heben = 1.35;
        if (t < 0.85) {
          this.ziel.set(sp.x + spieler.geschwindigkeit.x * 0.35, this.boden, sp.z + spieler.geschwindigkeit.z * 0.35);
          const schulter = this.schwenk.getWorldPosition(v2);
          const ax = this.ziel.x - schulter.x, az = this.ziel.z - schulter.z;
          const reichweite = Math.hypot(ax, az);
          if (reichweite > 12.5) {
            this.ziel.x = schulter.x + (ax / reichweite) * 12.5;
            this.ziel.z = schulter.z + (az / reichweite) * 12.5;
          }
          this.drehen(dt, 1.1, this.ziel.x, this.ziel.z);
        }
        if (!this.marker) this.marker = this.markerErzeugen(this.ziel, 3.2);
        this.marker.position.set(this.ziel.x, this.boden + 0.06, this.ziel.z);
        this.marker.material.opacity = 0.35 + Math.abs(Math.sin(t * 12)) * 0.5;
        if (t < heben) {
          const z = this.armZiel(this.ziel, 0);
          Object.assign(this.armSoll, { hub: 1.35, ellbogen: -0.45, schwenk: z.schwenk });
          this.armTempo = 3.5;
        } else {
          Object.assign(this.armSoll, this.armZiel(this.ziel, 1.0));
          this.armTempo = 16;
          if (t - dt < heben + 0.22 && t >= heben + 0.22) this.einschlag(spieler, this.ziel, 40, 3.2);
          if (t > heben + 0.35) this.wechsel('festgeklemmt');
        }
        break;
      }
      case 'festgeklemmt': {
        const z = this.armZiel(this.ziel, 1.0 + Math.sin(this.zeit * 25) * 0.08);
        Object.assign(this.armSoll, z);
        this.armTempo = 10;
        if (Math.random() < dt * 18) fx.partikelAusstossen(this.greiferSpitze(v1).setY(this.boden + 0.4), 2, { farbe: 0xffb050, tempo: 6, leben: 0.35, groesse: 0.08 });
        if (!this.hinweise.has('klemme')) {
          this.hinweise.add('klemme');
          this.level.hinweis('Der Greifarm steckt fest! Die blauen Energiekomponenten an Schulter und Ellbogen zerstören!', 6000);
        }
        if (t > this.klemmDauer()) {
          spiele('boss_schritt');
          kamera.schuetteln(0.3);
          this.wechsel('bereit');
        }
        break;
      }
      // ---------------- Wischen
      case 'wischen': {
        const s = this.wischRichtung;
        const anlauf = 1.1;
        this.wischMarker.visible = true;
        const w = this.wurzel.position;
        this.wischMarker.position.set(w.x, this.boden + 0.05, w.z);
        // Sektor zeigt nach vorn (±0.45π um die Blickrichtung)
        this.wischMarker.rotation.y = this.gier - Math.PI / 2 - Math.PI * 0.45;
        if (t < anlauf) {
          this.drehen(dt, 0.9, sp.x, sp.z);
          this.wischMarker.material.opacity = 0.12 + Math.abs(Math.sin(t * 10)) * 0.2;
          Object.assign(this.armSoll, this.ikEbene(10.5, 1.0 - SCHULTER.y), { schwenk: -s * 1.6 });
          this.armTempo = 4;
        } else {
          this.wischMarker.material.opacity = 0.35;
          Object.assign(this.armSoll, this.ikEbene(10.5, 1.0 - SCHULTER.y), { schwenk: s * 1.6 });
          this.armTempo = 5.5;
          if (t - dt < anlauf) spiele('kran');
          if (!this.wischTreffer && t < anlauf + 0.8) {
            for (const p of this.armPunkte()) {
              if (Math.hypot(sp.x - p.x, sp.z - p.z) < 2.3 && sp.y < this.boden + 1.1) {
                this.wischTreffer = true;
                this.spielerTreffen(spieler, 26, this.wurzel.position, 11);
                kamera.schuetteln(0.6);
                break;
              }
            }
          }
          if (Math.random() < dt * 30) fx.partikelAusstossen(this.greiferSpitze(v1).setY(this.boden + 0.3), 2, { farbe: 0x7a6a58, tempo: 4, leben: 0.6, groesse: 0.3, schwerkraft: -6 });
          if (t > anlauf + 0.95) {
            this.wischTreffer = false;
            this.wechsel('bereit');
          }
        }
        break;
      }
      // ---------------- Felsregen (Schlag gegen die Kammer)
      case 'felsregen': {
        if (t < 1.0) {
          Object.assign(this.armSoll, { hub: 1.5, ellbogen: -0.2, schwenk: 0.2 });
          this.armTempo = 3;
        } else {
          Object.assign(this.armSoll, { hub: 0.6, ellbogen: -1.4, schwenk: 0.4 });
          this.armTempo = 12;
          if (t - dt < 1.15 && t >= 1.15) {
            kamera.schuetteln(0.9);
            spiele('boss_stampfen');
            spiele('steinschlag');
            this.felsregen(spieler, this.phase2 ? 9 : 7);
            this.level.funk('TAVEN RHYL', 'Die Decke kommt runter!', 2000);
          }
          if (t > 2.2) this.wechsel('bereit');
        }
        break;
      }
      // ---------------- Arm fällt aus (Übergang zu Phase 2)
      case 'armAus': {
        Object.assign(this.armSoll, { hub: -0.9, ellbogen: -0.4, schwenk: 0.5 });
        this.armTempo = 2;
        licht = Math.random() > 0.3 ? 1 : 0.2;
        if (Math.random() < dt * 15) fx.partikelAusstossen(this.ellbogen.getWorldPosition(v1), 3, { farbe: 0x9ae8ff, tempo: 6, leben: 0.4, groesse: 0.1 });
        if (t > 2.5) this.wechsel('bereit');
        break;
      }
      // ---------------- Stampfen (Phase 2)
      case 'stampfen': {
        const anlauf = 1.2 / tf;
        this.drehen(dt, 0.8, sp.x, sp.z);
        if (t < anlauf) {
          duck = -0.5 * (t / anlauf); // richtet sich auf
          this.hilfsarm.rotation.x = -0.9 * (t / anlauf);
          if (Math.random() < dt * 10) spiele('warnung');
        } else {
          duck = 0.4;
          this.hilfsarm.rotation.x = 0.3;
          if (t - dt < anlauf) {
            const ort = this.wurzel.position.clone().setY(this.boden);
            spiele('boss_stampfen');
            spiele('steinschlag');
            kamera.schuetteln(1.1);
            fx.partikelAusstossen(ort.clone().setY(this.boden + 0.4), 80, { farbe: 0x8a7a66, tempo: 12, leben: 1.0, groesse: 0.45, schwerkraft: -8 });
            this.schockwelleStarten(ort, 0xff9a40);
            this.felsregen(spieler, 5);
            // Platten nahe dem Spieler zerbrechen
            this.level.plattenBrechen?.(sp, 1);
          }
          if (t > anlauf + 0.6) this.wechsel('ueberhitzt');
        }
        break;
      }
      case 'ueberhitzt': {
        duck = 0.4 - Math.min(0.4, t * 0.2);
        ringGlut = 3 + Math.sin(this.zeit * 10);
        this.hilfsarm.rotation.x *= 1 - dt * 2;
        if (Math.random() < dt * 14) fx.partikelAusstossen(this.kernMesh.getWorldPosition(v1).add(v2.set(0, 1.2, 0)), 2, { farbe: 0xffa040, tempo: 3, leben: 0.7, groesse: 0.25, schwerkraft: 3 });
        if (!this.hinweise.has('kern')) {
          this.hinweise.add('kern');
          this.level.hinweis('Er überhitzt! Die Brustklappen sind offen – auf den glühenden Energiekern schießen!', 6000);
        }
        if (t > 4.0) this.wechsel('bereit');
        break;
      }
      // ---------------- Gesteinsbrocken schleudern (Phase 2)
      case 'schleudern': {
        this.drehen(dt, 1.0, sp.x, sp.z);
        this.hilfsarm.rotation.x = -0.6 + Math.sin(t * 9) * 0.6;
        this.wurfTimer -= dt;
        if (this.wuerfe > 0 && this.wurfTimer <= 0) {
          this.wurfTimer = 0.35;
          this.wuerfe--;
          this.steinWerfen(spieler, this.wuerfe % 3 === 0);
          spiele('boss_schuss');
        }
        if (this.wuerfe <= 0 && this.wurfTimer < -0.6) this.wechsel('bereit');
        break;
      }
      case 'tod': {
        licht = Math.random() > 0.4 ? Math.max(0, 1 - t / 3) : 0;
        ringGlut = Math.max(0, 3 - t);
        duck = Math.min(1.2, t * 0.4);
        Object.assign(this.armSoll, { hub: -1.0, ellbogen: -0.2, schwenk: 0.6 });
        this.armTempo = 1;
        if (Math.random() < dt * 7 && t < 3.6) {
          const o = this.oberkoerper.localToWorld(v1.set((Math.random() - 0.5) * 7, Math.random() * 4, (Math.random() - 0.5) * 6));
          fx.explosion(o.clone(), 0xff8a2a, 1.0);
          spiele('explosion');
          kamera.schuetteln(0.3);
        }
        this.oberkoerper.rotation.z = Math.min(0.12, t * 0.04);
        if (t > 4 && !this.zerstoert) {
          this.zerstoert = true;
          fx.explosion(this.oberkoerper.localToWorld(new THREE.Vector3(0, 2, 0)), 0xffa040, 3);
          kamera.schuetteln(1.2);
          spiele('explosion');
          this.level.bossBesiegt?.();
        }
        break;
      }
    }

    // Bewegung auf der Mittelplatte
    const w = this.wurzel.position;
    if (tempo > 0) {
      w.x += Math.sin(this.gier) * tempo * dt;
      w.z += Math.cos(this.gier) * tempo * dt;
      if (Math.floor(this.zeit * 1.6) !== Math.floor((this.zeit - dt) * 1.6)) {
        spiele('boss_schritt');
        kamera.schuetteln(0.12);
      }
    }
    const g = this.grenzen;
    const dx = w.x - g.x, dz = w.z - g.z;
    const r = Math.hypot(dx, dz);
    if (r > g.r) {
      w.x = g.x + (dx / r) * g.r;
      w.z = g.z + (dz / r) * g.r;
    }
    this.wurzel.rotation.y = this.gier;
    this.kreis.x = w.x;
    this.kreis.z = w.z;
    this.kreis.aus = this.zerstoert;
    this.oberkoerper.position.y = 5.9 - duck;
    this.schwenk.position.y = SCHULTER.y - duck;

    // Arm nachführen
    const k = Math.min(1, dt * this.armTempo);
    for (const s of ['hub', 'ellbogen', 'schwenk']) this.arm[s] += (this.armSoll[s] - this.arm[s]) * k;
    this.armSetzen();
    const greift = this.zustand === 'faust' || this.zustand === 'festgeklemmt';
    for (const kr of this.krallen) {
      const soll = greift ? 0.15 : 0.55 + Math.sin(this.zeit * 2 + kr.w) * 0.05;
      kr.spitze.rotation.x += ((-soll) - kr.spitze.rotation.x) * Math.min(1, dt * 6);
    }

    // Abdeckungen der Energiekomponenten
    for (const z of this.zellen) {
      const auf = !z.kaputt && this.zelleOffen(z) ? 1 : 0;
      z.auf += (auf - z.auf) * Math.min(1, dt * 6);
      z.blitz = Math.max(0, (z.blitz || 0) - dt);
      if (z.art === 'kern') {
        for (const kl of this.brustKlappen) kl.position.x = kl.userData.seite * (0.75 + z.auf * 1.5);
      } else z.scharnier.rotation.x = -z.richtung * z.auf * 1.9;
    }
    const zellenOffen = this.zellen.some((z) => z.art !== 'kern' && !z.kaputt && z.auf > 0.5);
    this.m.zelle.emissiveIntensity = (zellenOffen ? 3 + Math.sin(this.zeit * 10) * 1.2 : 1.2) + (this.zellen.some((z) => z.blitz > 0 && z.art !== 'kern') ? 6 : 0);
    this.m.kern.emissiveIntensity = (this.kernZelle.auf > 0.5 ? 4 + Math.sin(this.zeit * 9) * 1.5 : 1) + (this.kernZelle.blitz > 0 ? 6 : 0);
    this.m.lampe.emissiveIntensity = 1.8 * licht;
    this.m.ring.emissiveIntensity += (ringGlut - this.m.ring.emissiveIntensity) * Math.min(1, dt * 4);
    this.kernLicht.intensity = this.aktiv ? (12 + this.kernZelle.auf * 30) * Math.max(0.1, licht) : 0;

    this.steineAktualisieren(dt, spieler);
    this.schockwellenAktualisieren(dt, spieler);
  }

  // ------------------------------------------------------------- Angriffe
  einschlag(spieler, ort, menge, radius) {
    const fx = this.level.spiel.effekte;
    spiele('boss_stampfen');
    spiele('steinschlag');
    this.level.spiel.kamera.schuetteln(1.0);
    fx.partikelAusstossen(ort.clone().setY(this.boden + 0.4), 70, { farbe: 0x8a7a66, tempo: 10, leben: 1.0, groesse: 0.4, schwerkraft: -8 });
    fx.explosion(ort.clone().setY(this.boden + 0.5), 0xff9a40, 0.9);
    const sp = spieler.position;
    if (Math.hypot(sp.x - ort.x, sp.z - ort.z) < radius && sp.y < this.boden + 2.5) this.spielerTreffen(spieler, menge, ort, 10);
    this.schockwelleStarten(ort, 0xff9a40);
    this.level.plattenBrechen?.(ort, 0);
    this.felsregen(spieler, 2);
  }

  schockwelleStarten(ort, farbe) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.14, 6, 56),
      new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.copy(ort).setY(this.boden + 0.08);
    this.level.szene.add(mesh);
    this.schockwellen.push({ mesh, radius: 1, getroffen: false });
  }

  felsregen(spieler, anzahl) {
    for (let i = 0; i < anzahl; i++) {
      const ziel = spieler.position.clone();
      if (i > 0) {
        const w = Math.random() * Math.PI * 2;
        const r = 2.5 + Math.random() * 9;
        ziel.x += Math.cos(w) * r;
        ziel.z += Math.sin(w) * r;
      }
      ziel.y = this.boden;
      const start = ziel.clone().setY(this.boden + 26 + i * 2.5);
      const mesh = new THREE.Mesh(this.steinGeo, this.steinMat);
      mesh.scale.setScalar(0.8 + Math.random() * 0.5);
      mesh.position.copy(start);
      mesh.castShadow = true;
      this.level.szene.add(mesh);
      this.steine.push({ mesh, v: new THREE.Vector3(0, -5, 0), ziel, marker: this.markerErzeugen(ziel, 2.2), radius: 2.2, schaden: 20, drall: new THREE.Vector3(2, 1, 3) });
    }
  }

  steinWerfen(spieler, gezielt) {
    const start = this.hilfsarm.localToWorld(new THREE.Vector3(0, -2, 3.2));
    const ziel = spieler.position.clone();
    if (gezielt) ziel.addScaledVector(spieler.geschwindigkeit, 0.9);
    else {
      const w = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 5;
      ziel.x += Math.cos(w) * r;
      ziel.z += Math.sin(w) * r;
    }
    ziel.y = this.boden;
    const flugzeit = 1.3 + Math.random() * 0.3;
    const v = ziel.clone().sub(start).addScaledVector(SCHWERKRAFT, -0.5 * flugzeit * flugzeit).divideScalar(flugzeit);
    const mesh = new THREE.Mesh(this.steinGeo, this.steinMat);
    mesh.scale.setScalar(0.6 + Math.random() * 0.3);
    mesh.position.copy(start);
    mesh.castShadow = true;
    this.level.szene.add(mesh);
    this.steine.push({ mesh, v, ziel, marker: this.markerErzeugen(ziel, 1.9), radius: 1.9, schaden: 16, drall: new THREE.Vector3(Math.random(), Math.random(), Math.random()).multiplyScalar(6) });
  }

  steineAktualisieren(dt, spieler) {
    const fx = this.level.spiel.effekte;
    for (let i = this.steine.length - 1; i >= 0; i--) {
      const s = this.steine[i];
      s.v.addScaledVector(SCHWERKRAFT, dt);
      s.mesh.position.addScaledVector(s.v, dt);
      s.mesh.rotation.x += s.drall.x * dt;
      s.mesh.rotation.y += s.drall.y * dt;
      const rest = Math.max(0, s.mesh.position.y - s.ziel.y);
      s.marker.material.opacity = 0.35 + 0.5 * Math.abs(Math.sin(this.zeit * 10)) * (rest < 8 ? 1 : 0.5);
      if (s.mesh.position.y <= s.ziel.y + 0.3) {
        const p = s.ziel;
        fx.partikelAusstossen(p.clone().setY(p.y + 0.3), 22, { farbe: 0x7a6a58, tempo: 6, leben: 0.7, groesse: 0.3, schwerkraft: -9 });
        spiele('steinschlag');
        const d = Math.hypot(spieler.position.x - p.x, spieler.position.z - p.z);
        if (d < s.radius && spieler.position.y < p.y + 2) this.spielerTreffen(spieler, s.schaden, p, 4);
        if (d < 10) this.level.spiel.kamera.schuetteln(0.15);
        this.level.szene.remove(s.mesh, s.marker);
        s.marker.material.dispose();
        this.steine.splice(i, 1);
      }
    }
  }

  schockwellenAktualisieren(dt, spieler) {
    for (let i = this.schockwellen.length - 1; i >= 0; i--) {
      const s = this.schockwellen[i];
      s.radius += dt * 13;
      s.mesh.scale.set(s.radius, s.radius, 1 + s.radius * 0.3);
      s.mesh.material.opacity = Math.max(0, 1 - s.radius / 18);
      const d = Math.hypot(spieler.position.x - s.mesh.position.x, spieler.position.z - s.mesh.position.z);
      if (!s.getroffen && Math.abs(d - s.radius) < 0.8 && spieler.position.y < this.boden + 0.5) {
        s.getroffen = true;
        this.spielerTreffen(spieler, 16, s.mesh.position, 5);
      }
      if (s.radius > 18) {
        this.level.szene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        this.schockwellen.splice(i, 1);
      }
    }
  }
}

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spiele } from '../kern/audio.js';
import { warnstreifenTextur, kettenTextur } from './texturen.js';

// ---------------------------------------------------------------------------
// Endboss Level 2: GRABENKOLOSS
// Umgebaute Abbaumaschine auf Raupenketten mit Schaufelrad-Ausleger und zwei
// rotierenden Bohrmodulen. Die Panzerung schluckt fast alles.
//  - Phase 1: Die beiden Bohrmodule an der Front sind die Schwachstellen.
//    Nach einer Bodenerschütterung steckt das Schaufelrad fest – dann nehmen
//    die Module doppelten Schaden.
//  - Phase 2: Sind beide Module zerstört, sprengt er die Reaktorabdeckung auf
//    und wird schneller. Jetzt ist der glühende Reaktor am Heck verwundbar.
// Angriffe:
//  - Aufwirbeln: Schaufelrad gräbt sich ein und schleudert Gesteinsbrocken
//  - Erschüttern: Ausleger kracht auf den Boden → Schockwelle + Steinschlag
//  - Rammen: Anlauf mit Warnstreifen, dann frontaler Vorstoß
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.1) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const SCHWERKRAFT = new THREE.Vector3(0, -18, 0);

export class Grabenkoloss {
  constructor(level, ort, grenzen, gier = 0) {
    this.level = level;
    this.name = 'GRABENKOLOSS';
    this.grenzen = grenzen; // { minX, maxX, minZ, maxZ }
    const faktor = level.spiel.schwierigkeit.feindLeben;
    this.modulMax = 420 * faktor;
    this.kernMax = 1000 * faktor;
    this.lebenMax = this.modulMax * 2 + this.kernMax;
    this.leben = this.lebenMax;
    this.radius = 5.6;
    this.aktiv = false;
    this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = 0;
    this.letzteAktion = '';
    this.phase2 = false;
    this.reaktorOffen = false;
    this.gier = gier;
    this.tempo = 0;
    this.drehTempo = 0;
    this.radDrehung = 0.4;
    this.zeit = 0;
    this.trefferMeshes = [];
    this.steine = [];
    this.schockwellen = [];
    this.wurfTimer = 0;
    this.wuerfe = 0;
    this.rammTreffer = false;
    this.ersterFesthinweis = false;

    this.m = {
      panzer: new THREE.MeshStandardMaterial({ color: 0x5d5a52, roughness: 0.6, metalness: 0.65 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x2a2b2c, roughness: 0.6, metalness: 0.7 }),
      gelb: new THREE.MeshStandardMaterial({ color: 0x8c6c2c, roughness: 0.55, metalness: 0.5 }),
      warn: new THREE.MeshStandardMaterial({ map: warnstreifenTextur(), roughness: 0.6 }),
      kette: new THREE.MeshStandardMaterial({ map: kettenTextur(), roughness: 0.8, metalness: 0.6 }),
      fenster: new THREE.MeshStandardMaterial({ color: 0xffb050, emissive: 0xff9a30, emissiveIntensity: 0.2 }),
      glut: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff8a20, emissiveIntensity: 0.3 }),
      modul: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff7a10, emissiveIntensity: 0.6 }),
      kern: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff8a20, emissiveIntensity: 0.4 }),
      scheinwerfer: new THREE.MeshBasicMaterial({ color: 0x333333 }),
    };
    this.m.warn.map.repeat.set(3, 1);
    this.m.kette.map.repeat.set(1, 5);
    this.ketteL = this.m.kette;
    this.ketteR = this.m.kette.clone();
    this.ketteR.map = this.m.kette.map.clone();
    this.ketteR.map.needsUpdate = true;

    this.wurzel = new THREE.Group();
    this.wurzel.position.copy(ort);
    this.wurzel.rotation.y = gier;
    this.wurzel.scale.setScalar(1.25); // ca. 14 m hoch mit erhobenem Ausleger
    level.szene.add(this.wurzel);
    this.bauen();
    // Arbeitsscheinwerfer: feste Lichtquelle (Anzahl der Lichter bleibt konstant)
    this.arbeitslicht = new THREE.PointLight(0xffc080, 40, 34, 1.4);
    this.arbeitslicht.position.set(0, 9, 7);
    this.wurzel.add(this.arbeitslicht);

    // Zwei Kollisionskreise entlang des Rumpfs
    this.kreise = [
      { x: 0, z: 0, r: 5.3, oben: 99, aus: false, versatz: 3.2 },
      { x: 0, z: 0, r: 5.3, oben: 99, aus: false, versatz: -3.5 },
    ];
    for (const k of this.kreise) level.kreise.push(k);
    this.kreiseAktualisieren();

    // Warnstreifen für den Rammstoß
    this.rammMarker = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 30),
      new THREE.MeshBasicMaterial({ color: 0xff3010, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.rammMarker.rotation.x = -Math.PI / 2;
    this.rammMarker.visible = false;
    level.szene.add(this.rammMarker);

    this.steinGeo = new THREE.DodecahedronGeometry(1, 0);
    this.steinMat = new THREE.MeshStandardMaterial({ color: 0x5a4c3c, roughness: 0.9, flatShading: true, emissive: 0x401800, emissiveIntensity: 0.4 });
    this.markerGeo = new THREE.RingGeometry(0.75, 1, 28).rotateX(-Math.PI / 2);
  }

  teil(eltern, geo, mat, x = 0, y = 0, z = 0, treffbar = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    eltern.add(m);
    if (treffbar) {
      m.userData.ziel = this;
      this.trefferMeshes.push(m);
    }
    return m;
  }

  gelenk(eltern, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    eltern.add(g);
    return g;
  }

  bauen() {
    const m = this.m;
    const W = this.wurzel;

    // ---------------- Raupenfahrwerk
    for (const s of [-1, 1]) {
      const kette = s > 0 ? this.ketteL : this.ketteR;
      const k = this.gelenk(W, s * 3.4, 0, 0);
      this.teil(k, new THREE.BoxGeometry(2.1, 2.3, 8.6), kette, 0, 1.15, 0);
      for (const z of [-4.3, 4.3]) {
        const rad = this.teil(k, new THREE.CylinderGeometry(1.15, 1.15, 2.1, 18), kette, 0, 1.15, z);
        rad.rotation.z = Math.PI / 2;
      }
      this.teil(k, box(0.3, 1.5, 9.4, 0.08), m.panzer, s * 1.15, 1.4, 0);
      this.teil(k, new THREE.BoxGeometry(0.32, 0.35, 9.0), m.warn, s * 1.17, 2.0, 0, false);
      for (const z of [-3, -1, 1, 3]) this.teil(k, new THREE.CylinderGeometry(0.35, 0.35, 0.36, 12), m.dunkel, s * 1.2, 1.1, z, false).rotation.z = Math.PI / 2;
    }
    this.teil(W, box(4.8, 1.4, 7.2), m.dunkel, 0, 1.8, 0);
    this.teil(W, new THREE.CylinderGeometry(2.7, 2.9, 0.7, 24), m.panzer, 0, 2.75, 0);

    // ---------------- Oberbau (dreht sich mit, wird beim Stoß geschüttelt)
    const O = (this.oberbau = this.gelenk(W, 0, 3.1, 0));
    this.teil(O, box(6.6, 3.2, 8.6, 0.2), m.panzer, 0, 1.6, -0.9);
    this.teil(O, box(6.0, 1.4, 2.0, 0.15), m.dunkel, 0, 0.8, 3.9);
    // Schräge Frontpanzerung
    const front = this.teil(O, box(6.2, 0.5, 3.2, 0.1), m.gelb, 0, 2.7, 3.2);
    front.rotation.x = 0.55;
    // Seitliche Fensterbänder und Warnstreifen
    for (const s of [-1, 1]) {
      this.teil(O, new THREE.BoxGeometry(0.05, 0.25, 6.0), m.fenster, s * 3.32, 2.4, -0.9, false);
      this.teil(O, new THREE.BoxGeometry(0.06, 0.4, 7.6), m.warn, s * 3.33, 0.35, -0.9, false);
      for (const z of [-4.2, -2.6, -1.0, 0.6, 2.2]) this.teil(O, box(0.4, 2.6, 0.35, 0.05), m.dunkel, s * 3.35, 1.6, z, false);
    }
    // Führerhaus mit beleuchteten Fenstern (wie im Bild)
    const kabine = this.gelenk(O, -1.7, 3.2, 0.9);
    this.teil(kabine, box(3.2, 2.2, 2.8, 0.12), m.panzer, 0, 1.1, 0);
    this.teil(kabine, new THREE.BoxGeometry(2.8, 0.7, 0.05), m.fenster, 0, 1.4, 1.42, false);
    this.teil(kabine, new THREE.BoxGeometry(0.05, 0.7, 2.2), m.fenster, -1.62, 1.4, 0, false);
    this.teil(kabine, box(3.6, 0.25, 3.2, 0.05), m.dunkel, 0, 2.3, 0);
    this.teil(kabine, box(3.4, 0.12, 0.12, 0.03), m.gelb, 0, 0.1, 1.5, false);
    for (const x of [-1.3, 1.3]) this.teil(kabine, new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), m.dunkel, x, 3.0, -0.6, false);
    // Scheinwerfer auf dem Dach
    this.scheinwerfer = [];
    for (const x of [-1.0, -0.35, 0.35, 1.0]) {
      const sw = this.teil(kabine, new THREE.BoxGeometry(0.45, 0.35, 0.2), m.fenster, x, 2.65, 1.3, false);
      this.scheinwerfer.push(sw);
    }
    // Abgasrohre
    for (const x of [1.6, 2.4]) this.teil(O, new THREE.CylinderGeometry(0.22, 0.26, 2.6, 10), m.dunkel, x, 4.2, -2.4, false);
    this.auspuff = [new THREE.Vector3(1.6, 5.6, -2.4), new THREE.Vector3(2.4, 5.6, -2.4)];

    // Reaktor am Heck (Schwachstelle in Phase 2)
    const R = (this.reaktorGruppe = this.gelenk(O, 0, 3.2, -3.6));
    this.teil(R, new THREE.CylinderGeometry(1.5, 1.6, 0.5, 20), m.dunkel, 0, 0.2, 0);
    this.kern = this.teil(R, new THREE.CylinderGeometry(1.0, 1.0, 1.4, 20), m.kern, 0, 0.9, 0);
    this.kern.userData.reaktor = true;
    for (let i = 0; i < 4; i++) this.teil(R, new THREE.TorusGeometry(1.03, 0.05, 6, 24), m.dunkel, 0, 0.4 + i * 0.32, 0, false).rotation.x = Math.PI / 2;
    this.klappen = [];
    for (const s of [-1, 1]) {
      const scharnier = this.gelenk(R, s * 1.55, 1.7, 0);
      const k = this.teil(scharnier, box(1.6, 0.35, 3.2, 0.08), m.panzer, -s * 0.8, 0, 0);
      this.teil(scharnier, new THREE.BoxGeometry(1.4, 0.06, 0.5), m.warn, -s * 0.8, 0.2, 0, false);
      k.userData.reaktorKlappe = true;
      scharnier.userData.seite = s;
      this.klappen.push(scharnier);
    }
    // Seitenwände um den Reaktor (schützen von der Seite)
    for (const s of [-1, 1]) this.teil(R, box(0.3, 1.5, 3.2, 0.05), m.panzer, s * 1.55, 0.9, 0);

    // ---------------- Ausleger mit Schaufelrad
    const A = (this.ausleger = this.gelenk(O, 2.4, 2.8, 3.4));
    this.teil(A, box(1.7, 1.4, 7.4, 0.12), m.gelb, 0, 0, 3.6);
    this.teil(A, box(1.9, 0.3, 7.0, 0.05), m.dunkel, 0, 0.85, 3.4);
    for (const z of [1.2, 3.2, 5.2]) this.teil(A, new THREE.BoxGeometry(1.75, 0.35, 0.18), m.warn, 0, 0, z, false);
    // Hydraulikzylinder
    for (const s of [-1, 1]) this.teil(A, new THREE.CylinderGeometry(0.16, 0.16, 4.2, 8), m.dunkel, s * 0.95, -0.7, 2.0, false).rotation.x = Math.PI / 2 - 0.25;
    const radNabe = this.gelenk(A, 0, 0, 7.6);
    this.rad = this.gelenk(radNabe, 0, 0, 0);
    const scheibe = this.teil(this.rad, new THREE.CylinderGeometry(2.6, 2.6, 1.4, 24), m.panzer, 0, 0, 0);
    scheibe.rotation.x = Math.PI / 2;
    const nabe = this.teil(this.rad, new THREE.CylinderGeometry(0.9, 1.1, 2.0, 16), m.dunkel, 0, 0, 0.2);
    nabe.rotation.x = Math.PI / 2;
    // Speichen auf der Stirnseite (Schaufelrad blickt nach vorn)
    for (let i = 0; i < 6; i++) {
      const speiche = this.teil(this.rad, new THREE.BoxGeometry(0.35, 4.6, 0.3), m.gelbDunkel || m.gelb, 0, 0, 0.78, false);
      speiche.rotation.z = (i / 6) * Math.PI;
    }
    this.teil(this.rad, new THREE.CylinderGeometry(0.55, 0.55, 0.3, 12), m.glut, 0, 0, 1.25, false).rotation.x = Math.PI / 2;
    for (let i = 0; i < 12; i++) {
      const w = (i / 12) * Math.PI * 2;
      const halter = this.gelenk(this.rad, Math.cos(w) * 2.9, Math.sin(w) * 2.9, 0);
      halter.rotation.z = w - Math.PI / 2;
      this.teil(halter, new THREE.BoxGeometry(1.1, 0.4, 0.05), m.glut, 0, 0.05, 0.62, false);
      this.teil(halter, box(1.8, 0.9, 1.2, 0.1), m.panzer, 0, 0, 0);
      this.teil(halter, new THREE.BoxGeometry(1.5, 0.12, 0.5), m.glut, 0, 0.47, 0.1, false);
      for (const x of [-0.6, 0, 0.6]) this.teil(halter, new THREE.ConeGeometry(0.14, 0.5, 6), m.dunkel, x, 0.65, 0.4, false).rotation.x = 0.6;
    }
    this.radNabe = radNabe;

    // ---------------- Bohrmodule (Schwachstellen in Phase 1)
    this.module = [];
    for (const s of [-1, 1]) {
      const halter = this.gelenk(O, s * 3.9, 1.2, 3.4);
      this.teil(halter, box(1.4, 1.6, 2.4, 0.1), m.panzer, 0, 0, -0.4);
      this.teil(halter, new THREE.BoxGeometry(1.45, 0.3, 2.0), m.warn, 0, 0.65, -0.4, false);
      const bohrer = this.gelenk(halter, 0, 0, 1.0);
      const kegel = this.teil(bohrer, new THREE.ConeGeometry(0.85, 2.8, 14), m.dunkel, 0, 0, 1.4);
      kegel.rotation.x = Math.PI / 2;
      const ringe = [];
      for (let i = 0; i < 3; i++) {
        const r = this.teil(bohrer, new THREE.TorusGeometry(0.75 - i * 0.2, 0.09, 6, 18), m.modul, 0, 0, 0.5 + i * 0.75);
        ringe.push(r);
      }
      const glut = this.teil(bohrer, new THREE.CylinderGeometry(0.75, 0.85, 0.4, 16), m.modul, 0, 0, 0.1);
      glut.rotation.x = Math.PI / 2;
      const modul = { seite: s, halter, bohrer, leben: this.modulMax, kaputt: false, meshes: [] };
      bohrer.traverse((o) => {
        if (o.isMesh && o.userData.ziel === this) {
          o.userData.modul = modul;
          modul.meshes.push(o);
        }
      });
      this.module.push(modul);
    }
    this.wurzel.traverse((o) => o.isMesh && (o.castShadow = true));
  }

  mittelpunkt(ziel) {
    return this.oberbau.localToWorld(ziel.set(0, 1.6, 0));
  }

  get offen() {
    return this.reaktorOffen || this.zustand === 'festgefahren';
  }

  get statusText() {
    if (this.reaktorOffen) return '◆ REAKTOR FREIGELEGT – ZIEL: HECK ◆';
    if (this.zustand === 'festgefahren') return '◆ RAD BLOCKIERT – BOHRMODULE VERWUNDBAR ◆';
    const n = this.module.filter((m) => !m.kaputt).length;
    return `PANZERUNG AKTIV · BOHRMODULE: ${n}`;
  }

  // --------------------------------------------------------------- Schaden
  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || this.zustand === 'tod') return null;
    let modul = optionen.mesh?.userData.modul || null;
    const reaktorTreffer = optionen.mesh?.userData.reaktor;
    let art;
    let abzug;

    // Flächenschaden trifft das nächstgelegene Modul, wenn es nah genug ist
    if (!modul && optionen.flaeche && punkt) {
      for (const m of this.module) {
        if (m.kaputt) continue;
        if (m.bohrer.getWorldPosition(v1).distanceTo(punkt) < 3.5) modul = m;
      }
    }

    if (modul && !modul.kaputt) {
      const fest = this.zustand === 'festgefahren';
      const faktor = (fest ? 2 : 1) * (optionen.flaeche ? 0.8 : 1);
      art = fest ? 'schwach' : 'treffer';
      abzug = Math.min(menge * faktor, modul.leben);
      modul.leben -= abzug;
      this.leben -= abzug;
      for (const mm of modul.meshes) if (mm.material === this.m.modul) this.m.modul.emissiveIntensity = 5;
      if (modul.leben <= 0) this.modulZerstoeren(modul);
    } else {
      if (reaktorTreffer && this.reaktorOffen) {
        art = 'schwach';
        abzug = menge * 2.5;
        this.m.kern.emissiveIntensity = 9;
      } else if (optionen.flaeche && this.reaktorOffen && punkt && this.kern.getWorldPosition(v1).distanceTo(punkt) < 4) {
        art = 'treffer';
        abzug = menge * 0.9;
      } else {
        art = 'panzer';
        abzug = menge * (optionen.flaeche ? 0.15 : 0.1);
        if (punkt && Math.random() < 0.5) {
          this.level.spiel.effekte.partikelAusstossen(punkt, 4, { farbe: 0xdddddd, tempo: 5, leben: 0.25, groesse: 0.06 });
        }
      }
      // Solange die Module stehen, hält der Reaktor mindestens 60 %
      if (!this.reaktorOffen) {
        const reaktorRest = this.leben - this.modulSumme();
        abzug = Math.min(abzug, Math.max(0, reaktorRest - this.kernMax * 0.6));
      }
      this.leben -= abzug;
    }

    if (this.leben <= 0) {
      this.leben = 0;
      this.sterben();
      return 'kill';
    }
    return art;
  }

  modulSumme() {
    return this.module.reduce((s, m) => s + (m.kaputt ? 0 : Math.max(0, m.leben)), 0);
  }

  modulZerstoeren(modul) {
    modul.kaputt = true;
    const ort = modul.bohrer.getWorldPosition(new THREE.Vector3());
    const fx = this.level.spiel.effekte;
    fx.explosion(ort, 0xff8a2a, 1.6);
    fx.partikelAusstossen(ort, 40, { farbe: 0xffc060, tempo: 9, leben: 0.7, groesse: 0.12 });
    this.level.spiel.kamera.schuetteln(0.7);
    spiele('explosion');
    // Bohrer fällt ab, Halter bleibt verkohlt zurück
    modul.bohrer.visible = false;
    for (const mm of modul.meshes) {
      this.level.trefferObjekte = this.level.trefferObjekte.filter((o) => o !== mm);
      if (mm.material === this.m.panzer) mm.material = this.m.dunkel;
    }
    // Trümmer als eigenes Objekt (ein Klon würde die Trefferdaten mitschleppen)
    const truemmer = new THREE.Group();
    const kegel = new THREE.Mesh(modul.meshes[0].geometry, this.m.dunkel);
    kegel.rotation.x = Math.PI / 2;
    kegel.position.z = 1.4;
    kegel.castShadow = true;
    truemmer.add(kegel);
    modul.abfallen = { mesh: truemmer, v: new THREE.Vector3((Math.random() - 0.5) * 4, 5, 3), zeit: 0 };
    modul.bohrer.getWorldPosition(truemmer.position);
    modul.bohrer.getWorldQuaternion(truemmer.quaternion);
    this.level.szene.add(modul.abfallen.mesh);
    this.level.bossModulZerstoert?.(this.module.filter((m) => !m.kaputt).length);
    if (this.module.every((m) => m.kaputt)) this.reaktorFreilegen();
  }

  reaktorFreilegen() {
    this.reaktorOffen = true;
    this.phase2 = true;
    this.level.spiel.kamera.schuetteln(0.6);
    spiele('boss_erwachen');
    this.m.kern.emissiveIntensity = 6;
    this.level.bossPhase2?.();
  }

  sterben() {
    this.zustand = 'tod';
    this.zustandZeit = 0;
    this.rammMarker.visible = false;
    spiele('boss_tod');
    for (const s of this.steine) {
      this.level.szene.remove(s.mesh, s.marker);
      s.marker.material.dispose();
    }
    this.steine = [];
  }

  // --------------------------------------------------------------- Ablauf
  aktivieren() {
    if (this.aktiv) return;
    this.aktiv = true;
    this.wechsel('erwachen');
    spiele('boss_erwachen');
    spiele('motor');
  }

  wechsel(zustand) {
    this.zustand = zustand;
    this.zustandZeit = 0;
    if (zustand === 'aufwirbeln') {
      this.wuerfe = this.phase2 ? 9 : 6;
      this.wurfTimer = 1.0;
      spiele('bohrer');
    }
    if (zustand === 'rammen') {
      this.rammTreffer = false;
      spiele('motor');
    }
    if (zustand === 'festgefahren' && !this.ersterFesthinweis && !this.reaktorOffen) {
      this.ersterFesthinweis = true;
      this.level.hinweis('Das Schaufelrad steckt fest – jetzt die glühenden Bohrmodule an der Front zerstören!', 6000);
    }
  }

  naechsteAktion(spieler) {
    const d = this.abstand(spieler);
    let wahl;
    if (d < 12) wahl = Math.random() < 0.7 ? 'erschuettern' : 'aufwirbeln';
    else if (d < 32 && Math.random() < (this.phase2 ? 0.45 : 0.32)) wahl = 'rammen';
    else wahl = Math.random() < 0.7 ? 'aufwirbeln' : 'erschuettern';
    if (wahl === this.letzteAktion && wahl !== 'aufwirbeln') wahl = 'aufwirbeln';
    else if (wahl === this.letzteAktion) wahl = d < 16 ? 'erschuettern' : 'rammen';
    this.letzteAktion = wahl;
    this.wechsel(wahl);
  }

  abstand(spieler) {
    return Math.hypot(spieler.position.x - this.wurzel.position.x, spieler.position.z - this.wurzel.position.z);
  }

  sollGier(spieler) {
    return Math.atan2(spieler.position.x - this.wurzel.position.x, spieler.position.z - this.wurzel.position.z);
  }

  drehen(soll, dt, tempo) {
    let d = soll - this.gier;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const schritt = klemme(d, -tempo * dt, tempo * dt);
    this.gier += schritt;
    this.drehTempo = schritt / Math.max(dt, 1e-4);
    return d;
  }

  kreiseAktualisieren() {
    const w = this.wurzel.position;
    for (const k of this.kreise) {
      k.x = w.x + Math.sin(this.gier) * k.versatz;
      k.z = w.z + Math.cos(this.gier) * k.versatz;
    }
  }

  // Bodenpunkt unter dem Schaufelrad
  radBodenpunkt(ziel) {
    this.radNabe.getWorldPosition(ziel);
    ziel.y = this.wurzel.position.y;
    return ziel;
  }

  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit;
    const fx = this.level.spiel.effekte;
    const kamera = this.level.spiel.kamera;
    let auslegerSoll = 0.05;
    let radTempo = 0.6;
    let daempfung = 3;
    let licht = 1;
    this.tempo = 0;
    this.drehTempo = 0;
    const tf = this.phase2 ? 1.3 : 1;

    switch (this.zustand) {
      case 'ruhe': {
        auslegerSoll = 0.28;
        radTempo = 0;
        licht = 0.15;
        break;
      }
      case 'erwachen': {
        licht = t < 1.2 ? (Math.random() > 0.5 ? 1 : 0.1) : 1;
        radTempo = Math.min(2.5, t);
        auslegerSoll = t < 1.5 ? 0.28 : -0.25;
        if (t > 0.3 && t - dt <= 0.3) kamera.schuetteln(0.5);
        if (Math.random() < dt * 20) {
          for (const a of this.auspuff) fx.partikelAusstossen(this.oberbau.localToWorld(v1.copy(a)), 2, { farbe: 0x2a2826, tempo: 2.5, leben: 1.6, groesse: 0.7, schwerkraft: 3 });
        }
        if (t > 3.4) this.wechsel('fahren');
        break;
      }
      case 'fahren': {
        const d = this.abstand(spieler);
        const winkel = this.drehen(this.sollGier(spieler), dt, 0.55 * tf);
        if (d > 13 && Math.abs(winkel) < 1.0) this.tempo = 2.6 * tf;
        else if (d < 7) this.tempo = -1.6;
        radTempo = 1.5;
        if (t > (this.phase2 ? 2.0 : 3.0)) this.naechsteAktion(spieler);
        break;
      }
      case 'aufwirbeln': {
        this.drehen(this.sollGier(spieler), dt, 0.4 * tf);
        auslegerSoll = 0.33;
        radTempo = t > 0.6 ? 7 : 2;
        const boden = this.radBodenpunkt(v2);
        if (t > 0.7 && Math.random() < dt * 30) {
          fx.partikelAusstossen(boden.clone().setY(boden.y + 0.4), 3, { farbe: 0x7a6a58, tempo: 6, leben: 0.9, groesse: 0.35, schwerkraft: -10, richtung: new THREE.Vector3(0, 1, 0) });
        }
        if (t > 0.7 && t - dt <= 0.7) {
          kamera.schuetteln(0.35);
          spiele('bohrer');
        }
        this.wurfTimer -= dt;
        if (this.wuerfe > 0 && this.wurfTimer <= 0) {
          this.wurfTimer = this.phase2 ? 0.2 : 0.28;
          this.wuerfe--;
          this.steinWerfen(spieler, this.wuerfe === (this.phase2 ? 8 : 5));
        }
        if (this.wuerfe <= 0 && this.wurfTimer < -0.8) this.wechsel('fahren');
        break;
      }
      case 'erschuettern': {
        this.drehen(this.sollGier(spieler), dt, t < 0.9 ? 0.7 * tf : 0);
        radTempo = 4;
        if (t < 1.1) auslegerSoll = -0.6;
        else {
          auslegerSoll = 0.38;
          daempfung = 28;
        }
        if (t >= 1.25 && t - dt < 1.25) this.einschlag(spieler);
        if (t > 1.6) this.wechsel('festgefahren');
        break;
      }
      case 'festgefahren': {
        auslegerSoll = 0.4 + Math.sin(this.zeit * 30) * 0.008;
        radTempo = Math.sin(this.zeit * 18) * 0.6;
        if (Math.random() < dt * 25) {
          const p = this.radBodenpunkt(v2).setY(this.wurzel.position.y + 0.6);
          fx.partikelAusstossen(p, 2, { farbe: 0xffb050, tempo: 6, leben: 0.35, groesse: 0.08 });
        }
        for (const m of this.module) if (!m.kaputt) this.m.modul.emissiveIntensity = Math.max(this.m.modul.emissiveIntensity, 2.6 + Math.sin(this.zeit * 12));
        if (t > (this.phase2 ? 1.8 : 2.6)) this.wechsel('fahren');
        break;
      }
      case 'rammen': {
        const anlauf = 1.4;
        radTempo = 3;
        auslegerSoll = -0.15;
        if (t < anlauf) {
          if (t < 1.0) this.drehen(this.sollGier(spieler), dt, 1.1 * tf);
          this.rammMarker.visible = true;
          this.rammMarker.material.opacity = 0.12 + Math.abs(Math.sin(t * 12)) * 0.22;
          const w = this.wurzel.position;
          this.rammMarker.position.set(w.x + Math.sin(this.gier) * 19, w.y + 0.06, w.z + Math.cos(this.gier) * 19);
          this.rammMarker.rotation.z = this.gier;
          this.oberbau.position.x = Math.sin(this.zeit * 50) * 0.03;
          if (Math.random() < dt * 25) {
            for (const a of this.auspuff) fx.partikelAusstossen(this.oberbau.localToWorld(v1.copy(a)), 2, { farbe: 0x1e1c1a, tempo: 3, leben: 1.2, groesse: 0.6, schwerkraft: 3 });
          }
        } else {
          this.rammMarker.visible = false;
          this.oberbau.position.x = 0;
          this.tempo = 12 * (this.phase2 ? 1.1 : 1);
          if (Math.random() < dt * 30) {
            const w = this.wurzel.position;
            fx.partikelAusstossen(v1.set(w.x, w.y + 0.3, w.z), 3, { farbe: 0x6a5c4c, tempo: 3, leben: 0.8, groesse: 0.5, schwerkraft: -2 });
          }
          if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) {
            spiele('boss_schritt');
            kamera.schuetteln(0.25);
          }
          // Treffer beim Rammen
          if (!this.rammTreffer && !spieler.tot) {
            const vorne = v1.set(this.wurzel.position.x + Math.sin(this.gier) * 5.6, 0, this.wurzel.position.z + Math.cos(this.gier) * 5.6);
            if (Math.hypot(spieler.position.x - vorne.x, spieler.position.z - vorne.z) < 5.6 && spieler.position.y < this.wurzel.position.y + 3) {
              this.rammTreffer = true;
              const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
              spieler.schaden(30, this.wurzel.position);
              if (!geschuetzt) {
                this.level.spiel.hud.schaden();
                spieler.geschwindigkeit.y = 6;
              }
              kamera.schuetteln(0.8);
            }
          }
          const w = this.wurzel.position;
          const g = this.grenzen;
          const anWand = w.x <= g.minX + 0.1 || w.x >= g.maxX - 0.1 || w.z <= g.minZ + 0.1 || w.z >= g.maxZ - 0.1;
          if (anWand || t > anlauf + 2.3) {
            if (anWand) {
              kamera.schuetteln(0.9);
              spiele('boss_stampfen');
              fx.partikelAusstossen(v1.set(w.x + Math.sin(this.gier) * 6, w.y + 1, w.z + Math.cos(this.gier) * 6), 40, { farbe: 0x7a6a58, tempo: 7, leben: 1, groesse: 0.4, schwerkraft: -6 });
              this.felsregen(spieler, 3);
              this.wechsel('festgefahren');
            } else this.wechsel('fahren');
          }
        }
        break;
      }
      case 'tod': {
        licht = Math.random() > 0.4 ? Math.max(0, 1 - t / 3) : 0;
        radTempo = Math.max(0, 3 - t);
        auslegerSoll = Math.min(0.42, t * 0.3);
        daempfung = 2;
        this.m.kern.emissiveIntensity = Math.max(0, (1 - t / 3.5) * (2 + Math.random() * 6));
        if (Math.random() < dt * 7 && t < 3.5) {
          const o = this.oberbau.localToWorld(v1.set((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 8));
          fx.explosion(o.clone(), 0xff8a2a, 0.8);
          spiele('explosion');
          kamera.schuetteln(0.3);
        }
        if (Math.random() < dt * 20) {
          for (const a of this.auspuff) fx.partikelAusstossen(this.oberbau.localToWorld(v1.copy(a)), 2, { farbe: 0x1e1c1a, tempo: 2, leben: 2.5, groesse: 0.9, schwerkraft: 2.5 });
        }
        this.oberbau.rotation.z = Math.min(0.08, t * 0.03);
        if (t > 3.8 && !this.zerstoert) {
          this.zerstoert = true;
          fx.explosion(this.mittelpunkt(new THREE.Vector3()), 0xffa040, 2.6);
          kamera.schuetteln(1.1);
          spiele('explosion');
          this.level.bossBesiegt?.();
        }
        break;
      }
    }

    // Bewegung mit Arena-Grenzen
    const w = this.wurzel.position;
    if (this.tempo !== 0) {
      w.x += Math.sin(this.gier) * this.tempo * dt;
      w.z += Math.cos(this.gier) * this.tempo * dt;
    }
    w.x = klemme(w.x, this.grenzen.minX, this.grenzen.maxX);
    w.z = klemme(w.z, this.grenzen.minZ, this.grenzen.maxZ);
    this.wurzel.rotation.y = this.gier;
    this.kreiseAktualisieren();

    // Ketten laufen mit (Kurven: Ketten gegenläufig)
    const kL = this.tempo - this.drehTempo * 3.4;
    const kR = this.tempo + this.drehTempo * 3.4;
    this.ketteL.map.offset.y -= kL * dt * 0.12;
    this.ketteR.map.offset.y -= kR * dt * 0.12;
    if (Math.abs(this.tempo) > 0.5 && Math.floor(this.zeit * 2.5) !== Math.floor((this.zeit - dt) * 2.5)) spiele('boss_schritt');

    // Ausleger und Rad
    const k = 1 - Math.exp(-daempfung * dt);
    this.ausleger.rotation.x += (auslegerSoll - this.ausleger.rotation.x) * k;
    this.radDrehung += (radTempo - this.radDrehung) * Math.min(1, dt * 2);
    this.rad.rotation.z += this.radDrehung * dt;
    for (const m of this.module) if (!m.kaputt) m.bohrer.rotation.z += dt * (this.zustand === 'ruhe' ? 0 : 6 + (this.zustand === 'festgefahren' ? 6 : 0));

    // Leuchten
    this.m.fenster.emissiveIntensity = 1.6 * licht;
    this.arbeitslicht.intensity = 40 * licht;
    this.m.glut.emissiveIntensity = (0.3 + this.radDrehung * 0.14) * licht;
    if (this.zustand !== 'festgefahren') this.m.modul.emissiveIntensity += ((this.zustand === 'ruhe' ? 0.3 : 1.2) - this.m.modul.emissiveIntensity) * Math.min(1, dt * 6);
    if (this.zustand !== 'tod') {
      const kernSoll = this.reaktorOffen ? 3 + Math.sin(this.zeit * 8) * 1.2 : 0.8;
      this.m.kern.emissiveIntensity += (kernSoll - this.m.kern.emissiveIntensity) * Math.min(1, dt * 5);
    }
    // Reaktorklappen
    for (const kl of this.klappen) {
      const soll = this.reaktorOffen ? kl.userData.seite * 2.0 : 0;
      kl.rotation.z += (soll - kl.rotation.z) * Math.min(1, dt * 4);
    }
    if (this.reaktorOffen && Math.random() < dt * 10) {
      fx.partikelAusstossen(this.kern.getWorldPosition(v1).setY(v1.y + 0.8), 1, { farbe: 0xffa040, tempo: 2, leben: 0.6, groesse: 0.2, schwerkraft: 3 });
    }

    // Abgefallene Bohrer
    for (const m of this.module) {
      const a = m.abfallen;
      if (!a || a.ruht) continue;
      a.v.y -= 18 * dt;
      a.mesh.position.addScaledVector(a.v, dt);
      a.mesh.rotation.x += dt * 3;
      if (a.mesh.position.y < 0.8) {
        a.mesh.position.y = 0.8;
        a.ruht = true;
        spiele('steinschlag');
      }
    }

    this.steineAktualisieren(dt, spieler);
    this.schockwellenAktualisieren(dt, spieler);
  }

  // --------------------------------------------------------------- Angriffe
  markerErzeugen(ort, radius) {
    const marker = new THREE.Mesh(this.markerGeo, new THREE.MeshBasicMaterial({ color: 0xff4020, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    marker.position.copy(ort).setY(ort.y + 0.05);
    marker.scale.setScalar(radius);
    this.level.szene.add(marker);
    return marker;
  }

  // Ballistischer Gesteinsbrocken vom Schaufelrad auf den Spieler
  steinWerfen(spieler, gezielt) {
    const start = this.radNabe.getWorldPosition(new THREE.Vector3());
    start.y += 2.6;
    const ziel = spieler.position.clone();
    if (gezielt) ziel.addScaledVector(spieler.geschwindigkeit, 0.9);
    else {
      const w = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 4.5;
      ziel.x += Math.cos(w) * r + spieler.geschwindigkeit.x * 0.6;
      ziel.z += Math.sin(w) * r + spieler.geschwindigkeit.z * 0.6;
    }
    ziel.y = this.level.bodenHoehe(ziel.x, ziel.z, spieler.position.y + 0.5);
    const flugzeit = 1.25 + Math.random() * 0.3;
    const v = ziel.clone().sub(start).addScaledVector(SCHWERKRAFT, -0.5 * flugzeit * flugzeit).divideScalar(flugzeit);
    const mesh = new THREE.Mesh(this.steinGeo, this.steinMat);
    mesh.scale.setScalar(0.45 + Math.random() * 0.3);
    mesh.position.copy(start);
    mesh.castShadow = true;
    this.level.szene.add(mesh);
    this.steine.push({ mesh, v, ziel, marker: this.markerErzeugen(ziel, 1.8), radius: 1.8, schaden: 15, drall: new THREE.Vector3(Math.random(), Math.random(), Math.random()).multiplyScalar(6) });
  }

  // Steinschlag von oben (Bodenerschütterung)
  felsregen(spieler, anzahl) {
    for (let i = 0; i < anzahl; i++) {
      const ziel = spieler.position.clone();
      if (i > 0) {
        const w = Math.random() * Math.PI * 2;
        const r = 2 + Math.random() * 6;
        ziel.x += Math.cos(w) * r;
        ziel.z += Math.sin(w) * r;
      }
      ziel.y = this.level.bodenHoehe(ziel.x, ziel.z, spieler.position.y + 0.5);
      const start = ziel.clone().setY(ziel.y + 22 + i * 3);
      const mesh = new THREE.Mesh(this.steinGeo, this.steinMat);
      mesh.scale.setScalar(0.7 + Math.random() * 0.4);
      mesh.position.copy(start);
      mesh.castShadow = true;
      this.level.szene.add(mesh);
      this.steine.push({ mesh, v: new THREE.Vector3(0, -4, 0), ziel, marker: this.markerErzeugen(ziel, 2.2), radius: 2.2, schaden: 20, drall: new THREE.Vector3(2, 1, 3) });
    }
  }

  einschlag(spieler) {
    const p = this.radBodenpunkt(new THREE.Vector3());
    const fx = this.level.spiel.effekte;
    spiele('boss_stampfen');
    spiele('steinschlag');
    this.level.spiel.kamera.schuetteln(1.0);
    fx.partikelAusstossen(p.clone().setY(p.y + 0.4), 70, { farbe: 0x8a7a66, tempo: 10, leben: 1.0, groesse: 0.4, schwerkraft: -8 });
    fx.explosion(p.clone().setY(p.y + 0.5), 0xff9a40, 0.8);
    // Direkter Treffer unter dem Rad
    if (Math.hypot(spieler.position.x - p.x, spieler.position.z - p.z) < 3.6 && !spieler.tot) {
      const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
      spieler.schaden(35, p);
      if (!geschuetzt) this.level.spiel.hud.schaden();
    }
    // Schockwelle über den Boden
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.14, 6, 56),
      new THREE.MeshBasicMaterial({ color: 0xff9a40, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.copy(p).setY(p.y + 0.08);
    this.level.szene.add(mesh);
    this.schockwellen.push({ mesh, radius: 1, getroffen: false });
    // Erschütterung löst Steinschlag aus
    this.felsregen(spieler, this.phase2 ? 6 : 4);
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
      s.marker.material.opacity = 0.35 + 0.5 * Math.abs(Math.sin(this.zeit * 10)) * (rest < 6 ? 1 : 0.5);
      if (s.mesh.position.y <= s.ziel.y + 0.3) {
        const p = s.ziel;
        fx.partikelAusstossen(p.clone().setY(p.y + 0.3), 22, { farbe: 0x7a6a58, tempo: 6, leben: 0.7, groesse: 0.3, schwerkraft: -9 });
        fx.partikelAusstossen(p.clone().setY(p.y + 0.3), 8, { farbe: 0xffa040, tempo: 5, leben: 0.3, groesse: 0.12 });
        spiele('steinschlag');
        const d = Math.hypot(spieler.position.x - p.x, spieler.position.z - p.z);
        if (d < s.radius && !spieler.tot && spieler.position.y < p.y + 2) {
          const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
          spieler.schaden(s.schaden, p);
          if (!geschuetzt) this.level.spiel.hud.schaden();
        }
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
      s.radius += dt * 14;
      s.mesh.scale.set(s.radius, s.radius, 1 + s.radius * 0.3);
      s.mesh.material.opacity = Math.max(0, 1 - s.radius / 16);
      const d = Math.hypot(spieler.position.x - s.mesh.position.x, spieler.position.z - s.mesh.position.z);
      if (!s.getroffen && Math.abs(d - s.radius) < 0.8 && spieler.position.y < s.mesh.position.y + 0.5) {
        s.getroffen = true;
        const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
        spieler.schaden(20, s.mesh.position);
        if (!geschuetzt) this.level.spiel.hud.schaden();
      }
      if (s.radius > 16) {
        this.level.szene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        this.schockwellen.splice(i, 1);
      }
    }
  }
}

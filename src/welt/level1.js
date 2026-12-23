import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LevelBasis } from './levelBasis.js';
import { Aufklaerungsdrohne, Spaeher } from './feinde.js';
import { Stahlwaechter } from './stahlwaechter.js';
import { Regen, Gewitter } from './wetter.js';
import { spiele, umgebungStarten, umgebungStoppen } from '../kern/audio.js';
import {
  asphaltTextur, strassenmarkierungTextur, fassadeTexturen, betonTextur, hallenbodenTextur, paneelTextur, rankenTextur, mitRelief,
  bildschirmTextur, warnstreifenTextur, bannerTextur, zufallsGenerator,
} from './texturen.js';
import { himmelBauen, weltUV, felsbrocken, lichtkegel, Schwebeteilchen, STIMMUNG } from './grafik.js';
import { auto, schutt, fass, haengekabel, fassadenGliederung, dazu } from './requisiten.js';

// ---------------------------------------------------------------------------
// LEVEL 1 – NULLPUNKT  (Kapitel I – Der Abstieg)
// Zerstörte Forschungsstadt im Dauerregen. Ablauf:
//   1. Straße: Einführung in Bewegung, Waffen, Ausweichen; Aufklärungsdrohnen
//   2. Generatorhof: Notstromversorgung aktivieren, Angriffswelle abwehren
//   3. Leitstand (Kuppelhalle): Späher ausschalten, Koordinaten am Holotisch bergen
//   4. Vorplatz: Endboss STAHLWÄCHTER
// Checkpoints: start · leitstand · arena
// Koordinaten: Blickrichtung „vorwärts“ = -Z.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.05) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));

export class Level1 extends LevelBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = 'Level 1 – Nullpunkt';
    this.sichtweite = 175;
    this.phase = 'strasse';
    this.spawn = new THREE.Vector3(0, 0, 10);
    this.spawnGier = Math.PI;
    this.tore = [];
    this.vorraete = [];
    this.feuerOrte = [];
    this.hinweiseGezeigt = new Set();
    this.timer = [];
    this.zufall = zufallsGenerator(42);
    this.zufall2 = zufallsGenerator(4711); // eigene Reihe für reine Kulisse

    this.material();
    this.baueHimmelUndLicht();
    this.baueBoden();
    this.baueStrasse();
    this.baueGeneratorhof();
    this.baueLeitstand();
    this.baueVorplatz();
    this.baueHintergrund();

    this.regen = new Regen(szene);
    this.gewitter = new Gewitter([{ licht: this.hemi, basis: this.hemi.intensity }, { licht: this.sonne, basis: this.sonne.intensity }], this.himmelBlitz);

    this.begegnungen = {
      e1: () => [this.drohne(-5, 10, -38), this.drohne(6, 11, -42)],
      e2: () => [this.drohne(-2, 11, -72), this.drohne(8, 10, -66), this.spaeher(-6, -82), this.spaeher(5, -86)],
      e3: () => [this.spaeher(-7, -91), this.spaeher(7, -91), this.drohne(-4, 14, -60), this.drohne(10, 14, -88)],
      e4: () => [this.spaeher(-18.5, -128, 4), this.spaeher(18.5, -130, 4), this.spaeher(0, -134), this.drohne(0, 11, -125)],
      e5: () => [this.drohne(-10, 15, -112), this.drohne(10, 15, -126)],
      e6: () => [this.drohne(-20, 14, -150), this.drohne(20, 14, -195)],
    };
    this.ausgeloest = new Set();

    this.checkpointAnwenden(checkpoint);
    // Bewegliche Teile von der Zusammenfassung ausnehmen
    for (const o of [this.holoGruppe, this.stahlwaechter.wurzel || this.stahlwaechter.gruppe, ...this.tore.map((t) => t.gruppe), ...this.vorraete.map((v) => v.gruppe)]) o.userData.dynamisch = true;
    this.statischZusammenfassen();
  }

  // ================================================================ Material
  material() {
    const asphalt = asphaltTextur();
    asphalt.repeat.set(10, 26);
    const beton = betonTextur(5);
    const betonHell = betonTextur(9, 25);
    this.M = {
      asphalt: new THREE.MeshStandardMaterial({ ...mitRelief(asphalt, 3, 0.7), color: 0xb8bcc0, roughness: 0.62, metalness: 0.05 }),
      beton: new THREE.MeshStandardMaterial({ ...mitRelief(beton, 2, 0.8), roughness: 0.85, metalness: 0.05 }),
      betonHell: new THREE.MeshStandardMaterial({ ...mitRelief(betonHell, 2, 0.8), roughness: 0.8, metalness: 0.05 }),
      metall: new THREE.MeshStandardMaterial({ color: 0x4e5154, roughness: 0.45, metalness: 0.8 }),
      metallDunkel: new THREE.MeshStandardMaterial({ color: 0x26292b, roughness: 0.5, metalness: 0.75 }),
      container: new THREE.MeshStandardMaterial({ ...mitRelief(paneelTextur(1), 3), color: 0x66706f, roughness: 0.6, metalness: 0.6 }),
      gelbBlech: new THREE.MeshStandardMaterial({ ...mitRelief(paneelTextur(2), 3), color: 0xc08a34, roughness: 0.55, metalness: 0.5 }),
      warn: new THREE.MeshStandardMaterial({ map: warnstreifenTextur(), roughness: 0.6 }),
      orange: new THREE.MeshStandardMaterial({ color: 0xe08020, emissive: 0xff9a30, emissiveIntensity: 1.8 }),
      orangeSchwach: new THREE.MeshStandardMaterial({ color: 0x804010, emissive: 0xff8a20, emissiveIntensity: 0.6 }),
      tuerkis: new THREE.MeshStandardMaterial({ color: 0x1fb8b2, emissive: 0x22d8d2, emissiveIntensity: 1.4 }),
      rot: new THREE.MeshStandardMaterial({ color: 0xa01810, emissive: 0xff2010, emissiveIntensity: 1.6 }),
      glas: new THREE.MeshStandardMaterial({ color: 0x8fa8b8, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
      scheibe: new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.1, metalness: 0.8 }),
      reifen: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }),
      gehweg: new THREE.MeshStandardMaterial({ ...mitRelief(betonTextur(33, 12), 3), color: 0x7c8082, roughness: 0.85 }),
      schutt: new THREE.MeshStandardMaterial({ color: 0x5c5c5a, roughness: 0.92, flatShading: true }),
      pflanze: new THREE.MeshStandardMaterial({ map: rankenTextur(), alphaTest: 0.45, color: 0x9aa58a, roughness: 0.8, side: THREE.DoubleSide }),
      fels: new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.9, flatShading: true }),
      papier: new THREE.MeshStandardMaterial({ color: 0xc8c4b8, roughness: 0.9, side: THREE.DoubleSide }),
    };
    this.M.warn.map.repeat.set(3, 1);
  }

  // Vier Fassadenvarianten, die sich alle Gebäude teilen (Kachel 12 × 14 m)
  fassade(saat) {
    const nr = saat % 4;
    this.fassaden ||= [];
    if (!this.fassaden[nr]) {
      const t = fassadeTexturen(nr + 3);
      for (const k of [t.farbe, t.leuchten, t.relief]) k.repeat.set(1, 12 / 14);
      const m = new THREE.MeshStandardMaterial({ map: t.farbe, emissiveMap: t.leuchten, normalMap: t.relief, emissive: 0xffffff, emissiveIntensity: 1.25, roughness: 0.78, metalness: 0.05, color: [0xb6babd, 0xa9a49c, 0x99a2a8, 0xbdb7ad][nr] });
      m.userData.kachel = 12;
      this.fassaden[nr] = m;
    }
    return this.fassaden[nr];
  }

  // ================================================================ Himmel & Licht
  baueHimmelUndLicht() {
    // Tiefhängende Regenwolken über verschneiten Bergen (einmalig gebacken)
    this.himmel = himmelBauen(this.spiel.renderer, {
      oben: 0x3a444e, horizont: 0x7d8890, wolken: 0x8f9aa2, wolkenSchatten: 0x2b333b, deckung: 0.95,
      berg: 0x2c343c, schnee: 0x9fb0bc, berghoehe: 0.17, dunst: 0.62,
    });
    this.himmelBlitz = this.himmel.blitz;
    this.himmel.mesh.position.set(0, -8, -95);
    this.szene.add(this.himmel.mesh);
    this.szene.environment = this.himmel.umgebung;
    this.szene.environmentIntensity = 0.8;
    this.szene.fog = new THREE.FogExp2(0x4a555e, 0.0135);
    STIMMUNG.nass.value = 1;
    this.bild = { belichtung: 1.3, kontrast: 1.14, saettigung: 1.08, schatten: 0xe8f2ff, lichter: 0xfff4e6 };

    this.hemi = new THREE.HemisphereLight(0x8a9aaa, 0x22262a, 0.42);
    this.szene.add(this.hemi);
    const sonne = new THREE.DirectionalLight(0xb8c8d8, 1.15);
    sonne.position.set(-25, 40, 18);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    const s = sonne.shadow.camera;
    s.left = -40; s.right = 40; s.top = 40; s.bottom = -40; s.near = 1; s.far = 120;
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.03;
    this.szene.add(sonne, sonne.target);
    this.sonne = sonne;
  }

  lampe(x, z, hoehe = 6, licht = true, seite = 1) {
    const M = this.M;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, hoehe, 8), M.metallDunkel);
    mast.position.set(x, hoehe / 2, z);
    mast.castShadow = true;
    this.szene.add(mast);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.12), M.metallDunkel);
    arm.position.set(x + seite * 0.65, hoehe, z);
    this.szene.add(arm);
    const kopf = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.3), M.orange);
    kopf.position.set(x + seite * 1.2, hoehe - 0.05, z);
    this.szene.add(kopf);
    this.kollisionsBox(x - 0.2, 0, z - 0.2, x + 0.2, hoehe, z + 0.2);
    this.hoefe.dazu(x + seite * 1.2, hoehe - 0.15, z, 0xffa040, 3, 0.4);
    this.szene.add(lichtkegel(new THREE.Vector3(x + seite * 1.2, hoehe - 0.1, z), hoehe, 2.6, 0xffa040, 0.16));
    if (licht) {
      const l = new THREE.PointLight(0xffa040, 30, 20, 1.7);
      l.position.set(x + seite * 1.2, hoehe - 0.5, z);
      this.szene.add(l);
    }
  }

  // ================================================================ Boden
  baueBoden() {
    const boden = new THREE.Mesh(new THREE.PlaneGeometry(140, 280), this.M.asphalt);
    boden.rotation.x = -Math.PI / 2;
    boden.position.set(0, 0, -95);
    boden.receiveShadow = true;
    this.szene.add(boden);
    this.trefferObjekte.push(boden);

    // Fahrbahnmarkierung
    const markierung = strassenmarkierungTextur();
    markierung.repeat.set(1, 14);
    const linie = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 112),
      new THREE.MeshStandardMaterial({ map: markierung, transparent: true, roughness: 0.3, metalness: 0.2, depthWrite: false })
    );
    linie.rotation.x = -Math.PI / 2;
    linie.position.set(0.5, 0.012, -40);
    this.szene.add(linie);
    // Bordsteine
    for (const x of [-9.5, 9.5]) {
      const kante = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 112), this.M.betonHell);
      kante.position.set(x, 0.08, -40);
      kante.receiveShadow = true;
      this.szene.add(kante);
    }
    // Gehwege
    for (const x of [-11.35, 11.35]) {
      const weg = new THREE.Mesh(weltUV(new THREE.PlaneGeometry(3.5, 112), 3), this.M.gehweg);
      weg.rotation.x = -Math.PI / 2;
      weg.position.set(x, 0.014, -40);
      weg.receiveShadow = true;
      this.szene.add(weg);
    }
    // Gullydeckel
    for (const [x, z] of [[-3, -3], [3.5, -26], [-2.4, -58], [4, -82]]) {
      dazu(this.szene, new THREE.CylinderGeometry(0.42, 0.42, 0.03, 20), this.M.metallDunkel, x, 0.012, z, 0, 0, 0, false);
    }
  }

  // ================================================================ Straße
  gebaeude(x0, x1, z0, z1, hoehe, saat, kaputt = false) {
    const b = x1 - x0;
    const t = z0 - z1;
    const m = this.block((x0 + x1) / 2, 0, (z0 + z1) / 2, b, hoehe, t, this.fassade(saat));
    m.castShadow = true;
    fassadenGliederung(this.szene, this.M, x0, x1, z0, z1, hoehe, x0 < 0 ? 1 : -1, this.zufall2);
    if (kaputt) {
      // Eingestürzte Oberkante
      const z = this.zufall;
      for (let i = 0; i < 7; i++) {
        const brocken = new THREE.Mesh(box(2 + z() * 3, 1 + z() * 3, 2 + z() * 3, 0.1), this.M.beton);
        brocken.position.set(x0 + z() * b, hoehe + z() * 1.5, z1 + z() * t);
        brocken.rotation.set(z() - 0.5, z() * 3, z() - 0.5);
        brocken.castShadow = true;
        this.szene.add(brocken);
      }
      // Bewehrungsstahl
      for (let i = 0; i < 10; i++) {
        const stab = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2 + z() * 2, 5), this.M.metallDunkel);
        stab.position.set(x0 + z() * b, hoehe + 1, z1 + z() * t);
        stab.rotation.set(z() - 0.5, 0, z() - 0.5);
        this.szene.add(stab);
      }
    }
    return m;
  }

  absperrung(x, z, drehung = 0) {
    const g = this.kiste(x, 0, z, drehung ? 0.6 : 2.0, 1.0, drehung ? 2.0 : 0.6, this.M.betonHell);
    const streifen = new THREE.Mesh(new THREE.BoxGeometry(drehung ? 0.62 : 2.02, 0.28, drehung ? 2.02 : 0.62), this.M.warn);
    streifen.position.set(x, 0.65, z);
    this.szene.add(streifen);
    return g;
  }

  fahrzeug(x, z, drehung, { brennt = false, seite = false } = {}) {
    const M = this.M;
    const lack = new THREE.MeshStandardMaterial({ color: [0x4a5258, 0x7a5a34, 0x34505a][Math.floor(this.zufall() * 3)], roughness: 0.4, metalness: 0.7 });
    const { gruppe: g, rumpf, kabine } = auto(M, lack, brennt ? M.orange : M.orangeSchwach);
    g.position.set(x, 0, z);
    g.rotation.y = drehung;
    if (seite) {
      g.rotation.z = 1.35;
      g.position.y = 0.95;
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.szene.add(g);
    const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
    const bx = (seite ? 1.6 : 1.0) * c + 2.15 * s;
    const bz = 2.15 * c + (seite ? 1.6 : 1.0) * s;
    this.kollisionsBox(x - bx, 0, z - bz, x + bx, seite ? 2.0 : 1.55, z + bz);
    this.trefferObjekte.push(rumpf, kabine);
    this.kameraObjekte.push(rumpf);
    if (brennt) {
      this.feuerOrte.push(new THREE.Vector3(x, 1.3, z));
      const l = new THREE.PointLight(0xff7a20, 12, 12, 1.8);
      l.position.set(x, 2.2, z);
      this.szene.add(l);
      this.feuerLicht = l;
    }
  }

  fels(x, z, groesse, kollision = true) {
    const f = new THREE.Mesh(felsbrocken(groesse), this.M.fels);
    f.position.set(x, groesse * 0.45, z);
    f.rotation.set(this.zufall() * 3, this.zufall() * 3, this.zufall() * 3);
    f.scale.set(1, 0.7, 1.1);
    f.castShadow = f.receiveShadow = true;
    this.szene.add(f);
    if (kollision) {
      this.kollisionsBox(x - groesse * 0.8, 0, z - groesse * 0.8, x + groesse * 0.8, groesse * 1.1, z + groesse * 0.8);
      this.trefferObjekte.push(f);
    }
  }

  kabel(punkte, dicke = 0.04) {
    const kurve = new THREE.CatmullRomCurve3(punkte.map((p) => new THREE.Vector3(...p)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(kurve, 24, dicke, 5, false), this.M.metallDunkel);
    m.castShadow = true;
    this.szene.add(m);
  }

  ranke(x, y, z, laenge, drehung = 0) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(1.1 + this.zufall() * 0.8, laenge), this.M.pflanze);
    r.position.set(x, y - laenge / 2, z);
    r.rotation.y = drehung;
    r.castShadow = true;
    this.szene.add(r);
    // Zweite, versetzte Lage gibt dem Bewuchs Tiefe
    const r2 = r.clone();
    r2.position.y += 0.4;
    r2.rotation.y += 0.5;
    this.szene.add(r2);
  }

  baueStrasse() {
    const M = this.M;
    // Häuserzeilen links
    this.gebaeude(-25, -13, 18, -6, 18, 3);
    this.gebaeude(-25, -13, -6, -30, 26, 4);
    this.gebaeude(-26, -14, -30, -52, 13, 5, true);
    this.gebaeude(-25, -13, -52, -76, 22, 6);
    this.gebaeude(-25, -13, -76, -96, 30, 7);
    // Häuserzeilen rechts (mit Lücke für den Generatorhof)
    this.gebaeude(13, 25, 18, -8, 20, 8);
    this.gebaeude(13, 25, -8, -34, 16, 9, true);
    this.gebaeude(13, 33, -34, -62, 24, 10);
    this.gebaeude(13, 33, -84, -96, 28, 11);
    // Trümmerwand im Süden
    this.block(0, 0, 17, 26, 4.5, 2, M.beton);
    for (let i = 0; i < 9; i++) this.fels(-11 + i * 2.8, 15.2, 1.2 + this.zufall(), false);

    // Absperrung quer über die Straße (Sprung-Einführung)
    for (let x = -11; x <= 11; x += 2) this.absperrung(x, -9);

    // Fahrzeuge, Felsen, Kisten
    this.fahrzeug(-6, -19, 0.4);
    this.kiste(7, 0, -21, 1.6, 1.6, 1.6, M.container);
    this.kiste(7.3, 1.6, -21.2, 1.2, 1.2, 1.2, M.gelbBlech);
    this.fahrzeug(4, -29, -0.25, { brennt: true });
    this.fels(-9, -35, 1.6);
    this.fels(10, -37, 1.2);
    for (let i = 0; i < 14; i++) this.fels(-11 + this.zufall() * 22, -32 - this.zufall() * 14, 0.2 + this.zufall() * 0.4, false);

    // Eingestürzte Hochstraße
    const deckL = this.block(-13.5, 6.5, -44, 25, 1.1, 6, M.beton, false);
    deckL.position.y = 7.05;
    const gelaender = new THREE.Mesh(new THREE.BoxGeometry(25, 0.8, 0.15), M.metallDunkel);
    gelaender.position.set(-13.5, 8, -41);
    this.szene.add(gelaender);
    const bruch = new THREE.Group();
    bruch.position.set(14, 7.05, -44);
    bruch.rotation.z = 0.38;
    this.szene.add(bruch);
    const deckR = new THREE.Mesh(new THREE.BoxGeometry(11, 1.1, 6), M.beton);
    deckR.position.x = -5.5;
    deckR.castShadow = true;
    bruch.add(deckR);
    for (const x of [-6, 8]) {
      const h = x < 0 ? 6.5 : 3.4;
      this.block(x, 0, -44, 1.4, h, 1.4, M.betonHell);
    }
    this.fels(7.2, -42, 1.0);
    for (let i = 0; i < 6; i++) {
      const x = -1.2 + i * 0.25;
      this.kabel([[x, 6.6, -42 + i * 0.6], [x + 1.5, 3 - this.zufall() * 1.5, -42 + i * 0.6], [3.2, 4.6, -42.5 + i * 0.5]], 0.035);
    }
    for (let i = 0; i < 12; i++) this.ranke(-12 + i * 1.1 + this.zufall(), 6.5, -40.9, 1 + this.zufall() * 3);
    for (let i = 0; i < 6; i++) this.ranke(-13.05, 6 + this.zufall() * 8, -8 - i * 3.5, 2 + this.zufall() * 4, Math.PI / 2);

    // Mittelteil
    this.kiste(-7, 0, -54, 2.6, 2.6, 6, M.container);
    const containerLicht = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 5.6), M.orange);
    containerLicht.position.set(-5.66, 2.2, -54);
    this.szene.add(containerLicht);
    this.kiste(8, 0, -55, 1.6, 1.6, 1.6, M.container);
    this.kiste(9.4, 0, -53.4, 1.2, 1.0, 1.2, M.gelbBlech);
    for (const x of [-10, -8, 6, 8, 10]) this.absperrung(x, -62);
    this.fahrzeug(-5, -69, 0.1, { seite: true });
    this.kiste(4, 0, -77, 1.6, 1.2, 1.6, M.gelbBlech);
    for (const x of [-11, -9, -7, -5]) this.absperrung(x, -88);
    for (const x of [5, 7, 9, 11]) this.absperrung(x, -88);

    // Straßenlampen
    this.lampe(-11, -15, 6, true, 1);
    this.lampe(11, -48, 6, true, -1);
    this.lampe(-11, -80, 6, true, 1);
    this.lampe(11, 2, 6, false, -1);

    this.vorrat(-10.5, -27);
    this.vorrat(9, -58);
    this.strasseAusstatten();
  }

  // Reine Kulisse: Schutt, Fässer, Leitungen, Leuchtreklamen
  strasseAusstatten() {
    const M = this.M, z = this.zufall2, S = this.szene;
    for (const [x, zz, r, n] of [[-12, -32, 2.2, 34], [12, -14, 2, 30], [-11.8, -51, 1.8, 26], [12.2, -36, 1.8, 24], [-12, -70, 1.5, 20], [11.6, -90, 1.8, 24], [-3, -46.6, 1.3, 16], [10.5, -45, 2, 26]]) schutt(S, M.schutt, M.metallDunkel, x, zz, r, n, z);
    for (const [x, zz, l] of [[-12.3, 1, 0], [-12.2, 2, 0], [12.2, -5.5, 1], [-12.3, -58, 0], [-11.7, -58.7, 1], [12.3, -59, 0]]) fass(S, M.gelbBlech, M.metallDunkel, x, 0, zz, !!l);
    // Quer gespannte Leitungen mit einzelnen Notlampen
    for (const [zz, h] of [[-4, 11], [-22, 9.5], [-57, 10], [-86, 9]]) {
      haengekabel(S, M.metallDunkel, [-13, h, zz], [13, h + 1.5, zz - 3], 1.8);
      haengekabel(S, M.metallDunkel, [-13, h + 0.7, zz + 0.6], [13, h + 0.6, zz - 2], 2.4, 0.02);
      dazu(S, new THREE.SphereGeometry(0.14, 10, 8), M.orange, 0, h - 1.2, zz - 1.5);
      this.hoefe.dazu(0, h - 1.2, zz - 1.5, 0xffa040, 2.2, 0.35);
    }
    // Leuchtreklamen und Bänder an den Fronten
    for (const [x, y, zz, h, mat, farbe] of [[-12.2, 7, -2, 4.5, M.tuerkis, 0x36e6e0], [12.2, 6.5, -22, 3.6, M.orange, 0xff9a30], [-12.2, 8, -60, 5, M.orange, 0xff9a30], [12.2, 8, -56, 4, M.tuerkis, 0x36e6e0], [-12.2, 6, -84, 3.6, M.rot, 0xff3020]]) {
      const s = -Math.sign(x);
      dazu(S, new THREE.BoxGeometry(1.0, h, 0.24), M.metallDunkel, x + s * 0.2, y, zz);
      for (const k of [-1, 1]) dazu(S, new THREE.BoxGeometry(0.08, h * 0.84, 0.05), mat, x + s * (0.2 + k * 0.34), y, zz + 0.14, 0, 0, 0, false);
      for (let i = 0; i < 4; i++) dazu(S, new THREE.BoxGeometry(0.34, 0.09, 0.05), mat, x + s * 0.2, y - h * 0.32 + i * h * 0.21, zz + 0.14, 0, 0, 0, false);
      this.hoefe.dazu(x + s * 0.4, y, zz + 0.4, farbe, 5, 0.22);
      const l = new THREE.PointLight(farbe, 16, 14, 1.7);
      l.position.set(x + s * 1.6, y - 1.5, zz + 0.6);
      S.add(l);
    }
  }

  // ================================================================ Generatorhof
  baueGeneratorhof() {
    const M = this.M;
    this.block(32, 0, -73, 2, 10, 22, M.beton);
    const boden = new THREE.Mesh(new THREE.PlaneGeometry(18, 22), new THREE.MeshStandardMaterial({ ...mitRelief(betonTextur(13), 2), roughness: 0.6, metalness: 0.05 }));
    boden.rotation.x = -Math.PI / 2;
    boden.position.set(22, 0.011, -73);
    boden.receiveShadow = true;
    this.szene.add(boden);
    // Generator
    this.block(28, 0, -73, 4, 3.6, 10, M.metallDunkel);
    for (let i = 0; i < 3; i++) {
      const zyl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 4, 18), M.metall);
      zyl.rotation.x = Math.PI / 2;
      zyl.position.set(28, 4.4, -69.5 - i * 3.5);
      zyl.rotation.z = Math.PI / 2;
      zyl.castShadow = true;
      this.szene.add(zyl);
    }
    const streifen = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 10), M.warn);
    streifen.position.set(25.98, 3.2, -73);
    this.szene.add(streifen);
    this.generatorLichter = [];
    for (let i = 0; i < 5; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.25, 0.5), M.rot.clone());
      l.position.set(25.97, 2.2, -69 - i * 2);
      this.szene.add(l);
      this.generatorLichter.push(l);
    }
    for (let i = 0; i < 4; i++) this.kabel([[26, 0.4, -70 - i], [22, 0.05, -71 - i * 0.5], [14, 0.05, -78 + i], [13.2, 2.5, -84.5 + i * 0.3]], 0.05);
    // Terminal
    const ort = new THREE.Vector3(22.5, 0, -73);
    this.terminalBauen(ort, -Math.PI / 2, 'generatorSchirm');
    this.hofLicht = new THREE.PointLight(0xff5030, 10, 16, 1.7);
    this.hofLicht.position.set(23, 5, -73);
    this.szene.add(this.hofLicht);
    this.vorrat(16, -66);
    this.interaktionen.push({
      ort,
      text: '[E] Notstromversorgung aktivieren',
      aktiv: () => this.phase === 'strasse' || this.phase === 'notstrom',
      ausloesen: () => this.notstromAktivieren(),
    });
  }

  terminalBauen(ort, drehung, schirmName) {
    const M = this.M;
    const g = new THREE.Group();
    g.position.copy(ort);
    g.rotation.y = drehung;
    this.szene.add(g);
    const fuss = new THREE.Mesh(box(0.8, 1.1, 0.6), M.metallDunkel);
    fuss.position.y = 0.55;
    fuss.castShadow = true;
    g.add(fuss);
    const pult = new THREE.Mesh(box(1.0, 0.1, 0.7, 0.03), M.metall);
    pult.position.set(0, 1.15, 0.05);
    pult.rotation.x = 0.4;
    g.add(pult);
    const schirmMat = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 1.8 });
    const schirm = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), schirmMat);
    schirm.position.set(0, 1.21, 0.05);
    schirm.rotation.x = -Math.PI / 2 + 0.4;
    g.add(schirm);
    this[schirmName] = schirmMat;
    this.kollisionsBox(ort.x - 0.45, 0, ort.z - 0.45, ort.x + 0.45, 1.2, ort.z + 0.45);
    this.trefferObjekte.push(fuss);
  }

  // ================================================================ Leitstand
  baueLeitstand() {
    const M = this.M;
    // Fassade mit Tor
    const fassade = this.fassade(17);
    this.block(-14, 0, -97, 22, 16, 2, fassade);
    this.block(14, 0, -97, 22, 16, 2, fassade);
    this.block(0, 5, -97, 6, 11, 2, M.beton, false);
    for (const x of [-3.2, 3.2]) {
      const rahmen = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 0.3), M.warn);
      rahmen.position.set(x, 2.5, -95.9);
      this.szene.add(rahmen);
    }
    const schild = new THREE.Mesh(new THREE.BoxGeometry(8, 0.25, 0.1), M.orange);
    schild.position.set(0, 6, -95.9);
    this.szene.add(schild);
    this.tor1 = this.torBauen(0, -97, 6, 5);

    // Hallenwände
    const wand = new THREE.MeshStandardMaterial({ ...mitRelief(betonTextur(19), 2), roughness: 0.75 });
    this.block(-22, 0, -119, 2, 14, 44, wand);
    this.block(22, 0, -119, 2, 14, 44, wand);
    this.block(-13, 0, -141, 20, 14, 2, wand);
    this.block(13, 0, -141, 20, 14, 2, wand);
    this.block(0, 5, -141, 6, 9, 2, wand, false);
    this.tor2 = this.torBauen(0, -141, 6, 5);

    const bodenTex = hallenbodenTextur();
    bodenTex.repeat.set(5, 5);
    const boden = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), new THREE.MeshStandardMaterial({ ...mitRelief(bodenTex, 3, 0.7), color: 0xb0b4b8, roughness: 0.42, metalness: 0.3 }));
    boden.rotation.x = -Math.PI / 2;
    boden.position.set(0, 0.013, -119);
    boden.receiveShadow = true;
    this.szene.add(boden);
    // Gelbe Kreislinien am Boden
    for (const r of [5.8, 9.5]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.12, 64), M.orangeSchwach);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, 0.02, -119);
      this.szene.add(ring);
    }

    // Galerien mit Treppen
    for (const s of [-1, 1]) {
      const x0 = s * 18.75;
      this.block(x0, 0, -119, 4.5, 4, 40, M.beton);
      for (let i = 1; i <= 10; i++) {
        const z0 = -104 - (i - 1) * 0.8;
        this.block(s * 15, 0, z0 - 0.4, 3, 0.4 * i, 0.8, M.betonHell);
      }
      // Geländer
      for (const [za, zb] of [[-99, -110.8], [-112.8, -139]]) {
        const laenge = za - zb;
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, laenge), M.orangeSchwach);
        rail.position.set(s * 16.55, 5.0, (za + zb) / 2);
        this.szene.add(rail);
        for (let z = za; z > zb; z -= 2) {
          const pfosten = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.06), M.metallDunkel);
          pfosten.position.set(s * 16.55, 4.5, z);
          this.szene.add(pfosten);
        }
        this.kollisionsBox(s * 16.55 - 0.1, 4, zb, s * 16.55 + 0.1, 5.1, za);
      }
      // Lichtbänder an den Wänden
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.15, 36), M.orange);
      band.position.set(s * 20.9, 9, -119);
      this.szene.add(band);
    }
    // Säulen
    for (const [x, z] of [[-10, -106], [10, -106], [-12.5, -119], [12.5, -119], [-10, -132], [10, -132]]) this.block(x, 0, z, 1, 14, 1, M.betonHell);

    // Holotisch in der Mitte
    const tisch = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.5, 1.05, 40, 1, true), M.metallDunkel);
    tisch.position.set(0, 0.525, -119);
    tisch.material.side = THREE.DoubleSide;
    tisch.castShadow = true;
    this.szene.add(tisch);
    const platte = new THREE.Mesh(new THREE.RingGeometry(2.3, 3.45, 40), M.metall);
    platte.rotation.x = -Math.PI / 2;
    platte.position.set(0, 1.06, -119);
    this.szene.add(platte);
    const lichtring = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.04, 6, 64), M.orange);
    lichtring.rotation.x = Math.PI / 2;
    lichtring.position.set(0, 0.85, -119);
    this.szene.add(lichtring);
    this.kreise.push({ x: 0, z: -119, r: 3.45, oben: 1.06 });
    this.trefferObjekte.push(tisch);
    for (let i = 0; i < 6; i++) {
      const w = (i / 6) * Math.PI * 2 + 0.3;
      const mon = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshStandardMaterial({ map: bildschirmTextur(i + 3), emissive: 0xffffff, emissiveMap: bildschirmTextur(i + 3), emissiveIntensity: 0.9 }));
      mon.position.set(Math.sin(w) * 3.0, 1.45, -119 + Math.cos(w) * 3.0);
      mon.rotation.y = w;
      mon.rotation.x = -0.25;
      this.szene.add(mon);
    }
    // Hologramm: Gebirge mit der Tiefbohranlage
    this.holoGruppe = new THREE.Group();
    this.holoGruppe.position.set(0, 2.2, -119);
    this.szene.add(this.holoGruppe);
    const geo = new THREE.PlaneGeometry(5, 5, 28, 28);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const d = Math.hypot(x * 0.9, y);
      pos.setZ(i, Math.max(0, 1.6 - d * 0.75) + Math.sin(x * 2.3) * Math.cos(y * 1.7) * 0.25 + Math.max(0, 1.1 - Math.hypot(x - 1.3, y + 0.8)) * 0.9);
    }
    geo.rotateX(-Math.PI / 2);
    this.holoMaterial = new THREE.MeshBasicMaterial({ color: 0xffa040, wireframe: true, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
    this.holoGruppe.add(new THREE.Mesh(geo, this.holoMaterial));
    this.holoRing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.035, 6, 64), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending }));
    this.holoRing.rotation.x = Math.PI / 2;
    this.holoRing.position.y = 2.2;
    this.holoGruppe.add(this.holoRing);
    this.holoMarker = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0x36e6e0 }));
    this.holoMarker.rotation.x = Math.PI;
    this.holoMarker.position.set(1.3, 1.6, 0.8);
    this.holoMarker.visible = false;
    this.holoGruppe.add(this.holoMarker);
    this.holoLicht = new THREE.PointLight(0xffa040, 6, 18, 1.6);
    this.holoLicht.position.set(0, 4, -119);
    this.szene.add(this.holoLicht);
    this.interaktionen.push({
      ort: new THREE.Vector3(0, 0, -119),
      radius: 4.6,
      text: '[E] Koordinaten der Tiefbohranlage bergen',
      aktiv: () => this.phase === 'koordinaten' || this.phase === 'leitstand',
      ausloesen: () => this.koordinatenBergen(),
    });

    // Konsolen mit (teils zersplitterten) Bildschirmen
    let saat = 30;
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const x = s * 8.5, z = -121 - i * 2.6;
        this.kiste(x, 0, z, 1.0, 1.0, 2.2, M.metallDunkel);
        const tex = bildschirmTextur(saat++, this.zufall() < 0.5);
        const schirm = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.8 }));
        schirm.position.set(x + s * 0.3, 1.6, z);
        schirm.rotation.y = -s * Math.PI / 2;
        schirm.rotation.x = 0;
        this.szene.add(schirm);
        // Stuhl
        const stuhl = new THREE.Group();
        const sitz = new THREE.Mesh(box(0.5, 0.08, 0.5), M.metallDunkel);
        sitz.position.y = 0.5;
        const lehne = new THREE.Mesh(box(0.5, 0.5, 0.06), M.metallDunkel);
        lehne.position.set(0, 0.8, -0.24);
        const bein = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), M.metall);
        bein.position.y = 0.25;
        stuhl.add(sitz, lehne, bein);
        stuhl.position.set(x - s * 1.3, 0, z + (this.zufall() - 0.5));
        stuhl.rotation.y = -s * Math.PI / 2 + (this.zufall() - 0.5) * 1.5;
        if (this.zufall() < 0.3) { stuhl.rotation.z = 1.4; stuhl.position.y = 0.3; }
        this.szene.add(stuhl);
      }
    }
    // Verstreute Papiere und Kabel
    for (let i = 0; i < 40; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.3), M.papier);
      p.rotation.set(-Math.PI / 2, 0, this.zufall() * 6);
      p.position.set((this.zufall() - 0.5) * 30, 0.02 + this.zufall() * 0.01, -102 - this.zufall() * 36);
      this.szene.add(p);
    }
    for (let i = 0; i < 6; i++) {
      const x = (this.zufall() - 0.5) * 24;
      this.kabel([[x, 0.05, -101], [x + (this.zufall() - 0.5) * 6, 0.05, -110], [x * 0.3, 0.05, -116]], 0.06);
    }

    // Zerbrochene Glaskuppel
    const mitte = new THREE.Vector3(0, 14, -119);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(21, 0.4, 8, 64), M.metallDunkel);
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(mitte);
    this.szene.add(ring);
    for (let i = 0; i < 14; i++) {
      if (i === 3 || i === 4) continue; // eingestürzte Rippen
      const rippe = new THREE.Mesh(new THREE.TorusGeometry(21, 0.2, 6, 24, Math.PI / 2), M.metallDunkel);
      rippe.position.copy(mitte);
      rippe.rotation.y = (i / 14) * Math.PI * 2;
      this.szene.add(rippe);
    }
    for (const w of [0.5, 1.0]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(21 * Math.cos(w), 0.15, 6, 64), M.metallDunkel);
      r.rotation.x = Math.PI / 2;
      r.position.set(mitte.x, mitte.y + 21 * Math.sin(w), mitte.z);
      this.szene.add(r);
    }
    for (const [a, b] of [[0, 2.6], [3.4, 2.4]]) {
      const glas = new THREE.Mesh(new THREE.SphereGeometry(20.9, 32, 12, a, b, 0, Math.PI / 2), M.glas);
      glas.position.copy(mitte);
      this.szene.add(glas);
    }
    // Herabhängende Pflanzen und Kabel an der Kuppel
    for (let i = 0; i < 8; i++) this.ranke(-6 + i * 1.7, 13.8, -100 - this.zufall() * 4, 2 + this.zufall() * 4);
    const eingangLicht = new THREE.PointLight(0xffa040, 8, 20, 1.6);
    eingangLicht.position.set(0, 9, -104);
    this.szene.add(eingangLicht);

    this.vorrat(-8, -137);
    this.vorrat(8, -103);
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
    const tor = { gruppe: g, kollision, licht, offen: 0, ziel: 0, hoehe };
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

  // ================================================================ Vorplatz (Boss-Arena)
  baueVorplatz() {
    const M = this.M;
    const wand = this.fassade(23);
    this.block(-31, 0, -172, 2, 10, 62, wand);
    this.block(31, 0, -172, 2, 10, 62, wand);
    this.block(0, 0, -203, 64, 10, 2, wand);
    this.block(-27.5, 0, -141, 7, 10, 2, M.beton);
    this.block(27.5, 0, -141, 7, 10, 2, M.beton);

    const bodenTex = betonTextur(27);
    bodenTex.repeat.set(12, 12);
    const boden = new THREE.Mesh(new THREE.PlaneGeometry(60, 61), new THREE.MeshStandardMaterial({ ...mitRelief(bodenTex, 3, 0.8), color: 0x9aa0a6, roughness: 0.6, metalness: 0.05 }));
    boden.rotation.x = -Math.PI / 2;
    boden.position.set(0, 0.012, -172);
    boden.receiveShadow = true;
    this.szene.add(boden);

    // Achteckige Plattform mit Lichtkanten
    const plattform = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.4, 0.35, 8), M.metallDunkel);
    plattform.position.set(0, 0.175, -176);
    plattform.rotation.y = Math.PI / 8;
    plattform.receiveShadow = true;
    this.szene.add(plattform);
    const kante = new THREE.Mesh(new THREE.TorusGeometry(9.15, 0.06, 4, 8), M.orange);
    kante.rotation.set(Math.PI / 2, 0, Math.PI / 8);
    kante.position.set(0, 0.36, -176);
    this.szene.add(kante);
    for (let i = 0; i < 8; i++) {
      const w = (i / 8) * Math.PI * 2;
      const streb = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.02, 3), M.orangeSchwach);
      streb.position.set(Math.sin(w) * 6.5, 0.36, -176 + Math.cos(w) * 6.5);
      streb.rotation.y = w;
      this.szene.add(streb);
    }
    this.kreise.push({ x: 0, z: -176, r: 9, oben: 0.35 });
    this.trefferObjekte.push(plattform);

    // Deckung: Container und Kisten mit Leuchtstreifen
    const deckung = [[-18, -152, 2, 2, 2], [-20.2, -153, 1.6, 1.6, 1.6], [18, -154, 2.2, 1.8, 2.2], [-24, -178, 2.6, 2.6, 6], [24, -182, 2.6, 2.6, 6], [-15, -195, 2, 2, 2], [15, -196, 2.4, 2, 2], [-10, -162, 2.4, 1.1, 1], [10, -165, 2.4, 1.1, 1]];
    for (const [x, z, b, h, t] of deckung) {
      this.kiste(x, 0, z, b, h, t, this.zufall() < 0.5 ? M.container : M.gelbBlech);
      const s = new THREE.Mesh(new THREE.BoxGeometry(b * 0.7, 0.08, 0.04), M.orange);
      s.position.set(x, h * 0.75, z + t / 2 + 0.02);
      this.szene.add(s);
    }
    this.kiste(-17.6, 2, -152.2, 1.4, 1.2, 1.4, M.gelbBlech);

    // Zerrissene Banner an den Wänden
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.4), new THREE.MeshStandardMaterial({ map: bannerTextur(i + (s > 0 ? 10 : 0)), transparent: true, side: THREE.DoubleSide, roughness: 0.9 }));
        banner.position.set(s * 29.9, 6.6, -150 - i * 14);
        banner.rotation.y = -s * Math.PI / 2;
        this.szene.add(banner);
        (this.banner ||= []).push(banner);
      }
    }
    // Lampen und Licht
    for (const [x, z] of [[-27, -160], [27, -160], [-27, -192], [27, -192]]) this.lampe(x, z, 7, false, x < 0 ? 1 : -1);
    for (const [x, z] of [[-18, -170], [18, -170]]) {
      const l = new THREE.PointLight(0xffa040, 18, 26, 1.6);
      l.position.set(x, 8, z);
      this.szene.add(l);
    }
    this.vorrat(-26, -166, 35);
    this.vorrat(26, -186, 35);

    // Der Stahlwächter wartet auf der Plattform
    this.stahlwaechter = new Stahlwaechter(this, new THREE.Vector3(0, 0.35, -172), { minX: -26, maxX: 26, minZ: -198, maxZ: -146 });
    this.boss = this.stahlwaechter;
    this.feinde.push(this.stahlwaechter);
    for (const m of this.stahlwaechter.trefferMeshes) this.trefferObjekte.push(m);
  }

  // ================================================================ Hintergrund
  baueHintergrund() {
    const M = this.M;
    // Glaskuppel-Gebäude hinter dem Vorplatz (wie im Konzeptbild)
    const basisGeo = new THREE.CylinderGeometry(19, 20, 9, 40);
    const basisUV = basisGeo.attributes.uv;
    for (let i = 0; i < basisUV.count; i++) basisUV.setXY(i, basisUV.getX(i) * 10, basisUV.getY(i) * 0.8);
    const basis = new THREE.Mesh(basisGeo, this.fassade(31));
    basis.position.set(-6, 4.5, -232);
    this.szene.add(basis);
    const kuppelMitte = new THREE.Vector3(-6, 9, -232);
    for (let i = 0; i < 16; i++) {
      const rippe = new THREE.Mesh(new THREE.TorusGeometry(18, 0.25, 6, 20, Math.PI / 2), M.metallDunkel);
      rippe.position.copy(kuppelMitte);
      rippe.rotation.y = (i / 16) * Math.PI * 2;
      this.szene.add(rippe);
    }
    const kuppelGlas = new THREE.Mesh(new THREE.SphereGeometry(17.9, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.glas);
    kuppelGlas.position.copy(kuppelMitte);
    this.szene.add(kuppelGlas);
    // Türme der Forschungsstadt
    const tuerme = [[30, -228, 8, 42], [44, -205, 10, 30], [-42, -214, 9, 36], [-40, -60, 10, 44], [42, -110, 12, 38], [-44, -140, 8, 50], [40, -20, 10, 32], [-38, 10, 9, 28]];
    tuerme.forEach(([x, z, b, h], i) => {
      const t = new THREE.Mesh(weltUV(new THREE.BoxGeometry(b, h, b), 12), this.fassade(40 + i));
      t.position.set(x, h / 2, z);
      this.szene.add(t);
      const antenne = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 6, 6), M.metallDunkel);
      antenne.position.set(x, h + 3, z);
      this.szene.add(antenne);
    });
  }

  // ================================================================ Versorgung
  vorrat(x, z, nachfuellen = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const kiste = new THREE.Mesh(box(0.8, 0.55, 0.55), this.M.metallDunkel);
    kiste.position.y = 0.28;
    const kreuzA = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.02), this.M.tuerkis);
    const kreuzB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.02), this.M.tuerkis);
    kreuzA.position.set(0, 0.3, 0.285);
    kreuzB.position.set(0, 0.3, 0.285);
    const deckelLicht = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 0.35), this.M.tuerkis);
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
      case 'strasse': {
        const rest = n('e1') + n('e2');
        return 'Durchquere die zerstörte Forschungsstadt.' + (rest ? ` (Gegner: ${rest})` : '');
      }
      case 'notstrom': return 'Aktiviere die Notstromversorgung im Generatorhof (rechts).';
      case 'welle': return `Halte die Stellung: Verteidigungseinheiten ausschalten (${n('e3')}).`;
      case 'eingang': return 'Betritt den Leitstand des Forschungszentrums.';
      case 'leitstand': return `Säubere den Leitstand (${n('e4')} Gegner).`;
      case 'koordinaten': return 'Berge die Koordinaten der Tiefbohranlage am Holotisch.';
      case 'vorplatz': return 'Verlasse den Leitstand über den Vorplatz.';
      case 'boss': return 'Besiege den Stahlwächter.';
      default: return 'Koordinaten der Tiefbohranlage gesichert.';
    }
  }

  nach(sekunden, fn) {
    this.timer.push({ t: sekunden, fn });
  }

  start(spieler) {
    this.spieler = spieler;
    umgebungStarten('regen');
    if (this.checkpoint === 'start') {
      this.funk('EINSATZLEITUNG', 'Rhyl, willkommen in Nullpunkt. Hier stand das Forschungszentrum der Tiefbohranlage. Jetzt ist es ein Friedhof.', 6500);
      this.nach(7, () => this.funk('TAVEN RHYL', 'Charmant. Ich hab schon an schlimmeren Orten Urlaub gemacht. Nicht an vielen, aber an ein paar.'));
      this.nach(1.5, () => this.hinweis('W A S D – Bewegen · Umschalt – Rennen · Maus – Kamera drehen', 7000));
    } else {
      this.funk('EINSATZLEITUNG', 'Checkpoint geladen. Weiter, Rhyl.', 3000);
    }
  }

  checkpointAnwenden(cp) {
    if (cp === 'start') return;
    for (const id of ['e1', 'e2', 'e3']) this.ausgeloest.add(id);
    // Einführung nicht noch einmal abspielen
    for (const h of ['sprung', 'zielen', 'waffen']) this.hinweiseGezeigt.add(h);
    this.generatorAn();
    this.torOeffnen(this.tor1, true);
    this.phase = 'eingang';
    this.spawn.set(0, 0, -88);
    if (cp === 'arena') {
      for (const id of ['e4', 'e5']) this.ausgeloest.add(id);
      this.holoMarker.visible = true;
      this.torOeffnen(this.tor2, true);
      this.phase = 'vorplatz';
      this.spawn.set(0, 0, -134);
    }
  }

  notstromAktivieren() {
    if (this.phase === 'strasse') {
      this.funk('TAVEN RHYL', 'Erst die Blechbüchsen da draußen. Dann der Papierkram.');
      spiele('warnung');
      return;
    }
    this.generatorAn();
    spiele('generator');
    this.spiel.kamera.schuetteln(0.3);
    this.phase = 'welle';
    this.funk('TAVEN RHYL', 'Strom ist an. Und natürlich hat das jemand gehört.');
    this.nach(1.2, () => this.ausloesen('e3'));
    this.nach(2.5, () => this.hinweis('Tipp: 2 – Plasmawerfer gegen Gruppen · F – Schildimpuls stößt Gegner zurück', 6000));
  }

  generatorAn() {
    this.generatorAktiv = true;
    for (const l of this.generatorLichter) {
      l.material.color.set(0x1fb8b2);
      l.material.emissive.set(0x22d8d2);
    }
    this.generatorSchirm.color.set(0x1fb8b2);
    this.generatorSchirm.emissive.set(0x22d8d2);
    this.hofLicht.color.set(0x40c0d0);
  }

  koordinatenBergen() {
    if (this.phase === 'leitstand') {
      this.funk('TAVEN RHYL', 'Erst aufräumen. Ich tippe nicht gern, während mir jemand in den Rücken schießt.');
      spiele('warnung');
      return;
    }
    this.phase = 'vorplatz';
    this.holoMarker.visible = true;
    this.holoMaterial.color.set(0x5ff6f0);
    this.holoRing.material.color.set(0x5ff6f0);
    this.spiel.checkpointErreicht?.('arena');
    this.funk('EINSATZLEITUNG', 'Koordinaten empfangen. Die Tiefbohranlage liegt jenseits des Vorplatzes … Moment. Bewegungsmelder auf dem Vorplatz. Etwas Großes.', 7000);
    this.nach(7.5, () => this.funk('TAVEN RHYL', 'Groß ist gut. Groß trifft man leichter.'));
    this.nach(1, () => this.torOeffnen(this.tor2));
    this.nach(2, () => this.ausloesen('e5'));
  }

  bossBeginn() {
    this.phase = 'boss';
    this.torSchliessen(this.tor2);
    umgebungStarten('regen');
    this.funk('EINSATZLEITUNG', 'Das ist ein Stahlwächter – schwerer Sicherheitsroboter! Ihre Waffen prallen an der Panzerung ab. Warten Sie, bis er seine Energiegeschütze auflädt.', 8000);
    this.nach(1.5, () => this.stahlwaechter.aktivieren());
    this.nach(4, () => this.hinweis('Panzerung: kaum Schaden · Beim Aufladen öffnet sich die Brust – dann auf den Kern schießen! · Q – Ausweichrolle gegen Stampfwellen', 8000));
  }

  bossPhase2() {
    this.funk('TAVEN RHYL', 'Er wird wütend. Gut. Ich auch.');
    this.nach(1.5, () => this.ausloesen('e6'));
  }

  bossBesiegt() {
    this.phase = 'sieg';
    for (const f of this.feinde) if (!f.zerstoert && f !== this.stahlwaechter) f.schaden(9999);
    this.nach(2.5, () => {
      this.spieler.siegen();
      spiele('erfolg');
      this.funk('TAVEN RHYL', 'Stahlwächter. Eher Schrottwächter.');
    });
    this.nach(6, () => this.funk('EINSATZLEITUNG', 'Gute Arbeit, Rhyl. Die Koordinaten sind gesichert – auf zur Tiefbohranlage.'));
    this.nach(10, () => this.spiel.levelGeschafft());
  }

  beiFeindZerstoert() {
    if (this.phase === 'strasse' && this.erledigt('e1') && !this.hinweiseGezeigt.has('waffen')) {
      this.hinweiseGezeigt.add('waffen');
      this.hinweis('R – Nachladen · 1 / 2 oder Mausrad – Waffe wechseln · F – Schildimpuls', 6000);
    }
  }

  // ================================================================ Update
  update(dt, spieler) {
    this.spieler = spieler;
    this.basisUpdate(dt, spieler);
    const z = spieler.position.z;

    // Zeitgesteuerte Ereignisse
    for (let i = this.timer.length - 1; i >= 0; i--) {
      this.timer[i].t -= dt;
      if (this.timer[i].t <= 0) {
        const fn = this.timer[i].fn;
        this.timer.splice(i, 1);
        fn();
      }
    }

    // Einführung
    if (z < -4 && !this.hinweiseGezeigt.has('sprung')) {
      this.hinweiseGezeigt.add('sprung');
      this.hinweis('Leertaste – über die Absperrung springen', 5000);
    }
    if (z < -14 && !this.hinweiseGezeigt.has('zielen')) {
      this.hinweiseGezeigt.add('zielen');
      this.ausloesen('e1');
      this.funk('EINSATZLEITUNG', 'Aufklärungsdrohnen! Das Verteidigungssystem hat Sie entdeckt.', 4500);
      this.hinweis('Rechte Maustaste – Zielen · Linke Maustaste – Schießen', 6000);
      this.nach(6.5, () => this.hinweis('Q – Ausweichrolle: Rolle aus der Schusslinie', 5000));
    }

    // Phasen
    switch (this.phase) {
      case 'strasse':
        if (z < -48) this.ausloesen('e2');
        if (this.erledigt('e1') && this.erledigt('e2')) {
          this.phase = 'notstrom';
          this.funk('EINSATZLEITUNG', 'Das Tor zum Leitstand hat keinen Strom. Die Notstromversorgung steht im Generatorhof rechts.', 6000);
        }
        break;
      case 'welle':
        if (this.erledigt('e3')) {
          this.phase = 'eingang';
          this.torOeffnen(this.tor1);
          this.spiel.checkpointErreicht?.('leitstand');
          this.funk('EINSATZLEITUNG', 'Tor offen. Die Koordinaten der Tiefbohranlage liegen im Holotisch des Leitstands.', 5500);
        }
        break;
      case 'eingang':
        if (z < -100) {
          this.phase = 'leitstand';
          this.ausloesen('e4');
          this.funk('TAVEN RHYL', 'Hübsche Kuppel. Etwas undicht.', 4000);
        }
        break;
      case 'leitstand':
        if (this.erledigt('e4')) {
          this.phase = 'koordinaten';
          this.hinweis('Gehe zum Holotisch in der Hallenmitte.', 4000);
        }
        break;
      case 'vorplatz':
        if (z < -146) this.bossBeginn();
        break;
    }

    // Tore
    for (const t of this.tore) {
      t.offen += Math.sign(t.ziel - t.offen) * Math.min(Math.abs(t.ziel - t.offen), dt * 0.5);
      t.gruppe.position.y = t.offen * (t.hoehe - 0.3);
      if (t.offen > 0.6) t.kollision.aus = true;
    }

    // Umgebung
    this.regen.update(dt, this.spiel.kameraObjekt.position);
    this.regen.hell.value = 0.75 + this.himmelBlitz.value * 2;
    this.gewitter.update(dt);
    this.vorraeteAktualisieren(dt, spieler);
    if (this.zufall() < dt * 18) {
      for (const f of this.feuerOrte) {
        this.spiel.effekte.partikelAusstossen(f.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 0, (Math.random() - 0.5) * 3)), 2, { farbe: 0xff7a20, tempo: 1.5, leben: 0.8, groesse: 0.35, schwerkraft: 4 });
      }
    }
    if (this.feuerLicht) this.feuerLicht.intensity = 10 + Math.sin(this.zeit * 17) * 2 + Math.sin(this.zeit * 7) * 2;
    if (!this.generatorAktiv) for (const l of this.generatorLichter) l.material.emissiveIntensity = Math.sin(this.zeit * 4) > 0 ? 1.8 : 0.3;
    this.holoGruppe.rotation.y += dt * 0.25;
    this.holoMaterial.opacity = (this.phase === 'koordinaten' ? 0.45 : 0.25) + Math.sin(this.zeit * 9) * 0.05;
    this.holoMarker.position.y = 1.6 + Math.sin(this.zeit * 3) * 0.15;
    if (this.banner) this.banner.forEach((b, i) => (b.rotation.x = Math.sin(this.zeit * 1.3 + i) * 0.06));

    // Spritzwasser beim Laufen
    const tempo = Math.hypot(spieler.geschwindigkeit.x, spieler.geschwindigkeit.z);
    if (spieler.amBoden && tempo > 2 && Math.random() < dt * tempo * 2.5) {
      this.spiel.effekte.partikelAusstossen(spieler.position.clone().setY(0.1), 3, { farbe: 0x8a9aa8, tempo: 2.2, leben: 0.35, groesse: 0.07, schwerkraft: -12 });
    }
  }

  entsorgen() {
    umgebungStoppen();
  }
}

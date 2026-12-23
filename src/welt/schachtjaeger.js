import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spiele } from '../kern/audio.js';
import { warnstreifenTextur } from './texturen.js';

// ---------------------------------------------------------------------------
// Endboss Level 3: SCHACHTJÄGER
// Vierarmiger Kletterroboter. Er lauert auf den Stahltürmen der unteren
// Aufzugsstation, feuert Plasmasalven und springt dann mit seinen
// Antriebsmodulen auf den Boden. Nach jeder Landung sind die überhitzten
// Antriebsmodule am Rücken offen und angreifbar – danach springt er zurück.
// Phase 2 (unter 50 %): schnellere Salven, zusätzliche Bodensprünge.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.08) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const v1 = new THREE.Vector3();

// Arme: Richtung (Gier) relativ zum Körper, Seite
const ARME = [
  { name: 'vl', phi: -0.75, x: 1.0, z: 0.8 },
  { name: 'hl', phi: 0.75, x: 1.0, z: -0.8 },
  { name: 'vr', phi: Math.PI + 0.75, x: -1.0, z: 0.8 },
  { name: 'hr', phi: Math.PI - 0.75, x: -1.0, z: -0.8 },
];

export class Schachtjaeger {
  constructor(level, anker, grenzen) {
    this.level = level;
    this.name = 'SCHACHTJÄGER';
    this.anker = anker; // Liste von Vector3 (Turmspitzen)
    this.grenzen = grenzen; // { minX, maxX, minZ, maxZ, hoehe, meiden: [{x,z,r}] }
    const faktor = level.spiel.schwierigkeit.feindLeben;
    this.lebenMax = 1500 * faktor;
    this.leben = this.lebenMax;
    this.radius = 2.4;
    this.aktiv = false;
    this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = 0;
    this.phase2 = false;
    this.zeit = 0;
    this.gier = 0;
    this.trefferMeshes = [];
    this.schockwellen = [];
    this.ankerIndex = 0;
    this.salven = 0;
    this.schuesse = 0;
    this.schussTimer = 0;
    this.extraSprung = false;
    this.sprung = null;
    this.ersterHinweis = false;

    this.m = {
      panzer: new THREE.MeshStandardMaterial({ color: 0x6a6e72, roughness: 0.45, metalness: 0.8 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: 0.55, metalness: 0.75 }),
      gelenk: new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.4, metalness: 0.85 }),
      warn: new THREE.MeshStandardMaterial({ map: warnstreifenTextur(), roughness: 0.6 }),
      auge: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff8a20, emissiveIntensity: 2.2 }),
      antrieb: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff7a10, emissiveIntensity: 0.6 }),
      licht: new THREE.MeshStandardMaterial({ color: 0xffb050, emissive: 0xff9a30, emissiveIntensity: 1.6 }),
    };

    this.wurzel = new THREE.Group();
    this.wurzel.visible = false;
    level.szene.add(this.wurzel);
    this.bauen();
    this.kollision = { x: 0, z: 0, r: 2.3, oben: 99, aus: true };
    level.kreise.push(this.kollision);

    this.markerGeo = new THREE.RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2);
    this.marker = new THREE.Mesh(this.markerGeo, new THREE.MeshBasicMaterial({ color: 0xff4020, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.marker.visible = false;
    level.szene.add(this.marker);
    // Feste Lichtquelle am Körper (Anzahl der Lichter bleibt konstant)
    this.kernLicht = new THREE.PointLight(0xff9a40, 0, 16, 1.6);
    this.kernLicht.position.set(0, 0.2, 2);
    this.koerper.add(this.kernLicht);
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

  gelenk(eltern, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    eltern.add(g);
    return g;
  }

  bauen() {
    const m = this.m;
    const K = (this.koerper = this.gelenk(this.wurzel, 0, 3.2, 0));
    // Rumpf
    const rumpf = this.teil(K, new THREE.SphereGeometry(1.3, 18, 12), m.panzer, 0, 0, 0);
    rumpf.scale.set(1.25, 0.72, 1.45);
    this.teil(K, box(2.2, 0.35, 2.2, 0.12), m.dunkel, 0, 0.75, -0.1);
    this.teil(K, box(1.4, 0.25, 1.6, 0.08), m.panzer, 0, 1.0, -0.2);
    this.teil(K, new THREE.BoxGeometry(2.25, 0.12, 0.5), m.warn, 0, 0.75, 0.9, false);
    // Kopf mit Augen (wie im Bild: mehrere orange Linsen)
    const kopf = this.gelenk(K, 0, 0.15, 1.55);
    this.kopf = kopf;
    this.teil(kopf, box(1.3, 0.8, 0.9, 0.15), m.dunkel, 0, 0, 0);
    this.teil(kopf, new THREE.SphereGeometry(0.28, 14, 10), m.auge, 0, 0.05, 0.42, false);
    for (const [x, y, r] of [[-0.42, 0.18, 0.13], [0.42, 0.18, 0.13], [-0.38, -0.18, 0.09], [0.38, -0.18, 0.09]]) this.teil(kopf, new THREE.SphereGeometry(r, 10, 8), m.auge, x, y, 0.4, false);
    this.teil(kopf, new THREE.CylinderGeometry(0.1, 0.12, 0.7, 8), m.gelenk, 0.5, -0.38, 0.35, false).rotation.x = Math.PI / 2;
    this.muendung = this.gelenk(kopf, 0.5, -0.38, 0.75);

    // Antriebsmodule am Rücken (Schwachstellen nach der Landung)
    this.antriebe = [];
    this.klappen = [];
    for (const s of [-1, 1]) {
      const a = this.gelenk(K, s * 0.95, 0.25, -1.55);
      this.teil(a, new THREE.CylinderGeometry(0.5, 0.55, 1.2, 14), m.dunkel, 0, 0, 0).rotation.x = Math.PI / 2;
      const duese = this.teil(a, new THREE.CylinderGeometry(0.42, 0.3, 0.45, 14), m.antrieb, 0, 0, -0.75);
      duese.rotation.x = Math.PI / 2;
      duese.userData.antrieb = true;
      const ring = this.teil(a, new THREE.TorusGeometry(0.5, 0.07, 6, 18), m.antrieb, 0, 0, -0.35);
      ring.userData.antrieb = true;
      // Panzerklappe über der Düse
      const scharnier = this.gelenk(a, 0, 0.55, -0.1);
      this.teil(scharnier, box(1.2, 0.15, 1.5, 0.05), m.panzer, 0, 0, -0.4);
      scharnier.userData.seite = s;
      this.klappen.push(scharnier);
      this.antriebe.push(a);
    }

    // Vier Kletterarme (zugleich Beine)
    this.arme = {};
    for (const a of ARME) {
      const schulter = this.gelenk(K, a.x, 0.05, a.z);
      schulter.rotation.y = a.phi;
      this.teil(schulter, new THREE.SphereGeometry(0.38, 12, 10), m.gelenk, 0, 0, 0);
      const heber = this.gelenk(schulter, 0, 0, 0);
      this.teil(heber, box(3.2, 0.55, 0.6, 0.1), m.panzer, 1.6, 0, 0);
      this.teil(heber, box(2.4, 0.2, 0.64, 0.04), m.dunkel, 1.5, 0.3, 0, false);
      this.teil(heber, new THREE.BoxGeometry(0.4, 0.12, 0.66), m.licht, 2.6, 0.32, 0, false);
      const ellbogen = this.gelenk(heber, 3.2, 0, 0);
      this.teil(ellbogen, new THREE.SphereGeometry(0.34, 12, 10), m.gelenk, 0, 0, 0);
      this.teil(ellbogen, box(4.3, 0.45, 0.5, 0.08), m.panzer, 2.15, 0, 0);
      this.teil(ellbogen, new THREE.CylinderGeometry(0.08, 0.08, 3.2, 6), m.gelenk, 1.8, 0.32, 0, false).rotation.z = Math.PI / 2;
      // Klaue
      const klaue = this.gelenk(ellbogen, 4.35, 0, 0);
      for (const s of [-1, 1]) {
        const finger = this.gelenk(klaue, 0, 0, s * 0.15);
        finger.rotation.y = s * 0.3;
        this.teil(finger, new THREE.ConeGeometry(0.14, 0.9, 6), m.dunkel, 0.4, 0, 0, false).rotation.z = -Math.PI / 2;
      }
      this.arme[a.name] = { schulter, heber, ellbogen, klaue };
    }
  }

  mittelpunkt(ziel) {
    return this.koerper.getWorldPosition(ziel);
  }

  get offen() {
    return this.zustand === 'gelandet';
  }

  get statusText() {
    if (this.zustand === 'gelandet') return '◆ ANTRIEBSMODULE ÜBERHITZT – RÜCKEN ANGREIFBAR ◆';
    if (this.zustand === 'lauern' || this.zustand === 'absprung' || this.zustand === 'auftritt') return 'KLETTERT – PANZERUNG AKTIV';
    return 'PANZERUNG AKTIV';
  }

  // --------------------------------------------------------------- Schaden
  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || this.zustand === 'tod' || this.zustand === 'auftritt') return null;
    const antrieb = optionen.mesh?.userData.antrieb;
    const offen = this.zustand === 'gelandet';
    let faktor, art;
    if (antrieb) {
      faktor = offen ? 2.5 : 0.25;
      art = offen ? 'schwach' : 'panzer';
    } else if (optionen.flaeche) {
      faktor = offen ? 0.9 : 0.2;
      art = 'treffer';
    } else {
      faktor = 0.12;
      art = 'panzer';
      if (punkt && Math.random() < 0.5) this.level.spiel.effekte.partikelAusstossen(punkt, 4, { farbe: 0xdddddd, tempo: 5, leben: 0.25, groesse: 0.06 });
    }
    this.leben -= menge * faktor;
    if (art === 'schwach') this.m.antrieb.emissiveIntensity = 9;
    if (!this.phase2 && this.leben < this.lebenMax * 0.5) {
      this.phase2 = true;
      this.level.bossPhase2?.();
    }
    if (this.leben <= 0) {
      this.leben = 0;
      this.sterben();
      return 'kill';
    }
    return art;
  }

  sterben() {
    this.wechsel('tod');
    spiele('boss_tod');
    this.marker.visible = false;
    // Stirbt er in der Luft oder auf dem Turm, fällt er zu Boden
    this.fallStart = this.wurzel.position.clone();
  }

  // --------------------------------------------------------------- Ablauf
  aktivieren() {
    if (this.aktiv) return;
    this.aktiv = true;
    this.wurzel.visible = true;
    const ziel = this.anker[this.ankerIndex];
    this.sprung = { start: ziel.clone().setY(ziel.y + 45), ziel: ziel.clone(), dauer: 1.6, bogen: 0 };
    this.wurzel.position.copy(this.sprung.start);
    this.wechsel('auftritt');
    spiele('boss_erwachen');
  }

  wechsel(zustand) {
    this.zustand = zustand;
    this.zustandZeit = 0;
    if (zustand === 'lauern') {
      this.salven = this.phase2 ? 3 : 2;
      this.schussTimer = 0.8;
      this.schuesse = 0;
    }
    if (zustand === 'gelandet' && !this.ersterHinweis) {
      this.ersterHinweis = true;
      this.level.hinweis('Die Antriebsmodule am Rücken glühen – jetzt von hinten auf die Düsen schießen!', 6000);
    }
  }

  // Landepunkt in der Nähe des Spielers (nicht im Gebäude, nicht im Turm)
  landepunkt(spieler, genau) {
    const g = this.grenzen;
    for (let i = 0; i < 12; i++) {
      const w = Math.random() * Math.PI * 2;
      const r = genau ? Math.random() * 1.5 : 3.5 + Math.random() * 3;
      const p = new THREE.Vector3(spieler.position.x + Math.cos(w) * r, g.hoehe, spieler.position.z + Math.sin(w) * r);
      p.x = klemme(p.x, g.minX, g.maxX);
      p.z = klemme(p.z, g.minZ, g.maxZ);
      if (g.meiden.every((m) => Math.hypot(p.x - m.x, p.z - m.z) > m.r + 2.5)) return p;
    }
    return new THREE.Vector3((g.minX + g.maxX) / 2, g.hoehe, (g.minZ + g.maxZ) / 2);
  }

  springen(ziel, dauer, bogen) {
    this.sprung = { start: this.wurzel.position.clone(), ziel, dauer, bogen };
    this.kollision.aus = true;
    spiele('boss_laden');
  }

  zumSpieler(spieler, dt, tempo = 4) {
    const soll = Math.atan2(spieler.position.x - this.wurzel.position.x, spieler.position.z - this.wurzel.position.z);
    let d = soll - this.gier;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.gier += klemme(d, -tempo * dt, tempo * dt);
  }

  // Sprung entlang einer Parabel; liefert true bei Landung
  sprungAktualisieren() {
    const s = this.sprung;
    const t = klemme(this.zustandZeit / s.dauer, 0, 1);
    const p = this.wurzel.position;
    p.lerpVectors(s.start, s.ziel, t);
    p.y += s.bogen * 4 * t * (1 - t);
    return t >= 1;
  }

  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit;
    const fx = this.level.spiel.effekte;
    const kamera = this.level.spiel.kamera;
    // Zielpose: heben (Oberarm), knick (Unterarm), koerperY, neigung
    let heben = 0.5, knick = 2.05, koerperY = 3.2, neigung = 0, antriebGlut = 0.6, klappeAuf = 0;
    let daempfung = 8;
    const schlagArm = { name: null, heben: 0, knick: 0 };

    switch (this.zustand) {
      case 'ruhe':
        return;
      case 'auftritt': {
        // Lässt sich von oben auf den ersten Turm fallen
        heben = 0.9; knick = 1.2; koerperY = 3.6;
        antriebGlut = 3;
        if (Math.random() < dt * 30) fx.partikelAusstossen(this.mittelpunkt(v1.clone()).add(new THREE.Vector3(0, 0, -1.6)), 2, { farbe: 0xffa040, tempo: 3, leben: 0.4, groesse: 0.2, schwerkraft: 4 });
        if (this.sprungAktualisieren()) {
          kamera.schuetteln(0.9);
          spiele('boss_stampfen');
          fx.partikelAusstossen(this.wurzel.position.clone().setY(this.wurzel.position.y + 0.3), 40, { farbe: 0x9aa4ac, tempo: 8, leben: 0.8, groesse: 0.3, schwerkraft: -6 });
          this.wechsel('lauern');
        }
        this.zumSpieler(spieler, dt, 2);
        break;
      }
      case 'lauern': {
        // Auf der Turmspitze: Plasmasalven auf den Spieler
        this.zumSpieler(spieler, dt, 2.5);
        heben = 0.35 + Math.sin(this.zeit * 2) * 0.04; knick = 2.25; koerperY = 2.6;
        neigung = 0.25;
        this.schussTimer -= dt;
        if (this.schussTimer <= 0 && this.salven > 0) {
          const salvenGroesse = this.phase2 ? 6 : 4;
          if (this.schuesse < salvenGroesse) {
            this.schussTimer = this.phase2 ? 0.16 : 0.22;
            this.schuesse++;
            const o = this.muendung.getWorldPosition(new THREE.Vector3());
            const ziel = spieler.position.clone().setY(spieler.position.y + 1);
            ziel.addScaledVector(spieler.geschwindigkeit, o.distanceTo(ziel) / 20 * 0.7);
            ziel.x += (Math.random() - 0.5) * 1.4;
            ziel.z += (Math.random() - 0.5) * 1.4;
            this.level.feuern(o, ziel, { tempo: 20, schaden: 9, farbe: 0xff8a20, groesse: 0.22, leben: 4 });
            this.level.spiel.effekte.muendungsfeuer(o, ziel.clone().sub(o).normalize());
            spiele('boss_schuss');
          } else {
            this.schuesse = 0;
            this.salven--;
            this.schussTimer = this.phase2 ? 1.0 : 1.5;
          }
        }
        if (this.salven <= 0 && this.schussTimer <= 0) {
          this.wechsel('anlauf');
        }
        break;
      }
      case 'anlauf': {
        // Duckt sich, Düsen heizen auf – gleich springt er
        this.zumSpieler(spieler, dt, 3);
        heben = 0.15; knick = 2.5; koerperY = 1.8; neigung = 0.35;
        antriebGlut = 1 + t * 5;
        if (Math.random() < dt * 30) for (const a of this.antriebe) fx.partikelAusstossen(a.localToWorld(new THREE.Vector3(0, 0, -1)), 1, { farbe: 0xffa040, tempo: 2, leben: 0.3, groesse: 0.18, schwerkraft: 0 });
        if (t > 0.8) {
          const ziel = this.landepunkt(spieler, this.phase2 && Math.random() < 0.4);
          this.springen(ziel, 1.35, 9);
          this.marker.position.copy(ziel).setY(ziel.y + 0.06);
          this.marker.scale.setScalar(3.6);
          this.marker.visible = true;
          this.wechsel('flug');
        }
        break;
      }
      case 'flug': {
        heben = 0.9; knick = 1.0; koerperY = 3.4; neigung = -0.2;
        antriebGlut = 5;
        this.zumSpieler(spieler, dt, 3);
        this.marker.material.opacity = 0.4 + Math.abs(Math.sin(this.zeit * 12)) * 0.5;
        if (Math.random() < dt * 40) for (const a of this.antriebe) fx.partikelAusstossen(a.localToWorld(new THREE.Vector3(0, 0, -1)), 2, { farbe: 0xffb050, tempo: 4, leben: 0.35, groesse: 0.25, schwerkraft: 6 });
        if (this.sprungAktualisieren()) this.landen(spieler);
        break;
      }
      case 'gelandet': {
        // Verwundbar: Klappen offen, Düsen glühen und dampfen
        heben = 0.55; knick = 2.0; koerperY = 2.7; neigung = 0.1;
        klappeAuf = 1;
        antriebGlut = 3 + Math.sin(this.zeit * 14) * 1.2;
        if (Math.random() < dt * 20) for (const a of this.antriebe) fx.partikelAusstossen(a.localToWorld(new THREE.Vector3(0, 0.3, -1)), 1, { farbe: 0x9aa0a8, tempo: 1.5, leben: 1.2, groesse: 0.45, schwerkraft: 3 });
        this.zumSpieler(spieler, dt, 1.2);
        // Klauenschlag, wenn der Spieler nah ist
        const nah = Math.hypot(spieler.position.x - this.wurzel.position.x, spieler.position.z - this.wurzel.position.z) < 7;
        if (nah && !this.schlag && t > 0.6) this.schlag = { zeit: 0, getroffen: false };
        if (this.schlag) {
          this.schlag.zeit += dt;
          const s = this.schlag.zeit;
          schlagArm.name = 'vl';
          if (s < 0.55) {
            schlagArm.heben = 1.2;
            schlagArm.knick = 0.9;
          } else {
            schlagArm.heben = 0.1;
            schlagArm.knick = 1.6;
            daempfung = 22;
            if (!this.schlag.getroffen) {
              this.schlag.getroffen = true;
              spiele('boss_stampfen');
              kamera.schuetteln(0.5);
              const klaue = this.arme.vl.klaue.getWorldPosition(new THREE.Vector3());
              if (Math.hypot(spieler.position.x - klaue.x, spieler.position.z - klaue.z) < 3.6 && !spieler.tot) {
                const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
                spieler.schaden(22, klaue);
                if (!geschuetzt) this.level.spiel.hud.schaden();
              }
              fx.partikelAusstossen(klaue.setY(this.wurzel.position.y + 0.3), 20, { farbe: 0x9aa4ac, tempo: 6, leben: 0.6, groesse: 0.25, schwerkraft: -8 });
            }
          }
        }
        if (t > (this.phase2 ? 3.0 : 3.8)) {
          this.schlag = null;
          if (this.phase2 && !this.extraSprung) {
            // Phase 2: noch ein Bodensprung direkt hinterher
            this.extraSprung = true;
            this.wechsel('anlauf');
          } else {
            this.extraSprung = false;
            let i = this.ankerIndex;
            while (i === this.ankerIndex) i = Math.floor(Math.random() * this.anker.length);
            this.ankerIndex = i;
            this.springen(this.anker[i].clone(), 1.5, 8);
            this.wechsel('absprung');
          }
        }
        break;
      }
      case 'absprung': {
        heben = 0.9; knick = 1.0; koerperY = 3.4;
        antriebGlut = 5;
        this.zumSpieler(spieler, dt, 3);
        if (Math.random() < dt * 40) for (const a of this.antriebe) fx.partikelAusstossen(a.localToWorld(new THREE.Vector3(0, 0, -1)), 2, { farbe: 0xffb050, tempo: 4, leben: 0.35, groesse: 0.25, schwerkraft: 6 });
        if (this.sprungAktualisieren()) {
          spiele('boss_schritt');
          kamera.schuetteln(0.3);
          this.wechsel('lauern');
        }
        break;
      }
      case 'tod': {
        const a = klemme(t / 1.2, 0, 1);
        // Herunterfallen auf den Boden
        if (this.fallStart && this.fallStart.y > this.grenzen.hoehe + 0.5) {
          this.wurzel.position.y = this.fallStart.y + (this.grenzen.hoehe - this.fallStart.y) * a * a;
        }
        heben = 0.6 + a * 0.3; knick = 0.8; koerperY = 3.2 - a * 2.2; neigung = 0.5 * a;
        antriebGlut = Math.random() * 4 * (1 - t / 4);
        daempfung = 4;
        if (Math.random() < dt * 7 && t < 3.5) {
          fx.explosion(this.mittelpunkt(new THREE.Vector3()).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random(), (Math.random() - 0.5) * 3)), 0xff8a2a, 0.7);
          spiele('explosion');
          kamera.schuetteln(0.3);
        }
        if (t > 3.6 && !this.zerstoert) {
          this.zerstoert = true;
          fx.explosion(this.mittelpunkt(new THREE.Vector3()), 0xffa040, 2.2);
          kamera.schuetteln(1);
          spiele('explosion');
          this.kollision.aus = true;
          this.level.bossBesiegt?.();
        }
        break;
      }
    }

    // Pose anwenden
    const k = 1 - Math.exp(-daempfung * dt);
    for (const a of ARME) {
      const arm = this.arme[a.name];
      const istSchlag = schlagArm.name === a.name;
      const hz = istSchlag ? schlagArm.heben : heben + (a.z < 0 ? 0.05 : 0);
      const kz = istSchlag ? schlagArm.knick : knick;
      arm.heber.rotation.z += (hz - arm.heber.rotation.z) * k;
      arm.ellbogen.rotation.z += (-kz - arm.ellbogen.rotation.z) * k;
      arm.klaue.rotation.z = -arm.ellbogen.rotation.z * 0.3;
    }
    this.koerper.position.y += (koerperY - this.koerper.position.y) * k;
    this.koerper.rotation.x += (neigung - this.koerper.rotation.x) * k;
    this.wurzel.rotation.y = this.gier;
    this.m.antrieb.emissiveIntensity += (antriebGlut - this.m.antrieb.emissiveIntensity) * Math.min(1, dt * 6);
    this.kernLicht.intensity = this.zustand === 'tod' ? 0 : 12;
    for (const kl of this.klappen) {
      const soll = klappeAuf ? -1.6 : 0;
      kl.rotation.x += (soll - kl.rotation.x) * Math.min(1, dt * 6);
    }
    const w = this.wurzel.position;
    this.kollision.x = w.x;
    this.kollision.z = w.z;
    this.schockwellenAktualisieren(dt, spieler);
  }

  landen(spieler) {
    const p = this.wurzel.position;
    this.marker.visible = false;
    this.kollision.aus = false;
    const fx = this.level.spiel.effekte;
    spiele('boss_stampfen');
    spiele('steinschlag');
    this.level.spiel.kamera.schuetteln(1.0);
    fx.partikelAusstossen(p.clone().setY(p.y + 0.4), 60, { farbe: 0x9aa4ac, tempo: 9, leben: 0.9, groesse: 0.35, schwerkraft: -8 });
    if (Math.hypot(spieler.position.x - p.x, spieler.position.z - p.z) < 3.6 && !spieler.tot && spieler.position.y < p.y + 2) {
      const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
      spieler.schaden(30, p);
      if (!geschuetzt) this.level.spiel.hud.schaden();
    }
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.13, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.copy(p).setY(p.y + 0.08);
    this.level.szene.add(mesh);
    this.schockwellen.push({ mesh, radius: 1, getroffen: false });
    this.wechsel('gelandet');
  }

  schockwellenAktualisieren(dt, spieler) {
    for (let i = this.schockwellen.length - 1; i >= 0; i--) {
      const s = this.schockwellen[i];
      s.radius += dt * 13;
      s.mesh.scale.set(s.radius, s.radius, 1 + s.radius * 0.3);
      s.mesh.material.opacity = Math.max(0, 1 - s.radius / 14);
      const d = Math.hypot(spieler.position.x - s.mesh.position.x, spieler.position.z - s.mesh.position.z);
      if (!s.getroffen && Math.abs(d - s.radius) < 0.8 && spieler.position.y < s.mesh.position.y + 0.5) {
        s.getroffen = true;
        const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
        spieler.schaden(18, s.mesh.position);
        if (!geschuetzt) this.level.spiel.hud.schaden();
      }
      if (s.radius > 14) {
        this.level.szene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        this.schockwellen.splice(i, 1);
      }
    }
  }
}

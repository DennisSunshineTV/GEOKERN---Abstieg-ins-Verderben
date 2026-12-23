import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spiele } from '../kern/audio.js';
import { warnstreifenTextur } from './texturen.js';

// ---------------------------------------------------------------------------
// Endboss Level 1: STAHLWÄCHTER
// Schwer gepanzerter Sicherheitsroboter (ca. 6,5 m). Die Panzerung hält fast
// alles ab. Sobald er seine Energiegeschütze auflädt, öffnet sich die
// Brustpanzerung: Der glühende Kern und die Geschützmündungen werden zu
// Schwachstellen – auch kurz danach, solange er überhitzt ist.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.08) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const glocke = (t) => Math.sin(Math.PI * klemme(t, 0, 1));
const v1 = new THREE.Vector3();

export class Stahlwaechter {
  constructor(level, ort, grenzen) {
    this.level = level;
    this.name = 'STAHLWÄCHTER';
    this.grenzen = grenzen; // { minX, maxX, minZ, maxZ }
    const faktor = level.spiel.schwierigkeit.feindLeben;
    this.lebenMax = 1500 * faktor;
    this.leben = this.lebenMax;
    this.radius = 2.3;
    this.aktiv = false;
    this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = 0;
    this.phase2 = false;
    this.schussZaehler = 0;
    this.schussTimer = 0;
    this.gier = 0;
    this.laufPhase = 0;
    this.zeit = 0;
    this.trefferMeshes = [];
    this.schockwellen = [];
    this.ersterLadeHinweis = false;
    this.armSeite = 1;

    this.m = {
      panzer: new THREE.MeshStandardMaterial({ color: 0x55585a, roughness: 0.55, metalness: 0.7 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x2c2e30, roughness: 0.6, metalness: 0.7 }),
      rost: new THREE.MeshStandardMaterial({ color: 0x6a5a42, roughness: 0.8, metalness: 0.5 }),
      warn: new THREE.MeshStandardMaterial({ map: warnstreifenTextur(), roughness: 0.6 }),
      kern: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff8a20, emissiveIntensity: 2 }),
      muendung: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff8a20, emissiveIntensity: 1 }),
      licht: new THREE.MeshStandardMaterial({ color: 0xffb050, emissive: 0xff9a30, emissiveIntensity: 1.8 }),
    };
    this.m.warn.map.repeat.set(2, 1);

    this.wurzel = new THREE.Group();
    this.wurzel.position.copy(ort);
    this.wurzel.scale.setScalar(1.3); // ca. 8 m hoch
    level.szene.add(this.wurzel);
    this.bauen();
    this.kollision = { x: ort.x, z: ort.z, r: 2.4, oben: 99, aus: false };
    level.kreise.push(this.kollision);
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
    const G = (this.g = {});
    G.becken = this.gelenk(this.wurzel, 0, 3.0, 0);
    this.teil(G.becken, box(1.9, 0.7, 1.2), m.dunkel, 0, 0, 0);
    this.teil(G.becken, box(0.8, 0.5, 0.3), m.panzer, 0, -0.1, 0.62);

    // Beine
    for (const s of [-1, 1]) {
      const o = this.gelenk(G.becken, s * 0.85, -0.15, 0);
      this.teil(o, box(0.8, 1.45, 0.95), m.panzer, 0, -0.7, 0);
      this.teil(o, box(0.86, 0.5, 0.2), m.warn, 0, -0.5, 0.48, false);
      const k = this.gelenk(o, 0, -1.4, 0);
      this.teil(k, box(0.75, 0.6, 0.45), m.panzer, 0, 0, 0.35);
      this.teil(k, box(0.7, 1.3, 0.8), m.dunkel, 0, -0.65, 0);
      this.teil(k, box(0.6, 0.15, 0.05), m.licht, 0, -0.3, 0.42, false);
      const f = this.gelenk(k, 0, -1.25, 0);
      this.teil(f, box(1.05, 0.32, 1.55), m.panzer, 0, -0.1, 0.25);
      this.teil(f, box(0.9, 0.2, 0.4), m.dunkel, 0, 0.05, -0.45);
      G['oberschenkel' + (s > 0 ? 'L' : 'R')] = o;
      G['knie' + (s > 0 ? 'L' : 'R')] = k;
      G['fuss' + (s > 0 ? 'L' : 'R')] = f;
    }

    // Rumpf
    G.rumpf = this.gelenk(G.becken, 0, 0.35, 0);
    this.teil(G.rumpf, box(2.5, 1.9, 1.5, 0.15), m.panzer, 0, 1.05, -0.05);
    this.teil(G.rumpf, box(1.4, 0.8, 0.4), m.dunkel, 0, 0.35, 0.65);
    this.teil(G.rumpf, box(2.2, 0.3, 0.3), m.rost, 0, 1.9, 0.55);
    // Glühender Energiekern (Schwachstelle)
    this.kern = this.teil(G.rumpf, new THREE.CylinderGeometry(0.42, 0.42, 1.0, 20), m.kern, 0, 1.1, 0.62);
    this.kern.userData.schwachstelle = true;
    for (let i = 0; i < 5; i++) this.teil(G.rumpf, new THREE.TorusGeometry(0.44, 0.035, 6, 20), m.dunkel, 0, 0.7 + i * 0.2, 0.62, false).rotation.x = Math.PI / 2;
    this.kernLicht = new THREE.PointLight(0xff8a20, 4, 9, 2);
    this.kernLicht.position.set(0, 1.1, 1.3);
    G.rumpf.add(this.kernLicht);
    // Brustplatten, die sich beim Aufladen öffnen
    this.platten = [];
    for (const s of [-1, 1]) {
      const p = this.teil(G.rumpf, box(0.62, 1.35, 0.28), m.panzer, s * 0.31, 1.1, 0.98);
      this.teil(p, box(0.08, 0.8, 0.05), m.licht, s * -0.22, 0, 0.15, false);
      p.userData.basisX = s * 0.31;
      p.userData.seite = s;
      this.platten.push(p);
    }
    // Kopf
    G.kopf = this.gelenk(G.rumpf, 0, 2.15, 0.15);
    this.teil(G.kopf, box(0.62, 0.5, 0.6), m.panzer, 0, 0.2, 0);
    this.visier = this.teil(G.kopf, box(0.45, 0.1, 0.05), m.licht, 0, 0.22, 0.31, false);
    for (const s of [-1, 1]) this.teil(G.kopf, new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6), m.dunkel, s * 0.2, 0.6, -0.1, false);
    // Schultern und Arme
    for (const s of [-1, 1]) {
      const seite = s > 0 ? 'L' : 'R';
      const schulter = this.gelenk(G.rumpf, s * 1.75, 1.55, 0);
      this.teil(schulter, box(1.2, 1.3, 1.35, 0.12), m.panzer, s * 0.15, 0.35, 0);
      this.teil(schulter, box(1.25, 0.25, 0.6), m.warn, s * 0.15, 0.6, 0.45, false);
      this.teil(schulter, box(0.2, 0.5, 0.06), m.licht, s * 0.5, 0.3, 0.68, false);
      this.teil(schulter, box(0.6, 1.45, 0.65), m.dunkel, 0, -0.75, 0);
      const ellbogen = this.gelenk(schulter, 0, -1.5, 0);
      this.teil(ellbogen, new THREE.SphereGeometry(0.36, 12, 10), m.dunkel, 0, 0, 0);
      this.teil(ellbogen, box(0.85, 1.55, 0.85), m.panzer, 0, -0.75, 0);
      this.teil(ellbogen, box(0.9, 0.12, 0.9), m.rost, 0, -0.2, 0, false);
      // Energiegeschütz am Unterarm
      this.teil(ellbogen, new THREE.CylinderGeometry(0.17, 0.2, 1.2, 12), m.dunkel, s * 0.48, -0.9, 0.15);
      const muendung = this.teil(ellbogen, new THREE.CylinderGeometry(0.15, 0.15, 0.12, 14), m.muendung, s * 0.48, -1.55, 0.15);
      muendung.userData.schwachstelle = true;
      // Klauenhand
      const hand = this.gelenk(ellbogen, 0, -1.6, 0);
      this.teil(hand, box(0.6, 0.35, 0.5), m.dunkel, 0, -0.1, 0);
      for (const [x, z] of [[-0.2, 0.15], [0, 0.18], [0.2, 0.15], [0, -0.2]]) {
        const finger = this.gelenk(hand, x, -0.25, z);
        this.teil(finger, box(0.13, 0.5, 0.14), m.panzer, 0, -0.22, 0, false);
        finger.rotation.x = z > 0 ? 0.3 : -0.3;
      }
      G['schulter' + seite] = schulter;
      G['ellbogen' + seite] = ellbogen;
      G['muendung' + seite] = muendung;
    }
    this.wurzel.traverse((o) => o.isMesh && (o.castShadow = true));
  }

  mittelpunkt(ziel) {
    return this.g.rumpf.localToWorld(ziel.set(0, 1.1, 0.3));
  }

  get offen() {
    return this.zustand === 'laden' || this.zustand === 'feuern' || this.zustand === 'ueberhitzt';
  }

  // --------------------------------------------------------------- Schaden
  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || this.zustand === 'tod') return null;
    const schwach = optionen.mesh?.userData.schwachstelle;
    let faktor;
    let art;
    if (schwach) {
      faktor = this.offen ? 2.5 : 0.3;
      art = this.offen ? 'schwach' : 'panzer';
    } else if (optionen.flaeche) {
      faktor = this.offen ? 0.9 : 0.25;
      art = 'treffer';
    } else {
      faktor = 0.15;
      art = 'panzer';
    }
    this.leben -= menge * faktor;
    if (art === 'panzer' && punkt && Math.random() < 0.5) {
      this.level.spiel.effekte.partikelAusstossen(punkt, 4, { farbe: 0xdddddd, tempo: 5, leben: 0.25, groesse: 0.06 });
    }
    if (art === 'schwach') this.kern.material.emissiveIntensity = 8;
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
    this.zustand = 'tod';
    this.zustandZeit = 0;
    spiele('boss_tod');
    for (const p of this.schockwellen) this.level.szene.remove(p.mesh);
    this.schockwellen = [];
  }

  // --------------------------------------------------------------- Ablauf
  aktivieren() {
    if (this.aktiv) return;
    this.aktiv = true;
    this.wechsel('erwachen');
    spiele('boss_erwachen');
  }

  wechsel(zustand) {
    this.zustand = zustand;
    this.zustandZeit = 0;
    if (zustand === 'laden') {
      spiele('boss_laden');
      if (!this.ersterLadeHinweis) {
        this.ersterLadeHinweis = true;
        this.level.hinweis('Die Brustpanzerung öffnet sich – ziele auf den glühenden Kern und die Geschützmündungen!', 6000);
      }
    }
    if (zustand === 'feuern') {
      this.schussZaehler = this.phase2 ? 16 : 10;
      this.schussTimer = 0;
    }
  }

  naechsteAktion(spieler) {
    const abstand = this.horizontalAbstand(spieler);
    if (abstand < 6.5 && Math.random() < 0.8) this.wechsel('stampfen');
    else if (Math.random() < 0.72 || abstand > 16) this.wechsel('laden');
    else this.wechsel('gehen');
  }

  horizontalAbstand(spieler) {
    return Math.hypot(spieler.position.x - this.wurzel.position.x, spieler.position.z - this.wurzel.position.z);
  }

  zumSpielerDrehen(spieler, dt, tempo) {
    const soll = Math.atan2(spieler.position.x - this.wurzel.position.x, spieler.position.z - this.wurzel.position.z);
    let d = soll - this.gier;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.gier += klemme(d, -tempo * dt, tempo * dt);
    this.wurzel.rotation.y = this.gier;
  }

  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit;
    const G = this.g;
    const p = {}; // Zielpose
    const setze = (n, x = 0, y = 0, z = 0) => (p[n] = [x, y, z]);
    let beckenY = 3.0;
    let daempfung = 6;
    const tempoFaktor = this.phase2 ? 1.35 : 1;

    switch (this.zustand) {
      case 'ruhe': {
        // Kniend, abgeschaltet
        beckenY = 1.75;
        setze('oberschenkelL', -1.5, 0, 0.1); setze('knieL', 1.5);
        setze('oberschenkelR', 0.15, 0, -0.1); setze('knieR', 1.85);
        setze('rumpf', 0.45); setze('kopf', 0.4);
        setze('schulterL', 0.2, 0, 0.15); setze('ellbogenL', -0.4);
        setze('schulterR', 0.3, 0, -0.15); setze('ellbogenR', -0.3);
        this.kern.material.emissiveIntensity = 0.3 + Math.sin(this.zeit) * 0.1;
        this.visier.material.emissiveIntensity = 0.1;
        daempfung = 20;
        break;
      }
      case 'erwachen': {
        const a = klemme((t - 0.8) / 2.2, 0, 1);
        beckenY = 1.75 + a * 1.25;
        setze('oberschenkelL', -1.5 * (1 - a), 0, 0.1); setze('knieL', 1.5 * (1 - a));
        setze('oberschenkelR', 0.15 * (1 - a), 0, -0.1); setze('knieR', 1.85 * (1 - a));
        setze('rumpf', 0.45 * (1 - a) - glocke(a) * 0.3); setze('kopf', 0.4 * (1 - a) - glocke(a) * 0.4);
        setze('schulterL', -glocke(a) * 0.6, 0, 0.3 + glocke(a) * 0.5); setze('schulterR', -glocke(a) * 0.6, 0, -0.3 - glocke(a) * 0.5);
        setze('ellbogenL', -0.8 * glocke(a)); setze('ellbogenR', -0.8 * glocke(a));
        this.kern.material.emissiveIntensity = 0.3 + a * 2;
        this.visier.material.emissiveIntensity = Math.min(1.8, t * 2) * (t < 0.6 ? (Math.random() > 0.5 ? 1 : 0) : 1);
        if (t > 0.8 && t - dt <= 0.8) this.level.spiel.kamera.schuetteln(0.5);
        if (t > 3.2) this.wechsel('gehen');
        break;
      }
      case 'gehen': {
        this.zumSpielerDrehen(spieler, dt, 1.3 * tempoFaktor);
        const tempo = 1.9 * tempoFaktor;
        const vor = v1.set(Math.sin(this.gier), 0, Math.cos(this.gier));
        if (this.horizontalAbstand(spieler) > 4.5) this.wurzel.position.addScaledVector(vor, tempo * dt);
        const vorher = Math.sin(this.laufPhase);
        this.laufPhase += dt * 2.6 * tempoFaktor;
        const s = Math.sin(this.laufPhase);
        if (Math.sign(s) !== Math.sign(vorher)) {
          spiele('boss_schritt');
          this.level.spiel.kamera.schuetteln(0.18);
        }
        setze('oberschenkelL', -s * 0.4); setze('oberschenkelR', s * 0.4);
        setze('knieL', Math.max(0, Math.cos(this.laufPhase)) * 0.7 + 0.1);
        setze('knieR', Math.max(0, -Math.cos(this.laufPhase)) * 0.7 + 0.1);
        setze('fussL', s * 0.2); setze('fussR', -s * 0.2);
        setze('rumpf', 0.12, 0, s * 0.05); setze('kopf', -0.05);
        setze('schulterL', s * 0.25, 0, 0.12); setze('schulterR', -s * 0.25, 0, -0.12);
        setze('ellbogenL', -0.35); setze('ellbogenR', -0.35);
        beckenY = 3.0 - Math.abs(Math.cos(this.laufPhase)) * 0.12;
        if (t > (this.phase2 ? 2.2 : 3.2)) this.naechsteAktion(spieler);
        break;
      }
      case 'stampfen': {
        this.zumSpielerDrehen(spieler, dt, 0.8);
        const heben = klemme(t / 0.6, 0, 1);
        const schlag = t > 0.6;
        setze('oberschenkelR', schlag ? 0 : -1.0 * heben); setze('knieR', schlag ? 0.1 : 1.2 * heben);
        setze('oberschenkelL', 0.1); setze('knieL', 0.25);
        setze('rumpf', schlag ? 0.3 : -0.15 * heben); setze('kopf', schlag ? 0.2 : -0.1);
        setze('schulterL', -0.5, 0, 0.6 * heben); setze('schulterR', -0.5, 0, -0.6 * heben);
        setze('ellbogenL', -0.6); setze('ellbogenR', -0.6);
        beckenY = schlag ? 2.75 : 3.0 + heben * 0.1;
        if (schlag) daempfung = 25;
        if (t >= 0.62 && t - dt < 0.62) this.stampfwelle();
        if (t > 1.7) this.wechsel('gehen');
        break;
      }
      case 'laden': {
        this.zumSpielerDrehen(spieler, dt, 1.0 * tempoFaktor);
        const a = klemme(t / 0.7, 0, 1);
        setze('schulterL', -1.45 * a, -0.15 * a, 0.1); setze('schulterR', -1.45 * a, 0.15 * a, -0.1);
        setze('ellbogenL', -0.15); setze('ellbogenR', -0.15);
        setze('oberschenkelL', -0.2); setze('knieL', 0.4); setze('oberschenkelR', 0.25); setze('knieR', 0.3);
        setze('rumpf', -0.08 + Math.sin(this.zeit * 30) * 0.01 * a);
        beckenY = 2.9;
        const ladung = klemme(t / 2.2, 0, 1);
        this.kern.material.emissiveIntensity = 2 + ladung * 6 + Math.sin(this.zeit * 25) * ladung;
        this.m.muendung.emissiveIntensity = 1 + ladung * 7;
        if (Math.random() < ladung * 0.8) {
          for (const n of ['muendungL', 'muendungR']) {
            const o = G[n].getWorldPosition(new THREE.Vector3());
            this.level.spiel.effekte.partikelAusstossen(o, 1, { farbe: 0xffa040, tempo: 2, leben: 0.3, groesse: 0.15, schwerkraft: 0 });
          }
        }
        if (t > (this.phase2 ? 1.8 : 2.2)) this.wechsel('feuern');
        break;
      }
      case 'feuern': {
        this.zumSpielerDrehen(spieler, dt, 0.9 * tempoFaktor);
        setze('schulterL', -1.45, -0.15, 0.1); setze('schulterR', -1.45, 0.15, -0.1);
        setze('ellbogenL', -0.15); setze('ellbogenR', -0.15);
        setze('oberschenkelL', -0.2); setze('knieL', 0.4); setze('oberschenkelR', 0.25); setze('knieR', 0.3);
        beckenY = 2.9;
        this.schussTimer -= dt;
        if (this.schussZaehler > 0 && this.schussTimer <= 0) {
          this.schussTimer = this.phase2 ? 0.13 : 0.17;
          this.schussZaehler--;
          this.armSeite *= -1;
          const muendung = G[this.armSeite > 0 ? 'muendungL' : 'muendungR'];
          const o = muendung.getWorldPosition(new THREE.Vector3());
          const ziel = spieler.position.clone().setY(spieler.position.y + 1.0);
          const abstand = o.distanceTo(ziel);
          ziel.addScaledVector(spieler.geschwindigkeit, (abstand / 21) * 0.6);
          ziel.x += (Math.random() - 0.5) * 1.2;
          ziel.z += (Math.random() - 0.5) * 1.2;
          this.level.feuern(o, ziel, { tempo: 21, schaden: 11, farbe: 0xff8a20, groesse: 0.28, leben: 3 });
          this.level.spiel.effekte.muendungsfeuer(o, ziel.clone().sub(o).normalize());
          spiele('boss_schuss');
          this[this.armSeite > 0 ? 'rueckL' : 'rueckR'] = 1;
        }
        this.rueckL = Math.max(0, (this.rueckL || 0) - dt * 8);
        this.rueckR = Math.max(0, (this.rueckR || 0) - dt * 8);
        p.schulterL[0] += this.rueckL * 0.25;
        p.schulterR[0] += this.rueckR * 0.25;
        daempfung = 14;
        if (this.schussZaehler <= 0 && this.schussTimer <= -0.3) this.wechsel('ueberhitzt');
        break;
      }
      case 'ueberhitzt': {
        setze('schulterL', 0.1, 0, 0.25); setze('schulterR', 0.1, 0, -0.25);
        setze('ellbogenL', -0.2); setze('ellbogenR', -0.2);
        setze('rumpf', 0.3); setze('kopf', 0.35);
        setze('oberschenkelL', -0.3); setze('knieL', 0.6); setze('oberschenkelR', 0.2); setze('knieR', 0.5);
        beckenY = 2.7;
        this.kern.material.emissiveIntensity = 3 + Math.random() * 3;
        this.m.muendung.emissiveIntensity = Math.max(1, 8 - t * 4);
        if (Math.random() < 0.5) {
          const o = this.g.rumpf.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 3, 2, -0.5));
          this.level.spiel.effekte.partikelAusstossen(o, 1, { farbe: 0x8a8a8a, tempo: 1.5, leben: 1.4, groesse: 0.5, schwerkraft: 2.5 });
        }
        if (t > (this.phase2 ? 2.0 : 2.6)) {
          this.m.muendung.emissiveIntensity = 1;
          this.wechsel('gehen');
        }
        break;
      }
      case 'tod': {
        const a = klemme(t / 2.5, 0, 1);
        beckenY = 3.0 - a * 1.4;
        setze('oberschenkelL', -1.4 * a); setze('knieL', 1.6 * a);
        setze('oberschenkelR', 0.2 * a); setze('knieR', 1.6 * a);
        setze('rumpf', 0.7 * a + Math.sin(this.zeit * 40) * 0.03 * (1 - a), 0, 0.15 * a); setze('kopf', 0.6 * a);
        setze('schulterL', 0.4 * a, 0, 0.3); setze('schulterR', 0.5 * a, 0, -0.4);
        setze('ellbogenL', -0.2); setze('ellbogenR', -0.4);
        daempfung = 4;
        this.kern.material.emissiveIntensity = Math.max(0, (1 - a) * (2 + Math.random() * 6));
        this.visier.material.emissiveIntensity = Math.max(0, 1 - a) * (Math.random() > 0.3 ? 1.8 : 0);
        this.kernLicht.intensity = (1 - a) * 6;
        if (Math.random() < dt * 6 && t < 3) {
          const o = this.g.rumpf.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 2.5, Math.random() * 2, (Math.random() - 0.5) * 1.5));
          this.level.spiel.effekte.explosion(o, 0xff8a2a, 0.6);
          spiele('explosion');
          this.level.spiel.kamera.schuetteln(0.25);
        }
        if (t > 3.2 && !this.zerstoert) {
          this.zerstoert = true;
          const o = this.mittelpunkt(new THREE.Vector3());
          this.level.spiel.effekte.explosion(o, 0xffa040, 2.2);
          this.level.spiel.kamera.schuetteln(1);
          spiele('explosion');
          this.kollision.r = 3.2;
          this.level.bossBesiegt?.();
        }
        break;
      }
    }

    // Brustplatten öffnen/schließen
    const oeffnen = this.offen ? 1 : 0;
    for (const pl of this.platten) {
      pl.userData.auf = (pl.userData.auf || 0) + (oeffnen - (pl.userData.auf || 0)) * Math.min(1, dt * 6);
      pl.position.x = pl.userData.basisX + pl.userData.seite * pl.userData.auf * 0.55;
      pl.position.z = 0.98 + pl.userData.auf * 0.15;
      pl.rotation.y = pl.userData.seite * pl.userData.auf * 0.5;
    }
    if (!this.offen && this.zustand !== 'ruhe' && this.zustand !== 'erwachen' && this.zustand !== 'tod') {
      this.kern.material.emissiveIntensity += (2 - this.kern.material.emissiveIntensity) * Math.min(1, dt * 5);
    }
    if (this.zustand !== 'tod') this.kernLicht.intensity = this.kern.material.emissiveIntensity * 1.5;

    // Pose anwenden
    const k = 1 - Math.exp(-daempfung * dt);
    for (const n of ['oberschenkelL', 'oberschenkelR', 'knieL', 'knieR', 'fussL', 'fussR', 'rumpf', 'kopf', 'schulterL', 'schulterR', 'ellbogenL', 'ellbogenR']) {
      const z = p[n] || [0, 0, 0];
      const r = G[n].rotation;
      r.x += (z[0] - r.x) * k;
      r.y += (z[1] - r.y) * k;
      r.z += (z[2] - r.z) * k;
    }
    G.becken.position.y += (beckenY - G.becken.position.y) * k;

    // Arena-Grenzen und Boden
    const w = this.wurzel.position;
    w.x = klemme(w.x, this.grenzen.minX, this.grenzen.maxX);
    w.z = klemme(w.z, this.grenzen.minZ, this.grenzen.maxZ);
    w.y = this.level.bodenHoehe(w.x, w.z, 5);
    this.kollision.x = w.x;
    this.kollision.z = w.z;

    this.schockwellenAktualisieren(dt, spieler);
  }

  stampfwelle() {
    const fuss = this.g.fussR.getWorldPosition(new THREE.Vector3());
    fuss.y = this.wurzel.position.y + 0.05;
    spiele('boss_stampfen');
    this.level.spiel.kamera.schuetteln(0.8);
    this.level.spiel.effekte.partikelAusstossen(fuss.clone().setY(fuss.y + 0.3), 50, { farbe: 0xb0a090, tempo: 8, leben: 0.8, groesse: 0.3, schwerkraft: -6 });
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.12, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0xff9a40, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.copy(fuss);
    this.level.szene.add(mesh);
    this.schockwellen.push({ mesh, radius: 1, getroffen: false });
  }

  schockwellenAktualisieren(dt, spieler) {
    for (let i = this.schockwellen.length - 1; i >= 0; i--) {
      const s = this.schockwellen[i];
      s.radius += dt * 13;
      s.mesh.scale.set(s.radius, s.radius, 1 + s.radius * 0.3);
      s.mesh.material.opacity = Math.max(0, 1 - s.radius / 13);
      const d = Math.hypot(spieler.position.x - s.mesh.position.x, spieler.position.z - s.mesh.position.z);
      if (!s.getroffen && Math.abs(d - s.radius) < 0.8 && spieler.position.y < s.mesh.position.y + 0.5) {
        s.getroffen = true;
        const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
        spieler.schaden(22, s.mesh.position);
        if (!geschuetzt) this.level.spiel.hud.schaden();
      }
      if (s.radius > 13) {
        this.level.szene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        this.schockwellen.splice(i, 1);
      }
    }
  }
}

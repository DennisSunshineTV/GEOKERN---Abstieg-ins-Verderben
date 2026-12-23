import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spiele } from '../kern/audio.js';
import { BossGrundlage } from './bossGrundlage.js';
import { verdichten, veredeln } from './grafik.js';

// ---------------------------------------------------------------------------
// Endboss Level 5: SENTINEL IX
// Zweibeiniger Sicherheitsautomat, geschützt von drei schwebenden Modulen.
//  - Die Module müssen NACHEINANDER zerstört werden: nur das hell leuchtende
//    ist angreifbar, die übrigen sind abgeschirmt.
//  - Er beobachtet den Spieler (Abstand, Seitwärtslauf, Stillstand, Sprünge,
//    Rollen) und wählt den Angriff, der dieses Verhalten bestraft.
//  - Ohne Module liegt der Kern in der Brust frei; nach jedem Angriff
//    überhitzt er kurz und nimmt dort ein Vielfaches an Schaden.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.08) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const winkel = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const OBEN = 2.05, UNTEN = 2.15; // Ober- und Unterschenkel
const CYAN = 0x38e4f0;

const ANALYSE = {
  welle: 'NAHKAMPF ERKANNT → SCHOCKWELLE',
  doppelwelle: 'SPRUNGMUSTER ERKANNT → DOPPELWELLE',
  moerser: 'ZIEL STATIONÄR → FLÄCHENBESCHUSS',
  salve: 'SEITWÄRTSBEWEGUNG ERKANNT → VORHALTEFEUER',
  sturm: 'ZIEL AUF DISTANZ → STURMSPRUNG',
  strahl: 'AUSWEICHROLLEN ERKANNT → STRAHLFÄCHER',
};
const TIPP = {
  welle: 'Schockwelle: im richtigen Moment darüberspringen – oder mehr Abstand halten.',
  doppelwelle: 'Zwei Wellen kurz hintereinander: zweimal springen!',
  moerser: 'Markierte Flächen sofort verlassen – wer stehen bleibt, wird beschossen.',
  salve: 'Er zielt dorthin, wo du hinläufst: Richtung wechseln!',
  sturm: 'Roter Kreis: Landepunkt – ausweichen und danach über die Welle springen!',
  strahl: 'Der Strahl fegt knapp über den Boden – springen oder hinter eine Säule!',
};

export class SentinelIX extends BossGrundlage {
  constructor(level, arena) {
    super(level, arena, { farbe: CYAN, beinMass: [OBEN, UNTEN] });
    this.name = 'SENTINEL IX';
    const f = level.spiel.schwierigkeit.feindLeben;
    this.modulMax = 330 * f;
    this.kernMax = 800 * f;
    this.kernLeben = this.kernMax;
    this.lebenMax = this.modulMax * 3 + this.kernMax;
    this.leben = this.lebenMax;
    this.radius = 2;
    this.aktiv = false;
    this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = 0;
    this.zeit = 0;
    this.gier = 0;
    this.schritt = 0;
    this.stufe = 0; // zerstörte Module
    this.angriff = null;
    this.letzter = null;
    this.gezeigt = new Set();
    this.profil = { seit: 0, seitBetrag: 0, abstand: 14, still: 0, luft: 0, rolle: 0 };
    this.trefferMeshes = [];
    this.wellen = [];
    this.einschlaege = [];
    this.m = {
      weiss: new THREE.MeshStandardMaterial({ color: 0xc6cbca, roughness: 0.36, metalness: 0.35 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x24292e, roughness: 0.45, metalness: 0.8 }),
      gelenk: new THREE.MeshStandardMaterial({ color: 0x4b5258, roughness: 0.35, metalness: 0.9 }),
      orange: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff8a20, emissiveIntensity: 2 }),
      auge: new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: 0.1 }),
      kern: new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: 0.4 }),
    };
    this.m.weiss.userData.detail = [0.55, 0.12, 0.45, 0.32];
    this.wurzel = new THREE.Group();
    this.wurzel.position.set(arena.x, 0.35, arena.z);
    this.wurzel.userData.dynamisch = true;
    level.szene.add(this.wurzel);
    this.bauen();
    this.moduleBauen();
    this.kollision = { x: arena.x, z: arena.z, r: 2.1, oben: 99, aus: false };
    level.kreise.push(this.kollision);
    // Zielmarkierung und Strahl
    this.marker = this.zusatz(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), 0xff4020);
    this.strahl = this.zusatz(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), CYAN);
    this.strahlKern = this.zusatz(this.strahl.geometry, 0xffffff);
    this.kernLicht = new THREE.PointLight(CYAN, 6, 18, 1.5);
    this.kernLicht.position.set(0, 1.2, 3.4);
    this.torso.add(this.kernLicht);
  }

  bauen() {
    const m = this.m, t = (...a) => this.teil(...a);
    const zyl = (r1, r2, h, n = 14) => new THREE.CylinderGeometry(r1, r2, h, n);
    // Hüfte
    const H = (this.huefte = this.gelenk(this.wurzel, 0, 3.9, 0));
    t(H, box(1.5, 0.65, 1.0, 0.15), m.dunkel, 0, 0, 0, true);
    t(H, box(0.75, 0.9, 0.35, 0.1), m.weiss, 0, -0.1, 0.55);
    t(H, box(0.7, 0.7, 0.3, 0.1), m.weiss, 0, 0, -0.52);
    // Rumpf: schmale Taille, breite Brustpanzerung
    const T = (this.torso = this.gelenk(H, 0, 0.3, 0));
    t(T, zyl(0.42, 0.5, 0.9), m.gelenk, 0, 0.3, 0);
    for (const s of [-1, 1]) t(T, zyl(0.09, 0.09, 1.1, 8), m.dunkel, s * 0.45, 0.35, -0.15).rotation.z = s * 0.25;
    t(T, box(2.1, 1.5, 1.3, 0.25), m.dunkel, 0, 1.5, 0, true);
    for (const s of [-1, 1]) {
      const p = t(T, box(1.15, 1.05, 0.5, 0.14), m.weiss, s * 0.72, 1.85, 0.55, true);
      p.rotation.set(-0.12, s * 0.3, s * 0.18);
      const u = t(T, box(0.8, 0.6, 0.42, 0.1), m.weiss, s * 0.55, 0.98, 0.5);
      u.rotation.set(0.25, s * 0.3, -s * 0.25);
      t(T, box(0.32, 0.07, 0.08, 0.02), m.orange, s * 0.85, 1.55, 0.8).rotation.z = s * 0.3;
      t(T, box(0.55, 0.95, 0.5, 0.1), m.weiss, s * 0.62, 1.7, -0.75);
      t(T, zyl(0.17, 0.22, 0.6, 10), m.gelenk, s * 0.6, 2.35, -0.8);
    }
    t(T, box(1.5, 0.35, 1.0, 0.12), m.weiss, 0, 2.42, -0.05);
    // Kern in der Brust, davor zwei Klappen
    this.kern = t(T, new THREE.SphereGeometry(0.36, 20, 14), m.kern, 0, 1.45, 0.62, true);
    this.kern.userData.kern = true;
    t(T, new THREE.TorusGeometry(0.43, 0.09, 8, 24), m.gelenk, 0, 1.45, 0.72);
    this.klappen = [-1, 1].map((s) => {
      const k = this.gelenk(T, s * 0.48, 1.45, 0.86);
      const p = t(k, box(0.46, 0.8, 0.1, 0.04), m.weiss, -s * 0.24, 0, 0, true);
      t(k, box(0.05, 0.5, 0.04, 0.01), m.auge, -s * 0.38, 0, 0.06);
      k.userData.seite = s;
      return p.parent;
    });
    // Kopf mit Kamm und Sehschlitz
    const K = (this.kopf = this.gelenk(T, 0, 2.72, 0.1));
    t(K, zyl(0.2, 0.26, 0.35, 10), m.gelenk, 0, -0.05, 0);
    t(K, box(0.52, 0.72, 0.66, 0.16), m.weiss, 0, 0.42, 0.02, true);
    t(K, box(0.12, 0.42, 0.78, 0.05), m.weiss, 0, 0.75, -0.06);
    t(K, box(0.38, 0.36, 0.2, 0.05), m.dunkel, 0, 0.32, 0.31);
    t(K, box(0.34, 0.08, 0.08, 0.02), m.auge, 0, 0.42, 0.42);
    for (const s of [-1, 1]) t(K, box(0.08, 0.34, 0.34, 0.03), m.dunkel, s * 0.3, 0.42, -0.02);
    // Arme
    this.arme = [-1, 1].map((s) => {
      const S = this.gelenk(T, s * 1.45, 2.05, 0);
      t(S, new THREE.SphereGeometry(0.42, 16, 12), m.gelenk, 0, 0, 0);
      const platte = t(S, box(1.0, 0.95, 1.25, 0.24), m.weiss, s * 0.28, 0.24, 0, true);
      platte.rotation.z = -s * 0.32;
      t(S, box(0.5, 0.07, 1.0, 0.03), m.orange, s * 0.62, -0.18, 0);
      t(S, zyl(0.23, 0.26, 1.2, 12), m.dunkel, s * 0.12, -0.8, 0);
      const E = this.gelenk(S, s * 0.12, -1.5, 0);
      t(E, zyl(0.3, 0.3, 0.55, 14), m.gelenk, 0, 0, 0).rotation.z = Math.PI / 2;
      t(E, box(0.62, 1.45, 0.72, 0.16), m.weiss, 0, -0.85, 0.02, true);
      t(E, box(0.68, 0.9, 0.3, 0.08), m.dunkel, 0, -0.8, -0.32);
      t(E, box(0.06, 0.8, 0.12, 0.02), m.orange, s * 0.32, -0.8, 0.1);
      const D = this.gelenk(E, 0, -1.75, 0);
      t(D, box(0.44, 0.34, 0.44, 0.08), m.dunkel, 0, -0.05, 0);
      for (const [x, z] of [[-0.16, 0.16], [0, 0.2], [0.16, 0.16], [s * -0.2, -0.12]]) {
        t(D, box(0.1, 0.36, 0.12, 0.03), m.gelenk, x, -0.36, z).rotation.x = -0.2;
        t(D, box(0.08, 0.26, 0.1, 0.02), m.dunkel, x, -0.6, z + 0.02).rotation.x = 0.3;
      }
      const muendung = this.gelenk(E, 0, -2.3, 0.1);
      return { schulter: S, ellbogen: E, hand: D, muendung, seite: s };
    });
    // Beine (Fußpunkte per Gelenkrechnung, siehe beineStellen)
    this.beine = [-1, 1].map((s) => {
      const O = this.gelenk(this.wurzel, s * 0.85, 3.8, 0);
      t(O, new THREE.SphereGeometry(0.42, 16, 12), m.gelenk, 0, 0, 0);
      t(O, box(0.72, 1.5, 0.85, 0.18), m.weiss, s * 0.08, -0.85, 0.08, true);
      t(O, box(0.5, 1.7, 0.5, 0.1), m.dunkel, 0, -1.0, -0.2);
      t(O, box(0.06, 0.8, 0.16, 0.02), m.orange, s * 0.46, -0.8, 0.15);
      const N = this.gelenk(O, 0, -OBEN, 0);
      t(N, zyl(0.36, 0.36, 0.7, 14), m.gelenk, 0, 0, 0).rotation.z = Math.PI / 2;
      t(N, box(0.55, 0.6, 0.35, 0.12), m.weiss, 0, 0.05, 0.36);
      t(N, box(0.62, 1.6, 0.72, 0.16), m.weiss, 0, -1.05, 0.05, true);
      t(N, zyl(0.1, 0.1, 1.5, 8), m.gelenk, 0, -0.95, -0.42);
      const F = this.gelenk(N, 0, -UNTEN, 0);
      t(F, box(0.55, 0.4, 0.7, 0.1), m.dunkel, 0, 0.12, 0);
      for (const x of [-0.24, 0.24]) t(F, box(0.38, 0.32, 1.15, 0.1), m.weiss, x, -0.02, 0.45);
      t(F, box(0.5, 0.26, 0.6, 0.08), m.weiss, 0, -0.04, -0.4);
      return { oben: O, knie: N, fuss: F, seite: s };
    });
    verdichten(this.wurzel, this);
    veredeln(this.wurzel);
    this.verdichtet = true;
  }

  // Schwebende Schutzmodule: Kristall in einem Würfelrahmen
  moduleBauen() {
    this.module = [0, 1, 2].map((i) => {
      const g = new THREE.Group();
      g.userData.dynamisch = true;
      const licht = new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: 1 });
      const kristall = this.teil(g, new THREE.OctahedronGeometry(0.72, 0), licht);
      const kaefig = new THREE.Group();
      kaefig.rotation.set(0, 0, Math.PI / 4);
      g.add(kaefig);
      const a = 0.82;
      for (const x of [-a, a]) for (const y of [-a, a]) {
        this.teil(kaefig, box(0.2, 0.2, 1.8, 0.04), this.m.weiss, x, y, 0);
        this.teil(kaefig, box(0.2, 1.8, 0.2, 0.04), this.m.weiss, x, 0, y);
        this.teil(kaefig, box(1.8, 0.2, 0.2, 0.04), this.m.weiss, 0, x, y);
        for (const z of [-a, a]) this.teil(kaefig, box(0.36, 0.36, 0.36, 0.06), this.m.dunkel, x, y, z);
      }
      const schirm = new THREE.Mesh(new THREE.SphereGeometry(1.7, 24, 16), new THREE.MeshBasicMaterial({ color: 0x2a9ab0, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false }));
      g.add(schirm);
      // Unsichtbarer, großzügiger Trefferkörper
      const huelle = this.teil(g, new THREE.SphereGeometry(1.25, 10, 8), this.m.dunkel, 0, 0, 0, true);
      huelle.visible = false;
      huelle.userData.modul = i;
      this.level.szene.add(g);
      const mod = { gruppe: g, kristall, kaefig, schirm, huelle, licht, leben: this.modulMax, kaputt: false, schuss: 2 };
      verdichten(g, mod);
      veredeln(g);
      return mod;
    });
    this.verbindungen = [[0, 1], [1, 2], [2, 0]].map(([a, b]) => {
      const m = this.zusatz(new THREE.CylinderGeometry(0.045, 0.045, 1, 6, 1, true).rotateX(Math.PI / 2), CYAN);
      m.material.opacity = 0.75;
      return { m, a, b };
    });
    this.moduleBewegen(1);
  }

  get aktivesModul() {
    return this.module.find((x) => !x.kaputt) || null;
  }

  mittelpunkt(ziel) {
    return this.torso.localToWorld(ziel.set(0, 1.4, 0));
  }

  get offen() {
    return this.zustand === 'ueberhitzt';
  }

  get statusText() {
    if (this.zustand === 'ueberhitzt') return '◆ KERN ÜBERHITZT – AUF DIE BRUST SCHIESSEN ◆';
    if (this.zustand === 'gestoert') return `◆ SCHUTZMODUL ${this.stufe}/3 ZERSTÖRT – SYSTEM GESTÖRT ◆`;
    if (this.zustand === 'tod') return 'SYSTEMAUSFALL';
    if (ANALYSE[this.zustand]) return `ANALYSE: ${ANALYSE[this.zustand]}`;
    return this.stufe < 3 ? `SCHUTZMODULE: ${3 - this.stufe} · ZIEL: LEUCHTENDES MODUL` : 'KERN FREIGELEGT – ANALYSIERE ZIELPERSON …';
  }

  // ------------------------------------------------------------- Schaden
  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || this.zustand === 'tod' || this.zustand === 'erwachen') return null;
    let nr = optionen.mesh?.userData.modul;
    const ziel = this.aktivesModul;
    if (nr === undefined && optionen.flaeche && punkt && ziel && ziel.gruppe.position.distanceTo(punkt) < 3) nr = this.module.indexOf(ziel);
    if (nr !== undefined) {
      const mod = this.module[nr];
      if (mod !== ziel) {
        mod.schirm.material.opacity = 0.7;
        if (!this.gezeigt.has('reihenfolge')) {
          this.gezeigt.add('reihenfolge');
          this.level.hinweis('Dieses Modul ist abgeschirmt. Nur das hell leuchtende Schutzmodul ist verwundbar!', 5000);
        }
        return 'panzer';
      }
      const ab = Math.min(mod.leben, menge);
      mod.leben -= ab;
      this.leben -= ab;
      mod.licht.emissiveIntensity = 6;
      if (mod.leben <= 0) this.modulZerstoeren(mod);
      return 'schwach';
    }
    if (ziel) {
      if (punkt && Math.random() < 0.6) this.level.spiel.effekte.partikelAusstossen(punkt, 4, { farbe: CYAN, tempo: 5, leben: 0.25, groesse: 0.06, schwerkraft: 0 });
      return 'panzer';
    }
    const heiss = this.zustand === 'ueberhitzt';
    const amKern = optionen.mesh?.userData.kern;
    const faktor = amKern ? (heiss ? 2.4 : 0.9) : optionen.flaeche ? 0.6 : heiss ? 0.5 : 0.2;
    const ab = Math.min(this.kernLeben, menge * faktor);
    this.kernLeben -= ab;
    this.leben = Math.max(0, this.leben - ab);
    if (amKern) this.m.kern.emissiveIntensity = 10;
    if (this.kernLeben <= 0) {
      this.leben = 0;
      this.wechsel('tod');
      spiele('boss_tod');
      return 'kill';
    }
    return amKern ? 'schwach' : 'panzer';
  }

  modulZerstoeren(mod) {
    mod.kaputt = true;
    this.stufe++;
    const ort = mod.gruppe.position.clone();
    const fx = this.level.spiel.effekte;
    fx.explosion(ort, CYAN, 2);
    fx.partikelAusstossen(ort, 60, { farbe: 0x9af4ff, tempo: 11, leben: 0.9, groesse: 0.14 });
    this.level.spiel.kamera.schuetteln(0.8);
    spiele('explosion');
    mod.gruppe.visible = false;
    this.level.trefferObjekte = this.level.trefferObjekte.filter((o) => o !== mod.huelle);
    this.einschlaege.forEach((e) => this.wegraeumen(e.mesh));
    this.einschlaege = [];
    this.wechsel('gestoert');
    this.level.bossModulZerstoert?.(this.stufe);
  }

  aktivieren() {
    if (this.aktiv) return;
    this.aktiv = true;
    this.wechsel('erwachen');
    spiele('boss_erwachen');
  }

  wechsel(z) {
    this.zustand = z;
    this.zustandZeit = 0;
    this.marker.visible = this.strahl.visible = this.strahlKern.visible = false;
    this.ausgefuehrt = 0;
    if (z === 'bereit') this.angriff = null;
  }

  // ------------------------------------------------- Verhalten beobachten
  beobachten(dt, spieler) {
    const p = this.profil, k = 1 - Math.exp(-dt / 2.4);
    const dx = spieler.position.x - this.wurzel.position.x, dz = spieler.position.z - this.wurzel.position.z;
    const d = Math.max(0.1, Math.hypot(dx, dz));
    const g = spieler.geschwindigkeit;
    const seit = (g.x * dz - g.z * dx) / d; // Tempo quer zur Blicklinie
    const lauf = Math.hypot(g.x, g.z);
    p.seit += (seit - p.seit) * k;
    p.seitBetrag += (Math.abs(seit) - p.seitBetrag) * k;
    p.abstand += (d - p.abstand) * k;
    p.still += ((lauf < 1 ? 1 : 0) - p.still) * k;
    p.luft += ((spieler.amBoden ? 0 : 1) - p.luft) * k;
    p.rolle += ((spieler.animator?.aktuelleAktion === 'rolle' ? 1 : 0) - p.rolle) * k;
  }

  angriffWaehlen() {
    const p = this.profil;
    const wert = {
      welle: klemme((11 - p.abstand) / 7, 0, 1) * 1.15,
      doppelwelle: p.luft * 2.6,
      moerser: p.still * 1.05,
      salve: klemme(p.seitBetrag / 4.5, 0, 1) * 0.95,
      sturm: klemme((p.abstand - 13) / 7, 0, 1) * 1.1,
      strahl: 0.25 + p.rolle * 3,
    };
    let best = null, hoch = -1;
    for (const [a, w] of Object.entries(wert)) {
      const x = w + Math.random() * 0.3 - (a === this.letzter ? 0.55 : 0);
      if (x > hoch) {
        hoch = x;
        best = a;
      }
    }
    this.angriff = this.letzter = best;
    this.wechsel(best);
    spiele(best === 'strahl' || best === 'salve' ? 'boss_laden' : 'warnung');
    if (!this.gezeigt.has(best)) {
      this.gezeigt.add(best);
      this.level.hinweis(TIPP[best], 4500);
    }
  }

  moduleBewegen(k) {
    const w = this.wurzel.position, t = this.zeit;
    const soll = [
      [this.gier + Math.PI / 2 + Math.sin(t * 0.5) * 0.5, 5.6, 3.6 + Math.sin(t * 1.1) * 0.7],
      [this.gier - Math.PI / 2 + Math.sin(t * 0.5) * 0.5, 5.6, 3.6 + Math.cos(t * 1.1) * 0.7],
      [this.gier, 0.3, 9.6 + Math.sin(t * 0.9) * 0.4],
    ];
    const a = this.arena;
    this.module.forEach((m, i) => {
      // Das letzte Modul verlässt seinen Platz und kreist – sonst wäre es zu leicht zu treffen
      let [win, r, h] = soll[i];
      if (i === 2 && this.stufe === 2) [win, r, h] = [t * 0.75, 6.5, 5 + Math.sin(t * 1.3) * 1.6];
      v1.set(w.x + Math.sin(win) * r, h, w.z + Math.cos(win) * r);
      const d = Math.hypot(v1.x - a.x, v1.z - a.z), max = a.r - 3.6;
      if (d > max) {
        v1.x = a.x + ((v1.x - a.x) * max) / d;
        v1.z = a.z + ((v1.z - a.z) * max) / d;
      }
      m.gruppe.position.lerp(v1, k);
    });
    const ziel = this.aktivesModul;
    for (const v of this.verbindungen) {
      const A = this.module[v.a], B = this.module[v.b];
      v.m.visible = !A.kaputt && !B.kaputt && this.zustand !== 'tod';
      if (!v.m.visible) continue;
      v.m.position.copy(A.gruppe.position).lerp(B.gruppe.position, 0.5);
      v.m.lookAt(B.gruppe.position);
      v.m.scale.set(1, 1, A.gruppe.position.distanceTo(B.gruppe.position));
      v.m.material.opacity = (this.aktiv ? 0.65 : 0.25) + Math.sin(t * 17 + v.a) * 0.12;
    }
    return ziel;
  }

  // ------------------------------------------------------------- Update
  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit, fx = this.level.spiel.effekte, kamera = this.level.spiel.kamera;
    const p = this.wurzel.position, sp = spieler.position;
    const schnell = 1 + this.stufe * 0.14;
    let tempo = 0, hoehe = 3.8, neigung = 0, daempfung = 7, klappe = this.stufe === 3 ? 0.35 : 0;
    let glut = this.aktiv ? 1.6 : 0.2;
    const arm = [[-0.12, -0.45, 0.2], [-0.12, -0.45, 0.2]]; // [Schulter, Ellbogen, Abspreizen]
    let fuss = null; // [links, rechts] je [dz, Anheben]
    if (this.aktiv && this.zustand !== 'tod') this.beobachten(dt, spieler);

    switch (this.zustand) {
      case 'ruhe':
        hoehe = 3.35;
        neigung = 0.35;
        arm[0] = arm[1] = [-0.3, -0.2, 0.08];
        break;
      case 'erwachen':
        hoehe = 3.35 + klemme(t / 2, 0, 1) * 0.45;
        neigung = 0.35 - klemme(t / 1.6, 0, 1) * 0.45;
        glut = t < 1.4 ? (Math.random() > 0.5 ? 3 : 0.2) : 3;
        if (t > 1.8) arm[0] = arm[1] = [0.35, -0.9, 0.75];
        if (t > 2 && t - dt <= 2) {
          kamera.schuetteln(0.8);
          spiele('boss_stampfen');
        }
        if (t > 3.4) this.wechsel('bereit');
        break;
      case 'bereit': {
        const d = this.drehen(dt, spieler, 1.5 * schnell);
        const ab = Math.hypot(sp.x - p.x, sp.z - p.z);
        if (ab > 9 && Math.abs(d) < 0.7) tempo = 2.3 * schnell;
        if (t > 1.7 / schnell && !spieler.tot && !spieler.gewonnen) this.angriffWaehlen();
        break;
      }
      // ---------- Vorhaltefeuer
      case 'salve': {
        this.drehen(dt, spieler, 2.4);
        arm[0] = [-1.5, -0.08, 0.05];
        daempfung = 10;
        const schuesse = 9 + this.stufe * 3;
        if (t > 0.75 && this.ausgefuehrt < schuesse && t > 0.75 + this.ausgefuehrt * 0.13) {
          this.ausgefuehrt++;
          const o = this.arme[0].muendung.getWorldPosition(new THREE.Vector3());
          const z = sp.clone().setY(sp.y + 1.05);
          // Zwei von drei Schüssen treffen dort, wo der Spieler gleich sein wird
          if (this.ausgefuehrt % 3) {
            const v = o.distanceTo(z) / 25;
            z.x += spieler.geschwindigkeit.x * v;
            z.z += spieler.geschwindigkeit.z * v;
          }
          z.x += (Math.random() - 0.5) * 0.6;
          z.z += (Math.random() - 0.5) * 0.6;
          this.level.feuern(o, z, { tempo: 25, schaden: 6, farbe: CYAN, groesse: 0.17 });
          spiele('boss_schuss');
        }
        if (this.ausgefuehrt >= schuesse && t > 1 + schuesse * 0.13) this.angriffEnde();
        break;
      }
      // ---------- Strahlfächer
      case 'strahl': {
        const laden = 0.95, dauer = 1.7 / schnell;
        if (t < laden) {
          this.drehen(dt, spieler, 2.5);
          this.strahlMitte = Math.atan2(sp.x - p.x, sp.z - p.z);
          // Der Laufrichtung des Spielers entgegen
          this.strahlRichtung = this.profil.seit > 0 ? -1 : 1;
        }
        arm[0] = [-1.0, -0.25, 0.1];
        arm[1] = [0.3, -0.7, 0.3];
        neigung = 0.12;
        const a = klemme((t - laden) / dauer, 0, 1);
        const w = this.strahlMitte + this.strahlRichtung * (a * 2 - 1) * 1.15;
        const scharf = t > laden && t < laden + dauer;
        if (t < laden + dauer) {
          this.strahl.visible = this.strahlKern.visible = true;
          const y = 0.75;
          for (const [m, r] of [[this.strahl, scharf ? 0.15 : 0.03], [this.strahlKern, scharf ? 0.045 : 0.008]]) {
            m.position.set(p.x + Math.sin(w) * 1.6, y, p.z + Math.cos(w) * 1.6);
            m.rotation.y = w;
            m.scale.set(r, r, this.strahlLaenge(w, y));
            m.material.opacity = scharf ? 0.42 : 0.3 + Math.sin(t * 30) * 0.15;
          }
        } else this.strahl.visible = this.strahlKern.visible = false;
        if (scharf) {
          if (Math.random() < dt * 14) spiele('boss_schuss');
          const ab = Math.hypot(sp.x - p.x, sp.z - p.z);
          const quer = Math.abs(winkel(Math.atan2(sp.x - p.x, sp.z - p.z) - w)) * ab;
          if (!this.ausgefuehrt && quer < 0.6 && sp.y < 0.85 && ab < this.strahl.scale.z + 2) {
            this.ausgefuehrt = 1;
            this.verletzen(spieler, 24, p, 4);
          }
          const e = v1.set(p.x + Math.sin(w) * (this.strahl.scale.z + 1.5), 0.75, p.z + Math.cos(w) * (this.strahl.scale.z + 1.5));
          if (Math.random() < dt * 40) fx.partikelAusstossen(e, 3, { farbe: 0x9af4ff, tempo: 5, leben: 0.4, groesse: 0.09 });
        }
        if (t > laden + dauer + 0.3) this.angriffEnde();
        break;
      }
      // ---------- Flächenbeschuss
      case 'moerser': {
        this.drehen(dt, spieler, 1.2);
        arm[0] = arm[1] = [-2.6, -0.3, 0.35];
        const n = 5 + this.stufe * 2;
        if (t > 0.5 && this.ausgefuehrt < n && t > 0.5 + this.ausgefuehrt * 0.24) {
          const i = this.ausgefuehrt++;
          const s = i % 2 ? 0 : 0.9; // abwechselnd: Standort und Laufziel
          const r = i < 2 ? 0 : 2.5;
          this.einschlagPlanen(sp.x + spieler.geschwindigkeit.x * s + (Math.random() - 0.5) * r * 2, sp.z + spieler.geschwindigkeit.z * s + (Math.random() - 0.5) * r * 2, 1.05);
          fx.muendungsfeuer(this.arme[i % 2].muendung.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 1, 0), true);
          spiele('boss_schuss');
        }
        if (this.ausgefuehrt >= n && t > 1.4 + n * 0.24) this.angriffEnde();
        break;
      }
      // ---------- Sturmsprung
      case 'sturm': {
        const anlauf = 0.75, flug = 0.95;
        if (t < anlauf) {
          this.drehen(dt, spieler, 3);
          hoehe = 2.7;
          neigung = 0.3;
          arm[0] = arm[1] = [0.7, -0.6, 0.3];
          this.start = p.clone();
          const a = this.arena;
          v1.set(sp.x + spieler.geschwindigkeit.x * 0.35, 0, sp.z + spieler.geschwindigkeit.z * 0.35);
          const d = Math.hypot(v1.x - a.x, v1.z - a.z), g = Math.min(1, (a.r - 6) / Math.max(d, 0.1));
          this.landung = new THREE.Vector3(a.x + (v1.x - a.x) * g, 0, a.z + (v1.z - a.z) * g);
          this.landung.y = this.boden(this.landung.x, this.landung.z);
        } else {
          const f = klemme((t - anlauf) / flug, 0, 1);
          if (f < 1) {
            p.lerpVectors(this.start, this.landung, f);
            p.y += Math.sin(f * Math.PI) * 5.5;
            arm[0] = arm[1] = [-2.7, -0.4, 0.4];
            fuss = [[0.5, 0.7], [-0.4, 1]];
            daempfung = 12;
          } else {
            if (!this.ausgefuehrt) {
              this.ausgefuehrt = 1;
              p.copy(this.landung);
              if (Math.hypot(sp.x - p.x, sp.z - p.z) < 4.2 && sp.y < p.y + 2) this.verletzen(spieler, 28, p, 9);
              this.schockwelle(11);
              this.marker.visible = false;
            }
            hoehe = 2.6;
            neigung = 0.35;
            arm[0] = arm[1] = [-0.7, -0.1, 0.25];
            daempfung = 16;
            if (t > anlauf + flug + 0.9) this.angriffEnde();
          }
        }
        if (!this.ausgefuehrt) {
          this.marker.visible = true;
          this.marker.position.copy(this.landung).setY(this.landung.y + 0.07);
          this.marker.scale.setScalar(4.2);
          this.marker.material.opacity = 0.4 + Math.abs(Math.sin(t * 13)) * 0.5;
        }
        break;
      }
      // ---------- Schockwellen
      case 'welle':
      case 'doppelwelle': {
        this.drehen(dt, spieler, 1);
        const zeiten = this.zustand === 'welle' ? [0.95] : [0.95, 1.6];
        const naechste = zeiten[this.ausgefuehrt];
        if (naechste !== undefined) {
          const vor = klemme(1 - (naechste - t) / 0.6, 0, 1);
          fuss = this.ausgefuehrt % 2 ? [[0.2, vor * 1.5], [-0.2, 0]] : [[-0.2, 0], [0.2, vor * 1.5]];
          arm[0] = arm[1] = [-1.2 * vor, -1, 0.7];
          neigung = -0.12 * vor;
          if (t >= naechste) {
            this.ausgefuehrt++;
            this.schockwelle(19);
            if (Math.hypot(sp.x - p.x, sp.z - p.z) < 3.4 && sp.y < 1.2) this.verletzen(spieler, 20, p, 8);
          }
        } else {
          hoehe = 3.4;
          neigung = 0.15;
          if (t > zeiten[zeiten.length - 1] + 0.8) this.angriffEnde();
        }
        break;
      }
      // ---------- Kern überhitzt (ohne Module)
      case 'ueberhitzt':
        hoehe = 3.1;
        neigung = 0.12;
        klappe = 1;
        glut = 5 + Math.sin(this.zeit * 15) * 2;
        arm[0] = arm[1] = [0.35, -0.35, 0.35];
        this.drehen(dt, spieler, 0.8);
        if (Math.random() < dt * 22) fx.partikelAusstossen(this.torso.localToWorld(v1.set((Math.random() - 0.5) * 1.6, 2.3, -0.8)), 1, { farbe: 0xa8c4cc, tempo: 2, leben: 1.2, groesse: 0.45, schwerkraft: 3 });
        if (t > 3) this.wechsel('bereit');
        break;
      case 'gestoert':
        hoehe = 2.7;
        neigung = 0.4;
        glut = Math.random() * 3;
        arm[0] = [-0.9, -0.5, 0.2];
        arm[1] = [0.2, -0.2, 0.3];
        if (Math.random() < dt * 16) fx.partikelAusstossen(this.mittelpunkt(v1).add(v2.set((Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2)), 5, { farbe: 0x9af4ff, tempo: 6, leben: 0.4, groesse: 0.08 });
        if (t > 3) this.wechsel(this.stufe === 3 ? 'ueberhitzt' : 'bereit');
        break;
      case 'tod': {
        const a = klemme(t / 2.2, 0, 1);
        hoehe = 3.8 - a * a * 2.6;
        neigung = a * 0.95;
        klappe = 1;
        glut = Math.max(0, Math.random() * 6 * (1 - t / 3.8));
        arm[0] = arm[1] = [-0.9 * a, -0.3, 0.3];
        daempfung = 5;
        if (Math.random() < dt * 7 && t < 3.6) {
          fx.explosion(this.mittelpunkt(new THREE.Vector3()).add(v2.set((Math.random() - 0.5) * 3, Math.random() * 2 - 1, (Math.random() - 0.5) * 3)), Math.random() < 0.5 ? CYAN : 0xff8a2a, 0.8);
          spiele('explosion');
          kamera.schuetteln(0.3);
        }
        if (t > 3.8) {
          this.zerstoert = true;
          this.m.auge.emissiveIntensity = this.m.kern.emissiveIntensity = this.m.orange.emissiveIntensity = 0;
          this.kernLicht.intensity = 0;
          fx.explosion(this.mittelpunkt(new THREE.Vector3()), CYAN, 2.4);
          kamera.schuetteln(1);
          spiele('explosion');
          for (const w of this.wellen) this.wegraeumen(w.mesh);
          for (const e of this.einschlaege) this.wegraeumen(e.mesh);
          this.wellen = [];
          this.einschlaege = [];
          this.level.bossBesiegt?.();
          return;
        }
        break;
      }
    }

    // ---------- Fortbewegung
    if (tempo > 0) {
      p.x += Math.sin(this.gier) * tempo * dt;
      p.z += Math.cos(this.gier) * tempo * dt;
      const a = this.arena, d = Math.hypot(p.x - a.x, p.z - a.z);
      if (d > a.r - 5) {
        p.x = a.x + ((p.x - a.x) * (a.r - 5)) / d;
        p.z = a.z + ((p.z - a.z) * (a.r - 5)) / d;
      }
      const vorher = Math.floor(this.schritt / Math.PI);
      this.schritt += dt * tempo * 1.25;
      if (Math.floor(this.schritt / Math.PI) !== vorher) {
        spiele('boss_schritt');
        kamera.schuetteln(0.16);
      }
    }
    if (this.zustand !== 'sturm') p.y += (this.boden(p.x, p.z) - p.y) * Math.min(1, dt * 8);

    // ---------- Pose
    const k = 1 - Math.exp(-daempfung * dt);
    const wippen = tempo > 0 ? Math.abs(Math.sin(this.schritt)) * 0.12 : Math.sin(this.zeit * 1.6) * 0.03;
    this.hoehe = (this.hoehe ?? hoehe) + (hoehe - (this.hoehe ?? hoehe)) * k;
    this.huefte.position.y = this.hoehe + 0.1 - wippen;
    this.torso.rotation.x += (neigung - this.torso.rotation.x) * k;
    this.torso.rotation.y = tempo > 0 ? Math.sin(this.schritt) * 0.07 : 0;
    this.kopf.rotation.x += (-neigung * 0.7 - this.kopf.rotation.x) * k;
    this.beine.forEach((b, i) => {
      const w = this.schritt + i * Math.PI;
      let z = tempo > 0 ? Math.sin(w) * 0.85 : i ? -0.25 : 0.3;
      let auf = tempo > 0 ? Math.max(0, Math.cos(w)) * 0.55 : 0;
      if (fuss) [z, auf] = fuss[i];
      b.z = (b.z ?? z) + (z - (b.z ?? z)) * Math.min(1, dt * 14);
      b.auf = (b.auf ?? 0) + (auf - (b.auf ?? 0)) * Math.min(1, dt * 18);
      b.oben.position.y = this.hoehe - wippen;
      this.beinStellen(b, b.z, -(b.oben.position.y - 0.2 - b.auf));
    });
    this.arme.forEach((a, i) => {
      const [s, e, ab] = arm[i];
      const schwung = tempo > 0 ? Math.sin(this.schritt + (i ? 0 : Math.PI)) * 0.25 : 0;
      a.schulter.rotation.x += (s + schwung - a.schulter.rotation.x) * k;
      a.schulter.rotation.z += (a.seite * ab - a.schulter.rotation.z) * k;
      a.ellbogen.rotation.x += (e - a.ellbogen.rotation.x) * k;
    });
    for (const g of this.klappen) g.rotation.y += (g.userData.seite * klappe * 2.1 - g.rotation.y) * Math.min(1, dt * 6);
    this.wurzel.rotation.y = this.gier;
    this.kollision.x = p.x;
    this.kollision.z = p.z;
    this.kollision.aus = this.zustand === 'sturm' && p.y > 2;
    this.m.kern.emissiveIntensity += (glut - this.m.kern.emissiveIntensity) * Math.min(1, dt * 8);
    this.m.auge.emissiveIntensity = this.aktiv ? (this.zustand === 'gestoert' ? Math.random() * 3 : 2.6) : 0.15;
    this.m.orange.emissiveIntensity = this.aktiv ? 2 : 0.25;
    this.kernLicht.intensity = this.aktiv ? 5 + glut * 1.3 : 3;

    this.moduleAktualisieren(dt, spieler);
    this.wellenAktualisieren(dt, spieler);
    this.einschlaegeAktualisieren(dt, spieler);
  }

  angriffEnde() {
    this.wechsel(this.stufe === 3 ? 'ueberhitzt' : 'bereit');
  }

  // Reichweite des Strahls bis zur ersten Deckung
  strahlLaenge(w, y) {
    const p = this.wurzel.position;
    (this.sucher ||= new THREE.Raycaster()).set(new THREE.Vector3(p.x + Math.sin(w) * 1.6, y, p.z + Math.cos(w) * 1.6), new THREE.Vector3(Math.sin(w), 0, Math.cos(w)));
    this.sucher.far = 60;
    return this.sucher.intersectObjects(this.level.kameraObjekte, false)[0]?.distance ?? 50;
  }

  moduleAktualisieren(dt, spieler) {
    const ziel = this.moduleBewegen(Math.min(1, dt * 2.6));
    for (const m of this.module) {
      if (m.kaputt) continue;
      const an = m === ziel;
      m.kristall.rotation.y += dt * (an ? 2.4 : 0.6);
      m.kaefig.rotation.x += dt * (an ? 0.7 : 0.2);
      m.kaefig.rotation.y += dt * 0.4;
      const soll = !this.aktiv ? 0.5 : an ? 2 + Math.sin(this.zeit * 9) * 0.7 : 0.25;
      m.licht.emissiveIntensity += (soll - m.licht.emissiveIntensity) * Math.min(1, dt * 9);
      const deckkraft = this.aktiv && !an ? 0.12 : 0;
      m.schirm.material.opacity += (deckkraft - m.schirm.material.opacity) * Math.min(1, dt * 5);
      // Nach dem ersten Verlust schießt das aktive Modul selbst
      if (an && this.stufe > 0 && this.aktiv && !['gestoert', 'tod', 'erwachen'].includes(this.zustand) && !spieler.tot) {
        m.schuss -= dt;
        if (m.schuss <= 0) {
          m.schuss = 2.5 - this.stufe * 0.35;
          const z = v1.copy(spieler.position).setY(spieler.position.y + 1).clone();
          const r = z.clone().sub(m.gruppe.position).setLength(1.6);
          this.level.feuern(m.gruppe.position.clone().add(r), z, { tempo: 16, schaden: 8, farbe: 0x9af4ff, groesse: 0.2 });
          spiele('feindschuss');
        }
      }
    }
  }

}

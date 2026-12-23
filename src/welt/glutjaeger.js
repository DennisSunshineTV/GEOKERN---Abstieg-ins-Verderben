import * as THREE from 'three';
import { spiele } from '../kern/audio.js';
import { BossGrundlage } from './bossGrundlage.js';
import { verdichten, veredeln } from './grafik.js';
import { platte } from './kristallwaechter.js';

// ---------------------------------------------------------------------------
// Endboss Level 9: GLUTJÄGER
// Vierbeinige, sehr schnelle Kampfmaschine. Jeder Angriff heizt sie auf; die
// Rückenstacheln zeigen die Hitze an. Ist sie überhitzt, öffnet sie ihren
// Rückenpanzer zum Kühlen und ist verwundbar. Rennt sie im Sturmlauf gegen
// eine Säule, ist sie ebenfalls kurz benommen.
// ---------------------------------------------------------------------------

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const winkel = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const v1 = V(0, 0, 0), v2 = V(0, 0, 0);
const GLUT = 0xff6a1c;
const G = 1.35; // Maßstab des Körpers
const OBEN = 2.75, UNTEN = 3.15, HOEHE = 3.7, KNOECHEL = 0.42;

const TIPP = {
  sprung: 'Sprungangriff: Verlass den roten Kreis, bevor er landet.',
  sturm: 'Sturmlauf: Weich zur Seite aus – prallt er gegen eine Säule, ist er benommen!',
  krallen: 'Krallenhiebe: Abstand halten oder nach hinten rollen.',
  schweif: 'Schweifschlag: Spring über den Schweif oder bleib auf Abstand.',
  stacheln: 'Glutstacheln: In Bewegung bleiben und die roten Kreise meiden.',
};

export class Glutjaeger extends BossGrundlage {
  constructor(level, arena) {
    super(level, arena, { farbe: GLUT, beinMass: [OBEN, UNTEN] });
    this.name = 'GLUTJÄGER';
    this.leben = this.lebenMax = 2250 * level.spiel.schwierigkeit.feindLeben;
    this.radius = 2.4;
    this.aktiv = this.zerstoert = false;
    this.zustand = 'ruhe';
    this.zustandZeit = this.zeit = this.gier = this.hitze = this.auf = this.neig = this.roll = 0;
    this.dauer = 1;
    this.geschw = V(0, 0, 0);
    this.kreisSinn = 1;
    this.luft = 0;
    this.gezeigt = new Set();
    this.trefferMeshes = [];
    this.wellen = [];
    this.einschlaege = [];
    this.spur = [];
    this.m = {
      weiss: new THREE.MeshStandardMaterial({ color: 0xb2aca4, roughness: 0.38, metalness: 0.4 }),
      grau: new THREE.MeshStandardMaterial({ color: 0x5c5854, roughness: 0.42, metalness: 0.65 }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x1b1918, roughness: 0.4, metalness: 0.85 }),
      glut: new THREE.MeshStandardMaterial({ color: 0x4a1808, emissive: GLUT, emissiveIntensity: 1.5 }),
      stachel: new THREE.MeshStandardMaterial({ color: 0xa04818, emissive: 0xff5a14, emissiveIntensity: 0.5, roughness: 0.35 }),
      kern: new THREE.MeshStandardMaterial({ color: 0x0c3438, emissive: 0x4fe6f0, emissiveIntensity: 0.3 }),
    };
    this.m.weiss.userData.detail = [0.6, 0.25, 0.6, 0.3];
    this.wurzel = new THREE.Group();
    this.wurzel.userData.dynamisch = true;
    level.szene.add(this.wurzel);
    this.bauen();
    verdichten(this.wurzel, this);
    veredeln(this.wurzel);
    this.verdichtet = true;
    this.marker = this.zusatz(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), 0xff4020);
    this.bahn = this.zusatz(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), 0xff3a14);
    this.licht = new THREE.PointLight(GLUT, 0, 16, 1.5);
    this.wurzel.add(this.licht);
    this.rumpf.position.set(arena.x, 0, arena.z);
    for (const b of this.beine) this.standort(b, b.fuss);
    this.haltung(0.016);
  }

  // ------------------------------------------------------------- Aufbau
  bauen() {
    const m = this.m, W = this.wurzel, t = (...a) => this.teil(...a);
    let nr = 500;
    const dreh = (o, x = 0, y = 0, z = 0) => {
      o.rotation.set(x, y, z);
      return o;
    };
    // Gebogener Dorn, Spitze zeigt nach oben und neigt sich nach −z
    const dorn = (r, h, bogen) => {
      const g = new THREE.ConeGeometry(r, h, 10, 10).translate(0, h / 2, 0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * 1.7 - (p.getY(i) / h) ** 2 * bogen);
      g.computeVertexNormals();
      return g;
    };
    const R = (this.rumpf = this.gelenk(W, 0, 0, 0));
    R.scale.setScalar(G);
    // Brustkorb, Taille und Becken
    t(R, platte(1.5, 1.35, 2.3, nr++), m.dunkel, 0, 0, 0.75, true);
    t(R, platte(1.05, 0.9, 1.9, nr++), m.dunkel, 0, 0.02, -0.9, true);
    t(R, platte(1.35, 1.05, 1.4, nr++), m.grau, 0, 0.05, -2.0, true);
    for (const z of [-0.35, -0.75, -1.15]) dreh(t(R, new THREE.TorusGeometry(0.56, 0.075, 8, 28), m.glut, 0, 0.02, z));
    for (const s of [-1, 1]) {
      dreh(t(R, platte(0.32, 1.25, 1.9, nr++), m.weiss, s * 0.78, 0.05, 0.85, true), 0, s * 0.08, s * 0.16);
      dreh(t(R, platte(0.3, 0.6, 1.2, nr++), m.weiss, s * 0.62, -0.52, 0.85), 0, 0, -s * 0.7);
      dreh(t(R, platte(0.26, 0.85, 1.3, nr++), m.weiss, s * 0.68, 0.18, -2.0, true), 0, -s * 0.12, s * 0.2);
      dreh(t(R, new THREE.BoxGeometry(0.06, 0.09, 1.25), m.glut, s * 0.96, 0.02, 0.85), 0, s * 0.08, 0);
      for (const z of [0.2, 0.7, 1.2]) dreh(t(R, new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8), m.grau, s * 0.5, -0.55, z), 0, 0, s * 0.9);
    }
    // Rückenpanzer: zwei Klappen über dem türkisen Kühlkern
    this.klappen = [-1, 1].map((s) => {
      const g = this.gelenk(R, s * 0.62, 0.62, 0.3);
      for (const [z, l] of [[0.95, 0.95], [0.1, 0.95], [-0.75, 0.85]]) dreh(t(g, platte(0.66, 0.24, l, nr++), m.weiss, -s * 0.3, 0.12, z, true), 0, 0, -s * 0.12);
      return g;
    });
    this.kern = t(R, new THREE.CapsuleGeometry(0.42, 1.7, 6, 18).rotateX(Math.PI / 2), m.kern, 0, 0.5, 0.35, true);
    this.kern.userData.kern = true;
    for (const z of [-0.35, 0.1, 0.55, 1.0]) t(R, new THREE.TorusGeometry(0.48, 0.06, 8, 20), m.grau, 0, 0.5, z);
    // Sechs glühende Rückenstacheln (Bild 3)
    this.stacheln = [1.5, 1.0, 0.45, -0.1, -0.65, -1.2].map((z, i) => {
      const h = [1.35, 1.75, 2.0, 1.95, 1.65, 1.25][i], g = this.gelenk(R, 0, 0.66, z);
      g.userData.neig = -0.35 - i * 0.07;
      t(g, dorn(0.13, h, h * 0.42), m.stachel, 0, 0, 0, true).userData.kern = true;
      t(g, new THREE.CylinderGeometry(0.17, 0.24, 0.26, 10), m.dunkel, 0, 0.05, 0);
      return g;
    });
    // Hals und keilförmiger Kopf mit Glutspalt
    const H = (this.hals = this.gelenk(R, 0, 0.25, 1.85));
    dreh(t(H, new THREE.CylinderGeometry(0.34, 0.46, 1.0, 16), m.dunkel, 0, 0.05, 0.4, true), Math.PI / 2);
    for (const z of [0.15, 0.45, 0.75]) t(H, new THREE.TorusGeometry(0.42 - z * 0.08, 0.06, 8, 24), m.glut, 0, 0.05, z);
    const K = (this.kopf = this.gelenk(H, 0, 0.1, 0.95));
    t(K, platte(0.62, 0.62, 1.2, nr++), m.dunkel, 0, 0, 0.25, true);
    for (const s of [-1, 1]) {
      dreh(t(K, platte(0.44, 0.6, 1.75, nr++, 0.25), m.weiss, s * 0.34, 0.16, 0.5, true), 0.12, -s * 0.13, s * 0.3);
      dreh(t(K, platte(0.3, 0.34, 1.25, nr++, 0.35), m.weiss, s * 0.27, -0.26, 0.65, true), -0.12, -s * 0.16, -s * 0.2);
      dreh(t(K, dorn(0.13, 0.95, 0.3), m.weiss, s * 0.42, 0.34, -0.15), -1.15, 0, -s * 0.3);
      dreh(t(K, new THREE.BoxGeometry(0.05, 0.12, 0.42), m.glut, s * 0.53, 0.02, 0.75), 0, -s * 0.13, 0);
    }
    dreh(t(K, new THREE.BoxGeometry(0.13, 0.08, 1.35), m.glut, 0, 0.34, 0.62), 0.24);
    dreh(t(K, dorn(0.17, 0.75, 0.18), m.weiss, 0, 0.06, 1.25), Math.PI / 2 + 0.35, 0, 0);
    // Schweif aus zehn Gliedern, das letzte trägt eine Klinge
    this.schweif = [];
    let e = this.gelenk(R, 0, 0.15, -2.65);
    for (let i = 0; i < 10; i++) {
      const d = 1 - i * 0.07, l = 0.62;
      dreh(t(e, new THREE.CylinderGeometry(0.3 * d, 0.36 * d, l, 12), m.dunkel, 0, 0, -l / 2, true), -Math.PI / 2);
      t(e, platte(0.62 * d, 0.22 * d, l * 0.95, nr++), m.weiss, 0, 0.27 * d, -l / 2);
      if (i % 2) t(e, new THREE.TorusGeometry(0.35 * d, 0.045, 6, 20), m.glut, 0, 0, -l);
      this.schweif.push(e);
      e = this.gelenk(e, 0, 0, -l);
    }
    dreh(t(e, dorn(0.17, 1.5, 0.35), m.stachel, 0, 0, 0), -Math.PI / 2);
    // Beine: Weltkoordinaten, damit die Klauen fest auf dem Boden stehen
    this.beine = [];
    for (const vorn of [1, 0]) for (const s of [-1, 1]) {
      const k = vorn ? 1.12 : 0.98, b = { s, vorn, huefte: V(s * 0.85, vorn ? 0 : 0.02, vorn ? 1.25 : -2.05), stand: V(s * (vorn ? 2.75 : 2.3), 0, vorn ? 3.9 : -3.9), fuss: V(0, 0, 0), t: 1, von: V(0, 0, 0), nach: V(0, 0, 0) };
      b.gelenk = this.gelenk(W, 0, 0, 0);
      t(b.gelenk, new THREE.SphereGeometry(0.52 * k, 16, 12), m.dunkel);
      b.oben = this.gelenk(W, 0, 0, 0);
      dreh(t(b.oben, new THREE.CylinderGeometry(0.25 * k, 0.32 * k, OBEN, 12), m.dunkel, 0, 0, OBEN / 2), Math.PI / 2);
      dreh(t(b.oben, platte(1.0 * k, 0.5 * k, 1.9, nr++), m.weiss, 0, 0.36 * k, 0.95, true), -0.05);
      t(b.oben, platte(0.72 * k, 0.4 * k, 1.1, nr++), m.weiss, 0, 0.3 * k, 2.15, true);
      for (const q of [-1, 1]) t(b.oben, new THREE.CylinderGeometry(0.075, 0.075, 1.9, 8).rotateX(Math.PI / 2), m.grau, q * 0.33 * k, -0.18, 1.35);
      b.knie = this.gelenk(W, 0, 0, 0);
      dreh(t(b.knie, new THREE.CylinderGeometry(0.4 * k, 0.4 * k, 0.66 * k, 16), m.dunkel), 0, 0, Math.PI / 2);
      dreh(t(b.knie, new THREE.TorusGeometry(0.27 * k, 0.05, 8, 20), m.glut, b.s * 0.35 * k, 0, 0), 0, Math.PI / 2);
      b.unten = this.gelenk(W, 0, 0, 0);
      dreh(t(b.unten, new THREE.CylinderGeometry(0.17 * k, 0.27 * k, UNTEN, 12), m.dunkel, 0, 0, UNTEN / 2), Math.PI / 2);
      dreh(t(b.unten, platte(0.72 * k, 0.4 * k, 1.8, nr++, 0.15), m.weiss, 0, 0.27 * k, 0.95, true), 0.06);
      t(b.unten, platte(0.5 * k, 0.32 * k, 1.0, nr++), m.weiss, 0, 0.2 * k, 2.25, true);
      dreh(t(b.unten, dorn(0.14 * k, 1.05, 0.3), m.weiss, 0, 0.35 * k, 0.45), -0.75, 0, 0);
      t(b.unten, new THREE.BoxGeometry(0.1, 0.06, 0.9), m.glut, 0, 0.47 * k, 1.1);
      b.pfote = this.gelenk(W, 0, 0, 0);
      t(b.pfote, platte(0.7 * k, 0.4, 0.8 * k, nr++), m.grau, 0, -0.08, 0, true);
      for (const w of [-0.65, -0.22, 0.22, 0.65, Math.PI]) {
        const f = this.gelenk(b.pfote, Math.sin(w) * 0.32 * k, -0.02, Math.cos(w) * 0.32 * k);
        f.rotation.y = w;
        dreh(t(f, platte(0.24 * k, 0.24, 0.6 * k, nr++), m.dunkel, 0, 0.06, 0.2), 0.12);
        dreh(t(f, dorn(0.12 * k, 0.85 * k, -0.3), m.weiss, 0, 0.05, 0.42 * k), Math.PI / 2 + 0.1);
      }
      this.beine.push(b);
    }
  }

  standort(b, o, vorlauf = 0) {
    const c = Math.cos(this.gier), s = Math.sin(this.gier), p = b.stand, q = this.rumpf.position;
    return o.set(q.x + p.x * c + p.z * s + this.geschw.x * vorlauf, this.y0, q.z - p.x * s + p.z * c + this.geschw.z * vorlauf);
  }

  // ------------------------------------------------------------- Zustand
  get offen() {
    return this.zustand === 'kuehlen' || this.zustand === 'benommen';
  }

  get phase2() {
    return this.leben < this.lebenMax * 0.5;
  }

  mittelpunkt(ziel) {
    return ziel.copy(this.rumpf.position);
  }

  get statusText() {
    switch (this.zustand) {
      case 'tod': return 'KERNSCHMELZE';
      case 'kuehlen': return '◆ KÜHLSYSTEM AKTIV – PANZER OFFEN, JETZT FEUERN ◆';
      case 'benommen': return '◆ AUFPRALL – KURZ BENOMMEN ◆';
      default: return `PANZER GESCHLOSSEN · HITZE ${Math.round(Math.min(1, this.hitze) * 100)} %`;
    }
  }

  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert || !this.aktiv || ['tod', 'ruhe', 'erwachen'].includes(this.zustand)) return null;
    const kern = optionen.mesh?.userData.kern;
    const faktor = this.offen ? (kern ? 1.6 : optionen.flaeche ? 0.8 : 1.15) : 0.24;
    this.leben = Math.max(0, this.leben - menge * faktor);
    if (this.offen && kern) this.m.kern.emissiveIntensity = 4;
    if (this.leben <= 0) {
      this.wechsel('tod');
      spiele('boss_tod');
      return 'kill';
    }
    return this.offen ? 'schwach' : 'panzer';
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
    this.ausgefuehrt = 0;
    this.marker.visible = this.bahn.visible = false;
    if (z === 'lauern') this.dauer = (0.35 + Math.random() * 0.45) / (this.phase2 ? 1.35 : 1);
  }

  // Jeder Angriff heizt auf; überhitzt muss er kühlen
  angriffEnde() {
    this.hitze += this.phase2 ? 0.21 : 0.26;
    if (this.hitze < 1) return this.wechsel('lauern');
    this.wechsel('kuehlen');
    spiele('generator');
    this.level.bossKuehlt?.();
  }

  tipp(id) {
    if (this.gezeigt.has(id)) return;
    this.gezeigt.add(id);
    this.level.hinweis(TIPP[id], 5000);
  }

  naechsterAngriff(ab) {
    const da = ab < 7.5 ? ['krallen', 'krallen', 'schweif', 'sprung'] : ab < 17 ? ['sprung', 'sturm', 'sturm'] : ['sturm', 'sprung', 'stacheln'];
    if (this.phase2 && ab >= 7.5) da.push('stacheln');
    const wahl = da.filter((x) => x !== this.letzter);
    this.letzter = wahl[Math.floor(Math.random() * wahl.length)] || 'sturm';
    this.wechsel(this.letzter);
    this.tipp(this.letzter);
    spiele(this.letzter === 'sturm' ? 'motor' : 'warnung');
  }

  // Bewegt den Rumpf; meldet, ob ihn eine Säule aufgehalten hat ('wand' am Rand)
  schieben(dt) {
    const p = this.rumpf.position, a = this.arena;
    p.x += this.geschw.x * dt;
    p.z += this.geschw.z * dt;
    const x = p.x, z = p.z, y = p.y;
    p.y = this.y0;
    this.level.kollidieren(p, 2, 3);
    p.y = y;
    const stoss = Math.hypot(p.x - x, p.z - z), dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz), max = a.r - 4;
    if (d > max) {
      p.x = a.x + (dx / d) * max;
      p.z = a.z + (dz / d) * max;
      return 'wand';
    }
    return stoss > 0.02 ? 'saeule' : null;
  }

  glutspur(p) {
    const mesh = new THREE.Mesh(this.marker.geometry, this.marker.material.clone());
    mesh.position.set(p.x, this.y0 + 0.06, p.z);
    mesh.scale.setScalar(1.3);
    this.level.szene.add(mesh);
    this.spur.push({ mesh, t: 4.5 });
  }

  spurAktualisieren(dt, spieler) {
    this.brand = (this.brand || 0) - dt;
    const sp = spieler.position;
    for (let i = this.spur.length - 1; i >= 0; i--) {
      const s = this.spur[i], o = s.mesh.position;
      s.t -= dt;
      s.mesh.material.opacity = Math.min(0.7, s.t * 0.5);
      if (Math.random() < dt * 9) this.level.spiel.effekte.partikelAusstossen(o.clone(), 2, { farbe: 0xff8a30, tempo: 1.6, leben: 0.7, groesse: 0.16, schwerkraft: 4 });
      if (this.brand <= 0 && s.t > 0.4 && sp.y < this.y0 + 0.5 && Math.hypot(sp.x - o.x, sp.z - o.z) < 1.35) {
        this.brand = 0.5;
        this.verletzen(spieler, 7, o);
      }
      if (s.t <= 0) {
        this.wegraeumen(s.mesh);
        this.spur.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------- Update
  update(dt, spieler) {
    this.zeit += dt;
    this.zustandZeit += dt;
    const t = this.zustandZeit, L = this.level, fx = L.spiel.effekte, sp = spieler.position, p = this.rumpf.position;
    const dx = sp.x - p.x, dz = sp.z - p.z, ab = Math.hypot(dx, dz) || 0.01, soll = Math.atan2(dx, dz), flink = this.phase2 ? 1.18 : 1;
    let wende = 5, tempo = null, hoehe = HOEHE, neig = 0, auf = 0, kopf = 0.32;
    const vorn = () => v1.set(Math.sin(this.gier), 0, Math.cos(this.gier));
    this.schwanz = 0;
    this.pranke = null;

    switch (this.zustand) {
      case 'ruhe':
        hoehe = 2.5;
        wende = 0;
        kopf = 0.5;
        break;
      case 'erwachen':
        hoehe = 2.5 + klemme((t - 0.5) / 1, 0, 1) * (HOEHE - 2.3);
        wende = 2;
        kopf = t > 1.4 && t < 2.8 ? -0.5 : 0;
        if (t > 1.5 && t - dt <= 1.5) {
          spiele('boss_erwachen');
          L.spiel.kamera.schuetteln(0.8);
          this.schockwelle(16, GLUT, p);
        }
        if (t > 3.2) this.wechsel('lauern');
        break;
      // Umkreist den Spieler und sucht die nächste Lücke
      case 'lauern': {
        const ziel = 11.5, r = klemme((ab - ziel) / 4, -1, 1);
        tempo = V((dx / ab) * r + (dz / ab) * this.kreisSinn, 0, (dz / ab) * r - (dx / ab) * this.kreisSinn).normalize().multiplyScalar(9 * flink);
        if (t > this.dauer && !spieler.tot && !spieler.gewonnen) {
          if (Math.random() < 0.4) this.kreisSinn *= -1;
          this.naechsterAngriff(ab);
        }
        break;
      }
      case 'sprung': {
        const vor = 0.62 / flink, flug = 0.55;
        if (t < vor) {
          tempo = V(0, 0, 0);
          hoehe = 2.5;
          neig = -0.12;
          if (t < vor * 0.72) this.zielOrt = this.inArena(V(sp.x + spieler.geschwindigkeit.x * 0.28, 0, sp.z + spieler.geschwindigkeit.z * 0.28));
          this.marker.visible = true;
          this.marker.position.copy(this.zielOrt).setY(this.y0 + 0.08);
          this.marker.scale.setScalar(3.4);
          this.marker.material.opacity = 0.4 + Math.abs(Math.sin(t * 18)) * 0.5;
          this.start = p.clone();
        } else if (t < vor + flug) {
          const f = (t - vor) / flug;
          wende = 2;
          this.luft = 1;
          p.x = this.start.x + (this.zielOrt.x - this.start.x) * f;
          p.z = this.start.z + (this.zielOrt.z - this.start.z) * f;
          hoehe = HOEHE + Math.sin(f * Math.PI) * 3.2;
          neig = -0.35 + f * 0.7;
          this.geschw.set(0, 0, 0);
        } else {
          if (!this.ausgefuehrt) {
            this.ausgefuehrt = 1;
            this.luft = 0;
            for (const b of this.beine) this.standort(b, b.fuss);
            if (Math.hypot(sp.x - p.x, sp.z - p.z) < 3.4 && sp.y < 2.5) this.verletzen(spieler, 24, p, 8);
            this.schockwelle(9, GLUT, p);
          }
          tempo = V(0, 0, 0);
          hoehe = 2.8;
          wende = 1;
          if (t > vor + flug + 0.4) this.angriffEnde();
        }
        break;
      }
      case 'sturm': {
        const vor = 0.7 / flink;
        if (t < vor) {
          tempo = V(0, 0, 0);
          hoehe = 2.9;
          kopf = 0.25;
          wende = t < vor * 0.7 ? 7 : 0;
          this.bahn.visible = true;
          this.bahn.position.copy(p).setY(this.y0 + 0.07);
          this.bahn.rotation.y = this.gier;
          this.bahn.scale.set(3.4, 1, 27);
          this.bahn.material.opacity = 0.12 + (t / vor) * 0.28;
          this.weg = 0;
          this.traf = false;
        } else if (!this.ausgefuehrt) {
          this.bahn.visible = false;
          wende = 0;
          neig = 0.06;
          kopf = 0.2;
          tempo = vorn().clone().multiplyScalar(25 * flink);
          this.geschw.copy(tempo);
          this.weg += 25 * flink * dt;
          const mund = p.clone().addScaledVector(vorn(), 2.4);
          if (!this.traf && (Math.hypot(sp.x - p.x, sp.z - p.z) < 2.3 || Math.hypot(sp.x - mund.x, sp.z - mund.z) < 1.9) && sp.y < 2.6) {
            this.traf = true;
            this.verletzen(spieler, 24, p, 9);
          }
          if (this.phase2 && Math.floor(this.weg / 1.9) > Math.floor((this.weg - 25 * dt) / 1.9)) this.glutspur(p);
          if (this.prall === 'saeule' && this.weg > 1.5) {
            fx.explosion(mund.clone().setY(2), 0xffa050, 1.4);
            L.spiel.kamera.schuetteln(0.9);
            spiele('boss_stampfen');
            this.geschw.set(0, 0, 0);
            this.wechsel('benommen');
            L.bossPrall?.();
          } else if (this.weg > 27 || this.prall === 'wand') {
            this.ausgefuehrt = 1;
            this.ende = t;
          }
        } else {
          tempo = V(0, 0, 0);
          if (t > this.ende + 0.35) this.angriffEnde();
        }
        break;
      }
      case 'krallen': {
        const takt = 0.62 / flink, n = this.phase2 ? 3 : 2, k = Math.floor(t / takt), f = (t / takt) % 1;
        if (k >= n) {
          this.angriffEnde();
          break;
        }
        wende = f < 0.5 ? 8 : 0;
        tempo = f > 0.5 && f < 0.85 ? vorn().clone().multiplyScalar(11) : V(0, 0, 0);
        this.pranke = { s: k % 2 ? 1 : -1, f };
        neig = f < 0.5 ? -0.14 : 0.1;
        if (this.ausgefuehrt <= k && f > 0.68) {
          this.ausgefuehrt = k + 1;
          const o = p.clone().addScaledVector(vorn(), 3.4);
          fx.partikelAusstossen(o.clone().setY(0.6), 18, { farbe: 0xffa050, tempo: 8, leben: 0.4, groesse: 0.09 });
          spiele('einschlag');
          if (Math.hypot(sp.x - o.x, sp.z - o.z) < 3 && sp.y < 2.6) this.verletzen(spieler, 13, p, 6);
        }
        break;
      }
      case 'schweif': {
        const vor = 0.6 / flink;
        tempo = V(0, 0, 0);
        wende = 0;
        hoehe = 3.2;
        this.marker.visible = t < vor + 0.5;
        this.marker.position.copy(p).setY(this.y0 + 0.08);
        this.marker.scale.setScalar(8);
        this.marker.material.opacity = 0.3 + Math.abs(Math.sin(t * 18)) * 0.4;
        if (t < vor) this.schwanz = -0.13 * (t / vor);
        else if (t < vor + 0.5) {
          this.gier += (Math.PI * 2 * dt) / 0.5;
          this.schwanz = 0.05;
          if (!this.ausgefuehrt && t > vor + 0.12) {
            this.ausgefuehrt = 1;
            spiele('boss_stampfen');
            if (ab < 8 && sp.y < this.y0 + 0.7) this.verletzen(spieler, 17, p, 8);
          }
        } else if (t > vor + 0.9) this.angriffEnde();
        break;
      }
      case 'stacheln': {
        const n = this.phase2 ? 8 : 6;
        tempo = V(0, 0, 0);
        neig = 0.12;
        if (t > 0.5 + this.ausgefuehrt * 0.13 && this.ausgefuehrt < n) {
          const i = this.ausgefuehrt++, o = this.stacheln[i % 6].getWorldPosition(V(0, 0, 0)), w = i * 2.4, r = i ? 1.4 + (i % 3) * 2 : 0;
          fx.blitz(o, GLUT, 10, 0.12, 8);
          fx.partikelAusstossen(o, 8, { farbe: 0xffa040, tempo: 9, leben: 0.5, groesse: 0.12 });
          spiele('feindschuss');
          this.einschlagPlanen(sp.x + spieler.geschwindigkeit.x * 0.5 + Math.sin(w) * r, sp.z + spieler.geschwindigkeit.z * 0.5 + Math.cos(w) * r, 1.15);
        }
        if (t > 1.1 + n * 0.13) this.angriffEnde();
        break;
      }
      // ---------- Kühlen: Panzer offen, Hitze fällt
      case 'kuehlen': {
        const lang = this.phase2 ? 4.4 : 5;
        tempo = V(0, 0, 0);
        wende = 0.25;
        hoehe = 2.2;
        auf = t < lang - 0.4 ? 1 : 0;
        kopf = 0.45;
        this.hitze = Math.max(0, 1 - t / lang);
        if (Math.random() < dt * 26) fx.partikelAusstossen(this.rumpf.localToWorld(V((Math.random() - 0.5) * 1.6, 0.8, Math.random() * 2 - 0.6)), 3, { farbe: 0xd8d0cc, tempo: 3, leben: 1.1, groesse: 0.4, schwerkraft: 2.5 });
        if (t > lang) this.wechsel('lauern');
        break;
      }
      case 'benommen':
        tempo = V(0, 0, 0);
        wende = 0;
        hoehe = 2.1;
        auf = t < 2.6 ? 0.8 : 0;
        kopf = 0.5 + Math.sin(t * 9) * 0.1;
        if (Math.random() < dt * 14) fx.partikelAusstossen(this.kopf.getWorldPosition(V(0, 0, 0)), 3, { farbe: 0xffd080, tempo: 5, leben: 0.4, groesse: 0.08 });
        if (t > 3) this.angriffEnde();
        break;
      case 'tod':
        tempo = V(0, 0, 0);
        wende = 0;
        hoehe = HOEHE - klemme(t / 1.6, 0, 1) * 2.6;
        this.roll = klemme(t / 2, 0, 1) * 0.35;
        auf = 1;
        this.hitze = Math.random();
        if (Math.random() < dt * 9) {
          fx.explosion(p.clone().add(V((Math.random() - 0.5) * 4, Math.random() * 1.5, (Math.random() - 0.5) * 5)), Math.random() < 0.5 ? GLUT : 0xffa040, 1);
          spiele('explosion');
          L.spiel.kamera.schuetteln(0.3);
        }
        if (t > 3.2) return this.sterben();
        break;
    }

    if (wende) this.gier += klemme(winkel(soll - this.gier), -wende * dt, wende * dt);
    if (tempo) this.geschw.lerp(tempo, Math.min(1, dt * (this.zustand === 'sturm' ? 30 : 9)));
    else if (!this.luft) this.geschw.multiplyScalar(Math.max(0, 1 - dt * 9));
    this.prall = this.luft ? null : this.schieben(dt);
    if (this.prall && this.zustand === 'lauern') this.kreisSinn *= t > 0.4 && Math.random() < dt * 6 ? -1 : 1;
    // Der Körper schiebt den Spieler weg, statt durch ihn hindurchzulaufen
    if (this.aktiv && !this.luft && ab < 1.9 && sp.y < 2.5 && this.zustand !== 'sturm') {
      sp.x += (dx / ab) * (1.9 - ab);
      sp.z += (dz / ab) * (1.9 - ab);
    }
    const w = Math.min(1, dt * (this.luft ? 30 : 8));
    p.y += (this.y0 + hoehe + (this.zustand === 'lauern' ? Math.sin(this.zeit * 11) * 0.09 : Math.sin(this.zeit * 1.6) * 0.05) - p.y) * w;
    this.neig += (neig - this.neig) * w;
    this.auf += (auf - this.auf) * Math.min(1, dt * 7);
    this.hals.rotation.x += (kopf - 0.05 - this.hals.rotation.x) * Math.min(1, dt * 7);
    this.hals.rotation.y = this.zustand === 'tod' ? 0.4 : klemme(winkel(soll - this.gier), -0.7, 0.7);
    this.haltung(dt);
    this.wellenAktualisieren(dt, spieler);
    this.einschlaegeAktualisieren(dt, spieler);
    this.spurAktualisieren(dt, spieler);
  }

  inArena(o) {
    const a = this.arena, d = Math.hypot(o.x - a.x, o.z - a.z), max = a.r - 4.5;
    if (d > max) o.set(a.x + ((o.x - a.x) / d) * max, 0, a.z + ((o.z - a.z) / d) * max);
    this.level.kollidieren(o, 2.2, 3);
    return o;
  }

  // ------------------------------------------------------------- Haltung
  haltung(dt) {
    const R = this.rumpf, tempo = Math.hypot(this.geschw.x, this.geschw.z), m = this.m;
    R.rotation.set(this.neig, this.gier, this.roll, 'YXZ');
    R.updateMatrixWorld(true);
    this.klappen.forEach((g, i) => (g.rotation.z = (i ? -1 : 1) * this.auf * 2.3));
    for (const g of this.stacheln) g.rotation.x = g.userData.neig - this.auf * 0.25 + (1 - Math.min(1, this.hitze)) * -0.2;
    const h = Math.min(1, this.hitze);
    m.stachel.emissiveIntensity += (0.35 + h * 2 + (h > 0.8 ? Math.sin(this.zeit * 20) * 0.4 : 0) - m.stachel.emissiveIntensity) * Math.min(1, dt * 6);
    m.kern.emissiveIntensity += (0.2 + this.auf * (2.2 + Math.sin(this.zeit * 14) * 0.4) - m.kern.emissiveIntensity) * Math.min(1, dt * 7);
    m.glut.emissiveIntensity = this.aktiv ? 1.1 + h * 0.7 : 0.25;
    this.licht.position.copy(R.position).setY(R.position.y + 1.6);
    this.licht.color.set(this.auf > 0.5 ? 0x5fe8f0 : GLUT);
    this.licht.intensity = this.aktiv ? 8 + h * 12 : 2;
    // Schweif: Bogen nach oben, schwingt beim Laufen nach
    this.schweif.forEach((g, i) => {
      g.rotation.x = (i ? -0.09 : 0.42) + Math.sin(this.zeit * 1.7 - i * 0.4) * 0.03;
      const zu = Math.sin(this.zeit * (2 + tempo * 0.35) - i * 0.45) * (0.05 + tempo * 0.003) + (this.schwanz || 0) * 3;
      g.rotation.y += (zu - g.rotation.y) * Math.min(1, dt * 10);
    });

    const paare = [this.beine[0], this.beine[3]], schreitet = (b) => b.t < 1;
    for (const b of this.beine) {
      const partner = paare.includes(b) ? this.beine.filter((x) => !paare.includes(x)) : paare;
      const heben = this.pranke && b.vorn && b.s === this.pranke.s;
      if (this.luft) {
        // Im Sprung zieht er die Beine an und streckt sie vor der Landung
        b.t = 1;
        b.fuss.copy(R.localToWorld(v1.set(b.s * 1.6, -1.55, b.vorn ? 2.6 : -3)));
      } else if (heben) {
        b.t = 1;
        const f = this.pranke.f, hoch = f < 0.5 ? f * 2 : Math.max(0, 1 - (f - 0.5) * 5.5);
        b.fuss.copy(R.localToWorld(v1.set(b.s * (1.9 - (f > 0.5 ? 1.2 : 0)), -2 + hoch * 2.6, f < 0.5 ? 2.3 : 3.5)));
        b.fuss.y = Math.max(this.y0, b.fuss.y);
      } else if (b.t < 1) {
        b.t = Math.min(1, b.t + dt / b.dauer);
        this.standort(b, b.nach, 0.1);
        b.fuss.lerpVectors(b.von, b.nach, b.t);
        b.fuss.y = this.y0 + Math.sin(b.t * Math.PI) * b.hub;
        if (b.t === 1 && this.aktiv && tempo > 4) {
          this.level.spiel.effekte.partikelAusstossen(b.fuss.clone().setY(0.1), 3, { farbe: 0xff9a50, tempo: 3, leben: 0.35, groesse: 0.07 });
          if (b.vorn && this.zeit - (this.klang || 0) > 0.16) {
            this.klang = this.zeit;
            spiele('boss_schritt');
          }
        }
      } else {
        b.fuss.y = this.y0;
        const weit = this.standort(b, v1, 0.1).distanceTo(b.fuss);
        if (weit > 0.7 + tempo * 0.03 && (!partner.some(schreitet) || weit > 3)) {
          b.von.copy(b.fuss);
          Object.assign(b, { t: 0, dauer: klemme(0.3 - tempo * 0.012, 0.09, 0.3), hub: 0.5 + tempo * 0.025 });
        }
      }
      const H = R.localToWorld(v1.copy(b.huefte)).clone(), F = v2.copy(b.fuss).setY(b.fuss.y + KNOECHEL).clone();
      const r = F.clone().sub(H), d = klemme(r.length(), 1.2, OBEN + UNTEN - 0.05);
      r.normalize();
      F.copy(H).addScaledVector(r, d);
      const a = (OBEN * OBEN - UNTEN * UNTEN + d * d) / (2 * d), q = Math.sqrt(Math.max(0, OBEN * OBEN - a * a));
      const aussen = V(b.s * 0.75, 1, b.vorn ? 0.1 : -0.25).applyAxisAngle(V(0, 1, 0), this.gier);
      aussen.addScaledVector(r, -aussen.dot(r)).normalize();
      const K = H.clone().addScaledVector(r, a).addScaledVector(aussen, q);
      b.gelenk.position.copy(H);
      b.oben.position.copy(H);
      b.oben.lookAt(K);
      b.knie.position.copy(K);
      b.knie.rotation.y = this.gier;
      b.unten.position.copy(K);
      b.unten.lookAt(F);
      b.pfote.position.copy(F);
      b.pfote.rotation.y = this.gier + b.s * (b.vorn ? 0.12 : 0.3);
    }
  }

  sterben() {
    this.zerstoert = true;
    const o = this.rumpf.position.clone();
    this.wurzel.visible = this.marker.visible = this.bahn.visible = false;
    this.licht.intensity = 0;
    this.level.trefferObjekte = this.level.trefferObjekte.filter((x) => !this.trefferMeshes.includes(x));
    for (const l of [this.einschlaege, this.wellen, this.spur]) for (const e of l) this.wegraeumen(e.mesh);
    this.einschlaege = [];
    this.wellen = [];
    this.spur = [];
    for (const [x, z] of [[0, 0], [2, 2], [-2, -2]]) this.level.spiel.effekte.explosion(o.clone().add(V(x, 0.5, z)), GLUT, 2.6);
    this.level.spiel.kamera.schuetteln(1);
    spiele('explosion');
    this.level.bossBesiegt?.();
  }
}

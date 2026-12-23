import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// Gegner des autonomen Verteidigungssystems.
//  - Aufklärungsdrohne: fliegt, umkreist den Spieler, feuert Einzelschüsse
//  - Späher: vierbeiniger Roboter mit Suchscheinwerfer, feuert Salven
// ---------------------------------------------------------------------------

let M = null;
function mat() {
  if (M) return M;
  M = {
    huelle: new THREE.MeshStandardMaterial({ color: 0x5a5c5e, roughness: 0.45, metalness: 0.75 }),
    dunkel: new THREE.MeshStandardMaterial({ color: 0x252729, roughness: 0.55, metalness: 0.7 }),
    gelb: new THREE.MeshStandardMaterial({ color: 0x8a7a50, roughness: 0.5, metalness: 0.6 }),
    licht: new THREE.MeshStandardMaterial({ color: 0xffb050, emissive: 0xff9a30, emissiveIntensity: 2.2 }),
  };
  return M;
}

const box = (b, h, t, r = 0.03) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();

function teil(eltern, geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  eltern.add(m);
  return m;
}

export class Feind {
  constructor(level, ort, { leben, gruppeId = null, radius = 0.6 }) {
    this.level = level;
    this.gruppeId = gruppeId;
    this.gruppe = new THREE.Group();
    this.gruppe.position.copy(ort);
    this.trefferMeshes = [];
    const faktor = level.spiel.schwierigkeit.feindLeben;
    this.leben = leben * faktor;
    this.lebenMax = this.leben;
    this.radius = radius;
    this.zerstoert = false;
    this.alarmiert = false;
    this.aufblitzen = 0;
    this.zeit = Math.random() * 10;
    this.augeMat = mat().licht.clone();
  }

  mittelpunkt(ziel) {
    return this.gruppe.getWorldPosition(ziel);
  }

  schaden(menge) {
    if (this.zerstoert) return null;
    this.leben -= menge;
    this.aufblitzen = 0.08;
    this.alarmiert = true;
    if (this.leben <= 0) {
      this.zerstoeren();
      return 'kill';
    }
    return 'treffer';
  }

  zerstoeren() {
    this.zerstoert = true;
    const ort = this.mittelpunkt(new THREE.Vector3());
    this.level.spiel.effekte.explosion(ort, 0xff8a2a, 0.9);
    this.level.spiel.kamera.schuetteln(0.25);
    spiele('explosion');
    this.level.szene.remove(this.gruppe);
    this.level.feindEntfernt(this);
    this.level.beiFeindZerstoert?.(this);
  }

  blinken(dt) {
    this.aufblitzen = Math.max(0, this.aufblitzen - dt);
    this.augeMat.emissiveIntensity = this.aufblitzen > 0 ? 8 : 2 + Math.sin(this.zeit * 7) * 0.5;
  }
}

// ---------------------------------------------------------------------------
export class Aufklaerungsdrohne extends Feind {
  constructor(level, ort, optionen = {}) {
    super(level, ort, { leben: 40, radius: 0.55, ...optionen });
    const m = mat();
    const g = this.gruppe;
    const koerper = teil(g, new THREE.SphereGeometry(0.38, 16, 12), m.huelle);
    koerper.scale.set(1, 0.7, 1.25);
    teil(g, box(0.9, 0.08, 0.25), m.dunkel, 0, 0.05, -0.1);
    for (const x of [-0.55, 0.55]) {
      const rotor = teil(g, new THREE.CylinderGeometry(0.22, 0.22, 0.05, 16), m.dunkel, x, 0.1, -0.1);
      rotor.userData.rotor = true;
      teil(g, new THREE.TorusGeometry(0.24, 0.025, 6, 20), m.huelle, x, 0.1, -0.1).rotation.x = Math.PI / 2;
    }
    const auge = teil(g, new THREE.SphereGeometry(0.11, 12, 10), this.augeMat, 0, -0.02, 0.42);
    teil(g, new THREE.CylinderGeometry(0.025, 0.025, 0.35, 8), m.dunkel, 0.18, -0.2, 0.25).rotation.x = Math.PI / 2;
    this.trefferMeshes.push(koerper, auge);
    this.geschw = new THREE.Vector3();
    this.feuer = 1.5 + Math.random() * 2;
    this.richtung = Math.random() < 0.5 ? 1 : -1;
    this.winkel = null;
    this.hoehe = 3.2 + Math.random() * 1.6;
    this.basis = ort.clone();
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.blinken(dt);
    const g = this.gruppe;
    const ziel = v1.copy(spieler.position).setY(spieler.position.y + 1.2);
    const abstand = g.position.distanceTo(ziel);
    if (!this.alarmiert && abstand < 30) this.alarmiert = true;

    for (const c of g.children) if (c.userData.rotor) c.rotation.y += dt * 30;

    if (!this.alarmiert || spieler.tot) {
      g.position.y = this.basis.y + Math.sin(this.zeit * 1.5) * 0.3;
      return;
    }
    if (this.winkel === null) this.winkel = Math.atan2(g.position.z - spieler.position.z, g.position.x - spieler.position.x);
    this.winkel += dt * 0.32 * this.richtung;
    const radius = 10 + Math.sin(this.zeit * 0.5) * 2;
    const soll = v2.set(
      spieler.position.x + Math.cos(this.winkel) * radius,
      spieler.position.y + this.hoehe + Math.sin(this.zeit * 1.3) * 0.6,
      spieler.position.z + Math.sin(this.winkel) * radius
    );
    this.geschw.addScaledVector(soll.sub(g.position), dt * 1.6);
    this.geschw.multiplyScalar(1 - dt * 1.4);
    if (this.geschw.length() > 7) this.geschw.setLength(7);
    const vorher = g.position.clone();
    g.position.addScaledVector(this.geschw, dt);
    if (level.punktInWand(g.position)) {
      g.position.copy(vorher);
      this.geschw.multiplyScalar(-0.5);
      this.richtung *= -1;
    }
    g.lookAt(ziel);
    g.rotation.z += Math.sin(this.zeit * 2) * 0.1;

    this.feuer -= dt;
    if (this.feuer <= 0 && abstand < 30 && !spieler.gewonnen) {
      this.feuer = 1.7 + Math.random() * 1.3;
      const muendung = g.localToWorld(new THREE.Vector3(0.18, -0.2, 0.45));
      if (level.sichtlinie(muendung, ziel)) {
        const vorhalt = ziel.clone().addScaledVector(spieler.geschwindigkeit, (abstand / 17) * 0.5);
        level.feuern(muendung, vorhalt, { tempo: 17, schaden: 7 });
        spiele('feindschuss');
      }
    }
  }
}

// ---------------------------------------------------------------------------
export class Spaeher extends Feind {
  constructor(level, ort, optionen = {}) {
    super(level, ort, { leben: 75, radius: 0.8, ...optionen });
    const m = mat();
    const g = this.gruppe;
    this.koerper = new THREE.Group();
    this.koerper.position.y = 0.72;
    g.add(this.koerper);
    const rumpf = teil(this.koerper, box(0.55, 0.38, 1.05, 0.08), m.huelle);
    teil(this.koerper, box(0.5, 0.12, 0.8, 0.04), m.gelb, 0, 0.22, -0.05);
    teil(this.koerper, box(0.6, 0.1, 0.3), m.dunkel, 0, 0.05, -0.45);
    // Kopf mit Scheinwerfer (wie im Leitstand-Bild)
    this.kopf = new THREE.Group();
    this.kopf.position.set(0, 0.12, 0.58);
    this.koerper.add(this.kopf);
    const kopf = teil(this.kopf, box(0.42, 0.3, 0.36, 0.06), m.huelle, 0, 0, 0.1);
    teil(this.kopf, box(0.3, 0.16, 0.05, 0.02), this.augeMat, 0, 0, 0.29);
    teil(this.kopf, new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8), m.dunkel, 0.25, -0.08, 0.15).rotation.x = Math.PI / 2;
    // Lichtkegel des Scheinwerfers (ohne echte Lichtquelle – spart Leistung)
    const kegel = new THREE.Mesh(
      new THREE.ConeGeometry(0.9, 3.2, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    kegel.rotation.x = -Math.PI / 2 + 0.25;
    kegel.position.set(0, -0.35, 1.85);
    this.kopf.add(kegel);
    this.trefferMeshes.push(rumpf, kopf);
    // Vier Beine mit Hüft- und Kniegelenk
    this.beine = [];
    for (const [x, z] of [[-0.3, 0.38], [0.3, 0.38], [-0.3, -0.38], [0.3, -0.38]]) {
      const huefte = new THREE.Group();
      huefte.position.set(x, -0.08, z);
      this.koerper.add(huefte);
      teil(huefte, new THREE.SphereGeometry(0.08, 10, 8), m.dunkel);
      teil(huefte, box(0.09, 0.4, 0.11), m.huelle, 0, -0.2, 0);
      const knie = new THREE.Group();
      knie.position.y = -0.38;
      huefte.add(knie);
      teil(knie, box(0.07, 0.36, 0.08), m.dunkel, 0, -0.17, 0);
      teil(knie, new THREE.SphereGeometry(0.055, 8, 6), m.gelb, 0, -0.36, 0);
      this.beine.push({ huefte, knie, phase: (x > 0 ? 0 : Math.PI) + (z > 0 ? 0 : Math.PI) });
    }
    this.gier = 0;
    this.phase = 0;
    this.feuer = 1.5 + Math.random() * 1.5;
    this.salve = 0;
    this.salveTimer = 0;
    this.seite = Math.random() < 0.5 ? 1 : -1;
    this.seitenTimer = 2 + Math.random() * 2;
  }

  mittelpunkt(ziel) {
    return this.koerper.getWorldPosition(ziel);
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.blinken(dt);
    const g = this.gruppe;
    const dx = spieler.position.x - g.position.x;
    const dz = spieler.position.z - g.position.z;
    const abstand = Math.hypot(dx, dz);
    const auge = this.kopf.getWorldPosition(v1);
    const ziel = v2.copy(spieler.position).setY(spieler.position.y + 1.1);

    if (!this.alarmiert && abstand < 26 && level.sichtlinie(auge, ziel)) this.alarmiert = true;

    let tempo = 0;
    if (this.alarmiert && !spieler.tot) {
      const vor = new THREE.Vector3(dx / abstand, 0, dz / abstand);
      const seit = new THREE.Vector3(-vor.z, 0, vor.x).multiplyScalar(this.seite);
      this.seitenTimer -= dt;
      if (this.seitenTimer <= 0) {
        this.seitenTimer = 2 + Math.random() * 2.5;
        this.seite *= -1;
      }
      const wunsch = new THREE.Vector3();
      if (abstand > 12) wunsch.add(vor);
      else if (abstand < 6) wunsch.addScaledVector(vor, -1);
      wunsch.addScaledVector(seit, abstand < 14 ? 0.8 : 0.2);
      if (wunsch.lengthSq() > 0) wunsch.normalize();
      tempo = 3.4;
      const vorher = g.position.clone();
      g.position.addScaledVector(wunsch, tempo * dt);
      level.kollidieren(g.position, 0.65, 1.2);
      const neuerBoden = level.bodenHoehe(g.position.x, g.position.z, g.position.y + 0.3);
      if (neuerBoden < vorher.y - 0.8) {
        g.position.copy(vorher); // Kante – nicht in den Abgrund laufen
        this.seite *= -1;
      } else g.position.y = neuerBoden;
      tempo = g.position.distanceTo(vorher) / dt;
      if (tempo < 0.5) this.seite *= -1;
      // Zum Spieler drehen
      const soll = Math.atan2(dx, dz);
      let d = soll - this.gier;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.gier += d * Math.min(1, dt * 6);
      g.rotation.y = this.gier;
      this.kopf.rotation.x = -Math.atan2(ziel.y - auge.y, abstand) * 0.8;

      // Salven
      this.feuer -= dt;
      if (this.feuer <= 0 && abstand < 26 && !spieler.gewonnen && level.sichtlinie(auge, ziel)) {
        this.feuer = 2.4 + Math.random() * 1.2;
        this.salve = 3;
        this.salveTimer = 0;
      }
      if (this.salve > 0) {
        this.salveTimer -= dt;
        if (this.salveTimer <= 0) {
          this.salve--;
          this.salveTimer = 0.17;
          const muendung = this.kopf.localToWorld(new THREE.Vector3(0.25, -0.08, 0.32));
          const streu = ziel.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.6));
          level.feuern(muendung, streu, { tempo: 19, schaden: 5, farbe: 0xffc040, groesse: 0.08 });
          spiele('feindschuss');
        }
      }
    }

    // Laufanimation (Trab)
    this.phase += dt * (2 + tempo * 2.6);
    const amp = Math.min(1, tempo / 3) * 0.45;
    for (const b of this.beine) {
      const s = Math.sin(this.phase + b.phase);
      b.huefte.rotation.x = s * amp;
      b.knie.rotation.x = -0.35 - Math.max(0, Math.cos(this.phase + b.phase)) * amp * 1.4;
    }
    this.koerper.position.y = 0.72 + Math.abs(Math.sin(this.phase)) * 0.04 * (amp > 0 ? 1 : 0) + Math.sin(this.zeit * 2) * 0.01;
  }
}

// ---------------------------------------------------------------------------
// Geschützturm: fest montiert, von einem Kontrollknoten mit Strom versorgt.
// Wird der Knoten deaktiviert, fährt der Turm herunter. Kann auch zerstört werden.
export class Geschuetzturm extends Feind {
  constructor(level, ort, drehung = 0, optionen = {}) {
    super(level, ort, { leben: 160, radius: 0.9, ...optionen });
    const m = mat();
    const g = this.gruppe;
    g.rotation.y = drehung;
    this.basisGier = drehung;
    this.strom = true;
    teil(g, new THREE.CylinderGeometry(0.75, 0.9, 0.5, 12), m.dunkel, 0, 0.25, 0);
    const saeule = teil(g, new THREE.CylinderGeometry(0.32, 0.4, 1.3, 10), m.huelle, 0, 1.1, 0);
    teil(g, new THREE.CylinderGeometry(0.78, 0.78, 0.08, 12), m.gelb, 0, 0.52, 0);
    this.kopf = new THREE.Group();
    this.kopf.position.y = 1.95;
    g.add(this.kopf);
    const gehaeuse = teil(this.kopf, box(1.0, 0.6, 0.9, 0.1), m.huelle, 0, 0, 0);
    teil(this.kopf, box(1.06, 0.14, 0.5, 0.03), m.gelb, 0, 0.22, -0.1);
    teil(this.kopf, box(0.5, 0.14, 0.06, 0.02), this.augeMat, 0, 0.08, 0.46);
    this.laeufe = [];
    for (const x of [-0.22, 0.22]) {
      const lauf = teil(this.kopf, new THREE.CylinderGeometry(0.07, 0.08, 0.9, 8), m.dunkel, x, -0.1, 0.75);
      lauf.rotation.x = Math.PI / 2;
      this.laeufe.push(lauf);
    }
    this.trefferMeshes.push(saeule, gehaeuse);
    this.gier = 0;
    this.feuer = 2;
    this.salve = 0;
    this.salveTimer = 0;
    this.seite = 1;
    this.herunter = 0;
  }

  mittelpunkt(ziel) {
    return this.kopf.getWorldPosition(ziel);
  }

  abschalten() {
    if (!this.strom) return;
    this.strom = false;
    this.salve = 0;
    spiele('wechsel');
    this.level.spiel.effekte.partikelAusstossen(this.mittelpunkt(new THREE.Vector3()), 14, { farbe: 0x9ad8ff, tempo: 4, leben: 0.4, groesse: 0.08 });
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.aufblitzen = Math.max(0, this.aufblitzen - dt);
    if (!this.strom) {
      // Heruntergefahren: Kopf sackt ab, Auge erlischt
      this.herunter = Math.min(1, this.herunter + dt * 1.5);
      this.kopf.rotation.x = this.herunter * 0.5;
      this.augeMat.emissiveIntensity = this.aufblitzen > 0 ? 6 : 0.05;
      return;
    }
    this.augeMat.emissiveIntensity = this.aufblitzen > 0 ? 8 : 2 + Math.sin(this.zeit * 7) * 0.5;
    const auge = this.kopf.getWorldPosition(v1);
    const ziel = v2.copy(spieler.position).setY(spieler.position.y + 1.1);
    const abstand = auge.distanceTo(ziel);
    const sicht = abstand < 30 && !spieler.tot && level.sichtlinie(auge, ziel);
    if (sicht) this.alarmiert = true;

    // Kopf zum Spieler (oder Suchbewegung) drehen
    const g = this.gruppe;
    const soll = this.alarmiert && sicht
      ? Math.atan2(ziel.x - auge.x, ziel.z - auge.z) - g.rotation.y
      : Math.sin(this.zeit * 0.6) * 0.8;
    let d = soll - this.gier;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.gier += d * Math.min(1, dt * 3.5);
    this.kopf.rotation.y = this.gier;
    this.kopf.rotation.x = sicht ? -Math.atan2(ziel.y - auge.y, abstand) : 0;

    this.feuer -= dt;
    if (sicht && this.feuer <= 0 && Math.abs(d) < 0.3 && !spieler.gewonnen) {
      this.feuer = 2.3 + Math.random() * 0.8;
      this.salve = 4;
      this.salveTimer = 0;
    }
    if (this.salve > 0) {
      this.salveTimer -= dt;
      if (this.salveTimer <= 0) {
        this.salve--;
        this.salveTimer = 0.14;
        this.seite *= -1;
        const lauf = this.laeufe[this.seite > 0 ? 0 : 1];
        const muendung = lauf.localToWorld(new THREE.Vector3(0, -0.48, 0));
        const vorhalt = ziel.clone().addScaledVector(spieler.geschwindigkeit, (abstand / 22) * 0.5);
        vorhalt.x += (Math.random() - 0.5) * 0.7;
        vorhalt.z += (Math.random() - 0.5) * 0.7;
        level.feuern(muendung, vorhalt, { tempo: 22, schaden: 6, farbe: 0xff5a20, groesse: 0.1 });
        spiele('feindschuss');
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Sprengdrohne: fliegt auf ein Ziel zu (z. B. eine Seilwinde) und detoniert.
// Wenig Leben – muss rechtzeitig abgeschossen werden.
export class Sprengdrohne extends Feind {
  constructor(level, ort, optionen = {}) {
    super(level, ort, { leben: 24, radius: 0.5, ...optionen });
    const m = mat();
    const g = this.gruppe;
    const koerper = teil(g, new THREE.OctahedronGeometry(0.42, 0), m.dunkel);
    koerper.scale.set(1, 0.75, 1.3);
    teil(g, box(0.9, 0.06, 0.2), m.huelle, 0, 0.12, 0);
    this.ladung = teil(g, new THREE.SphereGeometry(0.2, 10, 8), this.augeMat, 0, -0.05, 0.38);
    for (const x of [-0.45, 0.45]) {
      const rotor = teil(g, new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12), m.huelle, x, 0.16, 0);
      rotor.userData.rotor = true;
    }
    this.augeMat.color.set(0xff2a10);
    this.augeMat.emissive.set(0xff2010);
    this.trefferMeshes.push(koerper, this.ladung);
    this.geschw = new THREE.Vector3();
    this.tempo = 5 + Math.random() * 1.5;
    this.anflug = 0;
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.anflug += dt;
    const g = this.gruppe;
    for (const c of g.children) if (c.userData.rotor) c.rotation.y += dt * 40;
    // Warnblinken, schneller je näher am Ziel
    const ziel = level.sprengZiel ? level.sprengZiel(this) : spieler.position.clone().setY(spieler.position.y + 1);
    const abstand = g.position.distanceTo(ziel);
    const takt = abstand < 6 ? 16 : 6;
    this.augeMat.emissiveIntensity = this.aufblitzen > 0 ? 8 : Math.sin(this.zeit * takt) > 0 ? 4 : 0.6;
    this.aufblitzen = Math.max(0, this.aufblitzen - dt);
    const wunsch = v1.copy(ziel).sub(g.position).normalize().multiplyScalar(this.tempo * Math.min(1, 0.4 + this.anflug * 0.3));
    wunsch.y += Math.sin(this.zeit * 5) * 0.6;
    this.geschw.lerp(wunsch, Math.min(1, dt * 2.5));
    g.position.addScaledVector(this.geschw, dt);
    g.lookAt(ziel);
    if (abstand < 1.5) this.detonieren(spieler);
  }

  detonieren(spieler) {
    if (this.zerstoert) return;
    const ort = this.gruppe.position.clone();
    this.level.sprengdrohneDetoniert?.(this, ort);
    if (spieler.position.distanceTo(ort) < 3.2 && !spieler.tot) {
      const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
      spieler.schaden(14, ort);
      if (!geschuetzt) this.level.spiel.hud.schaden();
    }
    this.zerstoeren();
    this.level.spiel.effekte.explosion(ort, 0xff5a20, 1.3);
  }
}

// ---------------------------------------------------------------------------
// Abbaumaschine: außer Kontrolle geratener Bergbauroboter auf Ketten mit
// Bohrkopf. Fährt auf den Spieler zu, lädt einen Sturmangriff auf (rote
// Rundumleuchte) und rammt. Nach dem Sturm ist sie kurz benommen – dann
// liegen die Kühlrippen offen und sie nimmt erhöhten Schaden.
export class Abbaumaschine extends Feind {
  constructor(level, ort, optionen = {}) {
    super(level, ort, { leben: 220, radius: 1.2, ...optionen });
    const m = mat();
    const g = this.gruppe;
    if (!M.lack) {
      M.lack = new THREE.MeshStandardMaterial({ color: 0xa8842a, roughness: 0.55, metalness: 0.45 });
      M.kette = new THREE.MeshStandardMaterial({ color: 0x1c1d1e, roughness: 0.85, metalness: 0.5 });
    }
    // Fahrwerk
    for (const x of [-0.75, 0.75]) {
      teil(g, box(0.5, 0.55, 2.1, 0.12), M.kette, x, 0.28, 0);
      for (const z of [-0.7, 0, 0.7]) teil(g, new THREE.CylinderGeometry(0.2, 0.2, 0.52, 10), m.dunkel, x, 0.28, z).rotation.z = Math.PI / 2;
    }
    this.koerper = new THREE.Group();
    this.koerper.position.y = 0.6;
    g.add(this.koerper);
    const rumpf = teil(this.koerper, box(1.45, 0.85, 1.7, 0.1), M.lack, 0, 0.45, -0.1);
    teil(this.koerper, box(1.2, 0.2, 1.1, 0.05), m.dunkel, 0, 0.95, -0.25);
    // Kühlrippen am Heck (glühen im benommenen Zustand)
    this.rippenMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, emissive: 0xff6a10, emissiveIntensity: 0 });
    for (const y of [0.25, 0.45, 0.65]) teil(this.koerper, new THREE.BoxGeometry(1.1, 0.08, 0.06), this.rippenMat, 0, y, -0.97);
    // Rundumleuchte
    this.leuchte = teil(this.koerper, new THREE.CylinderGeometry(0.12, 0.14, 0.18, 10), this.augeMat, 0.45, 1.15, -0.5);
    // Scheinwerfer
    for (const x of [-0.45, 0.45]) teil(this.koerper, box(0.22, 0.14, 0.06, 0.02), m.licht, x, 0.62, 0.77);
    // Bohrarm mit Bohrkopf
    this.arm = new THREE.Group();
    this.arm.position.set(0, 0.45, 0.75);
    this.koerper.add(this.arm);
    teil(this.arm, box(0.45, 0.4, 0.7, 0.05), m.dunkel, 0, 0, 0.3);
    this.bohrer = new THREE.Group();
    this.bohrer.position.z = 0.7;
    this.arm.add(this.bohrer);
    const kegel = teil(this.bohrer, new THREE.ConeGeometry(0.42, 1.1, 12), m.huelle, 0, 0, 0.55);
    kegel.rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) teil(this.bohrer, new THREE.TorusGeometry(0.36 - i * 0.1, 0.04, 5, 14), m.gelb, 0, 0, 0.2 + i * 0.3);
    this.trefferMeshes.push(rumpf, kegel);
    this.gier = 0;
    this.zustand = 'jagen';
    this.zustandZeit = 0;
    this.getroffen = false;
    this.richtung = new THREE.Vector3();
  }

  mittelpunkt(ziel) {
    return this.koerper.localToWorld(ziel.set(0, 0.45, 0));
  }

  schaden(menge, punkt, optionen) {
    const benommen = this.zustand === 'benommen';
    const art = super.schaden(menge * (benommen ? 1.6 : 1), punkt, optionen);
    return art === 'treffer' && benommen ? 'schwach' : art;
  }

  wechsel(z) {
    this.zustand = z;
    this.zustandZeit = 0;
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.zustandZeit += dt;
    this.aufblitzen = Math.max(0, this.aufblitzen - dt);
    const g = this.gruppe;
    const dx = spieler.position.x - g.position.x;
    const dz = spieler.position.z - g.position.z;
    const abstand = Math.hypot(dx, dz);
    const auge = this.koerper.localToWorld(v1.set(0, 0.8, 0.8));
    const ziel = v2.copy(spieler.position).setY(spieler.position.y + 1);
    if (!this.alarmiert && abstand < 24 && level.sichtlinie(auge, ziel)) this.alarmiert = true;

    const drehen = (tempo) => {
      let d = Math.atan2(dx, dz) - this.gier;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.gier += Math.max(-tempo * dt, Math.min(tempo * dt, d));
      return d;
    };
    let tempo = 0;
    let bohrTempo = 4;
    let leuchte = 2 + Math.sin(this.zeit * 4) * 0.5;
    const t = this.zustandZeit;
    if (this.alarmiert && !spieler.tot && !spieler.gewonnen) {
      switch (this.zustand) {
        case 'jagen': {
          const d = drehen(1.9);
          if (abstand > 4) tempo = Math.abs(d) < 1 ? 2.8 : 0.8;
          if (t > 1.2 && abstand < 13 && Math.abs(d) < 0.3 && level.sichtlinie(auge, ziel)) {
            this.wechsel('anlauf');
            spiele('motor');
          }
          break;
        }
        case 'anlauf': {
          drehen(1.4);
          bohrTempo = 30;
          leuchte = Math.sin(this.zeit * 30) > 0 ? 9 : 0.3;
          this.koerper.position.x = Math.sin(this.zeit * 60) * 0.03;
          if (t > 0.9) {
            this.wechsel('sturm');
            this.getroffen = false;
            this.richtung.set(Math.sin(this.gier), 0, Math.cos(this.gier));
            spiele('bohrer');
          }
          break;
        }
        case 'sturm': {
          bohrTempo = 30;
          leuchte = 9;
          tempo = 11;
          if (Math.random() < dt * 20) this.level.spiel.effekte.partikelAusstossen(v1.set(g.position.x, g.position.y + 0.2, g.position.z), 2, { farbe: 0x6a5c4c, tempo: 2, leben: 0.6, groesse: 0.3, schwerkraft: -2 });
          if (!this.getroffen && abstand < 1.9 && spieler.position.y < g.position.y + 1.6) {
            this.getroffen = true;
            const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
            spieler.schaden(22, g.position);
            if (!geschuetzt) {
              level.spiel.hud.schaden();
              spieler.geschwindigkeit.x += this.richtung.x * 9;
              spieler.geschwindigkeit.z += this.richtung.z * 9;
              spieler.geschwindigkeit.y = 5;
            }
            level.spiel.kamera.schuetteln(0.5);
          }
          if (t > 1.3) this.wechsel('benommen');
          break;
        }
        case 'benommen': {
          bohrTempo = Math.max(0, 6 - t * 6);
          leuchte = 0.2;
          if (Math.random() < dt * 8) this.level.spiel.effekte.partikelAusstossen(this.koerper.localToWorld(v1.set(0, 0.6, -1)), 2, { farbe: 0xffa040, tempo: 2, leben: 0.4, groesse: 0.08 });
          if (t > 1.8) this.wechsel('jagen');
          break;
        }
      }
    }
    // Bewegung (Sturm geradeaus, sonst in Blickrichtung)
    if (tempo > 0) {
      const vorher = g.position.clone();
      const r = this.zustand === 'sturm' ? this.richtung : v1.set(Math.sin(this.gier), 0, Math.cos(this.gier));
      g.position.addScaledVector(r, tempo * dt);
      level.kollidieren(g.position, 1.1, 1.4);
      for (const f of level.feinde) {
        if (f === this || f.zerstoert || !(f instanceof Abbaumaschine)) continue;
        const ax = g.position.x - f.gruppe.position.x, az = g.position.z - f.gruppe.position.z;
        const a = Math.hypot(ax, az);
        if (a < 2.3 && a > 0.01) {
          g.position.x += (ax / a) * (2.3 - a) * 0.5;
          g.position.z += (az / a) * (2.3 - a) * 0.5;
        }
      }
      const boden = level.bodenHoehe(g.position.x, g.position.z, g.position.y + 0.3);
      if (boden < vorher.y - 0.8) {
        g.position.copy(vorher); // Kante
        if (this.zustand === 'sturm') this.wechsel('benommen');
      } else g.position.y = boden;
      // Gegen eine Wand gekracht?
      if (this.zustand === 'sturm' && g.position.distanceTo(vorher) < tempo * dt * 0.4) {
        level.spiel.kamera.schuetteln(0.2);
        spiele('boss_stampfen');
        this.wechsel('benommen');
      }
    }
    g.rotation.y = this.gier;
    this.bohrer.rotation.z += dt * bohrTempo;
    this.augeMat.emissiveIntensity = this.aufblitzen > 0 ? 8 : leuchte;
    this.rippenMat.emissiveIntensity = this.zustand === 'benommen' ? 2.5 + Math.sin(this.zeit * 14) : 0;
  }
}

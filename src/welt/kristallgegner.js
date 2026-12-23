import * as THREE from 'three';
import { Feind, Spaeher } from './feinde.js';
import { kristallGruppe, kristallMaterial, TUERKIS, VIOLETT } from './kristalle.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// Kristallverstärkte Maschinen
//  - kristallVerstaerken(): setzt Spähern und Drohnen einen Energiekristall auf.
//    Er schirmt den Rumpf ab und beschleunigt die Schussfolge, bis er zerschossen
//    ist; danach ist die Maschine kurz gelähmt und normal verwundbar.
//  - Splitterläufer: kleine sechsbeinige Maschine, die heranstürmt und explodiert.
// ---------------------------------------------------------------------------

const v1 = new THREE.Vector3();

export function kristallVerstaerken(feind, farbe = TUERKIS) {
  const spaeher = feind instanceof Spaeher;
  const mat = kristallMaterial(farbe, 2);
  const k = new THREE.Mesh(kristallGruppe({ hoehe: spaeher ? 0.95 : 0.7, radius: spaeher ? 0.17 : 0.13, anzahl: 6, spreiz: 0.95, saat: Math.floor(Math.random() * 900) }), mat);
  // Auf dem Rücken: Späher und Abbaumaschinen haben einen eigenen Rumpf, Drohnen nicht
  k.position.set(0, spaeher ? 0.26 : feind.koerper ? 1 : 0.2, spaeher ? -0.15 : feind.koerper ? -0.3 : -0.05);
  if (feind.koerper && !spaeher) k.scale.setScalar(2);
  k.castShadow = true;
  (feind.koerper || feind.gruppe).add(k);
  feind.kristall = k;
  feind.kristallLeben = 45 * feind.level.spiel.schwierigkeit.feindLeben;
  feind.lahm = 0;
  feind.trefferMeshes.push(k);

  const zerbrechen = () => {
    const o = k.getWorldPosition(new THREE.Vector3()), L = feind.level;
    k.visible = false;
    feind.kristall = null;
    feind.lahm = 1.6;
    L.trefferObjekte = L.trefferObjekte.filter((m) => m !== k);
    L.spiel.effekte.partikelAusstossen(o, 34, { farbe, tempo: 8, leben: 0.7, groesse: 0.1 });
    L.spiel.effekte.blitz(o, farbe, 18, 0.25, 9);
    spiele('treffer');
    mat.dispose();
  };
  const schaden = feind.schaden.bind(feind), update = feind.update.bind(feind);
  feind.schaden = (menge, punkt, optionen = {}) => {
    if (!feind.kristall || menge > 5000) return schaden(menge, punkt, optionen);
    feind.alarmiert = true;
    if (optionen.mesh === k || optionen.flaeche) {
      feind.kristallLeben -= menge;
      mat.emissiveIntensity = 7;
      if (feind.kristallLeben <= 0) zerbrechen();
      return 'schwach';
    }
    const art = schaden(menge * 0.3, punkt, optionen);
    return art === 'treffer' ? 'panzer' : art;
  };
  feind.update = (dt, spieler, level) => {
    if (feind.lahm > 0) {
      feind.lahm -= dt;
      if (Math.random() < dt * 14) level.spiel.effekte.partikelAusstossen(feind.mittelpunkt(v1), 2, { farbe: 0xffd080, tempo: 4, leben: 0.3, groesse: 0.06 });
      return;
    }
    if (feind.kristall) {
      feind.feuer -= dt * 0.7;
      mat.emissiveIntensity += (1.9 + Math.sin(level.zeit * 5) * 0.4 - mat.emissiveIntensity) * Math.min(1, dt * 8);
    }
    update(dt, spieler, level);
  };
  return feind;
}

let M = null;

export class Splitterlaeufer extends Feind {
  constructor(level, ort, optionen = {}) {
    super(level, ort, { leben: 30, radius: 0.55, ...optionen });
    M ||= {
      panzer: new THREE.MeshStandardMaterial({ color: 0x4a4e58, roughness: 0.4, metalness: 0.8, flatShading: true }),
      dunkel: new THREE.MeshStandardMaterial({ color: 0x1e2126, roughness: 0.5, metalness: 0.8 }),
    };
    this.farbe = Math.random() < 0.5 ? VIOLETT : TUERKIS;
    this.kristallMat = kristallMaterial(this.farbe, 1.6);
    const g = this.gruppe;
    const setze = (eltern, geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      eltern.add(m);
      return m;
    };
    this.koerper = new THREE.Group();
    this.koerper.position.y = 0.42;
    g.add(this.koerper);
    const rumpf = setze(this.koerper, new THREE.DodecahedronGeometry(0.34, 0).scale(1, 0.6, 1.25), M.panzer, 0, 0, 0);
    setze(this.koerper, new THREE.BoxGeometry(0.3, 0.1, 0.08), this.augeMat, 0, 0.02, 0.38);
    const k = setze(this.koerper, kristallGruppe({ hoehe: 0.62, radius: 0.12, anzahl: 7, spreiz: 1, saat: Math.floor(Math.random() * 900) }), this.kristallMat, 0, 0.14, -0.05);
    this.trefferMeshes.push(rumpf, k);
    this.beine = [];
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const b = new THREE.Group();
      b.position.set(s * 0.26, 0, (i - 1) * 0.28);
      b.rotation.y = -s * (i - 1) * 0.45;
      this.koerper.add(b);
      setze(b, new THREE.BoxGeometry(0.4, 0.05, 0.06), M.dunkel, s * 0.17, 0.1, 0).rotation.z = s * 0.6;
      setze(b, new THREE.ConeGeometry(0.045, 0.58, 5), M.panzer, s * 0.4, -0.12, 0).rotation.z = Math.PI + s * 0.3;
      this.beine.push({ b, s, phase: i * 2.1 + (s > 0 ? Math.PI : 0) });
    }
    this.gier = 0;
    this.phase = Math.random() * 6;
    this.zuendung = -1;
    this.umweg = 0;
  }

  mittelpunkt(ziel) {
    return this.koerper.getWorldPosition(ziel);
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.blinken(dt);
    const g = this.gruppe, dx = spieler.position.x - g.position.x, dz = spieler.position.z - g.position.z;
    const abstand = Math.hypot(dx, dz) || 1;
    if (!this.alarmiert && abstand < 24) this.alarmiert = true;
    if (this.zuendung >= 0) {
      this.zuendung -= dt;
      this.kristallMat.emissiveIntensity = 3 + Math.sin(this.zeit * 60) * 3;
      this.koerper.position.y = 0.42 + (0.45 - this.zuendung) * 0.8;
      if (this.zuendung <= 0) this.sprengen(spieler);
      return;
    }
    let tempo = 0;
    if (this.alarmiert && !spieler.tot && !spieler.gewonnen) {
      if (abstand < 1.9 && Math.abs(spieler.position.y - g.position.y) < 1.8) {
        this.zuendung = 0.45;
        spiele('warnung');
        return;
      }
      this.umweg = Math.max(0, Math.abs(this.umweg) - dt) * Math.sign(this.umweg);
      const w = Math.atan2(dx, dz) + Math.sin(this.zeit * 2.2) * 0.35 + (this.umweg ? Math.sign(this.umweg) * 1.3 : 0);
      this.gier += Math.atan2(Math.sin(w - this.gier), Math.cos(w - this.gier)) * Math.min(1, dt * 7);
      const vorher = v1.copy(g.position);
      g.position.x += Math.sin(this.gier) * 5.4 * dt;
      g.position.z += Math.cos(this.gier) * 5.4 * dt;
      level.kollidieren(g.position, 0.4, 0.8);
      const boden = level.bodenHoehe(g.position.x, g.position.z, g.position.y + 0.3);
      if (boden < vorher.y - 0.8) {
        g.position.copy(vorher); // Kante – seitlich ausweichen
        this.umweg = Math.random() < 0.5 ? -0.7 : 0.7;
      } else g.position.y = boden;
      tempo = Math.hypot(g.position.x - vorher.x, g.position.z - vorher.z) / Math.max(dt, 1e-4);
      if (tempo < 1 && !this.umweg) this.umweg = Math.random() < 0.5 ? -0.7 : 0.7;
    }
    g.rotation.y = this.gier;
    this.phase += dt * (2 + tempo * 3.4);
    for (const { b, s, phase } of this.beine) b.rotation.z = s * Math.max(0, Math.sin(this.phase + phase)) * (tempo > 0.5 ? 0.5 : 0.08);
    this.koerper.position.y = 0.42 + Math.abs(Math.sin(this.phase)) * 0.05;
    this.kristallMat.emissiveIntensity = this.aufblitzen > 0 ? 7 : 1.5 + Math.sin(this.zeit * 6) * 0.5;
  }

  sprengen(spieler) {
    const o = this.mittelpunkt(new THREE.Vector3());
    if (spieler.position.distanceTo(o) < 3) this.level.spielerVerletzen(spieler, 17, o, 5);
    this.zerstoeren();
  }

  zerstoeren() {
    const o = this.mittelpunkt(new THREE.Vector3());
    super.zerstoeren();
    this.level.spiel.effekte.partikelAusstossen(o, 26, { farbe: this.farbe, tempo: 9, leben: 0.7, groesse: 0.1 });
    this.kristallMat.dispose();
  }
}

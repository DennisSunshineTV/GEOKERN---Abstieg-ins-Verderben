import * as THREE from 'three';
import { Feind } from './feinde.js';
import { platte } from './kristallwaechter.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// ELITELÄUFER – frisch vom Band (Bild 2)
// Sechsbeinige Kampfmaschine. Eine Panzerhaube schluckt den Großteil des
// Schadens, bis sie zerschossen ist. Feuert Dreierstöße und einen Laser, der
// sich durch eine dünne Ziellinie ankündigt.
// ---------------------------------------------------------------------------

const GOLD = 0xffa428;
let M = null;
export const eliteStoffe = () => (M ||= {
  weiss: new THREE.MeshStandardMaterial({ color: 0xb4afa4, roughness: 0.34, metalness: 0.45 }),
  dunkel: new THREE.MeshStandardMaterial({ color: 0x23211f, roughness: 0.4, metalness: 0.8 }),
  gold: new THREE.MeshStandardMaterial({ color: 0x50300c, emissive: 0xff9a28, emissiveIntensity: 1.5 }),
});

const setze = (eltern, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  eltern.add(m);
  return m;
};

// Figur (Blick nach +z). fertig: Anteil der bereits montierten Teile (Band)
export function eliteBauen(g, auge, fertig = 1) {
  const m = eliteStoffe(), K = new THREE.Group();
  K.position.y = 0.95;
  g.add(K);
  const rumpf = setze(K, platte(1.15, 0.5, 1.6, 61), m.dunkel);
  setze(K, new THREE.CylinderGeometry(0.42, 0.5, 0.3, 14), m.dunkel, 0, -0.26, 0);
  const haube = new THREE.Group();
  K.add(haube);
  let schale = null;
  if (fertig > 0.5) {
    schale = setze(haube, platte(1.4, 0.42, 1.25, 63), m.weiss, 0, 0.26, -0.2);
    setze(haube, platte(0.9, 0.3, 0.8, 65), m.weiss, 0, 0.44, -0.35);
    for (const s of [-1, 1]) {
      setze(haube, platte(0.42, 0.36, 1.2, 67 + s), m.weiss, s * 0.66, 0.12, 0.05, 0, s * 0.12, s * 0.35);
      setze(haube, new THREE.BoxGeometry(0.05, 0.05, 0.8), m.gold, s * 0.42, 0.5, -0.1, 0.05, s * 0.1, 0);
    }
  }
  const kopf = new THREE.Group();
  kopf.position.set(0, 0.02, 0.85);
  K.add(kopf);
  const schaedel = setze(kopf, platte(0.74, 0.36, 0.6, 71), m.weiss, 0, 0.06, 0.05);
  setze(kopf, platte(0.5, 0.2, 0.5, 73), m.dunkel, 0, -0.14, 0.12);
  for (const s of [-1, 1]) {
    setze(kopf, new THREE.BoxGeometry(0.2, 0.06, 0.06), auge, s * 0.2, 0.08, 0.36, 0, s * 0.25, s * -0.2);
    setze(kopf, new THREE.CylinderGeometry(0.045, 0.055, 0.55, 8), m.dunkel, s * 0.3, -0.12, 0.35, Math.PI / 2);
  }
  const beine = [];
  for (const s of [-1, 1]) for (const [i, z] of [0.55, 0, -0.55].entries()) {
    if (fertig < 1 && (i + (s > 0 ? 1 : 0)) % 3 === 0) continue;
    const b = new THREE.Group();
    b.position.set(s * 0.5, -0.05, z);
    b.rotation.y = -s * z * 0.7;
    K.add(b);
    setze(b, new THREE.SphereGeometry(0.17, 12, 8), m.dunkel);
    setze(b, platte(0.85, 0.24, 0.3, 75 + i), m.weiss, s * 0.45, 0.2, 0, 0, 0, s * 0.5);
    setze(b, new THREE.CylinderGeometry(0.13, 0.13, 0.32, 12), m.dunkel, s * 0.82, 0.38, 0, Math.PI / 2);
    setze(b, new THREE.TorusGeometry(0.09, 0.03, 6, 14), m.gold, s * 0.82, 0.38, 0.17);
    setze(b, platte(0.26, 1.15, 0.3, 79 + i, 0.55), m.weiss, s * 1.0, -0.14, 0, 0, 0, s * 0.22);
    setze(b, new THREE.ConeGeometry(0.09, 0.4, 6), m.dunkel, s * 1.13, -0.72, 0, Math.PI);
    beine.push({ b, phase: (i % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0) });
  }
  return { koerper: K, rumpf, haube, schale, kopf, schaedel, beine };
}

export class Elitelaeufer extends Feind {
  // aus: Richtung, in die er die Fertigungszelle verlässt (optional)
  constructor(level, ort, { heraus = null, ...optionen } = {}) {
    super(level, ort, { leben: 105, radius: 1, ...optionen });
    this.augeMat.color.set(GOLD);
    this.augeMat.emissive.set(0xff8418);
    this.figur = eliteBauen(this.gruppe, this.augeMat);
    this.haubeLeben = 60 * level.spiel.schwierigkeit.feindLeben;
    this.trefferMeshes.push(this.figur.rumpf, this.figur.schale, this.figur.schaedel);
    this.heraus = heraus ? heraus.clone().multiplyScalar(4.2) : null;
    this.herausZeit = heraus ? 1.4 : 0;
    this.gier = heraus ? Math.atan2(heraus.x, heraus.z) : Math.atan2(level.spawn.x - ort.x, level.spawn.z - ort.z);
    this.gruppe.rotation.y = this.gier;
    this.zustand = 'jagen';
    this.t = this.phase = 0;
    this.feuer = 1.4 + Math.random() * 1.2;
    this.schuesse = 0;
    this.laserPause = 3 + Math.random() * 3;
    this.seite = Math.random() < 0.5 ? 1 : -1;
    this.wende = 2;
    this.linie = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: 0xff5a18, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.linie.visible = false;
    this.linie.userData.dynamisch = true;
    level.szene.add(this.linie);
    this.ziel = new THREE.Vector3();
  }

  mittelpunkt(ziel) {
    return this.gruppe.localToWorld(ziel.set(0, 1.05, 0));
  }

  schaden(menge, punkt, optionen = {}) {
    if (this.haubeLeben > 0 && menge < 5000 && !this.zerstoert) {
      this.haubeLeben -= menge;
      if (this.haubeLeben <= 0) {
        const o = this.mittelpunkt(new THREE.Vector3());
        this.figur.haube.visible = false;
        this.level.trefferObjekte = this.level.trefferObjekte.filter((m) => m !== this.figur.schale);
        this.level.spiel.effekte.partikelAusstossen(o, 36, { farbe: 0xffc060, tempo: 8, leben: 0.7, groesse: 0.1 });
        this.level.spiel.effekte.blitz(o, GOLD, 16, 0.2, 9);
        spiele('einschlag');
        return 'schwach';
      }
      const e = super.schaden(menge * 0.25, punkt, optionen);
      return e === 'kill' ? e : 'panzer';
    }
    return super.schaden(menge, punkt, optionen);
  }

  zerstoeren() {
    this.level.szene.remove(this.linie);
    this.linie.geometry.dispose();
    this.linie.material.dispose();
    super.zerstoeren();
  }

  strahlZeigen(von, dicke, deckkraft) {
    const l = this.linie;
    l.visible = deckkraft > 0;
    l.position.copy(von);
    l.lookAt(this.ziel);
    l.scale.set(dicke, dicke, von.distanceTo(this.ziel));
    l.material.opacity = deckkraft;
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.t += dt;
    this.blinken(dt);
    const g = this.gruppe, p = g.position, sp = spieler.position;
    const dx = sp.x - p.x, dz = sp.z - p.z, ab = Math.hypot(dx, dz) || 1, vorher = p.clone();
    const mund = this.figur.kopf.localToWorld(new THREE.Vector3(0, -0.1, 0.65));
    let tief = 0;
    if (this.herausZeit > 0) {
      this.herausZeit -= dt;
      p.addScaledVector(this.heraus, dt);
    } else if (!spieler.tot && !spieler.gewonnen) {
      const d = Math.atan2(dx, dz) - this.gier, w = Math.atan2(Math.sin(d), Math.cos(d));
      const brust = new THREE.Vector3(sp.x, sp.y + 1.1, sp.z);
      if (this.zustand === 'laser') {
        tief = 0.2;
        // Bis kurz vor dem Schuss folgt die Ziellinie, dann steht sie fest
        if (this.t < 0.75) {
          this.gier += w * Math.min(1, dt * 6);
          this.ziel.copy(brust).sub(mund).setLength(34).add(mund);
        }
        this.strahlZeigen(mund, this.t < 0.75 ? 0.018 : 0.03, 0.35 + Math.sin(this.t * 40) * 0.2);
        if (this.t > 1.1) {
          this.zustand = 'nachglühen';
          this.t = 0;
          spiele('boss_schuss');
          const r = this.ziel.clone().sub(mund).normalize(), s = brust.clone().sub(mund), l = s.dot(r);
          if (l > 0 && s.addScaledVector(r, -l).length() < 0.75 && level.sichtlinie(mund, brust)) level.spielerVerletzen(spieler, 20, p, 4);
        }
      } else {
        this.gier += THREE.MathUtils.clamp(w, -3 * dt, 3 * dt);
        if (this.zustand === 'nachglühen') {
          this.strahlZeigen(mund, 0.13 * (1 - this.t / 0.25), 1 - this.t / 0.25);
          if (this.t > 0.25) {
            this.linie.visible = false;
            this.zustand = 'jagen';
            this.laserPause = 4.5 + Math.random() * 2;
          }
        }
        this.feuer -= dt;
        this.laserPause -= dt;
        this.wende -= dt;
        if (this.wende <= 0) {
          this.wende = 1.5 + Math.random() * 2;
          this.seite *= -1;
        }
        const sicht = ab < 32 && level.sichtlinie(mund, brust);
        const v = new THREE.Vector3((-dz / ab) * this.seite * 0.8, 0, (dx / ab) * this.seite * 0.8);
        if (ab > 11 || !sicht) v.add(new THREE.Vector3(dx / ab, 0, dz / ab));
        else if (ab < 5) v.add(new THREE.Vector3(-dx / ab, 0, -dz / ab));
        p.addScaledVector(v.normalize(), 3.4 * dt);
        if (sicht && Math.abs(w) < 0.4 && this.zustand === 'jagen') {
          if (this.laserPause <= 0) {
            this.zustand = 'laser';
            this.t = 0;
            this.ziel.copy(brust);
            spiele('warnung');
          } else if (this.feuer <= 0) {
            level.feuern(mund, brust.addScaledVector(spieler.geschwindigkeit, (ab / 22) * 0.5), { tempo: 22, schaden: 7, farbe: 0xffa030, groesse: 0.12 });
            spiele('feindschuss');
            this.feuer = ++this.schuesse % 3 ? 0.16 : 1.9 + Math.random();
          }
        }
      }
    }
    if (this.herausZeit <= 0) {
      for (const f of level.feinde) {
        if (f === this || f.zerstoert || !(f instanceof Elitelaeufer)) continue;
        const ax = p.x - f.gruppe.position.x, az = p.z - f.gruppe.position.z, a = Math.hypot(ax, az);
        if (a < 2.4 && a > 0.01) p.add(new THREE.Vector3((ax / a) * (2.4 - a) * 0.3, 0, (az / a) * (2.4 - a) * 0.3));
      }
      level.kollidieren(p, 0.95, 1.2);
    }
    const boden = level.bodenHoehe(p.x, p.z, p.y + 0.2);
    if (boden < p.y - 1.2) p.copy(vorher);
    else p.y = boden;
    const tempo = p.distanceTo(vorher) / Math.max(dt, 1e-4);
    if (tempo < 0.4 && this.zustand === 'jagen' && this.wende < 1) this.wende = 0;
    this.phase += dt * (1.5 + tempo * 2.6);
    const F = this.figur, amp = Math.min(1, tempo / 2);
    for (const { b, phase } of F.beine) {
      b.rotation.z = Math.max(0, Math.sin(this.phase + phase)) * 0.22 * amp * Math.sign(b.position.x);
      b.rotation.y = -Math.sign(b.position.x) * b.position.z * 0.7 + Math.cos(this.phase + phase) * 0.28 * amp;
    }
    F.koerper.position.y += (0.95 - tief + Math.sin(this.phase * 2) * 0.03 * amp - F.koerper.position.y) * Math.min(1, dt * 8);
    F.kopf.rotation.x = Math.atan2(-(sp.y - p.y), ab) * 0.8;
    g.rotation.y = this.gier;
  }
}

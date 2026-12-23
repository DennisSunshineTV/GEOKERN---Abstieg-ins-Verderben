import * as THREE from 'three';
import { Feind } from './feinde.js';
import { platte } from './kristallwaechter.js';
import { flamme } from './hitze.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// GLUTWÄCHTER – hitzeresistente Ofenmaschine auf Ketten
// Seine Panzerung schluckt einen großen Teil des Schadens. Nah bläst er einen
// Flammenkegel, aus der Ferne wirft er Schlacke auf markierte Stellen. Nach
// jedem Flammenstoß klappt er die Kühlrippen auf und ist verwundbar.
// ---------------------------------------------------------------------------

const v1 = new THREE.Vector3();
let M = null;
const stoffe = () => (M ||= {
  weiss: new THREE.MeshStandardMaterial({ color: 0xa09a92, roughness: 0.42, metalness: 0.5 }),
  dunkel: new THREE.MeshStandardMaterial({ color: 0x24211f, roughness: 0.45, metalness: 0.75 }),
  rot: new THREE.MeshStandardMaterial({ color: 0x7a1c10, roughness: 0.45, metalness: 0.5 }),
  glut: new THREE.MeshStandardMaterial({ color: 0x401408, emissive: 0xff6a1c, emissiveIntensity: 1.7 }),
});

const setze = (g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  g.add(m);
  return m;
};
const kasten = (b, h, t) => new THREE.BoxGeometry(b, h, t);

export class Glutwaechter extends Feind {
  constructor(level, ort, optionen = {}) {
    super(level, ort, { leben: 200, radius: 1.3, ...optionen });
    const m = stoffe(), g = this.gruppe;
    this.augeMat.color.set(0xff8a30);
    this.augeMat.emissive.set(0xff6a1c);
    for (const s of [-1, 1]) {
      setze(g, platte(0.55, 0.85, 2.7, 401), m.dunkel, s * 1.02, 0.46, 0);
      for (let i = 0; i < 9; i++) setze(g, kasten(0.62, 0.08, 0.16), m.weiss, s * 1.02, 0.9, -1.1 + i * 0.275);
      for (const z of [-0.85, 0, 0.85]) setze(g, new THREE.CylinderGeometry(0.27, 0.27, 0.1, 14), m.rot, s * 1.32, 0.42, z, 0, 0, Math.PI / 2);
    }
    const K = (this.koerper = new THREE.Group());
    K.position.y = 1.5;
    g.add(K);
    const rumpf = setze(K, platte(1.7, 1.3, 1.9, 411), m.weiss);
    const brust = setze(K, platte(1.9, 0.6, 1.5, 413), m.weiss, 0, 0.62, -0.05);
    // Ofenmaul mit Rost
    setze(K, new THREE.CylinderGeometry(0.6, 0.68, 0.3, 20), m.dunkel, 0, -0.02, 0.98, Math.PI / 2);
    this.maul = setze(K, new THREE.CylinderGeometry(0.46, 0.46, 0.34, 20), this.augeMat, 0, -0.02, 1.0, Math.PI / 2);
    for (const x of [-0.24, 0, 0.24]) setze(K, kasten(0.07, 0.95, 0.07), m.dunkel, x, -0.02, 1.2);
    const kopf = setze(K, platte(0.8, 0.42, 0.7, 415), m.dunkel, 0, 1.02, 0.25);
    setze(K, kasten(0.5, 0.08, 0.06), this.augeMat, 0, 1.05, 0.62);
    for (const s of [-1, 1]) {
      setze(K, platte(0.6, 0.85, 1.2, 417 + s), m.weiss, s * 1.12, 0.45, 0.05, 0, 0, s * -0.12);
      setze(K, new THREE.CylinderGeometry(0.13, 0.17, 1.3, 12), m.dunkel, s * 1.12, 0.05, 0.85, Math.PI / 2);
      setze(K, new THREE.TorusGeometry(0.16, 0.05, 8, 16), m.glut, s * 1.12, 0.05, 1.5);
      setze(K, new THREE.CylinderGeometry(0.15, 0.18, 1.1, 12), m.rot, s * 0.5, 1.2, -0.65, 0.15);
    }
    // Kühlrippen am Rücken, klappen nach dem Flammenstoß auf
    this.rippen = [-1, 1].map((s) => {
      const r = new THREE.Group();
      r.position.set(s * 0.1, 0.1, -0.98);
      for (let i = 0; i < 4; i++) setze(r, kasten(0.7, 0.2, 0.08), m.weiss, s * 0.38, 0.45 - i * 0.27, 0);
      K.add(r);
      return r;
    });
    this.kern = setze(K, kasten(1.3, 1.1, 0.12), m.glut, 0, 0.05, -0.93);
    this.trefferMeshes.push(rumpf, brust, kopf, this.maul, this.kern);
    this.flamme = flamme();
    this.flamme.visible = false;
    level.szene.add(this.flamme);
    this.zustand = 'fahren';
    this.t = 0;
    this.pause = 1.5 + Math.random() * 1.5;
    this.gier = Math.atan2(level.spawn.x - ort.x, level.spawn.z - ort.z);
    this.wuerfe = [];
    this.auf = 0;
  }

  mittelpunkt(ziel) {
    return this.gruppe.localToWorld(ziel.set(0, 1.5, 0));
  }

  schaden(menge, punkt, optionen = {}) {
    const offen = this.zustand === 'kuehlen';
    if (menge > 5000) return super.schaden(menge);
    const e = super.schaden(menge * (offen ? 1.6 : 0.6), punkt, optionen);
    return e === 'treffer' ? (offen ? 'schwach' : 'panzer') : e;
  }

  zerstoeren() {
    this.level.szene.remove(this.flamme);
    this.flamme.stoff.dispose();
    for (const w of this.wuerfe) this.wurfWeg(w);
    super.zerstoeren();
  }

  wurfWeg(w) {
    for (const o of [w.mesh, w.ring]) {
      this.level.szene.remove(o);
      o.geometry.dispose();
      o.material.dispose();
    }
  }

  werfen(spieler) {
    const ziel = spieler.position.clone().addScaledVector(spieler.geschwindigkeit, 0.45);
    ziel.y = Math.max(-0.1, this.level.bodenHoehe(ziel.x, ziel.z, spieler.position.y + 0.3));
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), new THREE.MeshBasicMaterial({ color: 0xff8a30 }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.05, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff4418, transparent: true, opacity: 0.6, depthWrite: false }));
    ring.position.copy(ziel).setY(ziel.y + 0.07);
    this.level.szene.add(mesh, ring);
    this.wuerfe.push({ mesh, ring, ziel, von: this.koerper.localToWorld(new THREE.Vector3(0, 1.4, -0.4)), t: 0 });
    spiele('feindschuss');
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.t += dt;
    this.blinken(dt);
    const p = this.gruppe.position, sp = spieler.position, dx = sp.x - p.x, dz = sp.z - p.z, ab = Math.hypot(dx, dz) || 1;
    const lebt = !spieler.tot && !spieler.gewonnen, d = Math.atan2(dx, dz) - this.gier, w = Math.atan2(Math.sin(d), Math.cos(d));
    const wende = this.zustand === 'flamme' ? 0.75 : this.zustand === 'kuehlen' ? 0 : 1.7;
    if (lebt) this.gier += THREE.MathUtils.clamp(w, -wende * dt, wende * dt);
    this.gruppe.rotation.y = this.gier;
    const vorn = v1.set(Math.sin(this.gier), 0, Math.cos(this.gier)).clone();
    const vorher = p.clone();
    let zittern = 0;
    switch (this.zustand) {
      case 'fahren': {
        const sicht = ab < 34 && level.sichtlinie(this.mittelpunkt(new THREE.Vector3()), v1.copy(sp).setY(sp.y + 1.2).clone());
        if (lebt && (ab > 6.5 || !sicht)) p.addScaledVector(vorn, 2.5 * dt * Math.max(0, Math.cos(w)));
        this.pause -= dt;
        if (!lebt || this.pause > 0 || !sicht) break;
        if (ab < 7.5 && Math.abs(w) < 0.5) {
          this.zustand = 'laden';
          this.t = 0;
          spiele('boss_laden');
        } else if (ab > 7.5) {
          this.werfen(spieler);
          this.pause = 2.6 + Math.random();
        }
        break;
      }
      case 'laden':
        zittern = 0.03;
        this.augeMat.emissiveIntensity = 3 + this.t * 5;
        if (this.t > 0.85) {
          this.zustand = 'flamme';
          this.t = 0;
          this.brand = 0;
          spiele('bohrer');
        }
        break;
      case 'flamme': {
        zittern = 0.02;
        const l = Math.min(1, this.t * 4) * 8.5;
        this.flamme.visible = true;
        this.flamme.stoff.uniforms.kraft.value = Math.min(1, (1.8 - this.t) * 4) * 1.1;
        this.flamme.position.copy(this.koerper.localToWorld(new THREE.Vector3(0, -0.02, 1.1)));
        this.flamme.rotation.y = this.gier;
        this.flamme.scale.set(2, 1.5, l);
        this.brand -= dt;
        if (this.brand <= 0 && ab < l && Math.abs(w) < 0.33 && sp.y < p.y + 2.6 && level.sichtlinie(this.mittelpunkt(new THREE.Vector3()), v1.copy(sp).setY(sp.y + 1.2).clone())) {
          this.brand = 0.35;
          level.spielerVerletzen(spieler, 8, p);
        }
        if (this.t > 1.8) {
          this.flamme.visible = false;
          this.zustand = 'kuehlen';
          this.t = 0;
        }
        break;
      }
      case 'kuehlen':
        if (Math.random() < dt * 14) level.spiel.effekte.partikelAusstossen(this.koerper.localToWorld(new THREE.Vector3(0, 0.6, -1.2)), 3, { farbe: 0xd8c8c0, tempo: 2.5, leben: 0.9, groesse: 0.32, schwerkraft: 2 });
        if (this.t > 3) {
          this.zustand = 'fahren';
          this.pause = 1.2;
        }
        break;
    }
    level.kollidieren(p, 1.35, 2.4);
    const boden = level.bodenHoehe(p.x, p.z, p.y + 0.2);
    if (boden < p.y - 0.6 || level.bodenHoehe(p.x + vorn.x * 1.5, p.z + vorn.z * 1.5, p.y + 0.2) < p.y - 0.6) p.copy(vorher);
    else p.y = boden;
    this.auf += ((this.zustand === 'kuehlen' ? 1 : 0) - this.auf) * Math.min(1, dt * 6);
    this.rippen.forEach((r, i) => (r.rotation.y = (i ? 1 : -1) * this.auf * 1.9));
    this.koerper.position.set((Math.random() - 0.5) * zittern, 1.5 + Math.sin(this.zeit * 9) * 0.012, 0);
    for (let i = this.wuerfe.length - 1; i >= 0; i--) {
      const o = this.wuerfe[i];
      o.t += dt / 1.35;
      o.mesh.position.lerpVectors(o.von, o.ziel, o.t);
      o.mesh.position.y += Math.sin(Math.min(1, o.t) * Math.PI) * 5;
      o.ring.material.opacity = 0.35 + Math.abs(Math.sin(o.t * 12)) * 0.5;
      if (o.t < 1) continue;
      level.spiel.effekte.explosion(o.ziel.clone().setY(o.ziel.y + 0.4), 0xff6a20, 0.9);
      spiele('explosion');
      if (Math.hypot(sp.x - o.ziel.x, sp.z - o.ziel.z) < 2.1 && Math.abs(sp.y - o.ziel.y) < 2) level.spielerVerletzen(spieler, 15, o.ziel, 4);
      this.wurfWeg(o);
      this.wuerfe.splice(i, 1);
    }
  }
}

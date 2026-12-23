import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Feind } from './feinde.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// SICHERHEITSANDROID der Verlorenen Station (Kapitel II).
// Trägt einen Energieschild vor dem Körper: Von vorn prallt das meiste ab,
// solange er steht. Zum Feuern senkt er ihn – dann, von der Seite oder mit
// Flächenschaden ist er verwundbar.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.04) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();

export function androidMaterial() {
  return {
    weiss: new THREE.MeshStandardMaterial({ color: 0xc4cac8, roughness: 0.38, metalness: 0.3 }),
    dunkel: new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.5, metalness: 0.75 }),
  };
}

// Menschenähnliche Figur (1,9 m, Blick nach +z); auch als Schläfer in den Röhren
export function androidFigur(g, m, auge) {
  const teil = (eltern, geo, mat, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.castShadow = true;
    eltern.add(o);
    return o;
  };
  const gelenk = (eltern, x, y, z) => {
    const o = new THREE.Group();
    o.position.set(x, y, z);
    eltern.add(o);
    return o;
  };
  const rumpf = gelenk(g, 0, 0.98, 0);
  teil(rumpf, box(0.3, 0.2, 0.2), m.dunkel, 0, 0, 0);
  teil(rumpf, new THREE.CylinderGeometry(0.1, 0.12, 0.24, 10), m.dunkel, 0, 0.17, 0);
  const brust = teil(rumpf, box(0.46, 0.38, 0.27, 0.09), m.weiss, 0, 0.42, 0.01);
  teil(rumpf, box(0.2, 0.2, 0.06, 0.03), m.dunkel, 0, 0.4, 0.14);
  teil(rumpf, new THREE.SphereGeometry(0.045, 10, 8), auge, 0, 0.42, 0.17);
  teil(rumpf, box(0.3, 0.3, 0.12), m.dunkel, 0, 0.42, -0.16);
  const kopf = gelenk(rumpf, 0, 0.74, 0);
  teil(kopf, new THREE.CylinderGeometry(0.05, 0.06, 0.12, 8), m.dunkel, 0, -0.06, 0);
  const schaedel = teil(kopf, new THREE.SphereGeometry(0.135, 16, 12), m.weiss, 0, 0.1, 0);
  schaedel.scale.set(0.88, 1.18, 1);
  teil(kopf, box(0.18, 0.055, 0.05, 0.02), auge, 0, 0.11, 0.115);
  const arme = [], beine = [];
  for (const s of [-1, 1]) {
    const schulter = gelenk(rumpf, s * 0.3, 0.54, 0);
    teil(schulter, new THREE.SphereGeometry(0.095, 12, 10), m.weiss);
    teil(schulter, new THREE.CapsuleGeometry(0.05, 0.2, 4, 8), m.dunkel, 0, -0.17, 0);
    const ellbogen = gelenk(schulter, 0, -0.31, 0);
    teil(ellbogen, box(0.11, 0.27, 0.12), m.weiss, 0, -0.14, 0);
    teil(ellbogen, box(0.07, 0.11, 0.09, 0.02), m.dunkel, 0, -0.33, 0);
    arme.push({ schulter, ellbogen });
    const huefte = gelenk(g, s * 0.12, 0.94, 0);
    teil(huefte, new THREE.CapsuleGeometry(0.065, 0.28, 4, 8), m.dunkel, 0, -0.2, 0);
    teil(huefte, box(0.15, 0.3, 0.13), m.weiss, 0, -0.2, 0.03);
    const knie = gelenk(huefte, 0, -0.44, 0);
    teil(knie, box(0.12, 0.34, 0.12), m.weiss, 0, -0.21, 0);
    teil(knie, box(0.12, 0.09, 0.26, 0.03), m.dunkel, 0, -0.44, 0.05);
    beine.push({ huefte, knie });
  }
  return { rumpf, brust, kopf, schaedel, arme, beine };
}

export class Waechter extends Feind {
  constructor(level, ort, optionen = {}) {
    super(level, ort, { leben: 95, radius: 0.6, ...optionen });
    this.material = level.androidMaterial;
    this.augeMat.color.set(0xff5030);
    this.augeMat.emissive.set(0xff3818);
    this.figur = androidFigur(this.gruppe, this.material, this.augeMat);
    // Karabiner am rechten Unterarm (rechts = -x bei Blick nach +z)
    const waffe = new THREE.Mesh(box(0.08, 0.5, 0.11), this.material.dunkel);
    waffe.position.set(0, -0.36, 0.07);
    waffe.castShadow = true;
    this.figur.arme[0].ellbogen.add(waffe);
    this.muendung = new THREE.Group();
    this.muendung.position.set(0, -0.64, 0.07);
    this.figur.arme[0].ellbogen.add(this.muendung);
    // Energieschild
    this.schildMat = new THREE.MeshBasicMaterial({ color: 0x38d8e8, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.schild = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.6, 14, 1, true, -0.85, 1.7), this.schildMat);
    this.schild.position.set(0, 1.02, 0);
    this.gruppe.add(this.schild);
    this.schildOben = 1;
    this.trefferMeshes.push(this.figur.brust, this.figur.schaedel);
    // Großzügiger, unsichtbarer Trefferkörper (Beine, Arme, Schild)
    this.koerperBox = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.75, 0.5), this.material.dunkel);
    this.koerperBox.position.y = 0.9;
    this.koerperBox.visible = false;
    this.gruppe.add(this.koerperBox);
    this.trefferMeshes.push(this.koerperBox);
    this.gier = optionen.gier || 0;
    this.gruppe.rotation.y = this.gier;
    this.phase = 0;
    this.feuer = 1.2 + Math.random() * 1.4;
    this.salve = 0;
    this.salveTimer = 0;
    this.offenZeit = 0;
    this.seite = Math.random() < 0.5 ? 1 : -1;
    this.seitenTimer = 2;
  }

  mittelpunkt(ziel) {
    return this.gruppe.localToWorld(ziel.set(0, 1.25, 0));
  }

  schaden(menge, punkt, optionen = {}) {
    if (this.zerstoert) return null;
    let art = null;
    if (!optionen.flaeche && this.schildOben > 0.5) {
      const s = this.level.spieler.position;
      const w = Math.atan2(s.x - this.gruppe.position.x, s.z - this.gruppe.position.z) - this.gier;
      if (Math.cos(w) > 0.6) {
        menge *= 0.25;
        art = 'panzer';
        this.schildMat.opacity = 0.8;
      }
    }
    const e = super.schaden(menge, punkt, optionen);
    return e === 'kill' ? e : art || e;
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.blinken(dt);
    const g = this.gruppe;
    const dx = spieler.position.x - g.position.x, dz = spieler.position.z - g.position.z;
    const abstand = Math.max(0.01, Math.hypot(dx, dz));
    const auge = v1.copy(g.position).setY(g.position.y + 1.7);
    const ziel = v2.copy(spieler.position).setY(spieler.position.y + 1.15);
    const sicht = abstand < 30 && level.sichtlinie(auge, ziel);
    if (sicht) this.alarmiert = true;
    let tempo = 0, heben = 0;
    this.offenZeit = Math.max(0, this.offenZeit - dt);
    if (this.alarmiert && !spieler.tot && !spieler.gewonnen) {
      let d = Math.atan2(dx, dz) - this.gier;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.gier += THREE.MathUtils.clamp(d, -2.6 * dt, 2.6 * dt);
      g.rotation.y = this.gier;
      this.seitenTimer -= dt;
      if (this.seitenTimer <= 0) {
        this.seitenTimer = 1.6 + Math.random() * 2.2;
        this.seite *= -1;
      }
      const wunsch = new THREE.Vector3();
      if (this.offenZeit <= 0) {
        if (abstand > 8 || !sicht) wunsch.set(dx / abstand, 0, dz / abstand);
        else if (abstand < 4) wunsch.set(-dx / abstand, 0, -dz / abstand);
        wunsch.x += (-dz / abstand) * this.seite * 0.7;
        wunsch.z += (dx / abstand) * this.seite * 0.7;
        wunsch.normalize();
      }
      const vorher = g.position.clone();
      g.position.addScaledVector(wunsch, 2.7 * dt);
      for (const f of level.feinde) {
        if (f === this || f.zerstoert || !(f instanceof Waechter)) continue;
        const ax = g.position.x - f.gruppe.position.x, az = g.position.z - f.gruppe.position.z, a = Math.hypot(ax, az);
        if (a < 1.3 && a > 0.01) {
          g.position.x += (ax / a) * (1.3 - a) * 0.5;
          g.position.z += (az / a) * (1.3 - a) * 0.5;
        }
      }
      level.kollidieren(g.position, 0.45, 1.8);
      g.position.y = level.bodenHoehe(g.position.x, g.position.z, g.position.y + 0.1);
      tempo = g.position.distanceTo(vorher) / Math.max(dt, 1e-4);
      if (wunsch.lengthSq() > 0 && tempo < 0.6) this.seite *= -1;

      // Schild senken, zielen, Salve
      this.feuer -= dt;
      if (this.feuer <= 0 && sicht && abstand < 24 && Math.abs(d) < 0.4) {
        this.feuer = 3 + Math.random() * 1.3;
        this.salve = 4;
        this.salveTimer = 0.5;
        this.offenZeit = 1.7;
      }
      if (this.salve > 0) {
        this.salveTimer -= dt;
        if (this.salveTimer <= 0) {
          this.salve--;
          this.salveTimer = 0.2;
          const o = this.muendung.getWorldPosition(new THREE.Vector3());
          const z = ziel.clone().addScaledVector(spieler.geschwindigkeit, (abstand / 21) * 0.45);
          z.x += (Math.random() - 0.5) * 0.7;
          z.z += (Math.random() - 0.5) * 0.7;
          level.feuern(o, z, { tempo: 21, schaden: 6, farbe: 0xff6a40, groesse: 0.09 });
          spiele('feindschuss');
        }
      }
      if (this.offenZeit > 0) heben = 1;
    }
    const f = this.figur, k = Math.min(1, dt * 9);
    this.schildOben += ((this.offenZeit > 0 ? 0 : 1) - this.schildOben) * k;
    this.schild.visible = this.schildOben > 0.05;
    this.schild.scale.y = Math.max(0.05, this.schildOben);
    this.schildMat.opacity += (0.13 + Math.sin(this.zeit * 9) * 0.03 - this.schildMat.opacity) * Math.min(1, dt * 7);
    // Gang und Haltung
    this.phase += dt * (1 + tempo * 2.7);
    const amp = Math.min(1, tempo / 2.4) * 0.55;
    f.beine.forEach((b, i) => {
      const w = this.phase + i * Math.PI;
      b.huefte.rotation.x = Math.sin(w) * amp - 0.08;
      b.knie.rotation.x = 0.14 + Math.max(0, Math.cos(w)) * amp * 1.5;
    });
    const drehen = (o, x, z = 0) => {
      o.rotation.x += (x - o.rotation.x) * k;
      o.rotation.z += (z - o.rotation.z) * k;
    };
    drehen(f.arme[0].schulter, heben ? -1.35 : -0.35);
    drehen(f.arme[0].ellbogen, heben ? -0.18 : -0.9);
    drehen(f.arme[1].schulter, heben ? -0.2 : -0.75, 0.15);
    drehen(f.arme[1].ellbogen, heben ? -0.4 : -1.1);
    f.rumpf.position.y = 0.98 + Math.abs(Math.sin(this.phase)) * 0.03 * amp;
  }
}

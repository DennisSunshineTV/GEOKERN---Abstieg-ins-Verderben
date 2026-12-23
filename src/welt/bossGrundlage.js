import * as THREE from 'three';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// Technik der großen zweibeinigen Endbosse: Bauteile, Beinrechnung, Drehung,
// Schaden am Spieler, Schockwellen und markierte Einschläge.
// Die abgeleitete Klasse legt this.wurzel, this.marker, this.wellen und
// this.einschlaege an. arena: { x, z, r, y = 0 }
// ---------------------------------------------------------------------------

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const winkel = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const v2 = new THREE.Vector3();

export class BossGrundlage {
  constructor(level, arena, { farbe, beinMass }) {
    this.level = level;
    this.arena = arena;
    this.y0 = arena.y || 0;
    this.farbe = farbe;
    this.beinMass = beinMass; // Länge von Ober- und Unterschenkel
  }

  zusatz(geo, farbe) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false;
    m.userData.dynamisch = true;
    this.level.szene.add(m);
    return m;
  }

  teil(eltern, geo, mat, x = 0, y = 0, z = 0, treffbar = false) {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = true;
    eltern.add(o);
    if (treffbar) {
      o.userData.ziel = this;
      this.trefferMeshes.push(o);
    }
    return o;
  }

  gelenk(eltern, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    eltern.add(g);
    return g;
  }

  // ------------------------------------------------------------- Helfer
  verletzen(spieler, menge, quelle, stoss = 0) {
    if (spieler.tot) return;
    const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
    spieler.schaden(menge, quelle);
    if (geschuetzt) return;
    this.level.spiel.hud.schaden();
    if (stoss) {
      const r = v2.set(spieler.position.x - quelle.x, 0, spieler.position.z - quelle.z).normalize();
      spieler.geschwindigkeit.addScaledVector(r, stoss);
      spieler.geschwindigkeit.y = 5;
    }
  }

  wegraeumen(mesh) {
    this.level.szene.remove(mesh);
    if (mesh.geometry !== this.marker.geometry) mesh.geometry.dispose();
    mesh.material.dispose();
  }

  drehen(dt, spieler, tempo) {
    const w = this.wurzel.position;
    const d = winkel(Math.atan2(spieler.position.x - w.x, spieler.position.z - w.z) - this.gier);
    this.gier += klemme(d, -tempo * dt, tempo * dt);
    return d;
  }

  boden(x, z) {
    return Math.max(this.y0, this.level.bodenHoehe(x, z, this.y0 + 0.5));
  }

  schockwelle(weite = 19, farbe = this.farbe) {
    const p = this.wurzel.position;
    const mesh = this.zusatz(new THREE.TorusGeometry(1, 0.09, 6, 64).rotateX(Math.PI / 2), farbe);
    mesh.visible = true;
    mesh.position.set(p.x, this.y0 + 0.25, p.z);
    this.wellen.push({ mesh, radius: 1.5, weite, getroffen: false });
    this.level.spiel.effekte.partikelAusstossen(p.clone().setY(this.y0 + 0.5), 40, { farbe: 0x9ab4bc, tempo: 9, leben: 0.8, groesse: 0.3, schwerkraft: -7 });
    this.level.spiel.kamera.schuetteln(0.75);
    spiele('boss_stampfen');
  }

  einschlagPlanen(x, z, verzug, beiEinschlag = null) {
    const mesh = new THREE.Mesh(this.marker.geometry, this.marker.material.clone());
    const a = this.arena, d = Math.hypot(x - a.x, z - a.z), g = Math.min(1, (a.r - 2) / Math.max(d, 0.1));
    mesh.position.set(a.x + (x - a.x) * g, 0, a.z + (z - a.z) * g);
    mesh.position.y = this.boden(mesh.position.x, mesh.position.z) + 0.07;
    mesh.scale.setScalar(2.7);
    this.level.szene.add(mesh);
    mesh.visible = true;
    this.einschlaege.push({ mesh, t: verzug, beiEinschlag });
  }

  // Zwei-Gelenk-Rechnung: Fuß auf (dz, dy) relativ zur Hüfte stellen
  beinStellen(b, dz, dy) {
    const [OBEN, UNTEN] = this.beinMass;
    const d = klemme(Math.hypot(dz, dy), 0.6, OBEN + UNTEN - 0.02);
    const a = Math.acos(klemme((OBEN * OBEN + d * d - UNTEN * UNTEN) / (2 * OBEN * d), -1, 1));
    const knie = Math.PI - Math.acos(klemme((OBEN * OBEN + UNTEN * UNTEN - d * d) / (2 * OBEN * UNTEN), -1, 1));
    const o = -Math.atan2(dz, -dy) - a;
    b.oben.rotation.x = o;
    b.knie.rotation.x = knie;
    b.fuss.rotation.x = -(o + knie);
  }

  wellenAktualisieren(dt, spieler) {
    for (let i = this.wellen.length - 1; i >= 0; i--) {
      const s = this.wellen[i];
      s.radius += dt * 12.5;
      s.mesh.scale.set(s.radius, 1.6, s.radius);
      s.mesh.material.opacity = Math.max(0, 1 - s.radius / s.weite) * 0.6;
      const d = Math.hypot(spieler.position.x - s.mesh.position.x, spieler.position.z - s.mesh.position.z);
      if (!s.getroffen && Math.abs(d - s.radius) < 0.7 && spieler.position.y < this.y0 + 0.75) {
        s.getroffen = true;
        this.verletzen(spieler, 16, s.mesh.position);
      }
      if (s.radius > s.weite) {
        this.wegraeumen(s.mesh);
        this.wellen.splice(i, 1);
      }
    }
  }

  einschlaegeAktualisieren(dt, spieler) {
    for (let i = this.einschlaege.length - 1; i >= 0; i--) {
      const e = this.einschlaege[i];
      e.t -= dt;
      e.mesh.material.opacity = 0.35 + Math.abs(Math.sin(e.t * 14)) * 0.55;
      if (e.t > 0) continue;
      const o = e.mesh.position;
      this.level.spiel.effekte.explosion(o.clone().setY(o.y + 0.5), this.farbe, 1.1);
      e.beiEinschlag?.(o);
      spiele('explosion');
      if (Math.hypot(spieler.position.x - o.x, spieler.position.z - o.z) < 2.7 && spieler.position.y < o.y + 2) this.verletzen(spieler, 19, o, 5);
      this.wegraeumen(e.mesh);
      this.einschlaege.splice(i, 1);
    }
  }
}

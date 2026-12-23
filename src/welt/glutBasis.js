import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { StationsBasis } from './stationsBasis.js';
import { wasserNebel } from './kristalle.js';
import { spiele } from '../kern/audio.js';
import { betonTextur, gitterbodenTextur, paneelTextur, warnstreifenTextur, rostTextur, laborSchirmTextur, rissbodenTexturen, folieTextur, mitRelief } from './texturen.js';
import { innenUmgebung, weltUV, STIMMUNG } from './grafik.js';
import { dazu } from './requisiten.js';

// ---------------------------------------------------------------------------
// Gemeinsame Grundlage für Kapitel III (Das glühende Reich): Materialien,
// Lichtstimmung, Bauteile der Hitzestationen und der Kühlvorrat des Anzugs.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.06) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const zylinder = (r0, r1, h, n = 24, offen = false) => new THREE.CylinderGeometry(r1, r0, h, n, 1, offen);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const WARM = 0xffa848;
const ROT = 0xff4a1c;

export class GlutBasis extends StationsBasis {
  // ================================================================ Material
  material() {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const leuchte = (farbe, staerke, grund = 0x402410) => std({ color: grund, emissive: farbe, emissiveIntensity: staerke });
    this.M = {
      fels: std({ ...rissbodenTexturen(417, [[255, 74, 10], [255, 120, 22]]), color: 0xa08878, emissive: 0xffffff, emissiveIntensity: 1.9, roughness: 0.75, metalness: 0.05 }),
      beton: std({ ...mitRelief(paneelTextur(6, false), 1.8), color: 0x968c84, roughness: 0.52, metalness: 0.35 }),
      deck: std({ ...mitRelief(betonTextur(29, 6), 1.2, 0.5), color: 0x57504a, roughness: 0.3, metalness: 0.65 }),
      boden: std({ ...mitRelief(betonTextur(33, 8), 1.3, 0.5), color: 0x756c65, roughness: 0.27, metalness: 0.45 }),
      gitter: std({ ...mitRelief(gitterbodenTextur(), 4), color: 0x4a4440, roughness: 0.34, metalness: 0.75 }),
      rost: std({ ...mitRelief(rostTextur(73), 1.6), color: 0xa09488, roughness: 0.42, metalness: 0.7 }),
      stahl: std({ ...mitRelief(rostTextur(73), 1.6), color: 0x8f867e, roughness: 0.4, metalness: 0.75 }),
      weiss: std({ ...mitRelief(paneelTextur(4, false), 2), color: 0xa0968e, roughness: 0.46, metalness: 0.42 }),
      folie: std({ ...mitRelief(folieTextur(), 4.6), color: 0xb0aca8, roughness: 0.28, metalness: 0.96 }),
      metall: std({ color: 0x6a635c, roughness: 0.32, metalness: 0.88 }),
      dunkel: std({ color: 0x3a3532, roughness: 0.48, metalness: 0.55 }),
      schelle: std({ color: 0x8a1a10, roughness: 0.4, metalness: 0.55 }),
      kabel: std({ color: 0x15110f, roughness: 0.45, metalness: 0.5 }),
      kiste: std({ ...mitRelief(paneelTextur(2, false), 2), color: 0x7e766f, roughness: 0.48, metalness: 0.45 }),
      gelb: std({ color: 0xb07d12, roughness: 0.4, metalness: 0.35 }),
      strich: std({ color: 0xa87a18, roughness: 0.5, metalness: 0.25 }),
      warn: std({ map: warnstreifenTextur(), roughness: 0.5, metalness: 0.2 }),
      orange: leuchte(0xffa436, 1.5),
      rot: leuchte(ROT, 1.7, 0x401008),
      glut: leuchte(0xff7420, 1.9, 0x401808),
      tuerkis: leuchte(0x4fe6f0, 1.1, 0x0c3438),
      schirm: std({ color: 0x160a06, emissive: 0xffa860, emissiveMap: laborSchirmTextur(12), emissiveIntensity: 1.2 }),
      glas: std({ color: 0xffd0a8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.15, envMapIntensity: 2, depthWrite: false }),
    };
    this.M.wandInnen = Object.assign(this.M.beton.clone(), { side: THREE.BackSide });
    this.M.warn.map.repeat.set(1, 1);
    for (const m of [this.M.deck, this.M.boden]) m.userData.detail = [0.35, 0.2, 0.55, 0.35];
  }

  baueLicht({ nebel: f = 0x5e3d32, dichte = 0.0118, hemi = [0xdcd6d2, 0x84503a, 1.95], sonnenFarbe = 0xffdcc0, sonnenKraft = 1.5 } = {}) {
    STIMMUNG.nass.value = 0.4;
    this.szene.background = new THREE.Color(f);
    this.szene.fog = new THREE.FogExp2(f, dichte);
    wasserNebel(this.szene.fog);
    this.himmel = innenUmgebung(this.spiel.renderer, { oben: 0x7c6c64, wand: 0x5e4238, unten: 0x6a2c18, band: 0xff7030, helligkeit: 6, zweitband: 0xffc090 });
    this.szene.environment = this.himmel.umgebung;
    this.szene.environmentIntensity = 1.25;
    this.bild = { belichtung: 1.12, kontrast: 1.08, saettigung: 1, schatten: 0xf0e2dc, lichter: 0xfff0dc, vignette: 0.32 };
    this.hemi = new THREE.HemisphereLight(...hemi);
    const sonne = new THREE.DirectionalLight(sonnenFarbe, sonnenKraft);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    Object.assign(sonne.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 130 });
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.05;
    this.szene.add(this.hemi, sonne, sonne.target);
    this.sonne = sonne;
  }

  // ================================================================ Bauhilfen
  lampe(x, y, z, b, h, t, mat = this.M.orange, hof = 2.4) {
    dazu(this.szene, box(b + 0.16, h + 0.16, t * 0.7), this.M.dunkel, x, y, z, 0, 0, 0, false);
    dazu(this.szene, quader(b, h, t), mat, x, y, z, 0, 0, 0, false);
    this.hoefe.dazu(x, y, z, mat === this.M.rot ? ROT : WARM, hof, 0.3);
  }

  linie(x, z, b, t) {
    dazu(this.szene, quader(b, 0.014, t), this.M.strich, x, 0.01, z, 0, 0, 0, false);
  }

  schraffur(x, z, b, t) {
    dazu(this.szene, weltUV(quader(b, 0.014, t), 2.6, x, 0, z), this.M.warn, x, 0.012, z, 0, 0, 0, false);
  }

  // Hallenboden mit Fugen
  boden(x0, x1, z0, z1) {
    const b = x1 - x0, t = z0 - z1, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const m = dazu(this.szene, weltUV(quader(b, 0.6, t), 6, mx, 0, mz), this.M.boden, mx, -0.3, mz, 0, 0, 0, false);
    this.trefferObjekte.push(m);
    this.kameraObjekte.push(m);
    this.kollisionsBox(x0, -0.8, z1, x1, 0, z0);
    for (let x = Math.ceil(x0 / 5) * 5; x < x1; x += 5) dazu(this.szene, quader(0.06, 0.012, t), this.M.dunkel, x, 0.004, mz, 0, 0, 0, false);
    for (let z = Math.ceil(z1 / 5) * 5; z < z0; z += 5) dazu(this.szene, quader(b, 0.012, 0.06), this.M.dunkel, mx, 0.004, z, 0, 0, 0, false);
  }

  // Isolierte Rohrleitung in Silberfolie mit roten Schellen
  isolierrohr(punkte, r, abstand = 4) {
    const kurve = new THREE.CatmullRomCurve3(punkte.map((p) => V(...p)), false, 'centripetal'), l = kurve.getLength();
    dazu(this.szene, weltUV(new THREE.TubeGeometry(kurve, Math.ceil(l / 0.6), r, 24), 2.2), this.M.folie);
    const n = Math.max(1, Math.round(l / abstand)), q = new THREE.Quaternion();
    for (let i = 0; i <= n; i++) {
      const o = kurve.getPointAt(i / n);
      q.setFromUnitVectors(V(0, 1, 0), kurve.getTangentAt(i / n));
      for (const [s, h, k] of [[0, 0.5, 1.07], [-0.3, 0.09, 1.16], [0.3, 0.09, 1.16]]) {
        const f = dazu(this.szene, zylinder(r * k, r * k, h, 28), this.M.schelle);
        f.quaternion.copy(q);
        f.position.copy(V(0, s, 0).applyQuaternion(q).add(o));
      }
    }
  }

  // Laterne auf Stahlmast (Bild 1)
  laterne(x, z, y = 0) {
    const M = this.M, S = this.szene;
    dazu(S, box(0.9, 0.5, 0.9, 0.1), M.dunkel, x, y + 0.25, z);
    dazu(S, box(0.34, 3.4, 0.34, 0.05), M.stahl, x, y + 2, z);
    dazu(S, box(0.5, 0.5, 0.5, 0.06), M.dunkel, x, y + 1.6, z);
    dazu(S, quader(0.2, 0.26, 0.54), M.orange, x, y + 1.6, z, 0, 0, 0, false);
    dazu(S, box(0.8, 0.14, 0.8), M.dunkel, x, y + 3.75, z);
    dazu(S, quader(0.54, 1.05, 0.54), M.orange, x, y + 4.35, z, 0, 0, 0, false);
    for (const a of [-1, 1]) for (const b of [-1, 1]) dazu(S, quader(0.09, 1.1, 0.09), M.dunkel, x + a * 0.31, y + 4.35, z + b * 0.31);
    for (const h of [4.15, 4.6]) dazu(S, quader(0.68, 0.06, 0.68), M.dunkel, x, y + h, z, 0, 0, 0, false);
    dazu(S, new THREE.ConeGeometry(0.62, 0.4, 4).rotateY(Math.PI / 4), M.dunkel, x, y + 5.1, z);
    this.kollisionsBox(x - 0.4, y, z - 0.4, x + 0.4, y + 4, z + 0.4);
    this.hoefe.dazu(x, y + 4.35, z, WARM, 5, 0.45);
    this.licht(x, y + 4.4, z, 26, 16, WARM);
  }

  // Achteckiger Gangbogen aus Panzerrippen; mat = Farbe der Lichtleisten
  bogen(z, t, b, h, dick, mat, mx = 0) {
    const kontur = (F, q, k, f) => {
      const s = new F();
      [[-q, -0.1], [-q - 0.4, k * 0.3], [-q, k - f], [-q + f, k], [q - f, k], [q, k - f], [q + 0.4, k * 0.3], [q, -0.1]].forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p)));
      s.closePath();
      return s;
    };
    const form = kontur(THREE.Shape, b + dick, h + dick, 2.4 + dick * 0.4);
    form.holes.push(kontur(THREE.Path, b, h, 2.2));
    dazu(this.szene, weltUV(new THREE.ExtrudeGeometry(form, { depth: t, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 2 }), 3.2, mx, 0, z), this.M.weiss, mx, 0, z - t);
    for (const s of [-1, 1]) {
      dazu(this.szene, quader(0.12, 1.2, 0.3), mat, mx + s * (b - 0.95), h - 0.95, z + 0.16, 0, 0, s * 0.785, false);
      dazu(this.szene, quader(0.14, 1.3, 0.24), mat, mx + s * (b + 0.05), 1.1, z + 0.18, 0, 0, -s * 0.12, false);
      this.hoefe.dazu(mx + s * (b - 0.8), h - 0.9, z + 0.4, mat === this.M.rot ? ROT : WARM, 2.6, 0.3);
      this.hoefe.dazu(mx + s * b, 1.1, z + 0.4, mat === this.M.rot ? ROT : WARM, 2.4, 0.28);
    }
  }

  // ================================================================ Kühlvorrat
  // Wie schnell der Vorrat an dieser Stelle sinkt (je Sekunde); legt das Level fest
  hitzeLast() {
    return 0;
  }

  hitzeAn(p) {
    return this.kuehlung === 0 && this.hitzeLast(p.z, p) ? 0.8 : 0;
  }

  kuehlvorratAktualisieren(dt, p) {
    if (this.kuehlung === null) return;
    const last = this.hitzeLast(p.z, p);
    this.kuehlung = Math.max(0, this.kuehlung - last * dt);
    if (this.kuehlung < 0.25 && !this.kuehlWarnung && last) {
      this.kuehlWarnung = true;
      spiele('warnung');
      this.anzug(this.kuehlText || 'Kühlvorrat kritisch. Such einen türkisen Lüfter.', 3000);
    }
    if (this.kuehlung > 0.6) this.kuehlWarnung = false;
  }
}

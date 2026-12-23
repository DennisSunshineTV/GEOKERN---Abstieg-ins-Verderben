import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LevelBasis } from './levelBasis.js';
import { Aufklaerungsdrohne, Spaeher } from './feinde.js';
import { spiele } from '../kern/audio.js';
import { dazu } from './requisiten.js';
import { weltUV, lichtkegel } from './grafik.js';
import { zerteilen } from './kristalle.js';

// ---------------------------------------------------------------------------
// Gemeinsame Bausteine der Forschungsstationen ab Kapitel II: Schleusentore,
// Terminals, Kisten, Leuchten, Versorgung, Begegnungen und Funksprüche.
// Erwartet in this.M die Materialien weiss, dunkel, metall, kiste, gelb, warn,
// glas, orange und tuerkis. this.ebene ist die Höhe, auf der gerade gebaut wird.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.05) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const zylinder = (r0, r1, h, n = 20, offen = false) => new THREE.CylinderGeometry(r1, r0, h, n, 1, offen);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const WARM = 0xffa04a;
const CYAN = 0x4fe6f0;
const WEISS = 0xd6ecff;
const ORANGE = 0xffa040;

export class StationsBasis extends LevelBasis {
  constructor(szene, spiel, checkpoint) {
    super(szene, spiel, checkpoint);
    this.ebene = 0;
    this.timer = [];
    this.vorraete = [];
    this.tore = [];
    this.lichter = [];
    this.gezeigt = new Set();
    this.ausgeloest = new Set();
    this.sicher = new THREE.Vector3(); // letzter fester Stand für die Rettungsleine
    this.sicherAlt = new THREE.Vector3();
    this.sicherZeit = 0;
  }

  licht(x, y, z, staerke, weite, farbe = WEISS, zone = 'immer') {
    const l = new THREE.PointLight(farbe, staerke, weite, 1.5);
    l.position.set(x, y, z);
    l.userData.staerke = staerke;
    l.userData.stromkreis = zone;
    this.szene.add(l);
    this.lichter.push(l);
    return l;
  }

  neon(x, y, z, b, t, mat, zone, staerke = 0, weite = 18) {
    dazu(this.szene, quader(b + 0.16, 0.1, t + 0.16), this.M.dunkel, x, y + 0.03, z, 0, 0, 0, false);
    dazu(this.szene, quader(b, 0.08, t), mat, x, y - 0.02, z, 0, 0, 0, false);
    if (staerke) this.licht(x, y - 0.6, z, staerke, weite, WEISS, zone);
  }

  leiste(x, y, z, b, h, t, mat = this.M.orange) {
    dazu(this.szene, quader(b, h, t), mat, x, y, z, 0, 0, 0, false);
    if (Math.max(b, h, t) > 0.6) this.hoefe.dazu(x, y, z, mat === this.M.orange ? ORANGE : CYAN, 1.3 + Math.max(b, h, t) * 0.4, 0.16);
  }

  // Achteckiges Schleusentor mit zwei Schiebeflügeln (Bild 1)
  tor(x, z, achse = 'x', { offen = false, massiv = false } = {}) {
    const e = this.ebene, M = this.M, g = new THREE.Group();
    g.position.set(x, e, z);
    g.rotation.y = achse === 'x' ? 0 : Math.PI / 2;
    this.szene.add(g);
    const achteck = (b, h, f, F = THREE.Shape) => {
      const s = new F();
      [[-b, 0], [-b, h - f], [-b + f, h], [b - f, h], [b, h - f], [b, 0]].forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p)));
      s.closePath();
      return s;
    };
    const rahmen = (b, h, f, lb, lh, lf, tiefe, mat) => {
      const form = achteck(b, h, f);
      form.holes.push(achteck(lb, lh, lf, THREE.Path));
      const geo = new THREE.ExtrudeGeometry(form, { depth: tiefe - 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
      dazu(g, geo.translate(0, 0, -tiefe / 2 + 0.06), mat);
    };
    rahmen(3.2, 5, 1.2, 2.35, 4.25, 1.05, 1.5, M.weiss);
    rahmen(2.42, 4.32, 1.08, 2.08, 4.0, 0.95, 1.25, M.dunkel);
    const lampe = new THREE.MeshStandardMaterial({ color: 0x401008, emissive: 0xff2a14, emissiveIntensity: 2 });
    for (const s of [-1, 1]) {
      dazu(g, quader(1.7, 0.13, 0.06), lampe, 0, 4.62, s * 0.78, 0, 0, 0, false);
      dazu(g, box(2.3, 0.42, 0.1), M.dunkel, 0, 4.62, s * 0.74);
      for (const k of [-1, 1]) {
        dazu(g, quader(0.09, 0.75, 0.05), M.orange, k * 2.78, 1.1, s * 0.77, 0, 0, k * 0.5, false);
        dazu(g, quader(0.09, 0.75, 0.05), M.orange, k * 2.78, 3.3, s * 0.77, 0, 0, -k * 0.4, false);
        dazu(g, box(0.5, 0.7, 0.14), M.weiss, k * 2.78, 0.4, s * 0.76);
      }
    }
    dazu(g, quader(4.2, 0.06, 1.5), M.warn, 0, 0.03, 0, 0, 0, 0, false);
    const fluegel = [-1, 1].map((s) => {
      const f = new THREE.Group();
      f.userData.seite = s;
      if (massiv) {
        dazu(f, box(2.12, 4.05, 0.3, 0.06), M.weiss, s * 1.06, 2.02, 0);
        for (const y of [0.8, 2, 3.2]) dazu(f, box(1.7, 0.75, 0.36, 0.05), M.dunkel, s * 1.1, y, 0);
        dazu(f, quader(0.08, 3.2, 0.38), M.orange, s * 0.16, 2, 0, 0, 0, 0, false);
      } else {
        for (const k of [0.07, 2.05]) dazu(f, quader(0.14, 4.05, 0.16), M.dunkel, s * k, 2.02, 0);
        for (const y of [0.1, 1.15, 3.95]) dazu(f, quader(2.1, 0.18, 0.16), M.dunkel, s * 1.06, y, 0);
        dazu(f, quader(1.9, 3.8, 0.05), M.glas, s * 1.06, 2.05, 0, 0, 0, 0, false).renderOrder = 2;
        dazu(f, quader(0.05, 0.5, 0.2), M.tuerkis, s * 0.18, 1.6, 0, 0, 0, 0, false);
      }
      g.add(f);
      return f;
    });
    const seit = (a0, a1, hoehe) => (achse === 'x' ? this.kollisionsBox(x + a0, e, z - 0.7, x + a1, e + hoehe, z + 0.7) : this.kollisionsBox(x - 0.7, e, z + a0, x + 0.7, e + hoehe, z + a1));
    seit(-3.2, -2.05, 5);
    seit(2.05, 3.2, 5);
    const kollision = achse === 'x' ? this.kollisionsBox(x - 2.1, e, z - 0.2, x + 2.1, e + 4.2, z + 0.2) : this.kollisionsBox(x - 0.2, e, z - 2.1, x + 0.2, e + 4.2, z + 2.1);
    const sperre = new THREE.Mesh(achse === 'x' ? quader(4.2, 4.2, 0.25) : quader(0.25, 4.2, 4.2), M.dunkel);
    sperre.visible = false;
    sperre.position.set(x, e + 2.1, z);
    this.szene.add(sperre);
    this.trefferObjekte.push(sperre);
    this.kameraObjekte.push(sperre);
    // Unsichtbare Stellvertreter für den Rahmen
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(achse === 'x' ? quader(1.05, 5, 1.4) : quader(1.4, 5, 1.05), M.dunkel);
      p.visible = false;
      p.position.set(achse === 'x' ? x + s * 2.7 : x, e + 2.5, achse === 'x' ? z : z + s * 2.7);
      this.szene.add(p);
      this.trefferObjekte.push(p);
      this.kameraObjekte.push(p);
    }
    const t = { x, y: e, z, fluegel, lampe, kollision, sperre, offen: offen ? 1 : 0, ziel: offen ? 1 : 0 };
    this.tore.push(t);
    this.torSetzen(t, offen, true);
    return t;
  }

  torSetzen(t, auf, sofort = false) {
    t.ziel = auf ? 1 : 0;
    t.kollision.aus = auf;
    t.sperre.position.y = auf ? -400 : t.y + 2.1;
    t.sperre.updateMatrixWorld();
    t.lampe.color.set(auf ? 0x0c3438 : 0x401008);
    t.lampe.emissive.set(auf ? CYAN : 0xff2a14);
    if (sofort) {
      t.offen = t.ziel;
      for (const f of t.fluegel) f.position.x = f.userData.seite * t.offen * (t.weite || 2.05);
    } else spiele('tor');
  }

  kistenstapel(x, z, drehung = 0, gross = true) {
    const b = gross ? 2.1 : 1.3, h = gross ? 1.15 : 0.8, t = gross ? 1.2 : 0.85, M = this.M;
    const g = new THREE.Group();
    g.position.set(x, this.ebene, z);
    g.rotation.y = drehung;
    this.szene.add(g);
    const k = dazu(g, box(b, h, t, 0.08), M.kiste, 0, h / 2, 0);
    dazu(g, box(b + 0.06, 0.13, t + 0.06, 0.04), M.dunkel, 0, h * 0.72, 0);
    for (const s of [-1, 1]) {
      dazu(g, box(0.16, h + 0.06, t + 0.08, 0.03), M.dunkel, s * b * 0.34, h / 2, 0);
      dazu(g, quader(0.09, h * 0.3, 0.04), M.orange, s * b * 0.44, h * 0.42, t / 2 + 0.02, 0, 0, 0, false);
    }
    dazu(g, box(0.4, 0.1, 0.08, 0.02), M.metall, 0, h * 0.55, t / 2 + 0.05);
    const c = Math.abs(Math.cos(drehung)), s = Math.abs(Math.sin(drehung));
    const hb = (b * c + t * s) / 2, ht = (b * s + t * c) / 2;
    this.kollisionsBox(x - hb, this.ebene, z - ht, x + hb, this.ebene + h, z + ht);
    this.trefferObjekte.push(k);
    this.kameraObjekte.push(k);
  }

  // Bedienpult mit Bildschirm; liefert das Schirmmaterial (rot = gesperrt)
  terminal(x, z, drehung) {
    const M = this.M, g = new THREE.Group();
    g.position.set(x, this.ebene, z);
    g.rotation.y = drehung;
    this.szene.add(g);
    const fuss = dazu(g, box(0.62, 1.05, 0.5, 0.08), M.weiss, 0, 0.52, 0);
    dazu(g, box(0.5, 0.7, 0.08), M.dunkel, 0, 0.5, 0.24);
    dazu(g, box(0.78, 0.6, 0.14, 0.05), M.dunkel, 0, 1.24, 0.04, -0.7);
    const mat = new THREE.MeshStandardMaterial({ color: 0x401008, emissive: 0xff3018, emissiveIntensity: 1.8 });
    dazu(g, new THREE.PlaneGeometry(0.62, 0.44), mat, 0, 1.3, 0.1, -0.7, 0, 0, false);
    dazu(g, quader(0.05, 0.5, 0.03), M.orange, 0.26, 0.5, 0.27, 0, 0, 0, false);
    this.kollisionsBox(x - 0.38, this.ebene, z - 0.38, x + 0.38, this.ebene + 1.3, z + 0.38);
    this.trefferObjekte.push(fuss);
    return mat;
  }

  gruen(mat) {
    mat.color.set(0x0c3438);
    mat.emissive.set(CYAN);
  }

  interaktion(x, z, text, aktiv, ausloesen, radius = 2.2) {
    this.interaktionen.push({ ort: new THREE.Vector3(x, this.ebene, z), radius, text, aktiv, ausloesen });
  }

  gelaender(x0, z0, x1, z1, y) {
    const l = Math.hypot(x1 - x0, z1 - z0), M = this.M, g = new THREE.Group();
    g.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    g.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    this.szene.add(g);
    for (const h of [1.1, 0.6]) dazu(g, new THREE.CylinderGeometry(0.035, 0.035, l, 6), M.gelb, 0, h, 0, Math.PI / 2, 0, 0, false);
    const n = Math.max(1, Math.round(l / 1.8));
    for (let i = 0; i <= n; i++) dazu(g, quader(0.06, 1.1, 0.06), M.gelb, 0, 0.55, -l / 2 + (l * i) / n, 0, 0, 0, false);
    this.kollisionsBox(Math.min(x0, x1) - 0.1, y, Math.min(z0, z1) - 0.1, Math.max(x0, x1) + 0.1, y + 1.1, Math.max(z0, z1) + 0.1);
  }

  // Gitterroste mit gelb lackiertem Rahmen auf einem Deck
  roste(y, liste) {
    for (const [x, z, b, t] of liste) {
      dazu(this.szene, weltUV(quader(b, 0.03, t), 1.7, x, 0, z), this.M.gitter, x, y + 0.014, z, 0, 0, 0, false);
      for (const s of [-1, 1]) {
        dazu(this.szene, quader(b + 0.3, 0.02, 0.14), this.M.strich, x, y + 0.02, z + s * (t / 2 + 0.07), 0, 0, 0, false);
        dazu(this.szene, quader(0.14, 0.02, t), this.M.strich, x + s * (b / 2 + 0.07), y + 0.02, z, 0, 0, 0, false);
      }
    }
  }

  poller(x, y, z, licht = false) {
    const M = this.M, S = this.szene;
    dazu(S, box(1, 0.3, 1), M.dunkel, x, y + 0.15, z);
    this.trefferObjekte.push(dazu(S, box(0.8, 1.3, 0.8, 0.12), M.weiss, x, y + 0.7, z));
    dazu(S, box(0.92, 0.22, 0.92, 0.08), M.dunkel, x, y + 1.36, z);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      dazu(S, box(0.4, 0.66, 0.08), M.dunkel, x + a * 0.41, y + 0.8, z + b * 0.41, 0, a ? Math.PI / 2 : 0, 0);
      dazu(S, quader(0.22, 0.5, 0.06), M.orange, x + a * 0.44, y + 0.8, z + b * 0.44, 0, a ? Math.PI / 2 : 0, 0, false);
    }
    this.kollisionsBox(x - 0.46, y, z - 0.46, x + 0.46, y + 1.4, z + 0.46);
    this.hoefe.dazu(x, y + 0.8, z, WARM, 2.2, 0.2);
    if (licht) this.licht(x, y + 1.9, z, 13, 12, WARM);
  }

  // Geländer mit Leuchtkästen am mittleren Holm
  reling(x0, z0, x1, z1, y) {
    this.gelaender(x0, z0, x1, z1, y);
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(l / 4.5), quer = Math.abs(x1 - x0) < 0.01;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      dazu(this.szene, box(0.9, 0.26, 0.14), this.M.gelb, x, y + 0.6, z, 0, quer ? Math.PI / 2 : 0, 0, false);
      dazu(this.szene, quader(0.68, 0.13, 0.18), this.M.orange, x, y + 0.6, z, 0, quer ? Math.PI / 2 : 0, 0, false);
      this.hoefe.dazu(x, y + 0.6, z, WARM, 1.5, 0.22);
    }
  }

  // Rohrleitung mit verschraubten Flanschen entlang eines Linienzugs
  rohr(punkte, r, mat = this.M.rost, abstand = 5) {
    const kurve = new THREE.CatmullRomCurve3(punkte.map((p) => V(...p)), false, 'centripetal'), l = kurve.getLength();
    dazu(this.szene, weltUV(new THREE.TubeGeometry(kurve, Math.ceil(l / 0.7), r, 20), 4), mat);
    const n = Math.max(1, Math.round(l / abstand)), q = new THREE.Quaternion();
    for (let i = 0; i <= n; i++) {
      const o = kurve.getPointAt(i / n);
      q.setFromUnitVectors(V(0, 1, 0), kurve.getTangentAt(i / n));
      for (const s of [-0.16, 0.16]) {
        const f = dazu(this.szene, zylinder(r * 1.2, r * 1.2, 0.22, 24), mat, 0, 0, 0);
        f.quaternion.copy(q);
        f.position.copy(V(0, s, 0).applyQuaternion(q).add(o));
      }
      for (let k = 0; k < 14; k++) {
        const w = (k / 14) * Math.PI * 2, b = dazu(this.szene, zylinder(0.055 * Math.sqrt(r) + 0.02, 0.055 * Math.sqrt(r) + 0.02, 0.72, 6), this.M.dunkel, 0, 0, 0, 0, 0, 0, false);
        b.quaternion.copy(q);
        b.position.copy(V(Math.cos(w) * r * 1.12, 0, Math.sin(w) * r * 1.12).applyQuaternion(q).add(o));
      }
    }
  }

  // Runde Deckenöffnung mit Glaskuppel, Mond und Lichtbahnen
  oberlicht(x, y, z, r, liste, ziel, mondVersatz = [0, 0], { himmel: himmelFarbe = 0x3d7ea0, licht = 0xaee0f4, mond: mondFarbe = 0xf2fbff } = {}) {
    const M = this.M, S = this.szene;
    const himmel = dazu(S, new THREE.CircleGeometry(r * 2.6, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: himmelFarbe, fog: false }), x, y + 22, z, 0, 0, 0, false);
    const mond = dazu(S, new THREE.SphereGeometry(r * 0.24, 28, 20), new THREE.MeshBasicMaterial({ color: mondFarbe, fog: false }), x + mondVersatz[0], y + 15, z + mondVersatz[1], 0, 0, 0, false);
    this.hoefe.dazu(mond.position.x, mond.position.y, mond.position.z, 0xbfe8ff, r * 1.5, 0.4);
    for (const [q, h, d] of [[1, 0, 0.55], [1.12, -0.7, 0.45], [0.72, r * 0.24, 0.2], [0.36, r * 0.32, 0.18]]) dazu(S, new THREE.TorusGeometry(r * q, d, 8, 56).rotateX(Math.PI / 2), M.stahl, x, y + h, z);
    for (let i = 0; i < 7; i++) {
      const t = dazu(S, new THREE.TorusGeometry(r, 0.2, 6, 28, Math.PI), M.stahl, x, y, z, 0, (i / 7) * Math.PI, 0);
      t.scale.y = 0.35;
    }
    const o = V(x + mondVersatz[0] * 0.5, y + 8, z + mondVersatz[1] * 0.5), l = o.distanceTo(ziel);
    const kegel = [lichtkegel(o, l, r * 1.5, licht, 0.3, ziel), lichtkegel(o, l, r * 0.7, licht, 0.26, ziel)];
    S.add(...kegel);
    liste.push(...kegel, himmel, mond);
    this.licht(x, y - 4, z, 420, 70, licht);
  }

  // Betonwand quer zum Weg mit Durchgang für ein Schleusentor
  torwand(z, x0, x1, y0, y1, tx, ty, dicke = 1.6) {
    const M = this.M;
    this.block((x0 + tx - 3.1) / 2, y0, z, tx - 3.1 - x0, y1 - y0, dicke, M.beton, true, false);
    this.block((x1 + tx + 3.1) / 2, y0, z, x1 - tx - 3.1, y1 - y0, dicke, M.beton, true, false);
    this.block(tx, ty + 4.9, z, 6.2, y1 - ty - 4.9, dicke, M.beton, true, false);
    if (ty > y0) this.block(tx, y0, z, 6.2, ty - y0 - 0.05, dicke, M.beton, true, false);
  }

  vorrat(x, z, nachfuellen = 0, y = this.ebene) {
    const M = this.M, g = new THREE.Group();
    g.position.set(x, y, z);
    dazu(g, box(0.85, 0.55, 0.58), M.weiss, 0, 0.28, 0);
    dazu(g, quader(0.3, 0.08, 0.02), M.tuerkis, 0, 0.3, 0.3, 0, 0, 0, false);
    dazu(g, quader(0.08, 0.3, 0.02), M.tuerkis, 0, 0.3, 0.3, 0, 0, 0, false);
    dazu(g, quader(0.62, 0.03, 0.36), M.tuerkis.clone(), 0, 0.57, 0, 0, 0, 0, false);
    this.szene.add(g);
    this.vorraete.push({ gruppe: g, voll: true, nachfuellen, timer: 0 });
  }

  vorraeteAktualisieren(dt, spieler) {
    for (const v of this.vorraete) {
      v.gruppe.children[3].material.emissiveIntensity = v.voll ? 1.4 + Math.sin(this.zeit * 4) * 0.5 : 0;
      if (!v.voll) {
        if (v.nachfuellen > 0 && (v.timer -= dt) <= 0) {
          v.voll = true;
          for (const c of v.gruppe.children) c.visible = true;
        }
        continue;
      }
      if (spieler.tot || spieler.position.distanceTo(v.gruppe.position) > 1.4) continue;
      const waffen = Object.values(spieler.waffen);
      if (spieler.leben >= spieler.lebenMax && !waffen.some((w) => w.reserve < w.def.reserve)) continue;
      for (const w of waffen) w.reserve = Math.max(w.reserve, w.def.reserve);
      spieler.leben = Math.min(spieler.lebenMax, spieler.leben + 40);
      v.voll = false;
      v.timer = v.nachfuellen;
      for (const c of v.gruppe.children.slice(1)) c.visible = false;
      spiele('aufnehmen');
      this.hinweis('Versorgungskiste: Munition aufgefüllt, Kampfanzug repariert (+40).', 3000);
    }
  }

  drohne(x, y, z) {
    return new Aufklaerungsdrohne(this, new THREE.Vector3(x, y, z));
  }

  spaeher(x, z, y = 0) {
    return new Spaeher(this, new THREE.Vector3(x, y, z));
  }

  ausloesen(id) {
    if (this.ausgeloest.has(id)) return;
    this.ausgeloest.add(id);
    for (const f of this.begegnungen[id]()) {
      f.gruppeId = id;
      f.alarmiert = true;
      this.feindHinzufuegen(f);
    }
  }

  erledigt(...ids) {
    return ids.every((id) => this.ausgeloest.has(id) && this.lebendeFeinde(id) === 0);
  }

  nach(sekunden, fn) {
    this.timer.push({ t: sekunden, fn });
  }

  einmal(id, fn) {
    if (this.gezeigt.has(id)) return;
    this.gezeigt.add(id);
    fn();
  }

  taven(text, dauer) {
    this.funk('TAVEN RHYL', text, dauer);
  }

  anzug(text, dauer) {
    this.funk('ANZUGCOMPUTER', text, dauer);
  }

  station(text, dauer) {
    this.funk('STATIONSSYSTEM', text, dauer);
  }

  // Felsteil mit Schuss- und Kameraprüfung über das sichtbare Netz
  fels(geo, mat = this.M.fels, pruefen = true) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    this.szene.add(m);
    if (pruefen) {
      for (const g of zerteilen(geo)) {
        const s = new THREE.Mesh(g, mat);
        s.visible = false;
        this.szene.add(s);
        this.trefferObjekte.push(s);
        this.kameraObjekte.push(s);
      }
    }
    return m;
  }

  // Metalldeck mit Rahmen, Leuchtkante und Stützen
  deckBauen(x0, x1, z0, z1, y, leiste = this.M.tuerkis) {
    const M = this.M, b = x1 - x0, t = z0 - z1, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const d = dazu(this.szene, weltUV(quader(b, 0.4, t), 4, mx, y - 0.2, mz), M.deck, mx, y - 0.2, mz);
    this.trefferObjekte.push(d);
    this.kameraObjekte.push(d);
    this.kollisionsBox(x0, y - 0.5, z1, x1, y, z0);
    for (let x = x0 + 2; x < x1 - 1; x += 4) for (let z = z1 + 2; z < z0 - 1; z += 4) {
      if ((Math.round(x + z) & 3) !== 0) continue;
      dazu(this.szene, weltUV(quader(3.4, 0.03, 3.4), 1.7), M.gitter, x, y + 0.012, z, 0, 0, 0, false);
    }
    for (const [x, z, bb, tt] of [[mx, z0, b + 0.5, 0.3], [mx, z1, b + 0.5, 0.3], [x0, mz, 0.3, t + 0.5], [x1, mz, 0.3, t + 0.5]]) {
      dazu(this.szene, box(bb, 0.62, tt), M.dunkel, x, y - 0.34, z);
      const lang = bb > tt, l = Math.max(bb, tt);
      for (let k = -l / 2 + 2; k < l / 2 - 1; k += 5) {
        const nach = (v, m) => v + Math.sign(v - m) * 0.17;
        dazu(this.szene, lang ? quader(1.7, 0.1, 0.06) : quader(0.06, 0.1, 1.7), leiste, lang ? x + k : nach(x, mx), y - 0.32, lang ? nach(z, mz) : z + k, 0, 0, 0, false);
      }
    }
  }

  // Fachwerkstütze
  stuetze(x, z, oben, unten, b = 0.7) {
    const M = this.M, h = oben - unten;
    for (const s of [-1, 1]) for (const k of [-1, 1]) dazu(this.szene, quader(0.26, h, 0.26), M.dunkel, x + s * b, unten + h / 2, z + k * b);
    for (let y = unten + 1; y < oben - 1; y += b * 2.4) {
      for (const s of [-1, 1]) {
        dazu(this.szene, quader(0.12, b * 3.1, 0.12), M.metall, x + s * b, y + b, z, Math.PI / 4 * s, 0, 0, false);
        dazu(this.szene, quader(0.12, b * 3.1, 0.12), M.metall, x, y + b, z + s * b, 0, 0, Math.PI / 4 * s, false);
      }
      dazu(this.szene, quader(b * 2, 0.14, b * 2), M.dunkel, x, y, z, 0, 0, 0, false);
    }
  }

  spielerVerletzen(spieler, menge, ort, stoss = 0) {
    if (spieler.tot) return;
    const geschuetzt = spieler.unverwundbar > 0 || spieler.schildImpuls > 0;
    spieler.schaden(menge, ort);
    if (geschuetzt) return;
    this.spiel.hud.schaden();
    if (stoss) {
      const r = new THREE.Vector3(spieler.position.x - ort.x, 0, spieler.position.z - ort.z).normalize();
      spieler.geschwindigkeit.addScaledVector(r, stoss);
      spieler.geschwindigkeit.y = 4;
    }
  }

  // Merkt sich festen Boden und zieht den Spieler nach einem Sturz dorthin zurück
  // unsicher(p): Stellen, die nicht gemerkt werden; verloren: Sturz sofort abbrechen
  rettungsleine(dt, spieler, { unsicher = null, verloren = false, verlust = 28 } = {}) {
    const p = spieler.position;
    this.sicherZeit += dt;
    if (spieler.amBoden && this.sicherZeit > 0.35) {
      const fest = [[0.75, 0], [-0.75, 0], [0, 0.75], [0, -0.75]].every(([x, z]) => Math.abs(this.bodenHoehe(p.x + x, p.z + z, p.y) - p.y) < 0.4);
      if (fest && !verloren && !unsicher?.(p)) {
        this.sicherZeit = 0;
        this.sicherAlt.copy(this.sicher);
        this.sicher.copy(p);
      }
    }
    // Gemessen ab dem letzten Stand – auch wer dicht an der Kante hinabgeht, stürzt nicht
    if (spieler.amBoden || this.standHoehe === undefined) this.standHoehe = p.y;
    if (spieler.tot || (!verloren && p.y > this.standHoehe - 9)) return;
    spieler.schaden(verlust, null, true);
    this.spiel.hud.schaden();
    if (spieler.tot) return;
    const fx = this.spiel.effekte;
    p.copy(this.sicherAlt.distanceTo(this.sicher) < 6 ? this.sicherAlt : this.sicher);
    p.y = Math.max(p.y, this.bodenHoehe(p.x, p.z, p.y + 2)); // der Boden kann sich inzwischen bewegt haben
    spieler.geschwindigkeit.set(0, 0, 0);
    spieler.letzterBoden = this.standHoehe = p.y;
    spieler.unverwundbar = Math.max(spieler.unverwundbar, 1.2);
    fx.partikelAusstossen(p.clone().setY(p.y + 1), 50, { farbe: 0x4fe6f0, tempo: 6, leben: 0.7, groesse: 0.1, schwerkraft: 0 });
    fx.blitz(p.clone().setY(p.y + 1.4), 0x4fe6f0, 18, 0.4, 10);
    spiele('schild');
    this.einmal('leine', () => this.anzug('Rettungsleine ausgelöst. Jeder Einsatz kostet Schild und Lebensenergie.', 4500));
  }

  zeitgeberAktualisieren(dt) {
    for (let i = this.timer.length - 1; i >= 0; i--) {
      this.timer[i].t -= dt;
      if (this.timer[i].t <= 0) this.timer.splice(i, 1)[0].fn();
    }
  }

  toreAktualisieren(dt) {
    for (const t of this.tore) {
      t.offen += (t.ziel - t.offen) * Math.min(1, dt * 3);
      for (const f of t.fluegel) f.position.x = f.userData.seite * t.offen * (t.weite || 2.05);
    }
  }
}

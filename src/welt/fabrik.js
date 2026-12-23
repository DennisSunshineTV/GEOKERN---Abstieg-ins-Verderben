import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STIMMUNG, verdichten } from './grafik.js';
import { WASSER_RAUSCHEN } from './kristalle.js';
import { platte } from './kristallwaechter.js';
import { kettenTextur } from './texturen.js';
import { dazu } from './requisiten.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// Technik der Roboterfabrik: Förderbänder, Schweißarme, Stanzpressen,
// Transportwagen, Schutzfelder und umlaufende Laserarme.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.05) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const zylinder = (r0, r1, h, n = 18) => new THREE.CylinderGeometry(r1, r0, h, n);
const v1 = new THREE.Vector3();

// Fasst eine starre Gruppe samt Untergruppen zu einem Mesh je Material zusammen
export function zusammenbacken(gruppe) {
  gruppe.updateMatrixWorld(true);
  const lage = gruppe.matrixWorld.clone().invert(), nach = new Map();
  gruppe.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(lage.clone().multiply(o.matrixWorld));
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    g.clearGroups();
    nach.set(o.material, [...(nach.get(o.material) || []), g]);
  });
  const neu = new THREE.Group();
  for (const [mat, geos] of nach) {
    const m = dazu(neu, mergeGeometries(geos, false), mat);
    for (const g of geos) g.dispose();
    m.receiveShadow = true;
  }
  return neu;
}

// ------------------------------------------------------------- Förderband
// Läuft entlang z von z0 nach z1; ladung: Gruppen, die im Kreis mitfahren
export class Foerderband {
  constructor(level, x, z0, z1, { breite = 3.4, hoehe = 0.95, tempo = 1.3, ladung = null, anzahl = 0 } = {}) {
    const M = level.M, S = level.szene, l = Math.abs(z0 - z1), mz = (z0 + z1) / 2;
    Object.assign(this, { level, x, z0, z1, breite, hoehe, tempo, soll: tempo, l, richtung: Math.sign(z1 - z0) });
    this.textur = kettenTextur();
    this.textur.repeat.set(breite / 1.2, l / 3.2);
    this.mat = new THREE.MeshStandardMaterial({ map: this.textur, color: 0x8d8a86, roughness: 0.45, metalness: 0.7 });
    const band = dazu(S, new THREE.PlaneGeometry(breite - 0.3, l).rotateX(-Math.PI / 2), this.mat, x, hoehe + 0.01, mz);
    band.userData.dynamisch = true;
    if (hoehe > 0.3) {
      const k = dazu(S, quader(breite, hoehe - 0.05, l), M.dunkel, x, (hoehe - 0.05) / 2, mz);
      level.trefferObjekte.push(k);
      level.kameraObjekte.push(k);
      level.kollisionsBox(x - breite / 2, 0, Math.min(z0, z1), x + breite / 2, hoehe, Math.max(z0, z1));
      for (const s of [-1, 1]) {
        dazu(S, box(0.28, 0.24, l), M.metall, x + s * (breite / 2 - 0.02), hoehe - 0.02, mz);
        const n = Math.round(l / 2.6);
        for (let i = 0; i < n; i++) {
          const z = Math.min(z0, z1) + (l * (i + 0.5)) / n;
          dazu(S, box(0.34, hoehe - 0.1, 1.5, 0.08), i % 3 ? M.weiss : M.kiste, x + s * (breite / 2 + 0.1), (hoehe - 0.1) / 2, z);
          if (i % 2 === 0) {
            dazu(S, quader(0.1, 0.14, 0.9), M.orange, x + s * (breite / 2 + 0.26), hoehe * 0.62, z, 0, 0, 0, false);
            level.hoefe.dazu(x + s * (breite / 2 + 0.4), hoehe * 0.62, z, 0xffa040, 1.3, 0.2);
          }
        }
      }
    }
    this.ladung = [];
    for (let i = 0; i < anzahl; i++) {
      const g = ladung[i % ladung.length].clone();
      g.userData.dynamisch = true;
      S.add(g);
      this.ladung.push({ g, t: i / anzahl });
    }
    this.weg = 0;
    this.stellen();
  }

  stellen() {
    for (const o of this.ladung) {
      const t = (o.t + this.weg / this.l) % 1;
      o.g.position.set(this.x, this.hoehe, this.z0 + this.richtung * t * this.l);
    }
  }

  update(dt, spieler) {
    this.tempo += (this.soll - this.tempo) * Math.min(1, dt * 1.5);
    if (Math.abs(this.tempo) < 0.01) return;
    this.weg += this.tempo * dt;
    this.textur.offset.y = (this.weg / 3.2) * this.richtung % 1;
    this.stellen();
    const p = spieler.position;
    if (spieler.amBoden && Math.abs(p.y - this.hoehe) < 0.15 && Math.abs(p.x - this.x) < this.breite / 2 && Math.abs(p.z - (this.z0 + this.z1) / 2) < this.l / 2) p.z += this.richtung * this.tempo * dt;
  }
}

// ------------------------------------------------------------- Schweißarm
// Gelenkarm nach Bild 2; haengend: an einer Laufschiene über dem Band
export class Roboterarm {
  constructor(level, x, y, z, { haengend = false, drehung = 0, gross = 1, saat = 1 } = {}) {
    const M = level.M;
    this.level = level;
    this.saat = saat;
    this.an = true;
    this.kraft = 1;
    const g = (this.gruppe = new THREE.Group());
    g.position.set(x, y, z);
    g.rotation.set(haengend ? Math.PI : 0, drehung, 0);
    g.scale.setScalar(gross);
    g.userData.dynamisch = true;
    level.szene.add(g);
    const gelenk = (e, py) => {
      const o = new THREE.Group();
      o.position.y = py;
      e.add(o);
      return o;
    };
    const achse = (e, r, b) => {
      dazu(e, zylinder(r, r, b, 20), M.dunkel, 0, 0, 0, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) {
        dazu(e, new THREE.TorusGeometry(r * 0.62, r * 0.13, 8, 22), M.orange, s * (b / 2 + 0.01), 0, 0, 0, Math.PI / 2, 0, false);
        dazu(e, zylinder(r * 0.4, r * 0.4, 0.08, 14), M.metall, s * (b / 2 + 0.02), 0, 0, 0, 0, Math.PI / 2);
      }
    };
    dazu(g, box(1.5, 0.5, 1.5, 0.12), M.dunkel, 0, 0.25, 0);
    dazu(g, box(1.1, 0.24, 1.7), M.gelb, 0, 0.42, 0);
    this.fuss = gelenk(g, 0.5);
    dazu(this.fuss, zylinder(0.62, 0.5, 0.6), M.metall, 0, 0.3, 0);
    this.oben = gelenk(this.fuss, 0.85);
    achse(this.oben, 0.5, 0.9);
    dazu(this.oben, platte(0.72, 2, 0.78, saat * 5 + 1), M.weiss, 0, 1.15, 0);
    dazu(this.oben, box(0.34, 2.1, 0.92), M.dunkel, 0, 1.15, 0);
    dazu(this.oben, zylinder(0.08, 0.08, 1.7, 8), M.metall, 0.28, 1.2, -0.45);
    this.unten = gelenk(this.oben, 2.3);
    achse(this.unten, 0.42, 0.82);
    dazu(this.unten, platte(0.6, 1.7, 0.66, saat * 5 + 2, 0.25), M.weiss, 0, 0.98, 0);
    dazu(this.unten, box(0.26, 1.8, 0.74), M.dunkel, 0, 0.98, 0);
    this.hand = gelenk(this.unten, 1.95);
    achse(this.hand, 0.27, 0.6);
    dazu(this.hand, zylinder(0.2, 0.24, 0.42), M.dunkel, 0, 0.32, 0);
    for (let i = 0; i < 3; i++) dazu(this.hand, box(0.1, 0.46, 0.13, 0.03), M.metall, Math.sin(i * 2.09) * 0.2, 0.68, Math.cos(i * 2.09) * 0.2, Math.cos(i * 2.09) * -0.2, 0, Math.sin(i * 2.09) * 0.2);
    this.spitze = gelenk(this.hand, 0.95);
    verdichten(g, { a: this.fuss, b: this.oben, c: this.unten, d: this.hand, e: this.spitze });
  }

  update(dt, spieler) {
    this.kraft += ((this.an ? 1 : 0) - this.kraft) * Math.min(1, dt * 1.5);
    const t = this.level.zeit * 0.55 + this.saat * 2.3, k = this.kraft, takt = t % 4;
    // Schwenken – anlegen – schweißen – abheben
    const arbeit = takt > 1.2 && takt < 2.9 ? 1 : 0;
    this.lage = (this.lage || 0) + (arbeit * k - (this.lage || 0)) * Math.min(1, dt * 3);
    this.fuss.rotation.y = Math.sin(Math.floor(t / 4) * 2.4 + this.saat) * 0.5 * k * (1 - this.lage * 0.2);
    this.oben.rotation.x = 0.35 + this.lage * 0.32;
    this.unten.rotation.x = 1.25 + this.lage * 0.2 + Math.sin(t * 5) * 0.03 * k;
    this.hand.rotation.x = 0.85 - this.lage * 0.3;
    if (arbeit && k > 0.8 && this.lage > 0.85 && this.gruppe.position.distanceTo(spieler.position) < 42) {
      const fx = this.level.spiel.effekte;
      if (Math.random() < dt * 26) fx.partikelAusstossen(this.spitze.getWorldPosition(v1), 5, { farbe: Math.random() < 0.4 ? 0xfff0c0 : 0xffa030, tempo: 5, leben: 0.6, groesse: 0.055, schwerkraft: -11 });
      if (Math.random() < dt * 5) fx.blitz(v1.clone(), 0xffb050, 9, 0.08, 7);
    }
  }
}

// ------------------------------------------------------------- Stanzpresse
export class Presse {
  constructor(level, x, z, b, t, versatz) {
    const M = level.M, S = level.szene;
    Object.assign(this, { level, x, z, b, t, versatz, unten: false, y: 3.6, aus: false });
    this.lampe = M.orange.clone();
    for (const s of [-1, 1]) {
      dazu(S, box(0.9, 7, t + 0.8, 0.1), M.weiss, x + s * (b / 2 + 0.55), 3.5, z);
      dazu(S, quader(0.94, 0.5, t + 0.84), M.warn, x + s * (b / 2 + 0.55), 0.5, z);
      const l = dazu(S, quader(0.1, 2.2, 0.3), this.lampe, x + s * (b / 2 + 0.07), 2.4, z + t / 2 + 0.3, 0, 0, 0, false);
      l.userData.dynamisch = true;
      level.kollisionsBox(x + s * (b / 2 + 0.55) - 0.45, 0, z - t / 2 - 0.4, x + s * (b / 2 + 0.55) + 0.45, 7, z + t / 2 + 0.4);
    }
    dazu(S, box(b + 2, 1.3, t + 0.8, 0.1), M.dunkel, x, 7, z);
    const g = (this.gruppe = new THREE.Group());
    g.userData.dynamisch = true;
    const block = dazu(g, box(b - 0.1, 1.7, t, 0.1), M.stahl, 0, 0.95, 0);
    dazu(g, quader(b - 0.06, 0.34, t + 0.04), M.warn, 0, 0.28, 0);
    dazu(g, box(b - 0.6, 0.2, t - 0.3), M.dunkel, 0, 0.08, 0);
    for (const s of [-1, 1]) dazu(g, zylinder(0.32, 0.32, 5, 16), M.metall, s * b * 0.28, 4, 0);
    S.add(g);
    level.trefferObjekte.push(block);
    level.kameraObjekte.push(block);
    verdichten(g, { block });
    this.box = level.kollisionsBox(x - b / 2, 3.6, z - t / 2, x + b / 2, 6, z + t / 2);
  }

  update(dt, spieler) {
    const f = this.aus ? 0 : (this.level.zeit + this.versatz) % 3.6;
    // offen – Warnung – Schlag – Haltezeit – Anheben
    const ziel = f < 2.2 ? 3.6 : f < 2.32 ? 3.6 - ((f - 2.2) / 0.12) * 3.5 : f < 2.9 ? 0.1 : 0.1 + ((f - 2.9) / 0.7) * 3.5;
    this.offen = f < 1.35;
    const warnt = f > 1.4 && f < 2.9, schlag = this.y > 2 && ziel <= 2 && f < 2.9; // bevor der Block den Spieler wegschieben kann
    this.y = ziel;
    this.gruppe.position.set(this.x, ziel, this.z);
    this.box.min.y = ziel;
    this.box.max.y = ziel + 6;
    this.lampe.emissive.set(warnt ? 0xff2008 : 0xffa040);
    this.lampe.emissiveIntensity = warnt ? 2.4 + Math.sin(f * 26) * 1.6 : 1.2;
    const p = spieler.position, dz = p.z - this.z;
    if (schlag) {
      const nah = p.distanceTo(this.gruppe.position);
      if (nah < 26) {
        spiele('boss_stampfen');
        this.level.spiel.kamera.schuetteln(nah < 10 ? 0.35 : 0.12);
        this.level.spiel.effekte.partikelAusstossen(v1.set(this.x, 0.2, this.z).clone(), 16, { farbe: 0xffb050, tempo: 7, leben: 0.4, groesse: 0.07 });
      }
      if (Math.abs(p.x - this.x) < this.b / 2 && Math.abs(dz) < this.t / 2 + 0.2 && p.y < 2) {
        p.z = this.z + (dz >= 0 ? 1 : -1) * (this.t / 2 + 0.7);
        this.level.spielerVerletzen(spieler, 30, new THREE.Vector3(p.x, p.y, this.z), 5);
      }
    }
  }
}

// ------------------------------------------------------------- Transportwagen
// Pendelt auf einer Spur und hält, wenn ihm jemand im Weg steht
export class Transportwagen {
  constructor(level, x, z0, z1, t) {
    const M = level.M, g = (this.gruppe = new THREE.Group());
    Object.assign(this, { level, x, z0, z1, t, richtung: 1, tempo: 0 });
    g.userData.dynamisch = true;
    dazu(g, box(1.5, 0.5, 2.3, 0.12), M.weiss, 0, 0.55, 0);
    dazu(g, box(1.36, 0.6, 1.3, 0.1), M.kiste, 0, 1.05, -0.25);
    dazu(g, box(1.3, 0.34, 0.6, 0.08), M.dunkel, 0, 0.95, 0.75);
    dazu(g, quader(1.54, 0.12, 2.34), M.gelb, 0, 0.36, 0);
    for (const s of [-1, 1]) {
      for (const z of [-0.75, 0.75]) dazu(g, zylinder(0.27, 0.27, 0.22, 16), M.dunkel, s * 0.72, 0.27, z, 0, 0, Math.PI / 2);
      for (const k of [-1, 1]) dazu(g, quader(0.34, 0.12, 0.06), M.orange, s * 0.48, 0.6, k * 1.16, 0, 0, 0, false);
    }
    verdichten(g, {});
    level.szene.add(g);
    this.box = level.kollisionsBox(x - 0.8, 0, 0, x + 0.8, 1.35, 0);
    this.stellen();
  }

  stellen() {
    const z = this.z0 + (this.z1 - this.z0) * this.t;
    this.gruppe.position.set(this.x, 0, z);
    this.box.min.z = z - 1.2;
    this.box.max.z = z + 1.2;
  }

  update(dt, spieler) {
    const z = this.gruppe.position.z, p = spieler.position, vor = Math.sign(this.z1 - this.z0) * this.richtung;
    const frei = !(Math.abs(p.x - this.x) < 1.5 && (p.z - z) * vor > 0 && (p.z - z) * vor < 4.2 && p.y < 1.6);
    this.tempo += ((frei ? 2.4 : 0) - this.tempo) * Math.min(1, dt * 4);
    this.t += (this.richtung * this.tempo * dt) / Math.abs(this.z1 - this.z0);
    if (this.t > 1 || this.t < 0) {
      this.t = Math.min(1, Math.max(0, this.t));
      this.richtung *= -1;
    }
    this.stellen();
  }
}

// ------------------------------------------------------------- Schutzfeld
// Wabenwand (entlang x) oder, mit radius, eine geschlossene Röhre
export class Schutzfeld {
  constructor(level, x, z, { breite = 10, hoehe = 8, radius = 0, farbe = 0xffa030 } = {}) {
    this.level = level;
    this.staerke = 1;
    this.aus = false;
    this.u = { zeit: STIMMUNG.zeit, farbe: { value: new THREE.Color(farbe) }, form: { value: new THREE.Vector2(radius ? radius * 6.283 : breite, hoehe) }, staerke: { value: 1 } };
    const geo = radius ? new THREE.CylinderGeometry(radius, radius, hoehe, 48, 1, true) : new THREE.PlaneGeometry(breite, hoehe);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform float zeit, staerke; uniform vec3 farbe; uniform vec2 form; varying vec2 vU; ${WASSER_RAUSCHEN}
        float hex(vec2 p){ p *= vec2(1.1547, 1.); p.y += mod(floor(p.x), 2.) * .5; p = abs(fract(p) - .5); return abs(max(p.x * 1.5 + p.y, p.y * 2.) - 1.); }
        void main(){ vec2 p = vU * form;
          float h = 1. - smoothstep(.03, .10, hex(p * .9)), w = n2(p * .35 + vec2(zeit * .5, -zeit * .8));
          float rand = smoothstep(.35, .0, min(p.y, form.y - p.y)), zeile = smoothstep(.12, .0, abs(fract(vU.y - zeit * .16) - .5));
          vec3 c = farbe * (h * (.16 + w * .5) + .035 + rand * .7 + zeile * .10);
          gl_FragColor = vec4(c * staerke * (.88 + .12 * sin(zeit * 31.)), 1.); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    this.mesh.position.set(x, hoehe / 2, z);
    this.mesh.userData.dynamisch = true;
    level.szene.add(this.mesh);
    // Unsichtbarer Stellvertreter hält Schüsse und Blicke auf
    this.sperre = new THREE.Mesh(radius ? new THREE.CylinderGeometry(radius, radius, hoehe, 24) : quader(breite, hoehe, 0.2), level.M.dunkel);
    this.sperre.visible = false;
    this.sperre.position.copy(this.mesh.position);
    this.sperre.userData.dynamisch = true;
    level.szene.add(this.sperre);
    level.trefferObjekte.push(this.sperre);
    this.sperre.userData.ziel = { schaden: () => 'panzer' };
    if (radius) level.kreise.push((this.kollision = { x, z, r: radius, oben: 99, aus: false }));
    else this.kollision = level.kollisionsBox(x - breite / 2, 0, z - 0.2, x + breite / 2, hoehe, z + 0.2);
  }

  abschalten(sofort = false) {
    this.aus = this.kollision.aus = true;
    this.sperre.position.y = -400;
    this.sperre.updateMatrixWorld();
    if (sofort) this.staerke = 0;
    else spiele('schild');
  }

  update(dt) {
    if (this.aus) this.staerke = Math.max(0, this.staerke - dt * 1.4);
    this.u.staerke.value = this.aus ? this.staerke * (0.4 + Math.random() * 0.9) : 1;
    this.mesh.visible = this.staerke > 0;
  }
}

// ------------------------------------------------------------- Umlaufende Laserarme
export class Laserkreisel {
  constructor(level, x, z, innen, aussen, arme = 2, tempo = 0.5) {
    Object.assign(this, { level, x, z, innen, aussen, arme, tempo, w: 0, aus: false, pause: 0 });
    this.gruppe = new THREE.Group();
    this.gruppe.position.set(x, 0.55, z);
    this.gruppe.userData.dynamisch = true;
    level.szene.add(this.gruppe);
    const l = aussen - innen, strahl = (r, farbe, o) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 8, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false }));
    for (let i = 0; i < arme; i++) {
      const g = new THREE.Group();
      g.rotation.y = (i / arme) * Math.PI * 2;
      this.gruppe.add(g);
      for (const m of [strahl(0.14, 0xff3010, 0.4), strahl(0.04, 0xffd0a0, 1)]) {
        m.position.z = innen + l / 2;
        g.add(m);
      }
      dazu(g, box(0.5, 0.5, 0.5), level.M.dunkel, 0, 0, innen);
      dazu(g, new THREE.SphereGeometry(0.16, 12, 8), level.M.orange, 0, 0, innen + 0.26, 0, 0, 0, false);
    }
  }

  update(dt, spieler) {
    this.gruppe.visible = !this.aus;
    if (this.aus) return;
    this.w += dt * this.tempo;
    this.gruppe.rotation.y = this.w;
    this.pause -= dt;
    const p = spieler.position, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz);
    if (this.pause > 0 || d < this.innen || d > this.aussen || p.y > 0.62) return;
    for (let i = 0; i < this.arme; i++) {
      const a = Math.atan2(dx, dz) - this.w - (i / this.arme) * Math.PI * 2;
      if (Math.cos(a) < 0 || Math.abs(Math.sin(a)) * d > 0.42) continue;
      this.pause = 0.9;
      this.level.spielerVerletzen(spieler, 15, new THREE.Vector3(this.x, p.y, this.z), 3);
      spiele('einschlag');
    }
  }
}

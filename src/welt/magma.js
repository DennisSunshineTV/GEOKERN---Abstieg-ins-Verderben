import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Feind } from './feinde.js';
import { BeweglichePlattform } from './wasser.js';
import { platte } from './kristallwaechter.js';
import { flamme } from './hitze.js';
import { dazu } from './requisiten.js';
import { rauschen3, verdichten, weltUV, STIMMUNG } from './grafik.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// Bausteine der Plattformen über dem Magmastrom (Level 10): Felstürme,
// Schildbrücken auf Schienen, Kühlkuppeln, Bruchplatten, das Transportmodul
// und die Magmakriecher, die es angreifen.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.06) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);
const zylinder = (r0, r1, h, n = 24, offen = false) => new THREE.CylinderGeometry(r1, r0, h, n, 1, offen);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const CYAN = 0x4fe6f0;
const v1 = V(0, 0, 0);

// Zerklüfteter Felspfeiler; mit rUnten < rOben auch als Stalaktit
export function felsturm(x, z, rOben, rUnten, yOben, yUnten, kachel = 9) {
  const h = yOben - yUnten, g = new THREE.CylinderGeometry(rOben, rUnten, h, 16, Math.max(3, Math.round(h / 2.6)), false).toNonIndexed(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const wx = p.getX(i) + x, wy = p.getY(i) + (yOben + yUnten) / 2, wz = p.getZ(i) + z, r = Math.hypot(p.getX(i), p.getZ(i));
    const w = r > 0.1 ? Math.atan2(p.getX(i), p.getZ(i)) : 0;
    const n = 1 + (rauschen3(Math.sin(w) * 2 + x, wy * 0.16, Math.cos(w) * 2 + z) * 0.42 + rauschen3(wx * 0.7, wy * 0.5, wz * 0.7) * 0.14);
    p.setXYZ(i, x + p.getX(i) * n, wy, z + p.getZ(i) * n);
  }
  g.computeVertexNormals();
  return weltUV(g, kachel);
}

// Wabenkuppel aus Energie: helle Zellränder, am Horizont dichter
const kuppelStoff = () => new THREE.ShaderMaterial({
  uniforms: { zeit: STIMMUNG.zeit, kraft: { value: 0 } },
  vertexShader: 'varying vec3 vP, vN, vB; void main(){ vP = normalize(position); vec4 w = modelMatrix * vec4(position,1.); vN = normalize(mat3(modelMatrix) * normal); vB = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `uniform float zeit, kraft; varying vec3 vP, vN, vB;
    float rand(vec2 p){ vec2 r = vec2(1.,1.732), h = r*.5, a = mod(p,r)-h, b = mod(p-h,r)-h, g = abs(dot(a,a) < dot(b,b) ? a : b); return .5 - max(dot(g, vec2(.5,.866)), g.x); }
    void main(){
      vec2 q = normalize(vP.xz + 1e-5) * acos(clamp(vP.y,0.,1.)) * 5.2;
      float d = rand(q), linie = smoothstep(.035, .0, d) + smoothstep(.16, .0, d) * .22;
      float f = pow(1. - abs(dot(normalize(vN), normalize(vB))), 2.5), puls = .8 + .2 * sin(zeit*1.6 - vP.y*7.);
      float a = (linie*.3 + f*.3 + .025) * puls * kraft;
      gl_FragColor = vec4(mix(vec3(.45,.75,.85), vec3(.85,.97,1.), linie) * a, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
});

// Kühlstation unter einer Wabenkuppel (Bild 2). Eingeschaltet füllt sie im
// ganzen Kuppelraum den Kühlvorrat auf.
export class Kuehlkuppel {
  constructor(level, x, y, z, r, tank = [0, 0]) {
    const M = level.M, S = level.szene, tx = x + tank[0], tz = z + tank[1];
    Object.assign(this, { level, x, y, z, r, an: false, pegel: 0.12 });
    this.kuppel = new THREE.Mesh(new THREE.SphereGeometry(1, 56, 24, 0, Math.PI * 2, 0, Math.PI / 2), kuppelStoff());
    this.kuppel.scale.set(r, r * 0.82, r);
    this.kuppel.position.set(x, y, z);
    this.kuppel.userData.dynamisch = true;
    this.kuppel.renderOrder = 4;
    S.add(this.kuppel);
    dazu(S, new THREE.TorusGeometry(r, 0.13, 8, 72).rotateX(Math.PI / 2), M.dunkel, x, y + 0.04, z, 0, 0, 0, false);
    // Kühltank
    const g = new THREE.Group();
    g.position.set(tx, y, tz);
    S.add(g);
    dazu(g, zylinder(1.75, 1.55, 0.7, 12), M.dunkel, 0, 0.35, 0);
    dazu(g, zylinder(1.45, 1.4, 0.5, 12), M.weiss, 0, 0.9, 0);
    dazu(g, zylinder(1.4, 1.5, 0.6, 12), M.weiss, 0, 4.1, 0);
    dazu(g, zylinder(1.5, 0.9, 0.6, 12), M.dunkel, 0, 4.65, 0);
    dazu(g, zylinder(0.5, 0.3, 1.4, 12), M.stahl, 0, 5.5, 0);
    dazu(g, zylinder(0.05, 0.03, 2, 6), M.metall, 0, 7, 0);
    for (let i = 0; i < 6; i++) {
      const w = (i / 6) * Math.PI * 2;
      dazu(g, box(0.22, 3.1, 0.3), M.dunkel, Math.sin(w) * 1.3, 2.5, Math.cos(w) * 1.3, 0, w, 0);
      dazu(g, box(0.5, 0.5, 0.3), M.weiss, Math.sin(w) * 1.62, 0.5, Math.cos(w) * 1.62, 0, w, 0);
      dazu(g, quader(0.24, 0.1, 0.1), M.orange, Math.sin(w) * 1.74, 0.62, Math.cos(w) * 1.74, 0, w, 0, false);
    }
    this.stoff = new THREE.MeshStandardMaterial({ color: 0x0c3438, emissive: CYAN, emissiveIntensity: 0.1, roughness: 0.1 });
    dazu(g, zylinder(1.08, 1.08, 2.9, 28), this.stoff, 0, 2.5, 0, 0, 0, 0, false).userData.dynamisch = true;
    level.kreise.push({ x: tx, z: tz, r: 1.75, oben: 99, aus: false });
    const huelle = new THREE.Mesh(zylinder(1.6, 1.6, 5, 10), M.dunkel);
    huelle.visible = false;
    huelle.position.set(tx, y + 2.5, tz);
    S.add(huelle);
    level.trefferObjekte.push(huelle);
    level.kameraObjekte.push(huelle);
    this.licht = level.licht(tx, y + 4, tz + 2.6, 4, r * 2.2, 0x6fe8f4);
    this.tank = V(tx, y + 2.5, tz);
  }

  einschalten(sofort = false) {
    this.an = true;
    if (sofort) {
      this.pegel = 1;
      return;
    }
    spiele('generator');
    const fx = this.level.spiel.effekte;
    fx.partikelAusstossen(this.tank.clone(), 90, { farbe: 0x8af4ff, tempo: 9, leben: 1, groesse: 0.14, schwerkraft: 0 });
    fx.blitz(this.tank.clone(), CYAN, 40, 0.6, 20);
  }

  drin(p) {
    return Math.hypot(p.x - this.x, p.z - this.z) < this.r && p.y > this.y - 0.5 && p.y < this.y + 6;
  }

  update(dt, spieler) {
    const p = spieler.position, soll = this.an ? 1 : 0.14 + (Math.sin(this.level.zeit * 13) > 0.9 ? 0.12 : 0);
    this.pegel += (soll - this.pegel) * Math.min(1, dt * 1.6);
    this.kuppel.material.uniforms.kraft.value = this.pegel;
    this.stoff.emissiveIntensity = 0.08 + this.pegel * (1.15 + Math.sin(this.level.zeit * 2) * 0.12);
    this.licht.intensity = this.licht.userData.staerke = this.pegel * 46;
    if (this.an && this.level.kuehlung !== null && this.drin(p)) this.level.kuehlung = Math.min(1, this.level.kuehlung + dt * 0.5);
  }
}

// Schwere Brückenplattform auf Schienen (Bild 2). Sie fährt los, sobald der
// Spieler daraufsteht, und kommt von selbst herüber, wenn er drüben wartet.
// Während der Fahrt schützt der Hitzeschild immer nur eine Hälfte.
export class Schildbruecke {
  // achse: 'z' fährt von a nach b entlang z (quer = x), 'x' umgekehrt
  constructor(level, achse, quer, a, b, { laenge = 8, breite = 7, tempo = 4.2 } = {}) {
    const M = level.M, S = level.szene, laengs = achse === 'z';
    Object.assign(this, { level, laengs, quer, a, b, breite, laenge, tempo, f: 0, ziel: 0, warten: 0, t: 0, seite: 1, faehrt: false, pause: 0, fahrzeit: Math.abs(b - a) / tempo, aus: false });
    const o = (s) => (laengs ? [quer, 0, s] : [s, 0, quer]);
    this.platte = new BeweglichePlattform(level, ...o(a), laengs ? breite : laenge, laengs ? laenge : breite, 0.6);
    const G = this.platte.gruppe, g = new THREE.Group();
    g.rotation.y = laengs ? 0 : Math.PI / 2; // innen gilt: x quer, z längs
    G.add(g);
    const deck = dazu(g, weltUV(box(breite, 0.5, laenge, 0.12), 4), M.deck, 0, -0.25, 0);
    this.platte.pruefen(deck);
    dazu(g, box(breite - 1.4, 0.8, laenge - 0.8, 0.2), M.dunkel, 0, -0.85, 0);
    for (const s of [-1, 1]) {
      dazu(g, weltUV(quader(breite / 2 - 0.5, 0.03, laenge - 1), 1.7), M.gitter, s * (breite / 4), 0.012, 0, 0, 0, 0, false);
      dazu(g, box(0.5, 0.5, laenge + 0.1, 0.12), M.weiss, s * (breite / 2 + 0.05), -0.2, 0);
      for (const k of [-1, 1]) {
        dazu(g, box(0.6, 0.75, 1.9, 0.12), M.weiss, s * (breite / 2 - 0.08), 0.32, k * (laenge / 2 - 1.05));
        dazu(g, quader(0.14, 0.24, 1.3), M.orange, s * (breite / 2 + 0.2), 0.36, k * (laenge / 2 - 1.05), 0, 0, 0, false);
        dazu(g, box(0.9, 0.9, 1.7, 0.2), M.dunkel, s * 2.3, -1.2, k * (laenge / 2 - 1.3));
        for (const q of [-0.45, 0.45]) dazu(g, zylinder(0.36, 0.36, 0.34, 16), M.metall, s * 2.85, -1.4, k * (laenge / 2 - 1.3) + q, 0, 0, Math.PI / 2);
      }
      dazu(g, zylinder(0.06, 0.06, laenge - 3.6, 8), M.gelb, s * (breite / 2 - 0.08), 1, 0, Math.PI / 2, 0, 0, false);
      for (const k of [-1, 0, 1]) dazu(g, quader(0.1, 1, 0.1), M.gelb, s * (breite / 2 - 0.08), 0.5, k * (laenge / 2 - 1.9), 0, 0, 0, false);
      dazu(g, quader(breite * 0.55, 0.16, 0.1), M.orange, 0, -0.26, s * (laenge / 2 + 0.02), 0, 0, 0, false);
      dazu(g, weltUV(quader(breite - 1.4, 0.02, 0.5), 2), M.warn, 0, 0.03, s * (laenge / 2 - 0.4), 0, 0, 0, false);
      // Geländerkästen
      const [h, l] = [breite / 2, laenge / 2];
      if (laengs) this.platte.kasten(s * h - 0.25, 0, -l, s * h + 0.25, 1.1, l);
      else this.platte.kasten(-l, 0, s * h - 0.25, l, 1.1, s * h + 0.25);
    }
    // Schildhälften: Bodenfelder, Schirmwand und Flammen durch den Rost
    this.felder = [-1, 1].map((s) => {
      const stoff = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const feld = dazu(g, new THREE.PlaneGeometry(breite / 2 - 0.35, laenge - 0.6).rotateX(-Math.PI / 2), stoff, s * (breite / 4), 0.05, 0, 0, 0, 0, false);
      const bogen = dazu(g, new THREE.CylinderGeometry(breite / 2 - 0.4, breite / 2 - 0.4, laenge - 0.8, 20, 1, true, s > 0 ? 0 : -Math.PI / 2, Math.PI / 2).rotateX(-Math.PI / 2), stoff.clone(), 0, 0.05, 0, 0, 0, 0, false);
      const flammen = [-1, 0, 1].map((k) => {
        const f = flamme();
        f.position.set(s * (breite / 4 + 0.1), -0.1, k * (laenge / 3.3));
        f.rotation.x = -Math.PI / 2;
        f.scale.set(0.95, 0.95, 2.6);
        g.add(f);
        return f;
      });
      return { s, stoff, bogen, flammen, brennt: 0 };
    });
    this.licht = level.licht(...o(a), 0, 13, 0xff7a30);
    // Schienen auf Pfeilern
    const von = Math.max(a, b) + laenge / 2, bis = Math.min(a, b) - laenge / 2, l = von - bis, m = (von + bis) / 2;
    const setz = (geo, mat, q, y, s) => dazu(S, laengs ? geo : geo.rotateY(Math.PI / 2), mat, laengs ? quer + q : s, y, laengs ? s : quer - q);
    for (const s of [-1, 1]) {
      setz(box(0.7, 0.5, l, 0.08), M.stahl, s * 2.3, -2, m);
      setz(quader(0.24, 0.2, l), M.metall, s * 2.85, -1.8, m);
      setz(quader(0.1, 0.14, l * 0.96), M.orange, s * 2.68, -2.05, m);
    }
    for (let k = bis + 1; k < von; k += 2.6) setz(quader(4.4, 0.24, 0.4), M.dunkel, 0, -2.1, k);
    for (let i = 0, n = Math.max(1, Math.round(l / 17)); i < n; i++) level.pfeiler?.(...(laengs ? [quer, von - ((i + 0.5) * l) / n] : [von - ((i + 0.5) * l) / n, quer]), -2.3);
  }

  // Seitliche Lage des Spielers auf der Platte (Vorzeichen = Hälfte)
  lage(p) {
    return this.laengs ? p.x - this.quer : -(p.z - this.quer);
  }

  drauf(p) {
    return this.platte.drauf(p, 1.6);
  }

  get gefaehrlich() {
    return this.faehrt && this.t > 0.9 && this.t < 4.1; // Pause rund um den Wechsel
  }

  update(dt, spieler) {
    const p = spieler.position, L = this.level, drauf = this.drauf(p);
    this.pause -= dt;
    if (!this.faehrt) {
      const s = this.laengs ? p.z : p.x, drueben = Math.abs(s - (this.f ? this.a : this.b)) < Math.abs(s - (this.f ? this.b : this.a));
      this.warten = drauf || (drueben && !drauf) ? this.warten + dt : 0;
      if (this.warten > (drauf ? 1.3 : 2) && !this.aus) {
        Object.assign(this, { faehrt: true, ziel: this.f ? 0 : 1, warten: 0, t: 0 });
        this.seite = drauf ? Math.sign(this.lage(p)) || 1 : 1; // beginnt immer auf der Seite des Spielers
        spiele('kran');
        if (drauf) L.brueckeFaehrt?.(this);
      }
    } else {
      const vor = this.t;
      this.t += dt;
      this.f = klemme(this.f + ((this.ziel ? 1 : -1) * dt) / this.fahrzeit, 0, 1);
      if (this.t >= 4.6) {
        this.t = 0;
        this.seite *= -1;
      } else if (this.t > 3.4 && vor <= 3.4 && drauf) spiele('warnung');
      if (this.f === this.ziel) {
        this.faehrt = false;
        spiele('tor');
      }
    }
    const e = this.f * this.f * (3 - 2 * this.f), s = this.a + (this.b - this.a) * e;
    this.platte.bewegen(this.laengs ? this.quer : s, Math.sin(L.zeit * 1.7) * 0.015, this.laengs ? s : this.quer, spieler);
    const warnt = this.faehrt && this.t > 3.4;
    for (const q of this.felder) {
      const sicher = this.faehrt && q.s === this.seite, heiss = this.gefaehrlich && !sicher;
      q.brennt += ((heiss ? 1 : 0) - q.brennt) * Math.min(1, dt * 9);
      const blink = warnt && sicher && Math.sin(this.t * 26) > 0;
      q.stoff.color.set(heiss || blink ? 0xff6a20 : CYAN);
      q.bogen.material.color.copy(q.stoff.color);
      q.stoff.opacity += ((sicher ? 0.34 : heiss ? 0.4 : 0.1) - q.stoff.opacity) * Math.min(1, dt * 8);
      q.bogen.material.opacity += ((sicher ? 0.13 : 0) - q.bogen.material.opacity) * Math.min(1, dt * 8);
      for (const f of q.flammen) {
        f.visible = q.brennt > 0.02;
        f.stoff.uniforms.kraft.value = q.brennt * 0.95;
      }
    }
    const o = this.platte.ort;
    this.licht.position.set(o.x, 1.6, o.z);
    this.licht.intensity = this.licht.userData.staerke = this.faehrt ? 16 : 3;
    if (drauf && this.gefaehrlich && this.lage(p) * this.seite < -0.35 && p.y < 1.1 && this.pause <= 0) {
      this.pause = 0.5;
      L.spielerVerletzen(spieler, 10, V(p.x, p.y - 1, p.z));
    }
  }
}

// Bodenplatte über dem Magma; instabile brechen kurz nach dem Betreten weg
export class Bruchplatte {
  constructor(level, x, z, b, instabil, saat = 0) {
    const M = level.M;
    Object.assign(this, { level, instabil, t: -1, weg: 0 });
    this.platte = new BeweglichePlattform(level, x, 0, z, b, b, 0.45);
    const g = this.platte.gruppe, deck = dazu(g, weltUV(box(b - 0.1, 0.42, b - 0.1, 0.1), 3.4, x, 0, z), instabil ? M.rost : M.deck, 0, -0.21, 0);
    this.platte.pruefen(deck);
    deck.userData.pruefung = true; // vom Verdichten ausnehmen
    dazu(g, box(b - 1, 0.5, b - 1, 0.12), M.dunkel, 0, -0.6, 0);
    if (instabil) {
      this.stoff = new THREE.MeshStandardMaterial({ color: 0x401408, emissive: 0xff5a18, emissiveIntensity: 1 });
      const rnd = (i) => Math.sin(saat * 12.9 + i * 78.2) * 0.5;
      // Glühende Risse von der Mitte nach außen
      for (let i = 0; i < 5; i++) {
        let w = (i / 5) * Math.PI * 2 + rnd(i), px = rnd(i + 9) * 0.5, pz = rnd(i + 19) * 0.5;
        for (let k = 0; k < 3; k++) {
          const l = 0.55 + Math.abs(rnd(i * 3 + k)) * 0.4;
          dazu(g, quader(0.09 - k * 0.02, 0.02, l), this.stoff, px + (Math.sin(w) * l) / 2, 0.008, pz + (Math.cos(w) * l) / 2, 0, w, 0, false);
          px += Math.sin(w) * l;
          pz += Math.cos(w) * l;
          w += rnd(i * 7 + k * 3) * 1.6;
        }
      }
      g.rotation.set(rnd(1) * 0.05, 0, rnd(2) * 0.05);
    } else {
      dazu(g, weltUV(quader(b - 1, 0.03, b - 1), 1.7), M.gitter, 0, 0.012, 0, 0, 0, 0, false);
      for (const s of [-1, 1]) dazu(g, quader(b * 0.4, 0.12, 0.08), M.orange, 0, -0.2, s * (b / 2 - 0.02), 0, 0, 0, false);
    }
    verdichten(g, this);
  }

  update(dt, spieler) {
    if (!this.instabil) return;
    const P = this.platte, p = spieler.position, r = P.ruhe;
    if (this.t < 0) {
      if (P.drauf(p, 0.2) && spieler.amBoden) {
        this.t = 0;
        spiele('warnung');
      }
      this.stoff.emissiveIntensity = 0.9 + Math.sin(this.level.zeit * 2 + r.x) * 0.3;
      return;
    }
    this.t += dt;
    const t = this.t, fx = this.level.spiel.effekte;
    this.stoff.emissiveIntensity = t < 8 ? 3 + Math.sin(t * 40) * 1.5 : 1;
    // 0,85 s Nachgeben, dann Sturz; nach 8 s fährt eine Ersatzplatte hoch
    const y = t < 0.85 ? Math.sin(t * 60) * 0.03 - t * 0.12 : t < 3 ? -0.1 - (t - 0.85) ** 2 * 9 : t < 8 ? -30 : Math.min(0, -8 + (t - 8) * 5);
    if (t >= 0.85 && t - dt < 0.85) {
      spiele('explosion');
      fx.partikelAusstossen(P.ort.clone(), 30, { farbe: 0xff8a3a, tempo: 5, leben: 0.8, groesse: 0.14 });
    }
    P.bewegen(r.x, y, r.z, spieler);
    if (t > 9.6) this.t = -1;
  }
}

// Gepanzerter Kühlmitteltank auf Schienen. Wird beladen, dann fährt er den
// Weg (Liste von [x, z]) entlang bis zur letzten Kühlstation.
export class Transportmodul {
  constructor(level, weg) {
    const M = level.M;
    Object.assign(this, { level, weg, leben: 100, ladung: 0, strecke: 0, faehrt: false, da: false });
    this.oben = 2.7;
    this.platte = new BeweglichePlattform(level, weg[0][0], this.oben, weg[0][1], 5, 3, this.oben);
    const G = this.platte.gruppe, g = (this.koerper = new THREE.Group());
    g.position.y = -this.oben;
    G.add(g);
    const huelle = dazu(g, box(4.8, 0.7, 2.9, 0.2), M.weiss, 0, 0.75, 0);
    this.platte.pruefen(huelle);
    const tank = dazu(g, zylinder(0.95, 0.95, 3.7, 24).rotateZ(Math.PI / 2), M.folie, 0, 1.75, 0);
    this.platte.pruefen(tank);
    huelle.userData.pruefung = tank.userData.pruefung = true; // vom Verdichten ausnehmen
    this.fuellung = new THREE.MeshStandardMaterial({ color: 0x0c3438, emissive: CYAN, emissiveIntensity: 0.2 });
    for (const x of [-1.1, 0, 1.1]) dazu(g, zylinder(0.98, 0.98, 0.3, 24).rotateZ(Math.PI / 2), this.fuellung, x, 1.75, 0, 0, 0, 0, false);
    for (const s of [-1, 1]) {
      dazu(g, box(0.7, 2, 2.5, 0.3), M.weiss, s * 2.05, 1.7, 0);
      dazu(g, quader(0.1, 0.9, 1.2), M.orange, s * 2.42, 1.7, 0, 0, 0, 0, false);
      dazu(g, box(4.4, 0.3, 0.4, 0.08), M.dunkel, 0, 2.35, s * 0.85);
      dazu(g, box(4.9, 0.3, 0.3, 0.08), M.gelb, 0, 0.5, s * 1.4);
      for (const x of [-1.5, 1.5]) dazu(g, zylinder(0.38, 0.38, 0.4, 18).rotateX(Math.PI / 2), M.dunkel, x, 0.38, s * 1.1);
    }
    verdichten(g, this);
    this.licht = level.licht(weg[0][0], 3.6, weg[0][1], 6, 12, 0x6fe8f4);
    this.laengen = weg.slice(1).map((q, i) => Math.hypot(q[0] - weg[i][0], q[1] - weg[i][1]));
    this.gesamt = this.laengen.reduce((a, b) => a + b, 0);
  }

  treffer(menge) {
    const war = this.leben;
    this.leben = Math.max(0, this.leben - menge);
    if (war > 50 && this.leben <= 50) this.level.modulWarnung?.();
    if (war > 0 && this.leben <= 0) this.level.modulVerloren?.();
  }

  // Auf der Strecke stehen: 0 = Start, gesamt = Ziel
  setzen(s, spieler) {
    let i = 0;
    this.strecke = klemme(s, 0, this.gesamt);
    let rest = this.strecke;
    while (i < this.laengen.length - 1 && rest > this.laengen[i]) rest -= this.laengen[i++];
    const [a, b] = [this.weg[i], this.weg[i + 1]], f = rest / this.laengen[i];
    this.platte.bewegen(a[0] + (b[0] - a[0]) * f, this.oben, a[1] + (b[1] - a[1]) * f, spieler);
    const w = Math.atan2(b[0] - a[0], b[1] - a[1]) - Math.PI / 2;
    this.koerper.rotation.y += (w - this.koerper.rotation.y) * 0.1;
    if (this.strecke === this.gesamt) this.koerper.rotation.y = w;
  }

  update(dt, spieler) {
    this.fuellung.emissiveIntensity = 0.12 + this.ladung * 1.1;
    const o = this.platte.ort;
    this.licht.position.set(o.x, 3.6, o.z);
    if (!this.faehrt || this.da) return;
    this.setzen(this.strecke + dt * 6, spieler);
    if (this.strecke >= this.gesamt) {
      this.da = true;
      this.level.modulDa?.();
    }
  }
}

// ---------------------------------------------------------------------------
// MAGMAKRIECHER – kleine hitzefeste Sabotagemaschine. Klettert über den
// Plattformrand und brennt sich durch das Transportmodul; wer ihr zu nahe
// kommt oder kein Modul bewacht, wird selbst angesprungen.
// ---------------------------------------------------------------------------
let K = null;
const stoffe = () => (K ||= {
  schale: new THREE.MeshStandardMaterial({ color: 0x9a938a, roughness: 0.42, metalness: 0.5 }),
  dunkel: new THREE.MeshStandardMaterial({ color: 0x24201d, roughness: 0.45, metalness: 0.75 }),
  glut: new THREE.MeshStandardMaterial({ color: 0x401408, emissive: 0xff7a1c, emissiveIntensity: 1.8 }),
});

export class Magmakriecher extends Feind {
  constructor(level, ort) {
    super(level, V(ort.x, ort.y - 3, ort.z), { leben: 52, radius: 0.75 });
    const m = stoffe(), g = this.gruppe;
    this.ebene = ort.y;
    this.augeMat.color.set(0xff8a30);
    this.augeMat.emissive.set(0xff6a1c);
    const rumpf = dazu(g, platte(1.05, 0.5, 1.5, 611), m.schale, 0, 0.62, 0), kopf = dazu(g, platte(0.6, 0.36, 0.6, 613), m.dunkel, 0, 0.55, 0.9);
    dazu(g, quader(0.4, 0.07, 0.06), this.augeMat, 0, 0.6, 1.2, 0, 0, 0, false);
    const sack = dazu(g, new THREE.SphereGeometry(0.36, 14, 10).scale(1, 0.7, 1.35), m.glut, 0, 0.88, -0.25);
    for (const z of [-0.6, -0.25, 0.1]) dazu(g, new THREE.TorusGeometry(0.38, 0.05, 6, 14, Math.PI), m.dunkel, 0, 0.82, z);
    this.beine = [];
    for (const s of [-1, 1]) for (const z of [-0.5, 0.05, 0.6]) {
      const b = new THREE.Group();
      b.position.set(s * 0.45, 0.6, z);
      dazu(b, box(0.6, 0.12, 0.14, 0.03), m.schale, s * 0.32, 0.12, 0, 0, 0, s * 0.4);
      dazu(b, new THREE.ConeGeometry(0.08, 0.85, 6), m.dunkel, s * 0.72, -0.2, 0, Math.PI, 0, s * 0.25);
      b.userData.s = s;
      g.add(b);
      this.beine.push(b);
    }
    this.trefferMeshes.push(rumpf, kopf, sack);
    this.gier = Math.atan2(-ort.x, 0);
    this.klettern = 0.9;
    this.biss = 0.8;
    this.schraeg = Math.random() - 0.5;
  }

  mittelpunkt(ziel) {
    return this.gruppe.localToWorld(ziel.set(0, 0.7, 0));
  }

  update(dt, spieler, level) {
    this.zeit += dt;
    this.blinken(dt);
    const p = this.gruppe.position, sp = spieler.position, modul = level.phase === 'verteidigen' ? level.modul : null;
    if (this.klettern > 0) {
      this.klettern -= dt;
      p.y = this.ebene - Math.max(0, this.klettern) * 3.4;
      if (this.klettern <= 0) level.spiel.effekte.partikelAusstossen(p.clone(), 14, { farbe: 0xff8a3a, tempo: 4, leben: 0.5, groesse: 0.1 });
      return;
    }
    const nah = Math.hypot(sp.x - p.x, sp.z - p.z), jagt = !spieler.tot && (!modul || nah < 3.6);
    if (!modul && spieler.tot) return;
    const z = jagt ? sp : modul.platte.ort, dx = z.x - p.x, dz = z.z - p.z, d = Math.hypot(dx, dz) || 1;
    // Abstand zur Außenhaut des Moduls, nicht zur Mitte
    const rand = jagt ? d : Math.hypot(Math.max(0, Math.abs(dx) - 2.5), Math.max(0, Math.abs(dz) - 1.5));
    const soll = Math.atan2(dx, dz) + (rand > 5 ? this.schraeg : 0), dreh = Math.atan2(Math.sin(soll - this.gier), Math.cos(soll - this.gier));
    this.gier += klemme(dreh, -6 * dt, 6 * dt);
    const halt = rand < (jagt ? 1.3 : 1.1);
    this.biss -= dt;
    if (!halt) {
      const v = 4.3 * dt, n = v1.set(p.x + Math.sin(this.gier) * v, p.y, p.z + Math.cos(this.gier) * v);
      // Artgenossen nicht durchdringen
      for (const f of level.feinde) if (f !== this && f.klettern !== undefined && !f.zerstoert) {
        const ax = n.x - f.gruppe.position.x, az = n.z - f.gruppe.position.z, q = Math.hypot(ax, az);
        if (q < 1.3 && q > 0.01) n.addScaledVector(V(ax / q, 0, az / q), (1.3 - q) * 0.5);
      }
      level.kollidieren(n, 0.6, 1);
      const h = level.bodenHoehe(n.x, n.z, p.y);
      if (Math.abs(h - p.y) < 0.6) p.set(n.x, h, n.z);
    } else if (!jagt) {
      modul.treffer(dt * 2.1);
      if (Math.random() < dt * 14) level.spiel.effekte.partikelAusstossen(this.gruppe.localToWorld(V(0, 0.7, 1.3)), 4, { farbe: 0xffc060, tempo: 5, leben: 0.4, groesse: 0.08 });
    } else if (this.biss <= 0 && nah < 1.7 && Math.abs(sp.y - p.y) < 1.2) {
      this.biss = 1.2;
      spiele('schritt');
      level.spielerVerletzen(spieler, 9, p.clone(), 2);
    }
    this.gruppe.rotation.y = this.gier;
    this.gruppe.rotation.x = halt ? Math.sin(this.zeit * 18) * 0.06 : 0;
    this.beine.forEach((b, i) => {
      const w = this.zeit * (halt ? 4 : 17) + (i % 2) * Math.PI;
      b.rotation.y = Math.sin(w) * 0.4;
      b.rotation.z = Math.max(0, Math.cos(w)) * 0.3 * b.userData.s;
    });
  }
}

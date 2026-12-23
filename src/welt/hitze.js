import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spiele } from '../kern/audio.js';
import { STIMMUNG } from './grafik.js';
import { NEBEL, WASSER_RAUSCHEN } from './kristalle.js';
import { dazu } from './requisiten.js';

// ---------------------------------------------------------------------------
// Hitzetechnik für Kapitel III: Lavaflächen und -rinnen, Dampf, Flammenstöße
// aus geborstenen Leitungen, wandernde Hitzewellen und Kühlstationen.
// Erwartet in level.M die Materialien weiss, dunkel, metall, warn und tuerkis.
// ---------------------------------------------------------------------------

const box = (b, h, t, r = 0.06) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 3, h / 3, t / 3));
const zylinder = (r0, r1, h, n = 24, offen = false) => new THREE.CylinderGeometry(r1, r0, h, n, 1, offen);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const GLUT = 0xff5a18;

const KOPF = `uniform float zeit, nebelDichte; uniform vec3 nebelFarbe; varying vec2 vU; varying vec3 vW; ${WASSER_RAUSCHEN}
  float fbm(vec2 p){ return n2(p)*.5 + n2(p*2.1+3.)*.28 + n2(p*4.3+7.)*.15 + n2(p*8.7)*.07; }
  vec3 glut(float g){ return mix(vec3(.035,.010,.006), vec3(1.05,.17,.018), smoothstep(.12,.55,g)) + vec3(.75,.55,.13) * smoothstep(.55,1.,g); }
  vec3 dunst(vec3 c){ float d = length(cameraPosition - vW); return mix(nebelFarbe, c, exp(-nebelDichte*nebelDichte*d*d*.7)); }`;
const VERTEX = 'varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vW = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.); }';
const ENDE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const shader = (fragment, mehr = {}) => {
  const { uniforms = {}, ...rest } = mehr;
  return new THREE.ShaderMaterial({ uniforms: { zeit: STIMMUNG.zeit, ...NEBEL, ...uniforms }, vertexShader: VERTEX, fragmentShader: KOPF + fragment, ...rest });
};

// Lavasee: treibende Krustenschollen über heller Glut
export function lavaFlaeche(geo, x, y, z, { tempo = 1, helligkeit = 1 } = {}) {
  const m = new THREE.Mesh(geo, shader(`uniform float tempo, hell; void main(){
      vec2 p = vW.xz * .16 + vec2(zeit*.012, zeit*.03) * tempo;
      vec2 q = p + vec2(fbm(p*1.3 + zeit*.02), fbm(p*1.3 + 9.)) * 1.4;
      float a = abs(fbm(q*1.6) - .5) * 2., b = abs(fbm(q*3.7 + 4.) - .5) * 2.;
      float riss = smoothstep(.20, .0, a) + smoothstep(.13, .0, b) * .55;
      float warm = smoothstep(.50, .68, fbm(p*.55 + 2.)) * .65;
      float g = clamp(riss * .85 + warm + .10 + sin(zeit*.8 + fbm(p)*9.) * .05, 0., 1.);
      gl_FragColor = vec4(dunst(glut(g) * hell), 1.); ${ENDE} }`, { uniforms: { tempo: { value: tempo }, hell: { value: helligkeit } } }));
  m.position.set(x, y, z);
  m.userData.dynamisch = true;
  return m;
}

// Lavarinne auf einer Felsfläche: Strahlen von der Achse aus finden die Wand
export function lavaRinne(fels, achse, winkel, yOben, yUnten, breite, schlenker = 0.05, abstand = 0.3) {
  const nx = 5, ny = Math.max(8, Math.round((yOben - yUnten) / 1.1)), p = [], uv = [], index = [], ray = new THREE.Raycaster();
  // Nur die Felsflächen in Blickrichtung prüfen – sonst dauert der Aufbau zu lange
  const g0 = fels.geometry, pos = g0.attributes.position, nah = [], ecke = (i) => (g0.index ? g0.index.getX(i) : i);
  for (let i = 0; i < (g0.index || pos).count; i += 3) {
    const a = ecke(i), d = Math.atan2(pos.getX(a) - achse[0], pos.getZ(a) - achse[1]) - winkel;
    if (Math.cos(d) > 0.86) nah.push(a, ecke(i + 1), ecke(i + 2));
  }
  const teil = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', pos).setIndex(nah), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  let letzter = 20;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const y = yOben + ((yUnten - yOben) * j) / ny, o = V(achse[0], y, achse[1]);
    const w = winkel + Math.sin(j * 0.7 + winkel * 9) * schlenker + Math.sin(j * 0.23) * schlenker * 1.6, r = V(Math.sin(w), 0, Math.cos(w)), q = V(r.z, 0, -r.x);
    o.addScaledVector(q, (i / nx - 0.5) * breite * (0.75 + (j / ny) * 0.5));
    ray.set(o, r);
    const t = ray.intersectObject(teil, false)[0];
    if (t) letzter = t.distance;
    const e = o.addScaledVector(r, letzter - abstand);
    p.push(e.x, e.y, e.z);
    uv.push(i / nx, (j / ny) * (yOben - yUnten));
    if (i < nx && j < ny) {
      const k = j * (nx + 1) + i;
      index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
    }
  }
  teil.material.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const m = new THREE.Mesh(g, shader(`void main(){
      vec2 p = vec2(vU.x*2.6, vU.y*.42 - zeit*.34);
      float s = fbm(p*1.4) , rand = min(vU.x, 1.-vU.x) + (fbm(vec2(vU.x*3., vU.y*.6))-.5)*.34;
      if (rand < .10) discard;
      float g = smoothstep(.08,.40,rand) * clamp(s*1.9 - .28, .12, 1.);
      gl_FragColor = vec4(dunst(glut(g)), 1.); ${ENDE} }`, { side: THREE.DoubleSide }));
  m.userData.dynamisch = true;
  m.frustumCulled = false;
  return m;
}

// Aufsteigender Dampf aus vielen Quellen – ein einziger Zeichenaufruf
export class Dampf {
  // quellen: [x, y, z, radius, hoehe, deckkraft?]
  constructor(szene, quellen, farbe = 0xb08a7c, jeQuelle = 9) {
    const n = quellen.length * jeQuelle, pos = [], art = [];
    for (let i = 0; i < n; i++) {
      const q = quellen[Math.floor(i / jeQuelle)];
      pos.push(q[0], q[1], q[2]);
      art.push(q[3], q[4], (i % jeQuelle) / jeQuelle + Math.random() * 0.08, q[5] ?? 0.13);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('art', new THREE.Float32BufferAttribute(art, 4));
    this.punkte = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { zeit: STIMMUNG.zeit, farbe: { value: new THREE.Color(farbe) } },
      vertexShader: `attribute vec4 art; uniform float zeit; varying float vA; varying float vS;
        void main(){ float t = fract(zeit*.16 + art.z), s = art.z*40.; vS = s + zeit*.1;
          vec3 p = position + vec3(sin(s)*art.x*(.3+t), t*art.y, cos(s*1.7)*art.x*(.3+t));
          vec4 mv = viewMatrix * vec4(p,1.); float d = -mv.z;
          vA = art.w * smoothstep(0.,.18,t) * (1.-t) * smoothstep(1.2,5.,d);
          gl_Position = projectionMatrix * mv; gl_PointSize = min(900., art.x*(1.1+t*2.2) * projectionMatrix[1][1] * 520. / max(d,.5)); }`,
      fragmentShader: `uniform vec3 farbe; varying float vA; varying float vS; ${WASSER_RAUSCHEN}
        void main(){ vec2 q = gl_PointCoord - .5; float r = length(q)*2.; float w = n2(q*5.+vS)*.6 + n2(q*11.+vS*1.7)*.4;
          float a = vA * smoothstep(1.,.15,r + (w-.5)*.5); if (a < .003) discard; gl_FragColor = vec4(farbe, a); ${ENDE} }`,
      transparent: true, depthWrite: false,
    }));
    this.punkte.frustumCulled = false;
    this.punkte.renderOrder = 3;
    szene.add(this.punkte);
  }
}

const flammenStoff = (staerke) => shader(`uniform float kraft; void main(){
    float n = fbm(vec2(vU.x*7., vU.y*3.4 - zeit*4.2)), k = smoothstep(.22, .75, n + (1.-vU.y)*.36);
    float a = k * (1. - vU.y*.75) * kraft; gl_FragColor = vec4(mix(vec3(1.,.16,.02), vec3(1.,.72,.26), k*(1.-vU.y)) * a, 1.); ${ENDE} }`,
{ uniforms: { kraft: { value: staerke } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });

// Flamme entlang +z des Objekts (Länge 1, vorn breiter)
export function flamme(staerke = 0) {
  const g = new THREE.Group();
  g.userData.dynamisch = true;
  const stoff = flammenStoff(staerke);
  for (const r of [0.55, 1]) {
    const geo = new THREE.CylinderGeometry(r, r * 0.22, 1, 18, 10, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    g.add(new THREE.Mesh(geo, stoff));
  }
  g.stoff = stoff;
  return g;
}

// Flammenstoß aus einer geborstenen Leitung: Ruhe – Warnung – Stoß.
// seite: 1 bläst nach +x, −1 nach −x, 0 senkrecht nach oben (runde Fläche)
export class Hitzestoss {
  constructor(level, x, y, z, { seite = 1, laenge = 9, takt = 4, versatz = 0, radius = 1.05 } = {}) {
    Object.assign(this, { level, x, y, z, seite, laenge, takt, versatz, radius, aus: false, pause: 0, brennt: 0 });
    const M = level.M, S = level.szene;
    this.duese = new THREE.MeshStandardMaterial({ color: 0x2a1008, emissive: GLUT, emissiveIntensity: 0.3 });
    if (seite) {
      dazu(S, box(0.5, 1.7, 1.7, 0.2), M.dunkel, x - seite * 0.2, y, z);
      dazu(S, new THREE.TorusGeometry(0.62, 0.17, 10, 24).rotateY(Math.PI / 2), M.stahl, x + seite * 0.08, y, z);
      const d = dazu(S, zylinder(0.5, 0.5, 0.1, 24), this.duese, x + seite * 0.08, y, z, 0, 0, Math.PI / 2, false);
      d.userData.dynamisch = true;
    }
    this.flamme = flamme();
    this.flamme.position.set(x, y, z);
    this.flamme.rotation.set(seite ? 0 : -Math.PI / 2, (seite * Math.PI) / 2, 0);
    this.flamme.scale.set(radius, radius, laenge);
    S.add(this.flamme);
    this.licht = level.licht(x + seite * laenge * 0.4, y + 0.4, z, 0, 14, 0xff7a30);
  }

  // Restzeit bis zum nächsten Stoß (0 = brennt oder warnt)
  get ruhe() {
    return Math.max(0, this.takt - 2.1 - ((this.level.zeit + this.versatz) % this.takt));
  }

  update(dt, spieler) {
    const f = (this.level.zeit + this.versatz) % this.takt, warn = f > this.takt - 2.1, stoss = !this.aus && f > this.takt - 1.2;
    const p = spieler.position, nah = Math.abs(p.z - this.z) < 26 && Math.abs(p.x - this.x) < 40;
    this.brennt += ((stoss ? 1 : 0) - this.brennt) * Math.min(1, dt * 11);
    this.flamme.visible = this.brennt > 0.02;
    this.flamme.stoff.uniforms.kraft.value = this.brennt * 1.15;
    this.licht.intensity = this.licht.userData.staerke = this.brennt * 34;
    this.duese.emissiveIntensity = this.aus ? 0.05 : stoss ? 3 : warn ? 1.6 + Math.sin(this.level.zeit * 30) : 0.35;
    const mund = V(this.x + this.seite * 0.3, this.y, this.z);
    if (warn && !stoss && !this.aus && nah && Math.random() < dt * 24) this.level.spiel.effekte.partikelAusstossen(mund, 3, { farbe: 0xffa050, tempo: 4, leben: 0.4, groesse: 0.07 });
    if (stoss && !this.war && nah) spiele('bohrer');
    this.war = stoss;
    this.pause -= dt;
    if (this.brennt < 0.5 || this.pause > 0) return;
    const dx = p.x - this.x, dz = p.z - this.z;
    const drin = this.seite ? dx * this.seite > -0.5 && dx * this.seite < this.laenge - 0.6 && Math.abs(dz) < this.radius && p.y < this.y + 1 && p.y + 1.7 > this.y - 1 : Math.hypot(dx, dz) < this.radius && p.y < this.y + this.laenge * 0.8;
    if (!drin) return;
    this.pause = 0.5;
    this.level.spielerVerletzen(spieler, 13, V(this.x, p.y, this.z), 3);
  }
}

// Hitzewelle, die einen Gang hinunterrollt; Schutz bieten nur die Schildnischen
export class Hitzewelle {
  // mitte(z) = Gangmitte, geschuetzt(p) = steht der Spieler hinter einem Schild?
  constructor(level, zVon, zBis, breite, hoehe, mitte, geschuetzt) {
    Object.assign(this, { level, zVon, zBis, breite, hoehe, mitte, geschuetzt, t: 3, laeuft: false, tempo: 15, takt: 8 });
    this.stoff = shader(`uniform float kraft; void main(){
        float n = fbm(vec2(vU.x*6. + sin(zeit*2.)*.2, vU.y*3. - zeit*2.2)), rand = smoothstep(0.,.12,vU.x)*smoothstep(0.,.12,1.-vU.x);
        float a = smoothstep(.30,.72,n + (1.-vU.y)*.30) * rand * (1.-vU.y*.7) * kraft;
        gl_FragColor = vec4(mix(vec3(1.,.15,.02), vec3(1.,.62,.2), a) * a, 1.); ${ENDE} }`,
    { uniforms: { kraft: { value: 0.75 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.gruppe = new THREE.Group();
    this.gruppe.userData.dynamisch = true;
    for (const z of [0, -0.9, -1.9]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(breite, hoehe), this.stoff);
      m.position.set(0, hoehe / 2, z);
      this.gruppe.add(m);
    }
    this.gruppe.visible = false;
    level.szene.add(this.gruppe);
    this.licht = level.licht(0, 2, zVon, 0, 20, 0xff6a20);
  }

  update(dt, spieler, an) {
    this.t += dt;
    const L = this.level, p = spieler.position;
    if (!this.laeuft) {
      if (!an) {
        this.t = Math.min(this.t, this.takt - 3);
        return;
      }
      if (this.t < this.takt) return;
      this.laeuft = true;
      this.t = 0;
      this.getroffen = false;
      spiele('warnung');
      L.einmal('welle', () => L.hinweis('Hitzewelle! Stell dich hinter einen Hitzeschild – die türkise Fläche am Boden ist sicher.', 7000));
    }
    // 2,2 s Vorwarnung, dann rollt die Front los
    const s = this.t - 2.2, z = this.zVon + Math.max(0, s) * this.tempo;
    this.gruppe.visible = s > -0.8;
    this.stoff.uniforms.kraft.value = Math.min(0.75, (s + 0.8) * 0.9);
    this.gruppe.position.set(this.mitte(z), 0, z);
    this.licht.position.set(this.mitte(z), 2.4, z + 1);
    this.licht.intensity = this.licht.userData.staerke = s > -0.8 ? 46 : 0;
    if (s > 0 && s - dt <= 0) spiele('explosion');
    if (s > 0 && Math.random() < dt * 40) L.spiel.effekte.partikelAusstossen(V(this.mitte(z) + (Math.random() - 0.5) * this.breite, Math.random() * 2, z), 2, { farbe: 0xffa040, tempo: 6, leben: 0.6, groesse: 0.1 });
    if (s > 0 && !this.getroffen && Math.abs(p.z - z) < 1.1 && Math.abs(p.x - this.mitte(z)) < this.breite / 2) {
      this.getroffen = true;
      if (this.geschuetzt(p)) spiele('schild');
      else {
        L.spielerVerletzen(spieler, 34, V(p.x, p.y, p.z - 2), 7);
        L.spiel.kamera.schuetteln(0.6);
      }
    }
    if (z > this.zBis) {
      this.laeuft = false;
      this.t = 0;
      this.gruppe.visible = false;
      this.licht.intensity = this.licht.userData.staerke = 0;
    }
  }
}

// Achteckiger Wandlüfter mit türkisem Licht (Bild 2): füllt den Kühlvorrat auf
export class Kuehlstation {
  constructor(level, x, y, z, drehung, { an = true, gross = 1 } = {}) {
    const M = level.M, g = new THREE.Group(), r = V(Math.sin(drehung), 0, Math.cos(drehung));
    Object.assign(this, { level, an, ort: V(x + r.x * 1.8, y, z + r.z * 1.8), pegel: an ? 1 : 0 });
    g.position.set(x, y + 3.1, z);
    g.rotation.y = drehung;
    g.scale.setScalar(gross);
    level.szene.add(g);
    const achteck = (q) => new THREE.CylinderGeometry(q, q, 0.5, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8);
    dazu(g, achteck(1.75), M.dunkel);
    dazu(g, new THREE.TorusGeometry(1.5, 0.2, 8, 8).rotateZ(Math.PI / 8), M.weiss, 0, 0, 0.28);
    this.stoff = M.tuerkis.clone();
    for (let i = 0; i < 8; i++) {
      const w = (i / 8) * Math.PI * 2;
      dazu(g, new THREE.BoxGeometry(0.8, 0.09, 0.08), this.stoff, Math.sin(w) * 1.22, Math.cos(w) * 1.22, 0.32, 0, 0, -w, false).userData.dynamisch = true;
    }
    this.rad = new THREE.Group();
    this.rad.position.z = 0.26;
    this.rad.userData.dynamisch = true;
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Group();
      b.rotation.z = (i / 9) * Math.PI * 2;
      dazu(b, box(0.3, 0.95, 0.04, 0.02), this.stoff, 0, 0.6, 0, 0, 0.6, 0.12);
      this.rad.add(b);
    }
    dazu(this.rad, zylinder(0.26, 0.2, 0.2, 18).rotateX(Math.PI / 2), M.metall, 0, 0, 0.06);
    g.add(this.rad);
    this.boden = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.95, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4fe6f0, transparent: true, opacity: 0.5, depthWrite: false }));
    this.boden.position.copy(this.ort).setY(y + 0.04);
    this.boden.userData.dynamisch = true;
    level.szene.add(this.boden);
    this.licht = level.licht(x + r.x * 1.5, y + 3, z + r.z * 1.5, an ? 20 : 0, 12, 0x5fe8f0);
  }

  update(dt, spieler) {
    this.pegel += ((this.an ? 1 : 0) - this.pegel) * Math.min(1, dt * 2);
    this.rad.rotation.z += dt * 7 * this.pegel;
    this.stoff.emissiveIntensity = 0.08 + this.pegel * 1.05;
    this.boden.material.opacity = this.pegel * (0.4 + Math.sin(this.level.zeit * 3) * 0.15);
    this.licht.intensity = this.licht.userData.staerke = this.pegel * 20;
    const p = spieler.position;
    if (!this.an || this.level.kuehlung === null || Math.hypot(p.x - this.ort.x, p.z - this.ort.z) > 2.5 || Math.abs(p.y - this.ort.y) > 2) return;
    if (this.level.kuehlung < 0.97 && Math.random() < dt * 30) this.level.spiel.effekte.partikelAusstossen(V(p.x, p.y + 1, p.z), 2, { farbe: 0x9af4ff, tempo: 2, leben: 0.7, groesse: 0.12, schwerkraft: 1 });
    this.level.kuehlung = Math.min(1, this.level.kuehlung + dt * 0.7);
  }
}

import * as THREE from 'three';
import { STIMMUNG } from './grafik.js';
import { NEBEL, WASSER_RAUSCHEN } from './kristalle.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// Technik der überfluteten Anlagen: Wasserfläche mit veränderlichem Pegel,
// bewegliche Plattformen und elektrische Felder.
// ---------------------------------------------------------------------------

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const MAX_UFER = 40;

// Bewegtes, leicht durchscheinendes Wasser. ufer: Rechtecke [x0, x1, z0, z1],
// an denen sich Schaum bildet.
export class Wasserflaeche {
  constructor(szene, x0, x1, z0, z1, y, { ufer = [], wellen = 1, spiegel = null } = {}) {
    const g = new THREE.PlaneGeometry(x1 - x0, z0 - z1, Math.round((x1 - x0) / 0.9), Math.round((z0 - z1) / 0.9)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const liste = Array.from({ length: MAX_UFER }, (_, i) => {
      const u = ufer[i];
      return u ? new THREE.Vector4((u[0] + u[1]) / 2, (u[2] + u[3]) / 2, Math.abs(u[1] - u[0]) / 2, Math.abs(u[3] - u[2]) / 2) : new THREE.Vector4(1e4, 1e4, 0, 0);
    });
    this.u = { zeit: STIMMUNG.zeit, ...NEBEL, ufer: { value: liste }, wellen: { value: wellen }, strom: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: `uniform float zeit, wellen; varying vec3 vW;
        void main(){ vec3 p = position;
          p.y += (sin(p.x*.42 + zeit*1.1) * .07 + sin(p.z*.36 - zeit*.9 + p.x*.17) * .08 + sin((p.x+p.z)*.95 + zeit*1.9) * .03) * wellen;
          vW = (modelMatrix * vec4(p,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.); }`,
      fragmentShader: `uniform float zeit, nebelDichte, wellen, strom; uniform vec3 nebelFarbe; uniform vec4 ufer[${MAX_UFER}]; varying vec3 vW; ${WASSER_RAUSCHEN}
        float welle(vec2 p){ return n2(p*.55+vec2(zeit*.35,zeit*.22))*.42 + n2(p*1.4+vec2(-zeit*.55,zeit*.4))*.3 + n2(p*3.3+vec2(zeit*.8,-zeit*.7))*.18 + n2(p*7.1-vec2(zeit*1.3,zeit*.6))*.1; }
        void main(){
          vec2 p = vW.xz; float w = welle(p), e = .09;
          vec3 n = normalize(vec3(w - welle(p+vec2(e,0.)), .17, w - welle(p+vec2(0.,e))));
          vec3 zk = cameraPosition - vW; float d = length(zk); vec3 v = zk / d;
          float fr = pow(1. - max(dot(n, v), 0.), 4.);
          float tief = n2(p*.05 + 3.);
          vec3 c = mix(vec3(.006,.075,.085), vec3(.012,.20,.19), tief*.7 + w*.45);
          c = mix(c, vec3(.10,.26,.33), fr * .75);
          float g = pow(max(dot(reflect(-v, n), normalize(vec3(.25,.8,-.5))), 0.), 90.);
          c += vec3(.6,.95,1.) * g * .9;
          float nah = 9.;
          for (int i = 0; i < ${MAX_UFER}; i++) { vec2 q = abs(p - ufer[i].xy) - ufer[i].zw; nah = min(nah, length(max(q, 0.)) + min(max(q.x,q.y), 0.)); }
          float rand = smoothstep(1.5, .0, nah + (w-.5)*1.7) * step(-.6, nah);
          float kamm = smoothstep(.66, .84, w) * .5 * wellen;
          float schaum = clamp(rand * .85 + kamm, 0., 1.) * (.4 + n2(p*6.+zeit*vec2(.4,.7))*.8);
          c = mix(c, vec3(.55,.82,.84), clamp(schaum, 0., .85));
          float bogen = smoothstep(.05,.0,abs(n2(p*1.1+vec2(zeit*2.7,-zeit*2.1))-.5)) + smoothstep(.035,.0,abs(n2(p*2.7-vec2(zeit*3.9,zeit*2.3))-.5))*.6;
          c += vec3(.35,.85,1.) * bogen * strom;
          c = mix(nebelFarbe, c, exp(-nebelDichte*nebelDichte*d*d));
          gl_FragColor = vec4(c, clamp(.80 + fr*.2 + schaum*.2, 0., 1.));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
    }));
    this.mesh.userData.dynamisch = true;
    this.mesh.renderOrder = -2;
    this.spiegel = spiegel;
    szene.add(this.mesh);
    this.setzen(y);
  }

  setzen(y) {
    this.y = this.mesh.position.y = y;
    if (this.spiegel) this.spiegel.position.y = y + 0.05;
  }
}

// Plattform, die sich samt Aufbauten bewegt und den Spieler mitnimmt.
export class BeweglichePlattform {
  constructor(level, x, y, z, b, t, hoehe = 0.5) {
    this.level = level;
    this.ort = new THREE.Vector3(x, y, z);
    this.ruhe = this.ort.clone();
    this.b = b;
    this.t = t;
    this.gruppe = new THREE.Group();
    this.gruppe.position.copy(this.ort);
    this.gruppe.userData.dynamisch = true;
    level.szene.add(this.gruppe);
    this.kaesten = [];
    this.kasten(-b / 2, -hoehe, -t / 2, b / 2, 0, t / 2);
  }

  // Kollisionskasten relativ zur Plattform
  kasten(x0, y0, z0, x1, y1, z1) {
    const o = this.ort, box = this.level.kollisionsBox(o.x + x0, o.y + y0, o.z + z0, o.x + x1, o.y + y1, o.z + z1);
    this.kaesten.push({ box, a: new THREE.Vector3(x0, y0, z0), c: new THREE.Vector3(x1, y1, z1) });
    return box;
  }

  pruefen(mesh) {
    this.level.trefferObjekte.push(mesh);
    this.level.kameraObjekte.push(mesh);
  }

  drauf(p, luft = 0.35) {
    return Math.abs(p.x - this.ort.x) < this.b / 2 && Math.abs(p.z - this.ort.z) < this.t / 2 && p.y > this.ort.y - 0.3 && p.y < this.ort.y + luft;
  }

  bewegen(x, y, z, spieler) {
    const o = this.ort, dx = x - o.x, dy = y - o.y, dz = z - o.z;
    if (!dx && !dy && !dz) return;
    const p = spieler?.position, mit = p && this.drauf(p, 0.12 + Math.abs(dy)) && spieler.geschwindigkeit.y <= 0;
    o.set(x, y, z);
    this.gruppe.position.copy(o);
    for (const k of this.kaesten) {
      k.box.min.copy(o).add(k.a);
      k.box.max.copy(o).add(k.c);
    }
    if (mit) {
      p.x += dx;
      p.z += dz;
      p.y = y;
    }
  }
}

// Unter Strom stehende Fläche: warnt mit wachsendem Knistern und verletzt dann
// jeden, der darauf steht. takt > 0: schaltet von selbst im festen Rhythmus.
export class Stromflaeche {
  constructor(level, x, y, z, b, t, { takt = 0, versatz = 0, eltern = null } = {}) {
    this.level = level;
    this.b = b;
    this.t = t;
    this.takt = takt;
    this.versatz = versatz;
    this.u = { zeit: STIMMUNG.zeit, warnung: { value: 0 }, an: { value: 0 }, mass: { value: new THREE.Vector2(b, t) } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(b, t).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform float zeit, warnung, an; uniform vec2 mass; varying vec2 vU; ${WASSER_RAUSCHEN}
        void main(){ vec2 p = vU * mass; float s = floor(zeit*18.)*.37;
          float a = abs(n2(p*.8+vec2(s,zeit*3.))-.5), b = abs(n2(p*2.1-vec2(zeit*4.,s))-.5);
          float bogen = smoothstep(.035,.0,a) + smoothstep(.03,.0,b)*.6;
          vec2 q = min(p, mass - p); float rand = smoothstep(.22,.05,min(q.x,q.y));
          float blink = .5 + .5*sin(zeit*16.);
          vec3 c = vec3(1.,.28,.06) * warnung * (rand*1.2 + .14) * blink + vec3(.35,.85,1.) * an * (bogen*1.7 + .12 + rand*.9);
          gl_FragColor = vec4(c, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.mesh.position.set(x, y + 0.04, z);
    this.mesh.userData.dynamisch = true;
    (eltern || level.szene).add(this.mesh);
    this.aus = false;
    this.warnzeit = this.dauer = this.pause = 0;
    this.v = new THREE.Vector3();
  }

  get aktiv() {
    return this.u.an.value > 0.5;
  }

  ausloesen(warnzeit, dauer) {
    this.warnzeit = warnzeit;
    this.dauer = dauer;
  }

  update(dt, spieler) {
    let warnung = 0, an = 0;
    if (!this.aus && this.takt) {
      const t = (this.level.zeit + this.versatz) % this.takt;
      an = t > this.takt * 0.58 ? 1 : 0;
      warnung = !an && t > this.takt * 0.58 - 0.8 ? 1 : 0;
    } else if (!this.aus && this.warnzeit > 0) {
      this.warnzeit -= dt;
      warnung = 1;
    } else if (!this.aus && this.dauer > 0) {
      this.dauer -= dt;
      an = 1;
    }
    this.mesh.getWorldPosition(this.v);
    const p = spieler.position, nah = this.v.distanceTo(p) < 24;
    if (an && this.u.an.value === 0 && nah) spiele('schild');
    this.u.warnung.value = warnung;
    this.u.an.value = an;
    this.mesh.visible = warnung + an > 0;
    this.pause -= dt;
    if (an && this.pause <= 0 && Math.abs(p.x - this.v.x) < this.b / 2 && Math.abs(p.z - this.v.z) < this.t / 2 && p.y > this.v.y - 0.8 && p.y < this.v.y + 0.5) {
      this.pause = 0.7;
      this.level.spielerVerletzen(spieler, 13, this.v, 0);
      this.level.spiel.effekte.blitz(p.clone().setY(p.y + 1), 0x7fe0ff, 14, 0.15, 8);
    }
  }
}

// Undurchdringlicher Lichtbogenvorhang zwischen zwei Masten
export class Stromvorhang {
  constructor(level, x, y, z, breite, hoehe = 3.4) {
    Object.assign(this, { level, x, y, z, breite, aus: false, pause: 0 });
    this.u = { zeit: STIMMUNG.zeit, form: { value: new THREE.Vector2(breite, hoehe) } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(breite, hoehe), new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform float zeit; uniform vec2 form; varying vec2 vU; ${WASSER_RAUSCHEN}
        void main(){ vec2 p = vU * form; float s = floor(zeit*22.)*.61, k = 0.;
          for (int i = 0; i < 5; i++) { float h = (float(i)+.5)/5.*form.y; float y = h + (n2(vec2(p.x*1.3+s, float(i)*7.+s))-.5)*.8 + (n2(vec2(p.x*5.-s, float(i)*3.))-.5)*.25; k += smoothstep(.09,.0,abs(p.y-y)) + smoothstep(.45,.0,abs(p.y-y))*.16; }
          gl_FragColor = vec4(vec3(.4,.85,1.) * k * .8 + vec3(.01,.05,.07), 1.); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    this.mesh.position.set(x, y + hoehe / 2, z);
    this.mesh.userData.dynamisch = true;
    level.szene.add(this.mesh);
    this.box = level.kollisionsBox(x - breite / 2, y - 1, z - 0.15, x + breite / 2, y + 6, z + 0.15);
  }

  abschalten() {
    this.aus = this.box.aus = true;
    this.mesh.visible = false;
  }

  update(dt, spieler) {
    if (this.aus) return;
    const p = spieler.position;
    this.pause -= dt;
    if (this.pause <= 0 && Math.abs(p.z - this.z) < 0.62 && Math.abs(p.x - this.x) < this.breite / 2 + 0.3 && Math.abs(p.y - this.y) < 3) {
      this.pause = 0.8;
      this.level.spielerVerletzen(spieler, 15, new THREE.Vector3(p.x, p.y, this.z), 0);
      spieler.geschwindigkeit.z = klemme((p.z - this.z) * 100, -9, 9);
      spiele('einschlag');
    }
  }
}

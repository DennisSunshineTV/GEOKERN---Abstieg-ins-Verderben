import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

// ---------------------------------------------------------------------------
// Gemeinsame Grafikschicht aller Level:
//  - veredeln():   Oberflächendetails (Kratzer, Schmutz, Nässe, Tiefennebel)
//  - LichtPool:    beliebig viele Lichtquellen, nur die nächsten kosten Leistung
//  - himmelBauen(): einmalig gebackener Himmel mit Wolken und Bergketten
//  - Geometrie:    Felsrelief, Felsbrocken, Welt-UVs
//  - Stimmung:     Lichtkegel, Lichthöfe, Schwebeteilchen
// ---------------------------------------------------------------------------

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const glatt = (a, b, x) => {
  const t = klemme((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------- Rauschen (CPU)
function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function rauschen3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const l = (a, b, t) => a + (b - a) * t;
  const e = (dz) => l(
    l(hash3(xi, yi, zi + dz), hash3(xi + 1, yi, zi + dz), u),
    l(hash3(xi, yi + 1, zi + dz), hash3(xi + 1, yi + 1, zi + dz), u), v);
  return l(e(0), e(1), w) * 2 - 1;
}

// ------------------------------------------------------------- Detailtextur
// R,G = Normale · B = feine Struktur · A = grobe Verschmutzung (kachelbar)
let detailTex = null;
function detailTextur() {
  if (detailTex) return detailTex;
  const n = 512;
  const feld = (perioden, saat) => {
    const f = new Float32Array(n * n);
    let gewicht = 1, summe = 0;
    for (const p of perioden) {
      const gitter = new Float32Array(p * p);
      for (let i = 0; i < p * p; i++) gitter[i] = hash3(i % p, (i / p) | 0, saat + p);
      for (let y = 0; y < n; y++) {
        const gy = (y / n) * p, y0 = gy | 0, y1 = (y0 + 1) % p;
        let v = gy - y0;
        v = v * v * (3 - 2 * v);
        for (let x = 0; x < n; x++) {
          const gx = (x / n) * p, x0 = gx | 0, x1 = (x0 + 1) % p;
          let u = gx - x0;
          u = u * u * (3 - 2 * u);
          const a = gitter[y0 * p + x0] * (1 - u) + gitter[y0 * p + x1] * u;
          const b = gitter[y1 * p + x0] * (1 - u) + gitter[y1 * p + x1] * u;
          f[y * n + x] += (a * (1 - v) + b * v) * gewicht;
        }
      }
      summe += gewicht;
      gewicht *= 0.58;
    }
    for (let i = 0; i < f.length; i++) f[i] /= summe;
    return f;
  };
  const hoehe = feld([12, 28, 64, 128, 256], 3);
  const grob = feld([4, 9, 20, 48, 110], 17);
  // Kratzer und kleine Dellen
  let s = 99;
  const z = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 150; k++) {
    let x = z() * n, y = z() * n;
    const w = z() * Math.PI * 2, tiefe = 0.05 + z() * 0.13, laenge = 15 + z() * 90;
    for (let i = 0; i < laenge; i++) {
      x += Math.cos(w);
      y += Math.sin(w);
      hoehe[(((y | 0) % n) + n) % n * n + (((x | 0) % n) + n) % n] -= tiefe;
    }
  }
  const daten = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = hoehe[y * n + ((x + 1) % n)] - hoehe[y * n + ((x + n - 1) % n)];
      const dy = hoehe[((y + 1) % n) * n + x] - hoehe[((y + n - 1) % n) * n + x];
      daten[i * 4] = klemme(128 - dx * 620, 0, 255);
      daten[i * 4 + 1] = klemme(128 - dy * 620, 0, 255);
      daten[i * 4 + 2] = klemme((hoehe[i] - 0.5) * 420 + 128, 0, 255);
      daten[i * 4 + 3] = klemme((grob[i] - 0.5) * 480 + 128, 0, 255);
    }
  }
  detailTex = new THREE.DataTexture(daten, n, n);
  detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping;
  detailTex.magFilter = THREE.LinearFilter;
  detailTex.minFilter = THREE.LinearMipmapLinearFilter;
  detailTex.generateMipmaps = true;
  detailTex.anisotropy = 16;
  detailTex.needsUpdate = true;
  return detailTex;
}

// ------------------------------------------------------------- Materialien
// Werte gelten für das gerade geladene Level (werden dort gesetzt)
export const STIMMUNG = {
  nass: { value: 0 }, // 0 trocken … 1 Dauerregen mit Pfützen
  zeit: { value: 0 },
  nebelOben: { value: -1000 }, // ab hier abwärts beginnt der Tiefennebel
  nebelUnten: { value: -1001 },
  nebelFarbe: { value: new THREE.Color(0) },
  nebelStaerke: { value: 0 },
};

export function stimmungZuruecksetzen() {
  STIMMUNG.nass.value = 0;
  STIMMUNG.nebelOben.value = -1000;
  STIMMUNG.nebelUnten.value = -1001;
  STIMMUNG.nebelStaerke.value = 0;
}

export function tiefenNebel(oben, unten, farbe, staerke = 0.9) {
  STIMMUNG.nebelOben.value = oben;
  STIMMUNG.nebelUnten.value = unten;
  STIMMUNG.nebelFarbe.value.set(farbe);
  STIMMUNG.nebelStaerke.value = staerke;
}

const VERTEX_KOPF = /* glsl */ `
  varying vec3 vDetPos; varying vec3 vDetNrm; varying float vDetWeltY;
`;
const VERTEX_ENDE = /* glsl */ `
  #include <project_vertex>
  vDetPos = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vDetNrm = normal;
  vDetWeltY = (modelMatrix * vec4(transformed, 1.0)).y;
`;
const FRAGMENT_KOPF = /* glsl */ `
  varying vec3 vDetPos; varying vec3 vDetNrm; varying float vDetWeltY;
  uniform mat3 normalMatrix;
  uniform sampler2D detTex; uniform vec4 detWerte; // Maßstab, Relief, Schmutz, Rauheit
  uniform float detNass; uniform float detZeit;
  uniform float nebelOben; uniform float nebelUnten; uniform vec3 nebelFarbe; uniform float nebelStaerke;
  vec4 detFein; vec4 detGrob; vec3 detT; vec3 detB; float detPfuetze = 0.0; float detOben = 0.0;
`;
const FRAGMENT_FARBE = /* glsl */ `
  #include <map_fragment>
  {
    vec3 an = abs(vDetNrm);
    vec2 duv;
    if (an.y > an.x && an.y > an.z) { duv = vDetPos.xz; detT = vec3(1.,0.,0.); detB = vec3(0.,0.,1.); }
    else if (an.x > an.z) { duv = vDetPos.zy; detT = vec3(0.,0.,1.); detB = vec3(0.,1.,0.); }
    else { duv = vDetPos.xy; detT = vec3(1.,0.,0.); detB = vec3(0.,1.,0.); }
    detFein = texture2D(detTex, duv * detWerte.x);
    detGrob = texture2D(detTex, duv * detWerte.x * 0.143 + 0.37);
    float schmutz = mix(1.0, 0.42 + detGrob.a * 0.86 + (detFein.b - 0.5) * 0.35, detWerte.z);
    diffuseColor.rgb *= schmutz;
    if (detNass > 0.0) {
      detOben = smoothstep(0.75, 0.95, dot(normalize(normalMatrix * vDetNrm), viewMatrix[1].xyz));
      float maske = texture2D(detTex, duv * 0.021 + 0.11).a * 0.8 + detGrob.a * 0.2;
      detPfuetze = detOben * detNass * smoothstep(0.5, 0.58, maske);
      diffuseColor.rgb *= mix(1.0, 0.72, detOben * detNass) * mix(1.0, 0.5, detPfuetze);
    }
  }
`;
const FRAGMENT_RAU = /* glsl */ `
  #include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + (detGrob.a - 0.5) * detWerte.w + (detFein.b - 0.5) * detWerte.w * 0.6, 0.06, 1.0);
  if (detNass > 0.0) {
    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.62, detNass);
    roughnessFactor = mix(roughnessFactor, 0.07, detPfuetze);
  }
`;
const FRAGMENT_NORMALE = /* glsl */ `
  #include <normal_fragment_maps>
  {
    vec2 dn = (detFein.xy - 0.5) * detWerte.y;
    if (detPfuetze > 0.0) {
      vec2 w = texture2D(detTex, vDetPos.xz * 0.35 + vec2(detZeit * 0.11, detZeit * 0.07)).xy + texture2D(detTex, vDetPos.xz * 0.27 - vec2(detZeit * 0.08, -detZeit * 0.1)).xy - 1.0;
      dn = mix(dn, w * 0.09, detPfuetze);
    }
    normal = normalize(normal + normalMatrix * (detT * dn.x + detB * dn.y));
  }
`;
const FRAGMENT_NEBEL = /* glsl */ `
  #include <fog_fragment>
  {
    float tief = smoothstep(nebelOben, nebelUnten, vDetWeltY) * nebelStaerke;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, nebelFarbe, tief);
  }
`;

function vorgabe(m) {
  if (m.userData.detail) return m.userData.detail;
  if (m.flatShading) return [0.42, 1.1, 0.75, 0.15]; // Fels
  if (m.metalness > 0.4) return [0.55, 0.32, 0.62, 0.42]; // Metall
  return [0.4, 0.75, 0.6, 0.25]; // Beton, Stein, Sonstiges
}

export function materialVeredeln(m) {
  if (!m.isMeshStandardMaterial || m.userData.veredelt || m.transparent) return;
  if (m.emissiveIntensity > 0.1 && m.emissive.getHex() !== 0 && !m.emissiveMap) return; // Leuchten bleiben sauber
  m.userData.veredelt = true;
  const werte = new THREE.Vector4(...vorgabe(m));
  m.onBeforeCompile = (shader) => {
    shader.uniforms.detTex = { value: detailTextur() };
    shader.uniforms.detWerte = { value: werte };
    shader.uniforms.detNass = STIMMUNG.nass;
    shader.uniforms.detZeit = STIMMUNG.zeit;
    shader.uniforms.nebelOben = STIMMUNG.nebelOben;
    shader.uniforms.nebelUnten = STIMMUNG.nebelUnten;
    shader.uniforms.nebelFarbe = STIMMUNG.nebelFarbe;
    shader.uniforms.nebelStaerke = STIMMUNG.nebelStaerke;
    shader.vertexShader = VERTEX_KOPF + shader.vertexShader.replace('#include <project_vertex>', VERTEX_ENDE);
    shader.fragmentShader = FRAGMENT_KOPF + shader.fragmentShader
      .replace('#include <map_fragment>', FRAGMENT_FARBE)
      .replace('#include <roughnessmap_fragment>', FRAGMENT_RAU)
      .replace('#include <normal_fragment_maps>', FRAGMENT_NORMALE)
      .replace('#include <fog_fragment>', FRAGMENT_NEBEL);
  };
  m.customProgramCacheKey = () => 'geokern-detail';
  m.needsUpdate = true;
}

export function veredeln(wurzel) {
  wurzel.traverse((o) => {
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) materialVeredeln(m);
  });
}

// ------------------------------------------------------------- Licht
// Alle Punktlichter des Levels bleiben als Datenquelle in der Szene (unsichtbar).
// Nur die wichtigsten in Spielernähe werden auf echte Lichter übertragen –
// so darf ein Level viele Lampen haben, ohne dass jeder Pixel dafür zahlt.
export class LichtPool {
  constructor(szene, anzahl) {
    this.szene = szene;
    this.quellen = [];
    this.plaetze = [];
    for (let i = 0; i < anzahl; i++) {
      const licht = new THREE.PointLight(0xffffff, 0, 10, 2);
      licht.userData.pool = true;
      szene.add(licht);
      this.plaetze.push({ licht, quelle: null, pegel: 0 });
    }
    this.pos = new THREE.Vector3();
    this.fokus = new THREE.Vector3();
    this.ersterLauf = true;
  }

  einsammeln(ausgenommen = new Set()) {
    this.szene.traverse((o) => {
      if (!o.isPointLight || o.userData.pool || ausgenommen.has(o)) return;
      o.visible = false;
      this.quellen.push({ licht: o, wert: 0 });
    });
  }

  update(dt, spielerOrt, kamera) {
    kamera.getWorldDirection(this.fokus).multiplyScalar(7).add(spielerOrt);
    for (const q of this.quellen) {
      const l = q.licht;
      if (l.intensity <= 0.01) {
        q.wert = 0;
        continue;
      }
      const d = this.pos.setFromMatrixPosition(l.matrixWorld).distanceTo(this.fokus);
      const reichweite = (l.distance || 60) + 16;
      q.wert = d > reichweite ? 0 : (l.intensity / Math.pow(Math.max(d, 4), l.decay)) * (1 - d / reichweite);
    }
    // Aktive Quellen bekommen einen Bonus, damit nichts hin- und herspringt
    for (const p of this.plaetze) if (p.quelle) p.quelle.wert *= 1.35;
    const auswahl = this.quellen.filter((q) => q.wert > 0).sort((a, b) => b.wert - a.wert).slice(0, this.plaetze.length);
    for (const p of this.plaetze) {
      const bleibt = p.quelle && auswahl.includes(p.quelle);
      p.pegel = bleibt ? Math.min(1, p.pegel + dt * 3) : Math.max(0, p.pegel - dt * 4);
      if (!bleibt && (p.pegel <= 0 || !p.quelle)) {
        p.quelle = auswahl.find((q) => !this.plaetze.some((x) => x.quelle === q)) || null;
        p.pegel = this.ersterLauf ? 1 : 0;
      }
      const l = p.licht;
      if (!p.quelle) {
        l.intensity = 0;
        continue;
      }
      const v = p.quelle.licht;
      l.position.setFromMatrixPosition(v.matrixWorld);
      l.color.copy(v.color);
      l.distance = v.distance;
      l.decay = v.decay;
      l.intensity = v.intensity * p.pegel;
    }
    this.ersterLauf = false;
  }
}

// ------------------------------------------------------------- Himmel
// Zwei Kanäle: der zweite ist die um eine z-Schicht versetzte Kopie des ersten
let rauschTex = null;
function rauschTextur() {
  if (rauschTex) return rauschTex;
  const n = 256;
  const d = new Uint16Array(n * n * 4);
  const w = (x, y) => THREE.DataUtils.toHalfFloat(hash3(x & 255, y & 255, 5));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d.set([w(x, y), w(x + 37, y + 113), 0, 0], (y * n + x) * 4);
  rauschTex = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  rauschTex.wrapS = rauschTex.wrapT = THREE.RepeatWrapping;
  rauschTex.magFilter = rauschTex.minFilter = THREE.LinearFilter;
  rauschTex.needsUpdate = true;
  return rauschTex;
}

const HIMMEL_GLSL = /* glsl */ `
  // 3D-Rauschen aus einer Textur (übersetzt auf allen Treibern schnell)
  uniform sampler2D rauschBild;
  float r3(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    vec2 u = i.xy + vec2(37., 113.) * i.z + f.xy;
    vec2 r = textureLod(rauschBild, (u + .5) / 256., 0.).xy;
    return mix(r.x, r.y, f.z);
  }
  float fbm(vec3 p){ float s=0., a=.5; for(int i=0;i<6;i++){ s += a*r3(p); p = p*2.03+7.1; a *= .5; } return s; }
  float grat(vec3 p){ float s=0., a=.5; for(int i=0;i<6;i++){ s += a*(1.-abs(r3(p)*2.-1.)); p = p*2.07+3.7; a *= .48; } return s; }
`;

function himmelKugel(textur, blitz) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(450, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { bild: { value: textur }, blitz },
      vertexShader: 'varying vec2 vUv; varying float vH; void main(){ vUv = uv; vH = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D bild; uniform float blitz; varying vec2 vUv; varying float vH;
        void main(){
          vec3 c = texture2D(bild, vUv).rgb;
          c += (c * 2.6 + vec3(.05,.06,.08)) * blitz * smoothstep(-0.05, 0.35, vH);
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
  );
}

// Backt Himmel, Wolken und zwei Bergketten einmalig in eine Textur und
// erzeugt daraus auch die Umgebungsreflexion des Levels.
export function himmelBauen(renderer, {
  oben, horizont, wolken, wolkenSchatten, deckung = 0.5, sonne = [0.4, 0.3, -0.8], sonnenFarbe = 0x000000,
  berg = 0x202428, schnee = 0x000000, berghoehe = 0.2, dunst = 0.6, glutrisse = 0,
}) {
  const f = (x) => new THREE.Color(x);
  const ziel = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false });
  ziel.texture.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      oben: { value: f(oben) }, horizont: { value: f(horizont) }, wolken: { value: f(wolken) }, schatten: { value: f(wolkenSchatten) },
      deckung: { value: deckung }, sonne: { value: new THREE.Vector3(...sonne).normalize() }, sonnenFarbe: { value: f(sonnenFarbe) },
      berg: { value: f(berg) }, schnee: { value: f(schnee) }, berghoehe: { value: berghoehe }, dunst: { value: dunst }, glutrisse: { value: glutrisse },
      schneeAn: { value: schnee ? 1 : 0 }, rauschBild: { value: rauschTextur() },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: HIMMEL_GLSL + /* glsl */ `
      varying vec2 vUv;
      uniform vec3 oben, horizont, wolken, schatten, sonne, sonnenFarbe, berg, schnee;
      uniform float deckung, berghoehe, dunst, glutrisse, schneeAn;
      void main(){
        float phi = vUv.x * 6.2831853, th = (1.0 - vUv.y) * 3.14159265;
        vec3 d = vec3(-cos(phi)*sin(th), cos(th), sin(phi)*sin(th));
        float h = max(d.y, 0.0);
        vec3 c = mix(horizont, oben, 1.0 - exp(-h * 4.5));
        float s = max(dot(d, sonne), 0.0);
        // Wolkendecke (auf eine Ebene projiziert)
        vec3 p = vec3(d.x, 0.0, d.z) / (h + 0.13) * 1.15;
        vec3 q = p + vec3(fbm(p * 1.3), 0.0, fbm(p * 1.3 + 5.2)) * 0.9;
        float w = fbm(q);
        float w2 = fbm(q + vec3(sonne.x, 0.0, sonne.z) * 0.22);
        float dichte = smoothstep(0.62 - deckung * 0.36, 0.84 - deckung * 0.3, w) * smoothstep(0.0, 0.1, d.y);
        vec3 wf = mix(schatten, wolken, clamp(0.45 + (w - w2) * 4.5, 0.0, 1.0));
        wf += sonnenFarbe * pow(s, 5.0) * 0.55;
        c += sonnenFarbe * (pow(s, 90.0) * 1.6 + pow(s, 7.0) * 0.4);
        c = mix(c, wf, dichte * 0.94);
        c = mix(c, horizont, exp(-h * 15.0) * 0.8);
        // Zwei gestaffelte Bergketten
        vec3 r = vec3(cos(phi), 0.0, sin(phi));
        for (int i = 0; i < 2; i++) {
          float fi = float(i);
          float kamm = (grat(r * (2.6 + fi * 1.1) + 11.0 * fi) - 0.42) * berghoehe * (1.9 - fi * 0.55) + berghoehe * (0.16 - fi * 0.12);
          kamm = max(kamm, 0.012);
          if (d.y < kamm) {
            vec3 g = vec3(r.x, d.y * 1.7, r.z) * 9.0;
            float a = grat(g), b = grat(g + vec3(0.09, 0.07, 0.04));
            float licht = clamp(0.5 + (a - b) * 5.5, 0.0, 1.0);
            float rel = d.y / kamm;
            vec3 f = berg * (0.45 + licht * 1.1);
            float sn = schneeAn * smoothstep(0.38, 0.62, rel + (a - 0.55) * 1.2) * smoothstep(0.03, 0.09, d.y);
            f = mix(f, schnee * (0.4 + licht * 0.75), sn);
            float riss = smoothstep(0.045, 0.0, abs(r3(g * 0.8 + a * 1.4) - 0.5)) * smoothstep(0.75, 0.25, rel);
            f += vec3(1.5, 0.32, 0.03) * riss * glutrisse * fi;
            float fern = dunst * (1.0 - fi * 0.45) * mix(1.0, 0.72, rel);
            c = mix(f, horizont, clamp(fern, 0.0, 1.0));
          }
        }
        gl_FragColor = vec4(max(c, 0.0), 1.0);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const szene = new THREE.Scene();
  szene.add(quad);
  const vorher = renderer.getRenderTarget();
  renderer.setRenderTarget(ziel);
  renderer.render(szene, new THREE.Camera());
  renderer.setRenderTarget(vorher);
  quad.geometry.dispose();
  mat.dispose();

  const blitz = { value: 0 };
  const mesh = himmelKugel(ziel.texture, blitz);
  mesh.userData.dynamisch = true;
  const umgebung = umgebungAus(renderer, (s) => {
    const k = himmelKugel(ziel.texture, { value: 0 });
    k.scale.setScalar(0.1);
    s.add(k);
  });
  return { mesh, blitz, umgebung: umgebung.texture, entsorgen: () => { ziel.dispose(); umgebung.dispose(); } };
}

function umgebungAus(renderer, fuellen) {
  const s = new THREE.Scene();
  fuellen(s);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.02, 0.1, 100);
  pmrem.dispose();
  s.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) m?.dispose(); });
  return rt;
}

// Reflexionsumgebung für Innenräume: dunkler Raum mit Leuchtbändern
export function innenUmgebung(renderer, { oben = 0x15181c, unten = 0x0a0a0a, wand = 0x101214, band = 0xffb060, helligkeit = 6, zweitband = null }) {
  const rt = umgebungAus(renderer, (s) => {
    const m = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
    s.add(new THREE.Mesh(new THREE.BoxGeometry(40, 20, 40), [m(wand), m(wand), m(oben), m(unten), m(wand), m(wand)]));
    for (let i = -2; i <= 2; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 0.8), m(band, helligkeit));
      l.position.set(0, 9, i * 7);
      s.add(l);
      for (const x of [-19, 19]) {
        const v = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 0.8), m(zweitband ?? band, helligkeit * 0.6));
        v.position.set(x, 1, i * 7 + 3);
        s.add(v);
      }
    }
  });
  return { umgebung: rt.texture, entsorgen: () => rt.dispose() };
}

// ------------------------------------------------------------- Geometrie
// UVs in Metern statt „einmal pro Fläche“ – ein Material passt für alle Größen
export function weltUV(geo, kachel = 6, mx = 0, my = 0, mz = 0) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + mx, y = p.getY(i) + my, z = p.getZ(i) + mz;
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    const [u, v] = ny > nx && ny > nz ? [x, z] : nx > nz ? [z, y] : [x, y];
    uv[i * 2] = u / kachel;
    uv[i * 2 + 1] = v / kachel;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// Unregelmäßiger Felsbrocken (Ersatz für glatte Vielflächner)
const brockenVorrat = new Map();
let brockenNr = 0;
export function felsbrocken(groesse, saat = brockenNr++) {
  const fein = groesse > 0.6 ? 2 : 1;
  const nr = ((Math.floor(saat) % 8) + 8) % 8;
  const k = nr + (fein === 1 ? 100 : 0);
  if (!brockenVorrat.has(k)) {
    const g = new THREE.IcosahedronGeometry(1, fein);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      let r = 0.92 + rauschen3(x * 1.3 + k * 9, y * 1.3, z * 1.3) * 0.3 + rauschen3(x * 3.1, y * 3.1 + k * 5, z * 3.1) * 0.13;
      // Bruchflächen: an wenigen Ebenen abgeschnitten
      for (let e = 0; e < 5; e++) {
        const a = hash3(k, e, 1) * 6.28, b = hash3(k, e, 2) * 2 - 1, c = Math.sqrt(1 - b * b);
        const d = x * Math.cos(a) * c + y * b + z * Math.sin(a) * c;
        if (d * r > 0.72) r = 0.72 / d;
      }
      p.setXYZ(i, x * r, y * r, z * r);
    }
    g.computeVertexNormals();
    brockenVorrat.set(k, g);
  }
  return brockenVorrat.get(k).clone().scale(groesse, groesse, groesse);
}

// Quader mit natürlichem Felsrelief. Die Verschiebung hängt nur vom Weltort ab,
// daher schließen benachbarte Wände ohne Risse aneinander an.
export function felsRelief(x0, x1, y0, y1, z0, z1, { ausschlag = 0.8, oben = 0, abHoehe = 4, kachel = 9 } = {}) {
  const b = x1 - x0, h = y1 - y0, t = z1 - z0;
  const flach = h < Math.min(b, t) && h < 6;
  const schritt = klemme(Math.max(b, h, t) / 34, 1.5, 5);
  const teile = [];
  const flaeche = (ursprung, u, v) => {
    const lu = u.length(), lv = v.length();
    const nu = Math.max(1, Math.round(lu / schritt)), nv = Math.max(1, Math.round(lv / schritt));
    const g = new THREE.PlaneGeometry(1, 1, nu, nv);
    const p = g.attributes.position;
    const w = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      w.copy(ursprung).addScaledVector(u, p.getX(i) + 0.5).addScaledVector(v, p.getY(i) + 0.5);
      const a = ausschlag + oben * glatt(abHoehe, abHoehe + 9, w.y);
      const f = (s) => rauschen3(w.x * 0.17 + s, w.y * 0.21, w.z * 0.17) * 0.7 + rauschen3(w.x * 0.46, w.y * 0.6 + s, w.z * 0.46) * 0.34;
      const dx = f(0) * a, dz = f(31) * a, dy = f(67) * a;
      const amBoden = !flach && w.y - y0 < 0.01;
      p.setXYZ(i, w.x + dx, w.y + (flach ? dy * 1.4 : amBoden ? 0 : dy * 0.5), w.z + dz);
    }
    g.computeVertexNormals();
    teile.push(g);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  flaeche(V(x1, y0, z1), V(0, 0, -t), V(0, h, 0)); // +x
  flaeche(V(x0, y0, z0), V(0, 0, t), V(0, h, 0)); // -x
  flaeche(V(x0, y0, z1), V(b, 0, 0), V(0, h, 0)); // +z
  flaeche(V(x1, y0, z0), V(-b, 0, 0), V(0, h, 0)); // -z
  flaeche(V(x0, y1, z1), V(b, 0, 0), V(0, 0, -t)); // oben
  flaeche(V(x0, y0, z0), V(b, 0, 0), V(0, 0, t)); // unten
  const g = mergeGeometries(teile, false);
  for (const x of teile) x.dispose();
  return weltUV(g, kachel);
}

// ------------------------------------------------------------- Stimmung
const kegelShader = {
  vertexShader: `varying float vL; varying vec3 vN; varying vec3 vV;
    void main(){ vL = uv.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform vec3 farbe; uniform float staerke; varying float vL; varying vec3 vN; varying vec3 vV;
    void main(){ float k = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(farbe * k * vL * vL * staerke, 1.); }`,
};

// Sichtbarer Lichtkegel (nach unten, oder in Richtung „ziel“)
export function lichtkegel(ort, laenge, radius, farbe = 0xffa040, staerke = 0.25, ziel = null) {
  const g = new THREE.CylinderGeometry(radius * 0.08, radius, laenge, 28, 1, true).translate(0, -laenge / 2, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...kegelShader,
    uniforms: { farbe: { value: new THREE.Color(farbe) }, staerke: { value: staerke } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  m.position.copy(ort);
  if (ziel) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), ziel.clone().sub(ort).normalize());
  m.userData.dynamisch = true;
  return m;
}

// Weiche Lichthöfe um Lampen – alle zusammen ein einziger Zeichenaufruf
export class Lichthoefe {
  constructor() {
    this.liste = [];
  }

  dazu(x, y, z, farbe = 0xffa040, groesse = 2.2, staerke = 0.35) {
    this.liste.push([x, y, z, new THREE.Color(farbe).multiplyScalar(staerke), groesse]);
  }

  bauen(szene) {
    if (!this.liste.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.liste.flatMap((l) => l.slice(0, 3)), 3));
    g.setAttribute('farbe', new THREE.Float32BufferAttribute(this.liste.flatMap((l) => l[3].toArray()), 3));
    g.setAttribute('groesse', new THREE.Float32BufferAttribute(this.liste.map((l) => l[4]), 1));
    this.pegel = { value: 1 };
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { pegel: this.pegel },
      vertexShader: `attribute vec3 farbe; attribute float groesse; varying vec3 vF; uniform float pegel;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); float d = -mv.z; vF = farbe * pegel * exp(-d * .012) * smoothstep(.5, 3., d);
          mv.xyz *= 1. - min(.6 / max(d, 1.), .3); gl_Position = projectionMatrix * mv; gl_PointSize = min(groesse * projectionMatrix[1][1] * 420. / max(d, .5), 420.); }`,
      fragmentShader: `varying vec3 vF; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = max(0., 1. - r); gl_FragColor = vec4(vF * (a*a*a + a*a*.25), 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    p.frustumCulled = false;
    szene.add(p);
    return p;
  }
}

// Staub, Schnee, Asche oder Glut rund um die Kamera – bewegt sich rein auf der GPU
export class Schwebeteilchen {
  constructor(szene, { anzahl = 700, bereich = 26, farbe = 0xffd0a0, groesse = 0.05, wind = [0.2, -0.05, 0.1], wirbel = 0.6, staerke = 0.6, additiv = true, funkeln = 0 } = {}) {
    const pos = new Float32Array(anzahl * 3), zufall = new Float32Array(anzahl);
    for (let i = 0; i < anzahl; i++) {
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = Math.random() * bereich;
      zufall[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('zufall', new THREE.BufferAttribute(zufall, 1));
    this.u = {
      zeit: { value: 0 }, mitte: { value: new THREE.Vector3() }, bereich: { value: bereich }, wind: { value: new THREE.Vector3(...wind) },
      farbe: { value: new THREE.Color(farbe) }, groesse: { value: groesse }, wirbel: { value: wirbel }, staerke: { value: staerke }, funkeln: { value: funkeln },
    };
    this.punkte = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: `attribute float zufall; uniform float zeit, bereich, groesse, wirbel, staerke, funkeln; uniform vec3 mitte, wind; varying float vA;
        void main(){
          vec3 p = position + wind * zeit * (.6 + zufall * .8);
          p += vec3(sin(zeit*.7 + zufall*40.), sin(zeit*.5 + zufall*70.) * .6, cos(zeit*.6 + zufall*55.)) * wirbel;
          p = mod(p - mitte, bereich) - bereich * .5 + mitte;
          vec4 mv = viewMatrix * vec4(p, 1.);
          float d = -mv.z;
          vA = staerke * smoothstep(bereich*.5, bereich*.25, length(p - mitte)) * smoothstep(1., 4., d) * mix(1., .35 + .65*sin(zeit*(3.+zufall*6.) + zufall*90.), funkeln);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = max(1.3, groesse * (.5 + zufall) * projectionMatrix[1][1] * 500. / max(d, .4));
        }`,
      fragmentShader: `uniform vec3 farbe; varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(farbe, max(vA, 0.) * smoothstep(1., .1, r)); }`,
      transparent: true, depthWrite: false, blending: additiv ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    this.punkte.frustumCulled = false;
    szene.add(this.punkte);
  }

  update(dt, ort) {
    this.u.zeit.value += dt;
    this.u.mitte.value.copy(ort);
  }
}

// ------------------------------------------------------------- Figuren verdichten
// Fasst starre Teile gleichen Materials innerhalb eines Gelenks zusammen.
// Alles, worauf der Besitzer (Spieler, Gegner) selbst zugreift, bleibt einzeln.
export function verdichten(wurzel, besitzer) {
  const benutzt = new Set();
  const gesehen = new Set();
  const suchen = (w, tiefe) => {
    if (!w || typeof w !== 'object' || gesehen.has(w) || tiefe > 6 || ArrayBuffer.isView(w)) return;
    gesehen.add(w);
    if (w.isObject3D) {
      benutzt.add(w);
      suchen(w.userData, tiefe + 1);
      return;
    }
    if (w.isMaterial || w.isBufferGeometry || w.isTexture || w.isVector3) return;
    const werte = w instanceof Map || w instanceof Set ? [...w.values()] : Object.entries(w).filter(([k]) => !['level', 'spiel', 'szene'].includes(k)).map(([, v]) => v);
    for (const v of werte) suchen(v, tiefe + 1);
  };
  suchen(besitzer, 0);
  const gelenke = [];
  wurzel.traverse((o) => gelenke.push(o));
  for (const g of gelenke) {
    const gruppen = new Map();
    for (const o of g.children) {
      if (!o.isMesh || o.isInstancedMesh || o.children.length || !o.visible || benutzt.has(o) || Object.keys(o.userData).length) continue;
      if (Array.isArray(o.material) || o.material.transparent || !o.geometry.attributes.uv || !o.geometry.attributes.normal) continue;
      const k = o.material.uuid + o.castShadow + o.receiveShadow;
      if (!gruppen.has(k)) gruppen.set(k, []);
      gruppen.get(k).push(o);
    }
    for (const liste of gruppen.values()) {
      if (liste.length < 2) continue;
      const geos = liste.map((o) => {
        o.updateMatrix();
        const geo = o.geometry.clone();
        for (const n of Object.keys(geo.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') geo.deleteAttribute(n);
        geo.clearGroups();
        if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
        return geo.applyMatrix4(o.matrix);
      });
      const m = new THREE.Mesh(mergeGeometries(geos, false), liste[0].material);
      m.castShadow = liste[0].castShadow;
      m.receiveShadow = liste[0].receiveShadow;
      for (const x of geos) x.dispose();
      for (const o of liste) g.remove(o);
      g.add(m);
    }
  }
}

// ------------------------------------------------------------- Bodenspiegel
// Echte Spiegelung auf nassem, poliertem Boden: Die Szene wird von unten
// gespiegelt gerendert und additiv, rau verwischt und fleckig aufgelegt.
const spiegelShader = {
  name: 'Bodenspiegel',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, staerke: { value: 0.5 } },
  vertexShader: `
    uniform mat4 textureMatrix; varying vec4 vS; varying vec3 vW;
    void main() {
      vS = textureMatrix * vec4(position, 1.0);
      vW = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float staerke; varying vec4 vS; varying vec3 vW;
    float h(vec2 p) { p = fract(p * vec2(127.13, 311.71)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
    void main() {
      vec3 zurKamera = cameraPosition - vW;
      float weit = length(zurKamera);
      float flach = 1.0 - clamp(zurKamera.y / weit, 0.0, 1.0);
      float nass = smoothstep(0.32, 0.68, n(vW.xz * 0.33) * 0.65 + n(vW.xz * 1.4) * 0.35);
      float rau = mix(1.0, 0.22, nass);
      vec2 uv = vS.xy / vS.w + (vec2(n(vW.xz * 5.0), n(vW.zx * 5.0 + 9.0)) - 0.5) * 0.007 * rau;
      vec3 summe = vec3(0.0);
      float gewicht = 0.0;
      for (int i = -4; i <= 4; i++) {
        float k = float(i), g = exp(-k * k * 0.12);
        vec2 v = vec2((h(floor(gl_FragCoord.xy) * 0.013 + k) - 0.5) * 0.004, k * 0.0055) * rau;
        summe += min(texture2D(tDiffuse, uv + v).rgb, vec3(3.0)) * g;
        gewicht += g;
      }
      float fresnel = 0.1 + 0.9 * pow(flach, 3.5);
      gl_FragColor = vec4(summe / gewicht * staerke * fresnel * mix(0.4, 1.0, nass) * exp(-weit * 0.012), 1.0);
    }`,
};

export function bodenSpiegel(szene, x0, x1, z0, z1, y, staerke = 0.6) {
  const b = Math.min(2048, Math.round(window.innerWidth * 0.75)), h = Math.min(1152, Math.round(window.innerHeight * 0.75));
  const s = new Reflector(new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0)), { textureWidth: b, textureHeight: h, multisample: 4, shader: spiegelShader });
  s.material.uniforms.staerke.value = staerke;
  s.material.transparent = true;
  s.material.depthWrite = false;
  s.material.blending = THREE.AdditiveBlending;
  s.rotation.x = -Math.PI / 2;
  s.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  s.renderOrder = -1;
  s.userData.dynamisch = true;
  szene.add(s);
  return s;
}

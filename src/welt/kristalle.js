import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rauschen3, weltUV, STIMMUNG } from './grafik.js';
import { zufallsGenerator } from './texturen.js';
import { spiele } from '../kern/audio.js';

// ---------------------------------------------------------------------------
// Bausteine der Kristallhöhlen: leuchtende Kristalle, Felsinseln, Felspfade,
// Höhlenschalen, Fluss und Wasserfälle sowie instabile Kristallfelder.
// ---------------------------------------------------------------------------

export const TUERKIS = 0x1fe0c4;
export const VIOLETT = 0x9a3cff;

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const glatt = (a, b, x) => {
  const t = klemme((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const OBEN = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------- Material
// Geschliffene Flächen, die von innen leuchten: helle Kanten, Schlieren mit
// Tiefenversatz im Inneren, zum Fuß hin kräftiger. uv.x läuft je Fläche von
// Kante zu Kante, uv.y von unten nach oben.
export function kristallMaterial(farbe, staerke = 1) {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(farbe).lerp(new THREE.Color(0xffffff), 0.12), emissive: farbe, emissiveIntensity: staerke, roughness: 0.08, metalness: 0.15, envMapIntensity: 1.8 });
  m.onBeforeCompile = (s) => {
    s.uniforms.kZeit = STIMMUNG.zeit;
    s.vertexShader = 'varying vec3 vKOrt; varying vec2 vKUv; flat varying vec3 vKFl;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vKOrt = (modelMatrix * vec4(transformed, 1.0)).xyz; vKUv = uv; vKFl = floor(normal * 40. + .5);`);
    s.fragmentShader = `varying vec3 vKOrt; varying vec2 vKUv; flat varying vec3 vKFl; uniform float kZeit;
      float kH(vec3 p){ p = fract(p * vec3(.1031,.1130,.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
      float kN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(mix(kH(i),kH(i+vec3(1,0,0)),f.x),mix(kH(i+vec3(0,1,0)),kH(i+vec3(1,1,0)),f.x),f.y),mix(mix(kH(i+vec3(0,0,1)),kH(i+vec3(1,0,1)),f.x),mix(kH(i+vec3(0,1,1)),kH(i+vec3(1,1,1)),f.x),f.y),f.z); }
      ` + s.fragmentShader.replace('#include <emissivemap_fragment>', `
      {
        vec3 blick = normalize(vKOrt - cameraPosition);
        float kante = smoothstep(.07, .0, min(vKUv.x, 1. - vKUv.x));
        float rand = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);
        vec3 q = vKOrt * vec3(1.5, .55, 1.5);
        float innen = kN(q + blick * .9) * .55 + kN(q * 2.3 + blick * 2.2) * .45;
        float schliere = pow(1. - abs(innen * 2. - 1.), 5.);
        float puls = .88 + .12 * sin(kZeit * 1.3 + vKOrt.x * .35 + vKOrt.z * .27);
        float flaeche = kH(vKFl + 3.7); flaeche = .1 + 1.05 * flaeche * flaeche;
        float glut = (mix(1., .22, smoothstep(0., .9, vKUv.y)) + innen * innen * .7) * flaeche;
        totalEmissiveRadiance *= (glut * .55 + rand * .35) * puls;
        totalEmissiveRadiance += (emissive * .55 + .16 * max(emissive.r, max(emissive.g, emissive.b))) * (kante * .42 + schliere * .2) * puls;
        diffuseColor.rgb *= .3 + innen * .4;
      }`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // Die eigenen Lichtquellen sitzen im Kristall – kein greller Glanzpunkt
        reflectedLight.directSpecular *= .06;`);
  };
  m.customProgramCacheKey = () => 'geokern-kristall';
  return m;
}

// Einzelner Kristall: unregelmäßiges Prisma mit schräg geschliffener Spitze
export function kristallGeo(radius, hoehe, zufall = Math.random, seiten = 6) {
  const p = [], uv = [];
  const ring = (y, r) => Array.from({ length: seiten }, (_, i) => {
    const w = ((i + versatz[i]) / seiten) * Math.PI * 2;
    return [Math.cos(w) * r * form[i], y + (y > 0 ? schliff[i] * radius : 0), Math.sin(w) * r * form[i]];
  });
  const versatz = Array.from({ length: seiten }, () => (zufall() - 0.5) * 0.45);
  const form = Array.from({ length: seiten }, () => 0.82 + zufall() * 0.3);
  const schliff = Array.from({ length: seiten }, () => (zufall() - 0.5) * 1.1);
  const schulter = hoehe * (0.6 + zufall() * 0.16);
  const a = ring(0, radius * 0.72), b = ring(schulter, radius);
  const s = [(zufall() - 0.5) * radius * 0.7, hoehe, (zufall() - 0.5) * radius * 0.7];
  const punkt = (o, u, v) => {
    p.push(...o);
    uv.push(u, v);
  };
  for (let i = 0; i < seiten; i++) {
    const j = (i + 1) % seiten, v = schulter / hoehe;
    punkt(a[i], 0, 0); punkt(b[i], 0, v); punkt(b[j], 1, v);
    punkt(a[i], 0, 0); punkt(b[j], 1, v); punkt(a[j], 1, 0);
    punkt(b[i], 0, v); punkt(s, 0.5, 1); punkt(b[j], 1, v);
    punkt(a[i], 0, 0); punkt(a[j], 1, 0); punkt([0, -radius * 0.6, 0], 0.5, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// Gruppe aus einem großen und mehreren kleinen Kristallen als eine Geometrie,
// ausgerichtet entlang „normal“ (Boden, Wand oder Decke)
export function kristallGruppe({ hoehe = 3, radius = 0.5, anzahl = 6, normal = OBEN, spreiz = 0.75, saat = 1 } = {}) {
  const z = zufallsGenerator(saat);
  const q = new THREE.Quaternion().setFromUnitVectors(OBEN, normal.clone().normalize());
  const teile = [];
  for (let i = 0; i < anzahl; i++) {
    const k = i === 0 ? 1 : 0.28 + z() * 0.5;
    const w = i * 2.4 + z() * 0.8, ab = i === 0 ? 0 : radius * (0.4 + Math.sqrt(i) * 0.42);
    const g = kristallGeo(radius * (0.45 + k * 0.55), hoehe * k, z);
    const neig = i === 0 ? (z() - 0.5) * 0.25 : spreiz * (0.35 + z() * 0.65);
    const lage = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(w) * neig, 0, -Math.cos(w) * neig));
    // Die Füße laufen im Untergrund zusammen, damit die Gruppe verwachsen wirkt
    g.translate(0, -hoehe * k * 0.16 - radius * 0.35, 0).applyQuaternion(lage).translate(Math.cos(w) * ab, 0, Math.sin(w) * ab);
    teile.push(g);
  }
  const g = mergeGeometries(teile, false);
  for (const t of teile) t.dispose();
  return g.applyQuaternion(q);
}

// ------------------------------------------------------------- Fels
const grat = (x, y, z) => 1 - Math.abs(rauschen3(x, y, z));

// Felsinsel mit ebener, begehbarer Oberseite; darunter zerklüftet und sich
// verjüngend. Die sichtbare Kante liegt immer etwas außerhalb des Rechtecks.
export function felsinsel(x0, x1, z0, z1, y, tiefe, { schwund = 0.35, ausschlag = 1, kachel = 7 } = {}) {
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, hx = Math.abs(x1 - x0) / 2, hz = Math.abs(z1 - z0) / 2;
  const umfang = klemme(Math.round((hx + hz) * 2.6), 40, 130);
  const lagen = klemme(Math.round(tiefe / 1.5), 5, 20);
  const p = [], index = [];
  const rand = Array.from({ length: umfang }, (_, i) => {
    const w = (i / umfang) * Math.PI * 2, c = Math.cos(w), s = Math.sin(w);
    const k = 1 / Math.max(Math.abs(c), Math.abs(s));
    return [c * k * hx, s * k * hz, c, s];
  });
  // Oberseite: Mittelpunkt und Ringe nach außen
  p.push(mx, y, mz);
  const ringe = [0.35, 0.7, 0.96];
  for (const r of ringe) for (const [x, z] of rand) p.push(mx + x * r, y - Math.abs(rauschen3((mx + x * r) * 0.9, 3, (mz + z * r) * 0.9)) * 0.07, mz + z * r);
  for (let l = 0; l <= lagen; l++) {
    const t = l / lagen;
    for (const [x, z, c, s] of rand) {
      const wx = mx + x, wz = mz + z, wy = y - t * tiefe;
      const n = grat(wx * 0.22, wy * 0.3, wz * 0.22) * 1.5 + rauschen3(wx * 0.6, wy * 0.8, wz * 0.6) * 0.7;
      const aus = (0.15 + Math.max(0, n) * ausschlag * (0.25 + t * 1.1)) * (l === 0 ? 0.45 : 1);
      const k = 1 - schwund * t * t;
      p.push(mx + x * k + c * aus, l === 0 ? y - 0.03 - Math.max(0, n) * 0.08 : wy + rauschen3(wx * 0.4, wy, wz * 0.4) * 0.35, mz + z * k + s * aus);
    }
  }
  for (let i = 0; i < umfang; i++) index.push(0, 1 + ((i + 1) % umfang), 1 + i);
  for (let r = 0; r < ringe.length + lagen; r++) for (let i = 0; i < umfang; i++) {
    const j = (i + 1) % umfang, a = 1 + r * umfang;
    index.push(a + i, a + j, a + umfang + i, a + j, a + umfang + j, a + umfang + i);
  }
  return fertig(p, index, kachel, true);
}

// Gemeinsamer Abschluss: Bruchkanten durch flache Normalen, Textur nach Weltort
function fertig(p, index, kachel, facetten = false) {
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(index);
  if (!facetten) g.computeVertexNormals();
  g = g.toNonIndexed();
  if (facetten) g.computeVertexNormals();
  // Je Dreieck nur eine Projektionsrichtung, sonst verzerrt die Textur an Kanten
  const o = g.attributes.position, uv = new Float32Array(o.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < o.count; i += 3) {
    a.fromBufferAttribute(o, i);
    b.fromBufferAttribute(o, i + 1).sub(a);
    c.fromBufferAttribute(o, i + 2).sub(a).cross(b);
    const nx = Math.abs(c.x), ny = Math.abs(c.y), nz = Math.abs(c.z);
    for (let k = i; k < i + 3; k++) {
      const x = o.getX(k), y = o.getY(k), z = o.getZ(k);
      const [u, v] = ny > nx && ny > nz ? [x, z] : nx > nz ? [z, y] : [x, y];
      uv[k * 2] = u / kachel;
      uv[k * 2 + 1] = v / kachel;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// Teilt ein großes Netz in räumliche Stücke. Strahlprüfungen (Kamera, Sicht,
// Schüsse) testen dann nur die Stücke auf ihrem Weg statt der ganzen Höhle.
export function zerteilen(geo, zelle = 12) {
  const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, zellen = new Map();
  for (let i = 0; i < n; i += 3) {
    const [a, b, c] = ix ? [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)] : [i, i + 1, i + 2];
    const k = [p.getX(a) + p.getX(b) + p.getX(c), p.getY(a) + p.getY(b) + p.getY(c), p.getZ(a) + p.getZ(b) + p.getZ(c)].map((v) => Math.floor(v / 3 / zelle)).join();
    if (!zellen.has(k)) zellen.set(k, []);
    const l = zellen.get(k);
    for (const e of [a, b, c]) l.push(p.getX(e), p.getY(e), p.getZ(e));
  }
  return [...zellen.values()].map((l) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(l, 3));
    g.computeBoundingSphere();
    return g;
  });
}

// Verlauf eines Felspfades: Punkte [x, y, z, breite] → dichte Stützstellen
export function pfadPunkte(punkte, schritt = 0.6) {
  const v = punkte.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const kurve = new THREE.CatmullRomCurve3(v, false, 'centripetal');
  const n = Math.max(2, Math.ceil(kurve.getLength() / schritt));
  const aus = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, k = t * (punkte.length - 1), a = Math.min(punkte.length - 2, Math.floor(k));
    const o = kurve.getPoint(t);
    aus.push({ x: o.x, y: o.y, z: o.z, b: punkte[a][3] + (punkte[a + 1][3] - punkte[a][3]) * (k - a) });
  }
  return aus;
}

// Felspfad oder Felsbrücke entlang der Stützstellen. bogen: in der Mitte dünner
export function felspfadGeo(st, { dicke = 1.6, bogen = 1.6, kachel = 6 } = {}) {
  const p = [], index = [], quer = 12;
  st.forEach((s, i) => {
    const a = st[Math.max(0, i - 1)], b = st[Math.min(st.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
    const t = i / (st.length - 1), d = dicke + bogen * (2 * t - 1) ** 2;
    const ende = Math.min(1, Math.min(i, st.length - 1 - i) / 2 + 0.55);
    for (let j = 0; j < quer; j++) {
      // 0–5 Oberseite von links nach rechts, 6–11 Unterseite zurück
      let q, h;
      if (j < 6) {
        q = (j / 5) * 2 - 1;
        h = -Math.abs(rauschen3(s.x * 0.8 + q * 2, 5, s.z * 0.8)) * 0.07 - (Math.abs(q) > 0.9 ? 0.05 : 0);
      } else {
        const w = ((j - 5) / 7) * Math.PI;
        q = Math.cos(w) * 1.02;
        h = -Math.sin(w) * d * (0.8 + rauschen3(s.x * 0.5, j, s.z * 0.5) * 0.45) * ende - 0.2;
      }
      const rand = Math.abs(q) > 0.9 ? 0.16 + Math.max(0, rauschen3(s.x * 0.7, q * 4 + j, s.z * 0.7)) * 0.4 : 0;
      const k = q * (s.b / 2) + Math.sign(q) * rand;
      p.push(s.x + nx * k, s.y + h, s.z + nz * k);
    }
  });
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < quer; j++) {
    const a = i * quer + j, b = i * quer + ((j + 1) % quer);
    index.push(a, a + quer, b, b, a + quer, b + quer);
  }
  for (const [o, um] of [[0, false], [(st.length - 1) * quer, true]]) for (let j = 1; j < quer - 1; j++) index.push(...(um ? [o, o + j + 1, o + j] : [o, o + j, o + j + 1]));
  const g = fertig(p, index, kachel);
  // Umlaufsinn prüfen: die Oberseite muss nach oben zeigen
  if (g.attributes.normal.getY((quer * Math.floor(st.length / 2) + 2) * 6) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    g.dispose();
    return fertig(p, index, kachel);
  }
  return g;
}

// Große Höhle, von innen gesehen. frei(x,y,z) liefert 0…1: 0 = glatt (Öffnung),
// loch(x,y,z) = true schneidet Durchgänge aus.
export function hoehlenschale({ x, y, z, rx, ry, rz, runde = 3, tief = 6, breit = 210, hoch = 110, loch = null, frei = null, kachel = 7 }) {
  const p = [], index = [];
  const pot = (v) => Math.pow(Math.abs(v), runde);
  for (let j = 0; j <= hoch; j++) for (let i = 0; i <= breit; i++) {
    const w = ((i % breit) / breit) * Math.PI * 2, h = (j / hoch) * Math.PI;
    const c = [Math.sin(h) * Math.cos(w), Math.cos(h), Math.sin(h) * Math.sin(w)];
    const k = Math.pow(pot(c[0]) + pot(c[1]) + pot(c[2]), -1 / runde);
    const wx = x + c[0] * k * rx, wy = y + c[1] * k * ry, wz = z + c[2] * k * rz;
    // Pfeiler, Überhänge und Gesimse
    let n = grat(wx * 0.035, wy * 0.022, wz * 0.035) ** 2 * 1.1 + rauschen3(wx * 0.09, wy * 0.07, wz * 0.09) * 0.45;
    n += grat(wx * 0.17, wy * 0.13, wz * 0.17) * 0.42 + rauschen3(wx * 0.38, wy * 0.3, wz * 0.38) * 0.2;
    const e = Math.max(0, n) * tief * (frei ? frei(wx, wy, wz) : 1);
    // Seitlicher Versatz bricht das gleichmäßige Netz zu unregelmäßigen Bruchflächen auf
    const s = e > 0.4 && i % breit ? 0.95 : 0;
    p.push(wx - c[0] * e + rauschen3(wx * 0.9, wy * 0.9, wz * 0.9 + 9) * s, wy - c[1] * e * 0.7 + rauschen3(wx * 0.8 + 5, wy * 0.8, wz * 0.8) * s, wz - c[2] * e + rauschen3(wx * 0.9, wy * 0.9 + 7, wz * 0.9) * s);
  }
  for (let j = 0; j < hoch; j++) for (let i = 0; i < breit; i++) {
    const a = j * (breit + 1) + i, b = a + breit + 1;
    for (const d of [[a, a + 1, b], [a + 1, b + 1, b]]) {
      if (loch) {
        const m = [0, 1, 2].map((k) => (p[d[0] * 3 + k] + p[d[1] * 3 + k] + p[d[2] * 3 + k]) / 3);
        if (loch(...m)) continue;
      }
      index.push(...d);
    }
  }
  return innenRichten(p, index, kachel, (i) => [x - p[i * 3], y - p[i * 3 + 1], z - p[i * 3 + 2]]);
}

// Röhrenförmiger Gang von a nach b (nach innen sichtbar), mit Felsrelief
export function hoehlengang(a, b, rx, ry, { tief = 1.4, kachel = 8, trichter = 0 } = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B);
  const r = B.clone().sub(A).normalize(), q = new THREE.Vector3(-r.z, 0, r.x).normalize();
  const laengs = Math.max(6, Math.round(l / 0.9)), um = 44, p = [], index = [];
  for (let i = 0; i <= laengs; i++) {
    const t = i / laengs, o = A.clone().lerp(B, t), weit = 1 + trichter * (2 * t - 1) ** 4;
    for (let j = 0; j <= um; j++) {
      const w = ((j % um) / um) * Math.PI * 2, c = Math.cos(w), s = Math.sin(w);
      const x = o.x + q.x * c * rx * weit, y = o.y + s * ry * weit, z = o.z + q.z * c * rx * weit;
      const n = (grat(x * 0.24, y * 0.26, z * 0.24) - 0.45) * 1.5 + rauschen3(x * 0.7, y * 0.7, z * 0.7) * 0.4;
      const e = n * tief;
      p.push(x - q.x * c * e, y - s * e, z - q.z * c * e);
    }
  }
  for (let i = 0; i < laengs; i++) for (let j = 0; j < um; j++) {
    const k = i * (um + 1) + j;
    index.push(k, k + 1, k + um + 1, k + 1, k + um + 2, k + um + 1);
  }
  return innenRichten(p, index, kachel, (i) => {
    const o = A.clone().lerp(B, Math.floor(i / (um + 1)) / laengs);
    return [o.x - p[i * 3], o.y - p[i * 3 + 1], o.z - p[i * 3 + 2]];
  });
}

function innenRichten(p, index, kachel, zurMitte) {
  const V = (i) => new THREE.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  const m = Math.floor(index.length / 6) * 3;
  const [a, b, c] = [index[m], index[m + 1], index[m + 2]];
  const n = V(b).sub(V(a)).cross(V(c).sub(V(a)));
  if (n.dot(new THREE.Vector3(...zurMitte(a))) < 0) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  return fertig(p, index, kachel, true);
}

// Natürlicher Felsbogen von a nach b
export function felsbogen(a, b, hoehe, dicke, { kachel = 9 } = {}) {
  const st = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    st.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * hoehe, a[2] + (b[2] - a[2]) * t));
  }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(st), 56, 1, 18, false);
  const pos = g.attributes.position, nrm = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = Math.floor(i / 19) / 56, d = dicke * (0.75 + (2 * t - 1) ** 2 * 1.5);
    const e = d - 1 + (grat(x * 0.16, y * 0.2, z * 0.16) * 0.55 + rauschen3(x * 0.5, y * 0.5, z * 0.5) * 0.22) * d;
    pos.setXYZ(i, x + nrm.getX(i) * e, y + nrm.getY(i) * e * 0.7, z + nrm.getZ(i) * e);
  }
  const kantig = g.toNonIndexed();
  g.dispose();
  kantig.computeVertexNormals();
  return weltUV(kantig, kachel);
}

// ------------------------------------------------------------- Wasser
export const NEBEL = { nebelFarbe: { value: new THREE.Color() }, nebelDichte: { value: 0 } };
export const WASSER_RAUSCHEN = `
  float h2(vec2 p){ p = fract(p * vec2(127.13, 311.71)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y); }`;

export function wasserNebel(nebel) {
  NEBEL.nebelFarbe.value.copy(nebel.color);
  NEBEL.nebelDichte.value = nebel.density;
}

// Leuchtend türkiser Fluss. tiefe(x,z) = Wassertiefe, verlauf(z) = Flussmitte x.
export function flussBauen(x0, x1, z0, z1, y, tiefe, verlauf) {
  const nx = Math.round((x1 - x0) / 1.3), nz = Math.round(Math.abs(z1 - z0) / 1.3);
  const g = new THREE.PlaneGeometry(x1 - x0, Math.abs(z1 - z0), nx, nz).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const p = g.attributes.position, t = new Float32Array(p.count), lauf = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    t[i] = tiefe(p.getX(i), p.getZ(i));
    lauf[i] = p.getX(i) - verlauf(p.getZ(i));
  }
  g.setAttribute('tiefe', new THREE.BufferAttribute(t, 1));
  g.setAttribute('lauf', new THREE.BufferAttribute(lauf, 1));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { zeit: STIMMUNG.zeit, ...NEBEL },
    vertexShader: `attribute float tiefe; attribute float lauf; varying float vT; varying vec2 vF; varying vec3 vW;
      void main(){ vT = tiefe; vF = vec2(lauf, position.z); vW = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.); }`,
    fragmentShader: `uniform float zeit, nebelDichte; uniform vec3 nebelFarbe; varying float vT; varying vec2 vF; varying vec3 vW; ${WASSER_RAUSCHEN}
      float welle(vec2 p){ return n2(p*vec2(.9,.32)+vec2(0.,zeit*1.1))*.5 + n2(p*vec2(2.1,.8)+vec2(zeit*.2,zeit*2.1))*.32 + n2(p*vec2(4.6,2.)+vec2(-zeit*.3,zeit*3.))*.18; }
      void main(){
        if (vT < -.15) discard;
        float w = welle(vF), e = .12;
        vec3 n = normalize(vec3(w - welle(vF+vec2(e,0.)), .22, w - welle(vF+vec2(0.,e))));
        vec3 v = normalize(cameraPosition - vW);
        float fr = pow(1. - max(dot(n, v), 0.), 3.5);
        vec3 grund = mix(vec3(.02,.42,.40), vec3(.004,.10,.14), smoothstep(0., 3.4, vT));
        vec3 himmel = mix(vec3(.05,.20,.26), vec3(.20,.10,.38), n2(vW.xz*.045));
        vec3 c = mix(grund, himmel, .18 + fr * .65);
        float glanz = pow(max(dot(reflect(-v, n), normalize(vec3(.15,.8,-.55))), 0.), 60.);
        c += vec3(.55,.95,.95) * glanz * .8;
        float strom = smoothstep(.60, .80, w) * smoothstep(5.5, .5, abs(vF.x) * .35 + .5);
        float ufer = smoothstep(.75, .0, vT + (w - .5) * .9);
        float gischt = clamp(strom * .55 + ufer * .75, 0., 1.) * (.45 + n2(vF * 5. + vec2(0., zeit * 3.4)) * .75);
        c = mix(c, vec3(.55,.86,.86), clamp(gischt, 0., .85));
        float d = length(cameraPosition - vW);
        c = mix(nebelFarbe, c, exp(-nebelDichte * nebelDichte * d * d));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.userData.dynamisch = true;
  return m;
}

// Wasserfall als gebogene, fließende Fläche
export function wasserfall(x, yOben, z, breite, hoehe, drehung = 0, wurf = 1.2) {
  const g = new THREE.PlaneGeometry(breite, hoehe, 10, 18);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, 0.5 - p.getY(i) / hoehe), q = p.getX(i);
    p.setXYZ(i, q * (1 + t * 0.35), -t * hoehe, wurf * Math.sqrt(t) + Math.cos((q / breite) * Math.PI) * 0.5);
  }
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { zeit: STIMMUNG.zeit, ...NEBEL, form: { value: new THREE.Vector2(breite, hoehe) } },
    vertexShader: `varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vW = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.); }`,
    fragmentShader: `uniform float zeit, nebelDichte; uniform vec3 nebelFarbe; uniform vec2 form; varying vec2 vU; varying vec3 vW; ${WASSER_RAUSCHEN}
      void main(){
        vec2 p = vec2(vU.x * form.x, vU.y * form.y);
        float s = n2(vec2(p.x*3.2, p.y*.22 + zeit*2.6))*.5 + n2(vec2(p.x*8., p.y*.5 + zeit*4.2))*.32 + n2(vec2(p.x*1.1, p.y*.12+zeit*1.6))*.3;
        float rand = smoothstep(0., .16, vU.x + (s-.5)*.12) * smoothstep(0., .16, 1.-vU.x + (s-.5)*.12);
        float a = rand * smoothstep(.22, .72, s) * smoothstep(0., .1, vU.y + .03) * .85;
        vec3 c = mix(vec3(.10,.42,.46), vec3(.75,.96,1.), smoothstep(.4,.9,s));
        float d = length(cameraPosition - vW);
        c = mix(nebelFarbe, c, exp(-nebelDichte*nebelDichte*d*d));
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  m.position.set(x, yOben, z);
  m.rotation.y = drehung;
  m.userData.dynamisch = true;
  return m;
}

// ------------------------------------------------------------- Instabile Kristalle
// Zünden bei Annäherung oder Beschuss: anschwellendes Flackern, dann Explosion.
// Sie reißen Nachbarn mit und treffen auch Gegner.
export class InstabilerKristall {
  constructor(level, ort, { farbe = VIOLETT, hoehe = 1.8, saat = 1 } = {}) {
    this.level = level;
    this.ort = ort.clone();
    this.farbe = farbe;
    this.mat = kristallMaterial(farbe, 1);
    this.takt = saat * 1.7;
    const g = (this.gruppe = new THREE.Group());
    g.position.copy(ort);
    g.userData.dynamisch = true;
    this.mesh = new THREE.Mesh(kristallGruppe({ hoehe, radius: hoehe * 0.17, anzahl: 7, spreiz: 0.8, saat }), this.mat);
    this.mesh.castShadow = true;
    this.mesh.userData.ziel = this;
    this.risse = new THREE.Mesh(new THREE.RingGeometry(0.3, 3.4, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.risse.position.y = 0.06;
    g.add(this.mesh, this.risse);
    level.szene.add(g);
    level.trefferObjekte.push(this.mesh);
    this.zuendung = -1;
    this.weg = false;
  }

  schaden() {
    if (this.weg) return null;
    this.zuenden(0.55);
    return 'schwach';
  }

  zuenden(verzug = 0.95) {
    if (this.weg) return;
    if (this.zuendung < 0) spiele('warnung');
    this.zuendung = this.zuendung < 0 ? verzug : Math.min(this.zuendung, verzug);
  }

  update(dt, spieler) {
    if (this.weg) return;
    const t = this.level.zeit;
    if (this.zuendung < 0) {
      this.mat.emissiveIntensity = 1.1 + Math.max(0, Math.sin(t * 5 + this.takt) * Math.sin(t * 13 + this.takt)) * 1.4;
      if (!spieler.tot && spieler.position.distanceTo(this.ort) < 2.5) this.zuenden();
      return;
    }
    this.zuendung -= dt;
    const a = klemme(1 - this.zuendung, 0, 1);
    this.mat.emissiveIntensity = 1.5 + a * 5 + Math.sin(t * 50) * 1.2;
    this.mesh.position.set(Math.sin(t * 71) * 0.05 * a, 0, Math.cos(t * 63) * 0.05 * a);
    this.risse.material.opacity = 0.16 + Math.abs(Math.sin(t * 16)) * 0.24;
    if (this.zuendung <= 0) this.sprengen(spieler);
  }

  sprengen(spieler) {
    const L = this.level, o = this.ort.clone().setY(this.ort.y + 0.8), fx = L.spiel.effekte;
    this.entfernen();
    fx.explosion(o, this.farbe, 1.5);
    fx.partikelAusstossen(o, 44, { farbe: this.farbe, tempo: 11, leben: 0.9, groesse: 0.14 });
    L.spiel.kamera.schuetteln(0.4);
    spiele('explosion');
    if (spieler.position.distanceTo(this.ort) < 3.5) L.spielerVerletzen(spieler, 24, this.ort, 7);
    L.flaechenSchaden(o, 4, 120);
    for (const k of L.instabil) if (!k.weg && k !== this && k.ort.distanceTo(this.ort) < 5) k.zuenden(0.3);
  }

  entfernen() {
    this.weg = true;
    this.level.szene.remove(this.gruppe);
    this.level.trefferObjekte = this.level.trefferObjekte.filter((m) => m !== this.mesh);
    this.mesh.geometry.dispose();
    this.risse.geometry.dispose();
    this.risse.material.dispose();
    this.mat.dispose();
  }
}

// Resonanzfeld: Kristalladern im Boden laden sich im festen Takt auf und
// entladen sich. Nur im Augenblick der Entladung gefährlich.
export class Resonanzfeld {
  constructor(level, x, y, z, radius, takt = 0, farbe = TUERKIS) {
    this.level = level;
    this.ort = new THREE.Vector3(x, y, z);
    this.radius = radius;
    this.takt = takt;
    this.farbe = farbe;
    this.u = { zeit: STIMMUNG.zeit, ladung: { value: 0 }, stoss: { value: 0 }, farbe: { value: new THREE.Color(farbe) } };
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 56).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU = uv * 2. - 1.; vW = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.); }',
      fragmentShader: `uniform float zeit, ladung, stoss; uniform vec3 farbe; varying vec2 vU; varying vec3 vW; ${WASSER_RAUSCHEN}
        void main(){ float r = length(vU); if (r > 1.) discard;
          float a = abs(n2(vW.xz*1.3) - .5) , b = abs(n2(vW.xz*2.9+7.) - .5);
          float ader = smoothstep(.06, .0, a) + smoothstep(.05, .0, b) * .5;
          float ring = smoothstep(.05, .0, abs(r - ladung)) * step(.01, ladung);
          float rand = smoothstep(.90,.97,r) * smoothstep(1.,.985,r);
          float k = ader * (.22 + ladung * 1.1) + ring * .8 + rand * (.25 + ladung * .8) + stoss * (1.1 + ader);
          gl_FragColor = vec4(farbe * k * (1. - r * .25), 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.mesh.position.set(x, y + 0.045, z);
    this.mesh.userData.dynamisch = true;
    level.szene.add(this.mesh);
    this.entladen = false;
  }

  update(dt, spieler) {
    const t = (this.level.zeit + this.takt) % 4.4;
    this.u.ladung.value = klemme((t - 2.2) / 1.7, 0, 1);
    this.u.stoss.value = t > 3.9 ? 1 - (t - 3.9) / 0.5 : 0;
    if (t < 3.9) {
      this.entladen = false;
      return;
    }
    if (this.entladen) return;
    this.entladen = true;
    const p = spieler.position, d = Math.hypot(p.x - this.ort.x, p.z - this.ort.z);
    if (d < 26) {
      this.level.spiel.effekte.partikelAusstossen(this.ort.clone().setY(this.ort.y + 0.3), 34, { farbe: this.farbe, tempo: 7, leben: 0.6, groesse: 0.1, schwerkraft: 3 });
      this.level.spiel.effekte.blitz(this.ort.clone().setY(this.ort.y + 1.5), this.farbe, 16, 0.3, 12);
      spiele('schild');
    }
    if (d < this.radius && Math.abs(p.y - this.ort.y) < 1.2) this.level.spielerVerletzen(spieler, 16, this.ort, 0);
  }
}

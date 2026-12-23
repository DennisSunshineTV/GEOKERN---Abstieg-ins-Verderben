import * as THREE from 'three';
import { felsbrocken, weltUV } from './grafik.js';

// ---------------------------------------------------------------------------
// Requisiten, die in mehreren Leveln vorkommen. Reine Kulisse ohne Kollision –
// Laufwege und Deckungen legen weiterhin die Level selbst fest.
// ---------------------------------------------------------------------------

export function dazu(eltern, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, schatten = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = schatten;
  m.receiveShadow = true;
  eltern.add(m);
  return m;
}

const quader = (b, h, t) => new THREE.BoxGeometry(b, h, t);

// Seitenprofil (z, y) quer zur Fahrtrichtung aufgezogen
function profil(form, breite) {
  const g = new THREE.ExtrudeGeometry(form, { depth: breite - 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 8 });
  return g.rotateY(-Math.PI / 2).translate(breite / 2 - 0.06, 0, 0);
}

// Limousine der Forschungsstadt; Front zeigt nach +z
export function auto(M, lack, licht) {
  const g = new THREE.Group();
  const k = new THREE.Shape();
  k.moveTo(-2.1, 0.36);
  k.lineTo(-2.12, 0.86);
  k.lineTo(-1.95, 0.98);
  k.lineTo(-1.4, 1.02);
  k.lineTo(0.95, 0.99);
  k.lineTo(1.85, 0.84);
  k.lineTo(2.1, 0.7);
  k.lineTo(2.1, 0.36);
  k.lineTo(1.87, 0.36);
  k.absarc(1.4, 0.38, 0.46, 0, Math.PI, false);
  k.lineTo(-0.94, 0.3);
  k.absarc(-1.4, 0.38, 0.46, 0, Math.PI, false);
  k.lineTo(-2.1, 0.36);
  const rumpf = dazu(g, profil(k, 1.86), lack);
  const f = new THREE.Shape([[-1.62, 0.98], [-1.2, 1.44], [0.1, 1.5], [0.98, 0.96]].map((p) => new THREE.Vector2(...p)));
  const kabine = dazu(g, profil(f, 1.56), M.scheibe);
  const d = new THREE.Shape([[-1.3, 1.42], [-1.15, 1.52], [0.05, 1.57], [0.22, 1.46], [0, 1.46]].map((p) => new THREE.Vector2(...p)));
  dazu(g, profil(d, 1.6), lack);
  for (const s of [-1, 1]) {
    dazu(g, quader(0.06, 0.06, 0.92), lack, s * 0.74, 1.23, 0.6, 0.55);
    dazu(g, quader(0.07, 0.5, 0.09), lack, s * 0.77, 1.22, -0.45);
    dazu(g, quader(0.1, 0.12, 0.2), lack, s * 1.0, 1.05, 0.7);
    dazu(g, quader(0.34, 0.1, 0.05), licht, s * 0.68, 0.74, 2.15);
    dazu(g, quader(0.3, 0.1, 0.05), M.rot, s * 0.7, 0.84, -2.17);
    for (const z of [-1.4, 1.4]) {
      dazu(g, new THREE.CylinderGeometry(0.38, 0.38, 0.26, 18), M.reifen, s * 0.86, 0.38, z, 0, 0, Math.PI / 2);
      dazu(g, new THREE.CylinderGeometry(0.23, 0.2, 0.28, 8), M.metall, s * 0.87, 0.38, z, 0, 0, Math.PI / 2);
    }
  }
  dazu(g, quader(1.7, 0.16, 0.12), M.metallDunkel, 0, 0.44, 2.16);
  dazu(g, quader(1.7, 0.16, 0.12), M.metallDunkel, 0, 0.44, -2.16);
  dazu(g, quader(0.9, 0.12, 0.05), M.metallDunkel, 0, 0.62, 2.17);
  return { gruppe: g, rumpf, kabine };
}

// Schutthaufen aus Bruchstücken, Platten und Bewehrungsstahl
export function schutt(eltern, stein, stahl, x, z, radius, menge, z01, y = 0) {
  for (let i = 0; i < menge; i++) {
    const r = Math.sqrt(z01()) * radius, w = z01() * 6.28;
    const g = (0.1 + z01() * z01() * 0.5) * (1.3 - r / radius * 0.8);
    const m = dazu(eltern, z01() < 0.3 ? quader(g * 2.4, g * 0.5, g * 1.6) : felsbrocken(g), stein, x + Math.cos(w) * r, y + g * 0.3 + Math.max(0, 1 - r / radius) * radius * 0.28, z + Math.sin(w) * r);
    m.rotation.set(z01() * 0.9, z01() * 6, z01() * 0.9);
  }
  for (let i = 0; i < menge / 7; i++) {
    dazu(eltern, new THREE.CylinderGeometry(0.02, 0.02, 0.8 + z01() * 1.3, 4), stahl, x + (z01() - 0.5) * radius, y + 0.5, z + (z01() - 0.5) * radius, z01() * 1.4 - 0.7, 0, z01() * 1.4 - 0.7);
  }
}

export function fass(eltern, mat, ring, x, y, z, liegend = false) {
  const g = new THREE.Group();
  g.position.set(x, y + (liegend ? 0.36 : 0), z);
  if (liegend) g.rotation.set(0, x * 7, Math.PI / 2);
  eltern.add(g);
  dazu(g, new THREE.CylinderGeometry(0.36, 0.36, 1.05, 18), mat, 0, liegend ? 0 : 0.53, 0);
  for (const h of [0.08, 0.38, 0.7, 1.0]) dazu(g, new THREE.TorusGeometry(0.365, 0.022, 5, 18), ring, 0, h - (liegend ? 0.53 : 0), 0, Math.PI / 2, 0, 0, false);
}

// Durchhängendes Kabel zwischen zwei Punkten
export function haengekabel(eltern, mat, a, b, durchhang = 1.2, dicke = 0.03) {
  const p = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    p.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * durchhang, a[2] + (b[2] - a[2]) * t));
  }
  return dazu(eltern, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 16, dicke, 5, false), mat, 0, 0, 0, 0, 0, 0, false);
}

// Rohrbündel mit Schellen entlang einer Achse ('x' | 'y' | 'z')
export function rohrbuendel(eltern, mat, schelle, achse, x, y, z, laenge, radien, abstand = [0, 1, 0]) {
  let versatz = 0;
  for (const r of radien) {
    versatz += r;
    const m = dazu(eltern, new THREE.CylinderGeometry(r, r, laenge, 12), mat, x + abstand[0] * versatz, y + abstand[1] * versatz, z + abstand[2] * versatz, 0, 0, 0, false);
    if (achse === 'x') m.rotation.z = Math.PI / 2;
    if (achse === 'z') m.rotation.x = Math.PI / 2;
    for (let i = -laenge / 2 + 1.5; i < laenge / 2; i += 4) {
      const f = dazu(eltern, new THREE.CylinderGeometry(r * 1.28, r * 1.28, 0.16, 12), schelle, m.position.x, m.position.y, m.position.z, 0, 0, 0, false);
      f.rotation.copy(m.rotation);
      f.position[achse] += i;
    }
    versatz += r + 0.1;
  }
}

// Gliederung einer glatten Gebäudefront: Gesimse, Lisenen, Sockelzone, Dachaufbauten.
// seite: +1 = Front zeigt nach +x, -1 = nach -x
export function fassadenGliederung(eltern, M, x0, x1, z0, z1, hoehe, seite, z01) {
  const fx = seite > 0 ? x1 : x0;
  const laenge = z0 - z1, mz = (z0 + z1) / 2;
  const beton = (b, h, t) => weltUV(quader(b, h, t), 5);
  for (let y = 3.5; y < hoehe - 1; y += 3.5) dazu(eltern, beton(0.34, 0.24, laenge), M.betonHell, fx + seite * 0.12, y, mz);
  for (let z = z1 + 0.4; z <= z0; z += 6) dazu(eltern, beton(0.4, hoehe, 0.55), M.beton, fx + seite * 0.12, hoehe / 2, z);
  dazu(eltern, beton(0.7, 0.7, laenge + 0.4), M.betonHell, fx + seite * 0.1, hoehe + 0.2, mz);
  // Balkone, Klimageräte, Fallrohre
  for (let y = 3.6; y < hoehe - 3; y += 3.5) {
    for (let z = z1 + 3.4; z < z0 - 2; z += 6) {
      const w = z01();
      if (w < 0.16) {
        dazu(eltern, quader(1.1, 0.14, 2.6), M.beton, fx + seite * 0.7, y + 0.1, z);
        dazu(eltern, quader(0.05, 0.05, 2.6), M.metallDunkel, fx + seite * 1.22, y + 1.1, z);
        for (let k = -1.25; k <= 1.3; k += 0.31) dazu(eltern, quader(0.03, 0.95, 0.03), M.metallDunkel, fx + seite * 1.22, y + 0.62, z + k, 0, 0, 0, false);
        if (z01() < 0.5) dazu(eltern, new THREE.PlaneGeometry(1.5, 2.4), M.pflanze, fx + seite * 1.26, y - 0.4, z, 0, Math.PI / 2);
      } else if (w < 0.34) {
        dazu(eltern, quader(0.5, 0.6, 0.9), M.metall, fx + seite * 0.45, y + 0.5, z + 1.2);
        dazu(eltern, new THREE.CylinderGeometry(0.22, 0.22, 0.04, 14), M.metallDunkel, fx + seite * 0.72, y + 0.5, z + 1.2, 0, 0, Math.PI / 2, false);
      }
    }
  }
  dazu(eltern, new THREE.CylinderGeometry(0.09, 0.09, hoehe, 8), M.metallDunkel, fx + seite * 0.4, hoehe / 2, z1 + 1.1);
  // Dachaufbauten
  for (let i = 0; i < 4; i++) {
    const b = 1.4 + z01() * 2, h = 1 + z01() * 2.2;
    dazu(eltern, quader(b, h, b * 1.3), z01() < 0.5 ? M.metallDunkel : M.beton, fx - seite * (1.5 + z01() * 6), hoehe + h / 2, z1 + 2 + z01() * (laenge - 4));
  }
  dazu(eltern, new THREE.CylinderGeometry(0.05, 0.08, 6, 5), M.metallDunkel, fx - seite * 2, hoehe + 3, mz);
}

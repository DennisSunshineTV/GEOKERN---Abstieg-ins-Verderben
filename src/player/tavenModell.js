import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------------------------------------------------------------------------
// Taven Rhyl – prozedurales 3D-Modell nach dem Konzeptbild.
// Blickrichtung des Modells: +Z. Seine linke Seite liegt bei +X, die rechte
// bei -X. Größe: 1,87 m. Alle Gelenke sind eigene Gruppen, damit der
// Animator (tavenAnimator.js) sie frei bewegen kann.
// ---------------------------------------------------------------------------

function material() {
  return {
    panzer: new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.5, metalness: 0.45 }),
    panzerHell: new THREE.MeshStandardMaterial({ color: 0x5b5f63, roughness: 0.38, metalness: 0.7 }),
    stoff: new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.95, metalness: 0.0 }),
    mantel: new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: 0.88, metalness: 0.05, side: THREE.DoubleSide }),
    leder: new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.75, metalness: 0.1 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x9c6c38, roughness: 0.38, metalness: 0.85 }),
    kupfer: new THREE.MeshStandardMaterial({ color: 0x8c6a46, roughness: 0.32, metalness: 0.9 }),
    tuerkis: new THREE.MeshStandardMaterial({ color: 0x1fb8b2, emissive: 0x22d8d2, emissiveIntensity: 1.5, roughness: 0.3 }),
    orange: new THREE.MeshStandardMaterial({ color: 0xe06010, emissive: 0xff6a08, emissiveIntensity: 1.5, roughness: 0.3 }),
    haut: new THREE.MeshStandardMaterial({ color: 0xc58f70, roughness: 0.62, metalness: 0 }),
    haare: new THREE.MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.9 }),
    bart: new THREE.MeshStandardMaterial({ color: 0x3e2c20, roughness: 1 }),
    auge: new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 0.2 }),
    narbe: new THREE.MeshStandardMaterial({ color: 0xe0a896, roughness: 0.7 }),
    sohle: new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.95 }),
    visier: new THREE.MeshStandardMaterial({ color: 0x2a1404, emissive: 0xff7a1a, emissiveIntensity: 0.5, roughness: 0.05, metalness: 0.6 }),
    waffe: new THREE.MeshStandardMaterial({ color: 0x2d2f31, roughness: 0.45, metalness: 0.75 }),
    waffeHell: new THREE.MeshStandardMaterial({ color: 0x4a4d50, roughness: 0.35, metalness: 0.8 }),
  };
}

const box = (b, h, t, r = 0.012) => new RoundedBoxGeometry(b, h, t, 2, Math.min(r, b / 2.2, h / 2.2, t / 2.2));

function teil(eltern, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  eltern.add(m);
  return m;
}

function gelenk(eltern, name, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  eltern.add(g);
  return g;
}

function kapsel(r, laenge) {
  return new THREE.CapsuleGeometry(r, laenge, 6, 14);
}

function schlauch(eltern, punkte, mat, r = 0.011) {
  const kurve = new THREE.CatmullRomCurve3(punkte.map((p) => new THREE.Vector3(...p)));
  return teil(eltern, new THREE.TubeGeometry(kurve, 24, r, 6, false), mat);
}

// ---------------------------------------------------------------------------
// Waffen
// ---------------------------------------------------------------------------
// Waffen werden entlang +Z gebaut (Griff im Ursprung). In der Hand werden sie
// um +90° um X gedreht, so zeigt der Lauf in Richtung der Finger.

export function baueWaffe(art, m) {
  const g = new THREE.Group();
  g.name = 'waffe-' + art;
  const teile = { magazin: null, muendung: new THREE.Object3D(), leuchten: [] };

  if (art === 'pulsgewehr') {
    teil(g, box(0.07, 0.1, 0.46), m.waffe, 0, 0.055, 0.12);
    teil(g, box(0.075, 0.04, 0.3), m.waffeHell, 0, 0.115, 0.14);
    teil(g, box(0.05, 0.05, 0.14), m.waffe, 0, 0.16, 0.12); // Visier
    teil(g, new THREE.CylinderGeometry(0.012, 0.012, 0.02, 10), m.tuerkis, 0, 0.16, 0.195, Math.PI / 2);
    teil(g, new THREE.CylinderGeometry(0.02, 0.024, 0.32, 12), m.waffeHell, 0, 0.065, 0.5, Math.PI / 2);
    teil(g, box(0.06, 0.07, 0.12), m.waffe, 0, 0.065, 0.62); // Mündungsbremse
    teil(g, box(0.05, 0.12, 0.26), m.waffe, 0, 0.03, -0.2); // Schaft
    teil(g, box(0.05, 0.12, 0.05), m.waffe, 0, -0.06, 0.0, 0.25); // Griff
    teil(g, box(0.035, 0.07, 0.02), m.waffeHell, 0, -0.01, 0.06); // Abzugsbügel
    // Orangefarbene Energiezelle (wie im Konzeptbild)
    const zelle = teil(g, new THREE.CylinderGeometry(0.026, 0.026, 0.16, 14), m.orange, 0, 0.0, 0.3, Math.PI / 2);
    teile.leuchten.push(zelle);
    for (const z of [0.23, 0.3, 0.37]) teil(g, new THREE.TorusGeometry(0.028, 0.007, 6, 14), m.waffeHell, 0, 0.0, z);
    teil(g, box(0.006, 0.02, 0.16), m.orange, 0.037, 0.08, 0.2);
    teil(g, box(0.006, 0.02, 0.16), m.orange, -0.037, 0.08, 0.2);
    teile.magazin = teil(g, box(0.045, 0.13, 0.07), m.waffeHell, 0, -0.05, 0.13, 0.15);
    teile.muendung.position.set(0, 0.065, 0.7);
  } else {
    // Plasmawerfer: wuchtiger, türkisfarbene Energiezellen
    teil(g, box(0.1, 0.13, 0.4), m.waffe, 0, 0.06, 0.12);
    teil(g, box(0.11, 0.05, 0.22), m.bronze, 0, 0.14, 0.12);
    teil(g, new THREE.CylinderGeometry(0.045, 0.05, 0.26, 14), m.waffeHell, 0, 0.06, 0.42, Math.PI / 2);
    const ring = teil(g, new THREE.TorusGeometry(0.05, 0.012, 8, 18), m.tuerkis, 0, 0.06, 0.55);
    teile.leuchten.push(ring);
    teil(g, box(0.06, 0.13, 0.06), m.waffe, 0, -0.06, 0.0, 0.25);
    teil(g, box(0.06, 0.12, 0.2), m.waffe, 0, 0.04, -0.17);
    for (const x of [-0.058, 0.058]) {
      const z = teil(g, new THREE.CylinderGeometry(0.022, 0.022, 0.2, 12), m.tuerkis, x, 0.05, 0.14, Math.PI / 2);
      teile.leuchten.push(z);
    }
    teile.magazin = teil(g, box(0.07, 0.09, 0.09), m.tuerkis, 0, -0.04, 0.16);
    teile.muendung.position.set(0, 0.06, 0.58);
  }
  g.add(teile.muendung);
  g.userData.teile = teile;
  return g;
}

// ---------------------------------------------------------------------------
// Hauptmodell
// ---------------------------------------------------------------------------
export function baueTaven() {
  const m = material();
  const wurzel = new THREE.Group();
  wurzel.name = 'TavenRhyl';
  const G = {}; // Gelenke

  G.rumpfPivot = gelenk(wurzel, 'rumpfPivot', 0, 0.55, 0); // für Rolle / Niederlage
  G.huefte = gelenk(G.rumpfPivot, 'huefte', 0, 0.41, 0); // Welt-Höhe 0,96 m

  // ---------------- Becken & Gürtel ----------------
  teil(G.huefte, box(0.34, 0.2, 0.23, 0.04), m.stoff, 0, -0.03, 0);
  teil(G.huefte, box(0.38, 0.07, 0.27, 0.02), m.leder, 0, 0.05, 0);
  teil(G.huefte, box(0.09, 0.07, 0.03), m.panzerHell, 0, 0.05, 0.14); // Schnalle
  teil(G.huefte, box(0.05, 0.035, 0.01), m.panzer, 0, 0.05, 0.157);
  // Gürteltaschen
  for (const [x, z, ry] of [[-0.15, 0.1, 0.5], [-0.19, -0.02, Math.PI / 2], [0.14, 0.11, -0.5], [-0.08, -0.14, 0], [0.08, -0.14, 0]]) {
    teil(G.huefte, box(0.08, 0.1, 0.05), m.leder, x, 0.03, z, 0, ry);
  }
  const guertelLicht = teil(G.huefte, box(0.03, 0.05, 0.008), m.tuerkis, -0.15, 0.04, 0.128, 0, 0.5);
  // Am Gürtel hängender Helm (linke Hüfte, wie im Konzeptbild)
  const helmHalter = gelenk(G.huefte, 'helmHalter', 0.2, -0.08, 0.08);
  teil(helmHalter, new THREE.TorusGeometry(0.02, 0.006, 6, 12), m.panzerHell, 0, 0.1, 0, 0, Math.PI / 2);
  const helm = new THREE.Group();
  helm.position.set(0.03, -0.06, 0);
  helmHalter.add(helm);
  teil(helm, new THREE.SphereGeometry(0.13, 20, 16), m.panzer, 0, 0, 0);
  teil(helm, new THREE.SphereGeometry(0.115, 20, 14, -0.9, 1.8, 0.6, 1.4), m.visier, 0, 0, 0.025, 0, Math.PI / 2);
  teil(helm, new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12), m.tuerkis, 0.0, 0.0, -0.13, Math.PI / 2);

  // ---------------- Mantel (offen, bronzefarbene Kanten) ----------------
  G.mantel = [];
  const mantelTeile = [
    { winkel: 1.0, breite: 0.12, seite: 'vorne' },
    { winkel: -1.0, breite: 0.12, seite: 'vorne' },
    { winkel: 1.75, breite: 0.17, seite: 'seite' },
    { winkel: -1.75, breite: 0.17, seite: 'seite' },
    { winkel: 2.5, breite: 0.19, seite: 'hinten' },
    { winkel: -2.5, breite: 0.19, seite: 'hinten' },
    { winkel: Math.PI, breite: 0.15, seite: 'hinten' },
  ];
  for (const t of mantelTeile) {
    const pivot = gelenk(G.huefte, 'mantel', Math.sin(t.winkel) * 0.185, 0.02, Math.cos(t.winkel) * 0.135);
    pivot.rotation.y = t.winkel;
    const laenge = t.seite === 'vorne' ? 0.5 : t.seite === 'seite' ? 0.56 : 0.6;
    teil(pivot, box(t.breite, laenge, 0.018, 0.006), m.mantel, 0, -laenge / 2, 0);
    teil(pivot, box(t.breite, 0.018, 0.022, 0.004), m.bronze, 0, -laenge + 0.01, 0);
    if (t.seite === 'vorne') teil(pivot, box(0.016, laenge, 0.022, 0.004), m.bronze, t.winkel > 0 ? -t.breite / 2 : t.breite / 2, -laenge / 2, 0);
    pivot.userData = { winkel: t.winkel, seite: t.seite, links: Math.sin(t.winkel) > 0 };
    G.mantel.push(pivot);
  }

  // ---------------- Wirbelsäule, Bauch, Brust ----------------
  G.wirbel = gelenk(G.huefte, 'wirbel', 0, 0.1, 0);
  teil(G.wirbel, box(0.31, 0.22, 0.21, 0.05), m.stoff, 0, 0.06, 0);
  for (let i = 0; i < 2; i++) {
    teil(G.wirbel, box(0.12, 0.07, 0.04), m.panzer, -0.065, 0.02 + i * 0.08, 0.1);
    teil(G.wirbel, box(0.12, 0.07, 0.04), m.panzer, 0.065, 0.02 + i * 0.08, 0.1);
  }

  G.brust = gelenk(G.wirbel, 'brust', 0, 0.2, 0);
  teil(G.brust, box(0.38, 0.34, 0.23, 0.08), m.stoff, 0, 0.17, 0);
  // Keramische Brustpanzerung (mehrlagig, angewinkelt wie im Konzeptbild)
  for (const s of [-1, 1]) {
    teil(G.brust, box(0.17, 0.16, 0.05, 0.025), m.panzer, s * 0.088, 0.235, 0.112, 0.08, s * 0.28);
    teil(G.brust, box(0.12, 0.05, 0.04, 0.015), m.panzerHell, s * 0.085, 0.31, 0.11, -0.25, s * 0.28);
    teil(G.brust, box(0.11, 0.09, 0.04, 0.02), m.panzer, s * 0.075, 0.105, 0.118, -0.1, s * 0.2);
  }
  teil(G.brust, box(0.05, 0.2, 0.045, 0.015), m.panzerHell, 0, 0.19, 0.135);
  // Orangefarbene Belüftungsgitter (Kühlsystem)
  const gitter = [];
  for (const x of [-0.145, 0.145]) {
    const w = Math.sign(x) * 0.45;
    gitter.push(teil(G.brust, box(0.06, 0.05, 0.01, 0.004), m.orange, x, 0.165, 0.122, 0, w));
    for (let i = 0; i < 3; i++) teil(G.brust, box(0.065, 0.005, 0.012, 0.002), m.panzer, x, 0.15 + i * 0.016, 0.127, 0, w);
  }
  // Rückenpanzer + Kühleinheit
  teil(G.brust, box(0.38, 0.3, 0.06, 0.03), m.panzer, 0, 0.18, -0.12);
  const kuehler = gelenk(G.brust, 'kuehler', 0, 0.17, -0.18);
  teil(kuehler, box(0.26, 0.3, 0.1, 0.03), m.panzerHell, 0, 0, 0);
  const kuehlLichter = [];
  for (const x of [-0.07, 0, 0.07]) kuehlLichter.push(teil(kuehler, box(0.022, 0.2, 0.01, 0.005), m.tuerkis, x, 0, -0.052));
  // Kupferschläuche vom Rücken über die Schultern zur Brust
  for (const s of [-1, 1]) {
    schlauch(G.brust, [[s * 0.09, 0.3, -0.2], [s * 0.12, 0.4, -0.08], [s * 0.13, 0.36, 0.1], [s * 0.15, 0.2, 0.16], [s * 0.1, 0.0, 0.14]], m.kupfer, 0.012);
    schlauch(G.brust, [[s * 0.06, 0.3, -0.2], [s * 0.09, 0.41, -0.06], [s * 0.1, 0.36, 0.12], [s * 0.19, 0.1, 0.15]], m.kupfer, 0.009);
  }
  // Brust-Lichtlinien (türkis)
  const brustLichter = [
    teil(G.brust, box(0.006, 0.1, 0.006), m.tuerkis, -0.16, 0.24, 0.16),
    teil(G.brust, box(0.006, 0.1, 0.006), m.tuerkis, 0.16, 0.24, 0.16),
  ];
  // Hoher Kragen
  teil(G.brust, new THREE.CylinderGeometry(0.09, 0.11, 0.1, 16), m.stoff, 0, 0.36, 0);

  // ---------------- Hals & Kopf ----------------
  G.hals = gelenk(G.brust, 'hals', 0, 0.36, 0);
  teil(G.hals, new THREE.CylinderGeometry(0.052, 0.058, 0.09, 12), m.haut, 0, 0.03, 0);
  G.kopf = gelenk(G.hals, 'kopf', 0, 0.07, 0.005);
  baueKopf(G.kopf, m);

  // ---------------- Arme ----------------
  G.schulterL = gelenk(G.brust, 'schulterL', 0.235, 0.29, 0);
  G.schulterR = gelenk(G.brust, 'schulterR', -0.235, 0.29, 0);
  const armTeile = {};
  for (const [seite, s] of [['L', 1], ['R', -1]]) {
    const schulter = G['schulter' + seite];
    teil(schulter, kapsel(0.062, 0.2), m.stoff, 0, -0.15, 0);
    teil(schulter, box(0.1, 0.17, 0.12, 0.03), m.panzer, s * 0.03, -0.17, 0);
    teil(schulter, box(0.02, 0.1, 0.06), m.panzerHell, s * 0.082, -0.16, 0);

    // Schulterpanzerung: links bronzefarben mit Sensor, rechts mehrlagig grau
    if (seite === 'L') {
      const p = teil(schulter, new THREE.SphereGeometry(0.12, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), m.bronze, 0.02, -0.01, 0, 0, 0, -0.3);
      p.scale.set(1, 0.55, 1.05);
      teil(schulter, box(0.16, 0.05, 0.2, 0.02), m.bronze, 0.05, -0.07, 0, 0, 0, -0.55);
      teil(schulter, box(0.008, 0.02, 0.09), m.tuerkis, 0.122, -0.06, 0.0, 0, 0, -0.55);
      // Sensor-Drohnenhalter
      teil(schulter, new THREE.CylinderGeometry(0.008, 0.008, 0.1, 8), m.panzerHell, 0.02, 0.1, -0.02, 0, 0, 0.2);
      teil(schulter, box(0.05, 0.03, 0.05), m.panzer, 0.01, 0.155, -0.02);
      armTeile.sensor = teil(schulter, new THREE.SphereGeometry(0.012, 10, 8), m.tuerkis, 0.01, 0.155, 0.008);
    } else {
      const p = teil(schulter, new THREE.SphereGeometry(0.115, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), m.panzer, -0.02, -0.01, 0, 0, 0, 0.3);
      p.scale.set(1, 0.55, 1.05);
      teil(schulter, box(0.15, 0.045, 0.19, 0.02), m.panzerHell, -0.05, -0.065, 0, 0, 0, 0.55);
      teil(schulter, box(0.14, 0.04, 0.17, 0.02), m.panzer, -0.055, -0.1, 0, 0, 0, 0.65);
      teil(schulter, box(0.15, 0.01, 0.01), m.bronze, -0.05, -0.045, 0.097, 0, 0, 0.55);
    }

    const ellbogen = gelenk(schulter, 'ellbogen' + seite, 0, -0.3, 0);
    G['ellbogen' + seite] = ellbogen;
    teil(ellbogen, new THREE.SphereGeometry(0.06, 12, 10), m.panzerHell, 0, 0, -0.01);
    teil(ellbogen, kapsel(0.052, 0.17), m.stoff, 0, -0.13, 0);
    teil(ellbogen, box(0.12, 0.19, 0.12, 0.03), m.panzer, 0, -0.14, 0);
    teil(ellbogen, box(0.008, 0.08, 0.04), m.orange, s * 0.062, -0.12, 0.02);
    teil(ellbogen, box(0.13, 0.02, 0.13, 0.006), m.panzerHell, 0, -0.06, 0);
    teil(ellbogen, box(0.13, 0.02, 0.13, 0.006), m.panzerHell, 0, -0.22, 0);

    if (seite === 'L') {
      // Elektronischer Unterarmcomputer
      teil(ellbogen, box(0.09, 0.13, 0.05, 0.01), m.panzerHell, 0, -0.15, 0.07);
      armTeile.computer = teil(ellbogen, box(0.07, 0.1, 0.006, 0.002), m.tuerkis, 0, -0.15, 0.096);
      // Hologramm (sichtbar beim Terminal)
      const holo = new THREE.Mesh(
        new THREE.PlaneGeometry(0.22, 0.14),
        new THREE.MeshBasicMaterial({ color: 0x36e6e0, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      holo.position.set(0, -0.16, 0.2);
      holo.rotation.x = Math.PI / 2;
      holo.visible = false;
      ellbogen.add(holo);
      armTeile.hologramm = holo;
    }

    const hand = gelenk(ellbogen, 'hand' + seite, 0, -0.27, 0);
    G['hand' + seite] = hand;
    teil(hand, box(0.085, 0.09, 0.05, 0.015), m.leder, 0, -0.045, 0.005);
    teil(hand, box(0.08, 0.07, 0.045, 0.015), m.stoff, 0, -0.12, 0.015, 0.35);
    teil(hand, box(0.03, 0.06, 0.03, 0.01), m.leder, s * -0.045, -0.06, 0.03, 0.3, 0, s * 0.4);
    teil(hand, box(0.07, 0.03, 0.02, 0.006), m.panzerHell, 0, -0.03, -0.024);
  }

  // Waffenhalter in der rechten Hand / auf dem Rücken
  G.waffeHand = gelenk(G.handR, 'waffeHand', 0, -0.07, 0.025);
  G.waffeHand.rotation.x = Math.PI / 2;
  G.waffeRuecken = gelenk(G.brust, 'waffeRuecken', 0.0, 0.18, -0.26);
  G.waffeRuecken.rotation.set(Math.PI / 2 + 0.1, 0, 0.75);
  G.waffeRuecken.rotation.order = 'ZXY';
  G.waffeRuecken2 = gelenk(G.huefte, 'waffeRuecken2', -0.2, -0.05, -0.12);
  G.waffeRuecken2.rotation.set(Math.PI / 2 + 0.25, 0, 0.15);
  G.magazinHandL = gelenk(G.handL, 'magazinHandL', 0, -0.09, 0.04);

  // ---------------- Beine ----------------
  const beinTeile = [];
  for (const [seite, s] of [['L', 1], ['R', -1]]) {
    const oberschenkel = gelenk(G.huefte, 'oberschenkel' + seite, s * 0.1, -0.07, 0);
    G['oberschenkel' + seite] = oberschenkel;
    teil(oberschenkel, kapsel(0.082, 0.26), m.stoff, 0, -0.2, 0);
    teil(oberschenkel, box(0.13, 0.22, 0.06, 0.025), m.panzer, 0, -0.19, 0.07);
    teil(oberschenkel, box(0.05, 0.03, 0.17), m.leder, 0, -0.08, 0); // Beinriemen
    teil(oberschenkel, box(0.15, 0.03, 0.18, 0.01), m.leder, 0, -0.28, 0);
    teil(oberschenkel, box(0.03, 0.04, 0.01), m.panzerHell, s * 0.07, -0.28, 0.06);

    const knie = gelenk(oberschenkel, 'knie' + seite, 0, -0.43, 0);
    G['knie' + seite] = knie;
    teil(knie, box(0.13, 0.13, 0.06, 0.03), m.panzer, 0, 0.0, 0.075, -0.1);
    teil(knie, box(0.1, 0.04, 0.03, 0.01), m.panzerHell, 0, 0.03, 0.108, -0.1);
    teil(knie, kapsel(0.064, 0.27), m.stoff, 0, -0.2, 0);
    teil(knie, box(0.12, 0.26, 0.055, 0.025), m.panzer, 0, -0.2, 0.065);
    for (const x of [-0.064, 0.064]) {
      for (let i = 0; i < 3; i++) beinTeile.push(teil(knie, box(0.006, 0.012, 0.05), m.orange, x, -0.13 - i * 0.025, 0.02));
    }

    const knoechel = gelenk(knie, 'knoechel' + seite, 0, -0.41, 0);
    G['knoechel' + seite] = knoechel;
    // Verstärkte Kampfstiefel
    teil(knoechel, new THREE.CylinderGeometry(0.078, 0.082, 0.22, 14), m.leder, 0, 0.08, 0);
    teil(knoechel, box(0.135, 0.11, 0.27, 0.03), m.leder, 0, 0.0, 0.045);
    teil(knoechel, box(0.14, 0.035, 0.29, 0.01), m.sohle, 0, -0.045, 0.045);
    teil(knoechel, box(0.12, 0.05, 0.08, 0.02), m.panzer, 0, 0.04, 0.14, 0.4);
    for (const y of [0.06, 0.14]) teil(knoechel, box(0.16, 0.018, 0.16, 0.006), m.leder, 0, y, 0.005);
    beinTeile.push(teil(knoechel, box(0.006, 0.03, 0.04), m.orange, s * 0.081, 0.09, 0.03));
  }

  // ---------------- Zusätzliche Schutzmodule (je nach Tiefe) ----------------
  const module = [];
  const modul = (stufe, eltern, geo, mat, ...p) => {
    const t = teil(eltern, geo, mat, ...p);
    t.userData.stufe = stufe;
    t.visible = false;
    module.push(t);
    return t;
  };
  // Stufe 2: Hitzeschilde auf den Unterarmen und Schienbeinen
  for (const s of ['L', 'R']) {
    modul(2, G['ellbogen' + s], box(0.14, 0.12, 0.03, 0.01), m.bronze, 0, -0.1, -0.07);
    modul(2, G['knie' + s], box(0.14, 0.18, 0.03, 0.01), m.bronze, 0, -0.17, 0.1);
  }
  // Stufe 3: Drucktanks am Rücken
  for (const x of [-0.1, 0.1]) {
    modul(3, kuehler, new THREE.CylinderGeometry(0.04, 0.04, 0.3, 12), m.panzerHell, x, 0.02, -0.08);
    modul(3, kuehler, new THREE.TorusGeometry(0.042, 0.006, 6, 12), m.tuerkis, x, 0.1, -0.08, Math.PI / 2);
  }
  // Stufe 4: Druckplatte über der Brust und am Hals
  modul(4, G.brust, box(0.34, 0.08, 0.04, 0.015), m.bronze, 0, 0.33, 0.13, -0.3);
  modul(4, G.brust, new THREE.TorusGeometry(0.11, 0.025, 8, 20), m.panzerHell, 0, 0.39, 0, Math.PI / 2);
  // Stufe 5: Geschlossener Helm (Kernzone)
  const kernHelm = new THREE.Group();
  kernHelm.userData.stufe = 5;
  kernHelm.visible = false;
  module.push(kernHelm);
  G.kopf.add(kernHelm);
  teil(kernHelm, new THREE.SphereGeometry(0.15, 24, 18), m.panzer, 0, 0.09, -0.005).scale.set(0.95, 1.05, 1.05);
  teil(kernHelm, new THREE.SphereGeometry(0.135, 20, 14, -0.85, 1.7, 0.75, 1.15), m.visier, 0, 0.085, 0.03, 0, Math.PI / 2);
  teil(kernHelm, box(0.01, 0.05, 0.1), m.tuerkis, 0.145, 0.1, -0.02);
  teil(kernHelm, box(0.01, 0.05, 0.1), m.tuerkis, -0.145, 0.1, -0.02);

  // ---------------- Energieschild (Fresnel-Kugel) ----------------
  const schild = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 40, 28),
    new THREE.ShaderMaterial({
      uniforms: { zeit: { value: 0 }, staerke: { value: 0 }, farbe: { value: new THREE.Color(0x36e6e0) } },
      vertexShader: /* glsl */ `
        varying vec3 vNormal; varying vec3 vSicht; varying vec3 vPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormal = normalize(mat3(modelMatrix) * normal);
          vSicht = normalize(cameraPosition - wp.xyz);
          vPos = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform float zeit; uniform float staerke; uniform vec3 farbe;
        varying vec3 vNormal; varying vec3 vSicht; varying vec3 vPos;
        void main() {
          float f = pow(1.0 - abs(dot(normalize(vNormal), vSicht)), 2.5);
          float linien = smoothstep(0.92, 1.0, sin(vPos.y * 26.0 - zeit * 6.0) * 0.5 + 0.5);
          float a = (f * 0.9 + linien * 0.25 + 0.04) * staerke;
          gl_FragColor = vec4(farbe * (1.4 + f * 2.0), a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  schild.position.y = 0.95;
  schild.scale.set(0.75, 1, 0.75);
  schild.visible = false;
  wurzel.add(schild);

  wurzel.traverse((o) => {
    if (o.isMesh && o !== schild && !o.material.transparent) o.castShadow = true;
  });

  // Waffen
  const waffen = {
    pulsgewehr: baueWaffe('pulsgewehr', m),
    plasmawerfer: baueWaffe('plasmawerfer', m),
  };
  // Ersatzmagazin für die Nachlade-Animation
  const ersatzMagazin = teil(G.magazinHandL, box(0.045, 0.13, 0.07), m.waffeHell, 0, 0, 0);
  ersatzMagazin.visible = false;

  return {
    wurzel,
    gelenke: G,
    material: m,
    waffen,
    schild,
    ersatzMagazin,
    hologramm: armTeile.hologramm,
    module,
    leuchtMaterial: { tuerkis: m.tuerkis, orange: m.orange },
    extra: { gitter, kuehlLichter, brustLichter, guertelLicht, beinTeile, sensor: armTeile.sensor },
  };
}

function baueKopf(kopf, m) {
  // Schädel
  const schaedel = teil(kopf, new THREE.SphereGeometry(0.102, 28, 22), m.haut, 0, 0.1, 0);
  schaedel.scale.set(0.9, 1.12, 1.02);
  // Markanter Kiefer / Kinn
  teil(kopf, box(0.14, 0.07, 0.12, 0.035), m.haut, 0, 0.04, 0.025);
  // Dreitagebart (leicht über dem Kiefer)
  teil(kopf, box(0.148, 0.075, 0.126, 0.036), m.bart, 0, 0.037, 0.027);
  teil(kopf, box(0.06, 0.014, 0.02, 0.006), m.bart, 0, 0.064, 0.09); // Oberlippe
  teil(kopf, box(0.03, 0.02, 0.012, 0.006), m.haut, 0, 0.05, 0.091); // Lippen
  teil(kopf, box(0.045, 0.006, 0.01, 0.003), m.leder, 0, 0.052, 0.098);
  // Nase
  teil(kopf, box(0.026, 0.05, 0.03, 0.01), m.haut, 0, 0.098, 0.1, -0.15);
  // Wangenknochen
  for (const x of [-0.045, 0.045]) teil(kopf, new THREE.SphereGeometry(0.025, 10, 8), m.haut, x, 0.095, 0.075);
  // Augen
  for (const x of [-0.034, 0.034]) {
    teil(kopf, new THREE.SphereGeometry(0.014, 12, 10), new THREE.MeshStandardMaterial({ color: 0xe8e2da, roughness: 0.3 }), x, 0.118, 0.085);
    teil(kopf, new THREE.SphereGeometry(0.008, 10, 8), m.auge, x, 0.118, 0.097);
  }
  // Augenbrauen – kräftig, leicht schräg
  teil(kopf, box(0.036, 0.009, 0.012, 0.004), m.haare, -0.035, 0.137, 0.094, 0, 0, -0.12);
  teil(kopf, box(0.036, 0.009, 0.012, 0.004), m.haare, 0.035, 0.137, 0.094, 0, 0, 0.12);
  // Kleine Narbe an der linken Augenbraue
  teil(kopf, box(0.004, 0.03, 0.006, 0.002), m.narbe, 0.042, 0.137, 0.1, 0, 0, -0.35);
  // Ohren
  for (const x of [-0.093, 0.093]) {
    const o = teil(kopf, new THREE.SphereGeometry(0.022, 10, 8), m.haut, x, 0.1, -0.005);
    o.scale.set(0.45, 1.1, 0.8);
  }
  // Kurze dunkelbraune Haare
  const haare = teil(kopf, new THREE.SphereGeometry(0.108, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.43), m.haare, 0, 0.125, -0.008, -0.32);
  haare.scale.set(0.95, 1.05, 1.04);
  const hinten = teil(kopf, new THREE.SphereGeometry(0.104, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), m.haare, 0, 0.105, -0.018, -1.25);
  hinten.scale.set(0.93, 1.05, 1.0);
  // Leichter Stirnansatz / Tolle
  teil(kopf, box(0.1, 0.025, 0.05, 0.012), m.haare, 0, 0.205, 0.045, -0.35);
  // Koteletten
  for (const x of [-0.088, 0.088]) teil(kopf, box(0.012, 0.06, 0.03, 0.005), m.haare, x, 0.1, 0.03);
}

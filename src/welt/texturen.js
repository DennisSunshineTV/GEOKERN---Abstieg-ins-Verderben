import * as THREE from 'three';

// Prozedurale Texturen (Canvas) – keine Bilddateien nötig.

function leinwand(b, h = b) {
  const c = document.createElement('canvas');
  c.width = b;
  c.height = h;
  return [c, c.getContext('2d')];
}

function textur(c, wiederholen = true, farbe = true) {
  const t = new THREE.CanvasTexture(c);
  if (wiederholen) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (farbe) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

// Leitet aus der Helligkeit eines Bildes eine Reliefkarte (Normal Map) ab.
// „hoehen“ kann statt der Helligkeit ein eigenes Höhenbild sein.
export function reliefKarte(quelle, staerke = 2) {
  const b = quelle.width, h = quelle.height;
  const q = quelle.getContext('2d').getImageData(0, 0, b, h).data;
  const c = document.createElement('canvas');
  c.width = b;
  c.height = h;
  const g = c.getContext('2d');
  const bild = g.createImageData(b, h);
  const hell = new Float32Array(b * h);
  for (let i = 0; i < hell.length; i++) hell[i] = (q[i * 4] * 0.3 + q[i * 4 + 1] * 0.59 + q[i * 4 + 2] * 0.11) / 255;
  for (let y = 0; y < h; y++) {
    const yo = ((y + h - 1) % h) * b, yu = ((y + 1) % h) * b;
    for (let x = 0; x < b; x++) {
      const dx = (hell[y * b + ((x + b - 1) % b)] - hell[y * b + ((x + 1) % b)]) * staerke;
      const dy = (hell[yu + x] - hell[yo + x]) * staerke;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * b + x) * 4;
      bild.data[i] = (dx * l * 0.5 + 0.5) * 255;
      bild.data[i + 1] = (dy * l * 0.5 + 0.5) * 255;
      bild.data[i + 2] = (l * 0.5 + 0.5) * 255;
      bild.data[i + 3] = 255;
    }
  }
  g.putImageData(bild, 0, 0);
  return textur(c, true, false);
}

// Einmal gemalte Bilder merken – jedes Level bekommt eigene Texturobjekte davon
const bildVorrat = new Map();
function ausVorrat(name, malen) {
  if (!bildVorrat.has(name)) bildVorrat.set(name, malen());
  return bildVorrat.get(name);
}

// Materialeigenschaften für MeshStandardMaterial: { map, normalMap, normalScale }
export function mitRelief(map, staerke = 2, tiefe = 1) {
  const c = map.image;
  if (!c.relief) c.relief = {};
  if (!c.relief[staerke]) c.relief[staerke] = reliefKarte(c, staerke).image;
  const normalMap = textur(c.relief[staerke], true, false);
  normalMap.repeat.copy(map.repeat);
  return { map, normalMap, normalScale: new THREE.Vector2(tiefe, tiefe) };
}

// Kachelbares Wertrauschen auf einem p×p-Gitter
function kachelRauschen(saat) {
  const h = (x, y, p, o) => {
    x = ((x % p) + p) % p;
    y = ((y % p) + p) % p;
    let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(saat + o * 31 + 1, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  return (u, v, p, o = 0) => {
    const x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y);
    let a = x - xi, b = y - yi;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    return (h(xi, yi, p, o) * (1 - a) + h(xi + 1, yi, p, o) * a) * (1 - b) + (h(xi, yi + 1, p, o) * (1 - a) + h(xi + 1, yi + 1, p, o) * a) * b;
  };
}

// Fester Zufall, damit Texturen bei jedem Start gleich aussehen
export function zufallsGenerator(saat = 1) {
  let s = saat;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export function rauschenMalen(g, b, h, grund, streuung, anzahl, zufall = Math.random) {
  g.fillStyle = grund;
  g.fillRect(0, 0, b, h);
  for (let i = 0; i < anzahl; i++) {
    const v = streuung[0] + zufall() * (streuung[1] - streuung[0]);
    g.fillStyle = `rgba(${v},${v},${v + 4},${0.15 + zufall() * 0.3})`;
    const s = 1 + zufall() * 6;
    g.fillRect(zufall() * b, zufall() * h, s, s);
  }
}

export function warnstreifenTextur() {
  const [c, g] = leinwand(256, 32);
  g.fillStyle = '#1a1a1a';
  g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#c98a1e';
  for (let x = -32; x < 256; x += 32) {
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 16, 0);
    g.lineTo(x + 32, 0);
    g.lineTo(x + 16, 32);
    g.fill();
  }
  const t = textur(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Nasser Asphalt mit gelben Fahrbahnmarkierungen
export function asphaltTextur() {
  const z = zufallsGenerator(11);
  const [c, g] = leinwand(512);
  rauschenMalen(g, 512, 512, '#24272a', [20, 55], 6000, z);
  // Pfützenflecken (dunkler)
  for (let i = 0; i < 14; i++) {
    g.fillStyle = 'rgba(8,10,12,0.35)';
    g.beginPath();
    g.ellipse(z() * 512, z() * 512, 20 + z() * 60, 10 + z() * 30, z() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Risse
  g.strokeStyle = 'rgba(5,5,5,0.8)';
  for (let r = 0; r < 6; r++) {
    let x = z() * 512, y = z() * 512, w = z() * 6;
    g.lineWidth = 1 + z() * 2;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 18; s++) {
      w += (z() - 0.5) * 1.2;
      x += Math.cos(w) * 10;
      y += Math.sin(w) * 10;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return textur(c);
}

export function strassenmarkierungTextur() {
  const [c, g] = leinwand(64, 512);
  g.clearRect(0, 0, 64, 512);
  g.fillStyle = '#d9a420';
  g.fillRect(8, 0, 10, 512);
  g.fillRect(46, 0, 10, 512);
  const t = textur(c);
  return t;
}

// Betonfassade: vier Geschosse mit zurückgesetzten Fenstern (12 × 14 m).
// Liefert Farbe, Leuchtkarte und Relief.
export function fassadeTexturen(saat = 3) {
  const [farbe, leuchten, relief] = ausVorrat('fassade' + saat, () => {
    const z = zufallsGenerator(saat);
    const n = 512;
    const [c, g] = leinwand(n);
    const [cl, gl] = leinwand(n);
    const [ch, gh] = leinwand(n);
    rauschenMalen(g, n, n, '#56585a', [66, 108], 5000, z);
    gl.fillStyle = '#000';
    gl.fillRect(0, 0, n, n);
    gh.fillStyle = '#bbb';
    gh.fillRect(0, 0, n, n);
    const etage = n / 4, achse = n / 6;
    // Plattenfugen
    for (let x = 0; x <= n; x += achse) {
      g.fillStyle = 'rgba(14,16,18,0.75)';
      g.fillRect(x - 1, 0, 3, n);
      gh.fillStyle = '#666';
      gh.fillRect(x - 1, 0, 3, n);
    }
    for (let e = 0; e < 4; e++) {
      const y = e * etage;
      // Geschossgesims
      g.fillStyle = 'rgba(120,124,126,0.55)';
      g.fillRect(0, y + 2, n, 8);
      g.fillStyle = 'rgba(8,9,10,0.75)';
      g.fillRect(0, y + 10, n, 5);
      gh.fillStyle = '#fff';
      gh.fillRect(0, y + 1, n, 9);
      for (let a = 0; a < 6; a++) {
        const x = a * achse + 11, b = achse - 22, fy = y + 34, h = 66;
        const art = z();
        // Laibung und Rahmen
        g.fillStyle = '#15181a';
        g.fillRect(x - 3, fy - 3, b + 6, h + 6);
        gh.fillStyle = '#333';
        gh.fillRect(x - 2, fy - 2, b + 4, h + 4);
        if (art < 0.16) {
          // Zersplittert: schwarzes Loch mit Scherbenrand
          g.fillStyle = '#040505';
          g.fillRect(x, fy, b, h);
          g.fillStyle = '#5a6a74';
          for (let k = 0; k < 9; k++) {
            const sx = x + z() * b, unten = z() < 0.6;
            g.beginPath();
            g.moveTo(sx - 5 - z() * 6, unten ? fy + h : fy);
            g.lineTo(sx + 5 + z() * 6, unten ? fy + h : fy);
            g.lineTo(sx, unten ? fy + h - 6 - z() * 22 : fy + 6 + z() * 16);
            g.fill();
          }
        } else if (art < 0.27) {
          // Mit Brettern oder Rollladen verschlossen
          for (let k = 0; k < h; k += 7) {
            g.fillStyle = k % 14 ? '#3b3a37' : '#45433f';
            g.fillRect(x, fy + k, b, 6);
            gh.fillStyle = '#888';
            gh.fillRect(x, fy + k, b, 5);
          }
        } else {
          const v = g.createLinearGradient(x, fy, x + b * 0.6, fy + h);
          v.addColorStop(0, '#46565f');
          v.addColorStop(0.45, '#1c262c');
          v.addColorStop(1, '#0e1417');
          g.fillStyle = v;
          g.fillRect(x, fy, b, h);
          if (z() < 0.17) {
            // Beleuchteter Raum: Decke hell, nach unten dunkler, mit Möbelschatten
            const warm = z() < 0.75;
            const w = gl.createLinearGradient(0, fy, 0, fy + h);
            w.addColorStop(0, warm ? '#ffc070' : '#bfe0e8');
            w.addColorStop(0.35, warm ? '#c87a2c' : '#6f97a4');
            w.addColorStop(1, warm ? '#3a1c08' : '#1c2c33');
            gl.fillStyle = w;
            gl.fillRect(x, fy, b, h);
            gl.fillStyle = 'rgba(0,0,0,0.82)';
            for (let k = 0; k < 3; k++) {
              const mh = 12 + z() * 26, mb = 8 + z() * 16;
              gl.fillRect(x + z() * (b - mb), fy + h - mh, mb, mh);
            }
            if (z() < 0.5) gl.fillRect(x, fy, b * (0.2 + z() * 0.3), h);
          }
        }
        // Sprossen
        g.fillStyle = '#23282b';
        g.fillRect(x + b / 2 - 1.5, fy, 3, h);
        g.fillRect(x, fy + h * 0.3, b, 3);
        gl.fillStyle = '#000';
        gl.fillRect(x + b / 2 - 1.5, fy, 3, h);
        gl.fillRect(x, fy + h * 0.3, b, 3);
        // Fensterbank mit Wasserläufern
        g.fillStyle = '#84888a';
        g.fillRect(x - 5, fy + h + 3, b + 10, 4);
        gh.fillStyle = '#fff';
        gh.fillRect(x - 5, fy + h + 3, b + 10, 4);
        for (let k = 0; k < 4; k++) {
          g.fillStyle = `rgba(12,14,15,${0.16 + z() * 0.2})`;
          g.fillRect(x - 5 + z() * (b + 8), fy + h + 7, 1 + z() * 3, 12 + z() * 40);
        }
      }
    }
    // Abgeplatzter Putz mit Bewehrung
    for (let i = 0; i < 7; i++) {
      const x = z() * n, y = z() * n;
      g.fillStyle = 'rgba(92,84,76,0.85)';
      gh.fillStyle = '#777';
      for (const k of [g, gh]) k.beginPath();
      for (let w = 0; w < 6.28; w += 0.5) {
        const r = 6 + z() * 16;
        for (const k of [g, gh]) k.lineTo(x + Math.cos(w) * r, y + Math.sin(w) * r);
      }
      g.fill();
      gh.fill();
    }
    return [c, cl, reliefKarte(ch, 3).image];
  });
  return { farbe: textur(farbe), leuchten: textur(leuchten), relief: textur(relief, true, false) };
}

// Sichtbeton mit Schalungsfugen, Ankerlöchern und Wasserspuren
export function betonTextur(saat = 5, hell = 0) {
  return textur(ausVorrat(`beton${saat}/${hell}`, () => {
    const z = zufallsGenerator(saat);
    const r = kachelRauschen(saat);
    const n = 512;
    const [c, g] = leinwand(n);
    const bild = g.createImageData(n, n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const u = x / n, v = y / n;
        const w = r(u, v, 5) * 0.4 + r(u, v, 14, 1) * 0.3 + r(u, v, 60, 2) * 0.2 + r(u, v, 170, 3) * 0.25;
        const k = 48 + hell + w * 52;
        const i = (y * n + x) * 4;
        bild.data[i] = k;
        bild.data[i + 1] = k + 1;
        bild.data[i + 2] = k + 2;
        bild.data[i + 3] = 255;
      }
    }
    g.putImageData(bild, 0, 0);
    for (let i = 0; i < 26; i++) {
      const x = z() * n, y = z() * n, l = 40 + z() * 160;
      const v = g.createLinearGradient(0, y, 0, y + l);
      v.addColorStop(0, `rgba(18,19,19,${0.12 + z() * 0.25})`);
      v.addColorStop(1, 'rgba(18,19,19,0)');
      g.fillStyle = v;
      g.fillRect(x, y, 2 + z() * 9, l);
    }
    g.fillStyle = 'rgba(14,14,14,0.7)';
    for (const i of [0, 256]) {
      g.fillRect(i, 0, 3, n);
      g.fillRect(0, i, n, 3);
    }
    for (let y = 64; y < n; y += 128) {
      for (let x = 64; x < n; x += 128) {
        g.beginPath();
        g.arc(x, y, 5, 0, 7);
        g.fill();
      }
    }
    return c;
  }));
}

// Blechcontainer: Sicken, Rahmen, Kennzeichnung, abgestoßene Kanten
export function paneelTextur(saat = 1, streifen = true) {
  return textur(ausVorrat(`paneel${saat}/${streifen}`, () => {
    const z = zufallsGenerator(saat + 3);
    const n = 256;
    const [c, g] = leinwand(n);
    rauschenMalen(g, n, n, '#a4a6a8', [140, 190], 1600, z);
    for (let x = 28; x < n - 28; x += 25) {
      const v = g.createLinearGradient(x, 0, x + 25, 0);
      v.addColorStop(0, 'rgba(0,0,0,0.42)');
      v.addColorStop(0.22, 'rgba(255,255,255,0.16)');
      v.addColorStop(0.6, 'rgba(255,255,255,0.06)');
      v.addColorStop(0.85, 'rgba(0,0,0,0.3)');
      v.addColorStop(1, 'rgba(0,0,0,0.42)');
      g.fillStyle = v;
      g.fillRect(x, 24, 25, n - 48);
    }
    g.strokeStyle = '#707274';
    g.lineWidth = 16;
    g.strokeRect(9, 9, n - 18, n - 18);
    g.strokeStyle = 'rgba(0,0,0,0.65)';
    g.lineWidth = 3;
    g.strokeRect(19, 19, n - 38, n - 38);
    g.fillStyle = 'rgba(30,30,30,0.9)';
    for (const x of [9, 128, 247]) for (const y of [9, 247]) g.fillRect(x - 3, y - 3, 6, 6);
    if (streifen) {
      g.fillStyle = 'rgba(214,150,52,0.9)';
      g.fillRect(150, 44, 66, 30);
      g.fillStyle = 'rgba(20,20,20,0.9)';
      g.font = 'bold 22px sans-serif';
      g.fillText('TB-' + (10 + Math.floor(z() * 89)), 155, 67);
    }
    for (let i = 0; i < 70; i++) {
      const rand = z() < 0.6;
      g.fillStyle = z() < 0.6 ? `rgba(96,58,34,${0.25 + z() * 0.4})` : `rgba(215,215,210,${0.2 + z() * 0.3})`;
      const x = rand && z() < 0.5 ? (z() < 0.5 ? z() * 16 : n - z() * 16) : z() * n;
      g.fillRect(x, rand ? n - z() * z() * 90 : z() * n, 1 + z() * 6, 1 + z() * 9);
    }
    return c;
  }));
}

// Kletterpflanzen: freigestellte Blätter an hängenden Trieben
export function rankenTextur() {
  return textur(ausVorrat('ranken', () => {
    const z = zufallsGenerator(71);
    const [c, g] = leinwand(256, 512);
    g.clearRect(0, 0, 256, 512);
    for (let t = 0; t < 9; t++) {
      let x = 20 + t * 27 + z() * 10;
      const ende = 200 + z() * 300;
      for (let y = 0; y < ende; y += 7) {
        const nx = x + (z() - 0.5) * 7;
        g.strokeStyle = '#2a2a1a';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(nx, y + 8);
        g.stroke();
        x = nx;
        for (let k = 0; k < 2; k++) {
          const gr = 60 + z() * 60;
          g.fillStyle = `rgb(${gr * 0.62},${gr},${gr * 0.42})`;
          g.save();
          g.translate(x + (z() - 0.5) * 22, y + z() * 8);
          g.rotate(z() * 6.28);
          g.beginPath();
          g.moveTo(0, -8);
          g.quadraticCurveTo(7, -2, 0, 9);
          g.quadraticCurveTo(-7, -2, 0, -8);
          g.fill();
          g.restore();
        }
      }
    }
    return c;
  }), false);
}

// Hallenboden: dunkle Platten mit gelben Kreislinien
export function hallenbodenTextur() {
  const z = zufallsGenerator(21);
  const [c, g] = leinwand(512);
  rauschenMalen(g, 512, 512, '#2a2c2e', [30, 60], 5000, z);
  g.strokeStyle = 'rgba(10,10,10,0.7)';
  g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }
  return textur(c);
}

// Bildschirm mit Diagrammen (für Konsolen), optional zersplittert
export function bildschirmTextur(saat = 1, kaputt = false) {
  const z = zufallsGenerator(saat);
  const [c, g] = leinwand(256, 160);
  g.fillStyle = '#1a0e04';
  g.fillRect(0, 0, 256, 160);
  g.strokeStyle = '#ff9a3a';
  g.fillStyle = '#ff9a3a';
  g.lineWidth = 1.5;
  g.strokeRect(6, 6, 244, 148);
  g.beginPath();
  for (let x = 12; x < 130; x += 4) g.lineTo(x, 110 - z() * 60);
  g.stroke();
  for (let i = 0; i < 6; i++) g.fillRect(150, 20 + i * 16, 20 + z() * 80, 6);
  g.beginPath();
  g.arc(70, 50, 26, 0, Math.PI * 2);
  g.stroke();
  if (kaputt) {
    g.strokeStyle = 'rgba(220,230,240,0.85)';
    g.lineWidth = 1;
    const mx = 60 + z() * 140, my = 40 + z() * 80;
    for (let i = 0; i < 12; i++) {
      g.beginPath();
      g.moveTo(mx, my);
      let x = mx, y = my;
      const w = z() * Math.PI * 2;
      for (let s = 0; s < 4; s++) {
        x += Math.cos(w + (z() - 0.5)) * 25;
        y += Math.sin(w + (z() - 0.5)) * 25;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  return textur(c, false);
}

export function punktTextur() {
  const [c, g] = leinwand(32);
  const v = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  v.addColorStop(0, 'rgba(255,255,255,1)');
  v.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = v;
  g.fillRect(0, 0, 32, 32);
  return textur(c, false);
}

// Zerrissenes Banner (rot mit Rissen am unteren Rand)
export function bannerTextur(saat = 2) {
  const z = zufallsGenerator(saat);
  const [c, g] = leinwand(128, 256);
  g.clearRect(0, 0, 128, 256);
  g.fillStyle = '#6a1a16';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(128, 0);
  let y = 200;
  for (let x = 128; x >= 0; x -= 8) {
    y = 170 + z() * 86;
    g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(${150 + z() * 80},${150 + z() * 60},${140 + z() * 60},${z() * 0.25})`;
    g.fillRect(z() * 128, z() * 220, 2 + z() * 8, 2 + z() * 8);
  }
  g.fillStyle = 'rgba(230,220,200,0.6)';
  g.fillRect(20, 30, 88, 6);
  g.fillRect(20, 44, 60, 4);
  return textur(c, false);
}

// Industrieboden: Stahlplatten mit Gitterrosten und Schweißnähten (Bohrplattform)
export function gitterbodenTextur() {
  const z = zufallsGenerator(31);
  const [c, g] = leinwand(512);
  rauschenMalen(g, 512, 512, '#2b2d2f', [30, 62], 5000, z);
  // Gitterrost-Felder
  for (const [x0, y0] of [[16, 16], [272, 272]]) {
    g.fillStyle = '#141617';
    g.fillRect(x0, y0, 224, 224);
    g.strokeStyle = 'rgba(95,98,100,0.85)';
    g.lineWidth = 3;
    for (let i = 0; i <= 224; i += 14) {
      g.beginPath(); g.moveTo(x0 + i, y0); g.lineTo(x0 + i, y0 + 224); g.stroke();
    }
    g.lineWidth = 2;
    for (let i = 0; i <= 224; i += 28) {
      g.beginPath(); g.moveTo(x0, y0 + i); g.lineTo(x0 + 224, y0 + i); g.stroke();
    }
  }
  // Plattenfugen und Nieten
  g.strokeStyle = 'rgba(8,8,8,0.8)';
  g.lineWidth = 3;
  for (const i of [0, 256, 512]) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }
  g.fillStyle = 'rgba(120,120,118,0.6)';
  for (let x = 8; x < 512; x += 32) for (const y of [6, 250, 262, 506]) g.fillRect(x, y, 3, 3);
  // Nasse Flecken
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(5,6,8,${0.15 + z() * 0.2})`;
    g.beginPath();
    g.ellipse(z() * 512, z() * 512, 20 + z() * 60, 8 + z() * 30, z() * 3, 0, Math.PI * 2);
    g.fill();
  }
  return textur(c);
}

// Rauer, geschichteter Fels (gerechnetes Höhenfeld: Bänke, Klüfte, Körnung)
export function felsTextur(saat = 41) {
  return textur(ausVorrat('fels' + saat, () => {
    const r = kachelRauschen(saat);
    const n = 512;
    const [c, g] = leinwand(n);
    const bild = g.createImageData(n, n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const u = x / n, v = y / n;
        const verzug = r(u, v, 4) * 0.16 + r(u, v, 11, 1) * 0.05;
        const bank = r(u * 0 + 0.3, (v + verzug) % 1, 14, 2);
        const grat = 1 - Math.abs(r((u + verzug) % 1, v, 9, 3) * 2 - 1);
        const kluft = Math.max(0, 1 - Math.abs(r((u + verzug * 0.7) % 1, v, 6, 4) - 0.5) * 26);
        const korn = r(u, v, 42, 5) * 0.55 + r(u, v, 128, 6) * 0.45;
        const h = bank * 0.34 + grat * grat * 0.3 + korn * 0.42 - kluft * 0.3;
        const k = 26 + Math.max(0, h) * 98;
        const ton = r(u, v, 5, 7);
        const i = (y * n + x) * 4;
        bild.data[i] = k * (1.02 + ton * 0.1);
        bild.data[i + 1] = k * (0.99 + ton * 0.02);
        bild.data[i + 2] = k * (1.0 - ton * 0.08);
        bild.data[i + 3] = 255;
      }
    }
    g.putImageData(bild, 0, 0);
    return c;
  }));
}

// Kettenglieder einer Raupe (wird zum Laufen verschoben)
// Nasser Kammerboden aus gesprungenen Steinplatten: In einem Teil der Fugen
// leuchten türkise und violette Kristalladern (nahtlos kachelbar).
export function rissbodenTexturen(saat = 88, glutfarben = [[150, 50, 255], [20, 235, 205]]) {
  const n = 1024, zellen = 7, z = zufallsGenerator(saat), r = kachelRauschen(saat);
  const kerne = Array.from({ length: zellen * zellen }, () => [z(), z(), z()]);
  const [c, g] = leinwand(n), [c2, g2] = leinwand(n);
  const bild = g.createImageData(n, n), glut = g2.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, verzug = (r(u, v, 14, 1) - 0.5) * 0.35;
    const px = u * zellen + verzug, py = v * zellen + (r(u, v, 14, 2) - 0.5) * 0.35;
    let a = 9, b = 9, ton = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(px) + i, cy = Math.floor(py) + j;
      const k = kerne[(((cy % zellen) + zellen) % zellen) * zellen + (((cx % zellen) + zellen) % zellen)];
      const d = Math.hypot(cx + k[0] - px, cy + k[1] - py);
      if (d < a) [b, a, ton] = [a, d, k[2]];
      else if (d < b) b = d;
    }
    const fuge = b - a, i = (y * n + x) * 4;
    const korn = r(u, v, 60, 3) * 0.6 + r(u, v, 160, 4) * 0.4;
    const haar = Math.max(0, 1 - Math.abs(r(u, v, 9, 5) - 0.5) * 60) * 0.4;
    const h = Math.min(1, fuge * 14) * (1 - haar);
    const k = (22 + ton * 20 + korn * 34) * (0.25 + h * 0.75);
    bild.data.set([k * 0.94, k, k * 1.12, 255], i);
    const zone = Math.max(0, r(u, v, 4, 6) - 0.47) * 6;
    const s = Math.min(1, zone) * (Math.max(0, 1 - fuge * 17) + Math.max(0, 1 - fuge * 5) ** 2 * 0.3 + haar * 0.5);
    const f = glutfarben[r(u, v, 3, 7) > 0.5 ? 0 : 1];
    glut.data.set([s * f[0], s * f[1], s * f[2], 255], i);
  }
  g.putImageData(bild, 0, 0);
  g2.putImageData(glut, 0, 0);
  return { ...mitRelief(textur(c), 3, 1), emissiveMap: textur(c2) };
}

// Zerknitterte, gesteppte Hitzeschutzfolie (Relief über die Normalkarte)
export function folieTextur(saat = 90) {
  return textur(ausVorrat('folie' + saat, () => {
    const n = 512, z = zufallsGenerator(saat), r = kachelRauschen(saat), zellen = 13;
    const kerne = Array.from({ length: zellen * zellen }, () => [z(), z(), z() - 0.5, z() - 0.5, z()]);
    const [c, g] = leinwand(n), bild = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n, px = u * zellen, py = v * zellen;
      let a = 9, k = null, qx = 0, qy = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cx = Math.floor(px) + i, cy = Math.floor(py) + j;
        const q = kerne[((cy + zellen) % zellen) * zellen + ((cx + zellen) % zellen)];
        const dx = px - cx - q[0], dy = py - cy - q[1], d = dx * dx + dy * dy;
        if (d < a) [a, k, qx, qy] = [d, q, dx, dy];
      }
      // Jede Knitterfläche ist eine leicht gekippte Ebene; Steppnaht am Rand
      const naht = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 26);
      const h = 0.62 + (qx * k[2] + qy * k[3]) * 0.75 + (k[4] - 0.5) * 0.16 + (r(u, v, 40, 2) - 0.5) * 0.12;
      const t = (0.52 + Math.max(0, Math.min(1, h)) * 0.48) * (0.55 + naht * 0.45) * 250;
      bild.data.set([t, t * 0.985, t * 0.96, 255], (y * n + x) * 4);
    }
    g.putImageData(bild, 0, 0);
    return c;
  }));
}

// Verwitterter Stahl: Reste dunkler Farbe, Rostfelder und senkrechte Laufspuren
export function rostTextur(saat = 70) {
  return textur(ausVorrat('rost' + saat, () => {
    const n = 512, r = kachelRauschen(saat);
    const [c, g] = leinwand(n);
    const bild = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n;
      const fleck = r(u, v, 5, 1) * 0.55 + r(u, v, 14, 2) * 0.3 + r(u, v, 45, 3) * 0.15;
      const lauf = r(u, v * 0 + 0.4, 60, 4) * r(u, v, 6, 5);
      const korn = r(u, v, 128, 6);
      const rost = Math.min(1, Math.max(0, (fleck + lauf * 0.35 - 0.5) * 5));
      const k = 0.7 + korn * 0.5;
      bild.data.set([(66 + rost * 74) * k, (68 + rost * 20) * k, (70 - rost * 14) * k, 255], (y * n + x) * 4);
    }
    g.putImageData(bild, 0, 0);
    return c;
  }));
}

// Flossenhaut: Strahlen vom Ansatz zur Spitze mit feinem Zellmuster
export function flossenTextur() {
  const n = 256, z = zufallsGenerator(77);
  const [c, g] = leinwand(n);
  g.fillStyle = '#0a5a58';
  g.fillRect(0, 0, n, n);
  const punkte = Array.from({ length: 150 }, () => [z() * n, z() * n]);
  const bild = g.getImageData(0, 0, n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 1e9, b = 1e9;
    for (const [px, py] of punkte) {
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d < a) [b, a] = [a, d];
      else if (d < b) b = d;
    }
    const k = Math.min(1, (Math.sqrt(b) - Math.sqrt(a)) / 5);
    bild.data.set([20 + k * 14, 235 - k * 120, 215 - k * 105, 255], (y * n + x) * 4);
  }
  g.putImageData(bild, 0, 0);
  g.strokeStyle = 'rgba(190,255,245,0.8)';
  for (let i = 0; i <= 6; i++) {
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo((i / 6) * n, n);
    g.lineTo((i / 6) * n, 0);
    g.stroke();
  }
  return textur(c);
}

export function kettenTextur() {
  const [c, g] = leinwand(64, 256);
  g.fillStyle = '#1b1c1d';
  g.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 32) {
    g.fillStyle = '#4a4c4e';
    g.fillRect(2, y + 3, 60, 22);
    g.fillStyle = '#2c2e30';
    g.fillRect(6, y + 8, 52, 4);
    g.fillRect(6, y + 16, 52, 4);
  }
  return textur(c);
}

// Herabstürzendes Wasser (wird animiert verschoben)
export function wasserfallTextur() {
  const z = zufallsGenerator(51);
  const [c, g] = leinwand(128, 256);
  g.fillStyle = 'rgba(160,170,180,0.35)';
  g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 260; i++) {
    const x = z() * 128;
    const v = 190 + z() * 65;
    g.fillStyle = `rgba(${v},${v},${v + 5},${0.2 + z() * 0.5})`;
    g.fillRect(x, z() * 256, 1 + z() * 3, 20 + z() * 60);
  }
  return textur(c);
}

// ------------------------------------------------------------- Forschungsstation
// Türkise Laborbildschirme: 'koerper' (Androidenscan), 'kern' (Reaktor), 'daten'
export function laborSchirmTextur(saat = 1, art = 'daten') {
  return textur(ausVorrat(`labor${saat}/${art}`, () => {
    const z = zufallsGenerator(saat * 97 + 5);
    const [c, g] = leinwand(512, 320);
    const v = g.createLinearGradient(0, 0, 512, 320);
    v.addColorStop(0, '#04202a');
    v.addColorStop(1, '#021016');
    g.fillStyle = v;
    g.fillRect(0, 0, 512, 320);
    g.strokeStyle = 'rgba(60,200,215,0.14)';
    for (let x = 0; x < 512; x += 20) g.strokeRect(x, 0, 0.5, 320);
    for (let y = 0; y < 320; y += 20) g.strokeRect(0, y, 512, 0.5);
    g.strokeStyle = g.fillStyle = '#5ff0f4';
    g.lineWidth = 2.5;
    g.strokeRect(8, 8, 496, 304);
    g.fillRect(8, 8, 180, 16);
    if (art === 'koerper') {
      g.beginPath();
      g.arc(130, 72, 17, 0, 7);
      g.moveTo(98, 100); g.lineTo(162, 100); g.lineTo(150, 178); g.lineTo(110, 178); g.closePath();
      for (const s of [-1, 1]) {
        g.moveTo(130 + s * 34, 104); g.lineTo(130 + s * 50, 150); g.lineTo(130 + s * 46, 196);
        g.moveTo(130 + s * 13, 180); g.lineTo(130 + s * 20, 240); g.lineTo(130 + s * 18, 296);
      }
      g.stroke();
      g.fillRect(124, 122, 12, 12);
    } else if (art === 'kern') {
      for (const r of [24, 48, 74, 100]) {
        g.beginPath();
        g.arc(130, 172, r, z() * 6, z() * 6 + 4.5);
        g.stroke();
      }
      g.fillRect(122, 164, 16, 16);
    } else {
      for (let i = 0; i < 15; i++) g.fillRect(28, 44 + i * 17, 30 + z() * 170, 6);
    }
    for (let k = 0; k < 2; k++) {
      g.beginPath();
      for (let x = 260; x <= 484; x += 7) g.lineTo(x, 90 + k * 92 - z() * 46);
      g.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const h = 10 + z() * 62;
      g.fillStyle = z() < 0.2 ? '#ffb04a' : '#5ff0f4';
      g.fillRect(262 + i * 25, 298 - h, 15, h);
    }
    return c;
  }), false);
}

// Sprünge und Spinnweben auf Glas (freigestellt)
export function glasRisseTextur(saat = 1) {
  return textur(ausVorrat('risse' + saat, () => {
    const z = zufallsGenerator(saat * 131 + 7);
    const [c, g] = leinwand(512);
    for (let n = 0; n < 2 + (saat % 2); n++) {
      const mx = 90 + z() * 330, my = 80 + z() * 330, strahlen = 13 + Math.floor(z() * 8);
      const enden = [];
      for (let i = 0; i < strahlen; i++) {
        let w = (i / strahlen) * 6.283 + (z() - 0.5) * 0.3, x = mx, y = my;
        const punkte = [[x, y]];
        g.strokeStyle = `rgba(225,245,250,${0.45 + z() * 0.45})`;
        g.lineWidth = 0.7 + z() * 1.3;
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s < 6; s++) {
          w += (z() - 0.5) * 0.35;
          x += Math.cos(w) * (18 + z() * 30);
          y += Math.sin(w) * (18 + z() * 30);
          g.lineTo(x, y);
          punkte.push([x, y]);
        }
        g.stroke();
        enden.push(punkte);
      }
      g.lineWidth = 0.7;
      for (let s = 1; s < 5; s++) for (let i = 0; i < strahlen; i++) {
        if (z() < 0.3) continue;
        const a = enden[i][s], b = enden[(i + 1) % strahlen][s];
        g.strokeStyle = `rgba(215,235,240,${0.2 + z() * 0.35})`;
        g.beginPath();
        g.moveTo(...a);
        g.quadraticCurveTo((a[0] + b[0]) / 2 * 0.94 + mx * 0.06, (a[1] + b[1]) / 2 * 0.94 + my * 0.06, ...b);
        g.stroke();
      }
      const v = g.createRadialGradient(mx, my, 0, mx, my, 34);
      v.addColorStop(0, 'rgba(235,250,255,0.75)');
      v.addColorStop(1, 'rgba(235,250,255,0)');
      g.fillStyle = v;
      g.fillRect(mx - 34, my - 34, 68, 68);
    }
    return c;
  }), false);
}

export function papierTextur() {
  return textur(ausVorrat('papier', () => {
    const z = zufallsGenerator(77);
    const [c, g] = leinwand(128, 180);
    rauschenMalen(g, 128, 180, '#c9c6ba', [175, 215], 500, z);
    g.fillStyle = 'rgba(40,44,48,0.75)';
    g.fillRect(12, 14, 60, 6);
    for (let y = 32; y < 165; y += 8) if (z() > 0.12) g.fillRect(12, y, 50 + z() * 54, 2);
    g.fillStyle = 'rgba(100,70,40,0.25)';
    g.beginPath();
    g.arc(90, 130, 24, 0, 7);
    g.fill();
    return c;
  }), false);
}

// Serverschrank-Front: Einschübe mit Statuslämpchen. Liefert { map, emissiveMap }
export function serverTexturen(saat = 1) {
  const [farbe, licht] = ausVorrat('server' + saat, () => {
    const z = zufallsGenerator(saat * 57 + 3);
    const [c, g] = leinwand(256, 512);
    const [c2, l] = leinwand(256, 512);
    g.fillStyle = '#1d2124';
    g.fillRect(0, 0, 256, 512);
    l.fillStyle = '#000';
    l.fillRect(0, 0, 256, 512);
    for (let y = 12; y < 495; y += 27) {
      g.fillStyle = z() < 0.5 ? '#30363a' : '#272c30';
      g.fillRect(12, y, 232, 23);
      g.fillStyle = '#0c0e10';
      for (let x = 92; x < 200; x += 7) g.fillRect(x, y + 5, 4, 13);
      for (let i = 0; i < 5; i++) {
        if (z() < 0.35) continue;
        l.fillStyle = z() < 0.72 ? '#40e8f0' : z() < 0.7 ? '#ffa030' : '#ff3020';
        l.fillRect(20 + i * 12, y + 8, 7, 6);
      }
      if (z() < 0.3) {
        l.fillStyle = '#2ab8c8';
        l.fillRect(206, y + 6, 28, 9);
      }
    }
    return [c, c2];
  });
  return { map: textur(farbe), emissiveMap: textur(licht) };
}

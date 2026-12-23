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
  t.anisotropy = 8;
  return t;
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

// Betonfassade mit Fensterreihen (Farbe + Leuchtkarte)
export function fassadeTexturen(saat = 3) {
  const z = zufallsGenerator(saat);
  const [c, g] = leinwand(256);
  const [cl, gl] = leinwand(256);
  rauschenMalen(g, 256, 256, '#4a4c4e', [55, 95], 2500, z);
  gl.fillStyle = '#000';
  gl.fillRect(0, 0, 256, 256);
  // Geschossbänder
  for (let y = 0; y < 256; y += 64) {
    g.fillStyle = 'rgba(30,32,34,0.9)';
    g.fillRect(0, y + 22, 256, 30);
    for (let x = 4; x < 256; x += 32) {
      const kaputt = z() < 0.25;
      g.fillStyle = kaputt ? '#0c0d0e' : '#1d2a33';
      g.fillRect(x, y + 24, 26, 26);
      if (!kaputt && z() < 0.22) {
        gl.fillStyle = z() < 0.5 ? '#ffb050' : '#ff8a2a';
        gl.fillRect(x + 2, y + 26, 22, 22);
        g.fillStyle = '#8a6030';
        g.fillRect(x + 2, y + 26, 22, 22);
      }
    }
    // Lichtband unter den Fenstern
    if (z() < 0.4) {
      gl.fillStyle = '#ff9a3a';
      gl.fillRect(0, y + 54, 256, 3);
    }
  }
  // Schmutzschlieren vom Regen
  for (let i = 0; i < 40; i++) {
    g.fillStyle = 'rgba(20,22,22,0.25)';
    g.fillRect(z() * 256, z() * 256, 2 + z() * 3, 20 + z() * 60);
  }
  return { farbe: textur(c), leuchten: textur(cl) };
}

export function betonTextur(saat = 5, hell = 0) {
  const z = zufallsGenerator(saat);
  const [c, g] = leinwand(256);
  rauschenMalen(g, 256, 256, `rgb(${70 + hell},${72 + hell},${74 + hell})`, [50 + hell, 100 + hell], 3000, z);
  for (let i = 0; i < 30; i++) {
    g.fillStyle = 'rgba(25,27,27,0.2)';
    g.fillRect(z() * 256, z() * 256, 2 + z() * 4, 15 + z() * 50);
  }
  return textur(c);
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

// Rauer, geschichteter Fels
export function felsTextur(saat = 41) {
  const z = zufallsGenerator(saat);
  const [c, g] = leinwand(512);
  rauschenMalen(g, 512, 512, '#3a3836', [25, 80], 9000, z);
  for (let i = 0; i < 60; i++) {
    const y = z() * 512;
    g.strokeStyle = `rgba(15,14,13,${0.2 + z() * 0.4})`;
    g.lineWidth = 1 + z() * 3;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + (z() - 0.5) * 22);
    g.stroke();
  }
  for (let i = 0; i < 25; i++) {
    g.strokeStyle = 'rgba(10,9,8,0.5)';
    g.lineWidth = 1.5;
    let x = z() * 512, y = z() * 512;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) g.lineTo((x += (z() - 0.5) * 50), (y += z() * 40));
    g.stroke();
  }
  return textur(c);
}

// Kettenglieder einer Raupe (wird zum Laufen verschoben)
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

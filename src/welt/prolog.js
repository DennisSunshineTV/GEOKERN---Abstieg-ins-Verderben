import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spiele } from '../kern/audio.js';
import { PROLOG } from '../kern/daten.js';
import { LevelBasis } from './levelBasis.js';

// ---------------------------------------------------------------------------
// Prolog – Einsatzbasis Tiefschacht.
// Testgelände an der Erdoberfläche: Bewegung, Kampf, Animationen und
// Kampfanzug werden hier kalibriert, bevor der Abstieg beginnt.
// Die eigentlichen 20 Level folgen beim Levelaufbau.
// ---------------------------------------------------------------------------

const SCHACHT = new THREE.Vector3(0, 0, -30);

function rissTextur(groesse = 1024, leuchtend = false) {
  const c = document.createElement('canvas');
  c.width = c.height = groesse;
  const g = c.getContext('2d');
  if (!leuchtend) {
    g.fillStyle = '#2a2622';
    g.fillRect(0, 0, groesse, groesse);
    for (let i = 0; i < 9000; i++) {
      const v = 25 + Math.random() * 35;
      g.fillStyle = `rgba(${v + 8},${v + 2},${v - 4},${0.25 + Math.random() * 0.4})`;
      const s = 2 + Math.random() * 10;
      g.fillRect(Math.random() * groesse, Math.random() * groesse, s, s);
    }
  } else {
    g.fillStyle = '#000';
    g.fillRect(0, 0, groesse, groesse);
  }
  // Risse (mit festem Startwert, damit Farbe und Leuchten zusammenpassen)
  let saat = 7;
  const zufall = () => ((saat = (saat * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < 14; r++) {
    let x = zufall() * groesse, y = zufall() * groesse;
    let w = zufall() * Math.PI * 2;
    const breite = 1 + zufall() * 3;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 40; s++) {
      w += (zufall() - 0.5) * 0.9;
      x += Math.cos(w) * 14;
      y += Math.sin(w) * 14;
      g.lineTo(x, y);
    }
    if (leuchtend) {
      g.strokeStyle = r % 3 === 0 ? '#ff7a1a' : '#5a1c04';
      g.lineWidth = breite * (r % 3 === 0 ? 1.6 : 1);
      g.shadowColor = '#ff6a00';
      g.shadowBlur = r % 3 === 0 ? 12 : 0;
    } else {
      g.strokeStyle = '#0d0b0a';
      g.lineWidth = breite + 1.5;
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(7, 7);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function warnstreifenTextur() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const g = c.getContext('2d');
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
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class PrologLevel extends LevelBasis {
  constructor(szene, spiel, checkpoint = 'start') {
    super(szene, spiel, checkpoint);
    this.titel = PROLOG.titel;
    this.drohnen = this.feinde; // Trainingsdrohnen werden über die Gegnerliste verwaltet
    this.phase = 'drohnen';
    this.siegTimer = -1;
    this.schachtOeffnung = 0;
    this.meldungen = [];
    this.spawn = new THREE.Vector3(0, 0, 14);
    this.spawnGier = Math.PI;

    this.material = {
      metall: new THREE.MeshStandardMaterial({ color: 0x4a4d50, roughness: 0.5, metalness: 0.75 }),
      metallDunkel: new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.6, metalness: 0.7 }),
      beton: new THREE.MeshStandardMaterial({ color: 0x34312d, roughness: 0.92, metalness: 0.05 }),
      container: new THREE.MeshStandardMaterial({ color: 0x5c3a22, roughness: 0.7, metalness: 0.5 }),
      warn: new THREE.MeshStandardMaterial({ map: warnstreifenTextur(), roughness: 0.6, metalness: 0.3 }),
      tuerkis: new THREE.MeshStandardMaterial({ color: 0x1fb8b2, emissive: 0x22d8d2, emissiveIntensity: 1.3 }),
      orange: new THREE.MeshStandardMaterial({ color: 0xe06010, emissive: 0xff6a10, emissiveIntensity: 1.6 }),
      rot: new THREE.MeshStandardMaterial({ color: 0xc02010, emissive: 0xff2010, emissiveIntensity: 1.8 }),
    };

    this.baueHimmel();
    this.baueBoden();
    this.baueSchacht();
    this.baueAnlage();
    this.baueTerminal();
    this.baueLavaspalt();
    this.baueAsche();
    this.erzeugeDrohnen();
  }

  get auftrag() {
    if (this.phase === 'drohnen') {
      const zerstoert = this.drohnen.filter((d) => d.zerstoert).length;
      return `Kalibriere den Kampfanzug: Zerstöre alle Trainingsdrohnen (${zerstoert}/${this.drohnen.length}).`;
    }
    if (this.phase === 'terminal') return 'Öffne die Schachtabdeckung am Steuerterminal.';
    return 'Der Abstieg beginnt …';
  }

  // ---------------------------------------------------------------- Aufbau
  baueHimmel() {
    const himmel = new THREE.Mesh(
      new THREE.SphereGeometry(400, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `varying vec3 vP;
          void main(){
            float h = vP.y;
            vec3 oben = vec3(0.02, 0.025, 0.035);
            vec3 horizont = vec3(0.32, 0.09, 0.03);
            vec3 c = mix(horizont, oben, smoothstep(-0.05, 0.45, h));
            float glut = pow(max(0.0, 1.0 - abs(h + 0.02) * 6.0), 3.0) * (0.6 + 0.4 * sin(atan(vP.z, vP.x) * 3.0));
            c += vec3(0.5, 0.16, 0.03) * glut;
            gl_FragColor = vec4(c, 1.0);
          }`,
      })
    );
    this.szene.add(himmel);
    this.szene.fog = new THREE.FogExp2(0x1a0f0a, 0.018);

    // Ferne Berge / Vulkane als Silhouetten
    const bergMat = new THREE.MeshStandardMaterial({ color: 0x120d0b, roughness: 1 });
    for (let i = 0; i < 22; i++) {
      const w = (i / 22) * Math.PI * 2 + Math.random() * 0.2;
      const r = 140 + Math.random() * 60;
      const h = 20 + Math.random() * 45;
      const berg = new THREE.Mesh(new THREE.ConeGeometry(25 + Math.random() * 30, h, 7), bergMat);
      berg.position.set(Math.cos(w) * r, h / 2 - 2, Math.sin(w) * r);
      this.szene.add(berg);
    }

    const hemi = new THREE.HemisphereLight(0x5a6a7a, 0x3a1a0a, 0.4);
    this.szene.add(hemi);
    const sonne = new THREE.DirectionalLight(0xffc89a, 1.3);
    sonne.position.set(-25, 40, 18);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    const s = sonne.shadow.camera;
    s.left = -45; s.right = 45; s.top = 45; s.bottom = -45; s.near = 1; s.far = 120;
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.03;
    this.szene.add(sonne);
    this.sonne = sonne;
  }

  baueBoden() {
    const farbe = rissTextur(1024, false);
    const leuchten = rissTextur(1024, true);
    const boden = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ map: farbe, emissiveMap: leuchten, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.95, metalness: 0.05 })
    );
    farbe.repeat.set(30, 30);
    leuchten.repeat.set(30, 30);
    boden.rotation.x = -Math.PI / 2;
    boden.receiveShadow = true;
    this.szene.add(boden);
    this.bodenMaterial = boden.material;
    this.trefferObjekte.push(boden);

    // Betonplatte der Basis
    const platte = new THREE.Mesh(new THREE.BoxGeometry(46, 0.1, 64), this.material.beton);
    platte.position.set(0, 0.0, -8);
    platte.receiveShadow = true;
    this.szene.add(platte);
    this.trefferObjekte.push(platte);
  }

  kiste(x, y, z, b, h, t, mat = this.material.metall, kollision = true) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(b, h, t, 2, 0.05), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    this.szene.add(m);
    if (kollision) {
      this.boxen.push({ min: new THREE.Vector3(x - b / 2, y, z - t / 2), max: new THREE.Vector3(x + b / 2, y + h, z + t / 2) });
      this.trefferObjekte.push(m);
      this.kameraObjekte.push(m);
    }
    return m;
  }

  baueSchacht() {
    const S = SCHACHT;
    // Ringmauer
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.6, 1.3, 48, 1, true), this.material.metallDunkel);
    ring.position.set(S.x, 0.65, S.z);
    ring.material.side = THREE.DoubleSide;
    ring.castShadow = ring.receiveShadow = true;
    this.szene.add(ring);
    const rand = new THREE.Mesh(new THREE.TorusGeometry(9.3, 0.35, 8, 64), this.material.metall);
    rand.rotation.x = Math.PI / 2;
    rand.position.set(S.x, 1.3, S.z);
    this.szene.add(rand);
    const warnring = new THREE.Mesh(new THREE.CylinderGeometry(9.65, 9.65, 0.3, 64, 1, true), this.material.warn);
    this.material.warn.map.repeat.set(30, 1);
    warnring.position.set(S.x, 1.0, S.z);
    this.szene.add(warnring);
    this.schachtKreis = { x: S.x, z: S.z, r: 9.7, oben: 1.3, aus: false };
    this.kreise.push(this.schachtKreis);
    this.trefferObjekte.push(ring);
    this.kameraObjekte.push(ring);

    // Glühender Abgrund
    this.glut = new THREE.Mesh(
      new THREE.CircleGeometry(8.9, 48),
      new THREE.MeshBasicMaterial({ color: 0xff6a10 })
    );
    this.glut.rotation.x = -Math.PI / 2;
    this.glut.position.set(S.x, 0.05, S.z);
    this.szene.add(this.glut);
    this.glutLicht = new THREE.PointLight(0xff6a1a, 0, 40, 1.6);
    this.glutLicht.position.set(S.x, 3, S.z);
    this.szene.add(this.glutLicht);

    // Abdeckung aus vier Segmenten, die sich öffnen
    this.deckel = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.position.set(S.x, 1.0, S.z);
      g.rotation.y = (i * Math.PI) / 2;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 0.35, 24, 1, false, 0, Math.PI / 2), this.material.metall);
      seg.castShadow = seg.receiveShadow = true;
      g.add(seg);
      const streifen = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.06, 0.4), this.material.warn);
      streifen.position.set(4.4, 0.2, 0.25);
      streifen.rotation.y = 0;
      g.add(streifen);
      const licht = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.3), this.material.rot);
      licht.position.set(3, 0.2, 3);
      g.add(licht);
      this.szene.add(g);
      this.deckel.push(g);
    }

    // Bohrturm über dem Schacht
    const turmMat = this.material.metall;
    for (let i = 0; i < 4; i++) {
      const w = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const stuetze = new THREE.Mesh(new THREE.BoxGeometry(0.6, 22, 0.6), turmMat);
      stuetze.position.set(S.x + Math.cos(w) * 11, 11, S.z + Math.sin(w) * 11);
      stuetze.lookAt(S.x, 22, S.z);
      stuetze.rotateX(Math.PI / 2 - 0.42);
      stuetze.castShadow = true;
      this.szene.add(stuetze);
    }
    const kopf = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.5, 3, 8), this.material.metallDunkel);
    kopf.position.set(S.x, 21, S.z);
    kopf.castShadow = true;
    this.szene.add(kopf);
    for (let i = 0; i < 8; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2, 0.15), this.material.tuerkis);
      const w = (i / 8) * Math.PI * 2;
      l.position.set(S.x + Math.cos(w) * 3.3, 21, S.z + Math.sin(w) * 3.3);
      this.szene.add(l);
    }
    const warnLicht = new THREE.PointLight(0xff3020, 6, 30, 1.5);
    warnLicht.position.set(S.x, 23.5, S.z);
    this.szene.add(warnLicht);
    this.warnLicht = warnLicht;
  }

  baueAnlage() {
    const M = this.material;
    // Begrenzungswände der Basis
    for (const [x, z, b, t] of [[0, 24, 46, 1], [-23, -8, 1, 64], [23, -8, 1, 64], [-14, -40, 18, 1], [14, -40, 18, 1]]) {
      this.kiste(x, 0, z, b, 3.2, t, M.metallDunkel);
    }
    // Container & Deckung
    this.kiste(-9, 0, 8, 6, 2.6, 2.6, M.container);
    this.kiste(-9, 2.6, 8, 6, 2.6, 2.6, M.container);
    this.kiste(10, 0, 4, 2.6, 2.6, 6, M.container);
    this.kiste(-15, 0, -6, 3, 1.6, 3, M.metall);
    this.kiste(-12.2, 0, -6, 1.2, 0.8, 1.2, M.metall); // Stufe
    this.kiste(15, 0, -14, 4, 1.6, 4, M.metall);
    this.kiste(12.4, 0, -14, 1.2, 0.8, 1.2, M.metall);
    this.kiste(3, 0, 6, 1.2, 1.1, 1.2, M.metallDunkel);
    this.kiste(-3.5, 0, 2, 1.2, 1.1, 1.2, M.metallDunkel);
    this.kiste(6, 0, -6, 2.4, 1.1, 1.2, M.metallDunkel);
    this.kiste(-6, 0, -12, 2.4, 1.1, 1.2, M.metallDunkel);
    // Erhöhte Plattform mit Treppenstufen
    this.kiste(16, 0, 14, 8, 2.4, 6, M.metall);
    this.kiste(11, 0, 14, 2, 0.8, 3, M.metallDunkel);
    this.kiste(12.6, 0, 16.5, 1.2, 1.6, 1.2, M.metallDunkel);

    // Lichtmasten mit türkisen Leuchten
    for (const [x, z] of [[-18, 18], [18, 2], [-18, -20], [18, -28], [-8, 20], [8, -20]]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6, 8), M.metallDunkel);
      mast.position.set(x, 3, z);
      mast.castShadow = true;
      this.szene.add(mast);
      const lampe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.15, 0.3), M.tuerkis);
      lampe.position.set(x, 6, z);
      this.szene.add(lampe);
      const l = new THREE.PointLight(0x36e6e0, 6, 14, 1.8);
      l.position.set(x, 5.6, z);
      this.szene.add(l);
    }

    // Startplattform mit Markierung
    const start = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.06, 32), M.metall);
    start.position.set(this.spawn.x, 0.08, this.spawn.z);
    start.receiveShadow = true;
    this.szene.add(start);
    const startRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.04, 6, 48), M.tuerkis);
    startRing.rotation.x = Math.PI / 2;
    startRing.position.set(this.spawn.x, 0.12, this.spawn.z);
    this.szene.add(startRing);
  }

  baueTerminal() {
    const M = this.material;
    const ort = new THREE.Vector3(5, 0, -18);
    const g = new THREE.Group();
    g.position.copy(ort);
    g.rotation.y = Math.PI * 0.85;
    this.szene.add(g);
    const fuss = new THREE.Mesh(new RoundedBoxGeometry(0.8, 1.1, 0.6, 2, 0.05), M.metallDunkel);
    fuss.position.y = 0.55;
    fuss.castShadow = true;
    g.add(fuss);
    const pult = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.1, 0.7, 2, 0.03), M.metall);
    pult.position.set(0, 1.15, 0.05);
    pult.rotation.x = 0.4;
    g.add(pult);
    this.terminalBildschirm = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 2.2 });
    const schirm = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), this.terminalBildschirm);
    schirm.position.set(0, 1.21, 0.05);
    schirm.rotation.x = -Math.PI / 2 + 0.4;
    g.add(schirm);
    const holo = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.4, 0.9, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x36e6e0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    holo.position.set(0, 1.75, 0.05);
    holo.rotation.x = Math.PI;
    g.add(holo);
    this.terminalHolo = holo;
    this.boxen.push({ min: new THREE.Vector3(ort.x - 0.45, 0, ort.z - 0.45), max: new THREE.Vector3(ort.x + 0.45, 1.2, ort.z + 0.45) });
    this.trefferObjekte.push(fuss);

    this.terminal = {
      ort,
      text: '[E] Steuerterminal bedienen',
      ausloesen: () => {
        if (this.phase === 'drohnen') {
          this.funk('TAVEN RHYL', 'Gesperrt, bis die Drohnen Schrott sind. Wer hat diese Software geschrieben? Ach ja – die Maschine selbst.');
          spiele('warnung');
          return;
        }
        if (this.phase !== 'terminal') return;
        this.phase = 'oeffnen';
        this.terminalBildschirm.color.set(0x36e6e0);
        this.terminalBildschirm.emissive.set(0x36e6e0);
        spiele('tor');
        this.spiel.kamera.schuetteln(0.6);
        this.funk('EINSATZLEITUNG', 'Abdeckung entriegelt. Agent Rhyl – viel Glück da unten.');
      },
    };
    this.terminal.aktiv = () => this.phase === 'drohnen' || this.phase === 'terminal';
    this.interaktionen.push(this.terminal);
  }

  baueLavaspalt() {
    // Glühender Erdspalt: Testfeld für das Hitzeschutzsystem
    const form = new THREE.Shape();
    const punkte = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      punkte.push(new THREE.Vector2(-13 + t * 26, Math.sin(t * 9) * 0.6 + (Math.random() - 0.5) * 0.3));
    }
    form.moveTo(punkte[0].x, punkte[0].y + 0.9);
    for (const p of punkte) form.lineTo(p.x, p.y + 0.9 + Math.random() * 0.3);
    for (const p of [...punkte].reverse()) form.lineTo(p.x, p.y - 0.9 - Math.random() * 0.3);
    const spalt = new THREE.Mesh(new THREE.ShapeGeometry(form), new THREE.MeshBasicMaterial({ color: 0xff5a08 }));
    spalt.rotation.x = -Math.PI / 2;
    spalt.position.set(-2, 0.06, -3);
    spalt.rotation.z = 0.25;
    this.szene.add(spalt);
    this.spalt = spalt;
    this.spaltLicht = new THREE.PointLight(0xff5a10, 14, 14, 1.6);
    this.spaltLicht.position.set(-2, 1, -3);
    this.szene.add(this.spaltLicht);
    // Mittellinie für die Hitzeberechnung
    this.spaltLinie = punkte.map((p) => {
      const v = new THREE.Vector3(p.x, 0, -p.y).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.25);
      return v.add(new THREE.Vector3(-2, 0, -3));
    });
  }

  baueAsche() {
    const n = 1200;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 80;
      pos[i * 3 + 1] = Math.random() * 25;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 80;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const punkt = document.createElement('canvas');
    punkt.width = punkt.height = 32;
    const pg = punkt.getContext('2d');
    const verlauf = pg.createRadialGradient(16, 16, 0, 16, 16, 16);
    verlauf.addColorStop(0, 'rgba(255,255,255,1)');
    verlauf.addColorStop(1, 'rgba(255,255,255,0)');
    pg.fillStyle = verlauf;
    pg.fillRect(0, 0, 32, 32);
    this.asche = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xff9a50, map: new THREE.CanvasTexture(punkt), size: 0.07, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.szene.add(this.asche);
  }

  // ---------------------------------------------------------------- Drohnen
  erzeugeDrohnen() {
    const orte = [[-10, 2.6, -2], [8, 2.2, -10], [-14, 3, -22], [14, 3.2, -24], [0, 4, -16], [16, 4.5, 14]];
    const leben = 55 * this.spiel.schwierigkeit.feindLeben;
    for (const [x, y, z] of orte) {
      const g = new THREE.Group();
      const koerper = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), this.material.metallDunkel);
      koerper.castShadow = true;
      g.add(koerper);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.05, 6, 24), this.material.metall);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      for (let i = 0; i < 3; i++) {
        const fluegel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.16), this.material.metall);
        const w = (i / 3) * Math.PI * 2;
        fluegel.position.set(Math.cos(w) * 0.75, 0, Math.sin(w) * 0.75);
        fluegel.rotation.y = -w;
        g.add(fluegel);
      }
      const augeMat = this.material.rot.clone();
      const auge = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), augeMat);
      auge.position.z = 0.36;
      g.add(auge);
      g.position.set(x, y, z);
      this.szene.add(g);
      const drohne = {
        gruppe: g, ring, augeMat, basis: new THREE.Vector3(x, y, z), phase: Math.random() * 6,
        leben, lebenMax: leben, zerstoert: false, feuer: 2 + Math.random() * 3, aufblitzen: 0,
      };
      drohne.schaden = (menge) => {
        if (drohne.zerstoert) return null;
        drohne.leben -= menge;
        drohne.aufblitzen = 0.1;
        if (drohne.leben <= 0) this.drohneZerstoeren(drohne);
        return drohne.zerstoert ? 'kill' : 'treffer';
      };
      koerper.userData.ziel = drohne;
      auge.userData.ziel = drohne;
      this.trefferObjekte.push(koerper, auge);
      this.drohnen.push(drohne);
    }
  }

  drohneZerstoeren(d) {
    d.zerstoert = true;
    const ort = d.gruppe.getWorldPosition(new THREE.Vector3());
    this.spiel.effekte.explosion(ort, 0xff8a2a, 1);
    this.spiel.kamera.schuetteln(0.3);
    spiele('explosion');
    this.szene.remove(d.gruppe);
    this.trefferObjekte = this.trefferObjekte.filter((o) => o.userData.ziel !== d);
    const rest = this.drohnen.filter((x) => !x.zerstoert).length;
    if (rest === 0) {
      this.phase = 'terminal';
      this.terminalBildschirm.color.set(0xffaa30);
      this.terminalBildschirm.emissive.set(0xff9a20);
      this.funk('EINSATZLEITUNG', 'Kalibrierung abgeschlossen. Öffnen Sie die Schachtabdeckung am Steuerterminal.');
      this.spiel.speichernZwischenstand?.();
    } else if (rest === 3) {
      this.funk('TAVEN RHYL', 'Halbzeit. Die Dinger zielen schlechter als mein Ausbilder – und der war blind auf einem Auge.');
    }
  }

  hitzeAn(p) {
    let min = Infinity;
    for (const q of this.spaltLinie) min = Math.min(min, (p.x - q.x) ** 2 + (p.z - q.z) ** 2);
    const d = Math.sqrt(min);
    return p.y < 0.5 ? Math.max(0, 1 - d / 2.2) : 0;
  }

  // ---------------------------------------------------------------- Update
  update(dt, spieler) {
    const t = this.zeit + dt;

    // Drohnen
    for (const d of this.drohnen) {
      if (d.zerstoert) continue;
      d.phase += dt;
      const g = d.gruppe;
      g.position.set(d.basis.x + Math.sin(d.phase * 0.5) * 2.2, d.basis.y + Math.sin(d.phase * 1.7) * 0.35, d.basis.z + Math.cos(d.phase * 0.4) * 1.6);
      const ziel = spieler.position.clone().setY(spieler.position.y + 1.2);
      g.lookAt(ziel);
      d.ring.rotation.z += dt * 4;
      d.aufblitzen = Math.max(0, d.aufblitzen - dt);
      d.augeMat.emissiveIntensity = d.aufblitzen > 0 ? 9 : 2.5 + Math.sin(t * 8) * 0.8;

      // Übungsprojektile auf den Spieler
      const entfernung = g.position.distanceTo(ziel);
      d.feuer -= dt;
      if (d.feuer <= 0 && entfernung < 26 && !spieler.tot && !spieler.gewonnen) {
        d.feuer = 2.6 + Math.random() * 2.5;
        this.feuern(g.position.clone(), ziel, { tempo: 13, schaden: 9 });
      }
    }

    // Projektile, Interaktionen (gemeinsame Levelgrundlage)
    this.basisUpdate(dt, spieler);

    // Umgebung
    this.asche.rotation.y += dt * 0.01;
    this.asche.position.y = Math.sin(t * 0.2) * 0.5;
    this.bodenMaterial.emissiveIntensity = 1.4 + Math.sin(t * 0.7) * 0.4;
    this.spaltLicht.intensity = 12 + Math.sin(t * 5) * 2 + Math.sin(t * 13) * 1;
    this.warnLicht.intensity = this.phase === 'oeffnen' || this.phase === 'offen' ? 0 : (Math.sin(t * 4) > 0 ? 8 : 0);
    this.terminalHolo.rotation.y += dt;
    this.terminalHolo.material.opacity = this.phase === 'terminal' ? 0.22 + Math.sin(t * 6) * 0.08 : 0.06;

    // Schacht öffnet sich
    if (this.phase === 'oeffnen' || this.phase === 'offen') {
      this.schachtOeffnung = Math.min(1, this.schachtOeffnung + dt * 0.25);
      const o = this.schachtOeffnung;
      for (let i = 0; i < 4; i++) {
        const w = (i * Math.PI) / 2 + Math.PI / 4;
        // Segmente lösen sich, kippen und versinken im Schacht
        const sinken = Math.max(0, o - 0.25) / 0.75;
        this.deckel[i].position.set(SCHACHT.x + Math.sin(w) * Math.min(o * 4, 1) * 0.8, 1.0 - sinken * sinken * 4, SCHACHT.z + Math.cos(w) * Math.min(o * 4, 1) * 0.8);
        this.deckel[i].rotation.set(0, (i * Math.PI) / 2, 0);
        this.deckel[i].rotateOnWorldAxis(new THREE.Vector3(Math.cos(w), 0, -Math.sin(w)), -sinken * 0.5);
      }
      this.glutLicht.intensity = o * 60 * (0.85 + Math.random() * 0.15);
      if (Math.random() < o * 0.6) {
        const r = Math.random() * 8;
        const w = Math.random() * Math.PI * 2;
        this.spiel.effekte.partikelAusstossen(new THREE.Vector3(SCHACHT.x + Math.cos(w) * r, 0.5, SCHACHT.z + Math.sin(w) * r), 2, { farbe: 0xff7a20, tempo: 2, leben: 2.5, groesse: 0.25, schwerkraft: 3 });
      }
      if (this.schachtOeffnung >= 1 && this.phase === 'oeffnen') {
        this.phase = 'offen';
        this.schachtKreis.aus = true;
        this.siegTimer = 0;
        spieler.siegen();
        spiele('erfolg');
        this.funk('TAVEN RHYL', 'Fünftausend Kilometer bergab. Hätte ich bloß die Treppe genommen.');
      }
    }
    if (this.siegTimer >= 0) {
      this.siegTimer += dt;
      if (this.siegTimer > 4.5) {
        this.siegTimer = -99;
        this.spiel.levelGeschafft();
      }
    }
  }

  start(spieler) {
    this.funk('EINSATZLEITUNG', 'Agent Rhyl, bevor Sie in den Schacht steigen, muss Ihr Kampfanzug kalibriert werden. Zerstören Sie die Trainingsdrohnen.');
    setTimeout(() => {
      if (!spieler.tot) this.funk('TAVEN RHYL', 'Kalibrieren. Mein Lieblingswort – direkt nach „Papierkram“.');
    }, 6500);
  }
}

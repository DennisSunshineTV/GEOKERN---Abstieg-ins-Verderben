import * as THREE from 'three';
import { baueTaven } from '../player/tavenModell.js';
import { TavenAnimator } from '../player/tavenAnimator.js';

// 3D-Vorschau für den Charakterbildschirm: Taven Rhyl auf einer drehbaren
// Plattform, alle Animationen und Anzugstufen per Knopfdruck abspielbar.

export class CharakterVorschau {
  constructor(umgebung) {
    this.szene = new THREE.Scene();
    this.szene.background = new THREE.Color(0x07090a);
    this.szene.environment = umgebung;
    this.szene.environmentIntensity = 0.4;
    this.szene.fog = new THREE.Fog(0x07090a, 6, 14);
    this.kamera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);

    const schluessel = new THREE.DirectionalLight(0xffd2a8, 2.4);
    schluessel.position.set(-2.5, 4, 3);
    schluessel.castShadow = true;
    schluessel.shadow.mapSize.set(1024, 1024);
    this.szene.add(schluessel);
    const kante = new THREE.DirectionalLight(0x36e6e0, 2.2);
    kante.position.set(3, 2.5, -3);
    this.szene.add(kante);
    const glut = new THREE.PointLight(0xff7a2a, 8, 6, 1.5);
    glut.position.set(2, 0.6, 1);
    this.szene.add(glut);
    this.szene.add(new THREE.HemisphereLight(0x4a5a66, 0x1a0e08, 0.6));

    const boden = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 0.12, 48), new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.6, metalness: 0.6 }));
    boden.position.y = -0.06;
    boden.receiveShadow = true;
    this.szene.add(boden);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.015, 6, 64), new THREE.MeshBasicMaterial({ color: 0x36e6e0 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    this.szene.add(ring);

    this.modell = baueTaven();
    this.szene.add(this.modell.wurzel);
    this.modell.gelenke.waffeHand.add(this.modell.waffen.pulsgewehr);
    this.modell.gelenke.waffeRuecken.add(this.modell.waffen.plasmawerfer);
    this.modell.waffen.aktiv = this.modell.waffen.pulsgewehr;
    this.animator = new TavenAnimator(this.modell);

    this.drehung = 0.5;
    this.zeit = 0;
    this.demo = 'stehen';
    this.demoZeit = 0;
    this.ziehen = null;

    this.renderZiel = null;
  }

  // Ziehen mit der Maus dreht die Figur
  verbinden(element) {
    element.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.charakter-akte')) return;
      this.ziehen = e.clientX;
    });
    window.addEventListener('pointermove', (e) => {
      if (this.ziehen === null) return;
      this.drehung += (e.clientX - this.ziehen) * 0.01;
      this.ziehen = e.clientX;
    });
    window.addEventListener('pointerup', () => (this.ziehen = null));
  }

  setzeDemo(name) {
    this.demo = name;
    this.demoZeit = 0;
    this.animator.stoppeAktion();
    this.animator.schildStaerke = 0;
    this.modell.hologramm.visible = false;
    this.modell.ersatzMagazin.visible = false;
    this.modell.waffen.pulsgewehr.userData.teile.magazin.visible = true;
    this.modell.gelenke.waffeHand.add(this.modell.waffen.pulsgewehr);
    const einmalig = ['rolle', 'nachladen', 'waffenwechsel', 'faehigkeit', 'terminal', 'niederlage', 'sieg'];
    if (einmalig.includes(name)) this.aktionStarten(name);
  }

  aktionStarten(name) {
    const ereignisse = {};
    if (name === 'faehigkeit') {
      ereignisse[0.42] = () => (this.animator.schildStaerke = 1);
      ereignisse[0.99] = () => setTimeout(() => (this.animator.schildStaerke = 0), 1200);
    }
    if (name === 'terminal' || name === 'sieg') this.modell.gelenke.waffeRuecken2.add(this.modell.waffen.pulsgewehr);
    if (name === 'terminal') ereignisse[0.95] = () => this.modell.gelenke.waffeHand.add(this.modell.waffen.pulsgewehr);
    this.animator.starte(name, ereignisse);
  }

  setzeAnzugStufe(stufe) {
    for (const m of this.modell.module) m.visible = m.userData.stufe <= stufe;
  }

  groesse(b, h) {
    this.kamera.aspect = b / h;
    this.kamera.updateProjectionMatrix();
  }

  update(dt) {
    this.zeit += dt;
    this.demoZeit += dt;
    if (this.ziehen === null) this.drehung += dt * 0.25;
    this.modell.wurzel.rotation.y = this.drehung;

    // Fortlaufende Demos
    const d = this.demo;
    const zustand = { vorwaerts: 0, seitwaerts: 0, rennen: false, amBoden: true, vertikal: 0, zielen: false, neigung: 0 };
    if (d === 'gehen') zustand.vorwaerts = 3.2;
    if (d === 'rennen') {
      zustand.vorwaerts = 6.8;
      zustand.rennen = true;
    }
    if (d === 'seitwaerts') {
      zustand.seitwaerts = Math.sin(this.demoZeit * 0.8) > 0 ? 2.5 : -2.5;
      zustand.zielen = true;
    }
    if (d === 'zielen') zustand.zielen = true;
    if (d === 'schiessen') {
      zustand.zielen = true;
      if (Math.floor(this.demoZeit * 9) !== Math.floor((this.demoZeit - dt) * 9) && this.demoZeit % 2 < 1.2) this.animator.schuss(0.35);
    }
    if (d === 'springen') {
      const t = this.demoZeit % 1.6;
      const h = Math.max(0, 8.2 * t - 12 * t * t);
      zustand.amBoden = h <= 0.001 && t > 0.1;
      zustand.vertikal = 8.2 - 24 * t;
      this.modell.wurzel.position.y = h;
    } else {
      this.modell.wurzel.position.y = 0;
    }
    if (d === 'treffer' && this.demoZeit % 1.2 < dt) this.animator.getroffen(Math.random() > 0.5 ? 1 : -1);
    // Einmalige Aktionen wiederholen
    const einmalig = ['rolle', 'nachladen', 'waffenwechsel', 'faehigkeit', 'terminal'];
    if (einmalig.includes(d) && !this.animator.aktuelleAktion && this.demoZeit > 0.6) {
      this.demoZeit = 0;
      this.setzeDemo(d);
    }
    this.animator.update(dt, zustand);

    // Kamera: leicht schwebend, Kopf und Körper im Bild
    const breit = this.kamera.aspect > 1.2;
    this.kamera.position.set(breit ? 1.25 : 0, 1.15 + Math.sin(this.zeit * 0.3) * 0.04, 5.4);
    this.kamera.lookAt(breit ? 1.25 : 0, 0.98, 0);
    this.modell.wurzel.position.x = breit ? 0.0 : 0;
  }

  rendern(renderer) {
    renderer.render(this.szene, this.kamera);
  }
}

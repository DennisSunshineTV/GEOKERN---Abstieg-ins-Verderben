import * as THREE from 'three';

// Partikel, Leuchtspuren, Mündungsfeuer und Explosionen.

const tempV = new THREE.Vector3();

export class Effekte {
  constructor(szene) {
    this.szene = szene;
    this.partikel = [];
    this.spuren = [];
    this.lichter = [];

    // Gemeinsamer Partikel-Pool als Points
    this.max = 1500;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.max * 3);
    this.farb = new Float32Array(this.max * 3);
    this.groesse = new Float32Array(this.max);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.farb, 3));
    geo.setAttribute('groesse', new THREE.BufferAttribute(this.groesse, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute float groesse; varying vec3 vFarbe;
        void main() {
          vFarbe = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = groesse * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vFarbe;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(vFarbe, smoothstep(0.5, 0.0, d));
        }`,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.punkte = new THREE.Points(geo, mat);
    this.punkte.frustumCulled = false;
    szene.add(this.punkte);

    this.spurMaterial = new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.spurMaterialTuerkis = new THREE.MeshBasicMaterial({ color: 0x5ff6f0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.spurGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);

    // Licht-Pool (für Mündungsfeuer und Explosionen)
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffa040, 0, 8, 2);
      l.userData.pool = true; // immer aktiv, nicht vom Licht-Pool verwaltet
      l.userData.leben = 0;
      szene.add(l);
      this.lichter.push(l);
    }
  }

  partikelAusstossen(ort, anzahl, { farbe = 0xffa040, tempo = 6, leben = 0.5, groesse = 0.12, schwerkraft = -9, streuung = 1, richtung = null }) {
    const c = new THREE.Color(farbe);
    for (let i = 0; i < anzahl; i++) {
      if (this.partikel.length >= this.max) this.partikel.shift();
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(tempo * (0.3 + Math.random() * 0.7));
      if (richtung) v.addScaledVector(richtung, tempo * 0.8).multiplyScalar(streuung);
      this.partikel.push({ p: ort.clone(), v, leben: leben * (0.5 + Math.random() * 0.5), max: leben, c, g: groesse * (0.6 + Math.random() * 0.8), s: schwerkraft });
    }
  }

  blitz(ort, farbe = 0xffa040, staerke = 8, dauer = 0.06, reichweite = 8) {
    const l = this.lichter.reduce((a, b) => (a.userData.leben < b.userData.leben ? a : b));
    l.position.copy(ort);
    l.color.set(farbe);
    l.intensity = staerke;
    l.distance = reichweite;
    l.userData = { pool: true, leben: dauer, max: dauer, staerke };
  }

  spur(von, bis, tuerkis = false) {
    const m = new THREE.Mesh(this.spurGeo, (tuerkis ? this.spurMaterialTuerkis : this.spurMaterial).clone());
    m.position.copy(von);
    m.lookAt(bis);
    m.scale.set(tuerkis ? 3 : 1, tuerkis ? 3 : 1, von.distanceTo(bis));
    m.userData.leben = 0.07;
    this.szene.add(m);
    this.spuren.push(m);
  }

  muendungsfeuer(ort, richtung, tuerkis = false) {
    const farbe = tuerkis ? 0x5ff6f0 : 0xffa040;
    this.blitz(ort, farbe, tuerkis ? 14 : 9, 0.05, 7);
    this.partikelAusstossen(ort, tuerkis ? 10 : 6, { farbe, tempo: 4, leben: 0.08, groesse: tuerkis ? 0.25 : 0.16, schwerkraft: 0, richtung, streuung: 1 });
  }

  einschlag(ort, normale, farbe = 0xffc080) {
    this.partikelAusstossen(ort, 10, { farbe, tempo: 5, leben: 0.4, groesse: 0.07, richtung: normale });
  }

  explosion(ort, farbe = 0xff8a2a, groesse = 1) {
    this.blitz(ort, farbe, 40 * groesse, 0.35, 14 * groesse);
    this.partikelAusstossen(ort, 70 * groesse, { farbe, tempo: 9 * groesse, leben: 0.9, groesse: 0.22 * groesse, schwerkraft: -4 });
    this.partikelAusstossen(ort, 30 * groesse, { farbe: 0xfff0c0, tempo: 4 * groesse, leben: 0.35, groesse: 0.35 * groesse, schwerkraft: 0 });
    this.partikelAusstossen(ort, 40, { farbe: 0x553322, tempo: 3, leben: 1.6, groesse: 0.3, schwerkraft: 1.2 });
  }

  update(dt) {
    // Partikel
    let n = 0;
    for (let i = this.partikel.length - 1; i >= 0; i--) {
      const t = this.partikel[i];
      t.leben -= dt;
      if (t.leben <= 0) {
        this.partikel.splice(i, 1);
        continue;
      }
      t.v.y += t.s * dt;
      t.v.multiplyScalar(1 - dt * 1.5);
      t.p.addScaledVector(t.v, dt);
    }
    for (const t of this.partikel) {
      const a = t.leben / t.max;
      this.pos[n * 3] = t.p.x;
      this.pos[n * 3 + 1] = t.p.y;
      this.pos[n * 3 + 2] = t.p.z;
      this.farb[n * 3] = t.c.r * a;
      this.farb[n * 3 + 1] = t.c.g * a;
      this.farb[n * 3 + 2] = t.c.b * a;
      this.groesse[n] = t.g;
      n++;
    }
    const geo = this.punkte.geometry;
    geo.setDrawRange(0, n);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.attributes.groesse.needsUpdate = true;

    // Leuchtspuren
    for (let i = this.spuren.length - 1; i >= 0; i--) {
      const s = this.spuren[i];
      s.userData.leben -= dt;
      s.material.opacity = Math.max(0, s.userData.leben / 0.07);
      if (s.userData.leben <= 0) {
        this.szene.remove(s);
        s.material.dispose();
        this.spuren.splice(i, 1);
      }
    }

    // Lichter
    for (const l of this.lichter) {
      if (l.userData.leben > 0) {
        l.userData.leben -= dt;
        l.intensity = Math.max(0, (l.userData.leben / l.userData.max) * l.userData.staerke);
      } else l.intensity = 0;
    }
  }

  entsorgen() {
    this.szene.remove(this.punkte);
    for (const s of this.spuren) this.szene.remove(s);
    for (const l of this.lichter) this.szene.remove(l);
  }
}

export { tempV };

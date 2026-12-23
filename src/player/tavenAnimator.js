// ---------------------------------------------------------------------------
// Prozeduraler Animator für Taven Rhyl.
// Jede Animation berechnet eine Zielpose; die Gelenke werden weich dorthin
// überblendet. Dadurch gehen alle Animationen fließend ineinander über.
//
// Animationen: Stehen, Gehen, Rennen, Springen, Seitwärtsbewegung,
// Ausweichrolle, Zielen, Schießen, Nachladen, Waffenwechsel, Spezialfähigkeit,
// Terminal bedienen, Trefferreaktion, Niederlage, Sieg.
// ---------------------------------------------------------------------------

const GELENKE = [
  'huefte', 'wirbel', 'brust', 'hals', 'kopf',
  'schulterL', 'ellbogenL', 'handL', 'schulterR', 'ellbogenR', 'handR',
  'oberschenkelL', 'knieL', 'knoechelL', 'oberschenkelR', 'knieR', 'knoechelR',
];

// Dauer der einmaligen Aktionen in Sekunden
export const AKTIONEN = {
  rolle: 0.62,
  nachladen: 1.5,
  waffenwechsel: 0.75,
  faehigkeit: 1.0,
  terminal: 2.4,
  niederlage: 1.9,
  sieg: 2.2,
};

const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const glatt = (t) => t * t * (3 - 2 * t);
const glocke = (t) => Math.sin(Math.PI * klemme(t, 0, 1));
const bereich = (t, a, b) => klemme((t - a) / (b - a), 0, 1);

function leerePose() {
  const p = { hueftY: 0 };
  for (const n of GELENKE) p[n] = [0, 0, 0];
  return p;
}

export class TavenAnimator {
  constructor(modell) {
    this.m = modell;
    this.g = modell.gelenke;
    this.basisHueftY = this.g.huefte.position.y;
    this.pose = leerePose();
    this.phase = 0;
    this.zeit = 0;
    this.gewichtZielen = 0;
    this.gewichtLuft = 0;
    this.gewichtRennen = 0;
    this.rueckstoss = 0;
    this.treffer = 0;
    this.trefferSeite = 1;
    this.aktion = null; // { name, t, dauer, ereignisse }
    this.schildStaerke = 0;
    this.schrittCallback = null;
    this.letzteSchrittSeite = 0;
    this.waffeAufRuecken = false;
  }

  // Startet eine einmalige Aktion. ereignisse: { zeitpunkt (0..1): funktion }
  starte(name, ereignisse = {}) {
    this.aktion = { name, t: 0, dauer: AKTIONEN[name], ereignisse: { ...ereignisse }, erledigt: new Set() };
  }

  get aktuelleAktion() {
    return this.aktion ? this.aktion.name : null;
  }

  aktionFortschritt() {
    return this.aktion ? this.aktion.t : 0;
  }

  stoppeAktion() {
    this.aktion = null;
  }

  schuss(staerke = 1) {
    this.rueckstoss = Math.min(1.5, this.rueckstoss + staerke);
  }

  getroffen(seite = 1) {
    this.treffer = 1;
    this.trefferSeite = seite;
  }

  // zustand: { vorwaerts, seitwaerts (m/s, lokal), rennen, amBoden, zielen, neigung }
  update(dt, zustand) {
    this.zeit += dt;
    const g = this.g;
    const p = leerePose();

    // ---------- Gewichte ----------
    const tempo = Math.hypot(zustand.vorwaerts, zustand.seitwaerts);
    const ziel = zustand.zielen && !this.blockiertZielen() ? 1 : 0;
    this.gewichtZielen += (ziel - this.gewichtZielen) * Math.min(1, dt * 12);
    this.gewichtLuft += ((zustand.amBoden ? 0 : 1) - this.gewichtLuft) * Math.min(1, dt * 10);
    this.gewichtRennen += ((zustand.rennen && tempo > 3 ? 1 : 0) - this.gewichtRennen) * Math.min(1, dt * 6);
    this.rueckstoss = Math.max(0, this.rueckstoss - dt * 9);
    this.treffer = Math.max(0, this.treffer - dt * 3.5);

    // ---------- Stehen (Atmung) ----------
    const atem = Math.sin(this.zeit * 1.7);
    p.brust[0] += atem * 0.018;
    p.kopf[0] += -atem * 0.01;
    p.schulterL[2] += 0.13 + atem * 0.01;
    p.ellbogenL[0] += -0.18;
    p.handL[1] += -0.2;
    // Gewehr locker gesenkt halten (wie im Konzeptbild)
    p.schulterR[0] += -0.12;
    p.schulterR[2] += -0.14;
    p.ellbogenR[0] += -0.55;
    p.handR[1] += 0.25;
    p.oberschenkelL[2] += 0.04;
    p.oberschenkelR[2] += -0.04;
    p.kopf[1] += Math.sin(this.zeit * 0.4) * 0.12 * (1 - this.gewichtZielen);

    // ---------- Gehen / Rennen / Seitwärts ----------
    if (tempo > 0.05) {
      const zyklus = 1.45 + this.gewichtRennen * 0.95;
      this.phase += (dt * tempo * Math.PI * 2) / zyklus;
      const amp = klemme(tempo / 3.2, 0, 1) * (0.55 + this.gewichtRennen * 0.4);
      const f = zustand.vorwaerts / tempo;
      const s = zustand.seitwaerts / tempo;
      const sinP = Math.sin(this.phase);
      const cosP = Math.cos(this.phase);
      const seitAnteil = Math.abs(s);

      p.oberschenkelL[0] += -sinP * amp * f;
      p.oberschenkelR[0] += sinP * amp * f;
      p.oberschenkelL[2] += sinP * amp * 0.45 * s;
      p.oberschenkelR[2] += -sinP * amp * 0.45 * s;
      const hebL = Math.max(0, cosP * Math.sign(f || 1));
      const hebR = Math.max(0, -cosP * Math.sign(f || 1));
      p.knieL[0] += amp * (0.15 + 1.35 * hebL) * (1 - seitAnteil * 0.4) + seitAnteil * amp * 0.5 * Math.max(0, cosP);
      p.knieR[0] += amp * (0.15 + 1.35 * hebR) * (1 - seitAnteil * 0.4) + seitAnteil * amp * 0.5 * Math.max(0, -cosP);
      p.knoechelL[0] += -p.oberschenkelL[0] * 0.25 - hebL * amp * 0.3;
      p.knoechelR[0] += -p.oberschenkelR[0] * 0.25 - hebR * amp * 0.3;
      p.hueftY += amp * (0.035 * Math.abs(cosP) - 0.04) - this.gewichtRennen * 0.04;
      p.huefte[1] += sinP * 0.08 * amp * f;
      p.wirbel[0] += (0.05 + this.gewichtRennen * 0.2) * amp * f;
      p.brust[1] += -sinP * 0.1 * amp * f;
      // Arme schwingen gegengleich (links frei, rechts mit Waffe gedämpft)
      p.schulterL[0] += sinP * amp * 0.75 * f;
      p.ellbogenL[0] += -amp * (0.3 + this.gewichtRennen * 0.9);
      p.schulterR[0] += -sinP * amp * 0.25 * f - this.gewichtRennen * 0.35;
      p.ellbogenR[0] += -this.gewichtRennen * 0.5;

      // Schrittgeräusch
      const seite = sinP > 0 ? 1 : -1;
      if (seite !== this.letzteSchrittSeite && zustand.amBoden) {
        this.letzteSchrittSeite = seite;
        this.schrittCallback?.(this.gewichtRennen);
      }
    }

    // ---------- Springen ----------
    if (this.gewichtLuft > 0.01) {
      const w = this.gewichtLuft;
      const steigt = zustand.vertikal > 0 ? 1 : 0;
      p.oberschenkelL[0] += -0.7 * w;
      p.knieL[0] += 1.1 * w;
      p.oberschenkelR[0] += (-0.15 + 0.25 * (1 - steigt)) * w;
      p.knieR[0] += 0.55 * w;
      p.knoechelL[0] += 0.3 * w;
      p.schulterL[0] += -0.5 * w;
      p.schulterL[2] += 0.45 * w;
      p.wirbel[0] += 0.08 * w;
    }

    // ---------- Zielen & Schießen ----------
    const wz = this.gewichtZielen;
    if (wz > 0.001) {
      const n = zustand.neigung || 0;
      mische(p.schulterR, [-1.02, 0.25, -0.12], wz);
      mische(p.ellbogenR, [-0.55, 0, 0], wz);
      mische(p.handR, [0.02, 0, 0], wz);
      mische(p.schulterL, [-1.18, -0.2, -0.62], wz);
      mische(p.ellbogenL, [-1.05, 0, 0], wz);
      mische(p.handL, [0, 0, 0], wz);
      p.wirbel[0] += -n * 0.3 * wz;
      p.brust[0] += -n * 0.5 * wz;
      p.kopf[0] += -n * 0.2 * wz;
      p.brust[1] += -0.12 * wz;
      p.kopf[1] += 0.1 * wz;
      p.kopf[0] += 0.08 * wz;
    }
    if (this.rueckstoss > 0) {
      const r = this.rueckstoss;
      p.brust[0] += -0.05 * r;
      p.schulterR[0] += -0.12 * r;
      p.ellbogenR[0] += 0.08 * r;
      p.schulterL[0] += -0.06 * r;
      p.kopf[0] += -0.03 * r;
    }

    // ---------- Einmalige Aktionen ----------
    let rumpfDrehung = 0;
    let daempfung = 14;
    if (this.aktion) {
      const a = this.aktion;
      a.t = Math.min(1, a.t + dt / a.dauer);
      for (const [zeitpunkt, fn] of Object.entries(a.ereignisse)) {
        if (a.t >= Number(zeitpunkt) && !a.erledigt.has(zeitpunkt)) {
          a.erledigt.add(zeitpunkt);
          fn();
        }
      }
      const t = a.t;
      const w = glocke(t);
      switch (a.name) {
        case 'rolle': {
          rumpfDrehung = glatt(t) * Math.PI * 2;
          daempfung = 30;
          p.hueftY += -0.42 * w;
          ueberschreibe(p, {
            wirbel: [0.6, 0, 0], brust: [0.45, 0, 0], kopf: [0.5, 0, 0],
            oberschenkelL: [-1.9, 0, 0.1], knieL: [2.3, 0, 0], oberschenkelR: [-1.7, 0, -0.1], knieR: [2.2, 0, 0],
            schulterL: [-1.3, 0, -0.3], ellbogenL: [-1.6, 0, 0], schulterR: [-1.1, 0, 0.2], ellbogenR: [-1.2, 0, 0],
          }, klemme(w * 1.6, 0, 1));
          break;
        }
        case 'nachladen': {
          const runter = bereich(t, 0.15, 0.35) - bereich(t, 0.55, 0.75);
          ueberschreibe(p, {
            schulterR: [-0.75, 0.35, -0.1], ellbogenR: [-1.05, 0, 0], handR: [0, 0, -0.55],
            schulterL: [-0.65 + runter * 0.6, -0.15, -0.45 + runter * 0.5], ellbogenL: [-1.55 + runter * 0.9, 0, 0],
            kopf: [0.32, 0.2, 0], brust: [0.08, -0.15, 0],
          }, klemme(w * 2, 0, 1));
          this.m.waffen.aktiv?.userData.teile.magazin && (this.m.waffen.aktiv.userData.teile.magazin.visible = t < 0.25 || t > 0.62);
          this.m.ersatzMagazin.visible = t > 0.4 && t < 0.62;
          break;
        }
        case 'waffenwechsel': {
          const hoch = glocke(t);
          ueberschreibe(p, {
            schulterR: [-2.7, -0.2, -0.35], ellbogenR: [-1.9, 0, 0], handR: [0, 0, 0],
            brust: [0, -0.25, 0], kopf: [0, -0.25, 0],
          }, klemme(hoch * 1.5, 0, 1));
          break;
        }
        case 'faehigkeit': {
          const sammeln = 1 - bereich(t, 0.35, 0.5);
          const aus = bereich(t, 0.38, 0.55) * (1 - bereich(t, 0.8, 1));
          const ws = klemme(w * 2.2, 0, 1);
          ueberschreibe(p, {
            schulterL: [-1.35 * sammeln - 0.25 * aus, 0, -0.65 * sammeln + 1.35 * aus],
            schulterR: [-1.35 * sammeln - 0.25 * aus, 0, 0.65 * sammeln - 1.35 * aus],
            ellbogenL: [-1.3 * sammeln - 0.2 * aus, 0, 0], ellbogenR: [-1.3 * sammeln - 0.2 * aus, 0, 0],
            brust: [0.25 * sammeln - 0.3 * aus, 0, 0], kopf: [0.2 * sammeln - 0.2 * aus, 0, 0],
            oberschenkelL: [-0.35 * sammeln, 0, 0.2 * aus], oberschenkelR: [0.1, 0, -0.2 * aus], knieL: [0.6 * sammeln + 0.2, 0, 0], knieR: [0.4, 0, 0],
          }, ws);
          p.hueftY += -0.12 * ws * sammeln - 0.05 * aus;
          break;
        }
        case 'terminal': {
          const ws = klemme(w * 3, 0, 1);
          const tippen = Math.sin(this.zeit * 26) * 0.12 * bereich(t, 0.2, 0.3) * (1 - bereich(t, 0.8, 0.9));
          ueberschreibe(p, {
            schulterR: [-1.15, 0.3, 0.15], ellbogenR: [-0.75 + tippen, 0, 0], handR: [0.4, 0, 0],
            schulterL: [-0.85, -0.35, -0.35], ellbogenL: [-1.7, 0, 0], handL: [0, 0, -0.9],
            kopf: [0.38, 0.12, 0], brust: [0.12, 0, 0], wirbel: [0.06, 0, 0],
          }, ws);
          this.m.hologramm.visible = t > 0.15 && t < 0.88;
          this.m.hologramm.material.opacity = 0.25 + Math.sin(this.zeit * 30) * 0.08;
          break;
        }
        case 'niederlage': {
          const knien = glatt(bereich(t, 0, 0.35));
          const fallen = glatt(bereich(t, 0.45, 0.85));
          daempfung = 18;
          ueberschreibe(p, {
            oberschenkelL: [-0.3, 0, 0.1], knieL: [2.1, 0, 0], knoechelL: [0.6, 0, 0],
            oberschenkelR: [0.1, 0, -0.1], knieR: [2.0, 0, 0], knoechelR: [0.6, 0, 0],
            wirbel: [0.35, 0, 0], brust: [0.3, 0.1, 0.1], kopf: [0.4 - fallen * 0.6, 0.3 * fallen, 0],
            schulterL: [0.2 - fallen * 2.4, 0, 0.3 + fallen * 0.3], ellbogenL: [-0.3 - fallen * 0.5, 0, 0],
            schulterR: [0.15 - fallen * 2.4, 0, -0.3 - fallen * 0.3], ellbogenR: [-0.3 - fallen * 0.5, 0, 0],
          }, knien);
          p.hueftY += -0.43 * knien - 0.08 * fallen;
          rumpfDrehung = fallen * 1.45;
          break;
        }
        case 'sieg': {
          const ws = glatt(bereich(t, 0, 0.25));
          const pumpen = Math.sin(this.zeit * 5) * 0.08 * bereich(t, 0.3, 0.5);
          ueberschreibe(p, {
            schulterR: [-2.85 + pumpen, 0, -0.2], ellbogenR: [-0.35 + pumpen, 0, 0], handR: [0, 0, 0],
            schulterL: [0.1, 0, 0.55], ellbogenL: [-1.5, 0, 0], handL: [0, 0, 0.3],
            brust: [-0.12, 0, 0], kopf: [-0.2, 0, 0],
            oberschenkelL: [0, 0, 0.12], oberschenkelR: [0, 0, -0.12],
          }, ws);
          break;
        }
      }
      if (a.t >= 1 && a.name !== 'niederlage' && a.name !== 'sieg') {
        if (a.name === 'nachladen') this.m.ersatzMagazin.visible = false;
        if (a.name === 'terminal') this.m.hologramm.visible = false;
        this.aktion = null;
      }
    }

    // ---------- Trefferreaktion (additiv) ----------
    if (this.treffer > 0) {
      const tr = Math.sin(this.treffer * Math.PI) * this.treffer;
      p.brust[0] += -0.35 * tr;
      p.brust[2] += 0.2 * tr * this.trefferSeite;
      p.kopf[0] += -0.35 * tr;
      p.wirbel[0] += -0.15 * tr;
      p.schulterL[2] += 0.3 * tr;
      p.schulterR[2] += -0.3 * tr;
    }

    // ---------- Pose anwenden (weich überblenden) ----------
    const k = 1 - Math.exp(-daempfung * dt);
    for (const n of GELENKE) {
      const r = g[n].rotation;
      const z = p[n];
      r.x += (z[0] - r.x) * k;
      r.y += (z[1] - r.y) * k;
      r.z += (z[2] - r.z) * k;
    }
    const zielY = this.basisHueftY + p.hueftY;
    g.huefte.position.y += (zielY - g.huefte.position.y) * k;
    // Rumpfdrehung (Rolle, Sturz) wird direkt gesetzt, damit die volle Drehung klappt
    g.rumpfPivot.rotation.x = rumpfDrehung;

    // ---------- Mantel folgt den Beinen ----------
    const oL = g.oberschenkelL.rotation.x;
    const oR = g.oberschenkelR.rotation.x;
    for (const teil of g.mantel) {
      const d = teil.userData;
      const bein = d.links ? oL : oR;
      let x = -0.06;
      if (d.seite === 'vorne') x += Math.min(0, bein) * 0.85;
      else if (d.seite === 'hinten') x += -Math.max(0, Math.max(oL, oR)) * 0.7 - tempo * 0.04 - this.gewichtLuft * 0.3;
      else x += -Math.abs(bein) * 0.3 - tempo * 0.02;
      teil.rotation.x += (x - teil.rotation.x) * Math.min(1, dt * 12);
    }

    // ---------- Leuchten & Schild ----------
    const puls = 1.5 + Math.sin(this.zeit * 3) * 0.25;
    const faehigkeitsGlanz = this.aktion?.name === 'faehigkeit' ? glocke(this.aktion.t) * 3 : 0;
    this.m.leuchtMaterial.tuerkis.emissiveIntensity = puls + faehigkeitsGlanz;
    if (this.m.extra.sensor) this.m.extra.sensor.scale.setScalar(1 + Math.sin(this.zeit * 6) * 0.25);

    const schild = this.m.schild;
    const sm = schild.material.uniforms;
    sm.zeit.value = this.zeit;
    sm.staerke.value += (this.schildStaerke - sm.staerke.value) * Math.min(1, dt * 8);
    schild.visible = sm.staerke.value > 0.01;
    schild.rotation.y += dt * 0.6;
  }

  blockiertZielen() {
    const n = this.aktion?.name;
    return n === 'rolle' || n === 'nachladen' || n === 'waffenwechsel' || n === 'faehigkeit' || n === 'terminal' || n === 'niederlage' || n === 'sieg';
  }
}

function mische(ziel, wert, w) {
  ziel[0] += (wert[0] - ziel[0]) * w;
  ziel[1] += (wert[1] - ziel[1]) * w;
  ziel[2] += (wert[2] - ziel[2]) * w;
}

function ueberschreibe(p, werte, w) {
  for (const [n, v] of Object.entries(werte)) mische(p[n], v, w);
}

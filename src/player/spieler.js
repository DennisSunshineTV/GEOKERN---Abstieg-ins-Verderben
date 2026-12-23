import * as THREE from 'three';
import { baueTaven } from './tavenModell.js';
import { TavenAnimator } from './tavenAnimator.js';
import { Waffenzustand } from '../kampf/waffen.js';
import { spiele } from '../kern/audio.js';
import { verdichten } from '../welt/grafik.js';

// Spielfigur Taven Rhyl: Bewegung, Kampf, Fähigkeiten, Lebenspunkte.

const SCHWERKRAFT = -24;
const GEHEN = 3.3;
const RENNEN = 6.8;
const ZIELEN_TEMPO = 2.5;
const ROLLE_TEMPO = 8.5;
const SPRUNG = 8.2;
const RADIUS = 0.38;

const ray = new THREE.Raycaster();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();

const winkelDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export class Spieler {
  constructor(szene, effekte, schwierigkeit) {
    this.modell = baueTaven();
    this.animator = new TavenAnimator(this.modell);
    verdichten(this.modell.wurzel, this);
    this.animator.schrittCallback = () => spiele('schritt');
    this.szene = szene;
    this.effekte = effekte;
    this.schwierigkeit = schwierigkeit;
    szene.add(this.modell.wurzel);

    this.position = this.modell.wurzel.position;
    this.geschwindigkeit = new THREE.Vector3();
    this.gier = 0;
    this.amBoden = true;
    this.lebenMax = 100;
    this.leben = 100;
    this.schildMax = 100;
    this.schild = 100;
    this.seitSchaden = 99;
    this.tot = false;
    this.gewonnen = false;
    this.unverwundbar = 0;
    this.schildImpuls = 0; // verbleibende Dauer
    this.faehigkeitAbklingzeit = 0;
    this.FAEHIGKEIT_ABKLINGZEIT = 12;
    this.zielZeit = 0; // nach Hüftschüssen kurz in Zielhaltung bleiben
    this.rolleRichtung = new THREE.Vector3();
    this.hitze = 0;
    this.anzug = { hitzeschutz: 0.4, druckschutz: 0.3, kuehlung: 1 };

    this.waffen = { pulsgewehr: new Waffenzustand('pulsgewehr'), plasmawerfer: new Waffenzustand('plasmawerfer') };
    this.aktiveWaffe = 'pulsgewehr';
    this.waffeAnbringen();
    for (const w of [this.modell.waffen.pulsgewehr, this.modell.waffen.plasmawerfer]) verdichten(w, this);
  }

  get waffe() {
    return this.waffen[this.aktiveWaffe];
  }

  waffeAnbringen(versteckt = false) {
    const { gelenke: G, waffen } = this.modell;
    const aktiv = waffen[this.aktiveWaffe];
    const andere = waffen[this.aktiveWaffe === 'pulsgewehr' ? 'plasmawerfer' : 'pulsgewehr'];
    (versteckt ? G.waffeRuecken2 : G.waffeHand).add(aktiv);
    G.waffeRuecken.add(andere);
    aktiv.userData.teile.magazin.visible = true;
    this.modell.waffen.aktiv = aktiv;
  }

  get beschaeftigt() {
    return this.animator.blockiertZielen();
  }

  // --------------------------------------------------------------------
  update(dt, eingabe, kamera, welt, einstellungen) {
    const a = this.animator;
    const aktion = a.aktuelleAktion;
    const handlungsfaehig = !this.tot && !this.gewonnen;

    // ---------- Kamera drehen ----------
    if (!this.tot) kamera.drehen(eingabe.maus.dx, eingabe.maus.dy, einstellungen.empfindlichkeit, einstellungen.invertieren);

    // ---------- Bewegungseingabe ----------
    let ix = 0, iz = 0;
    if (handlungsfaehig) {
      if (eingabe.taste('KeyW')) iz += 1;
      if (eingabe.taste('KeyS')) iz -= 1;
      if (eingabe.taste('KeyA')) ix -= 1;
      if (eingabe.taste('KeyD')) ix += 1;
    }
    const vorwaerts = v1.set(Math.sin(kamera.gier), 0, Math.cos(kamera.gier));
    const rechts = v2.set(-Math.cos(kamera.gier), 0, Math.sin(kamera.gier));
    const wunsch = new THREE.Vector3().addScaledVector(vorwaerts, iz).addScaledVector(rechts, ix);
    if (wunsch.lengthSq() > 1) wunsch.normalize();

    const zielTaste = handlungsfaehig && eingabe.maus.rechts;
    const schiessTaste = handlungsfaehig && (this.waffe.def.automatisch ? eingabe.maus.links : eingabe.maus.linksNeu);
    if (schiessTaste) this.zielZeit = 0.6;
    this.zielZeit = Math.max(0, this.zielZeit - dt);
    const zielen = (zielTaste || this.zielZeit > 0) && !this.beschaeftigt;
    const rennen = handlungsfaehig && eingabe.taste('ShiftLeft') && iz > 0 && !zielTaste && aktion !== 'nachladen';

    // ---------- Aktionen auslösen ----------
    if (handlungsfaehig && !aktion) {
      if (eingabe.neuGedrueckt('KeyQ') && this.amBoden) this.rolle(wunsch.lengthSq() > 0.01 ? wunsch : vorwaerts);
      else if (eingabe.neuGedrueckt('Space') && this.amBoden) {
        this.geschwindigkeit.y = SPRUNG;
        this.amBoden = false;
        spiele('sprung');
      } else if (eingabe.neuGedrueckt('KeyR') && this.waffe.kannNachladen()) this.nachladen();
      else if (eingabe.neuGedrueckt('Digit1') && this.aktiveWaffe !== 'pulsgewehr') this.waffenwechsel('pulsgewehr');
      else if (eingabe.neuGedrueckt('Digit2') && this.aktiveWaffe !== 'plasmawerfer') this.waffenwechsel('plasmawerfer');
      else if (eingabe.maus.rad !== 0) this.waffenwechsel(this.aktiveWaffe === 'pulsgewehr' ? 'plasmawerfer' : 'pulsgewehr');
      else if (eingabe.neuGedrueckt('KeyF') && this.faehigkeitAbklingzeit <= 0) this.faehigkeit(welt);
      else if (eingabe.neuGedrueckt('KeyE') && welt.interaktionsZiel) this.terminal(welt.interaktionsZiel);
    }

    // ---------- Horizontale Bewegung ----------
    let sollTempo = rennen ? RENNEN : zielen ? ZIELEN_TEMPO : GEHEN;
    if (aktion === 'nachladen' || aktion === 'waffenwechsel') sollTempo *= 0.7;
    if (aktion === 'faehigkeit' || aktion === 'terminal' || this.tot || this.gewonnen) sollTempo = 0;

    if (aktion === 'rolle') {
      const t = a.aktionFortschritt();
      const tempo = ROLLE_TEMPO * (1 - t * 0.6);
      this.geschwindigkeit.x = this.rolleRichtung.x * tempo;
      this.geschwindigkeit.z = this.rolleRichtung.z * tempo;
    } else {
      const ziel = wunsch.clone().multiplyScalar(sollTempo);
      const beschl = this.amBoden ? 14 : 3;
      this.geschwindigkeit.x += (ziel.x - this.geschwindigkeit.x) * Math.min(1, dt * beschl);
      this.geschwindigkeit.z += (ziel.z - this.geschwindigkeit.z) * Math.min(1, dt * beschl);
    }

    // ---------- Ausrichtung ----------
    if (!this.tot && aktion !== 'rolle') {
      let sollGier = null;
      if (zielen || aktion === 'nachladen' || aktion === 'faehigkeit') sollGier = kamera.gier;
      else if (wunsch.lengthSq() > 0.01) sollGier = Math.atan2(wunsch.x, wunsch.z);
      if (sollGier !== null) {
        const tempo = zielen ? 22 : 10;
        this.gier += winkelDiff(this.gier, sollGier) * Math.min(1, dt * tempo);
      }
    }
    this.modell.wurzel.rotation.y = this.gier;

    // ---------- Schwerkraft & Kollision ----------
    this.geschwindigkeit.y += SCHWERKRAFT * dt;
    const warAmBoden = this.amBoden;
    const fallTempo = this.geschwindigkeit.y;
    this.position.addScaledVector(this.geschwindigkeit, dt);
    welt.kollidieren(this.position, RADIUS);
    const boden = welt.bodenHoehe(this.position.x, this.position.z, this.position.y);
    // Beim Gehen über sanfte Gefälle und flache Stufen am Boden bleiben
    if (warAmBoden && this.geschwindigkeit.y <= 0 && this.position.y - boden < 0.3) this.position.y = Math.min(this.position.y, boden);
    if (this.position.y <= boden) {
      this.position.y = boden;
      this.geschwindigkeit.y = 0;
      this.amBoden = true;
      if (!warAmBoden && fallTempo < -6) spiele('landung');
    } else if (this.position.y > boden + 0.05) {
      this.amBoden = false;
    }
    // Sturz: tödlich, wenn man 25 m unter den letzten festen Boden fällt
    if (this.amBoden || this.letzterBoden === undefined) this.letzterBoden = this.position.y;
    if (this.position.y < this.letzterBoden - 25) this.schaden(9999, null, true);

    // ---------- Waffen ----------
    for (const w of Object.values(this.waffen)) w.abklingzeit = Math.max(0, w.abklingzeit - dt);
    if (schiessTaste && !this.beschaeftigt && handlungsfaehig) {
      if (this.waffe.kannSchiessen()) this.schiessen(kamera, welt, zielTaste);
      else if (this.waffe.imMagazin === 0 && this.waffe.abklingzeit <= 0) {
        if (this.waffe.kannNachladen()) this.nachladen();
        else if (eingabe.maus.linksNeu) spiele('leer');
      }
    }

    // ---------- Schild & Fähigkeit ----------
    this.seitSchaden += dt;
    this.faehigkeitAbklingzeit = Math.max(0, this.faehigkeitAbklingzeit - dt);
    this.unverwundbar = Math.max(0, this.unverwundbar - dt);
    if (this.schildImpuls > 0) {
      this.schildImpuls -= dt;
      a.schildStaerke = Math.min(1, this.schildImpuls * 2) * 1.0;
    } else {
      a.schildStaerke = 0;
    }
    if (this.seitSchaden > 3.5 && !this.tot) {
      this.schild = Math.min(this.schildMax, this.schild + dt * 22 * this.schwierigkeit.regeneration);
    }

    // ---------- Umgebungshitze (Hitzeschutzsystem) ----------
    this.hitze = welt.hitzeAn ? welt.hitzeAn(this.position) : 0;
    if (this.hitze > 0 && !this.tot) {
      const roh = this.hitze * 18 * dt * (1 - this.anzug.hitzeschutz);
      this.schaden(roh, null, true);
    }

    // ---------- Animation ----------
    const lokal = v1.copy(this.geschwindigkeit).setY(0).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.gier);
    a.update(dt, {
      vorwaerts: aktion === 'rolle' ? 0 : lokal.z,
      seitwaerts: aktion === 'rolle' ? 0 : lokal.x,
      rennen,
      amBoden: this.amBoden || aktion === 'rolle',
      vertikal: this.geschwindigkeit.y,
      zielen: zielen && !this.tot,
      neigung: kamera.neigung,
    });

    // Waffenleuchten
    for (const l of this.modell.waffen.aktiv.userData.teile.leuchten) {
      l.material.emissiveIntensity = 1.5 + this.waffe.abklingzeit * 6;
    }

    return { zielen: zielen || zielTaste, rennen, tot: this.tot };
  }

  // --------------------------------------------------------------------
  rolle(richtung) {
    this.rolleRichtung.copy(richtung).setY(0).normalize();
    this.gier = Math.atan2(this.rolleRichtung.x, this.rolleRichtung.z);
    this.unverwundbar = 0.45;
    this.animator.starte('rolle');
    spiele('rolle');
  }

  nachladen() {
    this.animator.starte('nachladen', { 0.62: () => this.waffe.nachladen() });
    spiele('nachladen');
  }

  waffenwechsel(neu) {
    this.animator.starte('waffenwechsel', {
      0.5: () => {
        this.aktiveWaffe = neu;
        this.waffeAnbringen();
      },
    });
    spiele('wechsel');
  }

  faehigkeit(welt) {
    this.faehigkeitAbklingzeit = this.FAEHIGKEIT_ABKLINGZEIT;
    this.animator.starte('faehigkeit', {
      0.42: () => {
        this.schildImpuls = 5;
        this.schild = this.schildMax;
        spiele('schild');
        const ort = this.position.clone().setY(this.position.y + 1);
        this.effekte.blitz(ort, 0x36e6e0, 30, 0.5, 12);
        this.effekte.partikelAusstossen(ort, 120, { farbe: 0x36e6e0, tempo: 14, leben: 0.6, groesse: 0.18, schwerkraft: 0 });
        welt.flaechenSchaden?.(ort, 6, 45, true);
        welt.kamera?.schuetteln(0.4);
      },
    });
  }

  terminal(ziel) {
    this.waffeAnbringen(true);
    this.gier = Math.atan2(ziel.ort.x - this.position.x, ziel.ort.z - this.position.z);
    spiele('terminal');
    this.animator.starte('terminal', {
      0.8: () => ziel.ausloesen(),
      0.95: () => this.waffeAnbringen(),
    });
  }

  schiessen(kamera, welt, gezielt) {
    const w = this.waffe;
    const d = w.def;
    w.imMagazin--;
    w.abklingzeit = 1 / d.feuerrate;

    const kam = kamera.kamera;
    const richtung = kamera.blickRichtung(new THREE.Vector3());
    const streuung = gezielt ? d.streuung : d.streuungHuefte;
    richtung.x += (Math.random() - 0.5) * streuung * 2;
    richtung.y += (Math.random() - 0.5) * streuung * 2;
    richtung.z += (Math.random() - 0.5) * streuung * 2;
    richtung.normalize();

    ray.set(kam.position, richtung);
    ray.near = kamera.aktuellerAbstand;
    ray.far = d.reichweite;
    const treffer = ray.intersectObjects(welt.trefferObjekte, false)[0];
    const ende = treffer ? treffer.point : kam.position.clone().addScaledVector(richtung, d.reichweite);

    const muendung = this.modell.waffen.aktiv.userData.teile.muendung.getWorldPosition(new THREE.Vector3());
    const schussRichtung = ende.clone().sub(muendung).normalize();
    this.effekte.muendungsfeuer(muendung, schussRichtung, d.tuerkis);
    this.effekte.spur(muendung, ende, d.tuerkis);
    this.animator.schuss(d.rueckstoss);
    kamera.schuetteln(d.kameraWackeln);
    spiele(d.sound);

    if (treffer) {
      const normale = treffer.face ? treffer.face.normal.clone().transformDirection(treffer.object.matrixWorld) : schussRichtung.clone().negate();
      const ziel = treffer.object.userData.ziel;
      // Direkter Treffer (mit Angabe des getroffenen Bauteils, z. B. Schwachstellen)
      if (ziel) welt.trefferMelden?.(ziel.schaden(d.schaden, treffer.point, { mesh: treffer.object }));
      if (d.flaechenschaden > 0) {
        this.effekte.explosion(treffer.point, 0x36e6e0, 0.6);
        welt.flaechenSchaden?.(treffer.point, d.flaechenschaden, d.schaden * 0.5, false, ziel);
        kamera.schuetteln(0.25);
        spiele('explosion');
      } else {
        this.effekte.einschlag(treffer.point, normale);
        if (!ziel) spiele('einschlag');
      }
    }
  }

  // Schaden erhalten. umgebung = Hitze o. Ä. (keine Trefferreaktion)
  schaden(menge, quelle, umgebung = false) {
    if (this.tot || this.gewonnen) return;
    if (!umgebung && (this.unverwundbar > 0 || this.schildImpuls > 0)) return;
    const s = menge * this.schwierigkeit.schadenErhalten;
    this.seitSchaden = 0;
    const vomSchild = Math.min(this.schild, s);
    this.schild -= vomSchild;
    this.leben -= s - vomSchild;
    if (!umgebung) {
      let seite = 1;
      if (quelle) {
        v1.copy(quelle).sub(this.position);
        seite = Math.sign(v1.x * Math.cos(this.gier) - v1.z * Math.sin(this.gier)) || 1;
      }
      if (!this.animator.aktuelleAktion) this.animator.getroffen(seite);
      spiele('treffer');
    }
    if (this.leben <= 0) {
      this.leben = 0;
      this.tot = true;
      this.animator.starte('niederlage');
      spiele('niederlage');
    }
  }

  siegen() {
    if (this.tot) return;
    this.gewonnen = true;
    this.waffeAnbringen(true);
    this.animator.starte('sieg');
  }

  // Anzugstufe 1–5: zusätzliche Schutzmodule mit zunehmender Tiefe
  setzeAnzugStufe(stufe) {
    for (const m of this.modell.module) m.visible = m.userData.stufe <= stufe;
    this.anzug.hitzeschutz = 0.4 + (stufe - 1) * 0.14;
    this.anzug.druckschutz = 0.3 + (stufe - 1) * 0.17;
  }

  entsorgen() {
    this.szene.remove(this.modell.wurzel);
  }
}

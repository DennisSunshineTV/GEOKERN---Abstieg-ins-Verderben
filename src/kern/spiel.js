import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { abschlussPass } from './nachbearbeitung.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Eingabe } from './eingabe.js';
import { ThirdPersonKamera } from './kamera.js';
import { Effekte } from '../kampf/effekte.js';
import { Spieler } from '../player/spieler.js';
import { PrologLevel } from '../welt/prolog.js';
import { Level1 } from '../welt/level1.js';
import { Level2 } from '../welt/level2.js';
import { Level3 } from '../welt/level3.js';
import { Level4 } from '../welt/level4.js';
import { Level5 } from '../welt/level5.js';
import { Level6 } from '../welt/level6.js';
import { Level7 } from '../welt/level7.js';
import { Level8 } from '../welt/level8.js';
import { Level9 } from '../welt/level9.js';
import { Level10 } from '../welt/level10.js';
import { Hud } from '../ui/hud.js';
import { SCHWIERIGKEITEN, LEVEL } from './daten.js';
import { stimmungZuruecksetzen } from '../welt/grafik.js';

// Alle spielbaren Level (weitere werden beim Levelaufbau ergänzt)
const LEVELKLASSEN = { prolog: PrologLevel, 1: Level1, 2: Level2, 3: Level3, 4: Level4, 5: Level5, 6: Level6, 7: Level7, 8: Level8, 9: Level9, 10: Level10 };
import { spielstand } from './speicher.js';

// Zentrale Spielsteuerung: Renderer, Szene, Spielschleife und Levelwechsel.

// automatik: Auflösung darf bei niedriger Bildrate sinken – nur in den sparsamen Stufen
const QUALITAET = {
  niedrig: { pixel: 0.75, schatten: false, bloom: false, lichter: 3, kanten: 0, karte: 1024, automatik: true },
  mittel: { pixel: 1, schatten: true, bloom: true, lichter: 5, kanten: 2, karte: 2048, automatik: true },
  hoch: { pixel: Math.min(window.devicePixelRatio, 2), schatten: true, bloom: true, lichter: 7, kanten: 4, karte: 2048, spiegel: true },
  // Mindestens 1,5-fach überabgetastet, dazu 8x MSAA, doppelt feine Schatten und mehr echte Lichter
  ultra: { pixel: Math.min(Math.max(window.devicePixelRatio, 1.5), 2), schatten: true, bloom: true, lichter: 12, kanten: 8, karte: 4096, spiegel: true },
};
const SONNE_VERSATZ = new THREE.Vector3(-25, 40, 18);

export class Spiel {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.umgebung = new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    this.kameraObjekt = new THREE.PerspectiveCamera(68, 1, 0.05, 600);
    this.kamera = new ThirdPersonKamera(this.kameraObjekt);
    this.eingabe = new Eingabe(this.renderer.domElement);
    this.hud = new Hud();
    this.uhr = new THREE.Timer();
    this.dauer = 0;
    this.aufloesung = 1; // dynamisch: 1 = volle Auflösung der gewählten Stufe
    this.tempo = { zeit: 0, bilder: 0, ruhe: 2, vorher: 0, gesperrt: false };

    this.modus = 'menue'; // menue | spiel | pause | vorschau | ergebnis
    this.szene = null;
    this.level = null;
    this.spieler = null;
    this.vorschau = null; // Charakterbildschirm
    this.beiPause = null;
    this.beiLevelEnde = null;

    this.eingabe.beiSperrVerlust = () => {
      if (this.modus === 'spiel') this.beiPause?.();
    };

    window.addEventListener('resize', () => this.groesseAnpassen());
    this.qualitaetSetzen(spielstand().einstellungen.qualitaet);
    this.renderer.setAnimationLoop(() => this.schleife());
  }

  qualitaetSetzen(stufe) {
    this.q = QUALITAET[stufe] || QUALITAET.ultra;
    this.aufloesung = 1;
    this.tempo.gesperrt = false;
    this.tempo.vorher = 0;
    this.renderer.setPixelRatio(this.q.pixel);
    this.renderer.shadowMap.enabled = this.q.schatten;
    if (this.szene) this.szene.traverse((o) => o.material && (o.material.needsUpdate = true));
    this.schattenkarteAnpassen();
    this.groesseAnpassen();
    this.composerBauen();
  }

  schattenkarteAnpassen() {
    const schatten = this.level?.sonne?.shadow;
    if (!schatten || schatten.mapSize.x === this.q.karte) return;
    schatten.mapSize.set(this.q.karte, this.q.karte);
    schatten.map?.dispose();
    schatten.map = null;
    schatten.needsUpdate = true;
  }

  groesseAnpassen() {
    const b = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(b, h);
    this.kameraObjekt.aspect = b / h;
    this.kameraObjekt.updateProjectionMatrix();
    this.composer?.setSize(b, h);
    this.vorschau?.groesse(b, h);
  }

  composerBauen() {
    if (!this.szene) return;
    this.composerEntsorgen();
    // Kantenglättung direkt im Szenenpuffer (die des Canvas greift hier nicht)
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.q.kanten }));
    this.composer.renderTarget2.samples = 0; // Vollbildschritte brauchen keine Glättung
    this.composer.addPass(new RenderPass(this.szene, this.kameraObjekt));
    if (this.q.bloom) {
      const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.45, 0.9);
      // Glühen in halber Auflösung: weicher und deutlich schneller
      const groesse = bloom.setSize.bind(bloom);
      bloom.setSize = (b, h) => groesse(b / 2, h / 2);
      this.composer.addPass(bloom);
    }
    this.abschluss = abschlussPass(this.level?.bild);
    this.composer.addPass(this.abschluss);
    this.renderer.setPixelRatio(this.q.pixel * this.aufloesung);
    this.composer.setPixelRatio(this.q.pixel * this.aufloesung);
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  composerEntsorgen() {
    if (!this.composer) return;
    for (const p of this.composer.passes) p.dispose?.();
    this.composer.dispose();
    this.composer = null;
  }

  // ------------------------------------------------------------ Level
  levelStarten(levelId = 'prolog', checkpoint = 'start') {
    this.levelBeenden();
    const stand = spielstand();
    this.schwierigkeit = SCHWIERIGKEITEN[stand.schwierigkeit] || SCHWIERIGKEITEN.normal;
    // Neues Level: wieder mit voller Auflösung beginnen, Anlaufruckler nicht mitmessen
    if (levelId !== this.levelId) this.aufloesung = 1;
    Object.assign(this.tempo, { zeit: 0, bilder: 0, ruhe: 3, vorher: 0, gesperrt: false });
    this.levelId = levelId;
    this.todGemeldet = false;

    this.szene = new THREE.Scene();
    this.szene.environment = this.umgebung;
    this.szene.environmentIntensity = 0.18;
    stimmungZuruecksetzen();
    this.effekte = new Effekte(this.szene);
    const Klasse = LEVELKLASSEN[levelId] || PrologLevel;
    this.level = new Klasse(this.szene, this, checkpoint);
    this.spieler = new Spieler(this.szene, this.effekte, this.schwierigkeit);
    // Anzugstufe nach Kapitel (Kapitel I = Stufe 1 … Kapitel V = Stufe 5)
    const daten = LEVEL.find((l) => l.id === levelId);
    this.spieler.setzeAnzugStufe(daten ? daten.kapitel : 1);
    this.spieler.position.copy(this.level.spawn);
    this.spieler.gier = this.level.spawnGier;
    this.kamera.gier = this.level.spawnGier;
    this.kamera.neigung = 0.1;
    this.kamera.fokus.copy(this.spieler.position).setY(1.6);
    this.kamera.kollisionsObjekte = this.level.kameraObjekte;
    this.level.kamera = this.kamera;

    this.schattenkarteAnpassen();
    this.level.grafikFertigstellen(this.q);
    this.composerBauen();
    this.hud.zeigen(true);
    this.modus = 'spiel';
    this.eingabe.aktiv = true;
    this.eingabe.sperren();
    this.level.start(this.spieler);
  }

  levelBeenden() {
    if (!this.szene) return;
    this.level?.entsorgen?.();
    this.level?.grafikEntsorgen();
    this.composerEntsorgen();
    this.renderer.setPixelRatio(this.q.pixel); // Menü und Charakterbildschirm immer scharf
    // Das gemeinsame Schattenmaterial von three.js hält eine Textur des letzten Levels fest und
    // lädt sie im nächsten erneut hoch – deshalb hier noch einmal freigeben
    this.alteTexturen = (this.alteTexturen || []).filter((r) => {
      const t = r.deref();
      t?.dispose();
      return t;
    });
    const texturen = new Set();
    this.szene.traverse((o) => {
      o.geometry?.dispose();
      if (o.isInstancedMesh || o.isLight) o.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
        if (m.map) texturen.add(m.map);
        m.map?.dispose();
        m.emissiveMap?.dispose();
        m.normalMap?.dispose();
        m.dispose();
      });
    });
    for (const t of texturen) this.alteTexturen.push(new WeakRef(t));
    this.szene = null;
    this.level = null;
    this.spieler = null;
    this.hud.zeigen(false);
    this.hud.meldungenLeeren();
  }

  pausieren() {
    if (this.modus !== 'spiel') return;
    this.modus = 'pause';
    this.eingabe.aktiv = false;
    this.eingabe.entsperren();
  }

  fortsetzen() {
    this.modus = 'spiel';
    this.eingabe.aktiv = true;
    this.eingabe.sperren();
    this.uhr.update();
  }

  zumMenue() {
    this.levelBeenden();
    this.eingabe.aktiv = false;
    this.eingabe.entsperren();
    this.modus = 'menue';
  }

  levelGeschafft() {
    this.modus = 'ergebnis';
    this.eingabe.aktiv = false;
    this.eingabe.entsperren();
    this.beiLevelEnde?.(true);
  }

  // ------------------------------------------------------------ Schleife
  schleife() {
    this.uhr.update();
    const dt = Math.min(this.uhr.getDelta(), 1 / 20);

    if (this.modus === 'vorschau' && this.vorschau) {
      this.vorschau.update(dt);
      this.vorschau.rendern(this.renderer);
      return;
    }

    if (!this.szene) {
      this.renderer.clear();
      return;
    }

    if (this.modus === 'spiel' || this.modus === 'ergebnis') {
      const einstellungen = spielstand().einstellungen;
      const ergebnis = this.spieler.update(dt, this.eingabe, this.kamera, this.level, einstellungen);
      this.level.update(dt, this.spieler);
      this.kamera.update(dt, this.spieler.position, ergebnis);
      this.effekte.update(dt);
      this.hud.update(dt, this.spieler, this.level);

      // Schatten folgen dem Spieler
      if (this.level.sonne) this.sonneNachfuehren(this.level.sonne);
      this.level.grafikUpdate(dt, this.spieler, this.kameraObjekt);

      if (this.spieler.tot && !this.todGemeldet) {
        this.todGemeldet = true;
        setTimeout(() => {
          if (this.modus !== 'spiel') return;
          this.modus = 'ergebnis';
          this.eingabe.aktiv = false;
          this.eingabe.entsperren();
          this.beiLevelEnde?.(false);
        }, 2600);
      }
      if (!this.spieler.tot) this.todGemeldet = false;
    }
    this.eingabe.frameEnde();
    this.dauer += dt;
    this.abschluss.uniforms.zeit.value = this.dauer;
    this.composer.render(dt);
    if (this.q.automatik && this.modus === 'spiel') this.aufloesungAnpassen(this.uhr.getDelta());
  }

  // Läuft das Spiel zu langsam, sinkt die Renderauflösung stufenweise (das HUD
  // bleibt scharf). Bringt eine Stufe nichts, bremst nicht die Grafikkarte –
  // dann wird sie zurückgenommen und die Automatik ruht.
  aufloesungAnpassen(dt) {
    const t = this.tempo;
    if (t.gesperrt || dt > 0.25) return;
    if (t.ruhe > 0) {
      t.ruhe -= dt;
      return;
    }
    t.zeit += dt;
    t.bilder++;
    if (t.zeit < 2) return;
    const mittel = t.zeit / t.bilder;
    t.zeit = t.bilder = 0;
    const setzen = (a) => {
      this.aufloesung = a;
      this.renderer.setPixelRatio(this.q.pixel * a);
      this.composer.setPixelRatio(this.q.pixel * a);
      t.ruhe = 0.5;
    };
    if (t.vorher && mittel > t.vorher * 0.95) {
      setzen(Math.min(1, this.aufloesung + 0.12));
      t.gesperrt = true;
      return;
    }
    t.vorher = 0;
    if (mittel > 1 / 42 && this.aufloesung > 0.65) {
      t.vorher = mittel;
      setzen(this.aufloesung - 0.12);
    }
  }

  // Der Schattenbereich folgt dem Spieler in ganzen Schattenpixeln –
  // sonst flimmern die Schattenkanten beim Laufen.
  sonneNachfuehren(s) {
    const z = SONNE_VERSATZ.clone().normalize();
    const x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
    const y = z.clone().cross(x);
    const k = s.shadow.camera;
    const raster = (k.right - k.left) / s.shadow.mapSize.x;
    const p = this.spieler.position;
    const a = p.dot(x), b = p.dot(y);
    s.target.position.copy(p).addScaledVector(x, Math.round(a / raster) * raster - a).addScaledVector(y, Math.round(b / raster) * raster - b);
    s.position.copy(s.target.position).add(SONNE_VERSATZ);
    s.target.updateMatrixWorld();
    // Tief im Berg trägt die Sonne nichts bei – Schatten dann nicht neu zeichnen
    s.shadow.autoUpdate = s.intensity > 0.1 || !s.shadow.map;
  }
}

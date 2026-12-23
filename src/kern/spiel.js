import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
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
import { Hud } from '../ui/hud.js';
import { SCHWIERIGKEITEN, LEVEL } from './daten.js';

// Alle spielbaren Level (weitere werden beim Levelaufbau ergänzt)
const LEVELKLASSEN = { prolog: PrologLevel, 1: Level1, 2: Level2, 3: Level3, 4: Level4 };
import { spielstand } from './speicher.js';

// Zentrale Spielsteuerung: Renderer, Szene, Spielschleife und Levelwechsel.

const QUALITAET = {
  niedrig: { pixel: 0.75, schatten: false, bloom: false },
  mittel: { pixel: 1, schatten: true, bloom: true },
  hoch: { pixel: Math.min(window.devicePixelRatio, 2), schatten: true, bloom: true },
};

export class Spiel {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.umgebung = new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    this.kameraObjekt = new THREE.PerspectiveCamera(68, 1, 0.05, 600);
    this.kamera = new ThirdPersonKamera(this.kameraObjekt);
    this.eingabe = new Eingabe(this.renderer.domElement);
    this.hud = new Hud();
    this.uhr = new THREE.Clock();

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
    this.q = QUALITAET[stufe] || QUALITAET.hoch;
    this.renderer.setPixelRatio(this.q.pixel);
    this.renderer.shadowMap.enabled = this.q.schatten;
    if (this.szene) this.szene.traverse((o) => o.material && (o.material.needsUpdate = true));
    this.groesseAnpassen();
    this.composerBauen();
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
    this.composer?.dispose();
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.szene, this.kameraObjekt));
    if (this.q.bloom) {
      const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.3, 0.92);
      this.composer.addPass(bloom);
    }
    this.composer.addPass(new OutputPass());
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  // ------------------------------------------------------------ Level
  levelStarten(levelId = 'prolog', checkpoint = 'start') {
    this.levelBeenden();
    const stand = spielstand();
    this.schwierigkeit = SCHWIERIGKEITEN[stand.schwierigkeit] || SCHWIERIGKEITEN.normal;
    this.levelId = levelId;
    this.todGemeldet = false;

    this.szene = new THREE.Scene();
    this.szene.environment = this.umgebung;
    this.szene.environmentIntensity = 0.18;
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
    this.szene.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
        m.map?.dispose();
        m.emissiveMap?.dispose();
        m.dispose();
      });
    });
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
    this.uhr.getDelta();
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
      const s = this.level.sonne;
      if (s) {
        s.target.position.copy(this.spieler.position);
        s.position.copy(this.spieler.position).add(new THREE.Vector3(-25, 40, 18));
        s.target.updateMatrixWorld();
      }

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
    this.composer.render(dt);
  }
}

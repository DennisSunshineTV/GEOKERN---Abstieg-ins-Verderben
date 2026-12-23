// Tastatur- und Mauseingabe mit Pointer-Lock (Maus wird im Spiel gefangen).

export class Eingabe {
  constructor(element) {
    this.element = element;
    this.gedrueckt = new Set();
    this.neu = new Set(); // in diesem Frame neu gedrückt
    this.maus = { dx: 0, dy: 0, links: false, rechts: false, linksNeu: false, rad: 0 };
    this.aktiv = false;
    this.gesperrt = false;
    this.beiSperrVerlust = null;

    window.addEventListener('keydown', (e) => {
      if (!this.aktiv) return;
      if (['Space', 'Tab', 'KeyQ'].includes(e.code)) e.preventDefault();
      if (!this.gedrueckt.has(e.code)) this.neu.add(e.code);
      this.gedrueckt.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.gedrueckt.delete(e.code));
    window.addEventListener('blur', () => this.loslassen());

    element.addEventListener('mousedown', (e) => {
      if (!this.aktiv) return;
      if (!this.gesperrt) {
        this.sperren();
        return;
      }
      if (e.button === 0) {
        this.maus.links = true;
        this.maus.linksNeu = true;
      }
      if (e.button === 2) this.maus.rechts = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.maus.links = false;
      if (e.button === 2) this.maus.rechts = false;
    });
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!this.gesperrt) return;
      this.maus.dx += e.movementX;
      this.maus.dy += e.movementY;
    });
    window.addEventListener('wheel', (e) => {
      if (this.gesperrt) this.maus.rad += Math.sign(e.deltaY);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      const vorher = this.gesperrt;
      this.gesperrt = document.pointerLockElement === this.element;
      if (vorher && !this.gesperrt) {
        this.loslassen();
        this.beiSperrVerlust?.();
      }
    });
  }

  sperren() {
    const r = this.element.requestPointerLock?.();
    if (r && r.catch) r.catch(() => {});
  }

  entsperren() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  loslassen() {
    this.gedrueckt.clear();
    this.maus.links = false;
    this.maus.rechts = false;
  }

  taste(code) {
    return this.gedrueckt.has(code);
  }

  neuGedrueckt(code) {
    return this.neu.has(code);
  }

  // Am Ende jedes Frames aufrufen
  frameEnde() {
    this.neu.clear();
    this.maus.dx = 0;
    this.maus.dy = 0;
    this.maus.linksNeu = false;
    this.maus.rad = 0;
  }
}

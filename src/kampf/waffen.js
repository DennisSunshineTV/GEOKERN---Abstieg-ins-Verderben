// Waffendefinitionen. Weitere Waffenmodule und Verbesserungen folgen später
// (Punkt „Charakter- und Waffenverbesserungen“).

export const WAFFEN = {
  pulsgewehr: {
    name: 'PULSGEWEHR PX-7',
    automatisch: true,
    feuerrate: 9, // Schüsse pro Sekunde
    schaden: 14,
    magazin: 30,
    reserve: 210,
    streuung: 0.012,
    streuungHuefte: 0.035,
    reichweite: 120,
    rueckstoss: 0.35,
    kameraWackeln: 0.06,
    sound: 'puls',
    tuerkis: false,
    flaechenschaden: 0,
  },
  plasmawerfer: {
    name: 'PLASMAWERFER „GLUTKERN“',
    automatisch: false,
    feuerrate: 1.4,
    schaden: 60,
    magazin: 6,
    reserve: 36,
    streuung: 0.004,
    streuungHuefte: 0.02,
    reichweite: 80,
    rueckstoss: 1.2,
    kameraWackeln: 0.35,
    sound: 'plasma',
    tuerkis: true,
    flaechenschaden: 3.2, // Radius in Metern
  },
};

export class Waffenzustand {
  constructor(id) {
    this.id = id;
    this.def = WAFFEN[id];
    this.imMagazin = this.def.magazin;
    this.reserve = this.def.reserve;
    this.abklingzeit = 0;
  }

  kannSchiessen() {
    return this.abklingzeit <= 0 && this.imMagazin > 0;
  }

  kannNachladen() {
    return this.imMagazin < this.def.magazin && this.reserve > 0;
  }

  nachladen() {
    const noetig = this.def.magazin - this.imMagazin;
    const nehmen = Math.min(noetig, this.reserve);
    this.imMagazin += nehmen;
    this.reserve -= nehmen;
  }
}

// Automatische Speicherung im Browser (localStorage) – funktioniert auf
// jedem normalen Webspace, ganz ohne Server-Datenbank.

const SCHLUESSEL = 'geokern_spielstand_v1';

const STANDARD = {
  version: 1,
  vorhanden: false,
  schwierigkeit: 'normal',
  prologAbgeschlossen: false,
  freigeschaltet: ['prolog'],
  abgeschlossen: {},
  aktuellesLevel: 'prolog',
  checkpoint: 'start',
  zuletztGespielt: null,
  einstellungen: {
    empfindlichkeit: 1,
    lautstaerke: 0.6,
    qualitaet: 'ultra',
    grafikStand: 2, // 2 = Stufe „Ultra“ vorhanden
    invertieren: false,
  },
};

let stand = laden();
let symbolTimer = null;

function laden() {
  try {
    const roh = localStorage.getItem(SCHLUESSEL);
    if (!roh) return structuredClone(STANDARD);
    const daten = JSON.parse(roh);
    // „Hoch“ war früher die höchste Stufe – einmalig auf die neue höchste anheben
    if (daten.einstellungen?.qualitaet === 'hoch' && !daten.einstellungen.grafikStand) daten.einstellungen.qualitaet = 'ultra';
    return {
      ...structuredClone(STANDARD),
      ...daten,
      einstellungen: { ...STANDARD.einstellungen, ...(daten.einstellungen || {}) },
    };
  } catch {
    return structuredClone(STANDARD);
  }
}

export function spielstand() {
  return stand;
}

export function speichern(aenderungen = {}, zeigeSymbol = true) {
  stand = { ...stand, ...aenderungen, zuletztGespielt: new Date().toISOString() };
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(stand));
  } catch {
    // Speicher voll oder privat – Spiel läuft trotzdem weiter.
  }
  if (zeigeSymbol) {
    const el = document.getElementById('speicher-symbol');
    el.classList.add('sichtbar');
    clearTimeout(symbolTimer);
    symbolTimer = setTimeout(() => el.classList.remove('sichtbar'), 1600);
  }
}

export function einstellungenSpeichern(einstellungen) {
  stand.einstellungen = { ...stand.einstellungen, ...einstellungen };
  speichern({}, false);
}

export function neuesSpiel(schwierigkeit) {
  const einstellungen = stand.einstellungen;
  stand = { ...structuredClone(STANDARD), einstellungen, vorhanden: true, schwierigkeit };
  speichern();
}

export function spielstandLoeschen() {
  const einstellungen = stand.einstellungen;
  localStorage.removeItem(SCHLUESSEL);
  stand = { ...structuredClone(STANDARD), einstellungen };
  speichern({}, false);
}

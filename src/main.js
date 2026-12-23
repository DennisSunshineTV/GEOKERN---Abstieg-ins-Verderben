import { Spiel } from './kern/spiel.js';
import { CharakterVorschau } from './ui/vorschau.js';
import { KAPITEL, LEVEL, PROLOG, SCHWIERIGKEITEN, INTRO, KAPITEL_ABSCHLUSS } from './kern/daten.js';
import { spielstand, speichern, neuesSpiel, einstellungenSpeichern, spielstandLoeschen } from './kern/speicher.js';
import { audioAktivieren, setzeLautstaerke, spiele } from './kern/audio.js';

// ---------------------------------------------------------------------------
// GEOKERN – Abstieg ins Verderben
// Einstieg: Menüführung, Zwischensequenz, Spielstart.
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const spiel = new Spiel($('spielcontainer'));
let vorschau = null;
const verlauf = []; // Bildschirm-Verlauf für „Zurück“

setzeLautstaerke(spielstand().einstellungen.lautstaerke);

// ------------------------------------------------------------ Bildschirme
function zeige(id, merken = true) {
  const aktiv = document.querySelector('.bildschirm.aktiv');
  if (aktiv && merken && aktiv.id !== id) verlauf.push(aktiv.id);
  document.querySelectorAll('.bildschirm').forEach((b) => b.classList.toggle('aktiv', b.id === id));
  if (id === 'charakter') charakterOeffnen();
  else if (spiel.modus === 'vorschau') spiel.modus = 'menue';
  if (id === 'hauptmenue') hauptmenueAktualisieren();
}

function alleSchliessen() {
  document.querySelectorAll('.bildschirm').forEach((b) => b.classList.remove('aktiv'));
  verlauf.length = 0;
}

function zurueck() {
  const vorher = verlauf.pop() || (spiel.modus === 'pause' ? 'pause' : 'hauptmenue');
  zeige(vorher, false);
}

function hauptmenueAktualisieren() {
  const s = spielstand();
  $('knopf-fortsetzen').style.display = s.vorhanden ? '' : 'none';
  if (s.vorhanden && s.zuletztGespielt) {
    const datum = new Date(s.zuletztGespielt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
    const fortschritt = levelName(s.aktuellesLevel || 'prolog') + (s.checkpoint && s.checkpoint !== 'start' ? ' (Checkpoint)' : '');
    $('speicher-info').textContent = `Spielstand: ${fortschritt} · ${SCHWIERIGKEITEN[s.schwierigkeit].name} · ${datum}`;
  } else {
    $('speicher-info').textContent = 'Kein Spielstand vorhanden';
  }
}

// ------------------------------------------------------------ Aktionen
const aktionen = {
  'neues-spiel': () => zeige('schwierigkeit'),
  fortsetzen: () => {
    const s = spielstand();
    levelLaden(s.aktuellesLevel || 'prolog', s.checkpoint || 'start');
  },
  kapitel: () => {
    kapitelAufbauen();
    zeige('kapitelauswahl');
  },
  charakter: () => zeige('charakter'),
  einstellungen: () => {
    einstellungenLaden();
    zeige('einstellungen');
  },
  steuerung: () => zeige('steuerung'),
  zurueck,
  weiter: () => {
    alleSchliessen();
    spiel.fortsetzen();
  },
  // Ab letztem Checkpoint
  neustart: () => levelLaden(spiel.levelId, spielstand().checkpoint || 'start'),
  // Ganzes Level von vorn
  'level-neu': () => levelLaden(spiel.levelId, 'start'),
  'naechstes-level': () => levelLaden(spielstand().aktuellesLevel, 'start'),
  hauptmenue: () => {
    spiel.zumMenue();
    verlauf.length = 0;
    zeige('hauptmenue', false);
  },
};

document.addEventListener('click', (e) => {
  audioAktivieren();
  const knopf = e.target.closest('button[data-aktion]');
  if (!knopf) return;
  spiele('menue');
  aktionen[knopf.dataset.aktion]?.();
});

// ------------------------------------------------------------ Schwierigkeit
function schwierigkeitAufbauen() {
  const box = $('schwierigkeit-karten');
  box.innerHTML = '';
  for (const [id, s] of Object.entries(SCHWIERIGKEITEN)) {
    const b = document.createElement('button');
    b.className = 'karte' + (id === 'normal' ? ' gewaehlt' : '');
    b.innerHTML = `<b>${s.name}</b><small>${s.text}</small>`;
    b.addEventListener('click', () => {
      const s = spielstand();
      if (s.vorhanden && !confirm('Ein neues Spiel überschreibt den vorhandenen Spielstand. Fortfahren?')) return;
      neuesSpiel(id);
      introAbspielen(INTRO, () => levelLaden('prolog', 'start'));
    });
    box.appendChild(b);
  }
}
schwierigkeitAufbauen();

// ------------------------------------------------------------ Kapitelauswahl
function kapitelAufbauen() {
  const s = spielstand();
  const liste = $('kapitel-liste');
  liste.innerHTML = '';
  const prolog = document.createElement('button');
  prolog.className = 'level-karte prolog-karte';
  prolog.disabled = !s.vorhanden;
  prolog.innerHTML = `<span class="nr">PROLOG</span><span>${PROLOG.titel}</span><span class="status">${s.prologAbgeschlossen ? '✓ Abgeschlossen' : s.vorhanden ? 'Verfügbar' : 'Starte zuerst ein neues Spiel'}</span>`;
  prolog.addEventListener('click', () => levelLaden('prolog', 'start'));
  liste.appendChild(prolog);

  for (const k of KAPITEL) {
    const div = document.createElement('div');
    div.className = 'kapitel';
    div.style.borderLeftColor = k.farbe;
    div.innerHTML = `<div class="kapitel-kopf"><b>Kapitel ${k.roemisch}</b><span>${k.titel}</span><em>${k.bereich} · ca. ${k.spielzeit} Min.</em></div>`;
    div.addEventListener('mouseenter', () => schichtHervorheben(k.nr));
    div.addEventListener('mouseleave', () => schichtHervorheben(0));
    const reihe = document.createElement('div');
    reihe.className = 'level-reihe';
    for (const l of LEVEL.filter((l) => l.kapitel === k.nr)) {
      const b = document.createElement('button');
      b.className = 'level-karte';
      const frei = l.spielbar && s.vorhanden && (s.freigeschaltet || []).includes(l.id);
      b.disabled = !frei;
      const boss = l.boss ? `Endboss: ${l.boss} · ` : '';
      const status = !l.spielbar ? 'in Entwicklung' : s.abgeschlossen?.[l.id] ? '✓ Abgeschlossen' : frei ? 'Verfügbar' : 'Gesperrt – vorheriges Level abschließen';
      b.innerHTML = `<span class="nr">LEVEL ${l.nr}</span><span>${l.titel}</span><span class="status">${boss}${status}</span>`;
      if (frei) b.addEventListener('click', () => levelLaden(l.id, 'start'));
      reihe.appendChild(b);
    }
    div.appendChild(reihe);
    liste.appendChild(div);
  }

  // Erdquerschnitt: fünf Schichten, von außen (Kapitel I) nach innen (Kapitel V)
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 240 240');
  svg.id = 'erdquerschnitt';
  const radien = [118, 104, 82, 58, 34];
  KAPITEL.forEach((k, i) => {
    const c = document.createElementNS(ns, 'circle');
    c.setAttribute('cx', 120);
    c.setAttribute('cy', 120);
    c.setAttribute('r', radien[i]);
    c.setAttribute('fill', k.farbe);
    c.dataset.kapitel = k.nr;
    svg.appendChild(c);
  });
  const kern = document.createElementNS(ns, 'rect');
  Object.entries({ x: 108, y: 112, width: 24, height: 16, rx: 3, fill: '#1c2530' }).forEach(([a, v]) => kern.setAttribute(a, v));
  svg.appendChild(kern);
  KAPITEL.forEach((k, i) => {
    const y = 120 - radien[i] + (i === 0 ? 7 : 11);
    const g = document.createElementNS(ns, 'g');
    g.innerHTML = `<circle cx="120" cy="${y}" r="8" fill="#141c24" stroke="#fff" stroke-width="1.5"/><text x="120" y="${y + 3.5}" text-anchor="middle" fill="#fff" font-size="9" font-weight="700">${k.roemisch}</text>`;
    svg.appendChild(g);
  });
  const links = $('querschnitt');
  links.innerHTML = '';
  links.appendChild(svg);
  links.insertAdjacentHTML('beforeend', '<p>Vom Einsatzschacht an der Oberfläche bis zum GEOKERN in der Kernregion.</p>');
}

function schichtHervorheben(nr) {
  document.querySelectorAll('#erdquerschnitt circle[data-kapitel]').forEach((c) => {
    c.style.opacity = !nr || Number(c.dataset.kapitel) === nr ? 1 : 0.35;
  });
}

// ------------------------------------------------------------ Charakter
const ANIMATIONEN = [
  ['stehen', 'Stehen'], ['gehen', 'Gehen'], ['rennen', 'Rennen'],
  ['springen', 'Springen'], ['seitwaerts', 'Seitwärts'], ['rolle', 'Ausweichrolle'],
  ['zielen', 'Zielen'], ['schiessen', 'Schießen'], ['nachladen', 'Nachladen'],
  ['waffenwechsel', 'Waffenwechsel'], ['faehigkeit', 'Spezialfähigkeit'], ['terminal', 'Terminal'],
  ['treffer', 'Trefferreaktion'], ['niederlage', 'Niederlage'], ['sieg', 'Sieg'],
];

function charakterOeffnen() {
  if (!vorschau) {
    vorschau = new CharakterVorschau(spiel.umgebung);
    vorschau.verbinden($('charakter'));
    spiel.vorschau = vorschau;
    vorschau.groesse(window.innerWidth, window.innerHeight);

    const box = $('animations-knoepfe');
    for (const [id, name] of ANIMATIONEN) {
      const b = document.createElement('button');
      b.textContent = name;
      b.dataset.demo = id;
      if (id === 'stehen') b.classList.add('aktiv');
      b.addEventListener('click', () => {
        box.querySelectorAll('[data-demo]').forEach((x) => x.classList.toggle('aktiv', x === b));
        vorschau.setzeDemo(id);
      });
      box.appendChild(b);
    }
    // Anzugstufen
    const stufen = document.createElement('div');
    stufen.style.cssText = 'grid-column: 1 / -1; display:flex; gap:0.4rem; margin-top:0.6rem; align-items:center; font-size:0.75rem; color: var(--text-blass)';
    stufen.innerHTML = '<span style="margin-right:0.3rem">Anzugstufe (Tiefe):</span>';
    for (let i = 1; i <= 5; i++) {
      const b = document.createElement('button');
      b.textContent = i;
      b.dataset.stufe = i;
      if (i === 1) b.classList.add('aktiv');
      b.addEventListener('click', () => {
        stufen.querySelectorAll('[data-stufe]').forEach((x) => x.classList.toggle('aktiv', x === b));
        vorschau.setzeAnzugStufe(i);
      });
      stufen.appendChild(b);
    }
    box.appendChild(stufen);
  }
  spiel.modus = 'vorschau';
}

// ------------------------------------------------------------ Einstellungen
function einstellungenLaden() {
  const e = spielstand().einstellungen;
  $('e-empfindlichkeit').value = e.empfindlichkeit;
  $('e-empfindlichkeit-wert').textContent = Number(e.empfindlichkeit).toFixed(1);
  $('e-lautstaerke').value = e.lautstaerke;
  $('e-lautstaerke-wert').textContent = Math.round(e.lautstaerke * 100) + '%';
  $('e-qualitaet').value = e.qualitaet;
  $('e-invertieren').checked = e.invertieren;
}

$('e-empfindlichkeit').addEventListener('input', (ev) => {
  const v = Number(ev.target.value);
  $('e-empfindlichkeit-wert').textContent = v.toFixed(1);
  einstellungenSpeichern({ empfindlichkeit: v });
});
$('e-lautstaerke').addEventListener('input', (ev) => {
  const v = Number(ev.target.value);
  $('e-lautstaerke-wert').textContent = Math.round(v * 100) + '%';
  setzeLautstaerke(v);
  einstellungenSpeichern({ lautstaerke: v });
});
$('e-qualitaet').addEventListener('change', (ev) => {
  einstellungenSpeichern({ qualitaet: ev.target.value });
  spiel.qualitaetSetzen(ev.target.value);
});
$('e-invertieren').addEventListener('change', (ev) => einstellungenSpeichern({ invertieren: ev.target.checked }));
$('knopf-spielstand-loeschen').addEventListener('click', () => {
  if (confirm('Spielstand wirklich löschen? Das kann nicht rückgängig gemacht werden.')) {
    spielstandLoeschen();
    hauptmenueAktualisieren();
  }
});

// ------------------------------------------------------------ Zwischensequenz
function introAbspielen(tafeln, fertig) {
  let i = -1;
  const text = $('sequenz-text');
  alleSchliessen();
  zeige('zwischensequenz', false);
  let timer = null;
  const weiter = () => {
    clearTimeout(timer);
    i++;
    if (i >= tafeln.length) return ende();
    const tafel = tafeln[i];
    text.classList.remove('wechsel');
    void text.offsetWidth;
    text.classList.add('wechsel');
    text.innerHTML = '';
    if (tafel.jahr) {
      const j = document.createElement('span');
      j.className = 'jahr';
      j.textContent = tafel.jahr;
      text.appendChild(j);
    }
    text.appendChild(document.createTextNode(tafel.text));
    timer = setTimeout(weiter, 4200 + tafel.text.length * 25);
  };
  const taste = (e) => {
    if (e.code === 'Escape') ende();
    else if (e.code === 'Space' || e.code === 'Enter') weiter();
  };
  const klick = () => weiter();
  function ende() {
    clearTimeout(timer);
    window.removeEventListener('keydown', taste);
    $('zwischensequenz').removeEventListener('click', klick);
    fertig();
  }
  window.addEventListener('keydown', taste);
  $('zwischensequenz').addEventListener('click', klick);
  weiter();
}

// ------------------------------------------------------------ Level laden
function levelName(id) {
  if (id === 'prolog') return PROLOG.titel;
  const l = LEVEL.find((x) => x.id === id);
  return l ? `Level ${l.nr} – ${l.titel}` : 'Level';
}

function naechstesLevel(id) {
  return id === 'prolog' ? '1' : String(Number(id) + 1);
}

function levelLaden(id = spielstand().aktuellesLevel || 'prolog', checkpoint = 'start') {
  alleSchliessen();
  zeige('ladebildschirm', false);
  $('lade-text').textContent = levelName(id) + (checkpoint !== 'start' ? ' · Checkpoint' : '');
  // Kurz warten, damit der Ladebildschirm gezeichnet wird
  setTimeout(() => {
    spiel.levelStarten(id, checkpoint);
    speichern({ vorhanden: true, aktuellesLevel: id, checkpoint });
    setTimeout(() => alleSchliessen(), 300);
  }, 60);
}

spiel.beiPause = () => {
  spiel.pausieren();
  verlauf.length = 0;
  zeige('pause', false);
};

window.addEventListener('keydown', (e) => {
  // Esc bei laufendem Spiel ohne Pointer-Lock (z. B. Lock verweigert)
  if (e.code === 'Escape' && spiel.modus === 'spiel' && !spiel.eingabe.gesperrt) spiel.beiPause();
});

spiel.speichernZwischenstand = () => speichern({ aktuellesLevel: spiel.levelId });
spiel.checkpointErreicht = (checkpoint) => speichern({ aktuellesLevel: spiel.levelId, checkpoint });

const ERGEBNIS_TEXTE = {
  prolog: 'Der Schacht ist offen. Taven Rhyl beginnt den Abstieg in die zerstörte Forschungsstadt.',
  1: 'Der Stahlwächter ist gefallen, die Koordinaten der Tiefbohranlage sind gesichert.',
  2: 'Der Grabenkoloss liegt in Trümmern. Taven Rhyl durchschreitet das zentrale Tiefentor – hinab in den Berg.',
  3: 'Der Schachtjäger ist gefallen. Die untere Aufzugsstation ist erreicht – der Abstieg geht weiter.',
  4: 'Kapitel I abgeschlossen. Der Felsbrecher ist zerstört, Taven Rhyl steigt in die Erdkruste hinab – ohne Funkkontakt zur Oberfläche.',
  5: 'Sentinel IX ist zerstört, die Forschungsdaten sind geborgen. Der GEOKERN sollte nie Energie liefern – er hört zu.',
  6: 'Der Kristallwächter ist zersprungen. Die Kristalle sind Nervenbahnen – und sie melden Taven Rhyls Weg in die Tiefe.',
  7: 'Die Hydrobestie ist versunken, die Druckschleuse steht offen. Das Wasser der Tiefe fließt im Takt – wie ein Puls.',
  8: 'Kapitel II abgeschlossen. Titan Alpha ist zerstört, die Zugangscodes öffnen den Weg in den Erdmantel. Die Katastrophe begann mit dem GEOKERN selbst.',
  9: 'Der Glutjäger ist erloschen, die Wärmeschleuse passiert. Nicht der Mantel heizt den GEOKERN – der GEOKERN heizt den Mantel.',
  10: 'Der Magmakoloss ist an seiner eigenen Hitze zerbrochen, die Kühlstationen laufen wieder. Doch der Magmastrom fließt weiter – hinauf zum Kern.',
};

spiel.beiLevelEnde = (gewonnen) => {
  const id = spiel.levelId;
  const naechstes = naechstesLevel(id);
  const naechstesDaten = LEVEL.find((l) => l.id === naechstes);
  const weiterMoeglich = gewonnen && naechstesDaten?.spielbar;
  if (gewonnen) {
    const s = spielstand();
    speichern({
      prologAbgeschlossen: s.prologAbgeschlossen || id === 'prolog',
      abgeschlossen: { ...s.abgeschlossen, [id]: true },
      freigeschaltet: [...new Set([...(s.freigeschaltet || []), naechstes])],
      aktuellesLevel: weiterMoeglich ? naechstes : id,
      checkpoint: 'start',
    });
    $('ergebnis-titel').textContent = `${levelName(id)} abgeschlossen`;
    $('ergebnis-text').textContent = (ERGEBNIS_TEXTE[id] || 'Mission erfüllt.') + (weiterMoeglich ? '' : ' Das nächste Level folgt beim Levelaufbau.');
  } else {
    const cp = spielstand().checkpoint;
    $('ergebnis-titel').textContent = 'Mission gescheitert';
    $('ergebnis-text').textContent = 'Taven Rhyl ist gefallen. Der GEOKERN tickt weiter …' + (cp && cp !== 'start' ? ' Du kannst am letzten Checkpoint weitermachen.' : '');
  }
  $('knopf-weiter-level').style.display = weiterMoeglich ? '' : 'none';
  $('knopf-checkpoint').style.display = gewonnen ? 'none' : '';
  verlauf.length = 0;
  // Kapitelabschluss: erst die Zwischensequenz, dann das Ergebnis
  if (gewonnen && KAPITEL_ABSCHLUSS[id]) introAbspielen(KAPITEL_ABSCHLUSS[id], () => zeige('ergebnis', false));
  else zeige('ergebnis', false);
};

hauptmenueAktualisieren();

// Für Tests in der Browser-Konsole erreichbar
window.GEOKERN = spiel;

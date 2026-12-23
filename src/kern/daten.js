// Zentrale Spieldaten: Kapitel, Level, Schwierigkeitsgrade, Handlung.
// Die Levelnamen und Endbosse werden beim Levelaufbau (anhand der Bilder)
// nacheinander eingetragen.

// Die Kampagne führt in fünf Abschnitten von der Erdoberfläche bis zur
// zentralen Maschine in der Kernregion. Angestrebte Spielzeit: 40 Min. je Kapitel.
export const KAPITEL = [
  { nr: 1, roemisch: 'I', titel: 'Der Abstieg', bereich: 'Erdoberfläche', farbe: '#2f4a5e', spielzeit: 40 },
  { nr: 2, roemisch: 'II', titel: 'Die vergessene Tiefe', bereich: 'Erdkruste', farbe: '#625e4e', spielzeit: 40 },
  { nr: 3, roemisch: 'III', titel: 'Das glühende Reich', bereich: 'Oberer Erdmantel', farbe: '#a8643a', spielzeit: 40 },
  { nr: 4, roemisch: 'IV', titel: 'Jenseits der Finsternis', bereich: 'Unterer Erdmantel', farbe: '#d9822f', spielzeit: 40 },
  { nr: 5, roemisch: 'V', titel: 'Das Herz der Erde', bereich: 'Kernregion', farbe: '#ffd98a', spielzeit: 40 },
];

// Bereits ausgearbeitete Level (Name, Endboss, Beschreibung)
const AUSGEARBEITET = {
  1: {
    titel: 'Nullpunkt',
    boss: 'Stahlwächter',
    umgebung: 'Zerstörte futuristische Forschungsstadt mit beschädigten Straßen, eingestürzten Gebäuden und verlassenen Fahrzeugen.',
    spielbar: true,
  },
  2: {
    titel: 'Tiefentor',
    boss: 'Grabenkoloss',
    umgebung: 'Gewaltige Tiefbohranlage mit Kränen, Rohrleitungen, Förderbändern und gigantischen Maschinen.',
    spielbar: true,
  },
  3: {
    titel: 'Schwarzer Schacht',
    boss: 'Schachtjäger',
    umgebung: 'Gigantischer vertikaler Aufzugsschacht mit schmalen Wartungsplattformen, beschädigten Transportanlagen und tiefen Abgründen.',
    spielbar: true,
  },
  4: {
    titel: 'Unter der Welt',
    boss: 'Felsbrecher',
    umgebung: 'Riesiges unterirdisches Bergwerk mit Förderanlagen, Gesteinskammern, schweren Abbaugeräten und dunklen Tunneln.',
    spielbar: true,
  },
  5: {
    titel: 'Verlorene Station',
    boss: 'Sentinel IX',
    umgebung: 'Verlassenes unterirdisches Forschungslabor mit beschädigten Serverräumen, Beobachtungskammern und Sicherheitsschleusen.',
    spielbar: true,
  },
  6: {
    titel: 'Kristallabgrund',
    boss: 'Kristallwächter',
    umgebung: 'Gewaltiges natürliches Höhlensystem mit leuchtenden Energiekristallen, unterirdischen Flüssen und Forschungsplattformen.',
    spielbar: true,
  },
  7: {
    titel: 'Flutkammer',
    boss: 'Hydrobestie',
    umgebung: 'Überflutete Forschungsanlage mit Wasserkanälen, Pumpstationen, Schleusentoren und beweglichen Plattformen.',
    spielbar: true,
  },
  8: {
    titel: 'Verbotene Zone',
    boss: 'Titan Alpha',
    umgebung: 'Geheimer Maschinenkomplex mit Produktionsbändern, Roboterfabriken und abgeschirmten Versuchshallen.',
    spielbar: true,
  },
  9: {
    titel: 'Feuergrenze',
    boss: 'Glutjäger',
    umgebung: 'Vulkanisch beeinflusster Versorgungstunnel mit beschädigten Hitzeschutzwänden und glühenden Gesteinsrissen.',
    spielbar: true,
  },
  10: {
    titel: 'Magmastrom',
    boss: 'Magmakoloss',
    umgebung: 'Forschungsplattformen über gewaltigen Strömen glutflüssigen Gesteins.',
    spielbar: true,
  },
};

// 5 Kapitel × 4 Level = 20 Level, durchgehend nummeriert (Level 1–20).
// Jedes Level bekommt einen eigenen Endboss; ASTRAVORN bewacht den GEOKERN.
export const LEVEL = KAPITEL.flatMap((kapitel) =>
  [1, 2, 3, 4].map((imKapitel) => {
    const nr = (kapitel.nr - 1) * 4 + imKapitel;
    return {
      id: String(nr),
      nr,
      kapitel: kapitel.nr,
      imKapitel,
      titel: `Level ${nr}`, // endgültiger Name folgt mit dem Levelbild
      boss: nr === 20 ? 'ASTRAVORN' : null, // weitere Endbosse folgen
      spielzeit: 10,
      spielbar: false, // wird beim Levelaufbau freigeschaltet
      ...(AUSGEARBEITET[nr] || {}),
    };
  })
);

export const PROLOG = {
  id: 'prolog',
  titel: 'Prolog – Einsatzbasis Tiefschacht',
  auftrag: 'Kalibriere den Kampfanzug: Zerstöre alle Trainingsdrohnen.',
};

export const SCHWIERIGKEITEN = {
  leicht: {
    name: 'Leicht',
    text: 'Für die Geschichte. Feinde halten weniger aus, der Anzug regeneriert schnell.',
    schadenErhalten: 0.5, feindLeben: 0.75, regeneration: 1.6,
  },
  normal: {
    name: 'Normal',
    text: 'Der vorgesehene Einsatz. Fordernd, aber fair.',
    schadenErhalten: 1, feindLeben: 1, regeneration: 1,
  },
  schwer: {
    name: 'Schwer',
    text: 'Feinde treffen härter und halten mehr aus. Fehler werden bestraft.',
    schadenErhalten: 1.5, feindLeben: 1.35, regeneration: 0.75,
  },
  albtraum: {
    name: 'Albtraum',
    text: 'ASTRAVORN kennt keine Gnade. Kaum Regeneration, tödliche Gegner.',
    schadenErhalten: 2.2, feindLeben: 1.7, regeneration: 0.45,
  },
};

// Zwischensequenzen am Ende eines Kapitels (nach dem jeweils letzten Level)
export const KAPITEL_ABSCHLUSS = {
  4: [
    { jahr: 'KAPITEL I ABGESCHLOSSEN', text: 'Der Felsbrecher liegt in Trümmern. Der untere Transportaufzug sinkt durch das Gestein – tiefer, als je ein Mensch gegraben hat.' },
    { text: 'Kilometer um Kilometer schließt sich der Fels um den Schacht. Die Erdkruste schirmt jedes Signal ab.' },
    { jahr: 'EINSATZLEITUNG', text: '„Rhyl … hören Sie uns … Signal … zu schwach … Rhyl …“' },
    { text: 'Dann nur noch Rauschen. Der direkte Funkkontakt zur Erdoberfläche ist abgerissen.' },
    { jahr: 'TAVEN RHYL', text: '„Dann eben allein. Der GEOKERN wartet nicht auf mich – und ich nicht auf ihn.“' },
    { jahr: 'KAPITEL II', text: 'Die vergessene Tiefe – Erdkruste.' },
  ],
  8: [
    { jahr: 'KAPITEL II ABGESCHLOSSEN', text: 'Titan Alpha ist verstummt. Unter dem Montagesockel öffnet sich ein Schacht, den kein Bauplan verzeichnet. Warme Luft steigt herauf.' },
    { jahr: 'DR. VOSS – LETZTES PROTOKOLL', text: '„Der GEOKERN hört zu – das ist die eine Hälfte der Wahrheit. Die andere: Er sollte auch liefern. Energie, nahezu unbegrenzt. Genug für zehn Milliarden Menschen.“' },
    { text: '„Beim ersten Volllastversuch lief er aus dem Takt. Wir haben ihn nicht abgeschaltet. Wir haben ihn verschwiegen.“' },
    { text: 'Seitdem wächst mit jedem Schlag die Instabilität. Die Beben, die Vulkane, die Risse in den Kontinenten: keine Naturkatastrophe, sondern eine Maschine außer Kontrolle.' },
    { jahr: 'TAVEN RHYL', text: '„Sie wollten der Erde den Strom abzapfen. Und jetzt schlägt sie zurück. Also gut – dann ziehe ich eben den Stecker.“' },
    { jahr: 'KAPITEL III', text: 'Das glühende Reich – Oberer Erdmantel.' },
  ],
};

// Einleitende Zwischensequenz (Texttafeln). Wird später durch
// animierte 3D-Sequenzen ergänzt.
export const INTRO = [
  { jahr: 'JAHR 2187', text: 'Die Erde bebt. Immer stärkere Erdbeben, Vulkanausbrüche und geologische Verwerfungen reißen ganze Regionen auseinander.' },
  { text: 'Eine internationale Forschungsorganisation baut tief unter der Oberfläche, nahe dem Erdkern, eine gigantische Maschine: den GEOKERN.' },
  { text: 'Ihre experimentelle Energietechnologie soll den Planeten stabilisieren – und der Menschheit nahezu unbegrenzte Energie schenken.' },
  { jahr: 'JAHRE SPÄTER', text: 'Eine katastrophale Fehlfunktion. Der GEOKERN produziert unkontrolliert Energie und steht kurz vor einer gewaltigen Explosion.' },
  { text: 'Das autonome Verteidigungssystem übernimmt sämtliche Anlagen. Jeder Mensch, der sich der Maschine nähert, gilt als Bedrohung.' },
  { text: 'Explodiert der GEOKERN, droht eine Kettenreaktion, die den gesamten Planeten zerreißt.' },
  { jahr: 'EINSATZBEFEHL', text: 'Spezialagent Taven Rhyl. Auftrag: zum GEOKERN vordringen, die Verteidigung ausschalten, den Reaktor reparieren.' },
  { text: 'Zwischen ihm und dem Kern wartet ASTRAVORN – die gigantische Kampfmaschine, die den GEOKERN bewacht.' },
  { jahr: 'TAVEN RHYL', text: '„Fünftausend Kilometer bergab, eine Killermaschine am Ende. Klingt nach einem ganz normalen Dienstag.“' },
];

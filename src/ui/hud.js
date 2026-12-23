// Head-up-Display: Lebens- und Schildbalken, Munition, Fähigkeit, Meldungen.

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'),
      leben: $('balken-leben'),
      schild: $('balken-schild'),
      waffe: $('waffen-name'),
      munition: $('munition'),
      magazin: $('munition-magazin'),
      reserve: $('munition-reserve'),
      abklingzeit: $('faehigkeit-abklingzeit'),
      fadenkreuz: $('fadenkreuz'),
      treffer: $('treffermarker'),
      interaktion: $('interaktion'),
      meldung: $('meldung'),
      schadensrand: $('schadensrand'),
      hitzerand: $('hitzerand'),
      levelname: $('hud-levelname'),
      auftrag: $('hud-auftrag'),
      hitze: $('status-hitze'),
      druck: $('status-druck'),
      kuehlung: $('status-kuehlung'),
    };
    this.meldungTimer = null;
    this.trefferTimer = null;
    this.schadenWert = 0;
    this.letzterText = {};
  }

  zeigen(an) {
    this.el.hud.classList.toggle('versteckt', !an);
  }

  setze(schluessel, text) {
    if (this.letzterText[schluessel] === text) return;
    this.letzterText[schluessel] = text;
    this.el[schluessel].textContent = text;
  }

  update(dt, spieler, level) {
    const e = this.el;
    e.leben.style.width = (spieler.leben / spieler.lebenMax) * 100 + '%';
    e.schild.style.width = (spieler.schild / spieler.schildMax) * 100 + '%';
    const w = spieler.waffe;
    this.setze('waffe', w.def.name);
    this.setze('magazin', String(w.imMagazin));
    this.setze('reserve', String(w.reserve));
    e.munition.classList.toggle('leer', w.imMagazin === 0);
    e.abklingzeit.style.height = (spieler.faehigkeitAbklingzeit / spieler.FAEHIGKEIT_ABKLINGZEIT) * 100 + '%';
    e.fadenkreuz.classList.toggle('zielen', spieler.animator.gewichtZielen > 0.5);
    this.setze('levelname', level.titel);
    this.setze('auftrag', level.auftrag);
    this.bossAnzeigen(level.boss);

    const ziel = level.interaktionsZiel;
    e.interaktion.classList.toggle('versteckt', !ziel || !!spieler.animator.aktuelleAktion);
    if (ziel) this.setze('interaktion', ziel.text);

    // Anzugsysteme
    const heiss = spieler.hitze > 0.05;
    e.hitze.classList.toggle('warnung', heiss);
    this.setze('hitze', heiss ? 'HITZESCHUTZ ▲ ÜBERLAST' : 'HITZESCHUTZ ●');
    // Level mit Kühlmodul melden ihren Kühlvorrat (0 … 1)
    const kuehl = level.kuehlung;
    e.kuehlung.classList.toggle('warnung', heiss || (kuehl ?? 1) < 0.3);
    this.setze('kuehlung', kuehl === undefined ? 'KÜHLUNG ●' : kuehl === null ? 'KÜHLUNG –' : `KÜHLUNG ${Math.round(kuehl * 100)} %`);
    e.hitzerand.style.opacity = Math.min(1, spieler.hitze * 1.5);

    this.schadenWert = Math.max(0, this.schadenWert - dt * 2.5);
    const kritisch = spieler.leben / spieler.lebenMax < 0.3 ? 0.35 + Math.sin(performance.now() / 180) * 0.15 : 0;
    e.schadensrand.style.opacity = Math.min(1, this.schadenWert + kritisch);
  }

  schaden() {
    this.schadenWert = 0.8;
  }

  // art: null (normal) · 'schwach' (Schwachstelle) · 'panzer' (abgeprallt)
  treffer(kill, art = null) {
    const t = this.el.treffer;
    t.style.borderColor = kill ? '#ff3b2f' : art === 'schwach' ? '#36e6e0' : art === 'panzer' ? '#8a8a8a' : '#ff8a2a';
    t.style.transform = `rotate(45deg) scale(${art === 'schwach' ? 1.5 : art === 'panzer' ? 0.7 : 1})`;
    t.classList.add('zeigen');
    clearTimeout(this.trefferTimer);
    this.trefferTimer = setTimeout(() => t.classList.remove('zeigen'), kill ? 220 : 90);
  }

  hinweis(text, dauer = 6000) {
    const h = document.getElementById('hinweis');
    h.textContent = text;
    h.classList.remove('versteckt');
    h.style.animation = 'none';
    void h.offsetWidth;
    h.style.animation = '';
    clearTimeout(this.hinweisTimer);
    this.hinweisTimer = setTimeout(() => h.classList.add('versteckt'), dauer);
  }

  bossAnzeigen(boss) {
    const leiste = document.getElementById('bossleiste');
    const sichtbar = !!boss && boss.aktiv && !boss.zerstoert;
    leiste.classList.toggle('versteckt', !sichtbar);
    if (!sichtbar) return;
    this.setzeEl(document.getElementById('boss-name'), boss.name);
    document.getElementById('boss-leben').style.width = (boss.leben / boss.lebenMax) * 100 + '%';
    leiste.classList.toggle('verwundbar', !!boss.offen);
    const status = boss.statusText || (boss.offen ? '◆ SCHWACHSTELLE FREIGELEGT ◆' : 'PANZERUNG AKTIV');
    this.setzeEl(document.getElementById('boss-status'), status);
  }

  setzeEl(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  meldung(sprecher, text, dauer = 5500) {
    const m = this.el.meldung;
    m.innerHTML = '';
    const s = document.createElement('span');
    s.className = 'sprecher';
    s.textContent = sprecher;
    m.append(s, document.createTextNode(text));
    m.classList.remove('versteckt');
    m.style.animation = 'none';
    void m.offsetWidth;
    m.style.animation = '';
    clearTimeout(this.meldungTimer);
    this.meldungTimer = setTimeout(() => m.classList.add('versteckt'), dauer);
  }

  meldungenLeeren() {
    clearTimeout(this.meldungTimer);
    clearTimeout(this.hinweisTimer);
    this.el.meldung.classList.add('versteckt');
    document.getElementById('hinweis').classList.add('versteckt');
    document.getElementById('bossleiste').classList.add('versteckt');
  }
}

# GEOKERN – Abstieg ins Verderben

3D-Third-Person-Actionspiel im Browser (Three.js, JavaScript, HTML5, CSS3).

## Entwickeln

```
npm install
npm run dev      # Entwicklungsserver, öffnet http://localhost:5173
npm run build    # fertiges Spiel in den Ordner dist/ bauen
npm run preview  # den gebauten Stand lokal testen
```

## Auf den Webspace hochladen

1. `npm run build` ausführen.
2. Den **Inhalt** des Ordners `dist/` per FTP in einen beliebigen Ordner auf dem Webspace laden
   (z. B. `/geokern/`).
3. Im Browser aufrufen – fertig. Auf dem Server wird **kein Node.js** benötigt;
   es sind nur statische Dateien (HTML, JS, CSS, Bild).

Der Spielstand wird automatisch im Browser des Spielers gespeichert (localStorage).

## Projektaufbau

| Ordner | Inhalt |
|---|---|
| `src/kern/` | Spielschleife, Kamera, Eingabe, Audio, Speicherstand, Spieldaten (Kapitel/Level) |
| `src/player/` | Taven Rhyl: 3D-Modell, Animationen, Spielersteuerung |
| `src/kampf/` | Waffen und Effekte |
| `src/welt/` | Level (Prolog bis Level 10), Gegner, Bosse; `grafik.js` (Himmel, Licht, Material, Partikel), `requisiten.js` (Kulissenteile) |
| `src/ui/` | HUD und Charaktervorschau |
| `public/bilder/` | Bilder (Konzeptbild Taven Rhyl) |

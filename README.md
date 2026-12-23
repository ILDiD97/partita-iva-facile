# Partita IVA facile

App desktop (Electron) per una partita IVA:

- **Calcolo tasse**: confronta forfettario e ordinario con i parametri 2026.
- **I miei F24**: importa il PDF dell'F24 del commercialista (trascinalo o usa "Importa PDF") e compila i campi da solo.
- **Simulatore app banca**: un telefono finto ripercorre il pagamento dell'F24 con i campi già pieni; clicchi un valore per copiarlo e lo riporti a mano nell'app vera. Non esegue pagamenti.
- **Clienti**: contatti con stato e promemoria su chi richiamare, calcolo di quanto chiedere
  (quanto ti resta dopo tasse e contributi, tariffa necessaria per il netto che vuoi),
  testo del preventivo, messaggi pronti in italiano e in inglese, ogni volta con parole diverse (e, se hai
  [Ollama](https://ollama.com), riscritti dalla tua IA locale adattandoli all'annuncio), un pulsante "Copia e apri"
  che apre l'email già compilata o la pagina del contatto, e un piano per farti trovare.
  I lavori confermati si portano nel Calcolo tasse. Ogni 6 ore controlla da sola alcune bacheche pubbliche
  (Himalayas, Mastodon, Hacker News, Remotive, Remote OK, We Work Remotely) e mostra gli annunci divisi in sezioni
  (Unity, Unreal, VR/AR, freelance, aperti all'Italia) e per sito,
  con le tue parole chiave, pronti da aggiungere ai contatti con la risposta già scritta.
- **Licenze app** (prototipo): app che dai ai clienti, chiavi personali da sospendere o far scadere, numero di PC
  e versioni da dare prima a chi fa da prova. Per ora sta tutto su questo computer: le app dei clienti non la controllano ancora.
- **Guida Sella** e **Scadenze e codici**.

## Installazione e aggiornamenti

Scarica `Partita-IVA-facile-Setup-….exe` dalle [Releases](https://github.com/ILDiD97/partita-iva-facile/releases/latest)
e installalo (Windows può mostrare l'avviso SmartScreen: "Ulteriori informazioni" → "Esegui comunque").

Ogni Release contiene anche `…-portable.exe`, che non si installa e si aggiorna da solo all'avvio,
e `…-fisso.exe`, che non si aggiorna mai.

Per pubblicare una versione si alza `version` in `package.json` e si fa push su `main` (`.github/workflows/release.yml`):
l'app installata e la portable la scaricano in background e chiedono di riavviarsi.

`aggiorna.bat` scarica le modifiche del progetto e mette l'ultima portable in `bin\`; dopo ogni pull lo fa da solo
(su un PC nuovo: `git config core.hooksPath .githooks`). `scegli-aggiornamento.bat` sceglie da dove si aggiorna la portable.

## Avvio in sviluppo

```
npm install
npm start
```

## Prove

```
npm test                                  # lettore F24 su un modello inventato
node tools/leggi-f24.mjs percorso/f24.pdf # mostra cosa legge da un PDF vero
npx electron tools/selftest.js percorso/f24.pdf cartella-screenshot
```

Il lettore funziona sui PDF del **modello F24 ordinario** con testo selezionabile
(quelli prodotti dai programmi dei commercialisti). Le scansioni vanno inserite a mano.
I dati restano sul computer, nella cartella dati dell'app.

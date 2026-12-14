# Lista Casa

Your shopping list on a fridge-notepad page, shown live on an old phone or tablet at home. Write it on your phone; everyone at home sees it on the screen in the kitchen. English and Italian.

**Open it:** https://rb-gith.github.io/lista_casa/ → in Chrome, ⋮ → Install app. Install it on your phone **and** on the old phone.

## How it works

- **On your phone** it's the same list as [Lista](https://rb-gith.github.io/lista/): type what you need and it lands under the right shop area by itself, learns where you like things, suggests what you've added before. Tick, clear, done. On first opening you can copy your list from Lista.
- **Connect a home screen once:** on your phone, Menu → Connect a home screen shows a QR code. On the old phone, Menu → Use this as the home screen, and point the camera at the code.
- **The home screen** shows what's still to buy in big writing, grouped by area, with "updated N min ago" at the bottom. It checks for changes every 30 seconds and keeps the screen on. More screens can scan the same code.
- **Stop sending** (on the phone) or **Stop being the home screen** (on the old phone) undo the connection; to connect again, scan a new code.

## Privacy

No account, no ads, no trackers. Nothing is sent anywhere until you connect a home screen. Then, at every change, the list of things still to buy is **locked on your phone** (AES-GCM, with a key that exists only in the QR code and on your devices) and dropped in a public [ntfy.sh](https://ntfy.sh) mailbox, where the home screen picks it up. ntfy.sh only ever sees locked text; it keeps messages for 12 hours. Nothing listens on your home network and no router settings change.

Storage on the device: `lista-casa-v1`, `lista-casa-settings`, `lista-casa-link`, `lista-casa-board`.

## Files

`index.html`, `styles.css`, `lang.js` (words in EN/IT and the word list), `app.js`, `qrcode.min.js` (QR code drawing), `sw.js` (offline helper), `manifest.webmanifest`, `icons/`.

---

# Lista Casa (italiano)

La lista della spesa su un foglio di blocchetto, mostrata dal vivo su un vecchio telefono o tablet a casa. La scrivi sul telefono; a casa tutti la vedono sullo schermo in cucina. Italiano e inglese.

- **Sul telefono** è la stessa lista di Lista: scrivi quello che ti serve e va da sola nel reparto giusto. Alla prima apertura puoi copiare la lista da Lista.
- **Collega uno schermo di casa una volta:** sul telefono, Menu → Collega uno schermo di casa mostra un codice QR. Sul vecchio telefono, Menu → Usa come schermo di casa, e inquadra il codice.
- **Lo schermo di casa** mostra quello che resta da comprare a caratteri grandi, diviso per reparto, e controlla le modifiche ogni 30 secondi.

Niente account, niente pubblicità. Non viene inviato niente finché non colleghi uno schermo di casa; poi viaggia solo la lista, chiusa a chiave sul telefono, tramite la casella pubblica ntfy.sh.

made by gionzana · ☕ [buy me a coffee](https://buymeacoffee.com/gionzana) — find more [apps by me](https://rb-gith.github.io/)

# Vocabulary Trainer — Story-First Bangla & English Web App

An interactive, story-first vocabulary learning web app built from Rimon Chowdhury's **Vocabulary Trainer** PDF collection (`VT-1` to `VT-388`).

## Converting All 390 PDFs to Markdown & JSON

Because the source PDFs use embedded Windows `Nirmala UI` fonts with incomplete `ToUnicode` mappings for Bengali ligatures, `pdftotext` corrupts Bengali text. The converter script uses **PyMuPDF** (for layout & exact English red-highlighted words) combined with **Tesseract OCR (`ben+eng`)** for clean Bengali Unicode text.

1. Install Tesseract with Bengali & English language packs:
   ```bash
   sudo apt update && sudo apt install -y tesseract-ocr tesseract-ocr-ben tesseract-ocr-eng
   ```
2. Convert all PDFs into `docs/lessons-md/VT-XXX.md` and sync the app dataset:
   ```bash
   python3 scripts/convert_pdfs.py
   npm run sync:lessons
   ```

## Running the Web App

```bash
npm run dev
```

## Scripts

- `npm run dev` — Start Vite dev server
- `npm run build` — Build production web PWA bundle (for Vercel)
- `npm run build:android` — Build web assets without PWA service worker for Capacitor
- `npm run cap:sync` — Build Android web assets and sync into `android/`
- `npm run cap:open:android` — Open the native Android project in Android Studio
- `npm test` — Run unit tests (`vitest`)
- `npm run sync:lessons` — Parse `docs/lessons-md/*.md` into `src/data/lessons.json`

## Android App (Capacitor)

VocabPath ships an Android wrapper under `android/` with:
- **Offline Daily Study Reminders** (`@capacitor/local-notifications`) — smartly skips days you already studied and deep-links to Due Reviews.
- **Native Offline Text-to-Speech** (`@capacitor-community/text-to-speech`) — reliable US/UK English pronunciation without browser speech bugs.
- **Home Screen Widgets** — **Word Card (4×2)** with offline word cycling and **Streak & Daily Goal (4×1)** synced via `WidgetBridgePlugin`.

To build a debug APK locally (requires JDK 21 and Android SDK 36):

```bash
npm run cap:sync
cd android && ./gradlew assembleDebug
```

The generated APK will be at `android/app/build/outputs/apk/debug/app-debug.apk`. Pushing to `main` or triggering the **Build Android APK** GitHub Action also builds and attaches the APK automatically.


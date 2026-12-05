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
- `npm run build` — Build production bundle
- `npm test` — Run unit tests (`vitest`)
- `npm run sync:lessons` — Parse `docs/lessons-md/*.md` into `src/data/lessons.json`

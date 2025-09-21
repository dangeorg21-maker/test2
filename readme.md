# Q Nouveau Level Meter (Ready-to-Deploy)

## Quick start (Vercel)
1. Create a free account at vercel.com
2. Create a new project from this folder (upload via GitHub or Vercel's import)
3. Framework preset: **Vite**
4. Build command: **npm run build**
5. Output directory: **dist**
6. Deploy

## Local dev (optional)
```bash
npm install
npm run dev
```
Open http://localhost:5173

## Where the codes live
- `public/qnouveau_code_hashes.json` — loaded by the app (salt + 1000 hashes)
- `CODES_TO_DISTRIBUTE.csv` — the 1000 raw codes to email to your users

## Change codes later
Regenerate JSON/JS with the provided script (outside this repo) and replace the file in `public/`.

// Vercel build step: copies the two files the browser loads from src/ into public/, so the CDN
// serves them like every other static file. (`npm start` serves them straight from src/.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const copies = [
  ['src/money/format.js', 'public/js/format.js'],
  ['src/strings/en.json', 'public/strings/en.json'],
];
for (const [from, to] of copies) {
  fs.mkdirSync(path.dirname(path.join(root, to)), { recursive: true });
  fs.copyFileSync(path.join(root, from), path.join(root, to));
  console.log(`copied ${from} -> ${to}`);
}

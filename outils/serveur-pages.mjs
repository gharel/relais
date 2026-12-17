/**
 * Serveur local qui imite GitHub Pages pour les tests de parcours : dist/ servi sous /relais/,
 * et 404.html (avec le statut 404) pour toute adresse inconnue, comme /relais/4821.
 * Usage : node outils/serveur-pages.mjs [port]
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const PORT = Number(process.argv[2] ?? process.env.PORT_E2E ?? 4190);
const DIST = resolve(import.meta.dirname, '..', 'dist');
const BASE = '/relais/';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

async function fichier(chemin) {
  try {
    const s = await stat(chemin);
    if (s.isDirectory()) return fichier(join(chemin, 'index.html'));
    return { chemin, contenu: await readFile(chemin) };
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let trouve = null;
  if (url.pathname.startsWith(BASE)) {
    const relatif = normalize(decodeURIComponent(url.pathname.slice(BASE.length))).replace(/^(\.\.[/\\])+/, '');
    trouve = await fichier(join(DIST, relatif));
  }
  if (!trouve) {
    const page = await readFile(join(DIST, '404.html'));
    res.writeHead(404, { 'content-type': TYPES['.html'] });
    return res.end(page);
  }
  res.writeHead(200, { 'content-type': TYPES[extname(trouve.chemin)] ?? 'application/octet-stream' });
  res.end(trouve.contenu);
}).listen(PORT, () => console.log(`Relais (comme GitHub Pages) : http://localhost:${PORT}${BASE}`));

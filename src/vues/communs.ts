/** Éléments partagés par les écrans : carte d'un contenu, état des relais, témoin « En direct ». */
import QRCode from 'qrcode';
import { boutonCopier, h, heure, pluriel } from '../dom';
import { adresseSure, type Contenu } from '../modele';
import { RELAIS } from '../reseau';
import type { Salle } from '../salle';

export const NOM_TYPE = { lien: 'Lien', texte: 'Texte', code: 'Code' } as const;
const SVG = 'http://www.w3.org/2000/svg';

/** Carte d'un contenu reçu : lien (Ouvrir, Copier), texte ou code (Copier). */
export function carteContenu(c: Contenu, options: { nouveau?: boolean; nonVu?: boolean } = {}) {
  const url = c.type === 'lien' ? adresseSure(c.t) : null;
  const type = c.type === 'lien' && !url ? 'texte' : c.type;
  const corps =
    type === 'code'
      ? h('pre', { class: 'contenu__code' }, h('code', {}, c.t))
      : type === 'lien'
        ? h('p', { class: 'contenu__corps contenu__lien' }, c.t)
        : h('p', { class: 'contenu__corps' }, c.t);
  const art = h(
    'article',
    { class: `contenu${options.nouveau ? ' nouveau' : ''}${options.nonVu ? ' non-vu' : ''}`, 'data-id': c.id },
    h(
      'div',
      { class: 'contenu__haut' },
      h('span', { class: 'badge' }, NOM_TYPE[type]),
      h('span', { class: 'badge badge--nouveau' }, 'Nouveau'),
      h('time', { class: 'heure', datetime: new Date(c.h).toISOString() }, heure(c.h)),
    ),
    corps,
    h(
      'div',
      { class: 'contenu__actions' },
      url && h('a', { class: 'bouton bouton--petit', href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir'),
      boutonCopier(() => c.t),
    ),
  );
  return art;
}

/** QR code dessiné en SVG (sans HTML interprété). */
export function qrCode(texte: string, etiquette: string) {
  const qr = QRCode.create(texte, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const marge = 2;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${n + 2 * marge} ${n + 2 * marge}`);
  svg.setAttribute('class', 'qr');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', etiquette);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const fond = document.createElementNS(SVG, 'rect');
  fond.setAttribute('width', '100%');
  fond.setAttribute('height', '100%');
  fond.setAttribute('fill', '#fff');
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(x, y)) d += `M${x + marge} ${y + marge}h1v1h-1z`;
  const chemin = document.createElementNS(SVG, 'path');
  chemin.setAttribute('d', d);
  chemin.setAttribute('fill', '#000');
  svg.append(fond, chemin);
  return svg;
}

/** Panneau d'état des relais : « 7 relais sur 8 joignables », détail au clic. */
export function etatRelais() {
  const resume = h('span', {});
  const points = h('span', { class: 'points', 'aria-hidden': 'true' });
  const liste = h('ul', { class: 'relais' });
  const bloc = h(
    'details',
    { class: 'relais-etat' },
    h('summary', {}, points, resume),
    liste,
    h('p', { class: 'aide' }, 'Un seul relais joignable suffit. Ceux du port 443 passent les pare-feu des centres.'),
  );
  const maj = (salle: Salle | null) => {
    const etats = salle ? salle.canaux.map((c) => c.etat) : RELAIS.map(() => 'connexion' as const);
    const ok = etats.filter((e) => e === 'ok').length;
    resume.textContent = `${ok} relais sur ${RELAIS.length} joignable${ok > 1 ? 's' : ''}`;
    points.replaceChildren(...etats.map((e) => h('i', { class: e })));
    liste.replaceChildren(
      ...RELAIS.map((r, i) =>
        h(
          'li',
          { class: etats[i] },
          h('i', { 'aria-hidden': 'true' }),
          h('span', {}, r.nom),
          h('small', {}, `${r.detail} · ${etats[i] === 'ok' ? 'joignable' : etats[i] === 'hs' ? 'injoignable' : 'connexion…'}`),
        ),
      ),
    );
  };
  maj(null);
  return { bloc, maj };
}

/**
 * Témoin du bandeau : « En direct » dès qu'un relais répond ; « Reconnexion… » seulement après 5 s
 * sans aucun relais joignable. `maj` est à appeler quand un relais change d'état.
 */
export function temoinDirect(salle: Salle, onCoupure?: (coupe: boolean) => void) {
  const el = document.getElementById('etat-direct')!;
  let dernierOk = Date.now();
  let coupe: boolean | null = null;
  const maj = () => {
    const ok = salle.joignables() > 0;
    if (ok) dernierOk = Date.now();
    const c = !ok && Date.now() - dernierOk > 5000;
    if (ok || c) {
      el.hidden = false;
      el.textContent = c ? 'Reconnexion…' : 'En direct';
      el.classList.toggle('coupe', c);
    }
    if (c !== coupe) {
      coupe = c;
      onCoupure?.(c);
    }
  };
  maj();
  const minuteur = window.setInterval(maj, 1000);
  const arret = () => {
    window.clearInterval(minuteur);
    el.hidden = true;
    el.classList.remove('coupe');
  };
  return { maj, arret };
}

export const compteContenus = (n: number) => (n ? pluriel(n, 'contenu') : 'Aucun contenu');

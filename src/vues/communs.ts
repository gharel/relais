/** Éléments partagés par les écrans : carte d'un contenu, état des relais, témoin « En direct ». */
import QRCode from 'qrcode';
import { boutonCopier, h, heure, pluriel } from '../dom';
import { adresseApercu, apercu, enregistrer, obtenir, tailleLisible, type Progres } from '../fichiers';
import { adresseSure, expiration, extension, type Contenu, type Fiche } from '../modele';
import { RELAIS } from '../reseau';
import type { Salle } from '../salle';

export const NOM_TYPE = { lien: 'Lien', texte: 'Texte', code: 'Code', documents: 'Documents' } as const;

/** Nom du type affiché sur la carte (« Document » s'il n'y en a qu'un). */
export const nomType = (c: Contenu) => (c.type === 'documents' && c.docs?.length === 1 ? 'Document' : NOM_TYPE[c.type]);

/** Une ligne qui résume un contenu (listes, projection). */
export function resume(c: Contenu): string {
  if (c.type === 'documents') {
    const noms = (c.docs ?? []).map((f) => f.nom).join(', ');
    return c.t.trim() ? `${c.t.split('\n')[0]} (${noms})` : noms;
  }
  return c.t.split('\n')[0];
}

/** Obtient un document en clair : par défaut depuis les serveurs ; le formateur passe d'abord par son coffre. */
export type Chargeur = (f: Fiche, progres: Progres) => Promise<Uint8Array>;

export interface OptionsCarte {
  nouveau?: boolean;
  nonVu?: boolean;
  /** Boutons ajoutés (formateur : Publier, Refuser, Partager…). */
  actions?: Node[];
  charger?: Chargeur;
  /** Ouvrir et Copier en boutons discrets : la carte porte une action principale (Publier). */
  discret?: boolean;
}

/** Une adresse en morceaux, avec une coupure possible après « / . ? & = - _ » (jamais au milieu d'un mot). */
export function avecCoupures(texte: string): (string | HTMLElement)[] {
  const morceaux = texte.split(/(?<=[/.?&=\-_])(?![/])/);
  return morceaux.flatMap((m, i) => (i ? [h('wbr', {}), m] : [m]));
}

/** Ligne d'un document : nom, taille, Télécharger, et Ouvrir pour les PDF et les images. */
function ligneDocument(f: Fiche, charger: Chargeur) {
  const etat = h('span', { class: 'doc__etat', role: 'status' });
  const zoneApercu = h('div', { class: 'doc__apercu', hidden: true });
  const expire = () => expiration(f) <= Date.now();
  const occupe = (b: HTMLButtonElement, oui: boolean) => (b.disabled = oui);
  const avec = async (b: HTMLButtonElement, fn: (o: Uint8Array) => void) => {
    occupe(b, true);
    etat.textContent = 'Téléchargement…';
    try {
      const clair = await charger(f, (x) => (etat.textContent = `Téléchargement… ${Math.round(x * 100)} %`));
      etat.textContent = '';
      fn(clair);
    } catch (e) {
      etat.textContent =
        (e as Error).message === 'expire' ? 'Indisponible pour l’instant : le formateur doit rouvrir Relais.' : 'Téléchargement impossible. Réessayez dans un instant.';
    } finally {
      occupe(b, false);
    }
  };
  const telecharger: HTMLButtonElement = h('button', { type: 'button', class: 'bouton bouton--petit', 'aria-label': `Télécharger ${f.nom}` }, 'Télécharger');
  telecharger.addEventListener('click', () => void avec(telecharger, (o) => enregistrer(f.nom, o)));
  const genre = apercu(f.nom);
  let ouvrir: HTMLButtonElement | null = null;
  if (genre) {
    ouvrir = h('button', { type: 'button', class: 'bouton bouton--doux bouton--petit', 'aria-label': `Ouvrir ${f.nom}` }, 'Ouvrir');
    const b = ouvrir;
    b.addEventListener('click', () => {
      if (genre === 'image' && !zoneApercu.hidden) {
        zoneApercu.hidden = true;
        zoneApercu.replaceChildren();
        b.textContent = 'Ouvrir';
        b.setAttribute('aria-label', `Ouvrir ${f.nom}`);
        return;
      }
      // Le PDF s'ouvre dans un onglet préparé tout de suite (sinon le navigateur le bloquerait).
      const onglet = genre === 'pdf' ? window.open('', '_blank') : null;
      void avec(b, (o) => {
        const url = adresseApercu(o);
        if (!url) {
          onglet?.close();
          etat.textContent = 'Aperçu impossible : téléchargez le fichier.';
          return;
        }
        if (genre === 'pdf') {
          if (onglet) onglet.location.href = url;
          else location.assign(url);
          return;
        }
        zoneApercu.replaceChildren(h('img', { src: url, alt: f.nom }));
        zoneApercu.hidden = false;
        b.textContent = 'Masquer';
        b.setAttribute('aria-label', `Masquer ${f.nom}`);
      });
    });
  }
  const li = h(
    'li',
    { class: 'doc' },
    h('span', { class: 'doc__ext', 'aria-hidden': 'true' }, extension(f.nom).toUpperCase() || 'FICHIER'),
    h('span', { class: 'doc__nom' }, h('b', {}, f.nom), h('small', {}, tailleLisible(f.taille))),
    h('span', { class: 'doc__actions' }, ouvrir, telecharger),
    etat,
    zoneApercu,
  );
  if (expire()) {
    telecharger.disabled = true;
    if (ouvrir) ouvrir.disabled = true;
    etat.textContent = 'Indisponible pour l’instant : le formateur doit rouvrir Relais.';
  }
  return li;
}
const SVG = 'http://www.w3.org/2000/svg';

/** Carte d'un contenu reçu : lien (Ouvrir, Copier), texte ou code (Copier), documents (Télécharger, Ouvrir). */
export function carteContenu(c: Contenu, options: OptionsCarte = {}) {
  const url = c.type === 'lien' ? adresseSure(c.t) : null;
  const type = c.type === 'lien' && !url ? 'texte' : c.type;
  const charger = options.charger ?? ((f: Fiche, p: Progres) => obtenir(f, p));
  const corps =
    type === 'documents'
      ? h(
          'div',
          { class: 'contenu__docs' },
          c.t.trim() && h('p', { class: 'contenu__corps' }, c.t),
          h('ul', { class: 'docs' }, ...(c.docs ?? []).map((f) => ligneDocument(f, charger))),
        )
      : type === 'code'
        ? h('pre', { class: 'contenu__code' }, h('code', {}, c.t))
        : type === 'lien'
          ? h('p', { class: 'contenu__corps contenu__lien' }, ...avecCoupures(c.t))
          : h('p', { class: 'contenu__corps' }, c.t);
  const art = h(
    'article',
    { class: `contenu${options.nouveau ? ' nouveau' : ''}${options.nonVu ? ' non-vu' : ''}`, 'data-id': c.id },
    h(
      'div',
      { class: 'contenu__haut' },
      h('span', { class: 'badge' }, type === c.type ? nomType(c) : NOM_TYPE[type]),
      h('span', { class: 'badge badge--nouveau' }, 'Nouveau'),
      c.de && h('span', { class: 'auteur' }, `De ${c.de}`),
      h('time', { class: 'heure', datetime: new Date(c.h).toISOString() }, heure(c.h)),
    ),
    corps,
    h(
      'div',
      { class: 'contenu__actions' },
      url && h('a', { class: `bouton bouton--petit${options.discret ? ' bouton--doux' : ''}`, href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir'),
      type !== 'documents' && boutonCopier(() => c.t),
      ...(options.actions ?? []),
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

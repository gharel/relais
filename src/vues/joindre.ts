/**
 * Choix des documents à joindre à un envoi : bouton (sélection multiple), glisser-déposer, collage
 * d'une image (capture d'écran). Les documents choisis s'affichent en pastilles avant l'envoi.
 */
import { h } from '../dom';
import { controler, tailleLisible } from '../fichiers';
import { EXTENSIONS, MAX_DOCS } from '../modele';

export interface Joindre {
  /** Bouton « Joindre des documents » (avec son champ de fichiers caché). */
  bouton: HTMLElement;
  pastilles: HTMLElement;
  fichiers: () => File[];
  vider: () => void;
  /** Active le glisser-déposer sur une zone et le collage d'images dans un champ. */
  brancher: (zone: HTMLElement, champ?: HTMLElement) => void;
  activer: (oui: boolean) => void;
}

const deuxChiffres = (n: number) => String(n).padStart(2, '0');

export function zoneJoindre(id: string, signaler: (message: string) => void, change: () => void = () => {}, libelle = 'Joindre des documents'): Joindre {
  let choisis: File[] = [];
  const entree = h('input', {
    id,
    type: 'file',
    multiple: true,
    class: 'fichier-cache',
    accept: EXTENSIONS.map((e) => `.${e}`).join(','),
  });
  const etiquette = h('label', { for: id, class: 'bouton bouton--doux joindre' }, libelle);
  const pastilles = h('ul', { class: 'pastilles', 'aria-label': 'Documents joints' });

  const rendre = () => {
    pastilles.replaceChildren(
      ...choisis.map((f, i) =>
        h(
          'li',
          { class: 'pastille' },
          h('span', { class: 'pastille__nom' }, f.name),
          h('small', {}, tailleLisible(f.size)),
          h(
            'button',
            {
              type: 'button',
              class: 'pastille__retirer',
              'aria-label': `Retirer ${f.name}`,
              onclick: () => {
                choisis = choisis.filter((_, j) => j !== i);
                rendre();
                change();
              },
            },
            '×',
          ),
        ),
      ),
    );
    pastilles.hidden = !choisis.length;
  };

  const ajouter = (liste: File[]) => {
    const erreurs: string[] = [];
    for (const f of liste) {
      const erreur = controler(f);
      if (erreur) erreurs.push(erreur);
      else if (choisis.length >= MAX_DOCS) erreurs.push(`${MAX_DOCS} documents au plus par envoi.`);
      else choisis.push(f);
    }
    signaler([...new Set(erreurs)].join(' '));
    rendre();
    change();
  };

  entree.addEventListener('change', () => {
    ajouter([...(entree.files ?? [])]);
    entree.value = '';
  });
  rendre();

  return {
    bouton: h('span', { class: 'joindre-bloc' }, entree, etiquette),
    pastilles,
    fichiers: () => [...choisis],
    vider: () => {
      choisis = [];
      rendre();
      change();
    },
    activer: (oui) => {
      entree.disabled = !oui;
      etiquette.classList.toggle('inactif', !oui);
    },
    brancher: (zone, champ) => {
      zone.addEventListener('dragover', (ev) => {
        if (!ev.dataTransfer?.types.includes('Files') || entree.disabled) return;
        ev.preventDefault();
        zone.classList.add('survol-depot');
      });
      zone.addEventListener('dragleave', () => zone.classList.remove('survol-depot'));
      zone.addEventListener('drop', (ev) => {
        zone.classList.remove('survol-depot');
        if (!ev.dataTransfer?.files.length || entree.disabled) return;
        ev.preventDefault();
        ajouter([...ev.dataTransfer.files]);
      });
      champ?.addEventListener('paste', (ev) => {
        const images = [...(ev.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
        if (!images.length || entree.disabled) return;
        ev.preventDefault();
        const d = new Date();
        const nom = `capture-${deuxChiffres(d.getHours())}h${deuxChiffres(d.getMinutes())}`;
        ajouter(images.map((f, i) => new File([f], `${nom}${images.length > 1 ? `-${i + 1}` : ''}.${f.type === 'image/jpeg' ? 'jpg' : f.type.split('/')[1]}`, { type: f.type })));
      });
    },
  };
}

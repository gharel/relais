/** Accueil de l'apprenant : le code de la salle, tapé une fois pour la journée. */
import { afficher, h } from '../dom';

export function vueAccueil(aller: (code: string) => void, erreurInitiale = '') {
  const champ = h('input', {
    id: 'code',
    class: 'champ-code',
    type: 'text',
    inputmode: 'numeric',
    pattern: '[0-9]{4}',
    maxlength: 4,
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'go',
    required: true,
    'aria-describedby': 'code-aide code-erreur',
    placeholder: '0000',
  });
  const erreur = h('p', { id: 'code-erreur', class: 'erreur', role: 'alert' }, erreurInitiale);
  champ.addEventListener('input', () => {
    champ.value = champ.value.replace(/\D/g, '').slice(0, 4);
    erreur.textContent = '';
    if (champ.value.length === 4) aller(champ.value);
  });
  const formulaire = h(
    'form',
    {
      class: 'rejoindre',
      novalidate: true,
      onsubmit: (ev) => {
        ev.preventDefault();
        if (/^\d{4}$/.test(champ.value)) aller(champ.value);
        else erreur.textContent = 'Le code a 4 chiffres.';
      },
    },
    h('label', { for: 'code' }, 'Code de la salle'),
    champ,
    h('button', { type: 'submit', class: 'bouton' }, 'Rejoindre'),
    erreur,
  );
  afficher(
    h(
      'section',
      { class: 'accueil' },
      h('img', { src: './favicon.svg', width: 72, height: 72, alt: '' }),
      h('h1', {}, 'Rejoindre une salle'),
      h('p', { id: 'code-aide' }, 'Tapez le code à 4 chiffres affiché par votre formateur. Une seule fois : la salle reste ouverte sur cet appareil jusqu’à minuit.'),
      formulaire,
      h('p', { class: 'aide' }, 'Ou scannez le QR code projeté, ou ouvrez l’adresse affichée.'),
      h('p', { class: 'pied' }, h('a', { href: '#formateur' }, 'Espace formateur')),
    ),
  );
  champ.focus({ preventScroll: true });
}

# Relais · Skazy Formation

Partager un lien, un texte, un extrait de code ou des documents avec toute la salle en quelques secondes : le formateur envoie, chaque apprenant le reçoit en direct sur son téléphone ou son PC, avec **Ouvrir**, **Copier** ou **Télécharger**. Les apprenants peuvent aussi envoyer à la salle ou au formateur seul.

**En ligne : https://gharel.github.io/relais/** (espace formateur : https://gharel.github.io/relais/#formateur)

- **Trois entrées, une fois par jour** : QR code projeté, adresse `gharel.github.io/relais/4821`, ou code à 4 chiffres tapé sur l’accueil.
- **Salle mémorisée jusqu’à minuit**, connexion maintenue et rattrapage après une veille ou une coupure.
- **Sans compte, sans appli, sans serveur** : huit relais publics gratuits utilisés en même temps (six relais MQTT, comme Quiz, et deux serveurs ntfy sur le port 443).
- **Documents** (PDF, Office, texte, images, ZIP, code ; 10 Mo au plus) : chiffrés dans le navigateur, déposés sur les deux serveurs ntfy, gardés par l’appareil du formateur.
- **Envois des apprenants** : à la salle (après validation, ou directement) ou au formateur seul (chiffré pour lui) ; le formateur règle ce qu’il accepte.
- **Partage d’écran** depuis l’ordinateur du formateur : une image quand l’écran change, sur le téléphone ou le PC de chaque apprenant, avec Agrandir.
- **Appareils connectés** : le formateur voit combien d’appareils d’apprenants ont la salle ouverte.
- **Se déconnecter** : sur un ordinateur partagé, le formateur referme son espace derrière le mot de passe ; la salle reste ouverte.
- **Projeter** : QR code géant, adresse et code en très gros.

Version 1.4.0 (19 décembre 2026) : specs `docs/specs/001-relais.md`, `002-documents-et-envois.md`, `003-partage-ecran.md` et `004-retouches-et-presence.md` codées. Maquettes d’origine dans `maquette/`.

## Développement

```powershell
npm ci
npm run dev
```

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm test` | Tests unitaires (Vitest) |
| `npm run e2e` | Parcours Playwright muets, sur de faux relais |
| `npm run build` | Vérification TypeScript et build `dist/` |

Essai sur les vrais relais publics, à la main : `RELAIS_RESEAU_REEL=1 npx playwright test reseau-reel`.

Un push sur `main` publie https://gharel.github.io/relais/ (GitHub Actions).

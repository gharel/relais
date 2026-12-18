# 002 : documents, et envois des apprenants

**Statut** : validée le 18 décembre 2026 (réglage par défaut « À la salle après validation », prénom libre, liste de types autorisés). Codée et publiée en 1.1.0 le 18 décembre 2026.

## Besoin

1. Le formateur envoie **un ou plusieurs documents** (PDF, image, archive d’exercice, fichier de code…), pas seulement un lien ou un texte.
2. L’apprenant envoie lui aussi **un texte, un lien ou des documents**, au choix **à toute la salle** ou **au formateur seulement** (rendre un exercice, partager une trouvaille, poser une question).

Mêmes principes que la 1.0.0 : sans compte, sans appli, sans serveur à nous ; un seul relais joignable suffit pour les textes ; l’appareil du formateur fait foi.

## Principe

### Documents : pièces jointes ntfy, chiffrées

L’état de la salle reste un petit message (≤ 32 Ko) : il ne transporte pas les fichiers, seulement leur **fiche** (nom, taille, empreinte, clé, adresses). Le fichier lui-même est déposé en **pièce jointe** sur les deux serveurs ntfy déjà utilisés.

Vérifié le 18 décembre 2026 (`/v1/account`, visiteur anonyme, et requête préalable CORS) sur ntfy.adminforge.de et push.tchncs.de :

| Limite (par adresse IP, visiteur anonyme) | Valeur |
|---|---|
| Taille d’une pièce jointe | 15 Mo |
| Total stocké | 100 Mo |
| Conservation d’une pièce jointe | **3 h** |
| Bande passante des pièces jointes | 500 Mo par jour |
| CORS (`PUT` depuis une page web) | autorisé (`Access-Control-Allow-Origin: *`, tous en-têtes) |

D’où les règles :

- **Chiffrement dans le navigateur** (AES-GCM 256, clé tirée au hasard pour chaque document). Le serveur ne garde que des octets illisibles ; la clé voyage dans l’état de la salle, donc seul qui a le code peut lire le document, comme pour les textes.
- **Dépôt sur les deux serveurs** ; l’apprenant télécharge depuis l’un, au hasard, puis l’autre en secours. Il vérifie l’empreinte SHA-256 avant de proposer le fichier.
- **L’appareil du formateur garde chaque document** (IndexedDB) tant qu’il est dans la salle, et le **redépose avant l’expiration des 3 h** (30 min avant), puis republie l’état avec les nouvelles adresses. Fermer Relais plus de 3 h côté formateur rend les documents indisponibles jusqu’à sa réouverture.
- **Téléchargement à la demande seulement** (jamais automatique) : en centre de formation, tous les apprenants partagent souvent la même adresse IP, donc le même quota de 500 Mo par jour et par serveur. Un document de 10 Mo téléchargé par 25 apprenants consomme 250 Mo. Taille affichée avant téléchargement.
- **Limites** : 10 Mo par document, 10 documents par envoi, 80 Mo de documents en ligne dans une salle (sous les 100 Mo du quota). Au-delà, message clair : « Trop lourd pour Relais : déposez-le sur un Drive et envoyez le lien. »

### Envois des apprenants : la boîte du formateur

L’apprenant ne publie jamais l’état de la salle. Il dépose son envoi dans la **boîte** de la salle ; l’appareil du formateur le lit, le contrôle et, s’il est destiné à tous, le publie dans l’état. Toute la salle le voit alors par le chemin habituel, sur les huit relais.

- **Boîte** : sujet MQTT `skazy-relais/v1/<code>/boite` (non conservé) et sujet ntfy `skazy-relais-v1-<code>-boite` (gardé 12 h au moins par ntfy). L’apprenant écrit partout. Le formateur absent ou hors ligne relit la boîte ntfy à son retour (`since=` dernier message lu) : rien n’est perdu pendant 12 h.
- **Accusé de réception** : l’état publié par le formateur porte la liste des envois traités (les 100 derniers, avec leur sort : reçu, publié, refusé). L’apprenant renvoie son envoi toutes les 10 s jusqu’à le voir dans cette liste (10 min au plus), puis affiche le sort.
- **Au formateur seulement** : l’envoi est **chiffré pour le formateur** (ECDH P-256 + AES-GCM). La clé publique du formateur est dans l’état ; sa clé privée, non exportable, reste sur son appareil (IndexedDB). Les autres apprenants et les relais ne voient que des octets illisibles. Un document privé suit la même voie : sa clé est dans la partie chiffrée.
- **À toute la salle** : selon le réglage du formateur (voir plus bas), publié aussitôt ou après sa validation.
- **Documents d’un apprenant** : l’apprenant les chiffre et les dépose sur ntfy ; l’appareil du formateur les télécharge, vérifie l’empreinte, les garde et prend le relais pour les redéposer avant expiration, comme les siens.

## Ce que voit le formateur

- **Envoyer** : à côté de la zone de saisie, un bouton **Joindre des documents** (sélection multiple), le glisser-déposer sur la zone, et le collage d’une image (Ctrl+V d’une capture d’écran). Les documents joints s’affichent en pastilles (nom, taille, croix pour retirer) avant l’envoi. Un texte saisi en même temps devient la légende des documents.
- Pendant le dépôt : barre de progression par document ; la carte n’apparaît chez les apprenants qu’une fois le document déposé sur au moins un serveur.
- **Réglage « Envois des apprenants »**, mémorisé avec la salle :
  - **Fermés** : les apprenants ne peuvent rien envoyer ;
  - **Au formateur seulement** ;
  - **À la salle après validation** (par défaut) ;
  - **À la salle directement**.
- **À valider** (badge avec le nombre en attente) : chaque envoi destiné à la salle, avec le prénom, **Publier** ou **Refuser**.
- **Reçus** : les envois adressés au formateur, gardés **sur son appareil seulement** (jamais dans l’état publié), avec **Ouvrir**, **Télécharger**, **Copier**, et **Partager avec la salle** (republie sous le nom de l’apprenant). Badge du nombre de non lus ; le titre de l’onglet le compte aussi.
- **Liste des envoyés** : les contenus des apprenants portent leur prénom ; Supprimer et Renvoyer en haut comme pour les siens.
- **Projeter** : un document s’affiche par son nom et sa taille, avec « À télécharger dans Relais » ; une image (PNG, JPEG, WebP, GIF) s’affiche en grand.
- Jauge « Documents en ligne : 34 Mo sur 80 ».

## Ce que voit l’apprenant

- **Carte document** : icône selon le type, nom, taille, légende éventuelle, auteur (« Du formateur » ou le prénom). Boutons **Télécharger** et, pour les PDF et les images, **Ouvrir**. Progression pendant le téléchargement. Document expiré : « Indisponible pour l’instant : le formateur doit rouvrir Relais. »
- **Plusieurs documents envoyés ensemble** : une seule carte qui les liste, chacun avec ses boutons.
- **Envoyer** (bouton en bas de la salle, ou zone repliée sur PC) : choix **À toute la salle** / **Au formateur**, zone de saisie, **Joindre des documents**, Envoyer. Absent si les envois sont fermés ; seul « Au formateur » proposé si le formateur l’a réglé ainsi. Mention selon le réglage : « Le formateur validera avant publication. »
- **Prénom** libre, demandé au premier envoi (1 à 30 caractères), mémorisé sur l’appareil, modifiable.
- **Mes envois** : chacun avec son sort : « Envoi… », « Reçu par le formateur », « En attente de validation », « Publié », « Refusé », « Non remis » (après 10 min sans accusé, avec Réessayer).
- Rappel près du bouton : « Visible par toute personne qui a le code » (à la salle) ou « Lisible par le formateur seulement » (au formateur).

## Règles

- **État v2** : `v: 2`. Un contenu peut porter un auteur (`de` : prénom ; absent = formateur) et être de type `documents` (liste de fiches). Fiche : identifiant, nom, taille, type MIME déclaré, empreinte SHA-256 du fichier en clair, clé AES (base64), sources (serveur, adresse, heure d’expiration). L’état porte aussi le réglage des envois, la clé publique du formateur et les accusés. Taille de l’état toujours ≤ 32 Ko ; 30 contenus au plus.
- **Compatibilité** : un onglet resté ouvert en 1.0.0 rejette l’état v2 et garde le dernier état v1 reçu. Publier la 1.1.0 hors séance ; dès qu’un apprenant recharge la page, il passe en v2.
- **Validation de tout envoi reçu** (forme, tailles, prénom, sources limitées aux deux serveurs ntfy connus, en `https`). Un envoi invalide est ignoré sans bruit.
- **Débit d’un apprenant** (contrôlé par le formateur, par identifiant d’appareil) : 1 envoi toutes les 10 s, 20 par heure ; le reste est ignoré et l’apprenant voit « Doucement : réessayez dans un instant. »
- **Noms de fichiers** nettoyés (pas de chemin, pas de caractères de contrôle, 120 caractères au plus).
- **Types autorisés** (liste fermée, décidée le 18 décembre 2026), vérifiés par l’extension à l’envoi et à l’affichage ; tout le reste est refusé :
  - documents : `.pdf .txt .md .csv .rtf .odt .ods .odp .doc .docx .xls .xlsx .ppt .pptx` ;
  - images : `.jpg .jpeg .png .gif .webp .svg` ;
  - archives : `.zip` ;
  - code et données : `.html .css .js .ts .json .xml .sql .py .php .java .c .cpp .cs .sh .yml .yaml`.

  Message : « Type de fichier non accepté : PDF, Office, texte, images, ZIP ou code. » Un exécutable doit passer par un lien ou un `.zip`.
- **Jamais d’affichage dans la page d’un fichier reçu** sauf : image PNG, JPEG, WebP ou GIF dont les premiers octets confirment le type (balise `img`, adresse `blob:`), et PDF ouvert dans un nouvel onglet. Tout le reste (HTML, SVG compris) est seulement téléchargé, en `application/octet-stream`.
- **Fermer la salle** efface aussi les documents gardés sur l’appareil du formateur et les reçus ; les pièces jointes sur ntfy expirent d’elles-mêmes en 3 h au plus.
- Aucun son, aucune notification système, comme en 1.0.0.

## Sécurité

- Les documents et les envois à la salle sont lisibles de toute personne qui a le code, comme les textes. Les envois au formateur ne sont lisibles que par son appareil.
- **Prénom déclaratif** : un apprenant peut se faire passer pour un autre. Risque accepté (même logique que la 1.0.0) ; la validation par le formateur, réglage par défaut, le limite.
- Un apprenant malin peut toujours publier un faux état ; l’appareil du formateur le remplace (règle de la 1.0.0). Il ne peut pas lire les envois privés des autres.

## Hors périmètre

- **Partage d’écran** : étude à part (spec 003 si retenue).
- Messages privés entre apprenants, fils de discussion, réactions.
- Documents de plus de 10 Mo, aperçu des fichiers Office, dossiers entiers.
- Transfert direct entre appareils (WebRTC) pour soulager le quota ntfy : piste pour plus tard.
- Secours des documents par les relais MQTT : seulement les deux serveurs ntfy en 1.1.0 (voir Questions ouvertes).

## Critères d’acceptation

- Le formateur envoie 3 documents d’un coup (PDF 2 Mo, image 500 Ko, ZIP 5 Mo) : la carte apparaît en moins de 5 s après la fin du dépôt chez un apprenant connecté ; chaque document se télécharge, l’empreinte est vérifiée, le PDF et l’image s’ouvrent.
- iPhone (Brave et Safari) et Android : Télécharger et Ouvrir fonctionnent ; Windows (Edge, Chrome) : le fichier arrive dans Téléchargements sous son nom.
- Avec un seul des deux serveurs ntfy joignable, documents envoyés et reçus. Avec les deux coupés : message clair, les textes continuent de passer.
- Le formateur garde Relais ouvert 4 h : les documents restent téléchargeables (redépôt avant 3 h). Fermé 4 h puis rouvert : ils redeviennent disponibles en moins d’une minute.
- Un apprenant envoie un texte, un lien et un document **au formateur** : ils arrivent dans Reçus ; un autre apprenant abonné à la boîte ne peut pas les lire (contenu chiffré).
- Un apprenant envoie **à la salle** dans chacun des quatre réglages : comportement attendu (refusé, envoyé au formateur, en attente puis publié ou refusé, publié directement). L’apprenant voit le sort de chaque envoi.
- Formateur hors ligne 10 min pendant qu’un apprenant envoie : l’envoi est traité à son retour, sans action de l’apprenant.
- 21 envois en une heure du même appareil : le 21ᵉ est refusé avec le message prévu.
- Un `.exe` et un `.html` déposés : le premier est refusé ; le second se télécharge et n’est jamais affiché dans la page.
- Un `.svg` reçu se télécharge sans être affiché dans la page.
- Tests unitaires : validation v2, fiches, chiffrement aller-retour, débit, nettoyage des noms. Parcours Playwright muets avec faux relais **et faux serveur de pièces jointes**. Essai réel `reseau-reel` étendu aux pièces jointes.
- Aucun débordement de 320 à 1920 px ; axe-core sans violation en clair et en sombre.

## Questions ouvertes

1. Secours des petits documents (≤ 200 Ko) sur les relais MQTT : à mesurer avant de décider (limites de taille des courtiers publics).

Réglé le 18 décembre 2026 : réglage par défaut « À la salle après validation » ; prénom libre ; liste de types **autorisés** plutôt que refusés.

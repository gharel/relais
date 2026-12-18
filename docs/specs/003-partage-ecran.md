# 003 : partage d’écran en images

**Statut** : validée le 18 décembre 2026 (option « écran en images » retenue, la vidéo fluide écartée). Codée et publiée en 1.2.0 le 18 décembre 2026.

## Besoin

Pendant une démonstration, montrer l’écran du formateur sur le téléphone ou le PC de chaque apprenant, en plus du vidéoprojecteur : pour suivre du code de près, depuis le fond de la salle, ou à distance.

## Principe : une image quand l’écran change

- Le formateur partage, **depuis un ordinateur**, un écran, une fenêtre ou un onglet (`getDisplayMedia`, Chrome, Edge, Firefox, Safari). Les téléphones ne peuvent pas partager leur écran depuis une page web : ils regardent seulement.
- Relais regarde l’écran **toutes les secondes** et n’envoie une image (JPEG) **que si elle a changé**, une toutes les 2 s environ au plus. Pas de son, pas de vidéo fluide : bon pour des diapos, du code, une page web ; pas pour une vidéo.
- Les images passent par les **relais MQTT déjà utilisés**, en message conservé : qui arrive en cours de partage voit tout de suite la dernière image.

### Taille des messages des relais MQTT

Mesuré le 18 décembre 2026 (messages conservés, une connexion par relais) :

| Relais | Plus gros message passé |
|---|---|
| EMQX, HiveMQ, Mosquitto | 200 Ko au moins |
| shiftr.io, TBMQ | 56 Ko ; au-delà, le relais coupe la connexion |
| ConnectMQ | 56 Ko ; au-delà, le message se perd |

D’où les règles :

- **Image découpée en morceaux de 32 Ko au plus** (8 morceaux, 256 Ko par image au plus), publiés sur `skazy-relais/v1/<code>/ecran/<i>`. Chaque morceau porte le numéro de l’image : l’apprenant ne montre une image que lorsqu’il en a tous les morceaux.
- **Image de 1 600 px de large au plus**, JPEG qualité 0,7 ; si elle dépasse 256 Ko, qualité plus basse puis 1 280 px.
- **TBMQ ne porte pas l’écran** : même en morceaux de 32 Ko, il coupe la connexion après quelques images (essai réel du 18 décembre 2026). Tout relais qui coupe la connexion dans les 5 s qui suivent des images est aussi écarté de l’écran pour la séance (il garde l’état et la boîte).
- **Le formateur publie sur tous les relais MQTT joignables ; chaque apprenant n’écoute l’écran que sur un seul**, tiré au hasard parmi ceux qui répondent (pour répartir la charge et ne pas recevoir chaque image six fois). Si ce relais tombe, ou n’a rien donné après 8 s, l’apprenant passe au suivant.
- **Débit** : après une image de `t` octets, attendre au moins `max(1 s, 6 × t / 250 Ko/s)` avant la suivante (environ 2,4 s pour 100 Ko). Une diapo qui ne bouge pas ne coûte rien.
- Les serveurs ntfy ne portent pas l’écran (quota de bande passante par adresse IP).

## Ce que voit le formateur

- Bouton **Partager mon écran**, sous le QR code. Absent sur un appareil qui ne peut pas partager, remplacé par « Partage d’écran : depuis un ordinateur ».
- Pendant le partage : un petit aperçu de ce qui est envoyé, « Écran partagé · dernière image à 10:42:05 (85 Ko) », et **Arrêter le partage**. Le bouton « Arrêter » du navigateur arrête aussi le partage.
- Avertissement : « Tout ce qui est partagé est visible par qui a le code. Partagez une fenêtre plutôt que l’écran entier. »
- Le partage continue quand le formateur passe à une autre fenêtre (minuteur dans un Worker, que le navigateur ne ralentit pas).

## Ce que voit l’apprenant

- Pendant un partage, en haut de la salle : **Écran du formateur**, l’image en direct (largeur de la colonne), l’heure de la dernière image, et **Agrandir** (image sur tout l’écran, Échap ou Fermer pour revenir). Le reste de la salle reste en dessous.
- Avant la première image : « Connexion à l’écran du formateur… ».
- À l’arrêt du partage, le bloc disparaît.
- Une image ne compte pas comme une nouveauté (titre de l’onglet inchangé).

## Règles

- **État v2** : champ `ecran` (heure de début du partage) tant que le partage dure ; sans lui, l’apprenant n’écoute pas l’écran.
- **Arrêt** : l’état est republié sans `ecran`, et les morceaux conservés sont effacés (message vide) sur chaque relais.
- **Sécurité** : un morceau reçu est validé (en-tête, numéro, nombre de morceaux ≤ 8, taille) ; l’image n’est affichée que si ses premiers octets sont ceux d’un JPEG, par une adresse `blob:` dans une balise `img`.
- Fermer la salle arrête le partage.
- Aucun son capturé ni joué.

## Hors périmètre

- Vidéo fluide (WebRTC) : demande trop de débit montant pour 25 à 30 apprenants, et un relais TURN quand l’UDP est filtré.
- Partage d’écran par un apprenant ; son ; pointeur ou annotations ; partage depuis un téléphone.

## Critères d’acceptation

- Une diapo qui change apparaît chez l’apprenant en moins de 3 s ; un apprenant qui arrive pendant le partage voit l’image en moins de 3 s.
- Une image de 200 Ko passe par shiftr.io et ConnectMQ (morceaux ≤ 32 Ko) sans couper leur connexion ; TBMQ reste joignable pour l’état.
- Écran immobile : aucune image envoyée.
- Le relais écouté par l’apprenant tombe : l’image revient par un autre relais.
- Arrêter (bouton de Relais ou du navigateur) fait disparaître le bloc chez les apprenants.
- Téléphone : l’image tient dans la largeur, Agrandir fonctionne ; aucun débordement de 320 à 1920 px ; axe-core sans violation en clair et en sombre.
- Tests Playwright muets, avec un faux partage d’écran (canevas animé) ; essai réel `reseau-reel` étendu à l’écran.

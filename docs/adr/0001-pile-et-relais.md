# ADR 0001 : pile et transport

**Date** : 17 décembre 2026. **Statut** : accepté.

## Contexte

Relais doit faire arriver un contenu chez 5 à 30 apprenants en moins de 2 s, sans compte, sans appli à installer et sans serveur à entretenir, sur des réseaux de centres de formation parfois filtrés. Les PC des apprenants sont surtout sous Windows, sur le même Wi-Fi ; les téléphones sont des iPhone et des Android.

## Décision

- **Application web statique** sur GitHub Pages, Vite + TypeScript sans framework : peu d’écrans, peu d’état.
- **Transport** : relais MQTT publics sur WebSocket, repris de Quiz, mais **tous utilisés à la fois** (et non un relais désigné par le code), plus **ntfy.sh** en HTTP sur le port 443. L’état complet de la salle est un message conservé, versionné ; l’apprenant garde la plus haute version.
- **Entrées** : QR code, adresse et code à 4 chiffres ; salle mémorisée jusqu’à minuit.

## Pistes écartées

- **AirDrop, Partage à proximité, Bluetooth, Web Bluetooth, Web NFC** : indisponibles depuis Windows vers iPhone, ou un appareil à la fois.
- **Notifications système et push** : demandent un accord par appareil et, onglet fermé, un serveur ; écartées par le formateur le 17 décembre 2026.
- **Réseau local (Wi-Fi commun)** : une page web ne peut pas découvrir les autres appareils, et les Wi-Fi isolent souvent les clients.
- **Appli Windows native** : installation souvent interdite sur les PC des centres.
- **Adresse courte** : reportée ; pistes vérifiées (`skazy.pages.dev`, `skz.us.to`, `skazy.eu.cc`) dans l’historique de la spec.

## Conséquences

- Les contenus passent par des relais publics : visibles de qui connaît le code. Avertissement affiché ; signature des états envisagée en version 2.
- Pas de fichiers lourds (limite de taille des relais).

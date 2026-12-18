# ADR 0002 : documents en pièces jointes ntfy, boîte du formateur

**Date** : 18 décembre 2026. **Statut** : accepté le 18 décembre 2026 (spec 002).

## Contexte

La spec 002 ajoute des documents (jusqu’à 10 Mo) et des envois des apprenants. Les relais MQTT publics et les messages ntfy (4 Ko) ne portent pas de fichiers, et l’état de la salle doit rester ≤ 32 Ko. Toujours aucun serveur à nous.

## Décision

- **Fichiers** : pièces jointes des deux serveurs ntfy déjà utilisés (ntfy.adminforge.de, push.tchncs.de), chiffrées AES-GCM dans le navigateur, clé dans l’état. Limites vérifiées le 18 décembre 2026 pour un visiteur anonyme : 15 Mo par fichier, 100 Mo stockés, 3 h de conservation, 500 Mo de bande passante par jour, **par adresse IP** ; envoi CORS autorisé.
- **Conservation** : l’appareil du formateur garde les documents (IndexedDB) et les redépose avant expiration.
- **Envois des apprenants** : une boîte par salle (MQTT non conservé + ntfy gardé 12 h) ; seul l’appareil du formateur publie l’état. Envois privés chiffrés pour la clé publique du formateur (ECDH P-256).

## Pistes écartées

- **Fichiers dans l’état ou découpés sur MQTT** : limites de taille des courtiers publics inconnues ou basses ; gardé en question ouverte pour les petits fichiers.
- **WebRTC entre appareils** : demande un relais TURN quand l’UDP est filtré, et aucun TURN gratuit fiable n’existe ; reporté.
- **Chaque apprenant publie son propre état** : ntfy n’a pas d’abonnement à motif, et l’état ne serait plus tenu par une seule source.

## Conséquences

- Deux sources seulement pour les fichiers, contre huit pour les textes.
- Quota partagé par tous les appareils d’un centre derrière la même adresse IP : téléchargement à la demande, 10 Mo par document, conseil de passer par un lien au-delà.
- Documents indisponibles si l’appareil du formateur reste fermé plus de 3 h.

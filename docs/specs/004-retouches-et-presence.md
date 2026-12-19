# 004 : retouches de l’interface, et apprenants connectés

**Statut** : validée le 18 décembre 2026 (les quinze points de l’analyse UX et UI, « code tout »). Codée et publiée en 1.3.0 le 18 décembre 2026.

## Besoin

L’analyse de la 1.2.0 (captures de 360 à 1 920 px, clair et sombre) a relevé :

- côté apprenant, le formulaire d’envoi est trop bas sur un téléphone ;
- côté formateur, les envois à valider passent inaperçus ;
- quelques défauts de typographie et de hiérarchie des boutons ;
- aucun moyen de savoir combien d’apprenants sont là.

## Corrections

1. **Typographie** : espace insécable avant `: ; ! ?` dans tous les textes affichés. Un test unitaire relit les sources et refuse une espace ordinaire à cet endroit dans une chaîne.
2. **Statut du partage d’écran** : « Écran partagé · dernière image à 10:42:05 », sans la taille.
3. **Liens longs** : coupés après `/`, `.`, `?`, `&`, `=` ou `-`, plutôt qu’au milieu d’un mot (élément `wbr`, sans HTML reçu).
4. **Ordre des boutons d’envoi** : « Joindre des documents » d’abord, « Envoyer » en dernier, à droite.
5. **Type du contenu** : « Type : automatique », puis « Type : lien (automatique) » dès qu’on écrit.

## Apprenant

6. **Bouton flottant « Envoyer quelque chose »** en bas à droite, sur un écran étroit (une seule colonne). Il n’apparaît que si les envois sont ouverts et que le formulaire n’est pas à l’écran. Un appui fait défiler jusqu’au formulaire et place le curseur dans le champ.
7. **« Mes envois »** : un vrai titre au-dessus de la liste, un badge de couleur pour chaque sort (en attente, publié, refusé, reçu, perdu). Un message annonce le changement : « Votre envoi a été publié. »
8. **Écran du formateur** :
   - toucher l’image l’agrandit, comme « Agrandir » ;
   - en grand, un appui sur l’image bascule entre « ajusté à l’écran » et « taille réelle », que l’on fait défiler du doigt pour lire du code ;
   - un bouton dit dans quel mode on est.
9. **Une seule carte « Cette salle »** à la place de « Pour toute la journée » et « Relais réseau » : une ligne (« Gardée sur cet appareil jusqu’à minuit. »), « Changer de salle », et l’état des relais repliable.

## Formateur

10. **Ordre de la colonne principale** : Envoyer à la salle, puis **À valider**, puis Reçus, puis Contenus de la salle (sa propre carte). Le titre de l’onglet compte les envois à valider, plus les reçus non vus : « (2) Relais · Skazy Formation ».
11. **Carte à valider** :
    - Ouvrir et Copier en boutons discrets ;
    - Refuser en bouton à contour ;
    - **Publier** en vert plein, en dernier.
12. **Contenus de la salle** :
    - « Renvoyer en haut » et « Supprimer » deviennent des boutons icônes (flèche, corbeille), avec infobulle et nom accessible inchangé ;
    - un extrait de code montre ses deux premières lignes.
13. **Colonne « Ma salle »** en sections titrées : le code et le QR, puis « Partage d’écran », « Envois des apprenants » et « Réseau ». L’aperçu n’existe que pendant un partage, comme avant.

## Projection

14. **Pendant un partage**, la projection l’indique sous le code : « Écran partagé en direct sur les appareils ».

## Apprenants connectés

15. **« 12 appareils connectés »** sous le code, chez le formateur.

### Fonctionnement

- Chaque appareil d’apprenant dont la salle est ouverte publie un signe de vie toutes les 30 s, et dès qu’un relais se connecte : `{"ap":"<identifiant de l’appareil>"}`.
- Le signe de vie part sur le sujet MQTT `skazy-relais/v1/<code>/presence`, non conservé, QoS 0, sur tous les relais MQTT.
- Les serveurs ntfy ne portent pas les signes de vie, à cause de leur quota d’envois par adresse IP.
- Le formateur compte les identifiants distincts vus depuis 90 s. C’est le nombre d’appareils, pas de personnes : un apprenant ouvert sur son téléphone et son PC compte deux fois.
- Un téléphone en veille cesse d’être compté au bout de 90 s environ, et revient dès qu’il se réveille.
- **Sécurité** : un signe de vie mal formé est ignoré :
  - la charge doit faire moins de 100 octets ;
  - l’identifiant doit être `[a-z0-9]{1,24}` ;
  - on compte au plus 500 identifiants.

## Hors périmètre

- La liste des prénoms connectés : le prénom n’est donné qu’à l’envoi.
- Un historique des présences.

## Critères d’acceptation

- Aucune chaîne affichée ne contient une espace ordinaire avant `: ; ! ?` (test unitaire).
- Sur un écran de 390 px, le bouton flottant mène au formulaire ; il est absent quand les envois sont fermés, et absent à 1 280 px.
- Chez le formateur, « À valider » vient avant « Contenus de la salle », et le titre de l’onglet compte les envois à valider.
- Deux apprenants ouverts : le formateur lit « 2 appareils connectés ». Un apprenant fermé disparaît du compte en 90 s au plus (fait vérifié dans les tests en raccourcissant les délais).
- Projection pendant un partage : la mention s’affiche ; elle disparaît à l’arrêt.
- Toutes les vues de 360 à 1 920 px, en clair et en sombre : pas de défilement horizontal, aucune violation axe-core.

## Révision 1.3.2 : colonnes latérales plus courtes

Les colonnes latérales faisaient environ 1 000 px de haut, pour 700 px visibles sur un portable : leur bas ne s’atteignait qu’en fin de page.

- **Formateur** :
  - « Ma salle » et le nombre d’appareils connectés sur une ligne ;
  - QR code plus petit (la projection garde le grand) ;
  - aperçu du partage plus bas ;
  - l’état des relais et « Fermer la salle » sur une même ligne en pied de carte ;
  - « Le même code sert d’une séance à l’autre » passe en infobulle du code.
- **Apprenant** :
  - les choix de destinataire sur une ligne ;
  - « Joindre » et « Envoyer » côte à côte ;
  - « Mes envois » montre les trois derniers, les autres avec « Voir les N autres ».
- **Sur ordinateur**, une colonne plus haute que la fenêtre défile seule, sans attendre la fin de la page.

## Révision 1.3.3 : sélecteurs et alignements

- **Sélecteurs** (type du contenu, envois des apprenants) : flèche dessinée, mêmes marges à gauche et à droite que les boutons pilules, texte qui ne touche plus la flèche.
- **Envoi du formateur** :
  - le bouton devient « Joindre », comme chez l’apprenant ;
  - « Joindre » et le type restent sur une ligne, même à 360 px (le type se rétrécit) ; le compteur et « Envoyer » forment la ligne suivante ;
  - plus de vide sous l’aide quand il n’y a pas de message.
- **Ma salle** : le partage d’écran est aligné à gauche comme les autres sections ; « Fermer la salle » est aligné sur le bord ; le choix des envois ne dépasse pas 420 px.
- **Contenus de la salle** : chaque ligne garde l’heure et la corbeille à droite, sans retour à la ligne sur téléphone.
- **Apprenant** : l’état des relais tient sur une ligne dans la colonne.

## Révision 1.4.0 : déconnexion du formateur

Codée et publiée en 1.4.0.

Sur un ordinateur partagé (salle de formation, poste prêté), le formateur doit pouvoir rendre l’espace formateur à nouveau protégé par le mot de passe.

- **Où** : « Se déconnecter », en pied de la carte « Ma salle », à côté de « Fermer la salle ».
- **Effet**, sans confirmation (rien n’est perdu) :
  - l’accès mémorisé sur ce navigateur est effacé, celui de Relais et celui de Quiz, qui vaut aussi ici : sinon l’accès reviendrait au rechargement ;
  - le partage d’écran s’arrête et la console se coupe des relais ;
  - l’écran revient au mot de passe, avec l’annonce « Vous êtes déconnecté. La salle NNNN reste ouverte : les apprenants gardent ses contenus. Sur ce navigateur, Quiz redemandera aussi le mot de passe. »
- **La salle n’est pas fermée** : même code, mêmes contenus. Le bon mot de passe rouvre la même salle sur ce navigateur.
- **Autres onglets** ouverts sur l’espace formateur dans ce navigateur : ils restent ouverts jusqu’à leur rechargement (pas de synchronisation entre onglets).

Critères d’acceptation : après « Se déconnecter », le formulaire du mot de passe s’affiche avec l’annonce, et le reste après rechargement ; `relais:acces` et `skq.acces` sont effacés ; un apprenant connecté voit toujours les contenus.

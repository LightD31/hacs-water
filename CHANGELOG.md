# Changelog

Modifications notables de ce dépôt, listées ci-dessous.

## [v2.2.1] - 2026-12-16

### Carte cumulus

- **« Aucune douche attendue » affiché à tort la nuit** : le flow ne calcule les
  douches attendues que de jour. Soleil couché, la carte donne le rythme
  habituel. Affichage seul, les chauffes n'étaient pas touchées.

## [v2.2.0] - 2026-12-16

Corrections tirées de l'historique HA du 22 au 29 novembre 2026, puis prise en
compte des douches, de l'occupation et des vacances.

### Flow cumulus — douches

- **Douches détectées par l'humidité de la salle de bain** (nouveau nœud
  « Douches & occupation », `SHOWER_HUMIDITY_SENSOR`, `SHOWER_RISE`). La sonde du
  ballon ne les voit pas : elle perd ≈ 0,2 °C, puis 8 °C d'un coup quand le front
  froid l'atteint. L'eau est ainsi passée à 40 °C à la sonde pour un minimum
  réglé à 46 °C, et le besoin calculé était la moitié de l'énergie consommée.
- **Bilan du ballon** : température moyenne suivie par chauffe, refroidissement et
  douches, recalée sur la sonde quand elle monte. Tous les besoins en partent.
- **Rendement mesuré ballon homogène** : l'ancien (0,49) mélangeait le
  réchauffage du fond après les douches ; le rejeu d'une semaine donne 0,77.
- **Réserve de douches** (plan `reserve`) et anticipation de la nuit selon les
  douches attendues.
- Sans capteur d'humidité, comportement inchangé.

### Flow cumulus — occupation et vacances

- **Nombre de personnes à la maison** (`OCCUPANCY_ENTITY`, `zone.home`) : douches
  attendues = personnes × rythme appris. Départ compté après 2 h.
- **Maison vide** depuis 24 h (`EMPTY_HOUSE_HOURS`) : plus de chauffe au réseau
  pour le confort ni le minimum.
- **Mode vacances** : `input_boolean.mode_vacances` et
  `input_datetime.retour_vacances`. Stockage gratuit seulement, ballon prêt (61 °C
  si l'eau a stagné plus de 7 jours) pour l'heure du retour.
- Simulation : ballon stratifié en 20 couches, scénarios 29 à 38. Sur dix jours
  simulés à trois douches par jour, douche la plus froide à 51 °C au lieu
  de 46 °C, et aucune chauffe de nuit.

### Flow cumulus — apprentissage

- **Biais Solcast long terme figé à 1** : arrondi à 0,001 avant d'être stocké,
  il ne bougeait que de ≈ 0,0007 × écart par minute, aussitôt effacé par
  l'arrondi. `solcast_bias_long` valait 1,000 chaque jour alors que la
  production réelle allait de 0,33 à 0,93 fois la prévision du jour. Les plans
  de demain (anti-légionelle, confort) comptaient donc sur tout le soleil
  annoncé. Biais du jour et profil de fond stockés eux aussi sans arrondi (le
  profil, arrondi au watt, restait figé à moins de 30 W de la mesure).
- **Valeurs apprises reprises du sensor HA** quand le contexte du flow est
  vide (onglet supprimé à la mise à jour, autre stockage de contexte) :
  profil de fond, biais long terme, refroidissement, rendement et nombre de
  sessions. Entre le 16 et le 22 novembre, le compteur de sessions est reparti
  de 26 à 0 et le rendement du réglage (0,69). En cas de doublon
  (`sensor.cumulus_automation_2`), la publication la plus récente est retenue.
- **Date du dernier 60 °C reprise** de la même façon : repartir de
  « maintenant » reportait l'anti-légionelle jusqu'à dix jours de plus.
- Simulation : scénarios 27 (biais à 60 % sur 4 jours) et 28 (contexte perdu),
  tous deux en échec sur la version précédente.

### Carte cumulus

- **Carte refaite** autour de trois questions : que se passe-t-il, y a-t-il assez
  d'eau chaude, quand chauffe-t-il. Ballon dessiné avec sa couche froide,
  **douches en réserve** face aux douches attendues, prochaine chauffe en clair,
  frise unique soleil + chauffes jusqu'à demain soir. Cadran, pastilles et bande
  stratégie disparaissent ; le détail passe sous « Pourquoi ? ».
- **Panneau Vacances** : date de retour facultative, « Je pars » / « Je suis
  rentré ». Prévient si le flow installé ne connaît pas encore le mode.
- Mise en page selon la largeur de la carte et non de l'écran. Les options
  existantes restent valables.
- **État « Flow muet »** quand le sensor affiché n'a pas été publié depuis plus
  de 10 min. Du 16 au 26 novembre, après un ré-import, Node-RED publiait dans un
  doublon (`sensor.cumulus_automation_2`) : la carte, restée sur l'entité
  d'origine, affichait « Cible atteinte » pendant des chauffes.

## [v2.1.0] - 2026-11-16

### Flow cumulus — minimum garanti près de la limite basse

- **Échéance ancrée sur l'heure de la mesure** : la sonde Zigbee ne publie
  qu'au changement de 1 °C ou toutes les ~60 min. L'échéance du minimum
  reculait d'une minute par minute tant que la valeur restait figée, puis
  revenait d'un coup à chaque mesure : chauffes de 5 à 15 min aux :00 / :30
  la nuit. La température courante est estimée depuis la dernière mesure
  (au plus 0,9 °C sous la valeur publiée).
- **Puisage en cours détecté** : pente des 90 dernières minutes sans chauffe ;
  le minimum suit la plus raide entre elle et le refroidissement appris (un
  puisage du soir à 1,4 °C/h n'est plus planifié avec 0,3 °C/h).
- **Chauffe à seuil nul maintenue** (minimum, anti-légionelle) jusqu'à la
  cible : plus d'arrêt à chaque nouvelle mesure.
- **`FLOOR_MARGIN`** (onglet Env, 2 °C par défaut) : marge visée au-dessus de
  `min_temp` par le minimum garanti.
- Sensor : attributs `draw_rate_c_per_h`, `water_temp_est`, `water_temp_at`.
- Simulation : sonde à 1 °C / 60 min (une seule chauffe la nuit) et puisage
  du soir sans soleil (minimum tenu).

### Flow cumulus — anticipation de la nuit, anti-légionelle de jour

- **Anticipation de la nuit** (plan `floor_ahead`) : soleil levé, si le
  refroidissement appris doit faire passer l'eau sous le filet (`min_temp` +
  `FLOOR_MARGIN`) avant le retour du bon soleil demain, le manque est pris sur
  le bon soleil restant du jour (surplus attendu ≥ 50 % du tirage), jamais au
  réseau. Le minimum garanti n'était que réactif : sous le filet le soir, il
  ne lui restait que des créneaux de nuit (8 novembre : export l'après-midi,
  puis minimum tenu au réseau de 1 h 30 à 5 h).
- **Anti-légionelle de jour** : créneaux de jour seulement, échéance au coucher
  du soleil du 10e jour au lieu de l'heure exacte du dernier 60 °C. Le
  14 novembre, l'échéance tombait à 8 h 53 : cycle entier au réseau de 2 h à
  7 h 42, et le soleil de midi est parti en stockage. Le verrou des chauffes à
  seuil nul tombe au coucher du soleil pour ce plan ; échue, la chauffe reste
  immédiate, de nuit comprise.
- Jour et nuit lus sur l'intégration Sun (`SUN_ENTITY`, défaut `sun.sun`),
  repli sur la production Solcast. Attributs `sun_up`, `sunset`, `sun_return`.
- **Passage de relais entre besoins** : chauffe engagée, le créneau en cours
  passe devant à surplus égal. Le verrou de la version précédente ne tient
  que le plan qui a démarré : à 48 °C le minimum s'arrêtait, l'eau
  refroidissait, le minimum repartait la nuit et l'anti-légionelle se faisait
  le lendemain. Les besoins s'enchaînent désormais sans coupure (scénario 26 :
  1 démarrage au lieu de 4, aucune chauffe la nuit, même énergie à état final
  égal). Sur trois semaines simulées (sonde 1 °C / 60 min, puisages, soleil
  variable), aucune différence par ailleurs.
- **Grâce de 5 min sur la sonde** au redémarrage de HA ou de Zigbee2MQTT : état
  maintenu (règle `sensor_grace`) au lieu de basculer en « sonde HS » et de
  couper une chauffe en cours.
- Simulation : intégration Sun simulée, scénarios 21 à 26 (tous en échec sur
  la version précédente).

### Carte cumulus

- État **Anticipation de la nuit** et explication : « sans appoint, l'eau
  passerait sous 48 °C avant le bon soleil (demain 10h00) ; appoint au soleil
  restant d'ici 17h27 ».
- Anti-légionelle : « de jour seulement, reprise au lever du soleil » la nuit,
  créneaux « de jour », échéance marquée « coucher du soleil ».
- État **Sonde en attente** pendant la grâce de 5 min.
- Ligne **Soleil** (coucher, prochain bon soleil) ; plans de jour seulement
  affichés « de jour » au lieu d'« immédiat » ; description du curseur Minimum
  mise à jour ; dates relatives (« demain », jour de la semaine) dans la bande
  stratégie, au lieu d'un « demain » écrit pour toute échéance hors du jour.

### Cartes — même interface pour la clim et l'eau chaude

- **Carte clim** alignée sur la carte cumulus : interrupteur d'automatisation
  dans l'en-tête avec confirmation (`hero_switch`, aussi dans l'éditeur),
  chemin de décision en échelle (règle décisive en gras, valeurs à droite,
  dans un encadré), tuiles teintées par mesure, bouton « Réglages », lignes de
  réglage (icône, valeur en couleur d'accent, description avant le curseur),
  curseur rempli et interrupteur identiques, icône sur la ligne Automatisation.
- **Carte cumulus** : raison de l'en-tête sur deux lignes au lieu d'une
  tronquée, pastilles du plan sur une ligne compacte (deux colonnes sur
  téléphone) au lieu de trois blocs pleine largeur, valeurs du chemin de
  décision renvoyées à la ligne plutôt que tronquées.
- **Formats communs** : « 1 600 W », « +1 350 W », « 20.0 °C », espace
  insécable avant l'unité ; titres de section, bouton info et marges
  identiques dans les deux cartes.

## [v2.0.0] - 2026-10-14

Refonte des deux automatisations pour un contrat Base à export non rémunéré :
consommer le surplus quand il existe, et seulement la part du réseau qui ne
peut pas être évitée. **Changement incompatible** : les deux flows sont à
réimporter (voir README, « Mise à jour depuis une version à seuils fixes ou à
paliers ») ; les cartes restent compatibles avec les anciens flows.

### Flow cumulus — planification au surplus

- **Seuils fixes supprimés** (1 250 W pendant 5 min, rarement tenus avec 1,5 à
  2 kW de crête : l'eau est descendue de 55 à 39 °C du 10 au 13 octobre en
  exportant des heures durant). Chaque besoin — minimum garanti, anti-
  légionelle, cible de confort — est réparti sur les créneaux Solcast au plus
  fort surplus attendu avant son échéance ; le surplus du dernier créneau
  retenu devient le seuil de chauffe. Rejeu des 10-12 octobre : 5,6 kWh à 81 %
  solaire, eau jamais sous 50,9 °C.
- **Confort au soleil seulement** : jamais de chauffe au réseau seul pour la
  cible (à prix constant, plus tard coûte pareil et perd moins). Seuls le
  minimum et l'anti-légionelle peuvent l'imposer, au plus près de l'échéance.
- **Anti-légionelle à échéance** : cycle dû au 7e jour, planifié au meilleur
  soleil, immédiat au 10e. Plus de restriction aux heures creuses.
- **Apprentissage** : consommation de fond heure par heure, biais Solcast,
  refroidissement du ballon, rendement de chauffe (remplace le réglage après
  trois sessions).
- **Surplus lissé sur 3 min** au lieu des hystérésis de 5 min ; chauffe engagée
  maintenue au niveau du créneau suivant du plan ; anti court-cycle du relais.
- **Eau chaude avant le confort** : le surplus du cumulus inclut la
  consommation que la clim rendrait ; le stockage au-delà de la cible passe
  après le confort.
- Entités configurables dans l'onglet Env ; `decision_path`, `plans`,
  `planned_slots` et bilan solaire du jour publiés ; nœud de gestion d'erreur
  corrigé (il visait des identifiants de nœuds qui n'existaient plus).
- `input_number.cumulus_solar_trigger` et `input_number.cumulus_surplus_trigger`
  ne sont plus lus.

### Flow clim — routeur solaire

- **Consigne modulée** pour suivre le surplus, au lieu de paliers d'unités à
  800 W supposés (300 à 600 W mesurés) : plus profonde quand le compteur
  exporte, relâchée vers le ralenti quand il importe, démarrage et arrêt
  seulement aux extrémités.
- **Puissance de chaque unité apprise** sur les compteurs des disjoncteurs.
- **Tolérance d'import** (`input_number.clim_import_allowance`, nouveau) pour
  une pièce hors de sa cible ; le stockage reste au seul surplus. Remplace
  `input_number.clim_surplus_trigger`.
- **Saison sur la prévision du jour** (`weather.get_forecasts`), sonde
  extérieure ou entité météo en repli.
- **Reprise en main détectée sur la consigne** aussi, plus seulement le mode.
- Plus de réservation à deviner pour l'eau chaude : le cumulus démarre quand il
  veut, la boucle s'efface dans la minute.

### Cartes

- Cumulus 2.0.0 : créneaux du plan sur la courbe Solcast, bande stratégie
  (seuil, part réseau prévue, valeurs apprises), chemin de décision publié par
  le flow, part solaire du jour.
- Clim 2.0.0 : budget eau chaude / clim / export avec l'écart corrigé, consigne
  et puissance par pièce, réglage de la tolérance d'import.

### Outillage

- Sources des nœuds `function` dans `nodered/`, flows générés par
  `tools/build-flows.js` (contrôlé en CI).
- Simulations : `tests/cumulus-flow-sim.js` (nouvelle), `tests/clim-flow-sim.js`
  (réécrite, modèle d'unités inverter), `tests/coupled-flows-sim.js` (les deux
  flows sur un même compteur).

## [v1.21.0] - 2026-10-07

- **Verrou des commandes sur les deux cartes.** Un défilement qui accrochait un
  slider suffisait à changer une cible. Réglages et réordonnancement des pièces
  sont désormais verrouillés par défaut : bouton « Déverrouiller », puis
  reverrouillage après 30 s sans interaction (`lock_timeout`), chaque réglage
  repoussant l'échéance. Replier le panneau reverrouille aussitôt. `lock: false`
  rétablit le comportement précédent.
- **`admin_only`** : lecture seule pour les utilisateurs non administrateurs,
  sans bouton de déverrouillage. Garde-fou d'interface uniquement.
- Les appels de service sont aussi refusés côté code tant que la carte est
  verrouillée, pas seulement par l'attribut `disabled` des contrôles.
- **Couper l'automatisation demande confirmation**, sur les deux cartes : barre
  « Annuler / Couper », annulée d'elle-même après 8 s. La réactivation depuis
  le panneau réglages reste directe.
- **Carte cumulus : interrupteur d'automatisation dans l'en-tête**
  (`hero_switch`, actif par défaut), sans ouvrir les réglages. Placé hors du
  verrou, il demande confirmation dans les deux sens. Lecture seule avec
  `admin_only`.
- **Sliders : envoi au relâché uniquement.** La carte cumulus envoyait une
  valeur dès 250 ms d'immobilité, curseur encore tenu. Sur les deux cartes, la
  valeur envoyée reste affichée jusqu'au retour de HA, sans retour visuel sur
  l'ancienne.
- **Carte clim, rendu** :
  - redessinée seulement quand l'une de ses entités change, et non à chaque
    changement d'état de n'importe quelle entité de HA ;
  - panneau réglages mis à jour en place, reconstruit uniquement si sa
    structure change : un curseur tenu ne revient plus en arrière à chaque
    republication du sensor.
- **Carte clim, services** :
  - `turn_on` / `turn_off` explicites au lieu de `toggle`, sans inversion si
    l'état a changé entre-temps ;
  - domaines `switch`, `select` et `number` acceptés en plus des helpers
    `input_*`.
- **Éditeur visuel clim** sur `ha-form`, avec sélecteurs d'entités filtrés par
  domaine, comme celui de la carte cumulus. Champ de contrôle vidé : ligne
  masquée.
- `documentationURL` de la carte cumulus pointé sur ce dépôt.
- **Éditeurs visuels, section « Contrôles » inutilisable** (les deux cartes,
  défaut antérieur côté cumulus) : une entité choisie s'effaçait aussitôt.
  Sans `flatten`, `ha-form` imbrique les champs d'une section repliable sous
  son nom (`controls_section.ctrl_…`), alors que l'éditeur les lit à la
  racine : changement ignoré, formulaire réinitialisé. Champs également vides
  à l'ouverture. Section désormais aplatie.
- Versions : `cumulus-solaire-card` 1.12.0, `clim-solaire-card` 1.1.0.
- Fichiers modifiés : `cumulus-solaire-card.js`, `clim-solaire-card.js`,
  `hacs-water.js` (régénéré), `README.md`, `CHANGELOG.md`.

## [v1.20.1] - 2026-07-31

- **Entités renommées côté Home Assistant** répercutées dans les flows, la
  simulation, le snippet de dashboard et le README. Aucun changement de
  comportement : seuls les `entity_id` par défaut changent.

  | Avant | Après |
  |---|---|
  | `switch.cumulus` | `switch.chauffe_eau_electrique` |
  | `sensor.cumulus_power` | `sensor.chauffe_eau_electrique_power` |
  | `sensor.temp_cumulus_petit_garage_temperature` | `sensor.temp_chauffe_eau_electrique_temperature` |
  | `sensor.temp_cumulus_solaire_temperature` | `sensor.temp_chauffe_eau_solaire_temperature` |
  | `sensor.powermeter_power_a` / `_b` / `_ab` | `sensor.pince_amperemetrique_power_a` / `_b` / `_ab` |
  | `switch.clim_avant` | `switch.clim_nord` |
  | `sensor.clim_avant_power` | `sensor.clim_nord_power` |

  Les entités produites par les flows (`sensor.cumulus_automation`,
  `sensor.clim_automation`), les helpers `input_*` et les unités `climate.*`
  sont inchangés, donc les cartes Lovelace ne bougent pas.
- Fichiers modifiés : `flows.json`, `flows-clim.json`, `tests/clim-flow-sim.js`,
  `dashboard-clim-snippet.yaml`, `README.md`, `CHANGELOG.md`.

## [v1.20.0] - 2026-07-27

- **Ordre de priorité des pièces réordonnable depuis la carte.** L'ordre vivait
  dans `CLIM_UNITS`, variable d'environnement Node-RED qu'une carte Lovelace ne
  peut pas écrire. Il peut désormais être porté par un helper Home Assistant,
  `input_text.clim_priority_order` (entité configurable par
  `CLIM_PRIORITY_HELPER`), lu par le flow et écrit par la carte. Un trigger sur
  cette entité rend la prise en compte immédiate.
- **Carte** : bouton ⇅ dans l'en-tête de la liste des pièces, puis flèches
  monter/descendre par ligne. Affichage optimiste pendant la republication du
  sensor, numérotation recalculée, et garde-fou sur la limite de 255 caractères
  d'un `input_text` — la carte refuse d'écrire plutôt que de tronquer l'ordre.
  Le bouton n'apparaît que si le helper existe réellement. Un tap sur une flèche
  n'ouvre pas la fiche de l'unité.
- **Tolérance de lecture** : jetons acceptés en `entity_id` complet, en partie
  après `climate.`, ou en libellé de pièce, pour que le helper reste éditable à
  la main. Unité absente du helper conservée à la suite dans l'ordre de
  `CLIM_UNITS`, jeton inconnu ignoré, helper vide ou illisible rendant l'ordre à
  `CLIM_UNITS`. Nouvel attribut `priority_order_source`.
- **Simulation** : quatre scénarios ajoutés — ordre appliqué et suivi par
  l'allocation, jetons de formes variées, helper vide ou absent, et
  réordonnancement en cours de route inversant le délestage. 38 scénarios,
  199 assertions.
- **Vérification de la carte** en navigateur : flèches absentes hors mode
  réordonnancement, bornes désactivées en tête et en queue, `input_text.set_value`
  appelé avec l'ordre attendu (145 caractères sur 255), réordonnancement
  optimiste effectif, aucune erreur.
- Fichiers modifiés : `flows-clim.json`, `clim-solaire-card.js`, `hacs-water.js`,
  `tests/clim-flow-sim.js`, `README.md`, `CHANGELOG.md`.

## [v1.19.0] - 2026-07-27

- **Priorité eau chaude asservie à la cible du cumulus.** Le seuil suit
  désormais `reach_for`, la température que le flow cumulus cherche réellement à
  atteindre, au lieu des 60 °C fixes introduits en v1.13.0. Ce seuil fixe
  supposait le ballon capable d'atteindre 60 °C ; réglé plus bas (thermostat
  mécanique, consigne du chauffe-eau), la réservation ne se levait jamais et le
  confort gratuit ne tournait pas. La cible étant relevée d'elle-même à 62 °C
  pendant un cycle anti-légionelle dû, la priorité suit sans réglage.
- **`HOT_WATER_PRIORITY_TEMP` passe à `0` par défaut**, valeur signifiant
  « suivre la cible ». Une valeur strictement positive impose un seuil fixe, à
  ne retenir que s'il est réellement atteignable par le ballon. Nouvel attribut
  `hot_water_priority_follows_target` pour distinguer les deux régimes.
- **Réservation par sécurité étendue** au cas où la cible du cumulus est
  illisible, et non plus seulement la température d'eau.
- **Simulation** : scénario 2 réécrit (réservation sous la cible, levée à la
  cible), scénario 2b ajouté pour le seuil fixe imposé, scénario 3 conservé —
  la cible relevée par la légionelle emporte la priorité sans réglage.
  35 scénarios, 180 assertions.
- Fichiers modifiés : `flows-clim.json`, `tests/clim-flow-sim.js`, `README.md`,
  `CHANGELOG.md`.

## [v1.18.0] - 2026-07-27

- **Correctif : les deux cartes disparues de Home Assistant après la v1.17.0.**
  HACS ne se contente pas de télécharger un fichier, il **déclare aussi une
  ressource Lovelace** construite sur le `filename` de `hacs.json` :
  `/hacsfiles/hacs-water/{filename}?hacstag=…`. Avec `zip_release`,
  `filename` valant `hacs-water.zip`, HACS enregistrait l'archive elle-même
  comme module JavaScript — ressource inutilisable — **et écrasait celle de la
  carte cumulus**, jusque-là fonctionnelle. Les deux cartes devenaient
  introuvables dans le sélecteur.
- **Livraison par fichier unique.** `zip_release` abandonné,
  `filename: hacs-water.js` : les deux cartes sont réunies par
  `tools/build-hacs-bundle.js`, chaque source encapsulée dans une IIFE (elles
  déclarent des constantes de même nom au premier niveau, une concaténation
  brute échouerait). La ressource Lovelace redevient gérée par HACS, sans
  déclaration manuelle, et les deux cartes apparaissent dans le sélecteur.
  Vérifié en navigateur : chargé comme module ES, le fichier enregistre les
  quatre éléments (deux cartes, deux éditeurs) et alimente `window.customCards`,
  sans erreur.
- **Fichier généré versionné**, avec contrôle de fraîcheur en CI
  (`build-hacs-bundle.js --check`) : il ne peut plus diverger de ses sources.
- **`validate-repo.js`** : le contrôle du manifeste vérifie désormais que
  `filename` désigne un `.js` et refuse `zip_release`, la cause exacte de cette
  panne.
- Fichiers ajoutés : `hacs-water.js` (généré), `tools/build-hacs-bundle.js`.
  Fichiers supprimés : `tools/build-hacs-zip.sh`. Fichiers modifiés :
  `hacs.json`, `tools/validate-repo.js`, `.github/workflows/ci.yml`,
  `.github/workflows/release.yml`, `README.md`, `CHANGELOG.md`.

## [v1.17.0] - 2026-07-27

- **Publication de release automatisée** (`.github/workflows/release.yml`).
  Un `git push` de tag `v*` suffit : le workflow rejoue la simulation et les
  contrôles d'intégrité, construit l'archive HACS, crée la release avec les
  notes tirées de la section correspondante du CHANGELOG, y attache l'archive,
  puis **vérifie que l'asset est bien présent** — l'oublier fait échouer
  l'installation HACS sans message clair. Une release publiée à la main
  déclenche le même workflow, qui se contente alors d'attacher l'archive sans
  toucher aux notes rédigées ; `workflow_dispatch` rejoue un tag existant.
  `gh` est utilisé plutôt qu'une action tierce : moins de surface, et aucun
  risque d'écrasement des notes.
- **Contrôles automatiques** (`.github/workflows/ci.yml`) sur chaque push et
  chaque PR : simulation du flow, intégrité du dépôt, construction de l'archive.
  Le dépôt n'avait aucune CI jusqu'ici.
- **`tools/validate-repo.js`** : invariants du dépôt, chacun correspondant à un
  défaut réellement rencontré — manifeste HACS cohérent, intégrité des deux
  graphes Node-RED, **absence de collision d'identifiants entre les deux flows**
  (cause du nœud serveur dupliqué à l'import, v1.14.1), nœuds `climate` sans
  entité en dur, cartes enregistrées et déclarées dans `window.customCards`,
  archive contenant bien toutes les cartes présentes.
- **`tools/changelog-section.sh`** : extraction de la section d'un tag, pour les
  notes de release.
- **`tools/build-hacs-zip.sh`** : le nom de l'archive est désormais lu dans
  `hacs.json` plutôt que recopié, les deux ne pouvant plus diverger.
- Fichiers ajoutés : `.github/workflows/ci.yml`, `.github/workflows/release.yml`,
  `tools/validate-repo.js`, `tools/changelog-section.sh`. Fichiers modifiés :
  `tools/build-hacs-zip.sh`, `README.md`, `CHANGELOG.md`.

## [v1.15.0] - 2026-07-27

- **Nouvelle carte `clim-solaire-card.js`** pour `sensor.clim_automation`, dans
  l'esprit de la carte cumulus : hero à priorités, chemin de décision repliable,
  pastilles, panneau de réglages avec envoi différé, éditeur visuel.
- **Barre de budget de surplus** : empilement eau chaude / clim / libre dont la
  somme vaut le surplus potentiel, avec les **paliers d'unités marqués** dessus
  (ceux atteints en blanc franc). Le nombre d'unités en marche s'explique
  visuellement, sans lire un attribut.
- **Liste des pièces par priorité** : groupe de disjoncteur, température et
  cible de stockage, sens demandé, badge d'état (marche, veille, manuel, pause,
  disjoncteur, temporisation restante), accès à la fiche de l'unité.
- **Aide à la calibration** : la pastille de consommation observée par unité
  passe en orange dès qu'elle s'écarte de plus de 25 % de `CLIM_LOAD_W`, et la
  consommation mesurée signale la part consommée hors automatisation.
- **Avertissements non intrusifs** : un disjoncteur hors tension apparaît en
  rouge dans la légende sans détourner le hero quand l'autre groupe rafraîchit
  normalement.
- **Vérification** : la carte a été rendue dans un navigateur (Chromium) sur les
  sept états produits par la simulation du flow — deux unités en marche, eau
  chaude prioritaire, veille, désactivée, hors saison, disjoncteur coupé, pièce
  en manuel — sans erreur JavaScript, ni `undefined` ni `NaN` dans le rendu.
- **Livraison HACS par archive.** HACS ne télécharge **qu'un seul fichier** par
  dépôt de plugin : son code s'arrête au premier fichier trouvé, quelle que soit
  l'organisation du dépôt (`dist/` compris). Deux cartes ne pouvaient donc pas
  cohabiter. `hacs.json` passe en `zip_release` avec
  `filename: hacs-water.zip` : l'archive attachée à la release est extraite
  dans `/config/www/community/hacs-water/`, et une ressource Lovelace est
  déclarée par carte. L'URL de la carte cumulus reste inchangée.
- **`tools/build-hacs-zip.sh`** : construction de l'archive, avec contrôle de
  syntaxe des deux cartes au passage. L'archive n'est pas versionnée.
- **README** : documentation de la carte et de ses options, procédure
  d'installation et de publication de release corrigée.
- Fichiers ajoutés : `clim-solaire-card.js`, `tools/build-hacs-zip.sh`,
  `.gitignore`. Fichiers modifiés : `hacs.json`, `dashboard-clim-snippet.yaml`,
  `README.md`, `CHANGELOG.md`.

## [v1.14.2] - 2026-07-27

- **Correctif : « validation error » permanent sur `sensor.clim_automation`.**
  Le nœud `ha-sensor` valide chaque message reçu : les valeurs d'attribut
  peuvent être chaîne, nombre, booléen, objet ou tableau, mais **pas `null`**,
  et un seul attribut nul fait échouer le message entier. Le payload en
  contenait systématiquement deux à quatre (`outdoor_temp` sans sonde
  extérieure configurée, `observed_draw_per_unit_w` quand rien ne tourne,
  `shed_blocked_by` hors délestage différé), donc l'entité n'était jamais mise
  à jour. Les clés nulles sont désormais retirées avant émission : côté Home
  Assistant, un attribut absent vaut « inconnu ».
- **Suppression de code mort** : attribut `clim_power_measured` et lecture de
  `CLIM_POWER_SENSOR`, variable remplacée par `CLIM_GROUPS` en v1.14.0 et donc
  toujours nulle.
- **Simulation** : scénario 34, contrôle de l'absence de valeur nulle au premier
  niveau des attributs sur sept situations produisant naturellement des valeurs
  absentes, plus contrôle du type de l'état. 34 scénarios, 175 assertions.
- **README** : section « Débogage », distinction entre erreur de validation de
  l'éditeur (triangle rouge) et statut d'exécution (carré rouge horodaté),
  contrainte des attributs, emplacements des journaux, méthode d'isolation.
- Fichiers modifiés : `flows-clim.json`, `tests/clim-flow-sim.js`, `README.md`,
  `CHANGELOG.md`.

## [v1.14.1] - 2026-07-27

- **Correctif : erreur de validation sur `sensor.clim_automation` à l'import.**
  `flows-clim.json` redéfinissait le nœud serveur Home Assistant avec le même
  identifiant que `flows.json` (`1a7a75b5.c29f2a`). À l'import dans une instance
  où le flow cumulus est déjà déployé, la collision faisait basculer Node-RED en
  copie : renumérotation de tout le flow et création d'un **second nœud serveur
  dépourvu de jeton d'accès**, rendant invalides tous les nœuds le référençant,
  `sensor.clim_automation` compris. Le nœud serveur n'est plus redéfini, il est
  seulement référencé : plus aucun identifiant en collision, l'import se
  raccroche au serveur déjà configuré.
- **README** : section « Import dans Node-RED », prérequis et symptôme décrits.
- Fichiers modifiés : `flows-clim.json`, `README.md`, `CHANGELOG.md`.

## [v1.14.0] - 2026-07-27

- **Disjoncteurs intelligents exploités : mesure réelle au lieu d'estimation.**
  Nouvelle variable `CLIM_GROUPS` (JSON) décrivant les deux disjoncteurs
  communicants (Clim Nord → Salon, Cuisine ; Clim Sud → les trois chambres),
  leur compteur de puissance et leur interrupteur. La consommation récupérable
  du flow provient désormais de la mesure du groupe dès qu'elle est exploitable,
  c'est-à-dire quand toutes les unités en marche du groupe appartiennent au
  flow ; sinon le compteur mêle récupérable et non-récupérable sans permettre de
  les séparer, et l'estimation `CLIM_LOAD_W` reprend la main pour ce groupe.
  Source exposée par `clim_draw_source`.
- **Veille des disjoncteurs déduite du récupérable** (`CLIM_GROUP_STANDBY_W`,
  défaut 5 W) : elle subsiste après extinction des unités, la compter comme
  récupérable gonflait le budget de surplus.
- **Alimentation surveillée.** Disjoncteur ouvert : unités du groupe écartées
  avec la cause exacte (« disjoncteur Clim Nord coupé ») plutôt qu'un
  « injoignable » générique, l'autre groupe continuant normalement. Le flow ne
  commande jamais les disjoncteurs, couper l'alimentation d'un compresseur en
  marche n'étant pas une façon de moduler une charge.
- **Calibration de `CLIM_LOAD_W` outillée.** Relevé sur l'installation : une
  unité en rafraîchissement proche de sa consigne tire ~250 W, contre 800 W
  supposés. Nouvel attribut `observed_draw_per_unit_w` (mesure des groupes,
  veille déduite, divisée par le nombre d'unités en marche) pour reporter la
  valeur réelle dans `CLIM_LOAD_W`. Défaut laissé à 800 W, direction prudente :
  trop bas, une unité de trop démarre, et seul le garde-fou import réseau la
  rattrape.
- **Correctif : l'alerte disjoncteur coupé ne pouvait jamais se déclencher.**
  Sa condition exigeait qu'une pièce du groupe soit en demande, alors qu'un
  disjoncteur ouvert rend les entités injoignables, donc sans besoin
  exprimable. Condition remplacée par le signal réellement utile : du surplus
  reste disponible alors que le groupe est hors tension.
- **Triggers supplémentaires** sur `switch.clim_avant` et `switch.clim_sud`,
  pour une réaction immédiate à une coupure.
- **Sensor** : attributs `clim_draw_recoverable` (ex-`clim_draw_estimated`),
  `clim_draw_source`, `clim_power_total_measured`, `observed_draw_per_unit_w`,
  tableau `groups`, et `group` / `breaker_on` par unité.
- **Simulation** : compteurs de groupe intégrés au bouclage physique (veille de
  5 W comprise), consommation par unité réglable pour simuler la modulation
  inverter. 33 scénarios, 161 assertions.
- **Carte** : inchangée, aucun bump.
- Fichiers modifiés : `flows-clim.json`, `dashboard-clim-snippet.yaml`,
  `tests/clim-flow-sim.js`, `README.md`, `CHANGELOG.md`.

## [v1.13.0] - 2026-07-27

- **Flow climatisation adapté à l'installation réelle : cinq unités Daikin.**
  Auparavant une seule entité `climate.clim` supposée. Désormais liste
  **ordonnée** `CLIM_UNITS` (Salon, Cuisine, Chambre Tom, Chambre Didier,
  Chambre Marie), servie par priorité décroissante et délestée dans l'ordre
  inverse. Température de chaque pièce lue sur l'attribut
  `current_temperature` de l'unité, plus aucune sonde externe requise
  (`CLIM_INDOOR_SENSOR` supprimée).
- **Priorité eau chaude portée à 60 °C.** Réservation du surplus au cumulus
  tant que l'eau n'a pas atteint `HOT_WATER_PRIORITY_TEMP` (défaut **60 °C**,
  température de référence anti-légionelle) et non plus la seule cible de
  confort `reach_for` : ballon pleinement chargé et compteur de jours sans
  60 °C remis à zéro avant tout usage du surplus pour le confort. Seuil relevé
  automatiquement si `reach_for` le dépasse (62 °C en cycle légionelle dû).
  Nouvel attribut `hot_water_priority_temp`.
- **Allocation par paliers.** Un palier = `CLIM_LOAD_W` de surplus disponible,
  ±1 unité par palier confirmé (`CLIM_HYST_MIN`), plafond `CLIM_MAX_UNITS`.
  Montée progressive plutôt que démarrage groupé, hors de portée du surplus
  d'une installation domestique avec cinq unités.
- **Correctif : le délestage inversait la priorité.** Les unités ne démarrant
  pas simultanément, leurs `min-run` n'expirent pas simultanément : le filtrage
  des candidats au délestage pouvait couper le Salon (priorité 1) parce que la
  Chambre Tom (priorité 3), démarrée plus tard, était encore retenue. Désormais
  parcours en ordre strict de priorité, interrompu à la première unité bloquée
  (report signalé par `shed_deferred` / `shed_blocked_by`) plutôt que reporté
  sur une pièce plus prioritaire.
- **Correctif : `available_w > 0` ne garantissait pas l'absence d'import
  réseau.** `available_w` est le surplus disponible toutes unités du flow
  arrêtées : avec 3 unités et 800 W disponibles, 1 600 W étaient tirés du réseau
  sans déclencher le garde-fou. Celui-ci s'appuie désormais sur le compteur
  réseau lui-même (`grid_importing`), avec délestage d'une unité par minute,
  `min-run` ignoré, jusqu'à l'arrêt de l'import. C'est aussi ce qui rend la
  priorité eau chaude effective en cours de cycle.
- **Correctif : cible de délestage non latchée.** Une réduction confirmée mais
  bloquée par un `min-run` relançait l'hystérésis au tick suivant, faisant
  osciller `target_count` sans jamais aboutir. Cible désormais latchée jusqu'à
  application ou retour du budget.
- **Cohabitation manuelle, par unité.** Propriété du pilotage (`owned`) et pause
  de 45 min appliquées unité par unité : la chambre allumée à la main ne bloque
  plus le salon, et son relais n'est jamais coupé. Sa consommation n'est pas
  comptée comme récupérable dans le budget, puisqu'elle ne sera pas rendue. Une
  unité en pause laisse le surplus à une autre pièce en demande.
- **Commandes à cible dynamique.** Les nœuds `climate.*` ne fixent plus aucune
  entité : la cible est portée par `payload.target.entity_id`, une seule liste
  `CLIM_UNITS` à modifier pour changer d'unités.
- **Sensor enrichi** : tableau `units` détaillant chaque pièce (température,
  mode demandé, consigne de stockage, propriété, temporisations restantes), plus
  `target_count`, `tier_candidate`, `fundable_units`, `grid_importing`,
  `shed_deferred`, `shed_blocked_by`, `active_units`. Notification
  supplémentaire pour unité injoignable.
- **Simulation** : bouclage physique du compteur réseau (une unité qui démarre
  réduit l'export, comme sur l'installation), sans quoi chaque palier franchi
  en faisait démarrer un autre sur un surplus fantôme. 28 scénarios,
  134 assertions. Toute la décision vivant dans les nœuds `function`, le
  harnais rejoue le pipeline réel sans arbre reproduit à la main.
- **Carte** : inchangée, aucun bump.
- Fichiers modifiés : `flows-clim.json`, `dashboard-clim-snippet.yaml`,
  `tests/clim-flow-sim.js`, `README.md`, `CHANGELOG.md`.

## [v1.12.0] - 2026-07-27

- **Nouveau flow : climatisation et chauffage gratuits, eau chaude
  prioritaire.** Fichier `flows-clim.json`, onglet Node-RED « Climatisation
  Solaire », indépendant de `flows.json` (aucune modification de ce dernier).
  Pilotage d'une clim réversible sur le seul surplus solaire, avec priorité
  absolue à l'eau chaude sanitaire.
- **Réservation du surplus au cumulus.** Lecture de
  `sensor.cumulus_automation` par le flow clim, sans couplage direct entre les
  deux automatisations. Distinction du cumulus **déjà en chauffe**
  (consommation déjà déduite du surplus mesuré, aucune réservation) et du
  cumulus **en attente avec besoin non couvert** (`CUMULUS_LOAD_W` réservés,
  sinon la clim mangerait le surplus qui doit lui permettre de démarrer).
  Réservation par sécurité en cas de sensor introuvable ou de température
  d'eau illisible. Reliquat exposé en clair : `available_w`.
- **Priorité effective en cours de cycle.** Retour d'un besoin d'eau chaude →
  `available_w` négatif → arrêt de la clim, au besoin en court-circuitant la
  temporisation anti court-cycle (`hard_stop` après 2 min d'import réseau
  franc).
- **Confort borné et stockage du gratuit.** Dépassement volontaire de la cible
  (`CLIM_STORE_BAND`, défaut 1,5 °C) pour stocker l'énergie gratuite dans
  l'inertie du bâtiment, borné par `CLIM_COOL_FLOOR` / `CLIM_HEAT_CEILING`.
  Sens froid/chaud déduit de la température extérieure en mode auto, latché
  pendant un cycle.
- **Cohabitation avec l'usage manuel.** Clim allumée à la main jamais coupée
  par le flow (`clim_owned`), et pause de 45 min sur toute intervention
  manuelle détectée, comme dans le flow cumulus. Protection compresseur
  (20 min de marche minimum, 15 min d'arrêt minimum).
- **Sensor `sensor.clim_automation`** et notifications HA (sonde intérieure HS,
  entité clim injoignable, sensor cumulus introuvable). Cartes d'exemple dans
  `dashboard-clim-snippet.yaml`, en cartes HA natives.
- **Garde-fou unités partielles.** Aucune commande envoyée si l'unité n'expose
  pas le mode demandé (`hvac_modes` sans `cool`/`heat`), attribut
  `mode_supported` et raison explicite plutôt qu'un échec de service en boucle.
- **Simulation** : `tests/clim-flow-sim.js`, exécution des corps réels des
  nœuds `function` sur horloge accélérée et registre d'états HA factice.
  18 scénarios, 76 assertions, `node tests/clim-flow-sim.js`.
- **Carte** : inchangée, aucun bump (le flow clim expose son propre sensor).
- Fichiers ajoutés : `flows-clim.json`, `dashboard-clim-snippet.yaml`,
  `tests/clim-flow-sim.js`. Fichiers modifiés : `README.md`, `CHANGELOG.md`.

## [v1.11.4] - 2026-07-15

- **Style : phrases nominales, sans tiret cadratin.** Reformulation de
  `README.md`, `CHANGELOG.md`, ainsi que des libellés et messages de
  `flows.json` (commentaires de nœuds, notifications, raisons affichées) et
  `cumulus-solaire-card.js` (titres d'état, descriptions des sliders, textes
  de la bande stratégie), ton neutre et factuel. Tirets cadratins remplacés
  par virgule, deux-points ou parenthèses selon le contexte. Aucun changement
  de comportement fonctionnel.
- **Carte** : bump v1.11.4.
- Fichiers modifiés : `README.md`, `CHANGELOG.md`, `flows.json`,
  `cumulus-solaire-card.js`.

## [v1.11.3] - 2026-07-12

- **Anti-injection : suppression du plafond logiciel sur la température.**
  Auparavant, arrêt de `antiInjUseful` dès `reach_for` (cible normale), donc
  absorption du surplus au même niveau que le chauffage habituel, sans
  stockage réel de l'énergie gratuite en trop. Désormais, forçage au-delà de
  `reach_for` en cas de surplus actif (`antiInjActive`) : cumulus en batterie
  thermique gratuite, jusqu'à coupure du circuit par le thermostat mécanique
  du ballon (seul plafond restant).
- Fichiers modifiés : `flows.json`, `README.md`, `CHANGELOG.md`.

## [v1.11.2] - 2026-07-06

- **Anti-légionelle critique : abandon supprimé en cas de thermostat
  probablement coupé.** Auparavant, en cas de détection de `thermostatTripped`
  pendant un cycle critique, désactivation de `legionellaCritical` par le
  flow (aucune action) et simple notification. Désormais, relais forcé ON
  malgré la détection, sans effet au pire en cas de coupure réelle par le
  thermostat mécanique avant 62 °C, mais sans abandon de la tentative.
  `legionellaBlocked` réservé à l'affichage et à la notification
  (« anti-légionelle forcé malgré thermostat coupé »), plus de blocage de
  l'action.
- **Carte** : libellé hero et table des couleurs mis à jour (« Legionella
  forcée (thermostat suspect) » au lieu de « Legionella bloquée »). Bump carte
  v1.11.2.
- **Anti-injection : même correctif.** Suppression de la désactivation de
  `antiInjUseful` sur `thermostatTripped` également, lecture instantanée
  (thermostat mécanique éventuellement en creux de son propre cycle
  d'hystérésis) dont la prise en compte risquait une coupure du relais par
  une priorité inférieure et un manque d'absorption du surplus à la
  fermeture du circuit par le thermostat lui-même. Seul arrêt du forçage
  restant : cible atteinte (`temp >= reach_for`).
- Fichiers modifiés : `flows.json`, `cumulus-solaire-card.js`, `README.md`,
  `CHANGELOG.md`.

## [v1.11.1] - 2026-06-23

- **Correctif : fausse « commande manuelle » à chaque reboot HA.** Au démarrage
  de Home Assistant, passage de `switch.cumulus` par `unavailable`/`unknown`
  (ou absence momentanée du registre d'états). Auparavant, comparaison de cet
  état transitoire à l'état attendu persistant par le flow, avec déclenchement
  d'une fausse intervention manuelle → pause de 45 min. Désormais, états non
  exploitables ignorés par la détection : `switchAvailable` exposé par
  « Lire capteurs », avec repli sur le dernier état connu (plus de coercition
  vers `'off'`) ; détection manuelle et commande du relais conditionnées à un
  état lisible. Nouvel attribut `switch_available`.
- Fichiers modifiés : `flows.json`, `CHANGELOG.md`.

## [v1.11.0] - 2026-06-22

- **Cumulus solaire en amont (préchauffe en série).** Lecture de
  `sensor.temp_cumulus_solaire_temperature` par le flow, avec coupure de
  l'appoint électrique dès fourniture de l'eau à la cible par le ballon
  solaire (`reach_for` + marge, défaut 3 °C, réglable via
  `SOLAR_SUFFICIENT_MARGIN`). Nouvelle priorité « 6. Cumulus solaire couvre ? »
  placée **sous** l'anti-injection et l'anti-légionelle, prioritaires ;
  forçage et chauffe solaire renumérotés 7→9.
- **Carte** : nouvel état hero « Solaire amont », pastille température du ballon
  solaire, étape « Cumulus solaire » dans le chemin de décision, message dédié
  dans la bande stratégie. Nouveaux attributs : `solar_upstream_temp`,
  `solar_upstream_available`, `solar_covers_target`, `solar_sufficient_threshold`,
  `solar_sufficient_margin`. Bump carte v1.11.0.
- **Maintenance** : `flows.json` reformaté en JSON indenté pour des diffs
  lisibles.
- Fichiers modifiés : `flows.json`, `cumulus-solaire-card.js`, `README.md`.

## [v1.9.3] - 2026-06-12

- Maintenance : `chore(release): v1.9.3`, publication de la release v1.9.3.
- Fichiers modifiés: `README.md`, `cumulus-solaire-card.js`.
- Release publique: https://github.com/LightD31/hacs-water/releases/tag/v1.9.3

<!-- Historique des versions précédentes (conserver pour référence) -->

## [v1.9.2]

- Voir les tags Git pour l'historique complet.

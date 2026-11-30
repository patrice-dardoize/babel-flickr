# Babel Flickr (PWA Windows 10/11 & Android)

Application web progressive (**PWA**) d'analyse des statistiques **Flickr** au design **Liquid Glass**, construite sur les mêmes principes que **Babel Hub** : zéro compilation, fonctionnement 100 % côté client, cache hors-ligne (**IndexedDB**) et installable sur **Windows** (Edge / Chrome) et **Android** (Chrome).

- **URL de l'application (GitHub Pages)** : `https://patrice-dardoize.github.io/babel-flickr/`

## Fonctionnalités

- **📊 Vue d'ensemble (Full HD épurée)** : 5 KPIs clés (*Likes reçus, Photos postées, Fans uniques, Commentaires, Engagement*), jauge *Likes « à chaud » (< 48h) vs Archives* et 4 cartes de signaux actionnables.
- **📈 Évolutions** : graphique combinant les likes reçus (*Habitués vs Nouveaux fans*) et la **courbe du nombre de photos postées** sur la période active.
- **★ Classement Fans & Fiche détaillée** : tri (période, historique, commentaires), recherche, albums/tags préférés, ratio *À chaud / Archives*, likes reçus vs donnés et galerie des photos likées.
- **⚡ Rétention & Rafales** : détection des habitués en baisse, des sessions en rafale (*binge-likers* ≥ 5 likes en 30 min) et profils *À chaud vs Archives*.
- **⇄ Top Fans & Réciprocité** : Top 6 Fans sur la période + croisement de tes abonnements (`flickr.contacts.getPublicList`), des photos que tu likes (`flickr.favorites.getPublicList`) et des likes reçus, dont **💔 Sens unique (sans retour)**, **⇄ Fans non suivis**, **🤝 Mutuels actifs** et **🔇 Silencieux**.
- **🖼 Photos & Engagement** : tri par likes, ratio Likes/Vues, photos *aimants à nouveaux fans* et commentaires.
- **🏷 Albums & Tags** et **💬 Commentaires** : performance par album (avec top fans), tags les plus efficaces, top commentateurs et fil des derniers commentaires.
- **📅 Période & Périodes favorites** : bouton direct dans la barre supérieure, périodes rapides, plages personnalisées et favoris enregistrables en 1 clic.
- **⚙ Paramètres complets** :
  - **API Flickr & Synchro** : clé API stockée uniquement sur votre appareil, synchro incrémentale rapide + synchro complète avec reprise automatique.
  - **Apparence & Langue** : Thème (*Automatique* par défaut, Sombre, Clair), Langue (*Automatique* par défaut, Français, English — extensible dans `src/i18n/`), 12 fonds d'écran intégrés (dont Photo du jour Bing) + image perso.
  - **Stockage local** : IndexedDB hors-ligne + sauvegarde/restauration `.json`.
  - **Sécurité & Identité + ⏻ Déconnexion** : biométrie (Windows Hello / Empreinte Android) et code PIN de secours SHA-256.
  - **Version & Appareil** : diagnostic en direct et copie rapide.

## Installation (Windows & Android)

1. Ouvrez `https://patrice-dardoize.github.io/babel-flickr/` dans **Edge / Chrome** (Windows) ou **Chrome** (Android).
2. Cliquez sur **Installer l'appli** dans l'en-tête (ou scannez le QR code Android depuis la fenêtre d'installation).
3. Dans **Paramètres → API Flickr & Synchro**, renseignez votre clé API Flickr et l'URL de votre profil pour lancer la synchronisation.

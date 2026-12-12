# O’Saveurs d’Afrique · refonte indépendante BK ENTREPRISE

Vitrine en sept pages, carte photographiée et planning tablette sous `/admin/` sur la même adresse. Aucun compte ChatGPT requis. Ce dépôt ne pilote pas le site EatBu existant.

## Recette locale
Node.js 24. `npm ci` puis `npm test`. Le lanceur SQLite local `node tools/serve-local.mjs` requiert un `DG_SETUP_CODE` de test aléatoire. Voir `LISEZ-MOI.md`. Ne pas réutiliser les codes de test.

## Déploiement Vercel
1. Importer ce dépôt privé dans un **projet distinct**, sur une équipe Vercel autorisée pour l’usage commercial. Ne pas acheter de domaine ni modifier EatBu.
2. Créer ou désigner une base **libSQL dédiée** au restaurant, jamais une base partagée d’un autre client. Lancer `node tools/migrate-libsql.mjs` en contexte autorisé avec les variables de la base. Les fichiers SQL sont versionnés ; aucune clé, client ou réservation réelle n’est contenu dans le dépôt.
3. Renseigner `OSAVEURS_DATABASE_URL`, `OSAVEURS_DATABASE_TOKEN` et `DG_SETUP_CODE` dans les variables privées du projet. La direction choisit son propre code fort ; le transmettre hors du chat et jamais dans Git.
4. Vérifier `/healthz` : la base doit répondre ; sans base dédiée, les routes restent en 503 au lieu d’afficher de faux créneaux. Vérifier `/admin/` avec les rôles DG et tablette ; la DG initialise les 21 tables (102 places), 11 h–1 h et la durée de service. La DG peut révoquer le code tablette.
5. Après accord de publication de la direction, régler `SITE_ORIGIN` à l’adresse HTTPS finale et `VITRINE_PUBLIC=enabled`. Ne pas activer `PUBLIC_AVAILABILITY` tant que le planning n’est pas utilisé en service. La réservation téléphonique reste la seule confirmation.

Vérifier la validation des photos, des prix et des horaires avant une mise en ligne publique. Le site historique affiche d’autres horaires ; à confirmer avec la direction. Ne pas activer de forfait payant ni d’extension par défaut.

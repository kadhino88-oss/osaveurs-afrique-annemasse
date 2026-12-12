# O’Saveurs d’Afrique — site vitrine et administration

Ce dossier réunit la vitrine du restaurant et le planning à la même adresse, sous `/admin/`. Il ne demande ni compte ChatGPT ni accès au compte de BK ENTREPRISE. Il n’a pas été publié. Le site officiel du restaurant ainsi que l’aperçu privé restent inchangés.

## Ce qui est prêt

- **Site vitrine :** sept pages, carte de 52 références, 17 photos de plats vérifiées et réservation/commande par téléphone. Le site actuel sur DISH reste en service jusqu’à bascule volontaire.

- **Direction :** configuration de la salle, de la durée des services et des horaires ; création et renouvellement du code de la tablette. La rotation ferme les anciennes sessions de la tablette.
- **Équipe :** saisie, déplacement et annulation des réservations téléphoniques. Pas d’accès aux réglages de la salle ou aux codes.
- **Paramètres prévus :** 4 tables de 2, 8 de 4, 5 de 6, 4 de 8. 102 places, de 11 h à 1 h le lendemain. Groupes de plus de 8 et événements sur demande. Durée par défaut 90 min, modifiable par la direction.
- **Tablette :** une fois ouvert en HTTPS, le planning peut s’ajouter à l’écran d’accueil d’un iPad ou d’une tablette Android. L’équipe et la direction consultent la même base. En cas de coupure, aucun rendez-vous n’est annoncé comme enregistré.
- **Confidentialité :** pas de nom ou de téléphone de client dans cette version. Les disponibilités restent privées par défaut. Aucune invitation ni aucun SMS automatique.

## Essai sans compte, sur un ordinateur

Node.js 22.13 ou plus récent suffit. Depuis le dossier extrait :

1. Exécuter `npm test` pour les tests HTTP avec SQLite en mémoire.
2. Générer un **code de test local** aléatoire et le transmettre uniquement au processus local :

   macOS / Linux :

   ```sh
   export DG_SETUP_CODE="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")"
   printf 'Code de cette recette locale : %s\n' "$DG_SETUP_CODE"
   node tools/serve-local.mjs
   ```

   Windows PowerShell :

   ```powershell
   $env:DG_SETUP_CODE = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"
   Write-Host "Code de cette recette locale : $env:DG_SETUP_CODE"
   node tools/serve-local.mjs
   ```

3. Ouvrir `http://127.0.0.1:8787/admin/`, choisir Direction générale et saisir ce code. Cliquer **Appliquer la configuration du restaurant**, puis **Générer un code tablette**. Une fois connecté, la vitrine se consulte à la racine du même serveur. Essayer la tablette dans un profil de navigateur isolé. Cette recette est limitée à cet ordinateur ; ce n’est pas une URL pour le restaurant.

La base SQLite de recette est dans `data/planning.sqlite`. Ne pas l’envoyer au restaurant ni la réutiliser comme base réelle. Ne pas utiliser le code de recette en ligne.

## Activer au restaurant sans abonnement

La direction déploie avec **son** hébergement, pas avec le compte de Christ. Option prévue : Cloudflare Workers Free et D1 Free, avec leurs quotas. Pas d’option payante, de domaine acheté ni de frais SMS dans ce dossier. Si l’hébergeur propose un passage au payant, rester en plan gratuit ; des quotas dépassés peuvent rendre le service temporairement indisponible.

Pour le technicien de la direction :

1. Depuis le compte Cloudflare de la direction, créer une base D1 vide, puis copier `wrangler.example.jsonc` en `wrangler.jsonc` et remplacer uniquement l’identifiant de base (ne pas commiter de clé).
2. Vérifier que la base est bien la nouvelle base, appliquer `npx wrangler d1 migrations apply osaveurs-planning --remote`. Enregistrer un nouveau secret aléatoire `DG_SETUP_CODE` (32 octets encodés en base64url) via `npx wrangler secret put DG_SETUP_CODE`. Ne pas inscrire ce secret dans un fichier ni le communiquer par chat.
3. Déployer avec `npx wrangler deploy`, utiliser l’URL HTTPS fournie, puis refaire la recette sur `/admin/`. La direction applique la salle et remet le code à l’équipe sur place. Tant que `VITRINE_PUBLIC` est absent, même la vitrine est réservée aux sessions autorisées et son indexation est bloquée.
4. Avant ouverture publique, obtenir de la direction la validation des photos et des horaires. Le site historique affiche actuellement des horaires différents de ceux retenus pour le planning ; la vitrine conseille d’appeler pour les confirmer. Valider l’adresse de publication, les mentions et la carte.
5. Régler `SITE_ORIGIN` sur l’origine HTTPS finale (sans chemin), puis `VITRINE_PUBLIC=enabled`. La façade devient indexable, avec un sitemap à sept pages ; la connexion reste obligatoire pour `/admin/`. Ne renseigner `PUBLIC_AVAILABILITY=enabled` qu’après accord de la direction et une fois le planning utilisé en service. Aucun basculement DNS ou changement sur DISH sans autorisation.
6. Sur iPad, ouvrir l’URL de `/admin/` dans Safari → Partager → Sur l’écran d’accueil. Sur Android : ouvrir l’URL dans Chrome → Installer ou Ajouter à l’écran d’accueil.

Références officielles : [Workers Free](https://developers.cloudflare.com/workers/platform/pricing/), [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/), [configuration des assets](https://developers.cloudflare.com/workers/static-assets/binding/).

Le parcours a été vérifié en HTTP sur Node.js avec SQLite ; le déploiement Cloudflare, le feu vert de publication et l’installation sur la tablette physique restent à faire et à vérifier depuis le compte de la direction. DISH Website ne permet pas d’intégrer ce module personnalisé sur son adresse EatBu actuelle ; voir [l’aide DISH Website](https://support.dish.co/en_GB/faqs-dish-website).

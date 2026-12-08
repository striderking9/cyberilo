# Cyberilo — e-mail et application d’authentification

## Ce que contient cette version

La connexion Google actuelle est conservée, avec le même projet Firebase et les mêmes identifiants de compte. Un nouveau parcours permet d’utiliser une adresse professionnelle ou personnelle, sans compte Google : mot de passe puis code reçu par e-mail ou généré dans une application TOTP préalablement associée.

À l’inscription, le code e-mail vérifie la propriété de l’adresse. Après cette première connexion : **Mon profil → Mes codes de connexion → Activer une application**. L’utilisateur scanne le QR code (ou saisit la clé) dans Microsoft Authenticator, Google Authenticator ou une autre application TOTP, puis saisit un code pour confirmer. Aux connexions suivantes, il choisit e-mail ou application. Le code d’application se génère sur l’appareil ; aucun message ne lui est envoyé. L’e-mail reste utilisable si le téléphone est perdu. Le retrait d’une application nécessite une connexion récente et un code de cette application ; si elle est inaccessible, une intervention de support après vérification de l’identité est nécessaire.

Il s’agit d’une vérification en deux étapes propre à Cyberilo pour les comptes avec mot de passe. Ce n’est pas l’API MFA native de Firebase Identity Platform. Le code e-mail offre une protection dépendante de la sécurité de la messagerie ; l’application TOTP est préférable pour éviter cette dépendance, mais l’alternative e-mail reste ouverte conformément au choix produit. Le parcours Google ne reçoit pas de nouvelle étape Cyberilo : sa double authentification se gère chez Google.

## État de livraison

Le code et les tests sont fournis, mais **les nouvelles méthodes sont désactivées par défaut** (`emailAuth.enabled: false`). Aucune fonction n’a été déployée, aucune adresse de test réelle n’a reçu d’e-mail et aucune facturation n’a été activée. Publier le dossier `public/` seul ne suffit pas. Ne passer à `true` qu’après les étapes ci-dessous et une recette réelle.

## 1. Préparer le projet existant

Dans Firebase, conserver **cyber-reflexe-452a9**. Ne pas créer un autre projet et ne pas changer son identifiant pour le renommer.

- Authentication → Sign-in method : conserver Google et activer **Email/Password**. Le lien de connexion sans mot de passe n’est pas utilisé par cette version.
- Authentication → Settings : activer la protection contre l’énumération des e-mails. Configurer la politique de mot de passe en mode obligatoire : au moins 12 caractères (128 au maximum pour les nouveaux mots de passe du site).
- Dans les modèles d’e-mails Firebase, personnaliser le nom Cyberilo et le modèle de réinitialisation du mot de passe. Les codes OTP sont envoyés séparément via SMTP.
- Vérifier les domaines autorisés, notamment `striderking9.github.io` et le futur domaine personnalisé. Pour tester localement, ajouter `localhost` si nécessaire.
- Le déploiement de Cloud Functions nécessite le forfait **Blaze** avec facturation. Le serveur SMTP peut aussi être payant. Vérifier les tarifs et définir des alertes budgétaires dans le projet. Cette livraison ne souscrit aucun forfait.

## 2. Préparer App Check

Créer une clé de site web **reCAPTCHA Enterprise**, déclarer le domaine du site, puis enregistrer l’application web Firebase dans **App Check** avec cette clé. Copier seulement la clé de site publique dans `public/config.js` :

```js
emailAuth: {
  enabled: false,
  region: 'europe-west1',
  appCheckSiteKey: 'VOTRE_CLE_DE_SITE_PUBLIQUE'
}
```

Les fonctions exigent un jeton App Check valide. Ne pas désactiver `enforceAppCheck` pour résoudre une erreur de configuration. En développement, utiliser le fournisseur de débogage documenté par Firebase sur une installation locale distincte ; ne jamais publier un jeton de débogage. Ne pas activer l’enforcement Firestore avant d’avoir vérifié tous les clients existants : cette version l’exige pour les nouvelles fonctions, pas pour les lectures Firestore de Google existantes.

## 3. Configurer l’envoi des codes

Prévoir un serveur SMTP de confiance avec une adresse d’expédition autorisée (exemple : `Cyberilo <connexion@votre-domaine>`). Appliquer les paramètres SPF/DKIM/DMARC proposés par votre fournisseur pour la délivrabilité. Utiliser le port 465 (TLS implicite) ou 587 (STARTTLS obligatoire), avec un identifiant et un mot de passe applicatif SMTP. Aucun secret SMTP ne va dans `public/`, GitHub, `config.js` ou un formulaire d’administration des cours.

Depuis la racine du projet, avec Node.js **22** et Firebase CLI installé depuis npm :

```bash
firebase login
firebase use cyber-reflexe-452a9
npm --prefix functions ci
firebase functions:secrets:set AUTH_SECRET
firebase functions:secrets:set SMTP_USER
firebase functions:secrets:set SMTP_PASSWORD
```

Pour `AUTH_SECRET`, générer une fois une clé aléatoire de 32 octets encodée en base64 avec un gestionnaire de secrets ou, localement :

```bash
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"
```

Saisir sa valeur uniquement dans l’invite du gestionnaire de secrets. Conserver une sauvegarde sûre : **changer cette clé rend les applications déjà associées illisibles**, ainsi que les challenges en cours. Prévoir une migration de chiffrement avant toute rotation. Ne jamais exposer cette clé dans les logs, captures, ZIP ou dépôt.

Au premier déploiement, Firebase demandera les paramètres non secrets suivants (ils seront enregistrés dans un fichier `.env.<projet>` ignoré par Git) :

| Paramètre | Valeur |
| --- | --- |
| `AUTH_API_KEY` | La même clé API Firebase publique que dans `public/config.js` |
| `SMTP_HOST` | Hôte fourni par votre service SMTP |
| `SMTP_PORT` | `465` ou `587` |
| `SMTP_FROM` | Expéditeur validé par ce fournisseur |

Le serveur utilise `AUTH_API_KEY` pour vérifier les mots de passe auprès de Firebase. Si cette clé est restreinte aux référents HTTP du navigateur, elle ne fonctionnera pas depuis Cloud Functions : prévoir une clé du **même projet**, réservée à Identity Toolkit avec des restrictions compatibles avec le serveur. Ne pas enlever les restrictions de la clé web pour contourner ce problème. Les mots de passe et jetons natifs obtenus pendant cette vérification ne sont pas enregistrés ni renvoyés au navigateur.

## 4. Déployer les règles et le serveur

```bash
firebase deploy --only firestore:rules,functions:cyberilo-auth
```

La configuration `firebase.json` inclut désormais le dossier `functions/`, en plus des règles. Ce déploiement ne remplace pas GitHub Pages. Les nouvelles règles acceptent les sessions Google existantes et les sessions personnalisées signées par le serveur après vérification du code. Elles **refusent les sessions Firebase par mot de passe seul**, même si une personne appelle directement l’API Firebase sans le site. Publier ces règles avant d’ouvrir l’inscription par e-mail.

Les collections `authChallenges`, `authCurrent`, `authRateLimits`, `authFactors` et `authPendingFactors` sont réservées au serveur. Aucun utilisateur, ni administrateur de contenus, n’y obtient un accès direct par les règles. Ne pas ajouter de règle publique pour corriger un échec de connexion.

Le SDK Admin utilise l’identité du service Cloud Functions. Si la création des jetons échoue avec `signBlob`/permission denied, activer l’API IAM Service Account Credentials et attribuer au **compte de service exécutant ces fonctions**, sur son propre compte signataire, le rôle Service Account Token Creator requis par la documentation Firebase. Ne pas attribuer ce rôle aux utilisateurs du site et ne pas embarquer de fichier JSON de compte de service.

Configurer ensuite une politique TTL Firestore sur le champ `expireAt` pour ces groupes de collections : `authChallenges`, `authCurrent`, `authRateLimits`, `authPendingFactors`. La suppression TTL n’est pas immédiate ; les contrôles d’expiration sont toujours exécutés côté serveur, indépendamment de la purge. `authFactors` n’a pas de TTL : il conserve le secret TOTP chiffré tant que le facteur reste activé. Les clés expirées d’anciens comptes sont inaccessibles ; traiter aussi leur purge dans la procédure de suppression des données.

## 5. Recette avant ouverture

Utiliser des comptes dédiés à la recette et une boîte que vous contrôlez :

1. Vérifier que la connexion Google retrouve exactement la progression et les feedbacks précédents.
2. Créer un compte avec une adresse non Google, recevoir le code et terminer l’inscription ; vérifier qu’aucune donnée privée n’est accessible avant le code.
3. Se déconnecter, se connecter par e-mail et mot de passe, puis avec le code reçu. Tester un mauvais code, un code expiré et le renvoi après une minute.
4. Depuis Mon profil après une connexion récente (moins de cinq minutes), associer une application et confirmer son code. Ne pas diffuser le QR code ni la clé d’association.
5. Se déconnecter puis choisir Application d’authentification ; tester un code correct et un ancien code. Garder l’horloge du téléphone réglée automatiquement.
6. Se reconnecter par e-mail pour vérifier l’alternative si le téléphone est inaccessible.
7. Tester « Mot de passe oublié », puis une nouvelle connexion avec code. Un changement de mot de passe invalide les challenges déjà commencés.
8. Vérifier la progression sur ordinateur et téléphone avec le même compte, le changement de compte, la déconnexion, le feedback post-bilan et l’accès admin réservé.
9. Tester le retrait de l’application avec un code valide et une connexion récente. Le retrait ne doit jamais fonctionner en modifiant seulement le stockage local.
10. Vérifier la suppression d’un compte e-mail de recette et de sa clé TOTP. Les données de formation et les feedbacks nécessitent toujours la procédure d’effacement décrite dans la notice ; ils ne sont pas supprimés automatiquement.

Une fois le serveur, les règles, App Check et la messagerie validés, passer `emailAuth.enabled` à `true`, puis publier `public/` via GitHub Pages. Pour une première recette navigateur sans rendre l’option publique, tester cette activation sur une copie locale autorisée dans App Check.

## Limites et exploitation

- 6 chiffres, durée de validité de 10 minutes au plus pour l’e-mail, 5 erreurs maximum par challenge, 3 envois maximum avec un délai d’une minute ; un renvoi ne prolonge pas la durée de validité. Un nouveau début de connexion remplace le précédent pour ce compte.
- Le code TOTP change toutes les 30 secondes ; une tolérance d’une période de part et d’autre permet un petit écart d’horloge. Un même pas de temps accepté n’est pas réutilisable pour une autre connexion.
- Les demandes et vérifications sont limitées côté serveur par empreintes d’e-mail et/ou d’IP ; les limites peuvent être partagées par plusieurs personnes sur un même réseau.
- Le QR code est produit sur le serveur, sans service d’image tiers. La clé est chiffrée avec AES-256-GCM et liée à l’identifiant du compte. Les codes e-mail sont stockés sous forme de HMAC avec une clé serveur.
- Le code est demandé lors d’une **nouvelle connexion**, pas lors de chaque navigation ou rafraîchissement du jeton Firebase. Une session persistante reste ouverte jusqu’à la déconnexion ou sa révocation. Sur un appareil partagé, il faut se déconnecter.
- Ne pas créer un deuxième compte pour une adresse déjà utilisée avec Google. Cette version ne fusionne pas automatiquement les comptes et n’ajoute pas de mot de passe à un compte Google existant : cela évite de déplacer la progression sans preuve d’identité.
- Un administrateur de contenus ne peut pas désactiver un facteur depuis le tableau de bord. Toute récupération administrative nécessite une procédure de vérification d’identité et la révocation des sessions concernées.

## Vérifications incluses

Depuis la racine :

```bash
node scripts/check.cjs
node scripts/test-progress-sync.cjs
node scripts/test-experience.cjs
node scripts/test-platform.cjs
node scripts/test-audio.cjs
npm --prefix functions test
```

Pour tester les règles et les jetons dans les émulateurs Firebase locaux (Java 21 requis, aucun accès au projet de production) :

```bash
./functions/node_modules/.bin/firebase emulators:exec --only firestore,auth --project demo-cyberilo --config firebase.test.json "npm --prefix functions run test:integration"
```

Les tests d’intégration vérifient l’accès Google et e-mail/TOTP, le refus du mot de passe seul, l’isolement des comptes et des secrets, ainsi que la conservation de la preuve de vérification lors du renouvellement du jeton. Ils sont aussi exécutés par le workflow GitHub Pages.

Les tests unitaires du serveur simulent Firestore et l’expéditeur SMTP. Ils contrôlent la consommation unique des codes, les expirations, les erreurs et limites, le remplacement des challenges, l’association TOTP, le chiffrement lié au compte, l’anti-rejeu TOTP et les permissions de session. Ils ne prouvent ni la délivrabilité réelle d’un e-mail ni une configuration IAM/App Check de production.

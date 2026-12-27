# Cyberilo — Notifications V1.4 / V1.5

## Fonctionnement
Le centre des notifications, disponible aux comptes Google connectés, affiche les publications récentes du registre public. Les catégories, la langue des courriels, l'accord explicite et les lectures sont privés, synchronisés dans Firestore. Par défaut les catégories sont activées, les courriels sont désactivés. Aucun historique n'est envoyé rétroactivement. Le registre commence sans événement : les contenus déjà publiés sont dans la liste de référence.

## Publication
Dans le même commit qu'un nouvel article ou une formation, ajouter une entrée dans `public/notifications.json` (ne pas ajouter à baseline). Exemple fictif, à ne pas publier tel quel :
```json
{
  "id": "article-veille-2027-w01",
  "kind": "article",
  "path": "insights/veille-2027-w01/",
  "publishedAt": "2027-01-03T18:00:00Z",
  "title": {"fr": "Titre français", "en": "English title"}
}
```
Pour une formation : kind course, id course-<identifiant>, path #/formation/<identifiant>. Pour une alerte : kind security, id security-<identifiant>, path #/aide. La date UTC ne doit pas être future. Ne jamais réutiliser un ID pour une nouvelle publication. Une correction d'un contenu existant ne crée pas de notification. Le contrôle CI vérifie la correspondance entre le registre, les répertoires Insights et le catalogue de formations publié. Toute publication manquante bloque le déploiement. Une suppression de contenu doit aussi retirer son entrée (et faire l'objet d'une revue). Les changements éditoriaux effectués dans l'atelier Firestore, qui ne créent pas une nouvelle formation Git, ne déclenchent pas actuellement de notification.

## Firebase — action administrateur requise
Les règles existantes sont conservées. Les nouveaux chemins sont notificationPreferences/{uid}, notificationReads/{uid} et notificationDeliveries/{id}. Déployer les règles du dépôt après revue, via Firebase Console ou `firebase deploy --only firestore:rules --project <projet>`. Ne pas modifier l'authentification, ni activer Blaze. Avant cela, la liste des publications reste visible mais la synchronisation n'est pas disponible. Tester avec deux comptes distincts et en navigation privée ; vérifier l'impossibilité de lire/écrire les préférences d'un autre utilisateur. La suppression de compte existante ne supprime pas automatiquement ces nouvelles données : supprimer les documents de préférences et lectures lors d'une demande de suppression des données. Le moteur e-mail ignore les comptes supprimés ou désactivés.

## E-mails — mode validation, aucun envoi
Le job notifications est dépendant du succès du job deploy. Sur main il exécute uniquement le mode dry-run, sans contacter Firebase ni un transport SMTP. Les deux versions linguistiques sont vérifiées. Il n'est pas possible de déclencher un envoi réel par une variable seule dans cette version du workflow.

Après validation explicite :
1. Choisir un service SMTP et contrôler ses quotas et conditions, vérifier l'adresse expéditrice @cyberilo.com et les enregistrements DNS SPF/DKIM/DMARC. Ne jamais mettre de secrets dans public/ ou Git.
2. Préparer un accès serveur Firebase dédié à Auth en lecture et aux chemins Firestore nécessaires ; privilégier des identifiants de courte durée si possible, sinon stocker le JSON dans un secret GitHub et organiser sa rotation.
3. Ajouter les variables CYBERILO_EMAIL_START_AT (date UTC d'activation), CYBERILO_SMTP_PORT (465 ou 587), CYBERILO_EMAIL_FROM ; secrets CYBERILO_FIREBASE_ADMIN_JSON, CYBERILO_SMTP_HOST, CYBERILO_SMTP_USER, CYBERILO_SMTP_PASSWORD.
4. Effectuer une validation en environnement de test isolé avec adresses fictives/boîte de test. Prévoir un mécanisme de désabonnement sans connexion si exigé par le fournisseur ou la réglementation applicable, puis confirmer l'identité de l'expéditeur.
5. Seulement après approbation, modifier le workflow : npm ci --prefix functions --omit=dev, et passer les variables/secrets au script scripts/send-notifications.cjs avec CYBERILO_SEND_EMAILS=approved. Ne pas déployer cette variante avant validation.
6. Une demande de retrait du consentement est effective dès sauvegarde. Le moteur vérifie le consentement, la catégorie, l'adresse vérifiée et le compte Google actif avant envoi. Les publications antérieures au consentement ou à la date d'activation ne sont pas envoyées. Chaque paire compte/publication a une clé unique dans le journal, créée transactionnellement avant l'envoi. En cas de résultat incertain, pas de relance automatique : contrôler les journaux chez le fournisseur avant toute reprise. Limite de 100 tentatives par exécution et fenêtre de sept jours ; pour un volume supérieur, prévoir une file de diffusion et un mécanisme de reprise validés avant activation. Aucun destinataire ni secret n'est affiché dans les logs.

## Tests
`node scripts/check.cjs`
`node scripts/check-notifications.cjs`
`node --test scripts/test-notifications.cjs`
`node scripts/send-notifications.cjs` (dry-run si aucune approbation explicite)
Les tests ne contactent pas le fournisseur e-mail. Le test en navigateur, sur Firestore Emulator et la validation du transport sont requis avant mise en service des e-mails.

Avec l'émulateur Firestore (port 8089), depuis la racine : `node functions/test/notifications.rules.cjs`.

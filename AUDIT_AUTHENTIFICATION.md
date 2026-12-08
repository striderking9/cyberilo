# Vérification de l’authentification — 25 novembre 2026

- Ajout des parcours e-mail/mot de passe puis code e-mail ou TOTP, en français et anglais.
- Association TOTP dans Mon profil par QR code ou clé, confirmation avant activation et retrait protégé.
- Aucun changement d’identifiant du projet Firebase, de clé publique, d’authDomain, de chemins de progression ou de feedback.
- Accès privé Firestore réservé à Google ou à une session personnalisée émise après validation du code. Mot de passe seul refusé.
- Tests existants : JavaScript, contenus, progression, comptes, feedback, catalogue et audio réussis.
- 9 tests unitaires serveur réussis, notamment sous Node.js 22 : expiration, erreurs, limites, renvoi, consommation unique concurrente, invalidation de challenge, chiffrement lié au compte, association et anti-rejeu TOTP.
- Émulateurs Auth/Firestore : règles compilées ; accès Google et e-mail/TOTP autorisés ; accès par mot de passe seul refusé ; isolation entre comptes ; secrets inaccessibles au client ; preuve de code conservée au renouvellement du jeton.
- Vérification navigateur : formulaires d’inscription et connexion, erreurs et succès simulés par e-mail, sélection TOTP et confirmation d’association simulées, traduction anglaise, mode sombre et largeur mobile de 390 px. Les écrans simulés ne figurent pas dans cette archive.
- Audit npm des dépendances de production : aucune vulnérabilité signalée lors de la vérification.

## À faire sur votre installation

Les nouvelles méthodes restent désactivées par défaut. Le serveur, les règles, App Check et le prestataire SMTP doivent être configurés et testés avant activation. Lire AUTHENTIFICATION.md.

Aucun e-mail réel n’a été envoyé ; la délivrabilité, les permissions IAM et la configuration de production ne sont pas validées par les tests locaux. Aucune nouvelle fonction n’a été publiée et la facturation n’a pas été modifiée.

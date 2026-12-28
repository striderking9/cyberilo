# Cyberilo — Google Analytics 4

Flux Web : 16270668346 · ID de mesure : G-YL6SKHLN2Q.
Implémentation sans abonnement supplémentaire et sans modification de Firebase Auth/Firestore.

- Google Analytics se charge uniquement sur Insights après consentement explicite (mode de consentement de base). Le refus ou retrait désactive la collecte. La préférence est enregistrée dans le navigateur et modifiable via le pied de page Insights ou la notice de confidentialité.
- Les pages publiques Insights et éditions hebdomadaires sont couvertes ; paramètres UTM autorisés, URL et référent nettoyés. Aucun événement d'inscription/formation ou identifiant Firebase n'est envoyé. L'espace SPA principal, y compris les comptes, est volontairement exclu à ce stade (TRACK_SPA=false).
- Le filtre d'URL n'autorise que les campagnes Cyberilo prévues ; les visiteurs portant des paramètres inconnus ne sont pas mesurés.
- L'activation n'exige aucune modification du projet Firebase ni aucun envoi d'e-mail.
- Pour éviter les événements automatiques et doublons, dans Analytics → Administration → Flux de données → Cyberilo → Mesure améliorée, désactiver la mesure améliorée, notamment changements d'historique, interactions formulaires et recherche. Ne pas activer Google Signals ou les fonctions publicitaires. Une fois l'état de ces paramètres confirmé, valider techniquement les routes publiques SPA avant d'étendre le suivi.
- Contrôle réel : ouvrir un lien UTM de Cyberilo dans un navigateur ordinaire, accepter la mesure, puis vérifier la présence de page_view dans Rapports → Temps réel (et Acquisition de trafic après traitement). Refuser ou retirer le consentement et contrôler que les nouvelles visites ne sont pas mesurées.
- Les nouvelles éditions doivent conserver analytics.js et analytics.css (le contrôle CI vérifie ces inclusions). Ne pas ajouter de balise Google directe dans les articles, car elle contournerait le consentement.

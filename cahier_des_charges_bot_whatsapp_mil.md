# Cahier des charges — Bot WhatsApp de détection de désinformation
### UNESCO Youth Hackathon 2026 — "Play Your Part"

---

## 1. Contexte et objectifs

**Problème adressé** : la désinformation circule majoritairement via des chaînes de transfert privées (WhatsApp/Telegram), un canal pour lequel il n'existe quasiment aucun outil d'éducation aux médias adapté.

**Objectif du projet** : permettre à un utilisateur de vérifier en quelques secondes la fiabilité d'un message reçu, tout en le formant progressivement à reconnaître lui-même les techniques de manipulation — sans jamais le faire se sentir jugé.

**Piste UNESCO ciblée** : IA et éducation aux médias (MIL), avec un pont vers Impact communautaire.

**Deadline** : 16 août 2026 (soumission via Tally).

---

## 2. Périmètre du projet

| | MVP (à livrer pour le 16 août) | Vision V2 (roadmap, à présenter mais pas à coder) |
|---|---|---|
| Mode | Transfert manuel d'un message au bot | Surveillance passive d'un groupe consenti |
| Analyse | Texte uniquement | Texte + image (OCR) + audio (transcription) |
| Langue | Français (+ 1 langue locale si le temps le permet) | Multilingue complet |
| Base de hoax | 15-20 exemples collectés manuellement | Base collaborative alimentée par les utilisateurs |

**Décision volontaire** : ne pas coder le mode "surveillance continue" pour la démo — trop de risques techniques en 6 jours (voir section 9). Il devient un argument de vision dans le pitch, pas une fonctionnalité démontrée en direct.

---

## 3. Fonctionnalités détaillées du MVP

1. L'utilisateur transfère un message suspect au numéro du bot
2. Le bot accuse réception immédiatement ("Analyse en cours...")
3. En moins de 15 secondes, il renvoie :
   - Un score de fiabilité (ex : 🟢🟡🔴)
   - 1-2 techniques de manipulation détectées, nommées simplement
   - Une micro-leçon d'une phrase, réutilisable par l'utilisateur
4. Option "en savoir plus" : réponse en 1 message plus détaillée si l'utilisateur répond "?"

---

## 4. Architecture technique

```
Utilisateur WhatsApp
        │
        ▼
Interface WhatsApp (Twilio Sandbox recommandé — voir section 5)
        │
        ▼
Backend (webhook léger — Node.js/Python)
        │
        ├──► Base de hoax locaux (recherche rapide par mots-clés)
        │
        └──► Appel LLM (prompt structuré : score + techniques + micro-leçon)
        │
        ▼
Réponse formatée renvoyée à l'utilisateur
```

Stockage minimal : ne conservez que le score et un identifiant anonymisé, pas le contenu complet du message — bon point à mentionner dans le pitch (confidentialité par design).

---

## 5. Options techniques et arbitrages

### 5.1 Interface WhatsApp

| Option | Avantages | Inconvénients | Recommandation |
|---|---|---|---|
| **Twilio WhatsApp Sandbox** | Gratuit, actif en 10 min, fiable pour une démo live | Les jurés doivent d'abord envoyer "join xxx-xxx" au numéro sandbox | ✅ Recommandé pour la démo |
| **WhatsApp Cloud API officielle** | Propre, professionnel, gère aussi les groupes désormais | Nécessite un compte Business vérifié — délai d'approbation souvent > 6 jours | ⚠️ Trop risqué vu le délai |
| **Lib non-officielle (Baileys, whatsapp-web.js)** | Très flexible, peut rejoindre des groupes existants | Viole les CGU WhatsApp, numéro test uniquement | ⚠️ Seulement pour illustrer la vision V2 |
| **Interface web imitant WhatsApp** | Filet de sécurité si le sandbox plante en live | Moins impressionnant qu'une vraie démo WhatsApp | Prévoir en backup |

### 5.2 Moteur d'analyse (LLM)

| Option | Coût approximatif | Remarque |
|---|---|---|
| Claude API (Haiku ou Sonnet) | Quelques centimes pour toute la démo | Bon rapport qualité/prix, bonne compréhension du français |
| OpenAI GPT | Similaire | Alternative équivalente |
| Modèle open-source auto-hébergé | Gratuit mais lourd à mettre en place | Déconseillé vu le délai |

### 5.3 Hébergement backend

| Option | Coût | Remarque |
|---|---|---|
| Render / Railway (free tier) | 0 € | Suffisant pour une démo, peut se mettre en veille (prévoir un ping avant la démo) |
| Vercel (fonctions serverless) | 0 € | Bon si backend en Node.js |
| VPS payant | ~5 €/mois | Inutile pour un hackathon |

### 5.4 Base de hoax locaux

| Option | Remarque |
|---|---|
| Fichier JSON simple | Suffisant et rapide à mettre en place |
| Google Sheet + API | Pratique si plusieurs membres de l'équipe alimentent la base en parallèle |
| Base de données (Postgres, Airtable) | Sur-ingénierie pour un hackathon — à éviter |

---

## 6. Coûts prévisionnels

| Poste | Coût estimé | Gratuit possible ? |
|---|---|---|
| Twilio Sandbox WhatsApp | 0 € | ✅ Oui |
| Appels API LLM (tests + démo) | 2-10 € | Crédit gratuit souvent disponible à l'inscription |
| Hébergement backend | 0 € | ✅ Oui (free tier) |
| Nom de domaine (si besoin) | 0 € | Pas nécessaire pour un hackathon |
| Outils de design (pitch, visuels) | 0 € | Canva gratuit suffit |
| **Total réaliste** | **0 à 15 €** | Le projet est faisable à coût quasi nul |

---

## 7. Roadmap — 6 jours avant la deadline (10 → 16 août)

| Jour | Objectif |
|---|---|
| **J1 (10 août)** | Équipe formée, rôles définis, compte Twilio Sandbox créé, collecte des 15-20 exemples de hoax locaux commence |
| **J2 (11 août)** | Backend minimal opérationnel : webhook qui reçoit un message et répond en dur ("bonjour") |
| **J3 (12 août)** | Intégration du LLM avec prompt structuré, premiers tests sur les hoax collectés |
| **J4 (13 août)** | Tests réels avec 10-20 personnes externes à l'équipe, ajustement du prompt selon les retours |
| **J5 (14 août)** | Script de pitch (90 sec), enregistrement de la démo vidéo en filet de sécurité |
| **J6 (15 août)** | Finalisation du dossier de soumission, relecture, test de la démo en conditions réelles (autre connexion internet) |
| **16 août** | Soumission avant la deadline — ne pas attendre la dernière heure |

---

## 8. Répartition des rôles suggérée (équipe de 2-6)

- **1-2 personnes** : backend + intégration LLM
- **1 personne** : collecte des hoax locaux + rédaction des micro-leçons (rôle clé, souvent sous-estimé)
- **1 personne** : tests utilisateurs + retours qualitatifs (les fameux "23 personnes testées")
- **1 personne** : pitch, storytelling, visuels de soumission

---

## 9. Difficultés à anticiper

| Risque | Impact | Mitigation |
|---|---|---|
| Sandbox Twilio limité aux numéros ayant rejoint manuellement | Un juré doit envoyer un message avant de tester | Préparer une vidéo de démo en backup, donner l'instruction très clairement à l'oral |
| Latence de l'API LLM lors de la démo live | Silence gênant pendant la présentation | Toujours avoir une démo vidéo pré-enregistrée en filet de sécurité |
| Faux positifs/négatifs sur des messages ambigus | Perte de crédibilité si testé en direct par un juré sceptique | Choisir des exemples de démo qui illustrent des cas clairs, mentionner honnêtement les limites du système |
| Connexion internet instable le jour J (événement 100% en ligne) | Démo qui plante | Backup vidéo obligatoire + test de connexion la veille |
| Ambition de coder le mode "surveillance de groupe" en plus | Risque de rien finir correctement | Décision prise en section 2 : rester sur le MVP, présenter le reste comme vision |
| Base de hoax trop générique (copiée d'internet) | Perte de l'argument de différenciation "local" | Collecter vous-mêmes des exemples réels, récents, dans votre entourage |
| Prompt LLM mal calibré (trop vague ou trop technique) | Réponses peu utiles à un jeune de 18 ans sans bagage MIL | Tester le ton avec de vraies personnes du public cible avant de figer le prompt |
| Multilinguisme mal géré si vous ajoutez une langue locale | Erreurs de traduction qui décrédibilisent | Mieux vaut un français impeccable qu'un bilingue approximatif — ajoutez la 2e langue seulement si le temps le permet vraiment |

---

## 10. Critères de succès (ce qu'il faut absolument avoir avant le 16 août)

- [ ] Une démo qui fonctionne au moins en vidéo, idéalement en live
- [ ] 10-20 tests réels avec de vraies personnes, avec au moins un retour cité dans le pitch
- [ ] 15-20 exemples de hoax locaux réels (pas génériques)
- [ ] Un pitch de 90 secondes structuré (anecdote → démo → différenciation → traction → vision)
- [ ] Un argument de confidentialité/consentement clair, même sommaire
- [ ] Dossier soumis avant la deadline, avec marge de sécurité (pas à la dernière minute)

---

## 11. Checklist finale avant soumission

- [ ] Formulaire Tally rempli entièrement
- [ ] Vidéo de démo testée sur un autre appareil/réseau que celui de développement
- [ ] Lien du bot (numéro Twilio Sandbox) fonctionnel et testé une dernière fois
- [ ] Pitch relu par une personne extérieure à l'équipe
- [ ] Mention claire dans le dossier : ce qui est fonctionnel aujourd'hui vs ce qui est vision (transparence appréciée par les jurys)

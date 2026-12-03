# Darkoum — Fonctionnalités & Règles Métier

Ce document détaille l'ensemble des fonctionnalités implémentées dans Darkoum, la matrice des rôles (RBAC), les règles de conformité marocaine et les éléments actuellement manquants ou simulés.

---

## 1. Fonctionnalités implémentées

### 1.1 Signalement d'incident en < 30 secondes (`QuickReportPanel`)
- **Parcours 3 étapes** : Photo du constat (caméra mobile / upload ou photos de démo) → Confirmation du lieu & niveau pré-rempli → Description courte.
- **Diagnostic photo Gemini Vision** (`POST /api/tickets/diagnose-photo`) : analyse l'image avec `gemini-4-hydrogen` pour déduire catégorie, corps de métier, urgence, résumé et délai estimé en jours.
- **Repli déterministe & manuel** : si l'API Gemini est indisponible, `inferTicketMetadataFallback` déduit automatiquement les métadonnées par mots-clés (Plomberie, Ascenseur, Électricité, Étanchéité, Entretien), avec possibilité d'ajustement manuel.
- **Détection de doublons** : alerte automatique si un ticket non clôturé existe déjà sur le même niveau (`floorIndex`) et la même catégorie.
- **Dates explicites obligatoires** : chaque ticket affiche une date engagée ou proposée (jamais de mention vague « en cours de traitement »).

### 1.2 Plan architectural interactif par niveau (`BuildingFloorPlan`)
- **Coupe 5 niveaux** de la Résidence Al Yasmin (12 lots, 1000 tantièmes) : `R+4/5`, `R+3`, `R+2`, `R+1`, `RDC`.
- **Inspecteur de lot et d'étage** : affichage des 3 clés de tantièmes (`Générale`, `Ascenseur`, `Eau SRM`), mention d'exemption ascenseur pour les commerces RDC (`0/1000`), et liste des tickets actifs par étage.
- **Action directe** : bouton « Signaler un problème ici » pré-remplissant le formulaire de signalement avec le lot ou la zone commune sélectionnée.

### 1.3 Plan comptable multi-clés & pièces justificatives (`WhereMoneyGoesPanel`)
- **Filtrage par clé de répartition** : `Toutes les clés`, `Clé générale`, `Clé ascenseur` (RDC exempté), `Clé eau SRM`.
- **Quote-part individuelle calculée** : affiche le montant total filtré et la part exacte imputée au lot suivi (`roundMoney(amountDh * lotTantiemes / totalTantiemes)`).
- **Visionneuse de facture (SlideDrawer / Bottom Sheet)** : ouverture en 1 clic de la pièce scannée et des détails prestataire.
- **Simulateur de fonds de travaux** : curseur interactif de `5 000 DH` à `60 000 DH/an` calculant instantanément la part annuelle, trimestrielle et mensuelle du lot.
- **Export comptable** : téléchargement CSV UTF-8 BOM (`;`) compatible Excel (`GET /api/export/expenses.csv`).

### 1.4 Bulletin de transparence & Détection de fuite eau SRM (`TransparencyAndWaterPanel`)
- **Score de transparence non éditable** (`computeTransparencyBulletin`) :
  - `40%` Délais d'intervention tenus (`onTimeDelaysPct`)
  - `40%` Dépenses avec facture scannée jointe (`invoicesAttachedPct`)
  - `20%` Discipline budgétaire (`100 - min(40, |variance%| * 2)`)
- **Graphique SVG interactif SRM Casablanca-Settat (13 mois)** :
  - Moyenne glissante sur 12 mois (`rollingAvg12M3`) et seuil d'alerte `+25%` (`thresholdM3`).
  - Détection automatique de fuite avec calcul de la dérive en `m³` et en `DH/mois`, et bouton de création directe d'un ticket de recherche de fuite.
  - Saisie de nouveaux relevés mensuels réservée aux rôles `syndic` et `gardien`.
- **Santé des équipements** : tableau (desktop) et liste cartes (mobile) des équipements critiques (ascenseur, surpresseur, étanchéité, VMC) avec statut et coût cumulé.

### 1.5 Charges par lot, Impayés anonymisés & Encaissements (`ChargesAndPaymentsPanel`)
- **Confidentialité CNDP (Loi 09-08)** :
  - Pour un `coproprietaire` : affichage uniquement du solde de son lot et d'un total global **anonymisé** des impayés de la résidence (aucun nom de voisin exposé).
  - Pour un `locataire` : masquage complet des charges, soldes, dépenses et impayés.
  - Pour `syndic` et `conseil_syndical` : état nominatif complet par lot.
- **Paiement & Reçus immédiats** :
  - Simulation d'encaissement en ligne CMI pour le copropriétaire.
  - Saisie d'encaissements `Espèces`, `Chèque`, `Virement` par le syndic avec mise à jour immédiate du solde et génération d'un reçu imprimable (`SlideDrawer`).
  - Relance rapide en Darija depuis la ligne d'un lot en impayé.

### 1.6 Préparation Assemblée Générale · Loi 18-00 / 41.25 (`AgPrepPanel`)
- **Paramètres juridiques configurables par immeuble** (jamais figés en dur) : quorum 1er/2e appel, majorité élection syndic, taux fonds de travaux, durée de mandat, exigence de procuration notariée / adoul (`PATCH /api/ag/config`).
- **Intentions de vote rattachées au lot** : sélection du mode de participation (`Présence directe`, `Procuration Notaire`, `Procuration Adoul` + référence d'acte) et vote consultatif `Pour / Contre / Abstention` pondéré par les tantièmes généraux (`POST /api/ag/resolutions/:id/intent`).
- **Dossier préparatoire imprimable** dans un tiroir dédié (`window.print()`).

### 1.7 Poste Syndic : Dispatch, Journal inaltérable & Passerelle WhatsApp (`SyndicDeskPanel`)
- **Traitement des tickets en 3 clics** : sélection du ticket → choix du prestataire + date engagée → notification app & WhatsApp Darija (`PATCH /api/tickets/:id/dispatch`).
- **Saisie de dépense & Extourne sans suppression** : possibilité d'enregistrer une dépense avec ou sans facture (impactant le score de transparence) et d'annuler uniquement par écriture d'extourne négative (`POST /api/expenses`).
- **Journal d'audit inaltérable SHA-256** : chaque action critique est horodatée et chaînée cryptographiquement, vérifiable à tout moment via `GET /api/audit/verify` et exportable en CSV (`GET /api/export/audit.csv`).
- **Passerelle WhatsApp (FR & Darija)** : simulation de messages entrants en Darija, conversion automatique en ticket (`POST /api/whatsapp/:id/convert`), modèles Darija et bascule automatique sur canal interne en cas de coupure de la passerelle.

### 1.8 Réservations d'espaces communs (`TenantReservationsPanel`)
- Réservation de créneaux (Terrasse commune, Créneau déménagement & ascenseur, Local vélos) accessible aux locataires et copropriétaires (`POST /api/reservations`).

### 1.9 Authentification SMS sans mot de passe & Changement de profil (`SmsAuthModal`, `App.tsx`)
- Connexion par numéro de téléphone + code OTP à 4 chiffres (`POST /api/auth/sms-request` & `/api/auth/sms-verify`) avec cookie HTTP-only signé HMAC.
- Bascule démo entre les 6 profils et traduction FR (LTR) / AR (RTL).

---

## 2. Matrice RBAC (6 rôles)

| Rôle | Onglets / Espaces visibles | Restrictions strictes |
| :--- | :--- | :--- |
| **`syndic`** | Poste Tickets, Plan, Comptabilité, Encaissements, Eau SRM, WhatsApp, Préparation AG, Journal & Écritures | Accès complet écriture/gestion (dispatch, dépenses, encaissements, config AG). |
| **`conseil_syndical`** | Bulletin & SRM, Contrôle factures, Suivi impayés, Préparation AG, Plan | Lecture nominative des impayés et contrôle des comptes, sans écriture comptable. |
| **`coproprietaire`** | Signaler, Plan, Où va mon argent, Transparence & Eau, Mes charges, Préparation AG | Ne voit que son propre lot dans `lotBalances`, impayés des autres anonymisés. |
| **`locataire`** | Signaler, Plan, Réserver un espace | Aucun accès aux dépenses, paiements, soldes, impayés, votes AG ou journal d'audit. |
| **`gardien`** | Constater & Confirmer, Plan, Relevé SRM & Équipements | Peut clôturer/constater des interventions et saisir le relevé SRM mensuel ; pas d'accès financier. |
| **`prestataire`** | Ordres de mission, Plan | Ne voit que les tickets mandatés/planifiés et peut déposer un compte rendu ; pas d'accès financier. |

---

## 3. Composants et fonctionnalités manquants ou simulés

1. **Base de données distante** : stockage actuel dans `data/darkoum-state.json` au lieu d'une base relationnelle/documentaire hébergée (PostgreSQL / Firestore).
2. **Portail Prestataire dédié par jeton (`/mandat/:token`)** : les prestataires réutilisent actuellement la vue résident au lieu d'une page dédiée sans compte (upload photos avant/après, devis, facture).
3. **Gestion CRUD des lots, tantièmes et mutations** : aucune interface pour créer/modifier les lots, les clés ou transférer la propriété lors d'une vente.
4. **Générateur de budget prévisionnel & appels de fonds trimestriels** : `annualAppelChargesDh` est statique par lot.
5. **Coffre-fort documentaire (GED) & génération PDF native** : pas de stockage réel de PDF/scans ni de génération de convocations/PV PDF côté serveur (impression navigateur uniquement).
6. **Intégrations réelles (actuellement simulées)** : passerelle SMS OTP (code fixe `4829`), paiement CMI en ligne, WhatsApp Business Cloud API, et upload réel de factures scannées.
7. **Multi-résidences** : un seul immeuble pilote (`Résidence Al Yasmin`).
8. **Traduction arabe complète & PWA** : les libellés internes de plusieurs panneaux restent en français ; absence de manifest/service worker hors-ligne et de notifications temps réel (WebSockets).

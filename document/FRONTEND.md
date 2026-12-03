# Darkoum — Architecture Frontend & Composants UI

Le frontend est une **SPA React 19 + TypeScript** stylisée avec **Tailwind CSS v4** (`src/index.css`), animée via **Motion** (`motion/react`) et dotée d'icônes **Lucide** (`lucide-react`).

---

## 1. Architecture à double shell responsive (`src/App.tsx`)

`App.tsx` adapte dynamiquement la structure de navigation selon le rôle actif et la largeur d'écran :

### A. Shell Poste de Travail (`syndic` et `conseil_syndical`)
- **Desktop (`lg+`)** : barre latérale fixe sombre (`#0C151C`, largeur `256px` / `lg:w-64`, compatible RTL via `lg:start-0`) regroupant le sélecteur FR/AR, le récapitulatif de l'immeuble, la navigation verticale complète et l'accès au tiroir de profil.
- **En-tête sticky compact (`50px–52px`)** : fil d'Ariane (`Immeuble / Vue active`) et bouton `Connexion SMS`.
- **Tablette / Mobile (`< lg`)** : barre de navigation basse fixe (`h-[60px]`) avec 3 onglets directs + menu `Plus` ouvrant un tiroir.

### B. Shell Résident & Terrain (`coproprietaire`, `locataire`, `gardien`, `prestataire`)
- **Desktop (`md+`)** : en-tête 3 zones (`Darkoum`, jusqu'à 5 onglets horizontaux, bouton `Connexion SMS`) + bandeau contextuel fin (`Résidence · Profil · Lot · Préparation AG · Changer de rôle / FR-AR`).
- **Mobile (`< md`)** : en-tête épuré (`50px`) + barre d'onglets inférieure ergonomique (`h-[60px]`).

---

## 2. Catalogue des composants (`src/components/*`)

| Composant | Responsabilité principale | Interactions & Spécificités UI |
| :--- | :--- | :--- |
| **`QuickReportPanel.tsx`** | Signalement d'incident < 30s & timeline des tickets. | Upload photo caméra/fichier ou exemples, bouton `Analyser la photo (Gemini Vision)`, repli manuel, pré-déduction locale, formulaire de clôture pour gardien/prestataire/syndic. Grille `md:grid-cols-12` à cartes de hauteur égale (`items-stretch`). |
| **`BuildingFloorPlan.tsx`** | Coupe architecturale interactive 5 niveaux & inspecteur de lots. | Bandeau héro photo + KPIs (`Tickets ouverts`, `Indice transparence`), sélection par étage (`RDC` à `R+4/5`) ou par lot (`C1..A10`), affichage des 3 clés de tantièmes et bouton de signalement pré-rempli. |
| **`WhereMoneyGoesPanel.tsx`** | Suivi des dépenses par clé & simulateur de fonds de travaux. | Filtres segmentés par clé, export CSV, tableau desktop à en-tête fixe (`sticky top-0`) et liste cartes mobile (`md:hidden`), simulateur par curseur (`5k–60k DH`), tiroir `SlideDrawer` pour afficher la facture scannée. |
| **`TransparencyAndWaterPanel.tsx`** | Bulletin de transparence, graphique SRM 13 mois & équipements. | Jauge radiale SVG du score vérifié, 4 quadrants KPI, graphique à barres SVG interactif (hover/focus, ligne moyenne 12m et seuil fuite `+25%`), formulaire relevé SRM (`syndic`/`gardien`), tableau santé des équipements. |
| **`ChargesAndPaymentsPanel.tsx`** | Situation financière par lot, impayés CNDP & encaissements. | Vue `coproprietaire` (solde du lot, reçus, paiement CMI simulé, impayés globaux anonymisés) et vue `syndic`/`conseil_syndical` (état nominatif, relance Darija, saisie espèces/chèque/virement). Tiroir reçu imprimable. |
| **`AgPrepPanel.tsx`** | Préparation AG conforme Loi 18-00 / 106-12 / 41.25. | Bandeau cadre légal, sélecteur participation/procuration notariée ou adoul, intentions de vote par lot avec barre pondérée en tantièmes, éditeur de paramètres juridiques par immeuble (`syndic`), tiroir dossier préparatoire imprimable. |
| **`SyndicDeskPanel.tsx`** | Poste avancé du syndic (`tickets`, `whatsapp`, `audit`). | 3 modes : **Tickets** (dispatch 3 clics + console sombre), **Audit** (ajout dépense avec/sans facture, extourne sans suppression, journal SHA-256 avec bouton de vérification et export CSV), **WhatsApp** (simulation message Darija, classement en ticket, toggle coupure réseau). |
| **`TenantReservationsPanel.tsx`** | Réservation des espaces communs. | Formulaire espace/date/créneau (terrasse, monte-charge déménagement, local vélos) et liste des réservations confirmées. |
| **`SmsAuthModal.tsx`** | Connexion sans mot de passe par OTP SMS. | Encapsulé dans `SlideDrawer`, workflow en 2 étapes (téléphone → code à 4 chiffres avec aide démo). |
| **`SlideDrawer.tsx`** | Conteneur modal adaptatif (tiroir latéral / bottom sheet). | Tiroir latéral droit (`start/end` RTL-aware) sur `md+`, bottom sheet arrondie avec poignée sur mobile, fermeture par `Escape` ou clic sur l'arrière-plan flouté. |

---

## 3. Types, Traductions & Styles

### `src/types/darkoum.ts`
Définit l'ensemble des contrats TypeScript partagés avec le backend :
`UserRole`, `RepartitionKey`, `TicketStatus`, `TicketUrgency`, `PaymentMethod`, `Language`, `Lot`, `Ticket`, `ExpenseEntry`, `PaymentEntry`, `WaterReading`, `WaterAnalysisResult`, `EquipmentItem`, `WhatsAppMessage`, `AgConfig`, `AgResolution`, `Reservation`, `AuditEntry`, `TransparencyBulletin`, `LotBalanceSummary`, `BootstrapPayload`.

### `src/i18n/translations.ts`
- `ROLE_LABELS` : libellés et descriptions en français et arabe pour les 6 rôles.
- `UI_COPY` : dictionnaire principal `fr` / `ar`.
- Bascule directionnelle `<div dir={lang === 'ar' ? 'rtl' : 'ltr'}>` appliquée à la racine dans `App.tsx`.

### `src/index.css` & `index.html`
- **Polices Google Fonts** : `Plus Jakarta Sans` (titres), `DM Sans` (corps), `IBM Plex Mono` (chiffres tabulaires, références, tantièmes), `Noto Sans Arabic` (mode RTL).
- **Contraintes responsive** : `overflow-x: clip; max-width: 100%;` sur `html, body` (zéro débordement horizontal tout en préservant `sticky`), support `prefers-reduced-motion`.
- **Équilibre visuel** : grilles `md:grid-cols-12 items-stretch` avec cartes `h-full flex flex-col` et zones scrollables bornées afin d'éviter le défilement vertical excessif sur desktop (`1280×800`) tout en conservant des hauteurs de cartes identiques.

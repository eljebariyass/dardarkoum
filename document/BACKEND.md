# Darkoum — Architecture Backend & API

Le backend est un serveur **Node.js / Express** (`server.ts`) qui expose l'API REST `/api/*`, applique le filtrage RBAC et les règles métier (`src/domain/coproRules.ts`), persiste l'état dans `data/darkoum-state.json` (`server/store.ts`) et sert l'application React via `vite.middlewares` en développement ou `dist/` en production.

---

## 1. Structure des fichiers backend

| Fichier | Rôle |
| :--- | :--- |
| `server.ts` | Serveur Express, gestion de session HMAC (`darkoum_session`), routes REST, exports CSV et client Gemini (`@google/genai`). |
| `server/store.ts` | Chargement/sauvegarde atomique de `data/darkoum-state.json`, jeu de données initial (`createSeedDatabase`), hachage chaîné SHA-256 (`computeEntryHash`, `appendAudit`, `verifyAuditChain`). |
| `src/domain/coproRules.ts` | Fonctions pures partagées entre serveur et client : calculs de quote-part multi-clés, simulation fonds de travaux, analyse SRM 12 mois, bulletin de transparence, déduction de ticket, isolation RBAC (`buildBootstrapForRole`). |
| `src/domain/coproRules.test.ts` | Suite de 6 tests unitaires exécutables avec `tsx --test`. |

---

## 2. Sécurité, Session & RBAC

- **Cookie de session signé** : `signSession(role, lotId)` génère un jeton `base64url(payload).hmac_sha256` stocké dans le cookie HTTP-only `darkoum_session` (`SameSite=Lax`, `Max-Age=86400`).
- **Vérification d'autorisation** : `requireAuthorizedRole(req, res, allowedRoles, fallbackBodyRole)` contrôle le rôle issu du cookie (ou du corps en repli démo) et renvoie `403` si le rôle n'est pas autorisé.
- **Isolation des données (`buildBootstrapForRole`)** :
  - `locataire` : `expenses = []`, `payments = []`, `lotBalances = []`, `auditLog = []`, `agConfig/agResolutions = undefined`, `anonymizedUnpaidTotalDh = 0`.
  - `coproprietaire` : `lotBalances` limité à son propre lot sans `ownerName`; total des impayés des autres lots exposé uniquement de manière agrégée et anonymisée (`anonymizedUnpaidTotalDh`, `anonymizedUnpaidLotsCount`).
  - `syndic` & `conseil_syndical` : accès complet à `lotBalances` avec `ownerName`.
  - `prestataire` : `tickets` filtrés aux tickets mandatés/planifiés.

---

## 3. Chaîne d'audit inaltérable (`server/store.ts`)

Chaque opération sensible appelle `appendAudit(...)` :
```text
immutableHash = SHA256(prevHash + "|" + timestamp + "|" + summary).slice(0, 16)
```
- L'écriture initiale part d'un hash racine `'0000000000000000'`.
- `verifyAuditChain(auditLog)` recalcule toute la séquence et retourne `{ valid, checkedEntries, latestHash, brokenAtSequence? }`.
- Aucune dépense ni écriture d'audit ne peut être supprimée : les corrections comptables passent par une écriture d'extourne (`isReversal: true`, `amountDh < 0`).

---

## 4. Catalogue complet des endpoints API

### Santé & Bootstrap
| Méthode | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Vérifie la disponibilité du serveur (`{ ok: true, residence }`). |
| `GET` | `/api/bootstrap?role=&lotId=` | Retourne le `BootstrapPayload` filtré selon le rôle RBAC demandé. |
| `POST` | `/api/reset-demo` | Réinitialise la base JSON avec les données initiales de démonstration. |

### Authentification SMS & Session Démo
| Méthode | Endpoint | Corps / Paramètres | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/demo-session` | `{ role, lotId? }` | Synchronise le cookie signé `darkoum_session` lors d'un changement de rôle démo. |
| `POST` | `/api/auth/sms-request` | `{ phone }` | Valide le numéro, associe le profil et génère un OTP démo (`4829`) valable 5 min. |
| `POST` | `/api/auth/sms-verify` | `{ phone, code }` | Vérifie l'OTP et pose le cookie de session `darkoum_session`. |

### Signalements & Interventions (Tickets)
| Méthode | Endpoint | Corps / Autorisation | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tickets/diagnose-photo` | `{ imageBase64, mimeType?, locationLabel?, floorIndex? }` | Appelle Gemini (`gemini-4-hydrogen`) avec schéma JSON structuré pour diagnostiquer la photo et détecter un doublon. Renvoie `503` si clé absente ou `502` en cas d'erreur API (sans masquer l'erreur). |
| `POST` | `/api/tickets` | `{ lotId?, locationLabel, floorIndex?, reporterName?, reporterRole?, description, photoUrl?, manualCategory?, manualTrade?, manualUrgency?, diagnosisSource?, aiProposedNote? }` | Crée un ticket, applique `inferTicketMetadataFallback` si besoin, vérifie les doublons, journalise `TICKET_CREE`. |
| `PATCH` | `/api/tickets/:id/dispatch` | `{ providerId, promisedDateIso, notifyWhatsAppDarija?, actorName? }` · **Rôle : `syndic`** | Mandate un prestataire, génère un jeton `providerToken`, fixe la date engagée, ajoute un message Darija sortant si passerelle active, journalise `TICKET_MANDATE`. |
| `PATCH` | `/api/tickets/:id/complete` | `{ report?, actorName?, actorRole? }` · **Rôles : `gardien`, `prestataire`, `syndic`** | Clôture le ticket (`status: 'termine'`), enregistre le compte rendu et journalise `INTERVENTION_CLOTUREE`. |

### Comptabilité, Paiements & Eau SRM
| Méthode | Endpoint | Corps / Autorisation | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/expenses` | `{ label, vendor, category?, repartitionKey?, amountDh, budgetedDh?, hasInvoice?, invoiceNumber?, reversesExpenseId?, actorName?, actorRole? }` · **Rôle : `syndic`** | Enregistre une dépense ou une extourne négative (`DEPENSE_ENREGISTREE`, `DEPENSE_SANS_PIECE` ou `EXTOURNE_ECRITURE`). |
| `POST` | `/api/payments` | `{ lotId, amountDh, method?, referenceNote?, actorName?, actorRole? }` | Enregistre un règlement (`Espèces`, `Chèque`, `Virement`, `CMI en ligne`), génère `REC-2026-...` et journalise `ENCAISSEMENT_ENREGISTRE`. |
| `POST` | `/api/water-readings` | `{ month, consumptionM3, amountDh?, actorName?, actorRole? }` · **Rôles : `syndic`, `gardien`** | Enregistre/met à jour le relevé mensuel SRM Casablanca-Settat, incrémente l'index compteur et journalise `RELEVE_SRM_SAISI`. |

### Passerelle WhatsApp, AG, Réservations & Audit
| Méthode | Endpoint | Corps / Autorisation | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/whatsapp/toggle` | — | Simule la coupure ou le rétablissement de la passerelle WhatsApp. |
| `POST` | `/api/whatsapp/ingest` | `{ phone?, senderLabel?, lotId?, language?, body }` | Simule la réception d'un message WhatsApp (FR/Darija). |
| `POST` | `/api/whatsapp/:id/convert` | — | Classe un message WhatsApp entrant en ticket et journalise `WHATSAPP_CLASSE_TICKET`. |
| `PATCH` | `/api/ag/config` | `Partial<AgConfig>` · **Rôle : `syndic`** | Met à jour les règles juridiques de l'immeuble (quorum, majorité, fonds de travaux, procuration) et journalise `AG_PARAMETRES_MODIFIES`. |
| `POST` | `/api/ag/resolutions/:id/intent` | `{ lotId, choice, proxyType?, proxyReference?, actorName? }` | Enregistre l'intention de vote d'un lot sur une résolution et journalise `INTENTION_VOTE_LOT`. |
| `POST` | `/api/reservations` | `{ spaceName, lotId?, residentName?, date, slot }` | Crée une réservation d'espace commun confirmée. |
| `GET` | `/api/audit/verify` | — | Vérifie l'intégrité de toute la chaîne SHA-256 du journal d'audit. |
| `GET` | `/api/export/expenses.csv` | — | Exporte les dépenses en CSV UTF-8 BOM (séparateur `;`). |
| `GET` | `/api/export/audit.csv` | — | Exporte le journal inaltérable en CSV UTF-8 BOM (séparateur `;`). |

---

## 5. Tests unitaires (`src/domain/coproRules.test.ts`)

6 tests couvrant la logique critique :
1. Répartition multi-clés exemptant les commerces RDC de la clé ascenseur (`0 DH`).
2. Simulation du fonds de travaux (part annuelle, trimestrielle, mensuelle par tantièmes).
3. Moyenne glissante 12 mois SRM et détection d'anomalie de fuite (+25% et dérive en DH).
4. Pénalisation du bulletin de transparence pour dépenses sans facture scannée.
5. Isolation RBAC stricte (`locataire` sans finances/AG, `coproprietaire` avec impayés anonymisés, `syndic` nominatif).
6. Déduction automatique de catégorie/corps de métier et détection de doublon par niveau/catégorie.

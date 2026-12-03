# Darkoum — Documentation Technique & Fonctionnelle

**Darkoum** est une application web full-stack de gestion de copropriété transparente conçue pour le contexte marocain (Loi 18-00 modifiée par 106-12 & Loi 41.25, Loi 09-08 CNDP, tarification SRM Casablanca-Settat, notifications FR & Darija).

---

## Index de la documentation

| Fichier | Contenu |
| :--- | :--- |
| [`FEATURES.md`](./FEATURES.md) | Catalogue complet des fonctionnalités, règles métier marocaines, matrice RBAC des 6 rôles et fonctionnalités manquantes / simulées. |
| [`BACKEND.md`](./BACKEND.md) | Architecture serveur Express (`server.ts`), persistance JSON (`server/store.ts`), moteur métier (`src/domain/coproRules.ts`), API REST, exports CSV, Gemini Vision et tests unitaires. |
| [`FRONTEND.md`](./FRONTEND.md) | Architecture React + Vite, double shell responsive (Poste Syndic / App Résident), catalogue des 10 composants UI, types TypeScript, bilinguisme FR/AR RTL et design system Tailwind v4. |

---

## Stack technique

- **Frontend** : React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Framer Motion (`motion/react`), Lucide Icons (`lucide-react`).
- **Backend** : Node.js, Express 4 (`server.ts`), `tsx` pour l'exécution TypeScript directe en dev et prod.
- **IA** : `@google/genai` (`gemini-4-hydrogen`) côté serveur pour le diagnostic photo optionnel des signalements.
- **Persistance actuelle** : Fichier JSON atomique (`data/darkoum-state.json`) avec chaîne d'audit SHA-256.
- **Tests** : Runner natif `node:test` (`src/domain/coproRules.test.ts`).

---

## Démarrage & Commandes

```bash
# Installer les dépendances
npm install

# Lancer le serveur full-stack (Express + Vite middlewares sur port 3000)
npm run dev

# Compiler le bundle client
npm run build

# Vérifier les types TypeScript
npm run lint

# Exécuter les tests unitaires métier
npx tsx --test src/domain/coproRules.test.ts
```

### Variables d'environnement (`.env.example`)

| Variable | Rôle |
| :--- | :--- |
| `PORT` | Port HTTP du serveur (défaut : `3000`). |
| `GEMINI_API_KEY` | Clé API Google Gemini utilisée côté serveur par `POST /api/tickets/diagnose-photo`. |
| `SESSION_SECRET` | Secret HMAC-SHA256 pour signer le cookie de session `darkoum_session` (généré aléatoirement si absent). |

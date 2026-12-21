# Feature: pwa-inquilinos-y-admin

Objective: implement SPEC 04 (`../Hostal_Mayelewoo_Backend/specs/04-pwa-inquilinos-y-admin.md`): two installable PWAs, «Hostal Mayelewoo» (tenants, `/app`) and «Mayelewoo Admin» (`/dashboard`).
Branch: `spec-04-pwa-inquilinos-y-admin` (from `origin/master`). Delivery: `single-pr` (user asked for commit + PR). Test runner: `vitest` (`npm test`) + Playwright (`npm run e2e`).

## Specs

- S1 The spec file `specs/04-pwa-inquilinos-y-admin.md` in the backend repo (state `Aprobado`) is the requirement source; its "Alcance", "Modelo de datos", "Plan de implementación" and "Criterios de aceptación" sections are quoted by reference, not paraphrased. Workers read that file in full.
- S2 Plan step 1: icons, manifests, `offline.html`, `index.html` head tags.
- S3 Plan step 2: `src/pwa/pwaApps.js`, `src/pwa/pwaHead.js`, `PwaHead`.
- S4 Plan step 3: `public/sw.js`, registration in production, `Cache-Control: no-cache` for `/sw.js`.
- S5 Plan step 4: `src/pwa/installState.js` (7-day rule).
- S6 Plan step 5: `useInstallPrompt` + `InstallBanner` with the spec's copy table.
- S7 Plan step 6: `/app` page, standalone redirect `/` → `/app`, «Inicio» → `/app` in standalone.
- S8 Plan step 7: `src/auth/tokenStorage.js` (localStorage in standalone, sessionStorage in browser, expired token discarded).
- S9 Plan step 8: e2e coverage listed in the spec.
- S10 Plan step 9: «PWA» section in `README.md`.

## Tasks

- [ ] T1 S2 — inline
- [ ] T2 S3 — inline
- [ ] T3 S4 — inline
- [ ] T4 S5 — inline
- [ ] T5 S6 — inline
- [ ] T6 S7 — inline
- [ ] T7 S8 — inline
- [ ] T8 S9 — inline
- [ ] T9 S10 — inline

Route evidence: one coherent feature, the user is away and asked to proceed without questions; no parallel units with disjoint surfaces worth a writer, so the parent writes inline.

## Log

- L1 (2026-12-21, user, verbatim): "si dale realiza la implementacion, no mep preguntes, voy a dormir dale con todo hasta que agotes los tokens. hsa el commit y el pr cuando estes."
- L2 Baseline: branch created from `origin/master` (1a644f3), SPEC 02 and 03 PRs already merged.

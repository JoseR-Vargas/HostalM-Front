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

- [x] T1 S2 — inline — df5a353
- [x] T2 S3 — inline — df5a353
- [x] T3 S4 — inline — df5a353
- [x] T4 S5 — inline — df5a353
- [x] T5 S6 — inline — df5a353 + fix
- [x] T6 S7 — inline — df5a353
- [x] T7 S8 — inline — 860cfe2
- [x] T8 S9 — inline — df5a353 + fix
- [x] T9 S10 — inline — cbdccf9

Route evidence: one coherent feature, the user is away and asked to proceed without questions; no parallel units with disjoint surfaces worth a writer, so the parent writes inline.

## Log

- L1 (2026-12-21, user, verbatim): "si dale realiza la implementacion, no mep preguntes, voy a dormir dale con todo hasta que agotes los tokens. hsa el commit y el pr cuando estes."
- L2 Baseline: branch created from `origin/master` (1a644f3), SPEC 02 and 03 PRs already merged.
- L3 Implementation: all plan steps done inline (T1-T9). Unit 620/620, e2e 224/224, build OK. Real-browser check (vite preview + Chromium CDP): both manifests parsed with 0 installability errors on /app, /vouchers (tenant) and /login, /dashboard (admin); SW controls the page; offline reload shows «Sin conexión» and «Reintentar» restores /vouchers.
- L4 Risk: item 2 (security), admin JWT in localStorage inside the installed app. Independent verifier: PASS on S1-S5, S7-S10 and on every item-2 probe; blocker B1 (banner shown on desktop Chrome, spec says «escritorio … no se muestra») and advisory A1 (installed flag shared by both apps).
- L5 Correction batch: Android-only native prompt (`isAndroid`), installed flag per app, verifier probes added as tests, e2e Android tests use an Android UA plus a desktop test, README line fixed. Unit 627/627, e2e 225/225, build OK.
- L6 Native review: assessment `high` (`review_due: true`, hot_path auth + escalation item 2). Not started: START needs the user's candidate consent and the user is away; left as a pending decision.
- L7 Not verifiable here: real Android/iPhone install, icons on the home screen, reinstall after uninstall, offline on a device.
- L8 (2026-12-21, user, verbatim): "Para los inquilinos se descarga la app perfectamente. pero para el administrador No veo la opción de descarga de la aplicación."
- L9 Root cause: both manifests had `scope: "/"`. With the tenant app installed, every admin page is inside its scope, so Chrome on Android never fires `beforeinstallprompt` for the admin manifest (documented in web.dev "Build multiple PWAs on the same domain"). The tests dispatched a fake event, so they could not catch it.
- L10 User decision: «Rutas separadas» — tenant pages under `/app` (`/app`, `/app/vouchers`, `/app/medidores`), admin under `/admin` (`/admin/login`, `/admin/dashboard`...). Old URLs and `.html` variants redirect. All paths in `src/app/paths.js`. Spec 04 updated in the backend repo (S1).
- L11 Checks: unit 638/638, e2e 240/240, build OK. Built preview + Chromium CDP: `/`, `/app`, `/app/vouchers`, `/app/medidores`, `/vouchers` → tenant manifest (scope `/app`), `/admin/login`, `/login`, `/admin/dashboard` → admin manifest (scope `/admin`), 0 installability errors on all. Test pins that the two scopes never overlap.
- L12 Risk: item 3 (public page URLs change; covered by redirects and tests). Users who already installed the tenant app with scope `/` reinstall it once.

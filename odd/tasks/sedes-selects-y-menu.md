Objective: implement SPEC 23 (`Hostal_Mayelewoo_Backend/specs/23-sedes-con-selects-y-menu-de-acciones.md`) in `/admin/sedes`.
Branch: `spec-23-sedes-con-selects-y-menu-de-acciones` · Delivery: single PR (frontend) + docs PR (backend spec) · Runner: `npx vitest run`, `npx playwright test`.

## Specs

- S1: SPEC 23 is the specification; every section and acceptance criterion in it applies verbatim. Read it until its end.
- S2: `SelectField` accepts `{ value, label }` options and `disabled`; string options keep working (SPEC 23, step 1).
- S3: the sede header keeps "Nueva unidad" visible; Editar and Desactivar/Reactivar go to `Acciones de {sede}` (SPEC 23, step 2).
- S4: two selects per sede, one unit row at a time with `Acciones de {label}`, selection kept after actions (SPEC 23, step 3).
- S5: `STYLES_GUIDE.md` documents the new `SelectField` options and the sede card (SPEC 23, step 4).

## Tasks

- T1 (S2) inline — done.
- T2 (S3) inline — pending.
- T3 (S4) inline — pending.
- T4 (S5) inline — pending.

## Log

- L1 (2026-12-27): "dale trabajala si y dame las respuestas en español. trabaja corrdio revisa todo, no preguntes. has los comits y los pr dale chola"
- L2: T1 RED observed (4 new SelectField tests failing), GREEN after normalizing options, `disabled` and rebuilding the plugin on a content key.
- L3: the unit toggle keeps its current name `Reactivar {label}` (SPEC 23 said "Activar"; the spec keeps current accessible names, so `Reactivar` wins).

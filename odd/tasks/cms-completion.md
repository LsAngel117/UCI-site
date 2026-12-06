# CMS completion — Fase A (placeholders) + Fase B (Personas)

**Objetivo:** cerrar el CMS operativo completando las UIs que faltan: Páginas, Eventos (+categorías), Ministerios (Fase A) y Personas (Fase B). La configuración de Transmisión en vivo (Fase C) queda **pendiente** hasta decidir la fuente/proveedor. La Fase D (Artículos, Galería, Inicio configurable, Redirecciones UI, SEO global) queda fuera de esta entrega.
**Rama:** `feat/phase0-foundation` (actual).
**Entrega:** commits por unidad de trabajo (comportamiento + tests + docs juntos). El padre cablea los archivos compartidos y hace el seam check.
**Runner:** `pnpm typecheck`, `pnpm build:admin`, `DATABASE_URL="postgres://uci:uci2026@localhost:5435/uci_db" pnpm test`; smoke con Playwright contra `pnpm dev:all`.

## Specs

- **S1 — Páginas (A).** Módulo admin en `/contenido/paginas`: listado con filtros (`status`, `search`), paginación y orden; editor de página (título, slug auto, excerpt, cover media, bloques de contenido estructurado, SEO) con estados `draft|scheduled|published|archived`; acciones publish/schedule/archive; panel de revisiones y preview. El contenido estructurado debe respetar el esquema cerrado que consume `src/web/lib/page-content.ts` (`normalizePageContent`); nunca HTML arbitrario. Permisos `pages.read/create/update/publish/archive`. Errores 409 de versión y 403 se muestran honestamente.
- **S2 — Eventos (A).** Módulo admin en `/contenido/eventos`: listado con filtros (`status`, `search`, `categoryId`), paginación y orden; editor (título, slug, resumen, descripción, categoría, inicio/fin, ubicación, dirección, ciudad, cover media, `registrationUrl`, `featured`, SEO); acciones publish/schedule/archive. Gestión de categorías de eventos (CRUD) en el mismo módulo. Permisos `events.read/create/update/publish/archive`.
- **S3 — Ministerios (A).** Módulo admin en `/contenido/ministerios`: listado con filtros (`status`, `search`), paginación y orden; editor (name, slug, shortDescription, description, cover media, contactEmail, contactPhone, meetingInfo, ctaLabel, ctaUrl, featured, SEO); acciones publish/schedule/archive. Permisos `ministries.read/create/update/publish/archive`.
- **S4 — Personas (B).** Módulo admin en `/contenido/personas`: listado (search, paginación) y editor con `firstName`, `lastName`, `displayName`, `role`, `photoMediaId`, `active`. La API de personas vive en `cms/taxonomy` y exige permisos `sermons.read/create/update` (no existe `people.*`), así que el UI se gatea con esos mismos permisos. Es presencia pública (predicadores/líderes), **no** una base de datos de miembros (docs/05 §7). Se agrega como hijo de "Contenido" en la navegación.
- **S5 — Cableado de índice/nav (A+B).** Marcar los módulos como `implemented: true` en `src/admin/src/lib/navigation.ts`; agregar "Personas" al grupo Contenido; sumar los paths a `AVAILABLE_PATHS` de `ContentIndexPage.tsx`; registrar las rutas en `src/admin/App.tsx` con `RequirePermission`; los badges dejan de decir "Fase 10B pendiente".
- **S6 — Consistencia y a11y.** Reutilizar tokens/cards/tablas/formularios/badges existentes («admin tokens», Inter, foco visible, `aria-*`, estados loading/empty/error honestos). Sin datos ficticios; sin copy inventado.
- **S7 — Verificación.** `pnpm typecheck` 0 errores; `pnpm build:admin` exit 0; suite completa verde; smoke Playwright: login, cada módulo lista/crea/edita, permisos ocultan lo que corresponde, sin errores de consola.
- **S8 — Transmisión en vivo (C): PENDIENTE.** No implementar modelo/API/UI de configuración hasta que se decida la fuente/proveedor. `/en-vivo` sigue con su fallback honesto actual.

**Fuera de alcance (Fase D, segunda etapa):** Artículos/Noticias, Galería/Álbumes, Inicio configurable (§21), Redirecciones UI, SEO global.

## Tasks

| ID | Specs | Ruta | Estado | Commit |
| --- | --- | --- | --- | --- |
| T1 | S3, S5, S6, S7 | delegated (worker) | completada | feat(admin): completar CMS |
| T2 | S2, S5, S6, S7 | delegated (worker) | completada | feat(admin): completar CMS |
| T3 | S4, S5, S6, S7 | delegated (worker) | completada | feat(admin): completar CMS |
| T4 | S1, S5, S6, S7 | delegated (worker) | completada | feat(admin): completar CMS |
| T5 | S5 | inline (parent) | completada | feat(admin): completar CMS |
| T6 | S7 | inline (parent) | completada | feat(admin): completar CMS |
| T7 | S8 | blocked (decisión de proveedor) | pendiente | — |
| T8 | Fase D | out of scope | — | — |

## Log

- **L1 (pedido del usuario, verbatim):** "A+B+C t dejamos D para una segunda, pero dejemos pendiente la configuración de la transmisión en Vivo mientras se decide la fuente."
- **L2 (pedido previo, verbatim):** "CMS completo o faltan fases? Aún salen en el panel textos de incompleto, tampoco tengo la parte para crear a personas, ni configurar la transmisión en vivo, 05-content-model-cms.md tiene aún cosas icompletas? Revisa y planeamos para dejar el CMS full"
- **Evidencia — placeholders actuales:** `src/admin/App.tsx` rutea los módulos sin `implemented` a `SectionPlaceholderPage` (texto "En construcción" / "Fase 10B"). Son Páginas, Eventos y Ministerios; sus backends ya existen (`src/server/cms/pages|events|ministries`).
- **Evidencia — Personas:** `model Person` en Prisma; CRUD en `src/server/cms/taxonomy/routes.ts` (`/api/v1/admin/people`); sin UI ni entrada de navegación.
- **Evidencia — Transmisión:** `src/web/pages/en-vivo.astro` declara "There is no live-stream configuration model yet". Sin modelo/API/UI.
- **Decisiones:** Personas se gatea con `sermons.read/create/update` (lo que ya exige la API); se ubica bajo "Contenido". Los workers no tocan archivos compartidos (`App.tsx`, `navigation.ts`, `ContentIndexPage.tsx`, `admin-api.ts`, `admin-ui.ts`); el padre los cablea y corre el seam.
- **Estado:** T1–T4 delegados en paralelo (superficies disjuntas). T5–T6 los hace el padre al volver. T7 espera decisión de fuente.
- **L3 (verificación, 2026-12-06):** `pnpm typecheck` 0 errores; `pnpm build:admin` OK; suite `561 tests / 558 pass / 0 fail / 3 skip`; smoke Playwright: login + `/contenido/ministerios|eventos|personas|paginas` HTTP 200, sin placeholder, sin errores de consola/página; sidebar muestra Personas.
- **Decisiones de cierre:** (a) `ADMIN_JS_BUDGET_BYTES` 600→700 KB: 4 módulos nuevos llevaron el bundle a 633 KB; el doc §18.9 no fija número y el guard sigue detectando duplicaciones. (b) `visibleNav` ahora incluye `/contenido/personas` con `sermons.read`. (c) El audit a11y exigía `aria-hidden` en el propio `<img>` (no solo el wrapper): se corrigieron imágenes decorativas en 6 páginas públicas (contacto, eventos, ministerios, nosotros, sermones, soy-nuevo). (d) `PageImageBlock` interno exige `caption` (string, vacío permitido) y el serializador omite `caption` vacío, igual que `normalizePageContent`; se alinearon las expectativas del test de Páginas.
- **Pendiente:** T7 (configuración de transmisión en vivo) espera la decisión de fuente/proveedor. T8 (Fase D) fuera de esta entrega.

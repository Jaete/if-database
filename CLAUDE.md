# IF Database

## Project Overview

**IF Database** ("Bestiário de Terralém") is a Next.js 16 (App Router) RPG creature/citizen bestiary application. It uses **MongoDB** via **Mongoose**, **SCSS** for styling, and a custom **CSS Handles** naming convention for class names. The UI language is **Brazilian Portuguese (pt-BR)**.

`.forum-frontend/` is a separate, unrelated application living in this same repo — out of scope for everything below.

`reference.md` at the repo root is a borrowed convention doc from an unrelated VTEX/FastStore project. It was used as loose inspiration for the atomic-design vocabulary below, not as a literal spec — this project has no CMS, no CSS Modules, and no GraphQL layer, so the FastStore-specific parts of that doc do not apply here.

---

## Stack Notes

Stack and layout are in `package.json` and the folders themselves; only what the code doesn't say is kept here.

- Next.js 16 (App Router), React 19, MongoDB/Mongoose 9, SCSS only (no CSS-in-JS, Tailwind or CSS Modules). React Compiler is enabled (`reactCompiler: true` in `next.config.ts`).
- **Font strategy:** Cinzel (serif, headings), Consolas (monospace), Segoe UI/Roboto (body). `next/font` also loads Geist/Geist Mono in `app/layout.tsx`, but no typography mixin consumes those variables — the mixins hardcode their own `font-family` stacks.
- **Commits:** Conventional Commits via commitlint (`feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`). Prettier: single quotes, trailing commas `es5`, 2-space tabs, 80 print width, semicolons.
- `db/<entity>/` holds `<entity>.d.ts` (types), `schema.ts` and `<entity>.ts` (singleton model); `services/<entity>.service.ts` are plain async function exports; `app/layout.tsx` wraps everything in `AuthProvider > AuthGate` (see Client Boundary); `app/*/` route segments pair `page.tsx` with a `*PageClient.tsx` orchestrator.
- There is also `.agents/rules/rules.md` and `.agents/workflows/*.md` — pre-existing Windsurf-style rule files. Claude Code does not read these; this `CLAUDE.md` is the canonical doc, authoritative if the two ever disagree.

---

## Component Architecture — Atomic Design

Components follow **atomic design** vocabulary (atom / molecule / organism). This replaces the older "Feature vs Component" 2-tier framing that used to live in `.agents/rules/rules.md`. Folders stay **flat** — there is no physical `atoms/`, `molecules/`, or `organisms/ directory. The atomic level is a classification that determines composition rules and whether a component gets a companion hook, not a folder location.

Classification is **behavioral, not folder-based**: a component earns "organism" by _owning_ state/effects/data-orchestration, not merely by being visually complex or living somewhere that used to be called a "Feature".

- **atom** — indivisible, zero dependency on other project components. None exist yet in this codebase (everything so far is at least a molecule) — this tier is groundwork for future primitives like `Button`, `Badge`, `Icon`.
- **molecule** — pure props-in/JSX-out, at most _minimal_ local UI state (hover, an open/closed toggle, image-loaded flag). Examples: `StatsBlock`, `CombatInfo`, `DropsBlock`, `SensesBlock`, `AbilitiesBlock`, `CreatureCard`, `CitizenCard`, `TabBar`, `ContextMenu`, `Modal` (the base), `AlertModal`, `ConfirmModal`, `LevelProgressionModal`, `MainMenu`.
- **organism** — owns real state/effects/async orchestration, composes molecules and/or atoms. Examples: `CreatureGrid`, `CitizenGrid`, `CreatureData`, `CreatureDrawer`, `CreatureEditForm`, `CitizenEditForm`, `LoginModal`, `EvolutionTreeModal`.
- **Page** (`app/*/page.tsx`) sits above organisms — always a server component, fetches data, orchestrates organisms. This is atomic design's own top rung; no renaming needed here.

### Structure pattern

Every component folder:

```
components/ComponentName/
  index.tsx             → Implementation — presentation, always
  handles.ts            → CSS Handles definition
  useComponentName.ts    → * Optional: non-trivial state/effects/handlers extracted out (new convention, see below)
```

`*` = only when needed. Don't create a hook file for a component with no real logic.

### Domain nesting (sub-components exclusive to one organism)

There is **no `sections/` wrapper folder** for this. When a sub-component is genuinely specific to one organism's domain and not reusable elsewhere, nest it as its own ordinary component folder one level deeper: `components/<Organism>/<SubComponent>/` with the same `index.tsx` + `handles.ts` (+ optional hook) inside, name with the domain prefix dropped.

Nesting is **only** justified when the piece is truly exclusive. The litmus test: if it's imported from outside its parent folder, or contains zero parent-specific logic, it isn't exclusive — it's a generic molecule and belongs flat at top-level `components/<Name>/` instead.

This codebase currently has counter-examples left over from the old `sections/` convention that fail this test and should be promoted (tracked for the `/refactor-component` skill, not fixed automatically):

- `CreatureDrawer/sections/{DrawerContent,DrawerHeader,DrawerController}` — cross-imported by `CitizenGrid`, contains zero Creature-specific logic. Belongs at top-level `components/Drawer/`.
- `CreatureEditForm/sections/FormField.tsx` — cross-imported by `CitizenEditForm`. Belongs at top-level `components/FormField/`.

### Component conventions

- `const ComponentName = (props: IProps) => {...}; export default ComponentName;` — function components only, never classes, never `React.FC`.
- Props interface is **always** named `IProps` (not `ComponentNameProps`), defined inline in `index.tsx` (no separate `.types.ts` split file).
- Types imported with `import type` or `import { type X }`.
- Declare `'use client'` explicitly on any component using hooks, refs, or browser APIs — **even though** almost the entire tree already runs client-side (see Client Boundary below). Don't rely on the inherited boundary for new code; several existing components already do and it's a fragility, not a pattern to copy.
- Inter-component communication uses `window.dispatchEvent(new CustomEvent(...))` / `window.addEventListener(...)` (e.g. drawer open/close events) rather than prop-drilling or a global store.

**Import order:** React/Next → types → hooks → child components → handles → styles.

### Icons

Extract inline `<svg>` into `components/Icons/<Name>Icon.tsx`, typed `SVGProps<SVGSVGElement>`, using `stroke="currentColor"`/`fill="currentColor"` to inherit color, `aria-hidden="true"` by default, spreading `{...props}`. Add a barrel `components/Icons/index.ts` exporting each one. Import icons directly from `../Icons`, not through `components/index`.

This is a **new** convention — there is currently no `components/Icons/` folder, and ~15-20 inline SVGs exist across the codebase (several byte-for-byte duplicated, e.g. the eye/pencil/trash icons in both `CreatureCard` and `CitizenCard`). Apply this to new components going forward; migrating the existing inline ones is `/refactor-component` work, not automatic.

---

## CSS Handles Pattern

This project uses a custom `useCssHandles` hook (`hooks/useCssHandles.ts`), inspired by VTEX IO's CSS Handles but **not equivalent to it**: it is a no-op identity mapper — `useCssHandles(['container'])` returns `{ container: 'container' }`. There is **no runtime scoping, hashing, or isolation**. Every class name is a plain global string once SCSS is bundled.

This means collision-avoidance is entirely manual discipline, and it already leaks in places (e.g. a citizen-related component reusing `creature`-prefixed handle names because it was copy-pasted). Pick handle names that won't collide with another component's, and never assume two components can safely share a generic handle name like `container` across different stylesheets without checking.

1. **`handles.ts`** — a `readonly` tuple of camelCase strings, exported default, named `<ComponentName>Handles`:

   ```ts
   const ComponentNameHandles = ['container', 'title', 'content'] as const;
   export default ComponentNameHandles;
   ```

2. **`index.tsx`**:

   ```tsx
   import { useCssHandles } from '@/hooks/useCssHandles';
   import ComponentNameHandles from './handles';

   const ComponentName = () => {
     const handles = useCssHandles(ComponentNameHandles);
     return <div className={handles.container}>...</div>;
   };

   export default ComponentName;
   ```

3. **BEM modifiers** — `applyModifiers(handle, modifier)` or a manual template literal:

   ```tsx
   className={`${handles.drawer}${isOpen ? ` ${handles.drawer}--open` : ''}`}
   ```

   Never append a raw literal class name alongside a handle (e.g. `` `${handles.creatureData} citizenData` ``) — if you need an extra class, add it as a proper handle instead.

4. **SCSS** — `styles/components/<name>.scss` uses the handle names directly as selectors (`.container { ... }`).

---

## Styling Rules

The full styling rules (SCSS architecture, design tokens, theming, typography, mixins, animation) live in `styles/CLAUDE.md` and load when working under `styles/`. Always-on essentials:

- Never use CSS Modules; use CSS Handles with global SCSS in `styles/components/` (camelCase filenames, starting with `@use '../../styles/globals' as *;`). The owning component imports its SCSS.
- Never hardcode hex colors, raw px font-sizes, or raw px spacing/margins — go through the tokens and mixins (read `styles/CLAUDE.md` first when writing or editing SCSS).
- Components write semantic tokens (`$color-*`, `$surface*`) and get both themes (dark default, light "pergaminho") for free; no `#fff`, `white` or `rgba(0,0,0,…)` literals; never add a colored side border to a card.
- When you change a value in `$theme-dark`/`$theme-light`, run `npm run check:forum-tokens` and update the forum mirror (`.forum-frontend/`) together.

---

## Client Boundary

`app/layout.tsx` (a server component) wraps the entire app: `<AuthProvider><AuthGate>{children}</AuthGate></AuthProvider>`. `AuthGate` (`components/AuthGate.tsx`) is a `'use client'` component — meaning the very first client boundary in the tree sits right at the root, and almost everything below it is already part of the client bundle.

This is why several existing components (`Modal`, `CreatureData`, `CreatureCard`, `CitizenCard`, `CreatureEditForm`) use hooks without declaring their own `'use client'` and still work — they inherit the boundary. **Don't rely on this for new components** — declare `'use client'` explicitly wherever hooks/browser APIs are used, so components stay correct even if the boundary structure ever changes.

---

## Database Layer

- Use `connectDB()` from `@/lib/db` — caches the connection globally. Always `await connectDB()` before Mongoose operations in server components/route handlers.
- Models use the singleton pattern: `models.Creature || model<ICreature>('Creature', CreatureSchema)`.
- Type definitions live in `.d.ts` files; sub-interfaces are exported individually (`IStats`, `ICombat`, `IAbilities`, `IActions`, `ISenses`, `IDrops`, etc.); the main interface extends `Document`.
- Services (`services/*.service.ts`) are plain `async function` exports (not classes), standard CRUD shape: `create`, `getAll`, `getBySlug`, `update`, `delete`.
- Note: `db/monsters/` (a live Mongoose model) and `db/creatures/creatures.d.ts` (a parallel type-only file) both exist and get reconciled in places like `CreatureData` via `'in'`-narrowing casts across `ICreature`/`IMonster`. Understand which one a given piece of code means before editing it.

---

## Page Patterns

```tsx
import { connectDB } from '@/lib/db';
import { getSomeData } from '@/services/some.service';
import { notFound } from 'next/navigation';
import SomeOrganism from '@/components/SomeOrganism';

export default async function PageName({
  params,
}: {
  params: Promise<{ slug?: string }>;
}) {
  const { slug } = await params; // Next.js 16: params is a Promise
  await connectDB();
  const rawData = await getSomeData(slug);
  if (!rawData) notFound();

  const serializedData = JSON.parse(JSON.stringify(rawData)); // strip Mongoose document wrapper
  return (
    <main>
      <SomeOrganism initialData={serializedData} />
    </main>
  );
}
```

- Pages are always server components (no `'use client'`), never import SCSS directly, and keep HTML to minimal semantic wrappers (`<main>`, `<section>`) — all real layout/logic lives in the organisms they render.
- `generateMetadata` follows the same await-params-then-connectDB shape when SEO is needed.

---

## Import Conventions

- `@/*` path alias for project-root imports (see `tsconfig.json`).
- Relative imports only within the same component folder (or to a sibling/parent in a nested domain component).
- Services use relative imports to `../db/`, not `@/db/`.

---

## Known Naming Quirks

Small, verified leftovers — useful context before touching these files, not yet fixed:

- `components/CreatureCard/handles.ts` uses a legacy `mc*` handle prefix, left over from before the component was renamed from "MonsterCard".
- `components/CreatureInfo/index.tsx` internally names its component `CombatInfo` (a copy-paste leftover from the actual `CombatInfo` component) — verify actual usage before assuming it's dead code.

---

## Language

- All UI text is in **Brazilian Portuguese (pt-BR)**.
- Comments and identifiers are in **English**.
- RPG stat labels use Portuguese abbreviations: FOR, DES, CON, INT, SAB, CAR.

---

## Related Skills

- `/new-component` — scaffolds a new atom/molecule/organism following everything above.
- `/refactor-component` — migrates an existing component to this pattern. Manual-invocation only (never auto-triggers); run it deliberately, one component at a time.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

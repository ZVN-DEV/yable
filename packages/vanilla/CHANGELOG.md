# @zvndev/yable-vanilla

## 0.4.1

### Patch Changes

- cc3f746: Protect concurrent edits, manual saves and range operations. Column commit overrides now receive the single patch declared by their type. CSV and clipboard text protect formula-like values by default. Use `raw: true` only for trusted text.

  Add nested filter expressions, a composable toolbar, named saved views, independent server group requests and explicit export scopes. Correct selection, paging, pivot measures, formula dependencies and virtual focus. Improve keyboard, touch, RTL, adaptive cards and theme inheritance, and retain vanilla editor changes across blur.

  Use stable column and row IDs when persisting layouts. Multi-measure pivot IDs now distinguish aggregates, so refresh saved layouts that referenced ambiguous generated IDs.

- Updated dependencies [cc3f746]
  - @zvndev/yable-core@0.17.0

## 0.4.0

### Minor Changes

- 2155437: Column alignment, a `data-sorted` hook, and tokens for frosted headers and detail accents.

  **`align` on a column def** (`'left' | 'center' | 'right'`) emits `data-align` on
  that column's header, body, and footer cells, so one declaration replaces a
  per-cell style. Right-aligned body cells also get `font-variant-numeric:
tabular-nums`, which is what numeric columns want. Header labels live in a flex
  wrapper, so the alignment is applied there too rather than through `text-align`
  alone. Supported by both the React and vanilla renderers.

  **`data-sorted="asc|desc"`** on `.yable-th` mirrors `aria-sort` as a plain
  attribute. Highlighting the actively sorted column previously meant
  `:has(.yable-sort-indicator[data-active='true'])`, which reaches into the sort
  indicator's internals. Vanilla footers/headers also gained `data-column-id` on
  footer cells for targeting.

  **New theme tokens**, all defaulting to visual no-ops:
  - `--yable-header-backdrop-filter` (with the `-webkit-` prefix applied for
    Safari) makes a frosted sticky header declarative: pair it with a translucent
    `--yable-bg-header`.
  - `--yable-detail-accent-width` / `--yable-detail-accent-color` draw an inset
    edge on an expanded master-detail panel, tying it to its parent row.

  `createTheme()` gained `headerBackdropFilter`, `detailAccentWidth`, and
  `detailAccentColor`. The themes README now documents the density presets
  (`<Table density>` / `.yable--density-*`), which already replace hand-setting six
  spacing tokens, plus the data-attribute styling hooks.

### Patch Changes

- 2155437: Export `./package.json` from every package. `require.resolve('@zvndev/yable-react/package.json')`
  previously threw `ERR_PACKAGE_PATH_NOT_EXPORTED`, which breaks common
  version-introspection tooling.
- Updated dependencies [2155437]
- Updated dependencies [2155437]
- Updated dependencies [2155437]
  - @zvndev/yable-core@0.16.0

## 0.3.21

### Patch Changes

- Updated dependencies [f9cb3fb]
  - @zvndev/yable-core@0.15.0

## 0.3.20

### Patch Changes

- Updated dependencies [159f339]
  - @zvndev/yable-core@0.14.0

## 0.3.19

### Patch Changes

- Updated dependencies [adbd782]
- Updated dependencies [4edd7d6]
  - @zvndev/yable-core@0.13.0

## 0.3.18

### Patch Changes

- Updated dependencies [3f4a09c]
  - @zvndev/yable-core@0.12.0

## 0.3.17

### Patch Changes

- Updated dependencies [2bb88fe]
  - @zvndev/yable-core@0.11.1

## 0.3.16

### Patch Changes

- Updated dependencies [78bfe7e]
  - @zvndev/yable-core@0.11.0

## 0.3.15

### Patch Changes

- Updated dependencies [0fac269]
  - @zvndev/yable-core@0.10.0

## 0.3.14

### Patch Changes

- Updated dependencies [e8d7e4c]
  - @zvndev/yable-themes@0.4.8

## 0.3.13

### Patch Changes

- Updated dependencies [2499b0a]
  - @zvndev/yable-themes@0.4.7

## 0.3.12

### Patch Changes

- Updated dependencies [b93f8ec]
  - @zvndev/yable-themes@0.4.6

## 0.3.11

### Patch Changes

- Updated dependencies [4a639a3]
  - @zvndev/yable-core@0.9.0

## 0.3.10

### Patch Changes

- Updated dependencies [001095b]
  - @zvndev/yable-core@0.8.0
  - @zvndev/yable-themes@0.4.5

## 0.3.9

### Patch Changes

- Updated dependencies [fa568ba]
  - @zvndev/yable-themes@0.4.4

## 0.3.8

### Patch Changes

- Updated dependencies [8b5769b]
  - @zvndev/yable-themes@0.4.3

## 0.3.7

### Patch Changes

- 1fb16cf: Add flex column sizing and `table.sizeColumnsToFit(width)` so visible columns can fit a target table width while respecting hidden columns and min/max bounds.
- Updated dependencies [1fb16cf]
  - @zvndev/yable-core@0.7.0

## 0.3.6

### Patch Changes

- Updated dependencies [be37e08]
  - @zvndev/yable-core@0.6.2

## 0.3.5

### Patch Changes

- Updated dependencies [27ccad8]
  - @zvndev/yable-core@0.6.1

## 0.3.4

### Patch Changes

- Updated dependencies [2c2cf24]
  - @zvndev/yable-themes@0.4.2

## 0.3.3

### Patch Changes

- Updated dependencies [865e068]
  - @zvndev/yable-core@0.6.0

## 0.3.2

### Patch Changes

- Updated dependencies [a14b2ab]
  - @zvndev/yable-core@0.5.1

## 0.3.1

### Patch Changes

- Updated dependencies [0f94142]
  - @zvndev/yable-core@0.5.0
  - @zvndev/yable-themes@0.4.1

## 0.3.0

### Minor Changes

- Security hardening, accessibility, export utilities, type safety, and test coverage improvements.

  ### Security
  - Prototype pollution guard on `getDeepValue` (blocks `__proto__`, `constructor`, `prototype`)
  - URL allowlist validation in `CellLink` (only `http:`, `https:`, `mailto:`, `tel:`)
  - Formula length limit (10,000 chars) in formula parser
  - CSV formula injection mitigation in `exportToCsv`

  ### Added
  - `exportToCsv()` and `exportToJson()` export utilities with full RFC 4180 compliance
  - `ariaLabel` prop on React `<Table>` component
  - `aria-live` region for sort/filter/page change announcements
  - `aria-selected` and `aria-expanded` on table rows
  - TanStack Table migration guide (`docs/MIGRATION.md`)

  ### Changed
  - Table constructor is now fully typed (eliminated ~90 `any` casts)
  - ESLint `no-explicit-any` escalated to error (remaining `any` count: 22)
  - 127 new tests (722 total), covering security, accessibility, export, virtualization, clipboard, and error boundary

### Patch Changes

- Updated dependencies
  - @zvndev/yable-core@0.3.0
  - @zvndev/yable-themes@0.3.0

## 0.2.1

### Patch Changes

- 7d0ffa2: Gold-standard hardening sprint.
  - Security: tighten CSS value sanitization in `createTheme()` to strip all four structural CSS characters (`{`, `}`, `;`, `:`) — previously only `{};` were stripped, leaving an `a: b` injection vector.
  - Error handling: prefix 11 production error sites with `[yable E###]` codes. Canonical reference at `docs/errors.md`.
  - Build: declare `sideEffects: false` on all public packages for better tree-shaking.
  - Types: enable `noUncheckedIndexedAccess` repo-wide and fix surfaced index-access paths.
  - Testing: +5 property-based fuzz tests for the formula parser, +19 vanilla renderer XSS tests, +33 theme sanitizer tests, shared `makeTableState` fixture factory.
  - CI: parallel workflow with lint / typecheck / build / test (Node 20 and 22 matrix) / size-limit / audit jobs.
  - Release engineering: changesets with fixed-group versioning across all four packages, canary channel on merge-to-main, stable on tag.
  - Docs: SECURITY, CODE_OF_CONDUCT, CHANGELOG, FLAGS, docs/errors.md, and full truth-audit of README / AGENTS / FEATURES / CONTRIBUTING / landing page (removed stale "coming soon" markers on features that already ship).

- Updated dependencies [7d0ffa2]
  - @zvndev/yable-core@0.2.1
  - @zvndev/yable-themes@0.2.1

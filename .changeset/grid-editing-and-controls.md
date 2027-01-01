---
'@zvndev/yable-core': minor
'@zvndev/yable-react': minor
'@zvndev/yable-vanilla': patch
'@zvndev/yable-themes': minor
---

Protect concurrent edits, manual saves and range operations. Column commit overrides now receive the single patch declared by their type. CSV and clipboard text protect formula-like values by default. Use `raw: true` only for trusted text.

Add nested filter expressions, a composable toolbar, named saved views, independent server group requests and explicit export scopes. Correct selection, paging, pivot measures, formula dependencies and virtual focus. Improve keyboard, touch, RTL, adaptive cards and theme inheritance, and retain vanilla editor changes across blur.

Use stable column and row IDs when persisting layouts. Multi-measure pivot IDs now distinguish aggregates, so refresh saved layouts that referenced ambiguous generated IDs.

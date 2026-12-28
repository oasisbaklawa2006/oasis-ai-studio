# Product knowledge staff journey — Step 1 UX audit (report only)

**Date:** 2026-12-28 (IST)  
**Goal:** A new staff member should add a correct product in under two minutes with human approval before publish.  
**Scope:** AI Studio routes for product authoring and cleanup (no Core migrations in this work item).  
**Method:** Static route map + existing page-by-page audit (`docs/AI_STUDIO_V2_PAGE_BY_PAGE_AUDIT.md`), Fast Create / Full Editor source review, and overlap with Data Correction.  
**PR #352:** Left unchanged (media AI cleanup is a separate lane).

## Executive summary

| Area | Verdict | Blocker for “under 2 minutes” |
| --- | --- | --- |
| Entry & navigation | Confusing | Multiple create paths (Fast Create, Full Editor, Menu upload, Central slide-out) with no single canonical staff story |
| Fast Create (pre-change) | Dense single screen | Photo deferred to post-approval; category + “Fill defaults” + sale fields on one page |
| Full Editor | Powerful but wide | Up to 12 tabs; validation summary does not link each blocker to its tab |
| Data Correction | Overlaps quality | Similar filters (price, photo) but different mental model than “product knowledge brain” |
| Publish path | Governed | Correct — drafts → Approval Inbox; no silent publish |

This PR adds a **guided Fast Create stepper**, explicit **suggestion accept/edit** affordances, and a dedicated **Product quality queue** with bulk HSN/GST apply (operator-entered values only).

---

## Screen-by-screen findings

### Dashboard `/`

- **Confusing:** “Create Hamper” / “Prepare Label” shortcuts lead to `CapabilityUnavailable` pages.
- **Duplicate noise:** Static “Planned” AI cards and empty catalogue panel.
- **Missing check:** No single “Add product (guided)” hero when that is the primary staff task.

### Products `/products`

- **Confusing:** Production-department filter options do not align with all Oasis product-line labels in category defaults.
- **Duplicate entry:** Fast Create, Full editor, row actions, and Central’s parallel product UI (documented in product-authoring audit).
- **Dead end:** Search with alias RPC failure shows fallback message but no link to fix aliases.

### Fast Create `/products/new/fast` (baseline before guided UX)

- **Confusing:** Sale type, intake modes, name, category, packaging, prices, and suggestions split across two columns; “Fill defaults” vs “Refresh code” as separate mental steps.
- **Duplicate entry:** Same facts re-entered in Full Editor after handoff.
- **Dead end:** Hero image intentionally post-approval — copy says “step 2” but route is separate (`/products/new/fast/media`).
- **Missing checks:** Category default could inherit Arabic-sweets tax/storage when `Other / General` or wrong line selected; duplicate name not surfaced before save (blocked at RPC if configured).
- **Risk:** HSN/GST shown as category **suggestions** — must stay labeled as requiring compliance review (never auto-canonical).

### Full Editor `/products/new`, `/products/:id`

- **Confusing:** Not a linear wizard; specialist tabs hidden until opened.
- **Duplicate entry:** Re-type Fast Create handoff fields; contributor vs admin required field sets differ without upfront role explanation.
- **Missing checks:** Compliance AI panel exists but is not wired on all create paths; readiness summary does not deep-link per missing field.

### Menu upload `/admin/import/category-1`

- **Confusing:** Technical CSV flow vs “I have a photo and a name”.
- **Missing check:** Staged rows vs live products — easy to confuse with published catalogue.

### Media `/media` and `/media/review`

- **Confusing:** Upload here vs Fast Create deferred photo vs Product `/id/media`.
- **Missing check:** No crop/preset workbench; promotion flag off by design.

### Data Correction `/data-correction`

- **Overlap:** Already filters missing price, photo, MOQ, category.
- **Gap:** No duplicate-name lane; no bulk GST/HSN; “reviewed” tick is browser-local only.

### Approval Inbox `/approvals`

- **Correct gate:** Human approval before master acceptance — keep as publish authority checkpoint.

### Buyer Backend Readiness `/admin/buyer-backend-readiness`

- **Confusing title:** Sounds like Buyer App; it is Core read-only readiness.

### Capability-deferred routes

- Hampers, Labels, Label queue, Tags (partial): **dead ends** by design until Core contracts exist — remove from staff “happy path” messaging.

---

## Cross-cutting issues

1. **Two brains:** Central slide-out product form (47 fields, prefilled HSN/GST) vs AI Studio Fast Create (draft-only) — staff training must pick one intake path per role.
2. **Never invent commercial facts:** Prices, HSN, GST, and weights must be operator- or evidence-backed; AI may suggest category copy and aliases only where governed.
3. **Core dependencies (list only — no SQL here):**
   - Barcode label rows in authority bundle for full duplicate-barcode queue coverage.
   - Governed bulk update RPC if direct `products` updates are tightened by RLS.
   - Compliance approval persistence for GST/HSN canonical status.

---

## What this change set adds (Steps 2–3)

| Deliverable | Route / module |
| --- | --- |
| Guided photo → name → suggestions → draft | `/products/new/fast` stepper + `SuggestionField` |
| Quality queue | `/products/quality-queue` |
| Tests | `guidedFastCreateFlow.test.ts`, `productQualityQueue.test.ts` |

Screenshots for verification are captured under `/opt/cursor/artifacts/` after local UI pass.
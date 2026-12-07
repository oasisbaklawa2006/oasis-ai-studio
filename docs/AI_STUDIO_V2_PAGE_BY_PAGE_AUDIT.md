# AI Studio v2 — Page-by-page audit and alignment plan

**Mission:** `APPVERSE-AI-FINAL-02` · `ai-studio-v2-ux-20261208`  
**Control:** Central #725  
**Audited source:** `a013864463225ce2193dc81d9c7beb7b71f07340`  
**Scope:** AI Studio-owned routes and authoring workflows listed in Central #725.  
**Method:** static source, route, authority, and test review. The live deployment previously reported the same build SHA. No authenticated live walkthrough was possible in this environment because `TEST_STUDIO_EMAIL` and `TEST_STUDIO_PASSWORD` are not configured.  
**Visual gate:** the issue requires a page-level Figma/reference pack before visual implementation. The Quiet Arabian Luxury token brief is recorded, but the page-level pack is still unlinked. Therefore this audit records visual fixes without changing CSS, theme configuration, page layout, or component styling.

## Page-by-page audit

### Dashboard `/`

- **Planned behavior:** One clear route into active product, media, and catalogue work; draft/readiness
  signals based on live authority; only usable actions presented as actions.
- **Current build:** Built. Product/media counts are queried. Catalogue count is hard-coded as `0`; “Active
  Catalogues” is hard-coded “On hold”; recent catalogues is always empty because `recent` is set to `[]`; four
  AI capability cards are static “Planned” notices.
- **Gap:** Quick actions “Create Hamper” and “Prepare Label” lead to capability-unavailable screens. The
  recent-catalogue panel and placeholder AI cards add noise; a future “Open” link would target a detail route
  that is also unavailable.
- **Exact fix:** After the reference pack is attached, remove or replace unavailable shortcuts with working
  destinations; remove empty/static panels or bind them to authoritative data; keep draft/readiness facts
  distinct from published counts. No authority changes.

### Products `/products`

- **Planned behavior:** Search and filter by Oasis categories and subcategories; clear
  draft/published/readiness state; direct Fast Create, full-edit, and existing-product entry points.
- **Current build:** Built. Search, SKU/class/department/UOM/MOQ/readiness/label filters and sorting exist.
  Fast Create and Full Editor links are present. Production-department options include Arabic sweets, fusion
  sweets, chocolates/confectionery, dragees, seasoned nuts/mixes, and bakery.
- **Gap:** Category defaults also include “Dates & Chocolate” and “Gift Hampers”, but the
  production-department filter does not expose those as distinct choices. Department and product-line concepts
  can be confused. Adding persisted enum values without confirming the owning Core contract would be unsafe.
- **Exact fix:** Reconcile filter labels/options to the existing canonical category/subcategory contract;
  expose an Oasis product-line filter separately from production department if the contract supports it. Route
  any new persisted taxonomy value through Core #675. Keep current direct entry points.

### Fast Create `/products/new/fast`

- **Planned behavior:** Short, progressive, reviewable draft flow; category defaults and SKU aid reduce
  typing; user reviews suggestions before creating a draft; no publish side effect. Categories should map to
  Oasis product lines, with no generic placeholder taxonomy.
- **Current build:** Built as a single-screen draft form with category, product/sale fields, image upload
  where required, editable suggestions, SKU resolution, and multimodal intake. Draft is preserved in session
  storage; create action saves a product draft and hands values to Full Editor.
- **Gap:** Category options include `Other / General`, and the empty draft defaults to Baklawa / Arabic
  Sweets. An unclassified product can inherit Arabic-sweets defaults unless the operator notices and changes
  it. “Generate suggestions” and “Refresh SKU” are also separate actions; required fields vary by sale type.
  No authenticated flow metrics were available.
- **Exact fix:** Replace the generic option/default with explicit Oasis product-line choices and an
  unclassified/needs-classification state that cannot silently receive category-derived tax or storage facts.
  Keep SKU guard, session draft, editable suggestions, and draft-only save. Confirm any new persisted mapping
  with Core #675; do not change catalogue-ai-copy.

### Full Editor `/products/new`, `/products/:id`

- **Planned behavior:** Progressive disclosure: identity and core commercial/compliance facts first;
  specialist metadata only when relevant; autosave resilience; precise validation and explicit readiness
  gates.
- **Current build:** Built. Create/edit uses `ProductEdit`; specialist tabs are collapsed until opened or
  deep-linked. Tabs cover Identity, UOM/MOQ, Media (edit), Private Label, Customisation, Dimensions, Frozen,
  BOM, Business Rules, Compliance, Ops Notes, and Product Truth, conditionally shown by identity/class/role.
  Local draft recovery, validation summary, tab deep links, save/submit paths, and catalogue-ready gate exist.
- **Gap:** It is a broad 12-domain editor rather than a linear wizard. Missing fields are summarized at the
  top, but the summary does not itself show the owner tab per missing item. Required fields and visible tabs
  vary by role and product class; avoid describing all 12 as always visible on create.
- **Exact fix:** Keep authority and role rules intact. After visual reference, add a compact
  progress/readiness index that links each blocker to its owning tab; retain specialist disclosure and
  existing `?tab=` deep links. Do not loosen save or catalogue-ready validation.

### Media Library `/media`

- **Planned behavior:** Product-associated upload, safe preview/crop/aspect presets, clear asset state,
  source-preserving photography workflow, and explicit promotion readiness.
- **Current build:** Built for media listing, upload, camera/gallery file selection, URL submission, metadata
  (type/angle/product/alt text), and preview. Contributor uploads use private staging and submit governed
  drafts; other authorized paths may write approved media.
- **Gap:** No crop/aspect preset workbench or wired AI image generation/enhancement is evidenced. Preview is
  not an editorial, product-preserving transformation tool. Write behavior depends on role and the media
  governance/promotion gate.
- **Exact fix:** Keep private staging, approval flow, source binding, and
  `VITE_MEDIA_PROMOTION_ENABLED=false`. After reference review, add only UI affordances supported by the
  existing backend contract; do not enable promotion or add a provider.

### Media Review `/media/review`

- **Planned behavior:** Reviewer-only queue with pending/approved/rejected state, product identity, preview,
  decision reason, and clear blocked/ready state.
- **Current build:** Built and wrapped in `CatalogueReviewerGate`. Pending, approved, and rejected tabs exist;
  approval/rejection checks fail closed for unavailable or blocked submissions.
- **Gap:** Approval availability is contract/flag-gated. This is a review desk, not image generation or a
  public promotion control. Live queue behavior was not authenticated in this run.
- **Exact fix:** Retain reviewer authority and fail-closed status. After reference review, make blocked
  reasons and decision requirements easy to scan; do not bypass approval or promotion gates.

### Catalogue Source Intake `/catalogues`

- **Planned behavior:** Stage source documents/rows for review without creating product truth or publishing
  commerce data.
- **Current build:** Built with Review Source and Stage Document tabs; page copy and repository contract state
  intake cannot create products or publish. Input validation rejects malformed/empty entries and caps a
  submission at 500 entries.
- **Gap:** JSON-oriented staging is technical for catalogue operators; staged source evidence can be confused
  with an authored/approved product.
- **Exact fix:** Keep source intake clearly separate from Product Master and publication. After reference
  review, clarify the staged/review state and link to the correct next owner-controlled review flow; do not
  add create/publish behavior here.

### Print Catalogue Builder `/admin/catalogue-builder`

- **Planned behavior:** Assemble a catalogue from governed products, validate visibility/prices, preview
  output, and export a PDF from a frozen snapshot.
- **Current build:** Built with product selection, composition preview, WhatsApp preview, print templates, and
  PDF export from a frozen snapshot. The same frozen snapshot produces matching PDF hashes in the regression
  test. Each new export creates a snapshot with its own version and timestamp metadata. Public share resolver
  is explicitly reported as not deployed.
- **Gap:** The public sharing path is unavailable; export and share states need to remain distinct. A
  printable/exportable catalogue is not proof that a public catalogue route is live.
- **Exact fix:** Keep print/export usable only under its existing readiness checks. Label public sharing as
  unavailable until the owning contract is released; do not create a parallel public catalogue service.

### Catalogue Product AI Studio `/admin/catalogue-product-studio`

- **Planned behavior:** Govern copy and media prompts as drafts; separate Product Master facts from generated
  content; require review/approval before external use.
- **Current build:** Built with five workflow tabs: Complete Truth, Content, Language, Media, Preview &
  Approval. Draft save/submit/approve/reject and version history exist. Copy generation is delegated to the
  governed catalogue AI service; image prompts are text-only. Export/copy is disabled until approved and
  complete.
- **Gap:** The page contains several sequential states and keeps generation, draft save, submission, and
  approval as distinct actions. The image panel explicitly says generation/enhancement is not wired.
- **Exact fix:** Preserve the v48 service boundary and approval gate. After reference review, simplify the
  sequence and status explanation without changing prompts, request/response contracts, provider keys, or
  publishing behavior. Route any service requirement to its owner.

### Hampers `/hampers`

- **Planned behavior:** Governed hamper composition and BOM management when a supported persistence contract
  exists.
- **Current build:** Route exists but currently renders `CapabilityUnavailable` because hamper persistence
  tables are unavailable.
- **Gap:** Dashboard presents “Create Hamper” as an active shortcut despite the page being unavailable.
- **Exact fix:** Keep the route fail-closed; remove or relabel the shortcut after reference review. Any
  persistence/schema work belongs with Core, not this mission.

### Labels `/labels`

- **Planned behavior:** Governed label preparation and review using approved product facts.
- **Current build:** Route exists but currently renders `CapabilityUnavailable` because label/nutrition tables
  are unavailable. `/label-queue` is likewise unavailable.
- **Gap:** Dashboard presents “Prepare Label” as an active shortcut, which promises an action the route cannot
  perform.
- **Exact fix:** Keep the route fail-closed; remove or relabel the shortcut after reference review. Route
  required data/schema contracts to Core.

### Operator Inbox `/admin/operator-inbox`

- **Planned behavior:** AI Studio may interpret inbound messages and surface suggestions; Core remains the
  transaction authority.
- **Current build:** Built as an inbound WhatsApp/operator review surface with resolver and order-draft
  support. It is gated as a testing/admin page.
- **Gap:** This is adjacent to operations and sales-order drafting, outside the visual redesign’s
  product-authoring/media/catalogue core. The app must not become order, dispatch, finance, or inventory
  authority.
- **Exact fix:** Do not alter this workflow in this PR. Keep it read/interpretation/draft-only and route any
  transactional or operational contract changes to Core/Mission Control.

### Buyer Backend Readiness `/admin/buyer-backend-readiness`

- **Planned behavior:** Read-only display of Core-owned buyer readiness facts and owner-data gaps; no checkout
  or commercial authority in Studio.
- **Current build:** Built as a read-only readiness dashboard with Core facts, owner-data queue, and
  product-editor deep links. Page copy states it does not receive token material, cost/margin data, or
  customer PII.
- **Gap:** It is an administrative readiness tool rather than a buyer storefront; its location and title may
  be mistaken for Buyer App functionality.
- **Exact fix:** Keep this page read-only; use explicit “read-only/Core facts” language and avoid checkout or
  activation mutations. Route contract gaps to Core #675.

## Cross-page findings and ownership

| Finding | Owner | Disposition |
| --- | --- | --- |
| Quiet Arabian Luxury fonts and tokens | AI Studio UI | **Blocked on page-level Figma/reference pack** for visual implementation. The requested token brief is captured in Central #725. |
| Dashboard dead/unavailable shortcuts and placeholder panels | AI Studio UI | Candidate safe UX cleanup after reference review; preserve unavailable backend routes as fail-closed. |
| Product-line filter reconciliation | AI Studio UI + Core contract | Reuse verified category/subcategory values; Core #675 owns any new persisted taxonomy contract. |
| Full Editor blocker navigation | AI Studio UI | Add tab-linked readiness affordance without changing save validation. |
| AI product copy | Catalogue AI service owner | Frozen at v48; no code, key, prompt, version, or deployment changes. |
| Media promotion/provider operations | Core/media authority | Keep `VITE_MEDIA_PROMOTION_ENABLED` off; no provider setup, storage contract change, or production promotion. |
| Hampers/labels persistence | Core | Current routes remain unavailable until Core contracts exist. |
| Operator Inbox/order-draft authority | Core / Mission Control | No transactional, dispatch, finance, or inventory expansion in this ASM. |
| Buyer checkout/storefront | Buyer / Core | No checkout route exists in AI Studio; outside scope. |

## Design and protection baseline

- Current `src/index.css` imports Cormorant Garamond and Inter and defines teal primary/sidebar tokens. It does not yet use Libre Caslon Text, Hanken Grotesk, espresso primary contrast, or the requested cream/champagne palette.
- `src/features/mediaReadiness/exactProductEnhancement.ts` defines source-bound preservation for packaging text/artwork, product geometry, piece count, logo artwork, and product color. It forbids regeneration/replacement, geometry/count/color changes, adding/removing text, hallucinated contents, logo replacement, inpainting, generative fill, and new-scene replacement.
- Enhancement output policy requires review-candidate-only output and forbids direct publish. The implementation comments state this lane has no real image editing/generation provider; tests use fixtures/mocks.
- Repository `.ai-intent/APP_AI_STUDIO_INTENT.md` excludes dispatch, finance, invoicing, and warehouse execution. `AGENTS.md` reserves Core transactional authority and migrations to `oasis-supabase-core`.
- No public checkout route is registered. `/c/:slug` renders a capability-unavailable screen. No public discount banner or active public catalogue path was found in the reviewed route/page code; this is a source audit, not a complete authenticated runtime census.

## Planned execution after reference pack

1. Attach page-level Figma/reference pack to Central #725.
2. Implement the visual token replacement and approved page-level layout changes in AI Studio only.
3. Implement dashboard/navigation cleanup and blocker-to-tab affordances after visual review; preserve role gates, draft semantics, SKU validation, catalogue-ready gates, media approvals, v48 boundary, and frozen Core contract.
4. Run typecheck, lint, Vitest, and the read-only Playwright audit against an exact approved deployment/build. Authenticated Playwright is currently unavailable because this environment has no Studio test credentials. Do not set `PRODUCT_AUTHORING_SAVE=1`.
5. Return exact-head CI and unresolved Core/Central/Buyer items to Central #725. No production deployment is authorized by this mission.

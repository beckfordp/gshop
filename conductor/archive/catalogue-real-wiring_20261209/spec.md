# Spec: catalogue-real-wiring (gluon ADM-19, US-28.9)

Written during the admin-plan one-shot (no approval round; choices logged in
gluon `plans/admin/oneshot-decisions.md`).

## Overview
The Admin Catalogue section stops simulating: edit copy and image, retire and
restore, and search all go to catalog-service (operator token). The storefront
renders each product's catalogue `imageUrl`/`imageAlt` with a placeholder
fallback, so gshop's hard-coded image list goes away.

## Functional Requirements
1. `catalogClient`:
   - `CatalogItem` gains optional `imageUrl`, `imageAlt`, `status` (optional
     because gluon-local's Rust port omits them).
   - `list({limit, offset, status?, q?})` adds those params only when given.
   - `get(id)` returns `CatalogDetail` (adds `longDescription`).
   - `update(id, body)` is a PATCH with the token; `status` omitted means
     unchanged; errors carry the service text.
   - `create` accepts `longDescription`/`imageUrl`/`imageAlt`.
2. `catalogImages.ts`: a session-memoised SKU → `{url, alt}` map read from
   `GET /catalogs?status=all` (pages of 100; retired products still appear in
   carts and order history). A failure is not cached. `useCatalogImage(sku)`
   is the hook.
3. `WatchArt({sku, name, size, image?})`:
   - An `image` prop wins; otherwise the hook looks the SKU up.
   - With no image, a placeholder `role="img"` labelled with the product name.
   - `alt` comes from `imageAlt`, falling back to the name.
   - The Catalog screen passes each item's image directly.
4. `catalogueEdits.ts`: `saveProduct(id, details)` is a PATCH with full
   details and status unchanged. `setProductStatus(id, status)` GETs the
   current details, then PATCHes them with `status`, because PATCH replaces
   the whole entry.
5. Admin Catalogue section:
   - **List:**
     - The list comes from the server: `status` select (default active) and
       a search box submitted with Enter or **Search** (`q`, ADM-18),
       `limit` 100.
     - The count reads "N of TOTAL products" (`X-Total-Count`).
     - Stock is joined by SKU as before.
     - Thumbnails come from `imageUrl`.
   - **Form fields:** SKU (add only), Name, Tagline (`description`), Long
     description, Price, Initial stock (add only), Image URL, Image alt text.
   - **Form validation** mirrors CatalogRules:
     - name required
     - price > 0
     - image URL https and ≤ 2048
     - alt required with a URL, ≤ 300, and not allowed without a URL
   - **Edit:** loads `GET /catalogs/{id}` first (to get the long
     description); saving errors keep the form open with the service message.
   - **Retire/restore:**
     - Retire keeps the confirm step; both are real.
     - The row updates, or leaves the list when it no longer matches the
       filter.
     - Errors are shown on the row.
   - **Create:** add (ADM-17) also sends copy and image; the image note is
     removed.
   - **Banner:** the prototype banner goes; the "simulated" tag goes.
6. Remove `catalogueMock.ts`, `watchImages.ts` and their tests. `NewProduct`
   moves to `productCreation.ts`.
7. README: Admin Catalogue and image source updated.

## Acceptance Criteria
- Vitest:
  - client URL/body/header shapes
  - `catalogImages` (paging, memo, failure retry)
  - `WatchArt` (prop, lookup, placeholder)
  - `catalogueEdits`
  - admin: server search/status, edit with long description and image,
    validation, retire/restore with filter, write errors
  - Catalog screen renders catalogue images
- Live `scripts/verify-catalogue-real-wiring.sh`: real clients against the
  Scala catalog-service (sbt) and gluon-local inventory (port-forward).
  Create with copy and image, then get, edit, retire (gone from the active
  list, kept in `status=all`), restore, search, and the image map. Cleans up
  the stock records it creates.
- lint, format, typecheck, tests, build all green.

## Out of Scope
- Product overlay (ADM-20).
- `bin/verify-catalogue-admin` (ADM-21).
- Rust port parity.
- Pagination beyond 100 in admin.

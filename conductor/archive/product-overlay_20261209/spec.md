# Spec: product-overlay (gluon ADM-20, US-28.10)

Written during the admin-plan one-shot (no approval round; choices logged in
gluon `plans/admin/oneshot-decisions.md`).

## Overview
Clicking a product picture on the Catalog screen opens an overlay with a large
image, name, tagline, price and the long description from
`GET /catalogs/{id}`.

## Functional Requirements
1. Each card's picture is a button labelled "View details for <name>".
2. `ProductOverlay({ catalogId, name, onClose })`:
   - It is a `role="dialog"` with `aria-modal`, labelled by its heading.
   - While loading it shows the name and "Loading…". On a failed read it
     shows the service's error and a **Retry**.
   - Content:
     - a large image (catalogue `imageUrl`/`imageAlt`, placeholder when
       there is none)
     - the name
     - the tagline
     - the price
     - the long description (blank-line-separated paragraphs), or "No
       further description." when there is none
3. Accessibility: the same pattern as the Checkout auth dialog.
   - Focus moves to the Close button on open.
   - Tab and Shift+Tab cycle inside the dialog.
   - Esc, Close and a backdrop click all close it.
   - Focus returns to the picture that opened it.
4. No add-to-cart inside the overlay; the card keeps its button.

## Acceptance Criteria
- Vitest:
  - opens from a picture, with the details fetched
  - paragraphs render
  - placeholder and missing-description cases
  - error + Retry
  - Esc, Close and backdrop close it
  - focus moves in, cycles and returns
- The live verify script extends `verify-catalogue-real-wiring.sh`'s client
  check: `get` returns the long description. The overlay itself is covered
  by component tests; the ADM-21 browser-free script covers the services.
- lint, format, typecheck, tests, build all green.

## Out of Scope
Overlay in the cart or order screens; deep links; add-to-cart in the overlay.

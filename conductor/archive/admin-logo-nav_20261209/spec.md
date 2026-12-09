# Spec: admin-logo-nav_20261209

## Overview
From Admin, the gshop logo (header wordmark) is the only way back to the shop.

## Functional Requirements
- FR1: the header wordmark is a link named "gshop" that opens the Catalog.
- FR2: on the Admin screen the header nav (Back to Catalog, View Cart, Order History) is hidden;
  the logo is the way back.
- FR3: in the checkout flow (checkout, confirmation) the wordmark stays plain text, as the nav
  and Admin link are hidden there today.
- FR4: other screens keep their nav buttons; the logo also works there.

## Acceptance Criteria
- App tests cover FR1–FR4; `npm test`, lint, typecheck green.

## Out of Scope
- Routing/URLs; the Admin entry link itself.

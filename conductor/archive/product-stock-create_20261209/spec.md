# Spec: product-stock-create (gluon ADM-17, US-28.7)

## Overview
Creating a product from the Admin Catalogue section creates it in catalog-service and then its stock record in inventory-service (ADR 0032).

## Functional Requirements
1. `catalogClient.create(input)`: POST /catalogs with `Authorization: Bearer ${OPERATOR_TOKEN}`; 201 → CatalogItem; 400/401/409 → `CatalogClientError` carrying the service's `error` text (e.g. SKU already exists).
2. `inventoryClient.create(sku, quantityAvailable)`: POST /inventorys; 201 → InventoryItem; 409 → look up `list(sku)` and return the existing record.
3. `productCreation.ts`: `createProduct(newProduct)` → catalog create (failure throws, nothing created) then stock create; returns `{ product, stock }` or `{ product, stockError }`, never rolling back. `ensureStockRecord(sku, qty)` is the retry.
4. Catalogue section: the Add form calls `createProduct` (no longer catalogueMock.create); a new row shows real stock, or "No stock record" + the error + a **Create stock record** button (also shown for any existing product lacking a record, with quantity 0).
5. Edit/retire stay simulated (ADM-19); the prototype banner says create is real.

## Acceptance Criteria
- Vitest: client request shape (token header, bodies), error mapping, 409-as-exists; orchestration success / stock-failure / catalog-failure; UI create success, partial failure + retry, retry for an existing row.
- Live check `scripts/verify-product-stock-create.sh` (or extend an existing one) against local catalog + inventory: create → both records; existing-SKU stock POST → treated as exists.
- lint, typecheck, tests, build green.

## Out of Scope
Edit/retire/image wiring (ADM-19), storefront changes, inventory auth, outbox.

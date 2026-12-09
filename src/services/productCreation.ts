// SPDX-License-Identifier: MIT
// Product creation creates its stock record (gluon ADR 0032, ADM-17): gshop
// orchestrates catalog-service then inventory-service. A failed catalogue step
// creates nothing and throws; a failed stock step keeps the product (no
// rollback) and reports the error, so the operator can retry with
// `ensureStockRecord`, which is safe to repeat (inventory 409 = exists).

import { catalogClient, type CatalogItem } from './catalogClient';
import type { NewProduct } from './catalogueMock';
import { inventoryClient, type InventoryItem } from './inventoryClient';
import { errorMessage } from '../lib/format';

export type ProductCreation =
  { product: CatalogItem; stock: InventoryItem } | { product: CatalogItem; stockError: string };

export function ensureStockRecord(sku: string, quantityAvailable: number): Promise<InventoryItem> {
  return inventoryClient.create(sku, quantityAvailable);
}

export async function createProduct(input: NewProduct): Promise<ProductCreation> {
  // Image fields are wired with the rest of the copy/media in ADM-19.
  const product = await catalogClient.create({
    name: input.name,
    description: input.description,
    priceCents: input.priceCents,
    sku: input.sku,
  });
  try {
    return { product, stock: await ensureStockRecord(product.sku, input.initialStock) };
  } catch (error) {
    return { product, stockError: errorMessage(error) };
  }
}

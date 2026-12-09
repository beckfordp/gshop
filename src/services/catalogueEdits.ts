// SPDX-License-Identifier: MIT
// Admin catalogue edits (gluon ADM-19). PATCH /catalogs/{id} replaces the
// whole copy (omitted optional fields are cleared), so a status change first
// reads the entry and re-sends its copy — the list leaves out
// `longDescription`, which would otherwise be wiped.

import {
  catalogClient,
  type CatalogCopy,
  type CatalogDetail,
  type CatalogStatus,
} from './catalogClient';

/** Saves edited copy; `status` is omitted, so it stays as it was. */
export function saveProduct(id: string, copy: CatalogCopy): Promise<CatalogDetail> {
  return catalogClient.update(id, copy);
}

/** Retires or restores, keeping the current copy. */
export async function setProductStatus(id: string, status: CatalogStatus): Promise<CatalogDetail> {
  const current = await catalogClient.get(id);
  return catalogClient.update(id, {
    name: current.name,
    description: current.description,
    priceCents: current.priceCents,
    longDescription: current.longDescription ?? null,
    imageUrl: current.imageUrl ?? null,
    imageAlt: current.imageAlt ?? null,
    status,
  });
}

// SPDX-License-Identifier: MIT
// Product images come from the catalogue (`imageUrl`/`imageAlt`, gluon
// ADM-12/13). Screens that only know a SKU (cart, checkout, order history)
// look it up here: one SKU → image map per session, read from
// `GET /catalogs?status=all` (retired products still appear in old orders).
// A failed load isn't remembered, so a later render retries.

import { useEffect, useState } from 'react';
import { catalogClient } from './catalogClient';

export interface CatalogImage {
  url: string;
  alt: string;
}

const PAGE_SIZE = 100;

let images: Promise<Map<string, CatalogImage>> | null = null;

async function fetchAll(pageSize: number): Promise<Map<string, CatalogImage>> {
  const map = new Map<string, CatalogImage>();
  let offset = 0;
  for (;;) {
    const { items, total } = await catalogClient.list({ limit: pageSize, offset, status: 'all' });
    for (const item of items) {
      if (item.imageUrl) {
        map.set(item.sku, { url: item.imageUrl, alt: item.imageAlt || item.name });
      }
    }
    offset += items.length;
    if (items.length === 0 || offset >= total) {
      return map;
    }
  }
}

export function loadCatalogImages(pageSize = PAGE_SIZE): Promise<Map<string, CatalogImage>> {
  if (!images) {
    images = fetchAll(pageSize).catch((error: unknown) => {
      images = null;
      throw error;
    });
  }
  return images;
}

/** Test hook: forget the session map. */
export function resetCatalogImages(): void {
  images = null;
}

/** `undefined` while loading, `null` when the SKU has no image (or loading
 * failed, or `sku` is null), else the image. */
export function useCatalogImage(sku: string | null): CatalogImage | null | undefined {
  const [image, setImage] = useState<CatalogImage | null | undefined>(
    sku === null ? null : undefined,
  );
  useEffect(() => {
    if (sku === null) {
      return;
    }
    let live = true;
    loadCatalogImages().then(
      (map) => live && setImage(map.get(sku) ?? null),
      () => live && setImage(null),
    );
    return () => {
      live = false;
    };
  }, [sku]);
  return image;
}

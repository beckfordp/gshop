// SPDX-License-Identifier: MIT
// Live half of scripts/verify-catalogue-real-wiring.sh (gluon ADM-19): the
// real gshop clients against a running catalog-service and inventory-service.
// Prints `CREATED_STOCK <id>` for each stock record so the shell cleans up.

import { catalogClient } from '../../src/services/catalogClient';
import { inventoryClient } from '../../src/services/inventoryClient';
import { createProduct } from '../../src/services/productCreation';
import { saveProduct, setProductStatus } from '../../src/services/catalogueEdits';
import { loadCatalogImages } from '../../src/services/catalogImages';

const catalogUrl = process.env.CATALOG_URL;
const inventoryUrl = process.env.INVENTORY_URL;
if (!catalogUrl || !inventoryUrl) {
  throw new Error('CATALOG_URL and INVENTORY_URL are required');
}
catalogClient.baseUrl = catalogUrl;
inventoryClient.baseUrl = inventoryUrl;

function check(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
  console.log(`   OK: ${message}`);
}

async function main() {
  const sku = `adm19-live-${Date.now()}`;
  const copy = {
    name: `ADM-19 Live ${sku}`,
    description: 'Live tagline',
    priceCents: 4321,
    longDescription: 'A long description that must survive edits and retire.',
    imageUrl: 'https://images.unsplash.com/photo-1523170335258-f5ed11844a49',
    imageAlt: 'A watch photographed for the ADM-19 live check',
  };

  console.log('3. create with copy and image');
  const created = await createProduct({ ...copy, sku, initialStock: 2 });
  check('stock' in created, 'product and stock record created');
  console.log(`CREATED_STOCK ${created.stock.id}`);
  const id = created.product.id;
  const fresh = await catalogClient.get(id);
  check(
    fresh.longDescription === copy.longDescription &&
      fresh.imageUrl === copy.imageUrl &&
      fresh.imageAlt === copy.imageAlt,
    'GET returns long description and image',
  );

  console.log('4. edit copy; long description kept');
  const saved = await saveProduct(id, { ...copy, description: 'Edited tagline' });
  check(saved.description === 'Edited tagline', 'tagline saved');
  check(
    (await catalogClient.get(id)).longDescription === copy.longDescription,
    'long description kept',
  );

  console.log('5. retire / restore');
  const retired = await setProductStatus(id, 'retired');
  check(retired.status === 'retired', 'retired');
  const active = await catalogClient.list({ limit: 100, offset: 0, status: 'active', q: sku });
  const all = await catalogClient.list({ limit: 100, offset: 0, status: 'all', q: sku });
  check(active.total === 0, 'gone from the active (storefront) list');
  check(all.total === 1 && all.items[0].status === 'retired', 'still listed under all');
  check(
    (await catalogClient.get(id)).longDescription === copy.longDescription,
    'retire kept the long description',
  );
  const restored = await setProductStatus(id, 'active');
  check(restored.status === 'active', 'restored');

  console.log('6. search and storefront images');
  const found = await catalogClient.list({ limit: 100, offset: 0, q: 'adm-19 LIVE' });
  check(
    found.items.some((item) => item.id === id),
    'case-insensitive name search finds it',
  );
  const images = await loadCatalogImages();
  check(
    images.get(sku)?.url === copy.imageUrl && images.get(sku)?.alt === copy.imageAlt,
    'image map has the catalogue image and alt',
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

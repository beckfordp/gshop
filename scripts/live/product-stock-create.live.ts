// SPDX-License-Identifier: MIT
// Live half of scripts/verify-product-stock-create.sh (ADM-17, ADR 0032):
// drives the real gshop clients against a running catalog-service and
// inventory-service. Prints created inventory ids on stdout as
// `CREATED_STOCK <id>` so the shell script can clean them up.

import { catalogClient } from '../../src/services/catalogClient';
import { inventoryClient, type InventoryItem } from '../../src/services/inventoryClient';
import { createProduct, ensureStockRecord } from '../../src/services/productCreation';

const catalogUrl = process.env.CATALOG_URL;
const inventoryUrl = process.env.INVENTORY_URL;
const deadUrl = process.env.DEAD_URL ?? 'http://127.0.0.1:9';
if (!catalogUrl || !inventoryUrl) {
  throw new Error('CATALOG_URL and INVENTORY_URL are required');
}
catalogClient.baseUrl = catalogUrl;
inventoryClient.baseUrl = inventoryUrl;

const run = `${Date.now()}`;
const product = (suffix: string, initialStock: number) => ({
  name: `ADM-17 live ${suffix}`,
  description: 'verify-product-stock-create',
  priceCents: 1234,
  sku: `adm17-live-${suffix}-${run}`,
  imageUrl: null,
  initialStock,
});

function ok(message: string) {
  console.log(`   OK: ${message}`);
}
function check(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
  ok(message);
}
function created(stock: InventoryItem) {
  console.log(`CREATED_STOCK ${stock.id}`);
}

async function main() {
  console.log('3. create -> catalogue entry and stock record');
  const full = await createProduct(product('full', 4));
  check('stock' in full, 'createProduct returned a stock record');
  created(full.stock);
  check(full.stock.quantityAvailable === 4, 'stock starts at the initial stock (4)');
  const listed = await inventoryClient.list(full.product.sku);
  check(listed.length === 1 && listed[0].id === full.stock.id, 'inventory has exactly one record');
  const catalogue = await catalogClient.list({ limit: 100, offset: 0 });
  check(
    catalogue.items.some((item) => item.id === full.product.id),
    'catalogue lists the product',
  );

  console.log('4. retry on an existing record -> 409 treated as exists');
  const again = await ensureStockRecord(full.product.sku, 99);
  check(again.id === full.stock.id && again.quantityAvailable === 4, 'existing record returned');

  console.log('5. stock step fails -> product kept, retry creates the record');
  inventoryClient.baseUrl = deadUrl;
  const partial = await createProduct(product('partial', 2));
  check(
    'stockError' in partial,
    `stockError reported (${'stockError' in partial ? partial.stockError : ''})`,
  );
  inventoryClient.baseUrl = inventoryUrl;
  check((await inventoryClient.list(partial.product.sku)).length === 0, 'no stock record yet');
  const retried = await ensureStockRecord(partial.product.sku, 2);
  created(retried);
  check(retried.quantityAvailable === 2, 'retry created the record at 2');

  console.log('6. catalogue step fails -> throws, no stock record');
  const duplicate = product('full', 1);
  duplicate.sku = full.product.sku;
  const failure = await createProduct(duplicate).then(
    () => null,
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
  check(failure !== null && /already exists/i.test(failure), `duplicate SKU rejected (${failure})`);
  check(
    (await inventoryClient.list(full.product.sku)).length === 1,
    'still exactly one stock record',
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

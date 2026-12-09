// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogClient, CatalogClientError } from './catalogClient';
import { inventoryClient, InventoryClientError } from './inventoryClient';
import { createProduct, ensureStockRecord } from './productCreation';

const input = {
  name: 'Widget',
  description: 'A widget',
  priceCents: 1999,
  sku: 'WID-1',
  longDescription: 'Long copy',
  imageUrl: 'https://img/w',
  imageAlt: 'A widget',
  initialStock: 4,
};
const product = {
  id: 'c-1',
  name: 'Widget',
  description: 'A widget',
  priceCents: 1999,
  sku: 'WID-1',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};
const stock = {
  id: 'inv-1',
  sku: 'WID-1',
  quantityAvailable: 4,
  quantityReserved: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

afterEach(() => vi.restoreAllMocks());

describe('createProduct (ADR 0032)', () => {
  it('creates the catalogue entry, then its stock record with the initial stock', async () => {
    const create = vi.spyOn(catalogClient, 'create').mockResolvedValue(product);
    const stockCreate = vi.spyOn(inventoryClient, 'create').mockResolvedValue(stock);

    const result = await createProduct(input);

    expect(result).toEqual({ product, stock });
    expect(create).toHaveBeenCalledWith({
      name: 'Widget',
      description: 'A widget',
      priceCents: 1999,
      sku: 'WID-1',
      longDescription: 'Long copy',
      imageUrl: 'https://img/w',
      imageAlt: 'A widget',
    });
    expect(stockCreate).toHaveBeenCalledWith('WID-1', 4);
    expect(create.mock.invocationCallOrder[0]).toBeLessThan(
      stockCreate.mock.invocationCallOrder[0],
    );
  });

  it('keeps the product and reports the error when the stock step fails', async () => {
    vi.spyOn(catalogClient, 'create').mockResolvedValue(product);
    vi.spyOn(inventoryClient, 'create').mockRejectedValue(
      new InventoryClientError('Failed to reach inventory service: down'),
    );

    const result = await createProduct(input);

    expect(result).toEqual({
      product,
      stockError: 'Failed to reach inventory service: down',
    });
  });

  it('throws and creates no stock when the catalogue step fails', async () => {
    vi.spyOn(catalogClient, 'create').mockRejectedValue(
      new CatalogClientError('SKU already exists: WID-1'),
    );
    const stockCreate = vi.spyOn(inventoryClient, 'create');

    await expect(createProduct(input)).rejects.toThrow('SKU already exists: WID-1');
    expect(stockCreate).not.toHaveBeenCalled();
  });
});

describe('ensureStockRecord', () => {
  it('creates (or finds) the record for the sku', async () => {
    const stockCreate = vi.spyOn(inventoryClient, 'create').mockResolvedValue(stock);

    await expect(ensureStockRecord('WID-1', 0)).resolves.toEqual(stock);
    expect(stockCreate).toHaveBeenCalledWith('WID-1', 0);
  });
});

// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import { inventoryClient, InventoryClientError } from './inventoryClient';

describe('inventoryClient.list', () => {
  const baseUrl = 'http://inventory.test';
  const item = {
    id: 'inv-1',
    sku: 'watch-rolex-submariner',
    quantityAvailable: 5,
    quantityReserved: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  afterEach(() => {
    inventoryClient.baseUrl = baseUrl;
    vi.restoreAllMocks();
  });

  it('GETs /inventorys with no query string when called with no sku', async () => {
    inventoryClient.baseUrl = baseUrl;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify([item]), { status: 200 }));

    const result = await inventoryClient.list();

    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/inventorys`);
    expect(result).toEqual([item]);
  });

  it('GETs /inventorys?sku=... when called with a sku', async () => {
    inventoryClient.baseUrl = baseUrl;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify([item]), { status: 200 }));

    await inventoryClient.list('watch-rolex-submariner');

    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/inventorys?sku=watch-rolex-submariner`);
  });

  it('throws InventoryClientError on a non-2xx response', async () => {
    inventoryClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 500 }));

    await expect(inventoryClient.list()).rejects.toThrow(InventoryClientError);
  });

  it('throws InventoryClientError when the network request fails', async () => {
    inventoryClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(inventoryClient.list()).rejects.toThrow(InventoryClientError);
  });

  it('throws InventoryClientError when the base URL is not configured', async () => {
    inventoryClient.baseUrl = undefined;

    await expect(inventoryClient.list()).rejects.toThrow(InventoryClientError);
  });
});

describe('inventoryClient.adjust', () => {
  const baseUrl = 'http://inventory.test';
  const updated = {
    id: 'inv-1',
    sku: 'watch-rolex-submariner',
    quantityAvailable: 6,
    quantityReserved: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  afterEach(() => {
    inventoryClient.baseUrl = baseUrl;
    vi.restoreAllMocks();
  });

  it('PATCHes /inventorys/{id} with the new quantityAvailable only', async () => {
    inventoryClient.baseUrl = baseUrl;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(updated), { status: 200 }));

    const result = await inventoryClient.adjust('inv-1', 6);

    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/inventorys/inv-1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantityAvailable: 6 }),
    });
    expect(result).toEqual(updated);
  });

  it('throws InventoryClientError on a non-2xx response', async () => {
    inventoryClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));

    await expect(inventoryClient.adjust('inv-1', 6)).rejects.toThrow(InventoryClientError);
  });

  it('throws InventoryClientError when the network request fails', async () => {
    inventoryClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(inventoryClient.adjust('inv-1', 6)).rejects.toThrow(InventoryClientError);
  });

  it('throws InventoryClientError when the base URL is not configured', async () => {
    inventoryClient.baseUrl = undefined;

    await expect(inventoryClient.adjust('inv-1', 6)).rejects.toThrow(InventoryClientError);
  });
});

describe('inventoryClient.create', () => {
  const baseUrl = 'http://inventory.test';
  const item = {
    id: 'inv-1',
    sku: 'WID-1',
    quantityAvailable: 5,
    quantityReserved: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  afterEach(() => {
    inventoryClient.baseUrl = baseUrl;
    vi.restoreAllMocks();
  });

  it('POSTs the sku and starting quantity and returns the record', async () => {
    inventoryClient.baseUrl = baseUrl;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(item), { status: 201 }));

    const result = await inventoryClient.create('WID-1', 5);

    expect(result).toEqual(item);
    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/inventorys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sku: 'WID-1', quantityAvailable: 5 }),
    });
  });

  it('on 409 returns the existing record for the sku (ADR 0032)', async () => {
    inventoryClient.baseUrl = baseUrl;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'exists' }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([item]), { status: 200 }));

    const result = await inventoryClient.create('WID-1', 9);

    expect(result).toEqual(item);
    expect(fetchMock).toHaveBeenLastCalledWith(`${baseUrl}/inventorys?sku=WID-1`);
  });

  it('on 409 with no record found for the sku throws', async () => {
    inventoryClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'exists' }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));

    await expect(inventoryClient.create('WID-1', 1)).rejects.toThrow(InventoryClientError);
  });

  it('surfaces the service error text on 400', async () => {
    inventoryClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'quantityAvailable must be >= 0' }), { status: 400 }),
    );

    await expect(inventoryClient.create('WID-1', -1)).rejects.toThrow(
      'quantityAvailable must be >= 0',
    );
  });

  it('throws InventoryClientError when the network request fails', async () => {
    inventoryClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(inventoryClient.create('WID-1', 1)).rejects.toThrow(InventoryClientError);
  });

  it('throws InventoryClientError when the base URL is not configured', async () => {
    inventoryClient.baseUrl = undefined;

    await expect(inventoryClient.create('WID-1', 1)).rejects.toThrow(InventoryClientError);
  });
});

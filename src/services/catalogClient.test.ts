// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogClient, CatalogClientError } from './catalogClient';
import { OPERATOR_TOKEN } from './env';

describe('catalogClient.list', () => {
  const baseUrl = 'http://catalog.test';

  afterEach(() => {
    catalogClient.baseUrl = baseUrl;
    vi.restoreAllMocks();
  });

  it('requests the catalog list with limit and offset query params', async () => {
    catalogClient.baseUrl = baseUrl;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'X-Total-Count': '0' },
      }),
    );

    await catalogClient.list({ limit: 20, offset: 0 });

    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/catalogs?limit=20&offset=0`);
  });

  it('returns parsed items and total from the X-Total-Count header', async () => {
    catalogClient.baseUrl = baseUrl;
    const items = [
      {
        id: '1',
        name: 'Widget',
        description: 'A widget',
        priceCents: 1999,
        sku: 'WID-1',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(items), {
        status: 200,
        headers: { 'X-Total-Count': '42' },
      }),
    );

    const result = await catalogClient.list({ limit: 20, offset: 0 });

    expect(result).toEqual({ items, total: 42 });
  });

  it('throws CatalogClientError on a non-2xx response', async () => {
    catalogClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Invalid pagination parameters' }), {
        status: 400,
      }),
    );

    await expect(catalogClient.list({ limit: -1, offset: 0 })).rejects.toThrow(CatalogClientError);
  });

  it('throws CatalogClientError when the network request fails', async () => {
    catalogClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(catalogClient.list({ limit: 20, offset: 0 })).rejects.toThrow(CatalogClientError);
  });

  it('throws CatalogClientError when the base URL is not configured', async () => {
    catalogClient.baseUrl = undefined;

    await expect(catalogClient.list({ limit: 20, offset: 0 })).rejects.toThrow(CatalogClientError);
  });
});

describe('catalogClient.create', () => {
  const baseUrl = 'http://catalog.test';
  const entry = { name: 'Widget', description: 'A widget', priceCents: 1999, sku: 'WID-1' };
  const created = {
    ...entry,
    id: 'c-1',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  afterEach(() => {
    catalogClient.baseUrl = baseUrl;
    vi.restoreAllMocks();
  });

  it('POSTs the entry with the operator token and returns the created item', async () => {
    catalogClient.baseUrl = baseUrl;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(created), { status: 201 }));

    const result = await catalogClient.create(entry);

    expect(result).toEqual(created);
    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/catalogs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPERATOR_TOKEN}`,
      },
      body: JSON.stringify(entry),
    });
  });

  it.each([400, 401, 409])('surfaces the service error text on %i', async (status) => {
    catalogClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: `reason ${status}` }), { status }),
    );

    const failure = catalogClient.create(entry);

    await expect(failure).rejects.toThrow(CatalogClientError);
    await expect(failure).rejects.toThrow(`reason ${status}`);
  });

  it('falls back to the status when the error body is not JSON', async () => {
    catalogClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('oops', { status: 500 }));

    await expect(catalogClient.create(entry)).rejects.toThrow(
      'Catalog create request failed with status 500',
    );
  });

  it('throws CatalogClientError when the network request fails', async () => {
    catalogClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(catalogClient.create(entry)).rejects.toThrow(CatalogClientError);
  });

  it('throws CatalogClientError when the base URL is not configured', async () => {
    catalogClient.baseUrl = undefined;

    await expect(catalogClient.create(entry)).rejects.toThrow(CatalogClientError);
  });
});

describe('catalogClient.list params (ADM-15/18)', () => {
  const baseUrl = 'http://catalog.test';

  afterEach(() => {
    catalogClient.baseUrl = baseUrl;
    vi.restoreAllMocks();
  });

  it('adds status and an encoded q only when given', async () => {
    catalogClient.baseUrl = baseUrl;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response('[]', { status: 200 }));

    await catalogClient.list({ limit: 100, offset: 0, status: 'all', q: 'black bay' });
    await catalogClient.list({ limit: 100, offset: 0, status: 'retired' });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${baseUrl}/catalogs?limit=100&offset=0&status=all&q=black%20bay`,
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${baseUrl}/catalogs?limit=100&offset=0&status=retired`,
    );
  });

  it('surfaces the service error text on 400', async () => {
    catalogClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'q must be at most 100 characters' }), { status: 400 }),
    );

    await expect(catalogClient.list({ limit: 1, offset: 0, q: 'x' })).rejects.toThrow(
      'q must be at most 100 characters',
    );
  });
});

describe('catalogClient.get', () => {
  const baseUrl = 'http://catalog.test';
  const detail = {
    id: 'c-1',
    name: 'Widget',
    description: 'Tagline',
    priceCents: 1999,
    sku: 'WID-1',
    longDescription: 'Long copy',
    imageUrl: 'https://images.example/w.jpg',
    imageAlt: 'A widget',
    status: 'active',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  afterEach(() => {
    catalogClient.baseUrl = baseUrl;
    vi.restoreAllMocks();
  });

  it('GETs one entry by id', async () => {
    catalogClient.baseUrl = baseUrl;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(detail), { status: 200 }));

    await expect(catalogClient.get('c-1')).resolves.toEqual(detail);
    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/catalogs/c-1`);
  });

  it('throws with the service text on 404', async () => {
    catalogClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Catalog not found' }), { status: 404 }),
    );

    await expect(catalogClient.get('nope')).rejects.toThrow('Catalog not found');
  });
});

describe('catalogClient.update', () => {
  const baseUrl = 'http://catalog.test';
  const body = {
    name: 'Widget',
    description: 'Tagline',
    priceCents: 1999,
    longDescription: 'Long copy',
    imageUrl: 'https://images.example/w.jpg',
    imageAlt: 'A widget',
    status: 'retired' as const,
  };

  afterEach(() => {
    catalogClient.baseUrl = baseUrl;
    vi.restoreAllMocks();
  });

  it('PATCHes the full details with the operator token', async () => {
    catalogClient.baseUrl = baseUrl;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ id: 'c-1', ...body }), { status: 200 }));

    await catalogClient.update('c-1', body);

    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/catalogs/c-1`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPERATOR_TOKEN}`,
      },
      body: JSON.stringify(body),
    });
  });

  it('surfaces the service error text', async () => {
    catalogClient.baseUrl = baseUrl;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'imageAlt requires imageUrl' }), { status: 400 }),
    );

    await expect(catalogClient.update('c-1', body)).rejects.toThrow('imageAlt requires imageUrl');
  });
});

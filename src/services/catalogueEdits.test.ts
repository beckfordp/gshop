// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogClient, type CatalogDetail } from './catalogClient';
import { saveProduct, setProductStatus } from './catalogueEdits';

const current: CatalogDetail = {
  id: 'c-1',
  name: 'Widget',
  description: 'Tagline',
  priceCents: 1999,
  sku: 'WID-1',
  longDescription: 'Long copy',
  imageUrl: 'https://img/w',
  imageAlt: 'A widget',
  status: 'active',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

afterEach(() => vi.restoreAllMocks());

describe('saveProduct', () => {
  it('PATCHes the full copy and leaves status unchanged', async () => {
    const update = vi.spyOn(catalogClient, 'update').mockResolvedValue(current);
    const copy = {
      name: 'Widget 2',
      description: 'New tagline',
      priceCents: 2999,
      longDescription: null,
      imageUrl: null,
      imageAlt: null,
    };

    await expect(saveProduct('c-1', copy)).resolves.toEqual(current);
    expect(update).toHaveBeenCalledWith('c-1', copy);
  });
});

describe('setProductStatus', () => {
  it('re-sends the current copy with the new status, keeping the long description', async () => {
    vi.spyOn(catalogClient, 'get').mockResolvedValue(current);
    const update = vi
      .spyOn(catalogClient, 'update')
      .mockResolvedValue({ ...current, status: 'retired' });

    const result = await setProductStatus('c-1', 'retired');

    expect(result.status).toBe('retired');
    expect(update).toHaveBeenCalledWith('c-1', {
      name: 'Widget',
      description: 'Tagline',
      priceCents: 1999,
      longDescription: 'Long copy',
      imageUrl: 'https://img/w',
      imageAlt: 'A widget',
      status: 'retired',
    });
  });

  it('does not write when the read fails', async () => {
    vi.spyOn(catalogClient, 'get').mockRejectedValue(new Error('Catalog not found'));
    const update = vi.spyOn(catalogClient, 'update');

    await expect(setProductStatus('c-1', 'active')).rejects.toThrow('Catalog not found');
    expect(update).not.toHaveBeenCalled();
  });
});

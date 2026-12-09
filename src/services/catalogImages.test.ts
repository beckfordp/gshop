// SPDX-License-Identifier: MIT

import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogClient, type CatalogItem } from './catalogClient';
import { loadCatalogImages, resetCatalogImages, useCatalogImage } from './catalogImages';

function item(sku: string, imageUrl: string | null, imageAlt: string | null = null): CatalogItem {
  return {
    id: sku,
    name: `Name ${sku}`,
    description: '',
    priceCents: 1,
    sku,
    imageUrl,
    imageAlt,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

afterEach(() => {
  resetCatalogImages();
  vi.restoreAllMocks();
});

describe('loadCatalogImages', () => {
  it('pages through every status and maps sku to image, alt falling back to name', async () => {
    const list = vi
      .spyOn(catalogClient, 'list')
      .mockResolvedValueOnce({
        items: [item('a', 'https://img/a', 'Alt a'), item('b', null)],
        total: 3,
      })
      .mockResolvedValueOnce({ items: [item('c', 'https://img/c')], total: 3 });

    const images = await loadCatalogImages(2);

    expect(list).toHaveBeenNthCalledWith(1, { limit: 2, offset: 0, status: 'all' });
    expect(list).toHaveBeenNthCalledWith(2, { limit: 2, offset: 2, status: 'all' });
    expect(images.get('a')).toEqual({ url: 'https://img/a', alt: 'Alt a' });
    expect(images.get('b')).toBeUndefined();
    expect(images.get('c')).toEqual({ url: 'https://img/c', alt: 'Name c' });
  });

  it('loads once per session', async () => {
    const list = vi
      .spyOn(catalogClient, 'list')
      .mockResolvedValue({ items: [item('a', 'https://img/a')], total: 1 });

    await Promise.all([loadCatalogImages(), loadCatalogImages()]);
    await loadCatalogImages();

    expect(list).toHaveBeenCalledTimes(1);
  });

  it('does not remember a failure', async () => {
    const list = vi
      .spyOn(catalogClient, 'list')
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ items: [item('a', 'https://img/a')], total: 1 });

    await expect(loadCatalogImages()).rejects.toThrow('down');
    await expect(loadCatalogImages()).resolves.toBeInstanceOf(Map);
    expect(list).toHaveBeenCalledTimes(2);
  });
});

describe('useCatalogImage', () => {
  it('resolves the image for a sku, null when it has none or loading fails', async () => {
    vi.spyOn(catalogClient, 'list').mockResolvedValue({
      items: [item('a', 'https://img/a', 'Alt a')],
      total: 1,
    });

    const found = renderHook(() => useCatalogImage('a'));
    const missing = renderHook(() => useCatalogImage('zzz'));

    expect(found.result.current).toBeUndefined();
    await waitFor(() =>
      expect(found.result.current).toEqual({ url: 'https://img/a', alt: 'Alt a' }),
    );
    await waitFor(() => expect(missing.result.current).toBeNull());
  });

  it('is null after a load failure and disabled for a null sku', async () => {
    const list = vi.spyOn(catalogClient, 'list').mockRejectedValue(new Error('down'));

    const failed = renderHook(() => useCatalogImage('a'));
    const disabled = renderHook(() => useCatalogImage(null));

    await waitFor(() => expect(failed.result.current).toBeNull());
    expect(disabled.result.current).toBeNull();
    expect(list).toHaveBeenCalledTimes(1);
  });
});

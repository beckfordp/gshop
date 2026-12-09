// SPDX-License-Identifier: MIT

import { useCallback, useEffect, useState } from 'react';
import { catalogClient, type CatalogItem } from '../../services/catalogClient';
import { cartClient } from '../../services/cartClient';
import { getOrCreateCartId } from '../../services/cartId';
import { errorMessage, formatPrice } from '../../lib/format';
import WatchArt from '../../components/WatchArt/WatchArt';
import ProductOverlay from '../../components/ProductOverlay/ProductOverlay';
import './Catalog.css';

type AddToCartState = 'idle' | 'adding' | 'added' | 'error';

const PAGE_SIZE = 20;

function addToCartLabel(state: AddToCartState): string {
  switch (state) {
    case 'adding':
      return 'Adding...';
    case 'added':
      return 'Added';
    default:
      return 'Add to cart';
  }
}

export default function Catalog() {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [addToCartState, setAddToCartState] = useState<Record<string, AddToCartState>>({});
  const [addToCartError, setAddToCartError] = useState<Record<string, string>>({});
  const [overlay, setOverlay] = useState<CatalogItem | null>(null);

  const fetchInitial = useCallback(async () => {
    setInitialLoading(true);
    setInitialError(null);
    try {
      const result = await catalogClient.list({ limit: PAGE_SIZE, offset: 0 });
      setItems(result.items);
      setTotal(result.total);
    } catch (error) {
      setInitialError(errorMessage(error));
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitial();
  }, [fetchInitial]);

  const fetchMore = async () => {
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const result = await catalogClient.list({ limit: PAGE_SIZE, offset: items.length });
      setItems((prev) => [...prev, ...result.items]);
      setTotal(result.total);
    } catch (error) {
      setLoadMoreError(errorMessage(error));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleAddToCart = async (item: CatalogItem) => {
    setAddToCartState((prev) => ({ ...prev, [item.id]: 'adding' }));
    setAddToCartError((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    try {
      const cartId = await getOrCreateCartId();
      await cartClient.addItem(cartId, item.sku, 1);
      setAddToCartState((prev) => ({ ...prev, [item.id]: 'added' }));
    } catch (error) {
      setAddToCartState((prev) => ({ ...prev, [item.id]: 'error' }));
      setAddToCartError((prev) => ({ ...prev, [item.id]: errorMessage(error) }));
    }
  };

  if (initialLoading) {
    return <p>Loading...</p>;
  }

  if (initialError) {
    return (
      <div className="catalog-error">
        <p role="alert">{initialError}</p>
        <button onClick={fetchInitial}>Retry</button>
      </div>
    );
  }

  const hasMore = items.length < total;

  return (
    <div className="catalog">
      <ul className="catalog-grid">
        {items.map((item) => {
          const state = addToCartState[item.id] ?? 'idle';
          return (
            <li key={item.id} className="catalog-card">
              <button
                type="button"
                className="catalog-card__picture"
                aria-label={`View details for ${item.name}`}
                onClick={() => setOverlay(item)}
              >
                <WatchArt
                  sku={item.sku}
                  name={item.name}
                  size={96}
                  image={
                    item.imageUrl ? { url: item.imageUrl, alt: item.imageAlt || item.name } : null
                  }
                />
              </button>
              <h3 className="catalog-card__name">{item.name}</h3>
              <p className="catalog-card__sku">{item.sku}</p>
              <p className="catalog-card__price">{formatPrice(item.priceCents)}</p>
              <button onClick={() => handleAddToCart(item)} disabled={state === 'adding'}>
                {addToCartLabel(state)}
              </button>
              {state === 'error' && (
                <span className="catalog-error">
                  <span role="alert">{addToCartError[item.id]}</span>
                  <button onClick={() => handleAddToCart(item)}>Retry</button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {loadMoreError && (
        <div className="catalog-error">
          <p role="alert">{loadMoreError}</p>
          <button onClick={fetchMore}>Retry</button>
        </div>
      )}
      {overlay && (
        <ProductOverlay
          catalogId={overlay.id}
          name={overlay.name}
          onClose={() => setOverlay(null)}
        />
      )}
      {hasMore && !loadMoreError && (
        <button onClick={fetchMore} disabled={loadingMore}>
          {loadingMore ? 'Loading...' : 'Load more'}
        </button>
      )}
    </div>
  );
}

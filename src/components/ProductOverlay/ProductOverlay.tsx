// SPDX-License-Identifier: MIT
// Storefront product overlay (gluon ADM-20): large image, name, tagline,
// price and long description from GET /catalogs/{id}. Modal semantics follow
// Checkout's auth dialog: focus moves to Close, Tab cycles inside, Esc /
// Close / backdrop click close it, and focus returns to the opener.

import { useCallback, useEffect, useRef, useState } from 'react';
import { catalogClient, type CatalogDetail } from '../../services/catalogClient';
import { errorMessage, formatPrice } from '../../lib/format';
import './ProductOverlay.css';

interface ProductOverlayProps {
  catalogId: string;
  /** Shown (and labels the dialog) before the details arrive. */
  name: string;
  onClose: () => void;
}

function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export default function ProductOverlay({ catalogId, name, onClose }: ProductOverlayProps) {
  const [detail, setDetail] = useState<CatalogDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Latest onClose without re-running the focus effect when a parent passes
  // a new closure each render (that would steal focus back to Close).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const load = useCallback(async () => {
    setError(null);
    try {
      setDetail(await catalogClient.get(catalogId));
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, [catalogId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const items = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]') ?? [],
      );
      if (items.length === 0) {
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus();
    };
  }, []);

  const title = detail?.name ?? name;

  return (
    <div
      className="product-overlay"
      data-testid="product-overlay-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="product-overlay__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-overlay-title"
      >
        <button ref={closeRef} type="button" className="product-overlay__close" onClick={onClose}>
          Close
        </button>
        <h2 id="product-overlay-title">{title}</h2>
        {error ? (
          <div className="product-overlay__error">
            <p role="alert">{error}</p>
            <button type="button" onClick={load}>
              Retry
            </button>
          </div>
        ) : !detail ? (
          <p>Loading…</p>
        ) : (
          <div className="product-overlay__body">
            {detail.imageUrl ? (
              <img
                className="product-overlay__image"
                src={detail.imageUrl}
                alt={detail.imageAlt || detail.name}
              />
            ) : (
              <div className="product-overlay__placeholder" role="img" aria-label={detail.name} />
            )}
            <div className="product-overlay__text">
              {detail.description && (
                <p className="product-overlay__tagline">{detail.description}</p>
              )}
              <p className="product-overlay__price">{formatPrice(detail.priceCents)}</p>
              {detail.longDescription && paragraphs(detail.longDescription).length > 0 ? (
                paragraphs(detail.longDescription).map((text, index) => <p key={index}>{text}</p>)
              ) : (
                <p className="product-overlay__muted">No further description.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

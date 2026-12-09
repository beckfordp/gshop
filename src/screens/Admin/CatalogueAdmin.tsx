// SPDX-License-Identifier: MIT
// Admin Catalogue section (gluon US-28): real catalogue management.
// - The list comes from catalog-service: status filter and name/SKU search
//   are server-side (ADM-15/18), up to 100 rows; stock is joined by SKU.
// - Add creates the entry, then its stock record (ADR 0032, ADM-17).
// - Edit and retire/restore write through the operator-gated catalogue API
//   (ADM-16/19); edits read the entry first so the long description round-trips.
// - Stock ±1 calls inventory-service (quantityAvailable only, TD-24).

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  catalogClient,
  type CatalogDetail,
  type CatalogItem,
  type CatalogStatus,
  type CatalogStatusFilter,
} from '../../services/catalogClient';
import { inventoryClient, type InventoryItem } from '../../services/inventoryClient';
import {
  createProduct,
  ensureStockRecord,
  type ProductCreation,
} from '../../services/productCreation';
import { saveProduct, setProductStatus } from '../../services/catalogueEdits';
import { resetCatalogImages, type CatalogImage } from '../../services/catalogImages';
import WatchArt from '../../components/WatchArt/WatchArt';
import { errorMessage, formatPrice } from '../../lib/format';
import {
  emptyForm,
  formFor,
  toCopy,
  toNewProduct,
  validateProduct,
  type ProductFormErrors,
  type ProductFormValues,
} from './productForm';
import './CatalogueAdmin.css';

const PAGE_SIZE = 100;

interface Row extends CatalogItem {
  stock: InventoryItem | null;
  /** Quantity a "Create stock record" retry starts at: the form's initial
   * stock for a product created here, else 0. */
  pendingStock?: number;
  /** Why the last stock-record create failed, if it did. */
  stockError?: string;
  /** Why the last edit/retire/restore on this row failed, if it did. */
  rowError?: string;
}

type FormMode = { mode: 'add' } | { mode: 'edit'; product: CatalogDetail };

function statusOf(item: CatalogItem): CatalogStatus {
  return item.status ?? 'active';
}

function imageOf(item: {
  name: string;
  imageUrl?: string | null;
  imageAlt?: string | null;
}): CatalogImage | null {
  return item.imageUrl ? { url: item.imageUrl, alt: item.imageAlt || item.name } : null;
}

export default function CatalogueAdmin() {
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CatalogStatusFilter>('active');
  const [form, setForm] = useState<FormMode | null>(null);
  const [confirmSku, setConfirmSku] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [adjustLoading, setAdjustLoading] = useState<Record<string, boolean>>({});
  const [adjustError, setAdjustError] = useState<Record<string, string>>({});
  const [lastDelta, setLastDelta] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [catalog, stock] = await Promise.all([
        catalogClient.list({
          limit: PAGE_SIZE,
          offset: 0,
          status: statusFilter,
          ...(query ? { q: query } : {}),
        }),
        inventoryClient.list(),
      ]);
      const stockBySku = new Map(stock.map((item) => [item.sku, item]));
      setRows(catalog.items.map((item) => ({ ...item, stock: stockBySku.get(item.sku) ?? null })));
      setTotal(catalog.total);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, query]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = (item: CatalogItem) => statusFilter === 'all' || statusOf(item) === statusFilter;

  const replaceRow = (id: string, change: (row: Row) => Row) =>
    setRows((prev) => prev.map((row) => (row.id === id ? change(row) : row)));

  const setRowBusy = (id: string, value: boolean) => setBusy((prev) => ({ ...prev, [id]: value }));

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    setQuery(searchInput.trim());
  };

  const handleCreated = (created: ProductCreation, initialStock: number) => {
    resetCatalogImages();
    const added: Row =
      'stock' in created
        ? { ...created.product, stock: created.stock }
        : {
            ...created.product,
            stock: null,
            pendingStock: initialStock,
            stockError: created.stockError,
          };
    if (shown(added)) {
      setRows((prev) => [added, ...prev]);
      setTotal((prev) => prev + 1);
    }
    setForm(null);
    setMessage(
      'stock' in created
        ? `Created ${created.product.name}.`
        : `Created ${created.product.name}; its stock record failed.`,
    );
  };

  const handleSaved = (product: CatalogDetail) => {
    resetCatalogImages();
    replaceRow(product.id, (row) => ({ ...row, ...product, rowError: undefined }));
    setForm(null);
    setMessage(`Saved ${product.name}.`);
  };

  const handleEdit = async (row: Row) => {
    setRowBusy(row.id, true);
    try {
      const product = await catalogClient.get(row.id);
      replaceRow(row.id, (current) => ({ ...current, rowError: undefined }));
      setForm({ mode: 'edit', product });
    } catch (error) {
      replaceRow(row.id, (current) => ({ ...current, rowError: errorMessage(error) }));
    } finally {
      setRowBusy(row.id, false);
    }
  };

  const handleStatus = async (row: Row, status: CatalogStatus) => {
    setConfirmSku(null);
    setRowBusy(row.id, true);
    try {
      const updated = await setProductStatus(row.id, status);
      if (shown(updated)) {
        replaceRow(row.id, (current) => ({ ...current, ...updated, rowError: undefined }));
      } else {
        setRows((prev) => prev.filter((current) => current.id !== row.id));
        setTotal((prev) => prev - 1);
      }
      setMessage(`${status === 'retired' ? 'Retired' : 'Restored'} ${row.name}.`);
    } catch (error) {
      replaceRow(row.id, (current) => ({ ...current, rowError: errorMessage(error) }));
    } finally {
      setRowBusy(row.id, false);
    }
  };

  const handleCreateStock = async (row: Row) => {
    setRowBusy(row.id, true);
    try {
      const stock = await ensureStockRecord(row.sku, row.pendingStock ?? 0);
      replaceRow(row.id, (current) => ({ ...current, stock, stockError: undefined }));
    } catch (error) {
      replaceRow(row.id, (current) => ({ ...current, stockError: errorMessage(error) }));
    } finally {
      setRowBusy(row.id, false);
    }
  };

  const handleAdjust = async (row: Row, delta: number) => {
    const stock = row.stock;
    if (!stock || stock.quantityAvailable + delta < 0) {
      return;
    }
    setLastDelta((prev) => ({ ...prev, [stock.id]: delta }));
    setAdjustLoading((prev) => ({ ...prev, [stock.id]: true }));
    setAdjustError((prev) => {
      const next = { ...prev };
      delete next[stock.id];
      return next;
    });
    try {
      const updated = await inventoryClient.adjust(stock.id, stock.quantityAvailable + delta);
      replaceRow(row.id, (current) => ({ ...current, stock: updated }));
    } catch (error) {
      setAdjustError((prev) => ({ ...prev, [stock.id]: errorMessage(error) }));
    } finally {
      setAdjustLoading((prev) => ({ ...prev, [stock.id]: false }));
    }
  };

  return (
    <div className="catalogue">
      {message && (
        <p className="catalogue__message" role="status">
          {message}
        </p>
      )}

      {form ? (
        <ProductForm
          key={form.mode === 'edit' ? form.product.id : 'add'}
          product={form.mode === 'edit' ? form.product : undefined}
          existingSkus={rows.map((row) => row.sku)}
          onSaved={handleSaved}
          onCreated={handleCreated}
          onCancel={() => setForm(null)}
        />
      ) : (
        <div className="catalogue__toolbar">
          <form role="search" onSubmit={handleSearch}>
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search name or SKU"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            <button type="submit">Search</button>
          </form>
          <select
            aria-label="Product status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as CatalogStatusFilter)}
          >
            <option value="active">Active</option>
            <option value="retired">Retired</option>
            <option value="all">All</option>
          </select>
          <button type="button" onClick={() => setForm({ mode: 'add' })}>
            Add product
          </button>
        </div>
      )}

      {loading ? (
        <p>Loading...</p>
      ) : loadError ? (
        <div className="admin-error">
          <p role="alert">{loadError}</p>
          <button onClick={load}>Retry</button>
        </div>
      ) : (
        <>
          <p className="catalogue__count">
            {rows.length} of {total} products
          </p>

          <table className="catalogue__table" aria-label="Catalogue">
            <thead>
              <tr>
                <th />
                <th>Sku</th>
                <th>Name</th>
                <th>Price</th>
                <th>Available</th>
                <th>Reserved</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const status = statusOf(row);
                return (
                  <tr
                    key={row.id}
                    className={status === 'retired' ? 'catalogue__row--retired' : undefined}
                  >
                    <td>
                      <WatchArt sku={row.sku} name={row.name} size={40} image={imageOf(row)} />
                    </td>
                    <td>{row.sku}</td>
                    <td>{row.name}</td>
                    <td>{formatPrice(row.priceCents)}</td>
                    {row.stock ? (
                      <>
                        <td>{row.stock.quantityAvailable}</td>
                        <td>{row.stock.quantityReserved}</td>
                      </>
                    ) : (
                      <td colSpan={2} className="catalogue__muted">
                        No stock record
                      </td>
                    )}
                    <td>
                      <span className={`catalogue__status catalogue__status--${status}`}>
                        {status === 'active' ? 'Active' : 'Retired'}
                      </span>
                      {status === 'retired' && (
                        <span className="catalogue__muted catalogue__hint">
                          hidden from the storefront
                        </span>
                      )}
                    </td>
                    <td className="catalogue__actions">
                      {row.stock && (
                        <>
                          <button
                            aria-label={`Decrease stock for ${row.sku}`}
                            onClick={() => handleAdjust(row, -1)}
                            disabled={
                              adjustLoading[row.stock.id] || row.stock.quantityAvailable <= 0
                            }
                          >
                            −1
                          </button>
                          <button
                            aria-label={`Increase stock for ${row.sku}`}
                            onClick={() => handleAdjust(row, 1)}
                            disabled={adjustLoading[row.stock.id]}
                          >
                            +1
                          </button>
                        </>
                      )}
                      {!row.stock && (
                        <button
                          type="button"
                          aria-label={`Create stock record for ${row.sku}`}
                          onClick={() => handleCreateStock(row)}
                          disabled={busy[row.id]}
                        >
                          Create stock record
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Edit ${row.sku}`}
                        onClick={() => handleEdit(row)}
                        disabled={busy[row.id]}
                      >
                        Edit
                      </button>
                      {confirmSku === row.sku ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStatus(row, 'retired')}
                            aria-label={`Confirm retire ${row.sku}`}
                          >
                            Confirm retire
                          </button>
                          <button type="button" onClick={() => setConfirmSku(null)}>
                            Keep
                          </button>
                        </>
                      ) : status === 'active' ? (
                        <button
                          type="button"
                          aria-label={`Retire ${row.sku}`}
                          onClick={() => setConfirmSku(row.sku)}
                          disabled={busy[row.id]}
                        >
                          Retire
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Restore ${row.sku}`}
                          onClick={() => handleStatus(row, 'active')}
                          disabled={busy[row.id]}
                        >
                          Restore
                        </button>
                      )}
                      {!row.stock && row.stockError && (
                        <span className="admin-error">
                          <span role="alert">{row.stockError}</span>
                        </span>
                      )}
                      {row.rowError && (
                        <span className="admin-error">
                          <span role="alert">{row.rowError}</span>
                        </span>
                      )}
                      {row.stock && adjustError[row.stock.id] && (
                        <span className="admin-error">
                          <span role="alert">{adjustError[row.stock.id]}</span>
                          <button onClick={() => handleAdjust(row, lastDelta[row.stock!.id] ?? 0)}>
                            Retry
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

interface ProductFormProps {
  /** Undefined when adding. */
  product?: CatalogDetail;
  existingSkus: string[];
  onSaved: (product: CatalogDetail) => void;
  /** A real create (ADR 0032); a catalogue failure stays on the form. */
  onCreated: (created: ProductCreation, initialStock: number) => void;
  onCancel: () => void;
}

function ProductForm({ product, existingSkus, onSaved, onCreated, onCancel }: ProductFormProps) {
  const adding = product === undefined;
  const [values, setValues] = useState<ProductFormValues>(() =>
    product ? formFor(product) : emptyForm(),
  );
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const field = (name: keyof ProductFormValues) => ({
    id: `product-${name}`,
    value: values[name],
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `product-${name}-error` : undefined,
    onChange: (event: { target: { value: string } }) =>
      setValues((prev) => ({ ...prev, [name]: event.target.value })),
  });

  const error = (name: keyof ProductFormValues) =>
    errors[name] && (
      <span id={`product-${name}-error`} className="catalogue__field-error">
        {errors[name]}
      </span>
    );

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validateProduct(values, { adding, existingSkus });
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      if (product) {
        onSaved(await saveProduct(product.id, toCopy(values)));
      } else {
        const input = toNewProduct(values);
        onCreated(await createProduct(input), input.initialStock);
      }
    } catch (failure) {
      setSaveError(errorMessage(failure));
      setSaving(false);
    }
  };

  const previewPrice = Number(values.price);
  const previewName = values.name.trim() || 'Product name';

  return (
    <form
      className="catalogue__form"
      onSubmit={handleSubmit}
      noValidate
      aria-label={adding ? 'Add product' : `Edit ${product.sku}`}
    >
      <div className="catalogue__fields">
        <h3>{adding ? 'Add product' : `Edit ${product.name}`}</h3>
        <label htmlFor="product-sku">SKU</label>
        <input {...field('sku')} readOnly={!adding} />
        {!adding && <span className="catalogue__muted">SKUs can't change once orders exist.</span>}
        {error('sku')}

        <label htmlFor="product-name">Name</label>
        <input {...field('name')} />
        {error('name')}

        <label htmlFor="product-description">Tagline</label>
        <input {...field('description')} />

        <label htmlFor="product-longDescription">Long description</label>
        <textarea {...field('longDescription')} rows={5} />

        <label htmlFor="product-price">Price ($)</label>
        <input {...field('price')} inputMode="decimal" />
        {error('price')}

        {adding && (
          <>
            <label htmlFor="product-initialStock">Initial stock</label>
            <input {...field('initialStock')} inputMode="numeric" />
            {error('initialStock')}
          </>
        )}

        <label htmlFor="product-imageUrl">Image URL (optional)</label>
        <input {...field('imageUrl')} placeholder="https://…" />
        {error('imageUrl')}

        <label htmlFor="product-imageAlt">Image alt text</label>
        <input {...field('imageAlt')} />
        {error('imageAlt')}

        {saveError && (
          <p className="admin-error" role="alert">
            {saveError}
          </p>
        )}

        <div className="catalogue__form-actions">
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : adding ? 'Add product' : 'Save changes'}
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>

      <figure className="catalogue__preview" aria-label="Storefront preview">
        <WatchArt
          sku={values.sku.trim()}
          name={previewName}
          size={160}
          image={
            /^https:\/\/\S+$/.test(values.imageUrl.trim())
              ? { url: values.imageUrl.trim(), alt: values.imageAlt.trim() || previewName }
              : null
          }
        />
        <figcaption>
          <strong>{previewName}</strong>
          {values.description.trim() && (
            <span className="catalogue__muted">{values.description.trim()}</span>
          )}
          <span className="catalogue__muted">{values.sku.trim() || 'sku'}</span>
          <span className="catalogue__price">
            {Number.isFinite(previewPrice) && previewPrice > 0
              ? formatPrice(Math.round(previewPrice * 100))
              : '$—'}
          </span>
        </figcaption>
      </figure>
    </form>
  );
}

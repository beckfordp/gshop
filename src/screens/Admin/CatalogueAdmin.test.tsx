// SPDX-License-Identifier: MIT

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CatalogueAdmin from './CatalogueAdmin';
import { catalogClient, type CatalogItem } from '../../services/catalogClient';
import { inventoryClient, type InventoryItem } from '../../services/inventoryClient';
import { createProduct, ensureStockRecord } from '../../services/productCreation';

vi.mock('../../services/catalogClient', () => ({
  catalogClient: { list: vi.fn() },
}));

vi.mock('../../services/inventoryClient', () => ({
  inventoryClient: { list: vi.fn(), adjust: vi.fn() },
}));

vi.mock('../../services/productCreation', () => ({
  createProduct: vi.fn(),
  ensureStockRecord: vi.fn(),
}));

const catalogList = vi.mocked(catalogClient.list);
const create = vi.mocked(createProduct);
const ensureStock = vi.mocked(ensureStockRecord);
const inventoryList = vi.mocked(inventoryClient.list);
const inventoryAdjust = vi.mocked(inventoryClient.adjust);

function makeInventoryItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'inv-1',
    sku: 'watch-rolex-submariner',
    quantityAvailable: 5,
    quantityReserved: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeCatalogItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: 'catalog-1',
    name: 'Rolex Submariner',
    description: 'A watch',
    priceCents: 950000,
    sku: 'watch-rolex-submariner',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

async function renderCatalogue() {
  render(<CatalogueAdmin />);
  return screen.findByRole('table', { name: 'Catalogue' });
}

function row(sku: string) {
  return screen.getByRole('cell', { name: sku }).closest('tr') as HTMLElement;
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('CatalogueAdmin', () => {
  beforeEach(() => {
    catalogList.mockReset();
    inventoryList.mockReset();
    inventoryAdjust.mockReset();
    create.mockReset();
    ensureStock.mockReset();
    catalogList.mockResolvedValue({
      items: [
        makeCatalogItem(),
        makeCatalogItem({
          id: 'catalog-2',
          name: 'Omega Speedmaster',
          sku: 'watch-omega-speedmaster',
          priceCents: 650000,
        }),
      ],
      total: 2,
    });
    inventoryList.mockResolvedValue([makeInventoryItem()]);
  });

  it('joins the real catalogue with its stock and flags the prototype', async () => {
    await renderCatalogue();

    expect(
      screen.getByText(/Prototype — adding a product is real; edits and retire are simulated/),
    ).toBeInTheDocument();
    const rolex = row('watch-rolex-submariner');
    expect(within(rolex).getByText('Rolex Submariner')).toBeInTheDocument();
    expect(within(rolex).getByText('$9500.00')).toBeInTheDocument();
    expect(within(rolex).getByText('5')).toBeInTheDocument();
    expect(within(row('watch-omega-speedmaster')).getByText('No stock record')).toBeInTheDocument();
    expect(catalogList).toHaveBeenCalledWith({ limit: 100, offset: 0 });
  });

  it('searches by name or SKU', async () => {
    await renderCatalogue();

    fill('Search products', 'omega');

    expect(screen.queryByRole('cell', { name: 'watch-rolex-submariner' })).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'watch-omega-speedmaster' })).toBeInTheDocument();
    expect(screen.getByText('1 of 2 products')).toBeInTheDocument();
  });

  it('validates a new product and rejects a duplicate SKU', async () => {
    await renderCatalogue();
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));

    fill('SKU', 'watch-rolex-submariner');
    fill('Price ($)', '-3');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));

    expect(screen.getByText('SKU already exists')).toBeInTheDocument();
    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText(/Price must be a positive amount/)).toBeInTheDocument();
    expect(screen.getByLabelText('SKU')).toHaveAttribute('aria-invalid', 'true');
  });

  const tudor = makeCatalogItem({
    id: 'catalog-3',
    name: 'Tudor Black Bay',
    sku: 'watch-tudor-black-bay',
    priceCents: 390000,
  });

  function addTudor() {
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fill('SKU', 'watch-tudor-black-bay');
    fill('Name', 'Tudor Black Bay');
    fill('Price ($)', '3900');
    fill('Initial stock', '4');
    expect(screen.getByText(/saved without an image until ADM-19/)).toBeInTheDocument();
    expect(screen.getByRole('figure', { name: 'Storefront preview' })).toHaveTextContent(
      'Tudor Black Bay',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
  }

  it('adds a real product and its stock record (ADR 0032)', async () => {
    create.mockResolvedValue({
      product: tudor,
      stock: makeInventoryItem({
        id: 'inv-3',
        sku: tudor.sku,
        quantityAvailable: 4,
        quantityReserved: 0,
      }),
    });
    await renderCatalogue();

    addTudor();

    expect(await screen.findByRole('status')).toHaveTextContent('Created Tudor Black Bay.');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        sku: 'watch-tudor-black-bay',
        initialStock: 4,
        priceCents: 390000,
      }),
    );
    const added = row('watch-tudor-black-bay');
    expect(within(added).getByText('$3900.00')).toBeInTheDocument();
    expect(within(added).getByText('4')).toBeInTheDocument();
    expect(within(added).queryByText('simulated')).not.toBeInTheDocument();
  });

  it('keeps a product whose stock step failed and retries with its initial stock', async () => {
    create.mockResolvedValue({ product: tudor, stockError: 'Failed to reach inventory service' });
    ensureStock.mockResolvedValue(
      makeInventoryItem({ id: 'inv-3', sku: tudor.sku, quantityAvailable: 4, quantityReserved: 0 }),
    );
    await renderCatalogue();

    addTudor();

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Created Tudor Black Bay; its stock record failed.',
    );
    const added = row('watch-tudor-black-bay');
    expect(within(added).getByText('No stock record')).toBeInTheDocument();
    expect(within(added).getByRole('alert')).toHaveTextContent('Failed to reach inventory service');

    fireEvent.click(
      within(added).getByRole('button', { name: 'Create stock record for watch-tudor-black-bay' }),
    );

    await waitFor(() =>
      expect(within(row('watch-tudor-black-bay')).getByText('4')).toBeInTheDocument(),
    );
    expect(ensureStock).toHaveBeenCalledWith('watch-tudor-black-bay', 4);
    expect(within(row('watch-tudor-black-bay')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stays on the form with the service error when the catalogue step fails', async () => {
    create.mockRejectedValue(new Error('SKU already exists: watch-tudor-black-bay'));
    await renderCatalogue();

    addTudor();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'SKU already exists: watch-tudor-black-bay',
    );
    expect(screen.getByRole('form', { name: 'Add product' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add product' })).toBeEnabled();
    expect(screen.queryByRole('cell', { name: 'watch-tudor-black-bay' })).not.toBeInTheDocument();
  });

  it('creates a zero stock record for an existing product without one', async () => {
    ensureStock
      .mockRejectedValueOnce(new Error('Inventory request failed with status 500'))
      .mockResolvedValueOnce(
        makeInventoryItem({
          id: 'inv-2',
          sku: 'watch-omega-speedmaster',
          quantityAvailable: 0,
          quantityReserved: 0,
        }),
      );
    await renderCatalogue();
    const button = () =>
      within(row('watch-omega-speedmaster')).getByRole('button', {
        name: 'Create stock record for watch-omega-speedmaster',
      });

    fireEvent.click(button());
    expect(await within(row('watch-omega-speedmaster')).findByRole('alert')).toHaveTextContent(
      'Inventory request failed with status 500',
    );
    fireEvent.click(button());

    await waitFor(() =>
      expect(
        within(row('watch-omega-speedmaster')).getByRole('button', {
          name: 'Increase stock for watch-omega-speedmaster',
        }),
      ).toBeInTheDocument(),
    );
    expect(ensureStock).toHaveBeenCalledWith('watch-omega-speedmaster', 0);
    expect(
      within(row('watch-rolex-submariner')).queryByRole('button', { name: /Create stock record/ }),
    ).not.toBeInTheDocument();
  });

  it('edits a price but keeps the SKU read-only', async () => {
    await renderCatalogue();
    fireEvent.click(screen.getByRole('button', { name: 'Edit watch-rolex-submariner' }));

    expect(screen.getByLabelText('SKU')).toHaveAttribute('readonly');
    fill('Price ($)', '9900.50');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await screen.findByRole('status');
    expect(within(row('watch-rolex-submariner')).getByText('$9900.50')).toBeInTheDocument();
  });

  it('retires after confirmation, hides it from Active and restores it', async () => {
    await renderCatalogue();

    fireEvent.click(screen.getByRole('button', { name: 'Retire watch-omega-speedmaster' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm retire watch-omega-speedmaster' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('cell', { name: 'watch-omega-speedmaster' }),
      ).not.toBeInTheDocument(),
    );
    fill('Product status', 'retired');
    expect(
      within(row('watch-omega-speedmaster')).getByText(/would be hidden from the storefront/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Restore watch-omega-speedmaster' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('cell', { name: 'watch-omega-speedmaster' }),
      ).not.toBeInTheDocument(),
    );
  });

  it('shows an error and working Retry when loading fails', async () => {
    inventoryList
      .mockRejectedValueOnce(new Error('inventory down'))
      .mockResolvedValueOnce([makeInventoryItem()]);
    render(<CatalogueAdmin />);

    await screen.findByText('inventory down');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('table', { name: 'Catalogue' })).toBeInTheDocument();
    expect(screen.queryByText('inventory down')).not.toBeInTheDocument();
  });

  it('+1 adjusts real stock up, sending quantityAvailable only', async () => {
    inventoryAdjust.mockResolvedValue(
      makeInventoryItem({ quantityAvailable: 6, quantityReserved: 1 }),
    );
    await renderCatalogue();

    fireEvent.click(
      screen.getByRole('button', { name: 'Increase stock for watch-rolex-submariner' }),
    );

    await waitFor(() =>
      expect(within(row('watch-rolex-submariner')).getByText('6')).toBeInTheDocument(),
    );
    expect(inventoryAdjust).toHaveBeenCalledWith('inv-1', 6);
  });

  it('-1 adjusts real stock down and disables itself at 0', async () => {
    inventoryList.mockResolvedValue([
      makeInventoryItem({ quantityAvailable: 1, quantityReserved: 0 }),
    ]);
    inventoryAdjust.mockResolvedValue(
      makeInventoryItem({ quantityAvailable: 0, quantityReserved: 0 }),
    );
    await renderCatalogue();
    const decrease = screen.getByRole('button', {
      name: 'Decrease stock for watch-rolex-submariner',
    });

    fireEvent.click(decrease);

    await waitFor(() => expect(inventoryAdjust).toHaveBeenCalledWith('inv-1', 0));
    await waitFor(() => expect(decrease).toBeDisabled());
  });

  it('shows an inline error and working Retry when an adjustment fails', async () => {
    inventoryAdjust
      .mockRejectedValueOnce(new Error('adjust failed'))
      .mockResolvedValueOnce(makeInventoryItem({ quantityAvailable: 6, quantityReserved: 1 }));
    await renderCatalogue();

    fireEvent.click(
      screen.getByRole('button', { name: 'Increase stock for watch-rolex-submariner' }),
    );
    await screen.findByText('adjust failed');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() =>
      expect(within(row('watch-rolex-submariner')).getByText('6')).toBeInTheDocument(),
    );
    expect(screen.queryByText('adjust failed')).not.toBeInTheDocument();
  });
});

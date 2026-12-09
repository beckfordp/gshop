// SPDX-License-Identifier: MIT

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CatalogueAdmin from './CatalogueAdmin';
import { catalogClient, type CatalogDetail, type CatalogItem } from '../../services/catalogClient';
import { inventoryClient, type InventoryItem } from '../../services/inventoryClient';
import { createProduct, ensureStockRecord } from '../../services/productCreation';
import { saveProduct, setProductStatus } from '../../services/catalogueEdits';
import { resetCatalogImages } from '../../services/catalogImages';

vi.mock('../../services/catalogClient', () => ({
  catalogClient: { list: vi.fn(), get: vi.fn() },
}));

vi.mock('../../services/inventoryClient', () => ({
  inventoryClient: { list: vi.fn(), adjust: vi.fn() },
}));

vi.mock('../../services/productCreation', () => ({
  createProduct: vi.fn(),
  ensureStockRecord: vi.fn(),
}));

vi.mock('../../services/catalogueEdits', () => ({
  saveProduct: vi.fn(),
  setProductStatus: vi.fn(),
}));

vi.mock('../../services/catalogImages', () => ({
  resetCatalogImages: vi.fn(),
  useCatalogImage: () => null,
}));

const catalogList = vi.mocked(catalogClient.list);
const resetImages = vi.mocked(resetCatalogImages);
const catalogGet = vi.mocked(catalogClient.get);
const inventoryList = vi.mocked(inventoryClient.list);
const inventoryAdjust = vi.mocked(inventoryClient.adjust);
const create = vi.mocked(createProduct);
const ensureStock = vi.mocked(ensureStockRecord);
const save = vi.mocked(saveProduct);
const setStatus = vi.mocked(setProductStatus);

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
    description: 'The diver',
    priceCents: 950000,
    sku: 'watch-rolex-submariner',
    imageUrl: 'https://img/sub',
    imageAlt: 'A Submariner on a wrist',
    status: 'active',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

const rolex = makeCatalogItem();
const omega = makeCatalogItem({
  id: 'catalog-2',
  name: 'Omega Speedmaster',
  sku: 'watch-omega-speedmaster',
  priceCents: 650000,
  imageUrl: null,
  imageAlt: null,
});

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
    for (const mock of [
      catalogList,
      catalogGet,
      inventoryList,
      inventoryAdjust,
      create,
      ensureStock,
      save,
      setStatus,
      resetImages,
    ]) {
      mock.mockReset();
    }
    catalogList.mockResolvedValue({ items: [rolex, omega], total: 2 });
    inventoryList.mockResolvedValue([makeInventoryItem()]);
  });

  it('lists the active catalogue from the server with stock and images', async () => {
    await renderCatalogue();

    expect(catalogList).toHaveBeenCalledWith({ limit: 100, offset: 0, status: 'active' });
    expect(screen.queryByText(/Prototype/)).not.toBeInTheDocument();
    expect(screen.getByText('2 of 2 products')).toBeInTheDocument();
    const sub = row('watch-rolex-submariner');
    expect(within(sub).getByText('$9500.00')).toBeInTheDocument();
    expect(within(sub).getByText('5')).toBeInTheDocument();
    expect(within(sub).getByAltText('A Submariner on a wrist')).toHaveAttribute(
      'src',
      'https://img/sub',
    );
    const speedy = row('watch-omega-speedmaster');
    expect(within(speedy).getByText('No stock record')).toBeInTheDocument();
    expect(within(speedy).getByRole('img', { name: 'Omega Speedmaster' })).not.toHaveAttribute(
      'src',
    );
  });

  it('searches on the server when submitted, and filters by status', async () => {
    await renderCatalogue();
    catalogList.mockResolvedValue({ items: [omega], total: 1 });

    fill('Search products', ' omega ');
    expect(catalogList).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await screen.findByText('1 of 1 products');
    expect(catalogList).toHaveBeenLastCalledWith({
      limit: 100,
      offset: 0,
      status: 'active',
      q: 'omega',
    });

    fireEvent.change(screen.getByLabelText('Product status'), { target: { value: 'all' } });
    await waitFor(() =>
      expect(catalogList).toHaveBeenLastCalledWith({
        limit: 100,
        offset: 0,
        status: 'all',
        q: 'omega',
      }),
    );
  });

  it('validates a new product, including the image rules', async () => {
    await renderCatalogue();
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));

    fill('SKU', 'watch-rolex-submariner');
    fill('Price ($)', '-3');
    fill('Image URL (optional)', 'https://img/new');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));

    expect(screen.getByText('SKU already exists')).toBeInTheDocument();
    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText(/Price must be a positive amount/)).toBeInTheDocument();
    expect(screen.getByText('Describe the image for screen readers')).toBeInTheDocument();
    expect(screen.getByLabelText('SKU')).toHaveAttribute('aria-invalid', 'true');
    expect(create).not.toHaveBeenCalled();
  });

  const tudor = makeCatalogItem({
    id: 'catalog-3',
    name: 'Tudor Black Bay',
    sku: 'watch-tudor-black-bay',
    priceCents: 390000,
    imageUrl: 'https://img/bb',
    imageAlt: 'A Black Bay',
  });

  function addTudor() {
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fill('SKU', 'watch-tudor-black-bay');
    fill('Name', 'Tudor Black Bay');
    fill('Tagline', 'The heritage diver');
    fill('Long description', 'A long story.');
    fill('Price ($)', '3900');
    fill('Initial stock', '4');
    fill('Image URL (optional)', 'https://img/bb');
    fill('Image alt text', 'A Black Bay');
    expect(screen.getByRole('figure', { name: 'Storefront preview' })).toHaveTextContent(
      'The heritage diver',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
  }

  it('adds a product with its copy, image and stock record (ADR 0032)', async () => {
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
    expect(resetImages).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      sku: 'watch-tudor-black-bay',
      name: 'Tudor Black Bay',
      description: 'The heritage diver',
      longDescription: 'A long story.',
      priceCents: 390000,
      imageUrl: 'https://img/bb',
      imageAlt: 'A Black Bay',
      initialStock: 4,
    });
    const added = row('watch-tudor-black-bay');
    expect(within(added).getByText('4')).toBeInTheDocument();
    expect(screen.getByText('3 of 3 products')).toBeInTheDocument();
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
    expect(within(added).getByRole('alert')).toHaveTextContent('Failed to reach inventory service');

    fireEvent.click(
      within(added).getByRole('button', { name: 'Create stock record for watch-tudor-black-bay' }),
    );

    await waitFor(() =>
      expect(within(row('watch-tudor-black-bay')).getByText('4')).toBeInTheDocument(),
    );
    expect(ensureStock).toHaveBeenCalledWith('watch-tudor-black-bay', 4);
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
  });

  it('creates a zero stock record for an existing product without one', async () => {
    ensureStock.mockResolvedValue(
      makeInventoryItem({
        id: 'inv-2',
        sku: 'watch-omega-speedmaster',
        quantityAvailable: 0,
        quantityReserved: 0,
      }),
    );
    await renderCatalogue();

    fireEvent.click(
      within(row('watch-omega-speedmaster')).getByRole('button', {
        name: 'Create stock record for watch-omega-speedmaster',
      }),
    );

    await waitFor(() =>
      expect(
        within(row('watch-omega-speedmaster')).getByRole('button', {
          name: 'Increase stock for watch-omega-speedmaster',
        }),
      ).toBeInTheDocument(),
    );
    expect(ensureStock).toHaveBeenCalledWith('watch-omega-speedmaster', 0);
  });

  const rolexDetail: CatalogDetail = { ...rolex, longDescription: 'Since 1953.' };

  it('edits copy and image from the full entry; the SKU stays read-only', async () => {
    catalogGet.mockResolvedValue(rolexDetail);
    save.mockResolvedValue({
      ...rolexDetail,
      description: 'The original diver',
      priceCents: 990000,
    });
    await renderCatalogue();

    fireEvent.click(screen.getByRole('button', { name: 'Edit watch-rolex-submariner' }));

    const form = await screen.findByRole('form', { name: 'Edit watch-rolex-submariner' });
    expect(catalogGet).toHaveBeenCalledWith('catalog-1');
    expect(within(form).getByLabelText('SKU')).toHaveAttribute('readonly');
    expect(within(form).getByLabelText('Long description')).toHaveValue('Since 1953.');
    fill('Tagline', 'The original diver');
    fill('Price ($)', '9900');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Saved Rolex Submariner.');
    expect(resetImages).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('catalog-1', {
      name: 'Rolex Submariner',
      description: 'The original diver',
      priceCents: 990000,
      longDescription: 'Since 1953.',
      imageUrl: 'https://img/sub',
      imageAlt: 'A Submariner on a wrist',
    });
    expect(within(row('watch-rolex-submariner')).getByText('$9900.00')).toBeInTheDocument();
  });

  it('keeps the edit form open with the service error when saving fails', async () => {
    catalogGet.mockResolvedValue(rolexDetail);
    save.mockRejectedValue(new Error('imageUrl must be an absolute https URL'));
    await renderCatalogue();

    fireEvent.click(screen.getByRole('button', { name: 'Edit watch-rolex-submariner' }));
    await screen.findByRole('form', { name: 'Edit watch-rolex-submariner' });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'imageUrl must be an absolute https URL',
    );
    expect(screen.getByRole('form', { name: 'Edit watch-rolex-submariner' })).toBeInTheDocument();
  });

  it('shows a row error when the entry cannot be read for editing', async () => {
    catalogGet.mockRejectedValue(new Error('Catalog not found'));
    await renderCatalogue();

    fireEvent.click(screen.getByRole('button', { name: 'Edit watch-rolex-submariner' }));

    expect(await within(row('watch-rolex-submariner')).findByRole('alert')).toHaveTextContent(
      'Catalog not found',
    );
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('retires after confirmation and drops the row from the Active list', async () => {
    setStatus.mockResolvedValue({ ...rolexDetail, status: 'retired' });
    await renderCatalogue();

    fireEvent.click(screen.getByRole('button', { name: 'Retire watch-rolex-submariner' }));
    expect(setStatus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm retire watch-rolex-submariner' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Retired Rolex Submariner.');
    expect(setStatus).toHaveBeenCalledWith('catalog-1', 'retired');
    expect(screen.queryByRole('cell', { name: 'watch-rolex-submariner' })).not.toBeInTheDocument();
    expect(screen.getByText('1 of 1 products')).toBeInTheDocument();
  });

  it('restores a retired product in the All view', async () => {
    catalogList.mockResolvedValue({
      items: [{ ...rolex, status: 'retired' }, omega],
      total: 2,
    });
    setStatus.mockResolvedValue({ ...rolexDetail, status: 'active' });
    await renderCatalogue();
    fireEvent.change(screen.getByLabelText('Product status'), { target: { value: 'all' } });
    await waitFor(() =>
      expect(catalogList).toHaveBeenLastCalledWith({ limit: 100, offset: 0, status: 'all' }),
    );
    await screen.findByRole('table', { name: 'Catalogue' });
    expect(
      within(row('watch-rolex-submariner')).getByText('hidden from the storefront'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Restore watch-rolex-submariner' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Restored Rolex Submariner.');
    expect(setStatus).toHaveBeenCalledWith('catalog-1', 'active');
    expect(within(row('watch-rolex-submariner')).getByText('Active')).toBeInTheDocument();
  });

  it('shows a row error when retiring fails', async () => {
    setStatus.mockRejectedValue(new Error('Invalid operator token'));
    await renderCatalogue();

    fireEvent.click(screen.getByRole('button', { name: 'Retire watch-rolex-submariner' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm retire watch-rolex-submariner' }));

    expect(await within(row('watch-rolex-submariner')).findByRole('alert')).toHaveTextContent(
      'Invalid operator token',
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

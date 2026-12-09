// SPDX-License-Identifier: MIT

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Catalog from './Catalog';
import { catalogClient, type CatalogItem } from '../../services/catalogClient';
import { cartClient } from '../../services/cartClient';
import { getOrCreateCartId } from '../../services/cartId';

vi.mock('../../services/catalogClient', () => ({
  catalogClient: { list: vi.fn() },
}));

vi.mock('../../components/ProductOverlay/ProductOverlay', () => ({
  default: ({
    catalogId,
    name,
    onClose,
  }: {
    catalogId: string;
    name: string;
    onClose: () => void;
  }) => (
    <div role="dialog" aria-label={`Overlay ${name}`} data-catalog-id={catalogId}>
      <button onClick={onClose}>Close overlay</button>
    </div>
  ),
}));

vi.mock('../../services/cartClient', () => ({
  cartClient: { addItem: vi.fn() },
}));

vi.mock('../../services/cartId', () => ({
  getOrCreateCartId: vi.fn(),
}));

const list = vi.mocked(catalogClient.list);
const addItem = vi.mocked(cartClient.addItem);
const getOrCreateCartIdMock = vi.mocked(getOrCreateCartId);

function makeItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: '1',
    name: 'Widget',
    description: 'A widget',
    priceCents: 1999,
    sku: 'WID-1',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('Catalog', () => {
  beforeEach(() => {
    list.mockReset();
    addItem.mockReset();
    getOrCreateCartIdMock.mockReset();
  });

  it('shows a loading state on mount', async () => {
    let resolveList!: (value: { items: CatalogItem[]; total: number }) => void;
    list.mockReturnValue(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );

    render(<Catalog />);

    expect(screen.getByText('Loading...')).toBeInTheDocument();

    resolveList({ items: [], total: 0 });
    await waitFor(() => expect(screen.queryByText('Loading...')).not.toBeInTheDocument());
  });

  it('renders fetched items with name, sku, and formatted price', async () => {
    list.mockResolvedValue({
      items: [makeItem({ name: 'Widget', sku: 'WID-1', priceCents: 1999 })],
      total: 1,
    });

    render(<Catalog />);

    expect(await screen.findByText(/Widget/)).toBeInTheDocument();
    expect(screen.getByText(/WID-1/)).toBeInTheDocument();
    expect(screen.getByText(/\$19\.99/)).toBeInTheDocument();
  });

  it('renders a WatchArt dial as a card grid for each item', async () => {
    list.mockResolvedValue({
      items: [makeItem({ name: 'Widget', sku: 'WID-1' })],
      total: 1,
    });

    const { container } = render(<Catalog />);

    await screen.findByText(/Widget/);
    expect(container.querySelectorAll('.catalog-card')).toHaveLength(1);
    expect(container.querySelectorAll('.watch-art')).toHaveLength(1);
  });

  it('loads more on click, appends the next page, and hides the button at total', async () => {
    list
      .mockResolvedValueOnce({
        items: [makeItem({ id: '1', name: 'First' })],
        total: 2,
      })
      .mockResolvedValueOnce({
        items: [makeItem({ id: '2', name: 'Second' })],
        total: 2,
      });

    render(<Catalog />);

    await screen.findByText(/First/);
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));

    await screen.findByText(/Second/);
    expect(list).toHaveBeenLastCalledWith({ limit: 20, offset: 1 });
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('shows an error and working Retry button when the initial fetch fails', async () => {
    list
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({ items: [makeItem()], total: 1 });

    render(<Catalog />);

    await screen.findByText('network down');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await screen.findByText(/Widget/);
    expect(screen.queryByText('network down')).not.toBeInTheDocument();
  });

  it('shows an error and working Retry button when load-more fails, keeping existing items', async () => {
    list
      .mockResolvedValueOnce({ items: [makeItem({ id: '1' })], total: 2 })
      .mockRejectedValueOnce(new Error('load more failed'))
      .mockResolvedValueOnce({
        items: [makeItem({ id: '2', name: 'Second' })],
        total: 2,
      });

    render(<Catalog />);

    await screen.findByText(/Widget/);
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));

    await screen.findByText('load more failed');
    expect(screen.getByText(/Widget/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await screen.findByText(/Second/);
    expect(screen.queryByText('load more failed')).not.toBeInTheDocument();
  });

  it('adds an item to the cart and shows confirmation', async () => {
    list.mockResolvedValue({ items: [makeItem({ sku: 'WID-1' })], total: 1 });
    getOrCreateCartIdMock.mockResolvedValue('cart-1');
    addItem.mockResolvedValue({
      id: 'cart-1',
      items: { 'WID-1': 1 },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    render(<Catalog />);

    await screen.findByText(/Widget/);
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    await screen.findByRole('button', { name: 'Added' });
    expect(getOrCreateCartIdMock).toHaveBeenCalledOnce();
    expect(addItem).toHaveBeenCalledWith('cart-1', 'WID-1', 1);
  });

  it('shows an inline error and working Retry when adding to cart fails', async () => {
    list.mockResolvedValue({ items: [makeItem({ sku: 'WID-1' })], total: 1 });
    getOrCreateCartIdMock.mockResolvedValue('cart-1');
    addItem.mockRejectedValueOnce(new Error('cart service down')).mockResolvedValueOnce({
      id: 'cart-1',
      items: { 'WID-1': 1 },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    render(<Catalog />);

    await screen.findByText(/Widget/);
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    await screen.findByText('cart service down');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await screen.findByRole('button', { name: 'Added' });
    expect(screen.queryByText('cart service down')).not.toBeInTheDocument();
  });

  it('renders each card with its catalogue image, or a placeholder', async () => {
    list.mockResolvedValue({
      items: [
        makeItem({ id: '1', imageUrl: 'https://img/w', imageAlt: 'A widget on a desk' }),
        makeItem({ id: '2', name: 'Gadget', sku: 'GAD-1', imageUrl: null }),
      ],
      total: 2,
    });

    render(<Catalog />);

    expect(await screen.findByAltText('A widget on a desk')).toHaveAttribute(
      'src',
      'https://img/w',
    );
    expect(screen.getByRole('img', { name: 'Gadget' })).not.toHaveAttribute('src');
  });

  it('opens the product overlay from the picture and returns focus on close', async () => {
    list.mockResolvedValue({ items: [makeItem({ id: 'c-9', name: 'Gadget' })], total: 1 });
    render(<Catalog />);

    const picture = await screen.findByRole('button', { name: 'View details for Gadget' });
    picture.focus();
    fireEvent.click(picture);

    const dialog = screen.getByRole('dialog', { name: 'Overlay Gadget' });
    expect(dialog).toHaveAttribute('data-catalog-id', 'c-9');
    fireEvent.click(screen.getByRole('button', { name: 'Close overlay' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(picture).toHaveFocus();
  });
});

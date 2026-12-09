// SPDX-License-Identifier: MIT

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProductOverlay from './ProductOverlay';
import { catalogClient, type CatalogDetail } from '../../services/catalogClient';

vi.mock('../../services/catalogClient', () => ({
  catalogClient: { get: vi.fn() },
}));

vi.mock('../../services/catalogImages', () => ({
  useCatalogImage: () => null,
}));

const get = vi.mocked(catalogClient.get);

const detail: CatalogDetail = {
  id: 'c-1',
  name: 'Rolex Submariner',
  description: 'The diver',
  priceCents: 950000,
  sku: 'watch-rolex-submariner',
  longDescription: 'First paragraph.\n\nSecond paragraph.',
  imageUrl: 'https://img/sub',
  imageAlt: 'A Submariner on a wrist',
  status: 'active',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function renderOverlay(onClose = vi.fn()) {
  render(<ProductOverlay catalogId="c-1" name="Rolex Submariner" onClose={onClose} />);
  return onClose;
}

describe('ProductOverlay', () => {
  beforeEach(() => {
    get.mockReset();
  });

  it('is a modal dialog named by the product, loading its details', async () => {
    get.mockResolvedValue(detail);
    renderOverlay();

    const dialog = screen.getByRole('dialog', { name: 'Rolex Submariner' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('Loading…')).toBeInTheDocument();

    expect(await within(dialog).findByText('First paragraph.')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('c-1');
    expect(within(dialog).getByText('Second paragraph.')).toBeInTheDocument();
    expect(within(dialog).getByText('The diver')).toBeInTheDocument();
    expect(within(dialog).getByText('$9500.00')).toBeInTheDocument();
    expect(within(dialog).getByAltText('A Submariner on a wrist')).toHaveAttribute(
      'src',
      'https://img/sub',
    );
  });

  it('shows a placeholder and a note when there is no image or long description', async () => {
    get.mockResolvedValue({ ...detail, imageUrl: null, imageAlt: null, longDescription: null });
    renderOverlay();

    expect(await screen.findByText('No further description.')).toBeInTheDocument();
    expect(
      within(screen.getByRole('dialog')).getByRole('img', { name: 'Rolex Submariner' }),
    ).not.toHaveAttribute('src');
  });

  it('shows the error with a working Retry', async () => {
    get.mockRejectedValueOnce(new Error('Catalog not found')).mockResolvedValueOnce(detail);
    renderOverlay();

    expect(await screen.findByRole('alert')).toHaveTextContent('Catalog not found');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('First paragraph.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('closes on Esc, the Close button and a backdrop click, not a click inside', async () => {
    get.mockResolvedValue(detail);
    const onClose = renderOverlay();
    await screen.findByText('First paragraph.');

    fireEvent.mouseDown(screen.getByText('First paragraph.'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.mouseDown(screen.getByTestId('product-overlay-backdrop'));

    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('moves focus to Close and keeps Tab inside the dialog', async () => {
    get.mockRejectedValue(new Error('down'));
    renderOverlay();
    const close = screen.getByRole('button', { name: 'Close' });
    await waitFor(() => expect(close).toHaveFocus());
    const retry = await screen.findByRole('button', { name: 'Retry' });

    retry.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(retry).toHaveFocus();
  });

  it('returns focus to what opened it when it unmounts', async () => {
    get.mockResolvedValue(detail);
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    const { unmount } = render(
      <ProductOverlay catalogId="c-1" name="Rolex Submariner" onClose={vi.fn()} />,
    );
    await screen.findByText('First paragraph.');
    unmount();

    expect(trigger).toHaveFocus();
    trigger.remove();
  });

  it('keeps focus where it is when the parent re-renders with a new onClose', async () => {
    get.mockResolvedValue(detail);
    const { rerender } = render(
      <ProductOverlay catalogId="c-1" name="Rolex Submariner" onClose={() => {}} />,
    );
    await screen.findByText('First paragraph.');
    const close = screen.getByRole('button', { name: 'Close' });
    close.blur();
    const onClose = vi.fn();

    rerender(<ProductOverlay catalogId="c-1" name="Rolex Submariner" onClose={onClose} />);
    expect(close).not.toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

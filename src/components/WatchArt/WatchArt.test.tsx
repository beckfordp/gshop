// SPDX-License-Identifier: MIT

import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WatchArt from './WatchArt';
import { useCatalogImage } from '../../services/catalogImages';

vi.mock('../../services/catalogImages', () => ({
  useCatalogImage: vi.fn(),
}));

const lookup = vi.mocked(useCatalogImage);

afterEach(() => lookup.mockReset());

describe('WatchArt', () => {
  it('renders a given catalogue image with its alt text, without a lookup', () => {
    lookup.mockReturnValue(null);
    render(
      <WatchArt
        sku="watch-rolex-submariner"
        name="Rolex Submariner"
        image={{ url: 'https://img/sub', alt: 'A Submariner on a wrist' }}
      />,
    );

    expect(screen.getByAltText('A Submariner on a wrist')).toHaveAttribute(
      'src',
      'https://img/sub',
    );
    expect(lookup).toHaveBeenCalledWith(null);
  });

  it('looks the sku up when no image is given', () => {
    lookup.mockReturnValue({ url: 'https://img/sub', alt: 'Looked up' });
    render(<WatchArt sku="watch-rolex-submariner" name="Rolex Submariner" />);

    expect(lookup).toHaveBeenCalledWith('watch-rolex-submariner');
    expect(screen.getByAltText('Looked up')).toHaveAttribute('src', 'https://img/sub');
  });

  it('shows a placeholder labelled with the name when there is no image', () => {
    lookup.mockReturnValue(null);
    render(<WatchArt sku="x" name="Rolex Submariner" image={null} />);

    expect(screen.getByRole('img', { name: 'Rolex Submariner' })).not.toHaveAttribute('src');
  });

  it('shows the placeholder while the lookup is loading', () => {
    lookup.mockReturnValue(undefined);
    render(<WatchArt sku="x" name="Rolex Submariner" />);

    expect(screen.getByRole('img', { name: 'Rolex Submariner' })).toHaveClass(
      'watch-art__placeholder',
    );
  });
});

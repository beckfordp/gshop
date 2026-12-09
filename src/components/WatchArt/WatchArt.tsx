// SPDX-License-Identifier: MIT
// Product picture from the catalogue (`imageUrl`/`imageAlt`, gluon ADM-19).
// Screens holding a catalogue item pass `image`; screens that only know the
// SKU (cart, checkout, orders) let it look the SKU up. No image → a
// placeholder labelled with the product name.

import { useCatalogImage, type CatalogImage } from '../../services/catalogImages';
import './WatchArt.css';

interface WatchArtProps {
  sku: string;
  name: string;
  size?: number;
  /** Known image (`null` = none); omit to look the SKU up. */
  image?: CatalogImage | null;
}

export default function WatchArt({ sku, name, size = 72, image }: WatchArtProps) {
  const looked = useCatalogImage(image === undefined ? sku : null);
  const shown = image === undefined ? looked : image;
  return (
    <div className="watch-art" style={{ width: size, height: size }}>
      {shown ? (
        <img className="watch-art__photo" src={shown.url} alt={shown.alt} />
      ) : (
        <div className="watch-art__placeholder" role="img" aria-label={name} />
      )}
    </div>
  );
}

// SPDX-License-Identifier: MIT
// Admin Catalogue form values, validation and request bodies (gluon ADM-19).
// Validation mirrors catalog-service's CatalogRules so most mistakes are
// caught before a round trip; the service's own message still wins on save.

import type { CatalogCopy, CatalogDetail } from '../../services/catalogClient';
import type { NewProduct } from '../../services/productCreation';

export interface ProductFormValues {
  sku: string;
  name: string;
  /** The card tagline (catalogue `description`). */
  description: string;
  longDescription: string;
  price: string;
  initialStock: string;
  imageUrl: string;
  imageAlt: string;
}

export type ProductFormErrors = Partial<Record<keyof ProductFormValues, string>>;

const SKU_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;
const MAX_IMAGE_URL = 2048;
const MAX_IMAGE_ALT = 300;

export function emptyForm(): ProductFormValues {
  return {
    sku: '',
    name: '',
    description: '',
    longDescription: '',
    price: '',
    initialStock: '0',
    imageUrl: '',
    imageAlt: '',
  };
}

export function formFor(product: CatalogDetail): ProductFormValues {
  return {
    sku: product.sku,
    name: product.name,
    description: product.description,
    longDescription: product.longDescription ?? '',
    price: (product.priceCents / 100).toFixed(2),
    initialStock: '0',
    imageUrl: product.imageUrl ?? '',
    imageAlt: product.imageAlt ?? '',
  };
}

/** `existingSkus` and initial stock are checked only when adding — SKUs are
 * immutable on edit. */
export function validateProduct(
  values: ProductFormValues,
  { adding, existingSkus }: { adding: boolean; existingSkus: string[] },
): ProductFormErrors {
  const errors: ProductFormErrors = {};
  const sku = values.sku.trim();
  if (adding) {
    if (!sku) errors.sku = 'SKU is required';
    else if (!SKU_PATTERN.test(sku)) errors.sku = 'Use lowercase letters, digits and hyphens';
    else if (existingSkus.includes(sku)) errors.sku = 'SKU already exists';
    if (!/^\d+$/.test(values.initialStock.trim())) {
      errors.initialStock = 'Initial stock must be a whole number';
    }
  }
  if (!values.name.trim()) errors.name = 'Name is required';
  const price = values.price.trim();
  if (!PRICE_PATTERN.test(price) || Number(price) <= 0) {
    errors.price = 'Price must be a positive amount, e.g. 4500.00';
  }
  const imageUrl = values.imageUrl.trim();
  const imageAlt = values.imageAlt.trim();
  if (imageUrl) {
    if (!/^https:\/\/\S+$/.test(imageUrl)) {
      errors.imageUrl = 'Image URL must start with https://';
    } else if (imageUrl.length > MAX_IMAGE_URL) {
      errors.imageUrl = `Image URL must be at most ${MAX_IMAGE_URL} characters`;
    }
    if (!imageAlt) {
      errors.imageAlt = 'Describe the image for screen readers';
    } else if (imageAlt.length > MAX_IMAGE_ALT) {
      errors.imageAlt = `Alt text must be at most ${MAX_IMAGE_ALT} characters`;
    }
  } else if (imageAlt) {
    errors.imageAlt = 'Add an image URL or clear the alt text';
  }
  return errors;
}

function optional(value: string): string | null {
  return value.trim() || null;
}

export function toCopy(values: ProductFormValues): CatalogCopy {
  return {
    name: values.name.trim(),
    description: values.description.trim(),
    priceCents: Math.round(Number(values.price.trim()) * 100),
    longDescription: optional(values.longDescription),
    imageUrl: optional(values.imageUrl),
    imageAlt: optional(values.imageAlt),
  };
}

export function toNewProduct(values: ProductFormValues): NewProduct {
  return {
    ...toCopy(values),
    sku: values.sku.trim(),
    initialStock: Number(values.initialStock.trim()),
  };
}

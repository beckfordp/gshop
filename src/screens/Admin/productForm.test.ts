// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import {
  emptyForm,
  formFor,
  toCopy,
  toNewProduct,
  validateProduct,
  type ProductFormValues,
} from './productForm';

const valid: ProductFormValues = {
  sku: 'watch-new',
  name: ' New Watch ',
  description: ' Tagline ',
  longDescription: ' Long copy ',
  price: '45.50',
  initialStock: '3',
  imageUrl: ' https://img/new ',
  imageAlt: ' A new watch ',
};

const add = { adding: true, existingSkus: ['watch-old'] };
const edit = { adding: false, existingSkus: [] };

describe('productForm', () => {
  it('starts empty with zero stock', () => {
    expect(emptyForm()).toEqual({
      sku: '',
      name: '',
      description: '',
      longDescription: '',
      price: '',
      initialStock: '0',
      imageUrl: '',
      imageAlt: '',
    });
  });

  it('fills from a catalogue entry, absent fields as empty', () => {
    expect(
      formFor({
        id: 'c',
        sku: 'watch-a',
        name: 'A',
        description: 'Tag',
        priceCents: 450050,
        longDescription: null,
        imageUrl: 'https://img/a',
        createdAt: '',
        updatedAt: '',
      }),
    ).toEqual({
      sku: 'watch-a',
      name: 'A',
      description: 'Tag',
      longDescription: '',
      price: '4500.50',
      initialStock: '0',
      imageUrl: 'https://img/a',
      imageAlt: '',
    });
  });

  it('accepts a valid form and trims into the request bodies', () => {
    expect(validateProduct(valid, add)).toEqual({});
    expect(toCopy(valid)).toEqual({
      name: 'New Watch',
      description: 'Tagline',
      priceCents: 4550,
      longDescription: 'Long copy',
      imageUrl: 'https://img/new',
      imageAlt: 'A new watch',
    });
    expect(toNewProduct(valid)).toEqual({ ...toCopy(valid), sku: 'watch-new', initialStock: 3 });
  });

  it('sends cleared optional fields as null', () => {
    const cleared = { ...valid, longDescription: ' ', imageUrl: '', imageAlt: '' };
    expect(toCopy(cleared)).toMatchObject({
      longDescription: null,
      imageUrl: null,
      imageAlt: null,
    });
  });

  it('mirrors the catalogue image rules', () => {
    const errors = (values: Partial<ProductFormValues>) =>
      validateProduct({ ...valid, ...values }, edit);
    expect(errors({ imageUrl: 'http://img/x' }).imageUrl).toBe(
      'Image URL must start with https://',
    );
    expect(errors({ imageUrl: `https://${'a'.repeat(2041)}` }).imageUrl).toBe(
      'Image URL must be at most 2048 characters',
    );
    expect(errors({ imageAlt: ' ' }).imageAlt).toBe('Describe the image for screen readers');
    expect(errors({ imageAlt: 'a'.repeat(301) }).imageAlt).toBe(
      'Alt text must be at most 300 characters',
    );
    expect(errors({ imageUrl: '', imageAlt: 'orphan' }).imageAlt).toBe(
      'Add an image URL or clear the alt text',
    );
    expect(errors({ imageUrl: '', imageAlt: '' })).toEqual({});
  });

  it('checks sku and stock only when adding', () => {
    const bad = { ...valid, sku: 'watch-old', initialStock: '-1' };
    expect(validateProduct(bad, add)).toMatchObject({
      sku: 'SKU already exists',
      initialStock: 'Initial stock must be a whole number',
    });
    expect(validateProduct(bad, edit)).toEqual({});
  });
});

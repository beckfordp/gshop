// SPDX-License-Identifier: MIT

import { CATALOG_SERVICE_URL, OPERATOR_TOKEN } from './env';
import { checkHealth } from './health';
import { serverErrorMessage } from './httpError';

// Real catalog-service contracts:
// gluon/services/catalog-service/src/main/scala/catalogservice/CatalogRoutes.scala

export type CatalogStatus = 'active' | 'retired';
export type CatalogStatusFilter = CatalogStatus | 'all';

/** A list entry (`CatalogSummaryResponse`). The image and status fields are
 * optional because gluon-local's Rust port doesn't send them yet. */
export interface CatalogItem {
  id: string;
  name: string;
  /** The card tagline. */
  description: string;
  priceCents: number;
  sku: string;
  imageUrl?: string | null;
  imageAlt?: string | null;
  status?: CatalogStatus;
  createdAt: string;
  updatedAt: string;
}

/** `GET /catalogs/{id}`: adds the overlay copy the list leaves out. */
export interface CatalogDetail extends CatalogItem {
  longDescription?: string | null;
}

/** Copy and image fields shared by create and update. */
export interface CatalogCopy {
  name: string;
  description: string;
  priceCents: number;
  longDescription?: string | null;
  imageUrl?: string | null;
  imageAlt?: string | null;
}

/** POST /catalogs body. */
export interface NewCatalogEntry extends CatalogCopy {
  sku: string;
}

/** PATCH /catalogs/{id} body: a full replace of the copy; `status` omitted
 * leaves it unchanged (gluon ADM-15). */
export interface CatalogUpdate extends CatalogCopy {
  status?: CatalogStatus;
}

export interface CatalogListResult {
  items: CatalogItem[];
  total: number;
}

export interface CatalogListQuery {
  limit: number;
  offset: number;
  /** Server default is `active`. */
  status?: CatalogStatusFilter;
  /** Name/SKU search (gluon ADM-18). */
  q?: string;
}

export class CatalogClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogClientError';
  }
}

function baseUrl(): string {
  if (!catalogClient.baseUrl) {
    throw new CatalogClientError('Catalog service URL is not configured');
  }
  return catalogClient.baseUrl;
}

async function send(url: string, init?: RequestInit): Promise<Response> {
  try {
    return init ? await fetch(url, init) : await fetch(url);
  } catch (error) {
    // `error` is `unknown` under strict mode; fetch failures (network down,
    // DNS, CORS) are always Error instances in practice, but narrow safely.
    const message = error instanceof Error ? error.message : String(error);
    throw new CatalogClientError(`Failed to reach catalog service: ${message}`);
  }
}

async function failure(response: Response, what: string): Promise<CatalogClientError> {
  return new CatalogClientError(
    await serverErrorMessage(
      response,
      `Catalog ${what} request failed with status ${response.status}`,
    ),
  );
}

// Writes carry the dev operator token (ADR 0024, gluon ADM-16).
function writeInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPERATOR_TOKEN}`,
    },
    body: JSON.stringify(body),
  };
}

async function list({ limit, offset, status, q }: CatalogListQuery): Promise<CatalogListResult> {
  const params = [`limit=${limit}`, `offset=${offset}`];
  if (status) params.push(`status=${status}`);
  if (q !== undefined) params.push(`q=${encodeURIComponent(q)}`);
  const response = await send(`${baseUrl()}/catalogs?${params.join('&')}`);
  if (!response.ok) {
    throw await failure(response, 'list');
  }

  const items = (await response.json()) as CatalogItem[];
  const total = Number(response.headers.get('X-Total-Count') ?? items.length);

  return { items, total };
}

async function get(id: string): Promise<CatalogDetail> {
  const response = await send(`${baseUrl()}/catalogs/${encodeURIComponent(id)}`);
  if (!response.ok) {
    throw await failure(response, 'get');
  }
  return (await response.json()) as CatalogDetail;
}

// 400 (rule break), 401 (token) and 409 (SKU taken) surface the service's
// own message.
async function create(entry: NewCatalogEntry): Promise<CatalogItem> {
  const response = await send(`${baseUrl()}/catalogs`, writeInit('POST', entry));
  if (!response.ok) {
    throw await failure(response, 'create');
  }
  return (await response.json()) as CatalogItem;
}

async function update(id: string, body: CatalogUpdate): Promise<CatalogDetail> {
  const response = await send(
    `${baseUrl()}/catalogs/${encodeURIComponent(id)}`,
    writeInit('PATCH', body),
  );
  if (!response.ok) {
    throw await failure(response, 'update');
  }
  return (await response.json()) as CatalogDetail;
}

export const catalogClient: {
  baseUrl: string | undefined;
  health: () => Promise<boolean>;
  list: typeof list;
  get: typeof get;
  create: typeof create;
  update: typeof update;
} = {
  baseUrl: CATALOG_SERVICE_URL,
  health: () => checkHealth(CATALOG_SERVICE_URL),
  list,
  get,
  create,
  update,
};

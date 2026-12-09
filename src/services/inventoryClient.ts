// SPDX-License-Identifier: MIT

import { INVENTORY_SERVICE_URL } from './env';
import { checkHealth } from './health';
import { serverErrorMessage } from './httpError';
import { errorMessage } from '../lib/format';

// Real GET /inventorys, POST /inventorys and PATCH /inventorys/{id} contracts:
// gluon/services/inventory-service/src/main/scala/inventoryservice/InventoryRoutes.scala
//
// GET /inventorys?sku=<optional> was added for gshop's admin-screen_20261010
// track — previously the only lookup was GET /inventorys/{id} by internal
// UUID, which gshop has no way to discover on its own.

export interface InventoryItem {
  id: string;
  sku: string;
  quantityAvailable: number;
  quantityReserved: number;
  createdAt: string;
  updatedAt: string;
}

export class InventoryClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryClientError';
  }
}

async function list(sku?: string): Promise<InventoryItem[]> {
  if (!inventoryClient.baseUrl) {
    throw new InventoryClientError('Inventory service URL is not configured');
  }

  const url = sku
    ? `${inventoryClient.baseUrl}/inventorys?sku=${encodeURIComponent(sku)}`
    : `${inventoryClient.baseUrl}/inventorys`;

  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new InventoryClientError(`Failed to reach inventory service: ${errorMessage(error)}`);
  }

  if (!response.ok) {
    throw new InventoryClientError(`Inventory request failed with status ${response.status}`);
  }

  return (await response.json()) as InventoryItem[];
}

// Sets quantityAvailable only: quantityReserved is owned by inventory's
// reservation ledger, and sending a page-load value would overwrite live
// reservations (TD-24).
async function adjust(id: string, quantityAvailable: number): Promise<InventoryItem> {
  if (!inventoryClient.baseUrl) {
    throw new InventoryClientError('Inventory service URL is not configured');
  }

  let response: Response;
  try {
    response = await fetch(`${inventoryClient.baseUrl}/inventorys/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantityAvailable }),
    });
  } catch (error) {
    throw new InventoryClientError(`Failed to reach inventory service: ${errorMessage(error)}`);
  }

  if (!response.ok) {
    throw new InventoryClientError(`Inventory request failed with status ${response.status}`);
  }

  return (await response.json()) as InventoryItem;
}

// Creates the stock record for a new product (ADR 0032). SKUs are unique, so
// a 409 means the record already exists: return it rather than fail, which
// makes this safe to retry after a partial product create.
async function create(sku: string, quantityAvailable: number): Promise<InventoryItem> {
  if (!inventoryClient.baseUrl) {
    throw new InventoryClientError('Inventory service URL is not configured');
  }

  let response: Response;
  try {
    response = await fetch(`${inventoryClient.baseUrl}/inventorys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sku, quantityAvailable }),
    });
  } catch (error) {
    throw new InventoryClientError(`Failed to reach inventory service: ${errorMessage(error)}`);
  }

  if (response.status === 409) {
    const existing = (await list(sku)).find((item) => item.sku === sku);
    if (!existing) {
      throw new InventoryClientError(`Stock record for ${sku} reported as existing but not found`);
    }
    return existing;
  }

  if (!response.ok) {
    throw new InventoryClientError(
      await serverErrorMessage(
        response,
        `Inventory create request failed with status ${response.status}`,
      ),
    );
  }

  return (await response.json()) as InventoryItem;
}

export const inventoryClient: {
  baseUrl: string | undefined;
  health: () => Promise<boolean>;
  list: typeof list;
  adjust: typeof adjust;
  create: typeof create;
} = {
  baseUrl: INVENTORY_SERVICE_URL,
  health: () => checkHealth(INVENTORY_SERVICE_URL),
  list,
  adjust,
  create,
};

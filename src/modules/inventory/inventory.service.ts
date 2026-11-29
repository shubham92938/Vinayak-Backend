import mongoose from 'mongoose';
import { AppError } from '../../common/http/errors.js';
import { withTransaction } from '../../config/database.js';
import { productRepository } from '../products/product.repository.js';
import { stockMovementRepository } from './inventory.repository.js';
import { IProduct } from '../products/product.model.js';

export interface StockOpInput {
  productId: string;
  quantity: number; // always positive
  notes?: string;
  referenceType?: string;
  referenceId?: string;
  movementDate?: Date;
}

function assertPositive(qty: number) {
  if (!(Number(qty) > 0)) throw AppError.validation('Quantity must be greater than zero');
}

async function loadProduct(firmId: string, productId: string, session: mongoose.ClientSession): Promise<IProduct> {
  const product = await productRepository.findById(firmId, productId, session);
  if (!product) throw AppError.notFound('Product not found');
  return product;
}

export interface MoveStockInput {
  productId: string;
  /** signed change: positive adds stock, negative removes it */
  delta: number;
  type: 'stock_in' | 'stock_out' | 'adjustment' | 'transfer_in' | 'transfer_out';
  referenceType?: string | null;
  referenceId?: string | null;
  sourceLocation?: string | null;
  destinationLocation?: string | null;
  notes?: string;
  movementDate?: Date;
  /** skip quantity change for products with stockTracking=false (documents) */
  respectTracking?: boolean;
}

/**
 * The single entry point for stock changes. Applies an atomic, guarded
 * `$inc` (never oversells, even under concurrency) and records the
 * StockMovement in the caller's transaction session.
 */
export async function moveStock(firmId: string, userId: string, input: MoveStockInput, session: mongoose.ClientSession) {
  const delta = Number(input.delta);
  if (!Number.isFinite(delta) || delta === 0) throw AppError.validation('Quantity must be greater than zero');
  const current = await productRepository.findById(firmId, input.productId, session);
  if (!current) throw AppError.notFound('Product does not belong to this firm');
  if (input.respectTracking && current.stockTracking === false) return { product: current, movement: null };

  const product = await productRepository.incrementStock(firmId, input.productId, delta, session, true);
  if (!product) {
    throw AppError.insufficientStock(`Insufficient stock for ${current.name}: ${current.quantity} ${current.unit} available`);
  }
  const after = product.quantity;
  const before = after - delta;
  const movement = await stockMovementRepository.createFirm(
    {
      firmId,
      productId: product.id,
      type: input.type,
      quantity: Math.abs(delta),
      beforeQuantity: before,
      afterQuantity: after,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      sourceLocation: input.sourceLocation ?? null,
      destinationLocation: input.destinationLocation ?? null,
      notes: input.notes ?? '',
      performedBy: userId,
      movementDate: input.movementDate ?? new Date(),
      createdBy: userId,
      updatedBy: userId,
    },
    session,
  );
  return { product, movement };
}

export async function stockIn(firmId: string, user: { id: string }, input: StockOpInput) {
  assertPositive(input.quantity);
  return withTransaction((session) =>
    moveStock(firmId, user.id, { ...input, delta: Number(input.quantity), type: 'stock_in' }, session),
  );
}

export async function stockOut(firmId: string, user: { id: string }, input: StockOpInput) {
  assertPositive(input.quantity);
  return withTransaction((session) =>
    moveStock(firmId, user.id, { ...input, delta: -Number(input.quantity), type: 'stock_out' }, session),
  );
}

export async function adjustStock(
  firmId: string,
  user: { id: string },
  input: { productId: string; newQuantity: number; reason?: string; movementDate?: Date },
) {
  if (Number(input.newQuantity) < 0) throw AppError.validation('New quantity cannot be negative');
  return withTransaction(async (session) => {
    const product = await loadProduct(firmId, input.productId, session);
    const before = product.quantity;
    const after = Number(input.newQuantity);
    await productRepository.setStock(firmId, product.id, after, session);
    product.quantity = after;
    const movement = await stockMovementRepository.createFirm(
      {
        firmId,
        productId: product.id,
        type: 'adjustment',
        quantity: after - before,
        beforeQuantity: before,
        afterQuantity: after,
        notes: input.reason ?? '',
        performedBy: user.id,
        movementDate: input.movementDate ?? new Date(),
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );
    return { product, movement };
  });
}

export async function transferStock(
  firmId: string,
  user: { id: string },
  input: { fromProductId: string; toProductId: string; quantity: number; notes?: string; movementDate?: Date },
) {
  assertPositive(input.quantity);
  if (input.fromProductId === input.toProductId) {
    throw AppError.validation('Source and destination products must differ');
  }
  return withTransaction(async (session) => {
    // Both products are loaded with the firm scope, so cross-firm transfers are impossible.
    const to = await loadProduct(firmId, input.toProductId, session);
    const outRes = await moveStock(firmId, user.id, {
      productId: input.fromProductId, delta: -Number(input.quantity), type: 'transfer_out',
      destinationLocation: to.id, notes: input.notes, movementDate: input.movementDate,
    }, session);
    const inRes = await moveStock(firmId, user.id, {
      productId: input.toProductId, delta: Number(input.quantity), type: 'transfer_in',
      sourceLocation: outRes.product.id, notes: input.notes, movementDate: input.movementDate,
    }, session);
    return { from: outRes.product, to: inRes.product, movementOut: outRes.movement, movementIn: inRes.movement };
  });
}

export async function getProductHistory(firmId: string, productId: string, limit = 100) {
  // Verify product belongs to firm (do not leak existence of other-firm products).
  const product = await productRepository.findById(firmId, productId);
  if (!product) throw AppError.notFound('Product not found');
  const movements = await stockMovementRepository.listByProduct(firmId, productId, limit);
  return { product, movements };
}

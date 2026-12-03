import { moveStock } from '../inventory/inventory.service.js';
import { AppError } from '../../common/http/errors.js';
import { withTransaction } from '../../config/database.js';
import { getFinancialYear } from '../../common/utils/financial-year.js';
import { generateDocumentNumber } from '../../common/services/numbering.js';
import { computeLineTotalPaise, computeDocumentTotalsPaise, toPaise } from '../../common/money/index.js';
import { productRepository } from '../products/product.repository.js';
import { stockMovementRepository } from '../inventory/inventory.repository.js';
import { vendorRepository } from '../vendors/vendor.repository.js';
import { purchaseOrderRepository, PO_SER_OPT } from './purchase-order.repository.js';
import { serialize } from '../../common/utils/serialize.js';
import { AuthUser } from '../../common/permissions/index.js';

async function buildItems(firmId: string, items: any[]) {
  const lineItems: any[] = [];
  const lineResults: any[] = [];
  for (const it of items) {
    if (!(Number(it.quantity) > 0)) throw AppError.validation('Item quantity must be greater than zero');
    const product = await productRepository.findById(firmId, it.productId);
    if (!product) throw AppError.notFound(`Product ${it.productId} does not belong to this firm`);
    const price = it.price ?? product.buyingPrice / 100;
    const calc = computeLineTotalPaise({ price, quantity: it.quantity, discount: it.discount ?? 0, taxPct: it.taxPct ?? 0 });
    lineResults.push(calc);
    lineItems.push({
      productId: product.id,
      name: product.name,
      code: product.code,
      quantity: it.quantity,
      price: toPaise(price),
      taxPct: it.taxPct ?? 0,
      lineTotal: calc.lineTotal,
      image: product.image?.storagePath ?? null, // storage path; URLs are signed on read
    });
  }
  return { lineItems, lineResults };
}

export async function createPurchaseOrder(firmId: string, user: AuthUser, body: any) {
  const vendor = await vendorRepository.findById(firmId, body.vendorId);
  if (!vendor) throw AppError.notFound('Vendor does not belong to this firm');
  const { lineItems, lineResults } = await buildItems(firmId, body.items);
  const totals = computeDocumentTotalsPaise({ items: lineResults, discount: body.discount ?? 0 });
  const fy = getFinancialYear(new Date(body.orderDate ?? new Date()));
  const number = await generateDocumentNumber({ firmId, type: 'purchase_order', prefix: 'PO', financialYear: fy });
  const doc = await purchaseOrderRepository.createFirm({
    firmId,
    number,
    vendorId: vendor.id,
    vendorSnapshot: { id: vendor.id, name: vendor.name, code: vendor.code, gstin: vendor.gstin },
    items: lineItems,
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxTotal: totals.taxTotal,
    total: totals.total,
    status: 'Draft',
    expectedDelivery: body.expectedDelivery ? new Date(body.expectedDelivery) : null,
    receivedQty: 0,
    receivedItems: [],
    notes: body.notes ?? '',
    createdBy: user.id,
    updatedBy: user.id,
  });
  return serialize(doc, PO_SER_OPT);
}

export async function confirmPurchaseOrder(firmId: string, id: string) {
  const doc = await purchaseOrderRepository.findById(firmId, id);
  if (!doc) throw AppError.notFound('Purchase order not found');
  if (doc.status === 'Cancelled') throw AppError.invalidStatusTransition('Cannot confirm a cancelled order');
  const updated = await purchaseOrderRepository.update(firmId, id, { status: 'Confirmed' });
  return serialize(updated, PO_SER_OPT);
}

export async function receivePurchaseOrder(firmId: string, id: string, user: AuthUser, body: { items: { productId: string; quantity: number }[]; notes?: string }) {
  return withTransaction(async (session) => {
    const order = await purchaseOrderRepository.findById(firmId, id, session);
    if (!order) throw AppError.notFound('Purchase order not found');
    if (order.status === 'Cancelled') throw AppError.invalidStatusTransition('Cannot receive a cancelled order');
    if (order.status === 'Draft') throw AppError.invalidStatusTransition('Confirm the order before receiving');

    // Aggregate by product on both sides so duplicate lines (on the order or in
    // the request) can never push a product past its ordered quantity.
    const orderedMap = new Map<string, number>();
    order.items.forEach((i) => orderedMap.set(i.productId, (orderedMap.get(i.productId) ?? 0) + i.quantity));
    const receivedMap = new Map<string, number>();
    order.receivedItems.forEach((r) => receivedMap.set(r.productId, (receivedMap.get(r.productId) ?? 0) + r.quantity));
    const requested = new Map<string, number>();
    for (const ri of body.items) requested.set(ri.productId, (requested.get(ri.productId) ?? 0) + ri.quantity);

    for (const [productId, qty] of requested) {
      if (!orderedMap.has(productId)) throw AppError.notFound(`Product ${productId} is not on this order`);
      const remaining = orderedMap.get(productId)! - (receivedMap.get(productId) ?? 0);
      if (qty > remaining) {
        const name = order.items.find((i) => i.productId === productId)?.name ?? productId;
        throw AppError.validation(`Cannot receive ${qty}; only ${remaining} remaining for ${name}`);
      }
    }

    for (const ri of body.items) {
      await moveStock(firmId, user.id, {
        productId: ri.productId,
        delta: ri.quantity,
        type: 'stock_in',
        referenceType: 'purchase_order_receive',
        referenceId: String(order._id),
        notes: body.notes ?? `Receive ${order.number}`,
        respectTracking: true,
      }, session);
    }

    const newReceived = [...order.receivedItems];
    for (const ri of body.items) {
      const existing = newReceived.find((r) => r.productId === ri.productId);
      if (existing) existing.quantity += ri.quantity;
      else newReceived.push({ productId: ri.productId, quantity: ri.quantity });
    }
    const totalOrdered = order.items.reduce((s, i) => s + i.quantity, 0);
    const totalReceived = newReceived.reduce((s, i) => s + i.quantity, 0);
    const status: any = totalReceived >= totalOrdered ? 'Received' : 'Partially Received';

    const updated = await purchaseOrderRepository.modelRef.findOneAndUpdate(
      { _id: order._id, firmId },
      { $set: { receivedItems: newReceived, receivedQty: totalReceived, status, updatedAt: new Date() } },
      { new: true, session },
    );
    return serialize(updated, PO_SER_OPT);
  });
}

export async function cancelPurchaseOrder(firmId: string, id: string) {
  const doc = await purchaseOrderRepository.findById(firmId, id);
  if (!doc) throw AppError.notFound('Purchase order not found');
  if (doc.status === 'Cancelled') throw AppError.invalidStatusTransition('Order already cancelled');
  if (doc.receivedQty > 0) throw AppError.validation('Reverse receipts before cancelling');
  const updated = await purchaseOrderRepository.update(firmId, id, { status: 'Cancelled' });
  return serialize(updated, PO_SER_OPT);
}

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
import { resolveImageUrl } from '../uploads/upload.service.js';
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
      image: product.image ? await resolveImageUrl(product.image) : null,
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

    const receivedMap = new Map<string, number>();
    order.receivedItems.forEach((r) => receivedMap.set(r.productId, (receivedMap.get(r.productId) ?? 0) + r.quantity));

    for (const ri of body.items) {
      const oi = order.items.find((i) => i.productId === ri.productId);
      if (!oi) throw AppError.notFound(`Product ${ri.productId} is not on this order`);
      const remaining = oi.quantity - (receivedMap.get(ri.productId) ?? 0);
      if (ri.quantity > remaining) {
        throw AppError.validation(`Cannot receive ${ri.quantity}; only ${remaining} remaining for ${oi.name}`);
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

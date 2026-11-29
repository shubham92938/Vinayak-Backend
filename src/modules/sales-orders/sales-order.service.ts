import { moveStock } from '../inventory/inventory.service.js';
import { AppError } from '../../common/http/errors.js';
import { withTransaction } from '../../config/database.js';
import { getFinancialYear } from '../../common/utils/financial-year.js';
import { generateDocumentNumber } from '../../common/services/numbering.js';
import { computeLineTotalPaise, computeDocumentTotalsPaise, toPaise } from '../../common/money/index.js';
import { productRepository } from '../products/product.repository.js';
import { stockMovementRepository } from '../inventory/inventory.repository.js';
import { customerRepository } from '../customers/customer.repository.js';
import { salesOrderRepository, SALES_ORDER_SER_OPT } from './sales-order.repository.js';
import { saleRepository } from '../sales/sale.repository.js';
import { createSale } from '../sales/sale.service.js';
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
    const price = it.price ?? product.sellingPrice / 100;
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

export async function createSalesOrder(firmId: string, user: AuthUser, body: any) {
  const customer = await customerRepository.findById(firmId, body.customerId);
  if (!customer) throw AppError.notFound('Customer does not belong to this firm');
  const { lineItems, lineResults } = await buildItems(firmId, body.items);
  const totals = computeDocumentTotalsPaise({ items: lineResults, discount: body.discount ?? 0 });
  const fy = getFinancialYear(new Date(body.orderDate ?? new Date()));
  const number = await generateDocumentNumber({ firmId, type: 'sales_order', prefix: 'SO', financialYear: fy });
  const doc = await salesOrderRepository.createFirm({
    firmId,
    number,
    customerId: customer.id,
    customerSnapshot: { id: customer.id, name: customer.name, code: customer.code, phone: customer.phone },
    items: lineItems,
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxTotal: totals.taxTotal,
    total: totals.total,
    advance: toPaise(body.advance ?? 0),
    paymentMode: body.paymentMode ?? 'Cash',
    status: 'Draft',
    expectedDelivery: body.expectedDelivery ? new Date(body.expectedDelivery) : null,
    fulfilledQty: 0,
    fulfilledItems: [],
    notes: body.notes ?? '',
    createdBy: user.id,
    updatedBy: user.id,
  });
  return serialize(doc, SALES_ORDER_SER_OPT);
}

export async function confirmSalesOrder(firmId: string, id: string) {
  const doc = await salesOrderRepository.findById(firmId, id);
  if (!doc) throw AppError.notFound('Sales order not found');
  if (doc.status === 'Cancelled') throw AppError.invalidStatusTransition('Cannot confirm a cancelled order');
  const updated = await salesOrderRepository.update(firmId, id, { status: 'Confirmed' });
  return serialize(updated, SALES_ORDER_SER_OPT);
}

export async function fulfillSalesOrder(firmId: string, id: string, user: AuthUser, body: { items: { productId: string; quantity: number }[]; notes?: string }) {
  return withTransaction(async (session) => {
    const order = await salesOrderRepository.findById(firmId, id, session);
    if (!order) throw AppError.notFound('Sales order not found');
    if (order.status === 'Cancelled') throw AppError.invalidStatusTransition('Cannot fulfill a cancelled order');
    if (order.status === 'Draft') throw AppError.invalidStatusTransition('Confirm the order before fulfilling');

    const fulfilledMap = new Map<string, number>();
    order.fulfilledItems.forEach((f) => fulfilledMap.set(f.productId, (fulfilledMap.get(f.productId) ?? 0) + f.quantity));

    for (const fi of body.items) {
      const oi = order.items.find((i) => i.productId === fi.productId);
      if (!oi) throw AppError.notFound(`Product ${fi.productId} is not on this order`);
      const remaining = oi.quantity - (fulfilledMap.get(fi.productId) ?? 0);
      if (fi.quantity > remaining) {
        throw AppError.validation(`Cannot fulfill ${fi.quantity}; only ${remaining} remaining for ${oi.name}`);
      }
    }

    // Reduce stock within the transaction.
    for (const fi of body.items) {
      await moveStock(firmId, user.id, {
        productId: fi.productId,
        delta: -fi.quantity,
        type: 'stock_out',
        referenceType: 'sales_order_fulfill',
        referenceId: String(order._id),
        notes: body.notes ?? `Fulfill ${order.number}`,
        respectTracking: true,
      }, session);
    }

    // Accumulate fulfilled items.
    const newFulfilled = [...order.fulfilledItems];
    for (const fi of body.items) {
      const existing = newFulfilled.find((f) => f.productId === fi.productId);
      if (existing) existing.quantity += fi.quantity;
      else newFulfilled.push({ productId: fi.productId, quantity: fi.quantity });
    }
    const totalOrdered = order.items.reduce((s, i) => s + i.quantity, 0);
    const totalFulfilled = newFulfilled.reduce((s, i) => s + i.quantity, 0);
    const status: any = totalFulfilled >= totalOrdered ? 'Fulfilled' : 'Partially Fulfilled';

    const updated = await salesOrderRepository.modelRef.findOneAndUpdate(
      { _id: order._id, firmId },
      { $set: { fulfilledItems: newFulfilled, fulfilledQty: totalFulfilled, status, updatedAt: new Date() } },
      { new: true, session },
    );
    return serialize(updated, SALES_ORDER_SER_OPT);
  });
}

export async function cancelSalesOrder(firmId: string, id: string) {
  const doc = await salesOrderRepository.findById(firmId, id);
  if (!doc) throw AppError.notFound('Sales order not found');
  if (doc.status === 'Cancelled') throw AppError.invalidStatusTransition('Order already cancelled');
  if (doc.fulfilledQty > 0) throw AppError.validation('Reverse fulfillments before cancelling');
  const updated = await salesOrderRepository.update(firmId, id, { status: 'Cancelled' });
  return serialize(updated, SALES_ORDER_SER_OPT);
}

export async function convertSalesOrderToSale(firmId: string, id: string, user: AuthUser) {
  const order = await salesOrderRepository.findById(firmId, id);
  if (!order) throw AppError.notFound('Sales order not found');
  if (order.status === 'Cancelled') throw AppError.invalidStatusTransition('Cannot convert a cancelled order');
  if (!['Confirmed', 'Partially Fulfilled', 'Fulfilled'].includes(order.status)) {
    throw AppError.invalidStatusTransition('Confirm the order before converting to a sale');
  }
  const sale = await createSale({
    firmId,
    user,
    customerId: order.customerId,
    type: 'Invoice',
    items: order.items.map((i) => ({
      productId: i.productId,
      quantity: i.quantity,
      price: i.price / 100,
      buyingPrice: 0,
      taxPct: i.taxPct,
    })),
    discount: order.discount / 100,
    advance: order.advance / 100,
    paymentMode: order.paymentMode,
    notes: `Converted from Sales Order ${order.number}. ${order.notes ?? ''}`,
    skipStock: true,
  });
  return sale;
}

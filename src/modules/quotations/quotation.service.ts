import { AppError } from '../../common/http/errors.js';
import { getFinancialYear } from '../../common/utils/financial-year.js';
import { generateDocumentNumber } from '../../common/services/numbering.js';
import { computeLineTotalPaise, computeDocumentTotalsPaise, toPaise } from '../../common/money/index.js';
import { productRepository } from '../products/product.repository.js';
import { customerRepository } from '../customers/customer.repository.js';
import { quotationRepository, QUOTATION_SER_OPT } from './quotation.repository.js';
import { salesOrderRepository } from '../sales-orders/sales-order.repository.js';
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

export async function createQuotation(firmId: string, user: AuthUser, body: any) {
  const customer = await customerRepository.findById(firmId, body.customerId);
  if (!customer) throw AppError.notFound('Customer does not belong to this firm');
  const { lineItems, lineResults } = await buildItems(firmId, body.items);
  const totals = computeDocumentTotalsPaise({ items: lineResults, discount: body.discount ?? 0 });
  const fy = getFinancialYear(new Date(body.quotationDate ?? new Date()));
  const number = await generateDocumentNumber({ firmId, type: 'quotation', prefix: 'QUO', financialYear: fy });
  const doc = await quotationRepository.createFirm({
    firmId,
    number,
    customerId: customer.id,
    customerSnapshot: { id: customer.id, name: customer.name, code: customer.code, phone: customer.phone },
    items: lineItems,
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxTotal: totals.taxTotal,
    total: totals.total,
    status: 'Draft',
    quotationDate: body.quotationDate ? new Date(body.quotationDate) : new Date(),
    expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
    notes: body.notes ?? '',
    createdBy: user.id,
    updatedBy: user.id,
  });
  return serialize(doc, QUOTATION_SER_OPT);
}

export async function acceptQuotation(firmId: string, id: string) {
  const doc = await quotationRepository.findById(firmId, id);
  if (!doc) throw AppError.notFound('Quotation not found');
  if (doc.status === 'Cancelled') throw AppError.invalidStatusTransition('Cannot accept a cancelled quotation');
  if (doc.status === 'Rejected') throw AppError.invalidStatusTransition('Cannot accept a rejected quotation');
  if (doc.status === 'Accepted') throw AppError.invalidStatusTransition('Quotation already accepted');
  const updated = await quotationRepository.update(firmId, id, { status: 'Accepted' });
  return serialize(updated, QUOTATION_SER_OPT);
}

export async function rejectQuotation(firmId: string, id: string) {
  const doc = await quotationRepository.findById(firmId, id);
  if (!doc) throw AppError.notFound('Quotation not found');
  if (doc.status === 'Accepted') throw AppError.invalidStatusTransition('Cannot reject an accepted quotation');
  const updated = await quotationRepository.update(firmId, id, { status: 'Rejected' });
  return serialize(updated, QUOTATION_SER_OPT);
}

export async function sendQuotation(firmId: string, id: string) {
  const doc = await quotationRepository.findById(firmId, id);
  if (!doc) throw AppError.notFound('Quotation not found');
  if (doc.status !== 'Draft') throw AppError.invalidStatusTransition('Only draft quotations can be sent');
  const updated = await quotationRepository.update(firmId, id, { status: 'Sent' });
  return serialize(updated, QUOTATION_SER_OPT);
}

export async function convertQuotationToOrder(firmId: string, id: string, user: AuthUser) {
  const quotation = await quotationRepository.findById(firmId, id);
  if (!quotation) throw AppError.notFound('Quotation not found');
  if (quotation.status !== 'Accepted') {
    throw AppError.invalidStatusTransition('Only accepted quotations can be converted to an order');
  }
  const fy = getFinancialYear(new Date());
  const number = await generateDocumentNumber({ firmId, type: 'sales_order', prefix: 'SO', financialYear: fy });
  const order = await salesOrderRepository.createFirm({
    firmId,
    number,
    customerId: quotation.customerId,
    customerSnapshot: quotation.customerSnapshot,
    items: quotation.items.map((i) => ({
      productId: i.productId,
      name: i.name,
      code: i.code,
      quantity: i.quantity,
      price: i.price,
      taxPct: i.taxPct,
      lineTotal: i.lineTotal,
      image: i.image,
    })),
    subtotal: quotation.subtotal,
    discount: quotation.discount,
    taxTotal: quotation.taxTotal,
    total: quotation.total,
    advance: 0,
    paymentMode: 'Cash',
    status: 'Confirmed',
    expectedDelivery: null,
    fulfilledQty: 0,
    fulfilledItems: [],
    notes: `Converted from Quotation ${quotation.number}`,
    createdBy: user.id,
    updatedBy: user.id,
  });
  return serialize(order, {
    money: ['subtotal', 'discount', 'taxTotal', 'total', 'advance'],
    moneyArrays: [{ path: 'items', fields: ['price', 'lineTotal'] }],
  });
}

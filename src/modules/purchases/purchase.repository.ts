import { BaseRepository } from '../../common/repository/base.repository.js';
import { PurchaseModel, IPurchase } from './purchase.model.js';

export class PurchaseRepository extends BaseRepository<IPurchase> {
  constructor() {
    super(PurchaseModel);
  }
}

export const purchaseRepository = new PurchaseRepository();

export const PURCHASE_SER_OPT = {
  money: ['subtotal', 'discount', 'taxTotal', 'total', 'advance', 'paid', 'due'],
  moneyArrays: [{ path: 'items', fields: ['price', 'lineTotal'] }],
};

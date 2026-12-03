import { BaseRepository } from '../../common/repository/base.repository.js';
import { SaleModel, ISale } from './sale.model.js';

export class SaleRepository extends BaseRepository<ISale> {
  constructor() {
    super(SaleModel);
  }
}

export const saleRepository = new SaleRepository();

export const SALE_SER_OPT = {
  money: ['subtotal', 'discount', 'taxTotal', 'grossTotal', 'subsidyAmount', 'total', 'advance', 'paid', 'due'],
  moneyArrays: [{ path: 'items', fields: ['price', 'buyingPrice', 'lineTotal'] }],
};

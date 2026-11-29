import { BaseRepository } from '../../common/repository/base.repository.js';
import { SalesOrderModel, ISalesOrder } from './sales-order.model.js';

export class SalesOrderRepository extends BaseRepository<ISalesOrder> {
  constructor() {
    super(SalesOrderModel);
  }
}

export const salesOrderRepository = new SalesOrderRepository();
export { SALES_ORDER_SER_OPT } from './sales-order.model.js';

import { BaseRepository } from '../../common/repository/base.repository.js';
import { PurchaseOrderModel, IPurchaseOrder } from './purchase-order.model.js';

export class PurchaseOrderRepository extends BaseRepository<IPurchaseOrder> {
  constructor() {
    super(PurchaseOrderModel);
  }
}

export const purchaseOrderRepository = new PurchaseOrderRepository();
export { PO_SER_OPT } from './purchase-order.model.js';

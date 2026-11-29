import { BaseRepository } from '../../common/repository/base.repository.js';
import { PriceListModel, IPriceList } from './price-list.model.js';

export class PriceListRepository extends BaseRepository<IPriceList> {
  constructor() {
    super(PriceListModel);
  }
}

export const priceListRepository = new PriceListRepository();

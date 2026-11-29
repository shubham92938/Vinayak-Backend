import { BaseRepository } from '../../common/repository/base.repository.js';
import { QuotationModel, IQuotation } from './quotation.model.js';

export class QuotationRepository extends BaseRepository<IQuotation> {
  constructor() {
    super(QuotationModel);
  }
}

export const quotationRepository = new QuotationRepository();
export { QUOTATION_SER_OPT } from './quotation.model.js';

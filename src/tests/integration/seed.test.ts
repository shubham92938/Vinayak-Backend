import { it, expect } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { countAll, verifySeed, seedDatabase } from '../../seed/run-seed.js';

describeDb('seed', () => {
  useTestDatabase();

  it('inserts the documented counts with no cross-firm references', async () => {
    const counts = await countAll();
    expect(counts).toMatchObject({
      Firm: 3, User: 3, Category: 12, Product: 21, Customer: 9, Vendor: 9, Account: 9, Sale: 9, Purchase: 6,
      PurchaseOrder: 6, SalesOrder: 6, Quotation: 6, PaymentIn: 6, PaymentOut: 6, Expense: 6, Transaction: 33,
      StockMovement: 9, Notification: 9, PriceList: 3,
    });
    expect(await verifySeed()).toEqual([]);
  });

  it('reset is idempotent and deterministic', async () => {
    const a = await seedDatabase({ reset: true, password: 'demo123' });
    const b = await seedDatabase({ reset: true, password: 'demo123' });
    expect(a.violations).toEqual([]);
    expect(b.counts).toEqual(a.counts);
  });
});

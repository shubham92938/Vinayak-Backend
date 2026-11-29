import { toPaise } from '../money/index.js';

interface BalanceRepo {
  adjustBalance(firmId: string, id: string, deltaPaise: number): Promise<void>;
}

/**
 * Opening-balance hooks for ledger-backed masters (customers, vendors,
 * accounts). `currentBalance` is never client-settable: it starts at the
 * opening balance and afterwards changes only through documents/payments.
 * Editing the opening balance shifts the current balance by the delta,
 * applied atomically with $inc.
 */
export function openingBalanceHooks(repo: BalanceRepo) {
  return {
    onCreate(body: any) {
      delete body.currentBalance;
      body.currentBalance = body.openingBalance ?? 0; // rupees; converted to paise by the CRUD factory
      return body;
    },
    async onUpdate(body: any, doc: any, firmId: string) {
      delete body.currentBalance;
      if (typeof body.openingBalance === 'number') {
        const delta = toPaise(body.openingBalance) - (doc.openingBalance ?? 0);
        if (delta !== 0) await repo.adjustBalance(firmId, String(doc._id), delta);
      }
      return body;
    },
  };
}

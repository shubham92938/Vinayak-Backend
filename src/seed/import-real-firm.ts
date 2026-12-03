/**
 * CLI: replace ALL firms with the real Shree Vinayak Agency data.
 *
 *   npm run seed:real -- --email you@example.com --password "secret" --confirm
 *
 * Credentials are passed on the command line (or REAL_ADMIN_EMAIL /
 * REAL_ADMIN_PASSWORD / REAL_ADMIN_NAME env vars) and are never stored in the
 * repository. Without --confirm the script only prints what it would do.
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { importRealFirm } from './real-firm.js';
import { REAL_FIRM, REAL_PRODUCTS, REAL_SALES, REAL_PURCHASES, REAL_EXPENSES } from './real-firm-data.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : undefined;
}

async function main() {
  const email = arg('email') ?? process.env.REAL_ADMIN_EMAIL;
  const password = arg('password') ?? process.env.REAL_ADMIN_PASSWORD;
  const name = arg('name') ?? process.env.REAL_ADMIN_NAME;
  const role = (arg('role') ?? 'firm_admin') as any;
  const confirmed = process.argv.includes('--confirm');

  if (!email || !password) {
    console.error('Usage: npm run seed:real -- --email <login email> --password "<password>" [--name "<display name>"] [--role firm_admin|super_admin] --confirm');
    process.exit(1);
  }

  const dbName = env.MONGODB_URI.replace(/\/\/[^@]*@/, '//***@');
  console.log(`Target database: ${dbName}`);
  console.log(`Firm: ${REAL_FIRM.name} (${REAL_FIRM.code}) — ${REAL_PRODUCTS.length} products, ${REAL_SALES.length} sales, ${REAL_PURCHASES.length} purchases, ${REAL_EXPENSES.length} expenses`);
  console.log(`Login: ${email} (${role})`);
  if (!confirmed) {
    console.log('\nThis DELETES every existing firm, user and record. Re-run with --confirm to proceed.');
    process.exit(0);
  }

  await connectDatabase();
  const summary = await importRealFirm({ email, password, name, role }, (m) => console.log(m));

  console.log('\nTotals after import:');
  console.log(`  Receivable (customers): ₹${summary.totals.receivable.toLocaleString('en-IN')}`);
  console.log(`  Payable (vendors):      ₹${summary.totals.payable.toLocaleString('en-IN')}`);
  console.log(`  Cash in hand:           ₹${summary.totals.cash.toLocaleString('en-IN')}`);
  console.log(`  Online balance:         ₹${summary.totals.online.toLocaleString('en-IN')}`);
  console.log(`  Stock units:            ${summary.totals.stockUnits.toLocaleString('en-IN')}`);

  if (summary.violations.length) {
    console.error(`\n✗ Verification found ${summary.violations.length} problem(s):`);
    summary.violations.forEach((v) => console.error('  - ' + v));
    await disconnectDatabase();
    process.exit(1);
  }
  console.log('\n✓ Import verified: no cross-firm references, account balances reconcile.');
  console.log(`\nSign in with ${email} — all old sessions were revoked.`);
  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error('Import failed:', err);
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});

/**
 * CLI: `npm run seed` (insert if absent) / `npm run seed:reset` (drop & recreate).
 * Development only — refuses to run in production unless explicitly allowed.
 */
import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { seedDatabase } from './run-seed.js';
import { DEMO_USERS } from './demo-data.js';

async function main() {
  if (env.NODE_ENV === 'production' && env.ALLOW_SEED_IN_PRODUCTION !== 'true') {
    console.error('Refusing to seed demo data in production (set ALLOW_SEED_IN_PRODUCTION=true to override).');
    process.exit(1);
  }
  const reset = process.argv.includes('--reset');
  await connectDatabase();
  console.log(`Seeding Vinayak ERP demo data${reset ? ' (reset)' : ''}…`);
  const summary = await seedDatabase({ reset, password: env.SEED_DEMO_PASSWORD, log: (m) => console.log(m) });

  console.log('\nCollection counts:');
  for (const [k, v] of Object.entries(summary.counts)) console.log(`  ${k.padEnd(16)} ${v}`);

  if (summary.violations.length) {
    console.error(`\n✗ Seed verification found ${summary.violations.length} problem(s):`);
    summary.violations.forEach((v) => console.error('  - ' + v));
    await disconnectDatabase();
    process.exit(1);
  }
  console.log('\n✓ Seed verification passed: no cross-firm references, balances consistent.');
  console.log(`\nDevelopment logins (password: ${env.SEED_DEMO_PASSWORD}) — NEVER use in production:`);
  for (const u of DEMO_USERS) console.log(`  ${u._id}  ${u.role.padEnd(12)} ${u.email}`);
  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error('Seed failed:', err);
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});

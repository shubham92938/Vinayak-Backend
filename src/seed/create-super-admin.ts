/**
 * CLI: create or update a platform super admin (no firm, access to all firms).
 * Does NOT delete or change any firm data.
 *
 *   PowerShell:
 *     $env:SUPER_ADMIN_EMAIL='owner@example.com'; $env:SUPER_ADMIN_PASSWORD='secret123'; npm run admin:super
 *   bash:
 *     SUPER_ADMIN_EMAIL=owner@example.com SUPER_ADMIN_PASSWORD=secret123 npm run admin:super
 *
 * --email / --password / --name flags work too. Credentials are never stored in the repository.
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { upsertSuperAdmin } from './super-admin.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : undefined;
}

async function main() {
  const email = arg('email') ?? process.env.SUPER_ADMIN_EMAIL;
  const password = arg('password') ?? process.env.SUPER_ADMIN_PASSWORD;
  const name = arg('name') ?? process.env.SUPER_ADMIN_NAME;

  if (!email || !password) {
    console.error('Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (and optionally SUPER_ADMIN_NAME), then run: npm run admin:super');
    process.exit(1);
  }

  console.log(`Target database: ${env.MONGODB_URI.replace(/\/\/[^@]*@/, '//***@')}`);
  await connectDatabase();
  const result = await upsertSuperAdmin({ email, password, name });
  console.log(
    result.created
      ? `\n✓ Super admin created: ${result.email} (no firm, access to all firms).`
      : `\n✓ Super admin updated: ${result.email} (password reset, old sessions revoked).`,
  );
  console.log('Firm data and other users were not changed.');
  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`);
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});

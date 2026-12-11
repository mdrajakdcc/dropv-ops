/**
 * One-time grant of accessory permissions onto existing roles.
 *
 * Safe for production: only $addToSet (never removes or overwrites other perms).
 *
 * Run:
 *   npm run grant:accessory-perms --workspace=@dropv-ops/api
 */
import '../config/env';
import { perm } from '@dropv-ops/shared';
import { connectToDatabase, disconnectFromDatabase } from '../database/mongoose';
import { Role } from '../modules/Roles/role.model';

const ACCESSORY_READ = [perm('accessories', 'read')];
const ACCESSORY_WRITE = [
  perm('accessories', 'read'),
  perm('accessories', 'create'),
  perm('accessories', 'update'),
  perm('accessories', 'delete'),
];

async function main() {
  await connectToDatabase();

  const readResult = await Role.updateMany(
    { permissions: { $in: ['products:read', 'products:manage'] } },
    { $addToSet: { permissions: { $each: ACCESSORY_READ } } }
  );
  const writeResult = await Role.updateMany(
    { key: { $in: ['admin', 'sales_manager'] } },
    { $addToSet: { permissions: { $each: ACCESSORY_WRITE } } }
  );

  console.log(
    `Granted accessories:read on ${readResult.modifiedCount} role(s); ` +
      `create/update/delete on ${writeResult.modifiedCount} admin/sales_manager role(s)`
  );
  await disconnectFromDatabase();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await disconnectFromDatabase();
  } catch {
    /* ignore */
  }
  process.exit(1);
});

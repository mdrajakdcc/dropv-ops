/**
 * One-time grant of product permissions onto existing roles.
 *
 * Safe for production: only $addToSet (never removes or overwrites other perms).
 *
 * Run:
 *   npm run grant:product-perms --workspace=@dropv-ops/api
 */
import '../config/env';
import { perm } from '@dropv-ops/shared';
import { connectToDatabase, disconnectFromDatabase } from '../database/mongoose';
import { Role } from '../modules/Roles/role.model';

const PRODUCT_READ = [perm('products', 'read')];
const PRODUCT_WRITE = [
  perm('products', 'read'),
  perm('products', 'create'),
  perm('products', 'update'),
  perm('products', 'delete'),
];

async function main() {
  await connectToDatabase();

  const readResult = await Role.updateMany(
    { permissions: { $in: ['catalog:read', 'catalog:manage'] } },
    { $addToSet: { permissions: { $each: PRODUCT_READ } } }
  );
  const writeResult = await Role.updateMany(
    { key: { $in: ['admin', 'sales_manager'] } },
    { $addToSet: { permissions: { $each: PRODUCT_WRITE } } }
  );

  console.log(
    `Granted products:read on ${readResult.modifiedCount} role(s); ` +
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

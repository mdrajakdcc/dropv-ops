/**
 * One-time grant of short-link permissions onto existing roles.
 *
 * Safe for production: only $addToSet (never removes or overwrites other perms).
 *
 * Run:
 *   npm run grant:short-link-perms --workspace=@dropv-ops/api
 */
import '../config/env';
import { connectToDatabase, disconnectFromDatabase } from '../database/mongoose';
import { Role } from '../modules/Roles/role.model';

const SHORT_LINK_PERMS = ['short_links:read', 'short_links:create', 'short_links:delete'];

async function main() {
  await connectToDatabase();
  const result = await Role.updateMany(
    {},
    { $addToSet: { permissions: { $each: SHORT_LINK_PERMS } } }
  );
  console.log(
    `Granted short_links read/create/delete on ${result.modifiedCount} role(s) ` +
      `(matched ${result.matchedCount})`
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

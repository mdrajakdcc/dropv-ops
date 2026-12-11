/**
 * Create or update an Ops admin user.
 *
 *   npx ts-node --transpile-only src/scripts/create-admin-user.ts \
 *     --email someone@example.com --password 'secret' --name 'Name'
 */
import '../config/env';
import { DEFAULT_ROLE_PERMISSIONS, ROLE_NAMES } from '@dropv-ops/shared';
import { connectToDatabase, disconnectFromDatabase } from '../database/mongoose';
import { Role } from '../modules/Roles/role.model';
import { User } from '../modules/Users/user.model';

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  if (i === -1) return undefined;
  return process.argv[i + 1];
}

async function main() {
  const email = (arg('--email') || '').trim().toLowerCase();
  const password = arg('--password') || '';
  const name = (arg('--name') || email.split('@')[0] || 'Admin').trim();

  if (!email || !email.includes('@')) {
    throw new Error('Pass --email <address>');
  }
  if (password.length < 8) {
    throw new Error('Pass --password with at least 8 characters');
  }

  await connectToDatabase();

  let adminRole = await Role.findOne({ key: 'admin' });
  if (!adminRole) {
    adminRole = await Role.create({
      key: 'admin',
      name: ROLE_NAMES.admin,
      permissions: DEFAULT_ROLE_PERMISSIONS.admin,
      isSystem: true,
      isActive: true,
      description: 'System role: Admin',
    });
    console.log('Created missing admin role');
  }

  let user = await User.findOne({ email }).select('+password');
  if (!user) {
    user = await User.create({
      email,
      name,
      password,
      roleIds: [adminRole._id],
      isActive: true,
      deletedAt: null,
    });
    console.log(`Created admin user ${email}`);
  } else {
    user.name = name;
    user.password = password;
    user.roleIds = [adminRole._id];
    user.isActive = true;
    user.deletedAt = null;
    await user.save();
    console.log(`Updated existing user ${email} to admin`);
  }

}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectFromDatabase().catch(() => undefined);
  });

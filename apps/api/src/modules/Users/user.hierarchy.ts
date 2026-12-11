import { User } from './user.model';

/** Self + recursive descendants via managerId. */
export async function getManagedUserIds(rootUserId: string): Promise<string[]> {
  const result = new Set<string>([rootUserId]);
  let frontier = [rootUserId];

  while (frontier.length) {
    const children = await User.find({
      managerId: { $in: frontier },
      deletedAt: null,
    }).select('_id');
    const next: string[] = [];
    for (const child of children) {
      const id = child._id.toString();
      if (!result.has(id)) {
        result.add(id);
        next.push(id);
      }
    }
    frontier = next;
  }

  return [...result];
}

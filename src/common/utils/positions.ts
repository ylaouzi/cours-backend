import { BadRequestException } from '@nestjs/common';

/**
 * Rewrites `ids` to positions 1..n.
 *
 * Both Module and Lesson carry a unique constraint on (parent, position), and
 * Postgres checks it per statement — not at commit. So a straight loop
 * assigning final positions collides the moment two rows swap places
 * (setting A to 2 while B still holds 2 fails).
 *
 * The fix is two passes inside one transaction: park every row on a distinct
 * negative position to vacate the whole range, then write the final values.
 * Negatives are never used by real data, so pass 1 cannot collide either.
 *
 * `update` is injected so this stays independent of any Prisma delegate.
 */
export async function repositionSequentially(
  ids: string[],
  update: (id: string, position: number) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < ids.length; i++) {
    await update(ids[i], -(i + 1));
  }

  for (let i = 0; i < ids.length; i++) {
    await update(ids[i], i + 1);
  }
}

/**
 * A reorder must name every sibling exactly once. Anything else means the
 * client is working from a stale list, and applying it would silently drop or
 * duplicate rows.
 */
export function assertSameMembers(
  submitted: string[],
  existing: string[],
  label: string,
): void {
  const problems: string[] = [];

  const duplicates = submitted.filter((id, i) => submitted.indexOf(id) !== i);
  if (duplicates.length > 0) {
    problems.push(`duplicate ids: ${[...new Set(duplicates)].join(', ')}`);
  }

  const existingSet = new Set(existing);
  const submittedSet = new Set(submitted);

  const unknown = submitted.filter((id) => !existingSet.has(id));
  if (unknown.length > 0) {
    problems.push(`ids that do not belong here: ${unknown.join(', ')}`);
  }

  const missing = existing.filter((id) => !submittedSet.has(id));
  if (missing.length > 0) {
    problems.push(`missing ids: ${missing.join(', ')}`);
  }

  if (problems.length > 0) {
    throw new BadRequestException(
      `A reorder must list every ${label} exactly once — ${problems.join('; ')}`,
    );
  }
}

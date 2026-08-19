// Unicode combining diacritical marks (U+0300-U+036F), written as escapes so
// no invisible characters end up in the source.
const DIACRITICS = /[\u0300-\u036f]/g;

/**
 * "Introduction to Web Development!" -> "introduction-to-web-development"
 * Accents are stripped so "Developpement Reseau" keeps its ASCII spelling.
 */
export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * Appends -2, -3, ... until the slug is free.
 * `exists` is injected so this stays free of any Prisma dependency.
 */
export async function uniqueSlug(
  base: string,
  exists: (candidate: string) => Promise<boolean>,
): Promise<string> {
  const root = slugify(base) || 'item';
  let candidate = root;
  let suffix = 1;

  while (await exists(candidate)) {
    suffix += 1;
    candidate = `${root}-${suffix}`;
  }

  return candidate;
}

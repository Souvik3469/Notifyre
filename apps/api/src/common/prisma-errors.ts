/**
 * True when `err` is Prisma's unique-constraint violation (P2002).
 *
 * A "does it exist?" read followed by a create is not a lock: two requests can both
 * read "no" and both try to create. The database's unique index is what actually
 * refuses the second one. Callers catch this to turn that refusal into the answer
 * the read would have given, not an unhandled 500.
 *
 * It checks the code and not `instanceof Prisma.PrismaClientKnownRequestError`, so it
 * still works where the database package is mocked in unit tests.
 */
export function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

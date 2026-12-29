import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/app-error';
import type { DateRange } from '../utils/schemas';

/**
 * Turns inclusive calendar days in the user's time zone into a `loggedAt` filter.
 * @param userId - The ID of the authenticated user
 * @param range - YYYY-MM-DD days; a missing one leaves that side open
 * @returns A Prisma filter from the start of `startDate` up to the end of `endDate`
 * @throws AppError 401 if the account was deleted after the request was authenticated
 */
export async function loggedAtFilter(
  userId: string,
  { startDate, endDate }: DateRange,
): Promise<Prisma.DateTimeFilter> {
  if (!startDate && !endDate) {
    return {};
  }

  // PostgreSQL does the time zone math, so days with a daylight saving change are handled.
  const [bounds] = await prisma.$queryRaw<{ since: Date | null; before: Date | null }[]>`
    SELECT ${startDate ?? null}::date::timestamp AT TIME ZONE timezone AS since,
           (${endDate ?? null}::date + 1)::timestamp AT TIME ZONE timezone AS before
    FROM users
    WHERE id = ${userId}::uuid`;
  if (!bounds) {
    throw new AppError(401, 'Authentication required');
  }
  return { gte: bounds.since ?? undefined, lt: bounds.before ?? undefined };
}

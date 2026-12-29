import { z } from 'zod';

const isTimeZone = (value: string): boolean => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    // Intl also accepts fixed offsets such as "+02:00", which ignore daylight saving.
    return /^[a-z]/i.test(value);
  } catch {
    return false;
  }
};

/** An IANA time zone name, such as "America/New_York". */
export const timezoneSchema = z.string().refine(isTimeZone, 'Must be an IANA time zone');

export const displayNameSchema = z.string().trim().min(1).max(100);

// Keeps timestamps in a range that JavaScript, PostgreSQL and time zone shifts all handle.
const isSupportedYear = (value: string): boolean => {
  const year = Number(value.slice(0, 4));
  return year >= 1900 && year < 2200;
};

/** When a logged event happened: ISO 8601 with an offset or "Z". */
export const loggedAtSchema = z.iso
  .datetime({ offset: true, abort: true })
  .refine(isSupportedYear, 'Must be between the years 1900 and 2199')
  .transform((value) => new Date(value));

/** Optional free text on a log. Blank text is stored as null. */
export const notesSchema = z
  .string()
  .trim()
  .max(2000)
  // PostgreSQL text columns can't store null characters.
  .refine((value) => !value.includes('\0'), 'Must not contain null characters')
  .transform((value) => value || null)
  .nullable();

const daySchema = z.iso
  .date({ abort: true })
  .refine(isSupportedYear, 'Must be between the years 1900 and 2199')
  .optional();

/** Query string of log lists: inclusive YYYY-MM-DD days, either of which can be left out. */
export const dateRangeSchema = z
  .strictObject({ startDate: daySchema, endDate: daySchema })
  .refine(({ startDate, endDate }) => !startDate || !endDate || startDate <= endDate, {
    path: ['endDate'],
    message: 'Must not be before startDate',
  });

export type DateRange = z.output<typeof dateRangeSchema>;

// Not z.coerce, which would accept "", " 5" and repeated parameters.
const wholeNumberSchema = z
  .string()
  .regex(/^\d+$/, { abort: true, message: 'Must be a whole number' })
  .transform(Number);

/** Query string fields of paginated lists. Add them to a list's schema with `safeExtend`. */
export const paginationSchema = z.strictObject({
  limit: wholeNumberSchema.pipe(z.int().min(1).max(100)).default(50),
  // Capped at a 32-bit integer so absurd values get a 400 instead of reaching the database.
  offset: wholeNumberSchema.pipe(z.int().max(2_147_483_647)).default(0),
});

export type Pagination = z.output<typeof paginationSchema>;

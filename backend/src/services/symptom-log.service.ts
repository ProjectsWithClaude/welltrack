import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/app-error';
import type { DateRange, Pagination } from '../utils/schemas';
import { loggedAtFilter } from './date-range.service';
import { findSymptom } from './symptom.service';

export interface SymptomLogDto {
  id: string;
  symptomId: string;
  symptomName: string;
  severity: number;
  notes: string | null;
  /** When the symptom was felt; can be backfilled. */
  loggedAt: Date;
  /** When the entry was saved. */
  createdAt: Date;
}

export interface SymptomLogPage {
  items: SymptomLogDto[];
  /** How many logs match across all pages. */
  total: number;
  limit: number;
  offset: number;
}

export interface SymptomLogInput {
  symptomId: string;
  severity: number;
  notes?: string | null;
  loggedAt?: Date;
}

const withSymptomName = {
  symptom: { select: { name: true } },
} satisfies Prisma.SymptomLogInclude;

type SymptomLogRow = Prisma.SymptomLogGetPayload<{ include: typeof withSymptomName }>;

const toDto = (row: SymptomLogRow): SymptomLogDto => ({
  id: row.id,
  symptomId: row.symptomId,
  symptomName: row.symptom.name,
  severity: row.severity,
  notes: row.notes,
  loggedAt: row.loggedAt,
  createdAt: row.createdAt,
});

/**
 * Lists one page of the user's symptom logs, newest first.
 * @param userId - The ID of the authenticated user
 * @param query - Inclusive days in the user's time zone, matched against `loggedAt`, and the page
 * @returns The page of logs, with the total number that match
 */
export async function listSymptomLogs(
  userId: string,
  { limit, offset, ...range }: DateRange & Pagination,
): Promise<SymptomLogPage> {
  const where = { userId, loggedAt: await loggedAtFilter(userId, range) };
  const [logs, total] = await prisma.$transaction([
    prisma.symptomLog.findMany({
      where,
      include: withSymptomName,
      // The id makes the order total, so logs with equal times can't repeat or go missing
      // between pages.
      orderBy: [{ loggedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      take: limit,
      skip: offset,
    }),
    prisma.symptomLog.count({ where }),
  ]);
  return { items: logs.map(toDto), total, limit, offset };
}

/**
 * Creates a symptom log. Hidden symptoms can still be logged.
 * @param userId - The ID of the user creating the log
 * @param data - The symptom log data; `loggedAt` defaults to now
 * @returns The created log
 * @throws AppError 404 if the symptom doesn't exist or belongs to another user
 */
export async function createSymptomLog(
  userId: string,
  data: SymptomLogInput,
): Promise<SymptomLogDto> {
  await findSymptom(userId, data.symptomId);
  const log = await prisma.symptomLog.create({
    data: { ...data, loggedAt: data.loggedAt ?? new Date(), userId },
    include: withSymptomName,
  });
  return toDto(log);
}

/**
 * Updates one of the user's symptom logs.
 * @param userId - The ID of the authenticated user
 * @param id - The symptom log ID
 * @param data - The fields to change; null clears the notes
 * @returns The updated log
 * @throws AppError 404 if the log or the new symptom doesn't exist or belongs to another user
 */
export async function updateSymptomLog(
  userId: string,
  id: string,
  data: Partial<SymptomLogInput>,
): Promise<SymptomLogDto> {
  if (data.symptomId !== undefined) {
    await findSymptom(userId, data.symptomId);
  }
  const [log] = await prisma.symptomLog.updateManyAndReturn({
    where: { id, userId },
    data,
    include: withSymptomName,
  });
  if (!log) {
    throw new AppError(404, 'Symptom log not found');
  }
  return toDto(log);
}

/**
 * Deletes one of the user's symptom logs.
 * @param userId - The ID of the authenticated user
 * @param id - The symptom log ID
 * @throws AppError 404 if the log doesn't exist or belongs to another user
 */
export async function deleteSymptomLog(userId: string, id: string): Promise<void> {
  const { count } = await prisma.symptomLog.deleteMany({ where: { id, userId } });
  if (count === 0) {
    throw new AppError(404, 'Symptom log not found');
  }
}

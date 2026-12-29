import type { MoodLog } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/app-error';
import type { DateRange } from '../utils/schemas';
import { loggedAtFilter } from './date-range.service';

export interface MoodLogDto {
  id: string;
  moodScore: number;
  energyLevel: number | null;
  stressLevel: number | null;
  notes: string | null;
  /** When the mood was felt; can be backfilled. */
  loggedAt: Date;
  /** When the entry was saved. */
  createdAt: Date;
}

export interface MoodLogInput {
  moodScore: number;
  energyLevel?: number | null;
  stressLevel?: number | null;
  notes?: string | null;
  loggedAt?: Date;
}

const toDto = (row: MoodLog): MoodLogDto => ({
  id: row.id,
  moodScore: row.moodScore,
  energyLevel: row.energyLevel,
  stressLevel: row.stressLevel,
  notes: row.notes,
  loggedAt: row.loggedAt,
  createdAt: row.createdAt,
});

/**
 * Lists the user's mood logs, newest first.
 * @param userId - The ID of the authenticated user
 * @param range - Inclusive days in the user's time zone, matched against `loggedAt`
 * @returns The matching logs
 */
export async function listMoodLogs(userId: string, range: DateRange): Promise<MoodLogDto[]> {
  const logs = await prisma.moodLog.findMany({
    where: { userId, loggedAt: await loggedAtFilter(userId, range) },
    orderBy: [{ loggedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
  });
  return logs.map(toDto);
}

/**
 * Creates a mood log.
 * @param userId - The ID of the user creating the log
 * @param data - The mood log data; `loggedAt` defaults to now
 * @returns The created log
 */
export async function createMoodLog(userId: string, data: MoodLogInput): Promise<MoodLogDto> {
  const log = await prisma.moodLog.create({
    data: { ...data, loggedAt: data.loggedAt ?? new Date(), userId },
  });
  return toDto(log);
}

/**
 * Updates one of the user's mood logs.
 * @param userId - The ID of the authenticated user
 * @param id - The mood log ID
 * @param data - The fields to change; null clears an optional field
 * @returns The updated log
 * @throws AppError 404 if the log doesn't exist or belongs to another user
 */
export async function updateMoodLog(
  userId: string,
  id: string,
  data: Partial<MoodLogInput>,
): Promise<MoodLogDto> {
  const [log] = await prisma.moodLog.updateManyAndReturn({ where: { id, userId }, data });
  if (!log) {
    throw new AppError(404, 'Mood log not found');
  }
  return toDto(log);
}

/**
 * Deletes one of the user's mood logs.
 * @param userId - The ID of the authenticated user
 * @param id - The mood log ID
 * @throws AppError 404 if the log doesn't exist or belongs to another user
 */
export async function deleteMoodLog(userId: string, id: string): Promise<void> {
  const { count } = await prisma.moodLog.deleteMany({ where: { id, userId } });
  if (count === 0) {
    throw new AppError(404, 'Mood log not found');
  }
}

import type { Request, Response } from 'express';
import { z } from 'zod';
import * as moodLogService from '../services/mood-log.service';
import { dateRangeSchema, loggedAtSchema, notesSchema } from '../utils/schemas';
import { validate } from '../utils/validate';

const score = z.int().min(1).max(5);

const paramsSchema = z.object({ id: z.uuid() });
const createSchema = z.strictObject({
  moodScore: score,
  energyLevel: score.nullable().optional(),
  stressLevel: score.nullable().optional(),
  notes: notesSchema.optional(),
  loggedAt: loggedAtSchema.optional(),
});
const updateSchema = createSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update');

/** Handles GET /api/mood-logs. */
export async function list(req: Request, res: Response): Promise<void> {
  const range = validate(dateRangeSchema, req.query);
  res.json(await moodLogService.listMoodLogs(res.locals.userId, range));
}

/** Handles POST /api/mood-logs. */
export async function create(req: Request, res: Response): Promise<void> {
  const body = validate(createSchema, req.body);
  res.status(201).json(await moodLogService.createMoodLog(res.locals.userId, body));
}

/** Handles PATCH /api/mood-logs/:id. */
export async function update(req: Request, res: Response): Promise<void> {
  const { id } = validate(paramsSchema, req.params);
  const body = validate(updateSchema, req.body);
  res.json(await moodLogService.updateMoodLog(res.locals.userId, id, body));
}

/** Handles DELETE /api/mood-logs/:id. */
export async function remove(req: Request, res: Response): Promise<void> {
  const { id } = validate(paramsSchema, req.params);
  await moodLogService.deleteMoodLog(res.locals.userId, id);
  res.status(204).end();
}

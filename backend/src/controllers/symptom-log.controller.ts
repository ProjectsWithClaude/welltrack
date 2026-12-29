import type { Request, Response } from 'express';
import { z } from 'zod';
import * as symptomLogService from '../services/symptom-log.service';
import { dateRangeSchema, loggedAtSchema, notesSchema, paginationSchema } from '../utils/schemas';
import { validate } from '../utils/validate';

const paramsSchema = z.object({ id: z.uuid() });
const listSchema = dateRangeSchema.safeExtend(paginationSchema.shape);
const createSchema = z.strictObject({
  symptomId: z.uuid(),
  severity: z.int().min(1).max(10),
  notes: notesSchema.optional(),
  loggedAt: loggedAtSchema.optional(),
});
const updateSchema = createSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update');

/** Handles GET /api/symptom-logs. */
export async function list(req: Request, res: Response): Promise<void> {
  const query = validate(listSchema, req.query);
  res.json(await symptomLogService.listSymptomLogs(res.locals.userId, query));
}

/** Handles POST /api/symptom-logs. */
export async function create(req: Request, res: Response): Promise<void> {
  const body = validate(createSchema, req.body);
  res.status(201).json(await symptomLogService.createSymptomLog(res.locals.userId, body));
}

/** Handles PATCH /api/symptom-logs/:id. */
export async function update(req: Request, res: Response): Promise<void> {
  const { id } = validate(paramsSchema, req.params);
  const body = validate(updateSchema, req.body);
  res.json(await symptomLogService.updateSymptomLog(res.locals.userId, id, body));
}

/** Handles DELETE /api/symptom-logs/:id. */
export async function remove(req: Request, res: Response): Promise<void> {
  const { id } = validate(paramsSchema, req.params);
  await symptomLogService.deleteSymptomLog(res.locals.userId, id);
  res.status(204).end();
}

import { Router } from 'express';
import * as moodLogController from '../controllers/mood-log.controller';
import { requireAuth } from '../middleware/auth.middleware';

export const moodLogRouter = Router();

moodLogRouter.use(requireAuth);
moodLogRouter.get('/', moodLogController.list);
moodLogRouter.post('/', moodLogController.create);
moodLogRouter.patch('/:id', moodLogController.update);
moodLogRouter.delete('/:id', moodLogController.remove);

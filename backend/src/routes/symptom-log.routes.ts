import { Router } from 'express';
import * as symptomLogController from '../controllers/symptom-log.controller';
import { requireAuth } from '../middleware/auth.middleware';

export const symptomLogRouter = Router();

symptomLogRouter.use(requireAuth);
symptomLogRouter.get('/', symptomLogController.list);
symptomLogRouter.post('/', symptomLogController.create);
symptomLogRouter.patch('/:id', symptomLogController.update);
symptomLogRouter.delete('/:id', symptomLogController.remove);

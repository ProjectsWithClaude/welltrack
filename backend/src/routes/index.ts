import { Router } from 'express';
import { getHealth } from '../controllers/health.controller';
import { authRouter } from './auth.routes';
import { moodLogRouter } from './mood-log.routes';
import { symptomLogRouter } from './symptom-log.routes';
import { symptomRouter } from './symptom.routes';
import { userRouter } from './user.routes';

export const apiRouter = Router();

apiRouter.get('/health', getHealth);
apiRouter.use('/auth', authRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/symptoms', symptomRouter);
apiRouter.use('/symptom-logs', symptomLogRouter);
apiRouter.use('/mood-logs', moodLogRouter);

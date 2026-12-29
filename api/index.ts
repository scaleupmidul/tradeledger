import 'dotenv/config';
import express from 'express';
import { apiRouter } from '../server/routes.ts';

const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

app.use('/api', apiRouter);

export default app;

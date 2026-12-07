import { getRequestListener } from '@hono/node-server';
import { app } from '../server/index.js';

export default getRequestListener(app.fetch);
import type { IncomingMessage, ServerResponse } from 'http';
import app from '../server/app.js';

export const config = {
  maxDuration: 60,
};

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return app(req as any, res as any);
}

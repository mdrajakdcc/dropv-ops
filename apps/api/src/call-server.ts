import './config/env';

import http from 'http';
import express from 'express';
import cors from 'cors';
import { connectToDatabase } from './database/mongoose';
import { logger } from './core/logger';
import { jwtBearerAuth } from './core/middlewares/jwtAuth';
import { asyncHandler } from './core/middlewares/asyncHandler';
import { errorHandler } from './core/error-handlers/errorHandler';
import { HttpException } from './core/error-handlers/httpException';
import {
  acceptChatCall,
  attachCallSocket,
  hangupChatCall,
  rejectChatCall,
  startChatCall,
} from './modules/Chat/chat.call-socket';

const PORT = Number(process.env.CALL_PORT || 4101);
const HOST = process.env.CALL_HOST || '0.0.0.0';

function publicCallUrl() {
  return (process.env.CALL_SERVER_PUBLIC_URL || `http://192.168.1.213:${PORT}`).replace(/\/$/, '');
}

(async () => {
  try {
    await connectToDatabase();
    const app = express();
    app.use(
      cors({
        origin: true,
        credentials: true,
      })
    );
    app.use(express.json({ limit: '1mb' }));

    app.get('/health', (_req, res) => {
      res.json({ ok: true, service: 'call-server', url: publicCallUrl() });
    });

    app.use('/api/v1/chat', jwtBearerAuth());

    app.post(
      '/api/v1/chat/channels/:id/calls',
      asyncHandler(async (req, res) => {
        const kind = req.body?.kind === 'video' ? 'video' : req.body?.kind === 'audio' ? 'audio' : null;
        if (!kind) throw new HttpException(400, 'invalid_call', 'Choose audio or video');
        const callId =
          typeof req.body?.callId === 'string' && req.body.callId.trim().length >= 8
            ? req.body.callId.trim()
            : `${Date.now()}`;
        const data = await startChatCall({
          userId: req.user.id,
          callId,
          channelId: req.params.id,
          kind,
        });
        res.status(201).json({ success: true, data: { callId, ...data } });
      })
    );

    app.post(
      '/api/v1/chat/calls/:callId/accept',
      asyncHandler(async (req, res) => {
        acceptChatCall(req.user.id, req.params.callId);
        res.json({ success: true });
      })
    );
    app.post(
      '/api/v1/chat/calls/:callId/reject',
      asyncHandler(async (req, res) => {
        rejectChatCall(req.user.id, req.params.callId);
        res.json({ success: true });
      })
    );
    app.post(
      '/api/v1/chat/calls/:callId/hangup',
      asyncHandler(async (req, res) => {
        hangupChatCall(req.user.id, req.params.callId);
        res.json({ success: true });
      })
    );

    app.use(errorHandler);

    const server = http.createServer(app);
    attachCallSocket(server);
    server.listen(PORT, HOST, () => {
      logger.info(`Call server listening on http://${HOST}:${PORT}`);
      logger.info(`Public call URL: ${publicCallUrl()}`);
      logger.info('Keep this process running on 192.168.1.213. The other PC must use localhost TeemBOOK and this URL.');
    });
  } catch (error) {
    logger.error('Failed to start call server:', error);
    process.exit(1);
  }
})();

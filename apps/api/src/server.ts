import './config/env';

import http from 'http';
import { connectToDatabase } from './database/mongoose';
import { logger, app } from './app';
import { attachChatSocket } from './modules/Chat/chat.socket';
import { resumePendingWebsitePaymentWatchers } from './modules/Website/website.checkout.service';
import { ensureProductPromoIndex } from './modules/Products/product.service';
import { sendDueSignatureReminders } from './modules/Email/email.service';

const PORT = process.env.PORT || 4100;

(async () => {
  try {
    await connectToDatabase();
    await ensureProductPromoIndex();
    await resumePendingWebsitePaymentWatchers();
    const server = http.createServer(app);
    attachChatSocket(server);
    // Hourly: remind customers who have not signed their delivery acknowledgement
    setInterval(() => {
      sendDueSignatureReminders().catch((err) => logger.error('Signature reminders failed', err));
    }, 60 * 60 * 1000).unref();
    server.listen(PORT, () => {
      logger.info(`dropV Ops API running on http://localhost:${PORT}`);
      logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
})();

import nodemailer from 'nodemailer';
import { logger } from '../../core/logger';

export function isMailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_FROM?.trim());
}

function mailFrom(): string {
  const raw = process.env.SMTP_FROM?.trim() || process.env.MAIL_FROM?.trim() || '';
  if (!raw) return 'dropV <sales@dropv.com>';
  // "sales@dropv.com" → display name for nicer inbox preview
  if (!raw.includes('<') && raw.includes('@')) {
    return `dropV <${raw}>`;
  }
  return raw;
}

function createTransport() {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;

  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    process.env.SMTP_SECURE === 'true' || process.env.SMTP_SECURE === '1' || port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth:
      process.env.SMTP_USER || process.env.SMTP_PASS
        ? {
            user: process.env.SMTP_USER || '',
            pass: process.env.SMTP_PASS || '',
          }
        : undefined,
  });
}

export async function sendEmail(opts: {
  to: string;
  bcc?: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: Array<{
    filename: string;
    content: string | Buffer;
    contentType?: string;
  }>;
}): Promise<{ sent: boolean; skipped?: boolean; messageId?: string }> {
  const to = opts.to.trim().toLowerCase();
  if (!to) {
    return { sent: false, skipped: true };
  }

  const transport = createTransport();
  if (!transport || !process.env.SMTP_FROM?.trim()) {
    logger.warn('Email skipped — set SMTP_HOST and SMTP_FROM to send mail', {
      to,
      subject: opts.subject,
    });
    return { sent: false, skipped: true };
  }

  const info = await transport.sendMail({
    from: mailFrom(),
    to,
    bcc: opts.bcc || undefined,
    subject: opts.subject,
    text: opts.text,
    html: opts.html || opts.text.replace(/\n/g, '<br/>'),
    attachments: opts.attachments,
  });

  logger.info('Email sent', { to, messageId: info.messageId, subject: opts.subject });
  return { sent: true, messageId: info.messageId };
}

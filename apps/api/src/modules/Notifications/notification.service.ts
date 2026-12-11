import { Notification } from './notification.model';
import { User } from '../Users/user.model';
import { logger } from '../../core/logger';
import type { HandoffNotifyPayload } from '@dropv-ops/shared';
import { sendAiSensyCampaign } from '../Integrations/aisensyWhatsapp.service';

function opsWebOrigin(): string {
  let raw =
    process.env.OPS_WEB_URL?.trim() ||
    process.env.CORS_ORIGIN?.split(',')[0]?.trim() ||
    'https://ops.dropv.com';
  raw = raw.replace(/\/$/, '').replace(/\/success-payment$/i, '');
  return raw;
}

/** Absolute Ops URL for in-app notification deep-links */
export function absoluteOpsLink(link?: string): string {
  const origin = opsWebOrigin();
  if (!link?.trim()) return `${origin}/jobs`;
  const path = link.trim();
  if (/^https?:\/\//i.test(path)) return path;
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function notifyUser(opts: {
  userId: string;
  title: string;
  body: string;
  link?: string;
  meta?: Record<string, unknown>;
  whatsappPhone?: string;
  /** When set, WhatsApp uses this Meta template + params ({{1}}…{{6}} only) */
  whatsapp?: Pick<HandoffNotifyPayload, 'templateName' | 'templateParams'>;
}) {
  const jobLink = absoluteOpsLink(opts.link);

  await Notification.create({
    userId: opts.userId,
    title: opts.title,
    body: opts.body,
    link: opts.link,
    meta: {
      ...(opts.meta || {}),
      ...(opts.whatsapp
        ? {
            whatsappTemplate: opts.whatsapp.templateName,
            whatsappParams: opts.whatsapp.templateParams,
            whatsappLink: jobLink,
          }
        : {}),
    },
  });

  if (process.env.WHATSAPP_NOTIFY_ENABLED !== 'true') return;

  const user = await User.findById(opts.userId).select('phone name').lean();
  const phone = opts.whatsappPhone?.trim() || String(user?.phone || '').trim() || undefined;
  if (!phone) {
    logger.info('[whatsapp-notify] skipped — no phone on user', {
      userId: opts.userId,
      title: opts.title,
    });
    return;
  }

  if (!opts.whatsapp?.templateName) {
    logger.info('[whatsapp-notify] skipped — no template (in-app only)', {
      userId: opts.userId,
      title: opts.title,
    });
    return;
  }

  const result = await sendAiSensyCampaign({
    destination: phone,
    userName: user?.name || 'dropV teammate',
    templateName: opts.whatsapp.templateName,
    templateParams: opts.whatsapp.templateParams,
  });

  if (!result.sent) {
    logger.info('[whatsapp-notify] not sent', {
      userId: opts.userId,
      reason: result.reason,
      templateName: opts.whatsapp.templateName,
    });
  }
}

/** In-app + WhatsApp from a shared handoff payload (6 template params, no URL var) */
export async function notifyHandoff(
  userId: string,
  payload: HandoffNotifyPayload,
  link?: string,
  meta?: Record<string, unknown>
) {
  const jobLink = absoluteOpsLink(link);
  await notifyUser({
    userId,
    title: payload.title,
    body: `${payload.body}\n${jobLink}`,
    link,
    meta,
    whatsapp: {
      templateName: payload.templateName,
      templateParams: payload.templateParams,
    },
  });
}

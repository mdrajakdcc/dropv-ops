import axios from 'axios';
import { logger } from '../../core/logger';

const AISENSY_CAMPAIGN_PATH = '/campaign/t1/api/v2';

export type AiSensyTemplateName = 'ops_team_next_step';

function isWhatsAppEnabled(): boolean {
  return process.env.WHATSAPP_NOTIFY_ENABLED === 'true';
}

function aisensyApiKey(): string {
  return (
    process.env.WHATSAPP_NOTIFY_API_KEY?.trim() ||
    process.env.AISENSY_API_KEY?.trim() ||
    ''
  );
}

/** Resolve campaign send URL from base or full path */
export function aisensyCampaignUrl(): string {
  const raw =
    process.env.WHATSAPP_NOTIFY_API_URL?.trim() ||
    process.env.AISENSY_API_URL?.trim() ||
    'https://backend.aisensy.com';
  const base = raw.replace(/\/$/, '');
  if (/\/campaign\//i.test(base)) return base;
  return `${base}${AISENSY_CAMPAIGN_PATH}`;
}

/** Map logical Meta template → AiSensy Live API campaign name */
export function resolveAiSensyCampaign(templateName: string): string | null {
  if (templateName === 'ops_team_next_step') {
    return (
      process.env.AISENSY_TEMPLATE_NAME_OPS_TEAM_NEXT_STEP?.trim() ||
      process.env.WHATSAPP_CAMPAIGN_OPS_TEAM_NEXT_STEP?.trim() ||
      null
    );
  }
  return null;
}

/**
 * Send a WhatsApp Utility template via AiSensy Campaign API.
 * @see https://backend.aisensy.com/campaign/t1/api/v2
 */
export async function sendAiSensyCampaign(opts: {
  destination: string;
  userName: string;
  templateName: AiSensyTemplateName | string;
  templateParams: string[];
  source?: string;
}): Promise<{ sent: boolean; skipped?: boolean; reason?: string }> {
  if (!isWhatsAppEnabled()) {
    return { sent: false, skipped: true, reason: 'disabled' };
  }

  const apiKey = aisensyApiKey();
  if (!apiKey) {
    logger.warn('[whatsapp] skipped — WHATSAPP_NOTIFY_API_KEY not set');
    return { sent: false, skipped: true, reason: 'no_api_key' };
  }

  const campaignName = resolveAiSensyCampaign(opts.templateName);
  if (!campaignName) {
    logger.warn('[whatsapp] skipped — no AiSensy campaign for template', {
      templateName: opts.templateName,
    });
    return { sent: false, skipped: true, reason: 'no_campaign' };
  }

  const destination = opts.destination.trim();
  if (!destination) {
    return { sent: false, skipped: true, reason: 'no_destination' };
  }

  const url = aisensyCampaignUrl();
  const body = {
    apiKey,
    campaignName,
    destination,
    userName: opts.userName.trim() || 'dropV teammate',
    templateParams: opts.templateParams.map((p) => String(p ?? '')),
    source: opts.source || 'dropv-ops',
  };

  try {
    const res = await axios.post(url, body, {
      timeout: 20000,
      headers: { 'Content-Type': 'application/json' },
      validateStatus: () => true,
    });

    if (res.status >= 200 && res.status < 300) {
      logger.info('[whatsapp] AiSensy campaign sent', {
        campaignName,
        destination,
        templateName: opts.templateName,
        status: res.status,
      });
      return { sent: true };
    }

    logger.error('[whatsapp] AiSensy campaign failed', {
      campaignName,
      destination,
      status: res.status,
      data: res.data,
    });
    return { sent: false, reason: `http_${res.status}` };
  } catch (err: any) {
    logger.error('[whatsapp] AiSensy request error', {
      campaignName,
      destination,
      err: err?.message || String(err),
    });
    return { sent: false, reason: 'request_error' };
  }
}

import { Request, Response } from 'express';
import { ContactInfo } from './contact.model';
import { WebsiteContactForm } from '../Website/website.contactForm.model';
import { Lead } from '../Leads/lead.model';
import { Role } from '../Roles/role.model';
import { User } from '../Users/user.model';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import { sendEmail } from '../Integrations/mail.service';
import { logger } from '../../core/logger';
import { normalizeUsPhone } from '@dropv-ops/shared';
import { applySeo, toWebsiteSeo } from '../Website/website.seo';

const CONTACT_KEY = 'website';

function toWebsiteContact(item: {
  address: string;
  phone: string;
  email: string;
  whatsapp: string;
  website?: string;
  mapUrl: string;
  status: boolean;
  seo?: Parameters<typeof toWebsiteSeo>[0];
  updatedAt?: Date;
}) {
  return {
    address: item.address || '',
    phone: item.phone || '',
    email: item.email || '',
    whatsapp: item.whatsapp || '',
    website: item.website || '',
    mapUrl: item.mapUrl || '',
    status: Boolean(item.status),
    seo: toWebsiteSeo(item.seo),
    updatedAt: item.updatedAt,
  };
}

async function defaultWebsiteLeadOwnerId(): Promise<string | null> {
  for (const key of ['sales_manager', 'csr', 'admin'] as const) {
    const role = await Role.findOne({ key }).select('_id');
    if (!role) continue;
    const user = await User.findOne({
      roleIds: role._id,
      deletedAt: null,
      isActive: true,
    }).select('_id');
    if (user) return user._id.toString();
  }
  const any = await User.findOne({ deletedAt: null, isActive: true }).select('_id');
  return any?._id.toString() || null;
}

async function ensureContact() {
  const existing = await ContactInfo.findOne({ key: CONTACT_KEY });
  if (existing) return existing;
  return ContactInfo.create({
    key: CONTACT_KEY,
    address: '',
    phone: '',
    email: '',
    whatsapp: '',
    mapUrl: '',
    status: true,
  });
}

class ContactController {
  async getPublic(_req: Request, res: Response) {
    const item = await ContactInfo.findOne({ key: CONTACT_KEY, status: true });
    if (!item) throw new HttpException(404, 'not_found', 'Contact information not found');
    res.json({ success: true, data: toWebsiteContact(item) });
  }

  async get(_req: Request, res: Response) {
    const item = await ensureContact();
    res.json({ success: true, data: item });
  }

  async update(req: Request, res: Response) {
    const item = await ensureContact();
    const before = item.toObject();
    if (typeof req.body.address === 'string') item.address = req.body.address.trim();
    if (typeof req.body.phone === 'string') item.phone = req.body.phone.trim();
    if (typeof req.body.email === 'string') item.email = req.body.email.trim();
    if (typeof req.body.whatsapp === 'string') item.whatsapp = req.body.whatsapp.trim();
    if (typeof req.body.website === 'string') item.website = req.body.website.trim();
    if (typeof req.body.mapUrl === 'string') item.mapUrl = req.body.mapUrl.trim();
    if (typeof req.body.status === 'boolean') item.status = req.body.status;
    applySeo(item, req.body.seo);
    await item.save();
    await writeAudit({
      req,
      action: 'update',
      resource: 'contact',
      resourceId: item._id.toString(),
      before: before as any,
      after: item.toObject() as any,
    });
    res.json({ success: true, data: item });
  }

  async listForms(_req: Request, res: Response) {
    const items = await WebsiteContactForm.find()
      .sort({ createdAt: -1 })
      .limit(500)
      .populate('leadId', 'name stage source');
    res.json({ success: true, data: items });
  }

  async createForm(req: Request, res: Response) {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const rawPhone = String(req.body.phone || '').trim();
    const phone = normalizeUsPhone(rawPhone) || rawPhone;
    const message = String(req.body.message || '').trim();
    const submission = await WebsiteContactForm.create({ name, email, phone, message });

    let leadId: string | null = null;
    try {
      const ownerId = await defaultWebsiteLeadOwnerId();
      if (!ownerId) {
        throw new Error('No Ops user available to own website contact leads');
      }
      const lead = await Lead.create({
        stage: 'new',
        source: 'website',
        ownerId,
        name,
        email,
        phone,
        notes: message,
      });
      submission.leadId = lead._id;
      await submission.save();
      leadId = lead._id.toString();
      await writeAudit({
        req,
        action: 'create',
        resource: 'leads',
        resourceId: leadId,
        after: lead.toObject() as any,
        meta: { source: 'website_contact_form', contactFormId: submission._id.toString() },
      });
    } catch (err: any) {
      logger.warn('Website contact form saved but lead was not created', {
        contactFormId: submission._id.toString(),
        message: err?.message,
      });
    }

    const contact = await ContactInfo.findOne({ key: CONTACT_KEY, status: true });
    const to = (contact?.email || process.env.CONTACT_FORM_TO || process.env.SMTP_FROM || '').trim();
    if (to) {
      await sendEmail({
        to,
        subject: `Website contact form — ${name}`,
        text: `Name: ${name}\nEmail: ${email}\nPhone: ${phone}\n\n${message}`,
      }).catch(() => undefined);
    }

    res.status(201).json({
      success: true,
      data: {
        _id: submission._id.toString(),
        name: submission.name,
        email: submission.email,
        phone: submission.phone,
        leadId,
        createdAt: submission.createdAt,
      },
    });
  }
}

export const contactController = new ContactController();

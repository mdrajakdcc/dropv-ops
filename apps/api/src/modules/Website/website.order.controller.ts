import { Request, Response } from 'express';
import { createWebsiteCheckout, getWebsiteInvoice, savePendingWebsiteOrder } from './website.checkout.service';
import { renderWebsiteInvoicePdf } from './website.invoice.pdf';
import { lookupWebsitePromo, promoHttpError, type PromoCartProduct } from './website.promo';

function publicJobPayload(
  job: {
    _id: unknown;
    jobNumber: string;
    status: string;
    paymentStatus: string;
    paymentType: string;
    currency?: string;
    orderSubtotal?: number;
    shipmentFee?: number;
    amount: number;
    stripeAmount?: number;
    depositAmount?: number;
    stripeCheckoutSessionId?: string;
    stripePaymentIntentId?: string;
    taxRate?: number;
    taxAmount?: number;
    orderTotal?: number;
    orderItems?: Array<{ kind?: string }>;
  },
  items: Array<{ kind?: string }>
) {
  return {
    jobId: job._id,
    jobNumber: job.jobNumber,
    status: job.status,
    paymentStatus: job.paymentStatus,
    paymentType: job.paymentType,
    currency: job.currency || 'usd',
    subtotal: job.orderSubtotal,
    shipmentFee: job.shipmentFee,
    amount: job.amount,
    taxRate: job.taxRate,
    taxAmount: job.taxAmount,
    total: job.orderTotal ?? job.amount,
    stripeAmount: job.stripeAmount,
    depositAmount: job.depositAmount,
    stripeCheckoutSessionId: job.stripeCheckoutSessionId,
    stripePaymentIntentId: job.stripePaymentIntentId,
    items,
    accessories: items.filter((item) => item.kind === 'accessory'),
  };
}

class WebsiteOrderController {
  async validatePromo(req: Request, res: Response) {
    const body = req.body as {
      code: string;
      productSlugs?: string[];
      products?: PromoCartProduct[];
    };
    const cart = body.products ?? body.productSlugs?.map((slug) => ({ slug }));
    const result = await lookupWebsitePromo(body.code, cart);
    if (!result.promo) {
      throw promoHttpError(result.error, result.error === 'invalid_promo_code' ? 404 : 400);
    }
    res.json({ success: true, data: result.promo });
  }

  async createCheckout(req: Request, res: Response) {
    const result = await createWebsiteCheckout(req.body, req, res);
    res.status(201).json({
      success: true,
      data: {
        sessionId: result.sessionId,
        url: result.url,
        amount: result.amount,
        shipmentFee: result.shipmentFee,
        paymentType: result.paymentType,
      },
    });
  }

  async create(req: Request, res: Response) {
    const result = await savePendingWebsiteOrder(req.body);
    if (result.pending) {
      res.status(202).json({
        success: true,
        data: {
          pending: true,
          status: 'pending',
          stripeCheckoutSessionId: result.sessionId,
          paymentType: result.paymentType,
          paymentStatus: result.paymentStatus || 'unpaid',
          message: 'Waiting for Stripe payment confirmation. Jobs will be created automatically after payment.',
          customer: result.customer,
          items: result.items,
        },
      });
      return;
    }

    const jobs = result.jobs?.length ? result.jobs : [result.job];
    const groups = result.groups?.length
      ? result.groups
      : jobs.map((job) => ({ job, items: job.orderItems || result.items }));
    const first = publicJobPayload(result.job, groups[0]?.items || result.items);

    res.status(result.created ? 201 : 200).json({
      success: true,
      data: {
        pending: false,
        created: result.created,
        ...first,
        customer: {
          id: result.customer._id,
          name: result.customer.name,
          email: result.customer.email,
          phone: result.customer.phone,
        },
        items: result.items,
        accessories: result.items.filter((item: { kind?: string }) => item.kind === 'accessory'),
        jobs: groups.map((group) => publicJobPayload(group.job, group.items || group.job.orderItems || [])),
      },
    });
  }

  async invoice(req: Request, res: Response) {
    const sessionId = String(
      req.query?.sessionId ||
        req.body?.sessionId ||
        req.body?.stripeCheckoutSessionId ||
        req.body?.payment?.stripeCheckoutSessionId ||
        req.body?.payment?.sessionId ||
        ''
    ).trim();
    const result = await getWebsiteInvoice(sessionId, req);
    const format = String(req.query?.format || req.body?.format || '').toLowerCase();
    if (format === 'pdf') {
      const pdf = await renderWebsiteInvoicePdf(result);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="Invoice-${result.invoiceNumber}.pdf"`
      );
      res.send(pdf);
      return;
    }
    res.json({
      success: true,
      data: {
        stripeCheckoutSessionId: result.sessionId,
        paid: result.paid,
        invoiceNumber: result.invoiceNumber,
        invoiceUrl: result.invoiceUrl || null,
        issuedAt: result.issuedAt,
        currency: result.currency,
        paymentStatus: result.paymentStatus,
        paymentType: result.paymentType,
        paymentRef: result.paymentRef || null,
        seller: result.seller,
        customer: result.customer,
        jobs: result.jobs,
        items: result.items,
        subtotal: result.subtotal,
        shipmentFee: result.shipmentFee,
        amountPaid: result.amountPaid,
        total: result.total,
      },
    });
  }
}

export const websiteOrderController = new WebsiteOrderController();

import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { productController } from '../Products/product.controller';
import { subscriptionController } from '../Subscriptions/subscription.controller';
import { contactController } from '../Contact/contact.controller';
import { createContactFormSchema } from '../Contact/contact.validator';
import { legalController } from '../Legal/legal.controller';
import { redirectWebsiteFile, uploadWebsiteFile } from './website.upload';
import { websiteCartController } from './website.cart.controller';
import { addCartItemSchema, removeCartItemSchema } from './website.cart.validator';
import { websiteOrderController } from './website.order.controller';
import {
  createWebsiteCheckoutSchema,
  createWebsiteOrderSchema,
  validatePromoCodeSchema,
  websiteInvoiceBodySchema,
  websiteInvoiceQuerySchema,
} from './website.order.validator';
import { websiteNewsletterController } from './website.newsletter.controller';
import {
  listNewsletterQuerySchema,
  notifyMeSchema,
  subscribeNewsletterSchema,
} from './website.newsletter.validator';
import { websiteContentController } from './website.content.controller';
import { absoluteWebsiteMedia } from './website.media';
import { slugParamsSchema as subscriptionSlugSchema } from '../Subscriptions/subscription.validator';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { HttpException } from '../../core/error-handlers/httpException';
import { slugParamsSchema as productSlugSchema } from '../Products/product.validator';
import type { LegalSlug } from '../Legal/legal.constants';

const router = Router();

// Media paths in every response become absolute URLs, so the website (another origin) can load them.
router.use(absoluteWebsiteMedia);

const readPerms = [
  'contact:read',
  'contact:manage',
  'products:read',
  'products:manage',
] as const;

const writePerms = [
  'products:create',
  'products:update',
  'products:manage',
  'catalog:manage',
  'accessories:create',
  'accessories:update',
  'accessories:manage',
  'home:update',
  'home:manage',
  'legal:update',
  'legal:manage',
] as const;

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024, files: 1 },
});

function legalPage(slug: LegalSlug) {
  return (req: Request, _res: Response, next: NextFunction) => {
    req.params.slug = slug;
    next();
  };
}

router.get('/file', asyncHandler(redirectWebsiteFile));
router.get('/files/:filename', asyncHandler(redirectWebsiteFile));

router.post(
  '/uploads',
  jwtBearerAuth(),
  requirePermission(...writePerms),
  (req, res, next) => {
    memoryUpload.single('file')(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(new HttpException(400, 'file_too_large', 'File must be 100 MB or smaller'));
        }
        return next(new HttpException(400, 'upload_error', err.message));
      }
      return next(err);
    });
  },
  asyncHandler(uploadWebsiteFile)
);

// Layout data for every page (header product menu, footer contact + legal links).
router.get('/site', asyncHandler(websiteContentController.site.bind(websiteContentController)));
router.get('/home', asyncHandler(websiteContentController.home.bind(websiteContentController)));
router.get('/compare', asyncHandler(websiteContentController.compare.bind(websiteContentController)));
router.get('/legal', asyncHandler(websiteContentController.legalList.bind(websiteContentController)));

router.get('/products', asyncHandler(productController.listPublic.bind(productController)));
router.get(
  '/products/:slug',
  validate(productSlugSchema, 'params'),
  asyncHandler(productController.getPublic.bind(productController))
);

router.get(
  '/subscriptions',
  asyncHandler(subscriptionController.listPublic.bind(subscriptionController))
);
router.get(
  '/subscriptions/:slug',
  validate(subscriptionSlugSchema, 'params'),
  asyncHandler(subscriptionController.getPublic.bind(subscriptionController))
);

router.get('/contact', asyncHandler(contactController.getPublic.bind(contactController)));
router.post(
  '/create-contact-form',
  validate(createContactFormSchema),
  asyncHandler(contactController.createForm.bind(contactController))
);

// dropv.com posts { email } to /create-web-subscribers from the footer, contact page and "Notify me".
router.post(
  ['/newsletter', '/create-web-subscribers'],
  validate(subscribeNewsletterSchema),
  asyncHandler(websiteNewsletterController.subscribe.bind(websiteNewsletterController))
);
router.post(
  '/notify-me',
  validate(notifyMeSchema),
  asyncHandler(websiteNewsletterController.notifyMe.bind(websiteNewsletterController))
);
router.get(
  '/newsletter',
  jwtBearerAuth(),
  requirePermission(...readPerms),
  validate(listNewsletterQuerySchema, 'query'),
  asyncHandler(websiteNewsletterController.list.bind(websiteNewsletterController))
);

router.post(
  '/cart',
  validate(addCartItemSchema),
  asyncHandler(websiteCartController.add.bind(websiteCartController))
);
router.get('/cart', asyncHandler(websiteCartController.view.bind(websiteCartController)));
router.delete('/cart', asyncHandler(websiteCartController.clear.bind(websiteCartController)));
router.delete(
  '/cart/:kind/:slug',
  validate(removeCartItemSchema, 'params'),
  asyncHandler(websiteCartController.removeItem.bind(websiteCartController))
);

router.post(
  '/promo-code/validate',
  validate(validatePromoCodeSchema),
  asyncHandler(websiteOrderController.validatePromo.bind(websiteOrderController))
);
router.post(
  '/checkout/create-session',
  validate(createWebsiteCheckoutSchema),
  asyncHandler(websiteOrderController.createCheckout.bind(websiteOrderController))
);
router.post(
  '/orders',
  validate(createWebsiteOrderSchema),
  asyncHandler(websiteOrderController.create.bind(websiteOrderController))
);
router.get(
  '/invoice',
  validate(websiteInvoiceQuerySchema, 'query'),
  asyncHandler(websiteOrderController.invoice.bind(websiteOrderController))
);
router.post(
  '/invoice',
  validate(websiteInvoiceBodySchema),
  asyncHandler(websiteOrderController.invoice.bind(websiteOrderController))
);

router.get(
  '/privacy-policy',
  legalPage('privacy-policy'),
  asyncHandler(legalController.getPublic.bind(legalController))
);
router.get(
  ['/terms-of-use', '/terms-of-service'],
  legalPage('terms-of-use'),
  asyncHandler(legalController.getPublic.bind(legalController))
);
router.get(
  '/cookie-policy',
  legalPage('cookie-policy'),
  asyncHandler(legalController.getPublic.bind(legalController))
);
router.get(
  '/disclaimer',
  legalPage('disclaimer'),
  asyncHandler(legalController.getPublic.bind(legalController))
);
router.get(
  ['/intellectual-property', '/intellectual-property-rights'],
  legalPage('intellectual-property'),
  asyncHandler(legalController.getPublic.bind(legalController))
);

export default router;

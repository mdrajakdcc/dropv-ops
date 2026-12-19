# dropV Website API

The public API that dropv.com uses for content, contact forms, newsletter signups, cart, checkout and invoices.

## Base URL

| Environment | Base URL |
|---|---|
| Local | `http://localhost:4100/api/v1/website` |
| Local (dropv.com path) | `http://localhost:4100/api/website` |
| Production | `https://api.dropv.com/api/website` |

Both paths serve the same endpoints. Every request and response body is JSON (`Content-Type: application/json`) unless noted otherwise.

## Response format

A successful response:

```json
{ "success": true, "data": { } }
```

An invalid body or query returns `422`:

```json
{
  "success": false,
  "message": "Invalid email",
  "error": [{ "field": "email", "message": "Invalid email" }]
}
```

Other errors (`400`, `404`, `409`, `503`):

```json
{ "success": false, "message": "Product not found", "key": "not_found" }
```

## Endpoint list

| # | Method | Endpoint | Login | Purpose |
|---|---|---|---|---|
| 1 | GET | `/site` | No | Header and footer data for every page |
| 2 | GET | `/home` | No | Home page content |
| 3 | GET | `/compare` | No | Product comparison table |
| 4 | GET | `/products` | No | All published products |
| 5 | GET | `/products/:slug` | No | One product |
| 6 | GET | `/subscriptions` | No | All published plans |
| 7 | GET | `/subscriptions/:slug` | No | One plan |
| 8 | GET | `/contact` | No | Contact page details |
| 9 | POST | `/create-contact-form` | No | Send a contact message (creates a CRM lead) |
| 10 | POST | `/create-web-subscribers` | No | Newsletter signup (same as `/newsletter`) |
| 11 | POST | `/notify-me` | No | "Notify me" waitlist for a product or plan |
| 12 | GET | `/legal` | No | List of legal pages for the footer |
| 13 | GET | `/privacy-policy`, `/terms-of-service`, `/cookie-policy`, `/disclaimer`, `/intellectual-property-rights` | No | One legal page |
| 14 | POST | `/cart` | No | Add to cart |
| 15 | GET | `/cart` | No | View cart |
| 16 | DELETE | `/cart/:kind/:slug` | No | Remove one cart item |
| 17 | DELETE | `/cart` | No | Empty the cart |
| 18 | POST | `/promo-code/validate` | No | Check a promo code |
| 19 | POST | `/checkout/create-session` | No | Start a Stripe checkout |
| 20 | POST | `/orders` | No | Record an order after Stripe payment |
| 21 | GET, POST | `/invoice` | No | Invoice for a paid checkout (JSON or PDF) |
| 22 | GET | `/file?name=...` | No | Open an uploaded image or file |
| 23 | POST | `/uploads` | Yes | Upload an image or PDF |
| 24 | GET | `/newsletter` | Yes | List newsletter signups |
| 25 | POST | `/api/v1/integrations/stripe/webhook` | Stripe | Stripe payment events (creates job orders) |

Endpoints marked "Yes" need an Ops login: `Authorization: Bearer <token>` from `POST /api/v1/auth/login`.

---

## Content

### 1. GET `/site`

**Purpose:** Header product menu, footer tagline, contact details and legal links. Call it once per page load.

**Body:** none

**Response `200`:**

```json
{
  "success": true,
  "data": {
    "footerTagline": "Architectural smart parcel boxes for modern homes.",
    "products": [
      {
        "slug": "drop-v1",
        "name": "Drop V1",
        "subtitle": "Tall smart parcel vault",
        "image": "/api/v1/website/file?name=...",
        "availability": "pre_order",
        "url": "/products/drop-v1"
      }
    ],
    "hasSubscriptions": true,
    "contact": { "...": "same object as GET /contact" },
    "legal": [
      { "slug": "privacy-policy", "title": "Privacy Policy", "url": "/privacy-policy" }
    ]
  }
}
```

`contact` is `null` when the contact page is switched off in Ops.

### 2. GET `/home`

**Purpose:** Everything on the home page, in page order.

**Body:** none

**Response `200`:**

```json
{
  "success": true,
  "data": {
    "status": true,
    "footerTagline": "Architectural smart parcel boxes for modern homes.",
    "hero": {
      "title": "Drop it. Lock it. Done.",
      "subtitle": "Architectural smart parcel vaults. ...",
      "badges": ["Porch-pirate proof", "Instant alerts", "IP65 weatherproof"],
      "ctaLabel": "Explore Drop V2",
      "ctaUrl": "/products/drop-v2",
      "secondaryCtaLabel": "Compare all three",
      "secondaryCtaUrl": "/products",
      "image": "",
      "videoUrl": ""
    },
    "stats": [{ "label": "Weather rating", "value": "IP65" }],
    "compare": {
      "title": "Compare V1, V2 & V3",
      "body": "",
      "productSlugs": ["drop-v1", "drop-v2", "drop-v3"],
      "specKeys": ["Capacity", "Material"],
      "table": { "...": "same object as GET /compare" }
    },
    "lookbook": {
      "title": "Entryway lookbook",
      "items": [{ "title": "Drop V1 · Cedar entry", "image": "/brand/...", "productSlug": "drop-v1" }]
    },
    "fitGuide": {
      "title": "Will it fit your entry?",
      "body": "Check the height and width ...",
      "items": [{ "productSlug": "drop-v1", "label": "Height", "value": "74.8 in" }]
    },
    "howItWorks": {
      "title": "How it works",
      "items": [{ "title": "Courier Drops Off", "description": "...", "image": "" }]
    },
    "app": {
      "title": "Live in the DropV app",
      "body": "Control every vault from your phone.",
      "image": "/brand/v1-cabinet.webp",
      "badges": ["Porch-pirate proof"],
      "items": [{ "title": "Notifications", "description": "...", "image": "" }]
    },
    "seo": {
      "metaTitle": "", "metaDescription": "", "keywords": "",
      "ogTitle": "", "ogDescription": "", "ogImage": "", "ogUrl": "", "ogType": "website"
    },
    "updatedAt": "2026-12-18T10:00:00.000Z"
  }
}
```

**Errors:** `404 not_found` when the home page is switched off in Ops.

### 3. GET `/compare`

**Purpose:** Comparison table: one row per specification, one value per product.

**Query (optional):**

| Name | Example | Meaning |
|---|---|---|
| `products` | `drop-v1,drop-v2` | Product slugs, in column order |
| `specs` | `Capacity,Material` | Specification rows, in order |

Without a query, it uses the products and specs chosen in Ops → Website → Home → Compare.

**Response `200`:**

```json
{
  "success": true,
  "data": {
    "products": [
      {
        "slug": "drop-v1",
        "name": "Drop V1",
        "subtitle": "",
        "image": "",
        "bestFor": "",
        "lockerCount": 1,
        "availability": "pre_order",
        "price": 0,
        "priceLabel": "Price coming soon",
        "priceHidden": true,
        "installationTypes": ["wall_mounted", "floor_standing", "wall_insert"]
      }
    ],
    "rows": [
      { "key": "Capacity", "values": ["390 L", "180 L", "150 L"] }
    ]
  }
}
```

---

## Products

### 4. GET `/products`

**Purpose:** All published products, in the order set in Ops.

**Body:** none

**Response `200`:** `data` is an array of product objects (see below).

### 5. GET `/products/:slug`

**Purpose:** One product page, e.g. `/products/drop-v2`.

**Response `200`:** `data` is one product object. Here `accessories` holds full accessory objects instead of slugs.

**Errors:** `404 not_found` when the product doesn't exist or is unpublished.

**Product object:**

```json
{
  "id": 2,
  "name": "Drop V2",
  "slug": "drop-v2",
  "model": "",
  "subtitle": "Compact smart parcel vault",
  "bestFor": "Front porches",
  "lockerCount": 1,
  "availability": "pre_order",
  "priceLabel": "Price coming soon",
  "priceHidden": true,
  "sortOrder": 2,
  "features": [{ "title": "Instant alerts", "description": "...", "icon": "" }],

  "price": 0,
  "priceTwoWay": 0,
  "discountPrice": 0,
  "discountPriceTwoWay": 0,
  "customColorPrice": 0,
  "customColorPriceTwoWay": 0,
  "stripePriceId": "",
  "stripePriceIdTwoWay": "",
  "discountPriceId": "",
  "discountPriceIdTwoWay": "",
  "depositPriceId": "",
  "depositPriceIdTwoWay": "",
  "customColorPriceId": "",
  "customColorPriceIdTwoWay": "",
  "payments": ["depositPayment", "cardPayment"],

  "stock": 0,
  "stockTwoWay": 0,
  "showOneWay": true,
  "showTwoWay": true,
  "types": ["oneWay", "twoWay"],
  "hasTypes": false,
  "installationTypes": ["wall_mounted", "floor_standing", "wall_insert", "ground_insert"],

  "customColor": true,
  "customColorImage": "",
  "colorImages": [
    {
      "name": "Graphite",
      "key": "graphite",
      "image": "",
      "color": "#232929",
      "note": "",
      "parts": [{ "name": "Body", "color": "#232929" }]
    }
  ],
  "colorBanners": {},
  "accessTypes": [{ "name": "One way", "key": "oneWay", "image": "", "color": "", "note": "" }],
  "accessTypeBanners": {},

  "image": "",
  "bannerImage": "",
  "bannerImageMobile": "",
  "carouselImages": [],
  "mobileSliders": [],
  "instructionGuide": "",
  "description": "",
  "tags": [],
  "comes": [],
  "specifications": [{ "key": "Capacity", "value": "180 L" }],
  "faqs": [{ "question": "...", "answer": "..." }],
  "accessories": [],
  "status": true,
  "seo": { "metaTitle": "", "...": "" },
  "createdAt": "2026-12-01T00:00:00.000Z"
}
```

Field values:

- `availability`: `available`, `pre_order`, `coming_soon`, `sold_out`
- `installationTypes`: `wall_mounted`, `floor_standing`, `wall_insert`, `ground_insert`
- `priceHidden`: `true` while the price is 0. Show `priceLabel` instead of a number.

---

## Subscriptions

### 6. GET `/subscriptions`

**Purpose:** All published plans.

**Response `200`:** `data` is an array of plan objects.

### 7. GET `/subscriptions/:slug`

**Purpose:** One plan, e.g. `/subscriptions/pro`.

**Errors:** `404 not_found`

**Plan object:**

```json
{
  "id": 2,
  "name": "Pro",
  "slug": "pro",
  "monthlyPrice": 0,
  "yearlyPrice": 0,
  "included": false,
  "priceLabel": "Price coming soon",
  "popular": true,
  "badge": "Most Popular",
  "includesPlan": "basic",
  "includesPlanName": "Basic",
  "featuresHeading": "Everything in Basic, and",
  "features": ["Family sharing", "Live preview"],
  "status": true,
  "seo": { "metaTitle": "", "...": "" }
}
```

`included` is `true` when the plan has no price and no price label. Show it as "Included".

---

## Contact

### 8. GET `/contact`

**Purpose:** Contact page details.

**Response `200`:**

```json
{
  "success": true,
  "data": {
    "address": "1018 Murphy Dr, Great Falls, VA 22066, USA",
    "phone": "+1 571 224 7360",
    "phoneUrl": "tel:+15712247360",
    "email": "",
    "whatsapp": "+1 571 224 7360",
    "whatsappUrl": "https://wa.me/15712247360",
    "website": "",
    "mapUrl": "https://www.google.com/maps/search/?api=1&query=...",
    "title": "Contact Us",
    "intro": "",
    "formTitle": "Send us a message",
    "newsletterTitle": "",
    "newsletterBody": "",
    "socialLinks": [{ "platform": "instagram", "url": "https://instagram.com/..." }],
    "businessHours": [{ "label": "Mon–Fri", "hours": "9am – 6pm" }],
    "status": true,
    "seo": { "metaTitle": "", "...": "" },
    "updatedAt": "2026-12-18T10:00:00.000Z"
  }
}
```

**Errors:** `404 not_found` when the contact page is switched off in Ops.

### 9. POST `/create-contact-form`

**Purpose:** Save a contact message, create a lead in the CRM and email the contact address.

**Body:**

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | Yes | Up to 120 characters |
| `email` | string | Yes | Valid email |
| `message` | string | Yes | Up to 5000 characters |
| `phone` | string | No | |
| `subject` | string | No | |
| `productSlug` | string | No | Product the visitor asked about |

```json
{
  "name": "John Smith",
  "email": "john@example.com",
  "message": "When will Drop V2 ship?",
  "phone": "+1 571 555 0100",
  "subject": "Shipping",
  "productSlug": "drop-v2"
}
```

**Response `201`:**

```json
{
  "success": true,
  "data": {
    "_id": "6763...",
    "name": "John Smith",
    "email": "john@example.com",
    "phone": "+15715550100",
    "subject": "Shipping",
    "productSlug": "drop-v2",
    "leadId": "6763...",
    "createdAt": "2026-12-18T10:00:00.000Z"
  }
}
```

`leadId` is `null` if the message was saved but the lead couldn't be created.

**Errors:** `422` for a missing name, message or a bad email.

---

## Newsletter

### 10. POST `/create-web-subscribers` (also `/newsletter`)

**Purpose:** Newsletter signup from the footer, contact page or elsewhere. Signing up twice with the same email is fine: the new source is added to the existing signup.

**Body:**

| Field | Type | Required | Notes |
|---|---|---|---|
| `email` | string | Yes | |
| `source` | string | No | `footer` (default), `contact`, `notify_me`, `products`, `subscriptions`, `other` |
| `productSlug` | string | No | |
| `planSlug` | string | No | |

```json
{ "email": "john@example.com", "source": "footer" }
```

**Response:** `201` for a new email, `200` if it was already subscribed.

```json
{
  "success": true,
  "data": {
    "_id": "6763...",
    "email": "john@example.com",
    "sources": ["footer"],
    "createdAt": "2026-12-18T10:00:00.000Z",
    "alreadySubscribed": false
  }
}
```

### 11. POST `/notify-me`

**Purpose:** "Notify me" waitlist for a product or plan that isn't on sale yet.

**Body:**

```json
{ "email": "john@example.com", "productSlug": "drop-v2" }
```

`email` is required; `productSlug` and `planSlug` are optional.

**Response:** `201` or `200`, same shape as signup. `sources` includes `notify_me`.

---

## Legal pages

### 12. GET `/legal`

**Purpose:** Legal links for the footer. Pages switched off in Ops are left out.

**Response `200`:**

```json
{
  "success": true,
  "data": [
    { "slug": "privacy-policy", "title": "Privacy Policy", "url": "/privacy-policy" },
    { "slug": "terms-of-use", "title": "Terms of Service", "url": "/terms-of-use" },
    { "slug": "cookie-policy", "title": "Cookie Policy", "url": "/cookie-policy" },
    { "slug": "disclaimer", "title": "Disclaimer", "url": "/disclaimer" },
    { "slug": "intellectual-property", "title": "Intellectual Property Rights", "url": "/intellectual-property" }
  ]
}
```

### 13. GET one legal page

| Endpoint | Alias |
|---|---|
| `/privacy-policy` | |
| `/terms-of-service` | `/terms-of-use` |
| `/cookie-policy` | |
| `/disclaimer` | |
| `/intellectual-property-rights` | `/intellectual-property` |

**Response `200`:**

```json
{
  "success": true,
  "data": {
    "slug": "privacy-policy",
    "title": "Privacy Policy",
    "content": "<p>HTML content…</p>",
    "status": true,
    "seo": { "metaTitle": "", "...": "" },
    "updatedAt": "2026-12-18T10:00:00.000Z"
  }
}
```

**Errors:** `404 not_found` when the page is switched off.

---

## Cart

The cart belongs to a visitor session. The first cart call sets a `dropv_website_session` cookie. If cookies can't be sent, pass the returned `sessionId` in an `x-website-session` header on later calls. Carts expire after 30 days.

**Cart object** (returned by every cart call):

```json
{
  "sessionId": "1f0c9c2e-...",
  "items": [
    {
      "kind": "product",
      "slug": "drop-v2",
      "name": "Drop V2",
      "image": "",
      "price": 0,
      "stock": 0,
      "qty": 1,
      "lineTotal": 0
    }
  ],
  "itemCount": 1,
  "subtotal": 0
}
```

### 14. POST `/cart`

**Purpose:** Add an item, or add to its quantity.

**Body:**

```json
{ "kind": "product", "slug": "drop-v2", "qty": 1 }
```

`kind` is `product` or `accessory`. `qty` is 1–99 and defaults to 1.

**Response `201`:** the cart object.

**Errors:** `404 not_found` for an unknown item; `400 out_of_stock` when the quantity is more than the stock.

### 15. GET `/cart`

**Purpose:** View the cart. **Response `200`:** the cart object.

### 16. DELETE `/cart/:kind/:slug`

**Purpose:** Remove one item, e.g. `DELETE /cart/product/drop-v2`. **Response `200`:** the cart object.

### 17. DELETE `/cart`

**Purpose:** Empty the cart. **Response `200`:** the cart object with no items.

---

## Checkout and orders

### Values accepted in checkout and order bodies

| Field | Values |
|---|---|
| `paymentType` | `deposit` (also "Pre Order") or `full` (also `card`) |
| `accessType` | `oneWay` or `twoWay` (also "One way", "Two way") |
| `installationType` | `wall_mounted`, `floor_standing`, `wall_insert`, `ground_insert` (also `wall`, `floor`, `insert`, `ground`) |
| `civilWork` | `own` (your contractor) or `company_team` (dropV team) |
| `customer.state` | 2-letter US state code |
| `customer.zip` | 5-digit ZIP or ZIP+4 |

### 18. POST `/promo-code/validate`

**Purpose:** Check a promo code against the cart. Free-installation codes only work for Wall Insert or Ground Insert with dropV team civil work.

**Body:**

```json
{
  "code": "LAUNCH10",
  "products": [
    { "slug": "drop-v2", "installationType": "ground_insert", "civilWork": "company_team" }
  ]
}
```

`products` can be replaced with `"productSlugs": ["drop-v2"]`.

**Response `200`:**

```json
{
  "success": true,
  "data": {
    "code": "LAUNCH10",
    "products": [
      { "productSlug": "drop-v2", "type": "percent", "value": 10, "freeInstallation": false }
    ]
  }
}
```

**Errors:**

- `404 invalid_promo_code`: unknown code, or none of its products are in the cart
- `400 promo_requires_wall_insert`: free-installation code without an insert installation and dropV team

### 19. POST `/checkout/create-session`

**Purpose:** Create a Stripe Checkout session. Redirect the visitor to the returned `url`. Once Stripe confirms payment, the job order is created automatically.

**Body:**

```json
{
  "amount": 500,
  "currency": "usd",
  "paymentType": "deposit",
  "productSlug": "drop-v2",
  "configuration": {
    "installationType": "wall_insert",
    "civilWork": "company_team",
    "accessType": "oneWay",
    "colorKey": "graphite",
    "colorLabel": "Graphite",
    "paintType": "matt",
    "customColor": false
  },
  "accessories": [{ "slug": "mounting-kit", "qty": 1 }],
  "customer": {
    "name": "John Smith",
    "email": "john@example.com",
    "phone": "+1 571 555 0100",
    "address": "1 Main St",
    "city": "Great Falls",
    "state": "VA",
    "zip": "22066"
  },
  "promoCode": "LAUNCH10",
  "notes": "",
  "successUrl": "https://dropv.com/checkout/success",
  "cancelUrl": "https://dropv.com/products/drop-v2"
}
```

Only `amount` (more than 0) is required. For several products, send `products: [{ slug, qty, configuration, accessories }]` instead of `productSlug` and `configuration`.

For a custom colour, set `configuration.customColor: true` and add `bodyRal` and `doorsRal` (for example `RAL9005`).

**Response `201`:**

```json
{
  "success": true,
  "data": {
    "sessionId": "cs_test_...",
    "url": "https://checkout.stripe.com/c/pay/cs_test_...",
    "amount": 500,
    "shipmentFee": 0,
    "paymentType": "deposit"
  }
}
```

### 20. POST `/orders`

**Purpose:** Record the order after Stripe returns the visitor to the success page. If payment isn't confirmed yet, the order waits, and the job is created when the Stripe webhook arrives. Calling it again for the same session returns the same order.

**Body:** the same fields as `/checkout/create-session`, plus the Stripe session.

Required:

- `payment.stripeCheckoutSessionId`
- `customer.name` (or `firstName` and `lastName`)
- `customer.email`
- `customer.phone`
- at least one product in `products`, `items` or `productSlug`

```json
{
  "payment": { "stripeCheckoutSessionId": "cs_test_...", "paymentType": "deposit" },
  "customer": { "name": "John Smith", "email": "john@example.com", "phone": "+1 571 555 0100" },
  "productSlug": "drop-v2",
  "configuration": { "installationType": "wall_insert", "accessType": "oneWay" }
}
```

**Response `202`:** payment not confirmed yet.

```json
{
  "success": true,
  "data": {
    "pending": true,
    "status": "pending",
    "stripeCheckoutSessionId": "cs_test_...",
    "paymentType": "deposit",
    "paymentStatus": "unpaid",
    "message": "Waiting for Stripe payment confirmation. Jobs will be created automatically after payment.",
    "customer": { },
    "items": [ ]
  }
}
```

**Response `201`** (new) **or `200`** (already created): payment confirmed and job order created.

```json
{
  "success": true,
  "data": {
    "pending": false,
    "created": true,
    "jobId": "6763...",
    "jobNumber": "DV-26-00001",
    "status": "order_received",
    "paymentStatus": "partial",
    "paymentType": "deposit",
    "currency": "usd",
    "subtotal": 0,
    "shipmentFee": 0,
    "taxRate": 0,
    "taxAmount": 0,
    "total": 500,
    "amount": 500,
    "stripeAmount": 500,
    "depositAmount": 500,
    "stripeCheckoutSessionId": "cs_test_...",
    "stripePaymentIntentId": "pi_...",
    "customer": { "id": "6763...", "name": "John Smith", "email": "john@example.com", "phone": "+15715550100" },
    "items": [ ],
    "accessories": [ ],
    "jobs": [ ]
  }
}
```

`jobs` lists one entry per job when the order has several products.

### 21. GET or POST `/invoice`

**Purpose:** Invoice for a paid checkout, for the success page or a download.

**GET:** `/invoice?sessionId=cs_test_...&format=json` (or `format=pdf`)

**POST body:**

```json
{ "stripeCheckoutSessionId": "cs_test_...", "format": "pdf" }
```

**Response `200` (JSON):**

```json
{
  "success": true,
  "data": {
    "stripeCheckoutSessionId": "cs_test_...",
    "paid": true,
    "invoiceNumber": "INV-...",
    "invoiceUrl": null,
    "issuedAt": "2026-12-18T10:00:00.000Z",
    "currency": "usd",
    "paymentStatus": "paid",
    "paymentType": "deposit",
    "paymentRef": "pi_...",
    "seller": { },
    "customer": { },
    "jobs": [ ],
    "items": [ ],
    "subtotal": 0,
    "shipmentFee": 0,
    "amountPaid": 500,
    "total": 500
  }
}
```

With `format=pdf`, the response is the PDF file (`Content-Type: application/pdf`).

---

## Files

### 22. GET `/file?name=<filename>` (also `/files/:filename`)

**Purpose:** Open an image, video or PDF uploaded in Ops. Every media URL in the API responses is already an absolute URL to this route (built from `OPS_API_PUBLIC_URL`, or the request host when it is not set), so the website can use it as-is.

**Response:** when files are stored in S3, `302` redirect to the file. When `AWS_S3_BUCKET` is empty, files live in the API's upload folder (`UPLOAD_DIR/website`, `UPLOAD_DIR/products`) and the file itself is returned (`200`, range requests supported for video). Add `&preview=1` for a smaller JPEG preview.

**Errors:** `404 not_found`

### 23. POST `/uploads` (Ops login)

**Purpose:** Upload a website image, video or PDF from Ops. Stored in S3 when `AWS_S3_BUCKET` is set, otherwise in the API's upload folder.

**Body:** `multipart/form-data` with one `file` field (JPEG, PNG, GIF, WebP, HEIC, MP4, WebM, MOV or PDF; up to 100 MB).

**Response `201`:**

```json
{
  "success": true,
  "data": {
    "_id": "6763...",
    "filename": "1734...-drop-v2.jpg",
    "originalName": "drop-v2.jpg",
    "mimeType": "image/jpeg",
    "size": 245000,
    "s3Key": null,
    "url": "/api/v1/website/file?name=1734...-drop-v2.jpg"
  }
}
```

**Errors:** `400 file_required`, `400 invalid_type`, `400 file_too_large`.

### Loading the dropv.com content

`npm run seed:website -w @dropv-ops/api` loads the live dropv.com content (products, home, plans, contact, legal pages and their images from `apps/api/seed-data/website`) and overwrites the website content with it. Add `-- --reset` to first back up the database and upload folder to `../dropv-ops-backups/<time>` and empty every collection except users, roles, sales tax rates and email settings.

### 24. GET `/newsletter` (Ops login)

**Purpose:** List signups, newest first (up to 1000).

**Query (optional):** `source=footer` (or `contact`, `notify_me`, `products`, `subscriptions`, `other`)

**Response `200`:**

```json
{
  "success": true,
  "data": [
    {
      "_id": "6763...",
      "email": "john@example.com",
      "sources": ["footer", "notify_me"],
      "productSlugs": ["drop-v2"],
      "planSlugs": [],
      "createdAt": "2026-12-18T10:00:00.000Z",
      "updatedAt": "2026-12-18T10:00:00.000Z"
    }
  ]
}
```

---

## Stripe webhook

### 25. POST `/api/v1/integrations/stripe/webhook`

**Purpose:** Stripe calls this when a checkout is paid. The CRM then creates the customer, lead and job order. Set it in the Stripe dashboard under Developers → Webhooks, with the `checkout.session.completed` event.

This endpoint isn't under `/website`. Full URL: `https://api.dropv.com/api/v1/integrations/stripe/webhook`.

A checkout created by dropv.com's own Stripe route is accepted when its metadata includes a `productSlug` that exists in the CRM. These metadata fields are read:

`productName`, `productSlug`, `color`, `bodyRalColor`, `doorsRalColor`, `door2RalColor`, `paintType`, `accessType`, `orderType` ("Pre Order" or "Full Payment"), `paymentMethod`, `installationType`, `name`, `phone`, `email`, `shipping` (`line1`, `city`, `state`, `postal_code`, `country`).

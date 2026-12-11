import fs from 'fs';
import { Request, Response } from 'express';
import { ShortLink } from './shortLink.model';
import { SLUG_PATTERN } from './shortLink.constants';
import { resolveLocalShortLinkPath } from './shortLink.storage';
import {
  contentDispositionAttachment,
  createPresignedDownloadUrl,
} from '../Uploads/upload.s3';

function sendHtml(res: Response, status: number, title: string, message: string) {
  res.status(status).type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — dropV</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f7fafc; color: #0f172a; }
    main { text-align: center; padding: 2rem; max-width: 28rem; }
    h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
    p { color: #64748b; margin: 0; line-height: 1.5; }
  </style>
</head>
<body>
  <main>
    <h1>${title}</h1>
    <p>${message}</p>
  </main>
</body>
</html>`);
}

export async function redirectShortLink(req: Request, res: Response) {
  const code = String(req.params.code || '').trim().toLowerCase();
  if (!SLUG_PATTERN.test(code)) {
    sendHtml(res, 404, 'Link not found', 'This short link does not exist or was removed.');
    return;
  }

  const item = await ShortLink.findOne({ slug: code });
  if (!item) {
    sendHtml(res, 404, 'Link not found', 'This short link does not exist or was removed.');
    return;
  }

  if (item.expiresAt && item.expiresAt.getTime() <= Date.now()) {
    sendHtml(res, 410, 'This link has expired', 'The short link is no longer valid.');
    return;
  }

  if (item.kind === 'file') {
    if (item.fileStatus !== 'ready') {
      sendHtml(res, 404, 'Link not found', 'This short link does not exist or was removed.');
      return;
    }

    await ShortLink.updateOne({ _id: item._id }, { $inc: { clickCount: 1 } });
    const filename = item.originalName || 'download';

    if (item.s3Key) {
      const url = await createPresignedDownloadUrl({
        key: item.s3Key,
        bucket: item.s3Bucket,
        filename,
      });
      res.redirect(302, url);
      return;
    }

    if (item.localPath) {
      const abs = resolveLocalShortLinkPath(item.localPath);
      if (!abs || !fs.existsSync(abs)) {
        sendHtml(res, 404, 'File not found', 'The uploaded file is no longer available.');
        return;
      }
      res.setHeader('Content-Disposition', contentDispositionAttachment(filename));
      res.setHeader('Content-Type', item.mimeType || 'application/octet-stream');
      res.sendFile(abs);
      return;
    }

    sendHtml(res, 404, 'File not found', 'The uploaded file is no longer available.');
    return;
  }

  if (!item.destinationUrl) {
    sendHtml(res, 404, 'Link not found', 'This short link does not exist or was removed.');
    return;
  }

  await ShortLink.updateOne({ _id: item._id }, { $inc: { clickCount: 1 } });
  res.redirect(302, item.destinationUrl);
}

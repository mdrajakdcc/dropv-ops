import { Upload } from '../Uploads/upload.model';
import { createPresignedGetUrl, getDownloadPresignExpiresSec } from '../Uploads/upload.s3';
import { User } from './user.model';

type UploadLike = {
  path?: string | null;
  s3Key?: string | null;
  s3Bucket?: string | null;
};

const signedUrlCache = new Map<string, { url: string; exp: number }>();

export async function publicUploadUrl(upload: UploadLike | null | undefined) {
  if (!upload) return '';
  if (upload.s3Key) {
    const cached = signedUrlCache.get(upload.s3Key);
    if (cached && cached.exp > Date.now()) return cached.url;
    try {
      const url = await createPresignedGetUrl(upload.s3Key, upload.s3Bucket);
      const ttlMs = Math.max(30_000, (getDownloadPresignExpiresSec() - 90) * 1000);
      if (signedUrlCache.size > 400) {
        const first = signedUrlCache.keys().next().value;
        if (first) signedUrlCache.delete(first);
      }
      signedUrlCache.set(upload.s3Key, { url, exp: Date.now() + ttlMs });
      return url;
    } catch {
      return upload.path || '';
    }
  }
  return upload.path || '';
}

export async function avatarUrlForUploadId(uploadId?: unknown) {
  if (!uploadId) return '';
  const upload = await Upload.findById(uploadId);
  return publicUploadUrl(upload);
}

export async function avatarUrlsByUserIds(userIds: string[]) {
  const ids = [...new Set(userIds.filter(Boolean))];
  const map = new Map<string, string>();
  if (!ids.length) return map;
  const users = await User.find({ _id: { $in: ids } }).select('avatarUploadId');
  const uploadIds = users.map((u) => u.avatarUploadId).filter(Boolean);
  const uploads = uploadIds.length ? await Upload.find({ _id: { $in: uploadIds } }) : [];
  const urls = new Map<string, string>();
  await Promise.all(
    uploads.map(async (u) => {
      urls.set(u._id.toString(), await publicUploadUrl(u));
    })
  );
  for (const user of users) {
    const key = user.avatarUploadId ? user.avatarUploadId.toString() : '';
    map.set(user._id.toString(), key ? urls.get(key) || '' : '');
  }
  return map;
}

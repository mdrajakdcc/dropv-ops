import { Request, Response } from 'express';
import type { Permission } from '@dropv-ops/shared';
import { User } from '../Users/user.model';
import { avatarUrlForUploadId } from '../Users/avatar';
import { HttpException } from '../../core/error-handlers/httpException';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../utils/jwt';
import { writeAudit } from '../Audit/audit.service';
import type { LoginInput } from './auth.validator';

async function buildAuthPayload(userId: string) {
  const user = await User.findById(userId).populate('roleIds');
  if (!user || !user.isActive || user.deletedAt) {
    throw new HttpException(401, 'unauthorized', 'User inactive or not found');
  }

  const roles = (user.roleIds as any[]).map((r) => r.key as string);
  const permissions = Array.from(
    new Set((user.roleIds as any[]).flatMap((r) => (r.permissions || []) as Permission[]))
  );

  const accessToken = signAccessToken({
    id: user._id.toString(),
    email: user.email,
    roles,
    permissions,
  });
  const refreshToken = signRefreshToken({ id: user._id.toString() });

  user.refreshToken = refreshToken;
  await user.save({ validateBeforeSave: false });

  const avatarUrl = await avatarUrlForUploadId(user.avatarUploadId);
  return {
    accessToken,
    refreshToken,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatarUrl,
      bio: user.bio || '',
      roles,
      permissions,
    },
  };
}

class AuthService {
  async login(req: Request, input: LoginInput) {
    const user = await User.findOne({
      email: input.email.toLowerCase().trim(),
      deletedAt: null,
    }).select('+password');
    if (!user || !user.password || !(await user.comparePassword(input.password))) {
      throw new HttpException(401, 'invalid_credentials', 'Invalid email or password');
    }
    if (!user.isActive) throw new HttpException(403, 'forbidden', 'Account is inactive');

    const payload = await buildAuthPayload(user._id.toString());
    await writeAudit({
      req,
      actorId: user._id.toString(),
      action: 'login',
      resource: 'users',
      resourceId: user._id.toString(),
    });
    return payload;
  }

  async refresh(refreshToken: string) {
    let decoded: { id: string };
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      throw new HttpException(401, 'invalid_token', 'Invalid refresh token');
    }
    const user = await User.findById(decoded.id).select('+refreshToken');
    if (!user || user.refreshToken !== refreshToken) {
      throw new HttpException(401, 'invalid_token', 'Refresh token mismatch');
    }
    return buildAuthPayload(user._id.toString());
  }

  async me(userId: string) {
    const user = await User.findById(userId).populate('roleIds');
    if (!user || !user.isActive || user.deletedAt) {
      throw new HttpException(401, 'unauthorized', 'User inactive or not found');
    }
    const roles = (user.roleIds as any[]).map((r) => r.key as string);
    const permissions = Array.from(
      new Set((user.roleIds as any[]).flatMap((r) => (r.permissions || []) as Permission[]))
    );
    const avatarUrl = await avatarUrlForUploadId(user.avatarUploadId);
    return {
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        avatarUrl,
        bio: user.bio || '',
        roles,
        permissions,
      },
    };
  }

  async logout(req: Request) {
    if (req.user?.id) {
      await User.findByIdAndUpdate(req.user.id, { refreshToken: null });
      await writeAudit({
        req,
        action: 'logout',
        resource: 'users',
        resourceId: req.user.id,
      });
    }
  }
}

export const authService = new AuthService();

class AuthController {
  async login(req: Request, res: Response) {
    const data = await authService.login(req, req.body);
    res.json({ success: true, data });
  }

  async refresh(req: Request, res: Response) {
    const data = await authService.refresh(req.body.refreshToken);
    res.json({ success: true, data });
  }

  async me(req: Request, res: Response) {
    const data = await authService.me(req.user.id);
    res.json({ success: true, data: data.user });
  }

  async logout(req: Request, res: Response) {
    await authService.logout(req);
    res.json({ success: true, message: 'Logged out' });
  }
}

export const authController = new AuthController();

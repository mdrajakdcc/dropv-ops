import { Request, Response } from 'express';
import { normalizeUsMobile } from '@dropv-ops/shared';
import { User } from './user.model';
import { Role } from '../Roles/role.model';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';

/** E.164 mobile or null (clear). Undefined = leave unchanged on update. */
function normalizeStaffPhone(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || String(raw).trim() === '') return null;
  return normalizeUsMobile(String(raw));
}

class UserController {
  async list(_req: Request, res: Response) {
    const items = await User.find({ deletedAt: null })
      .populate('roleIds', 'key name permissions')
      .populate('managerId', 'name email')
      .sort({ createdAt: -1 });
    res.json({ success: true, data: items });
  }

  async listAssignees(req: Request, res: Response) {
    const roleKey = typeof req.query.role === 'string' ? req.query.role : null;
    const adminRole = await Role.findOne({ key: 'admin' }).select('_id');
    const filter: Record<string, unknown> = {
      deletedAt: null,
      isActive: true,
    };

    if (roleKey) {
      const role = await Role.findOne({ key: roleKey }).select('_id');
      if (!role) {
        res.json({ success: true, data: [] });
        return;
      }
      filter.roleIds = { $in: [role._id] };
    } else if (adminRole) {
      filter.roleIds = { $nin: [adminRole._id] };
    }

    const items = await User.find(filter).select('_id name email').sort({ name: 1 });
    res.json({ success: true, data: items });
  }

  async getById(req: Request, res: Response) {
    const item = await User.findOne({ _id: req.params.id, deletedAt: null })
      .populate('roleIds', 'key name permissions')
      .populate('managerId', 'name email');
    if (!item) throw new HttpException(404, 'not_found', 'User not found');
    res.json({ success: true, data: item });
  }

  async create(req: Request, res: Response) {
    const roles = await Role.find({ _id: { $in: req.body.roleIds }, isActive: true });
    if (roles.length !== req.body.roleIds.length) {
      throw new HttpException(400, 'invalid_roles', 'One or more roles are invalid');
    }
    if (req.body.managerId) {
      const manager = await User.findOne({
        _id: req.body.managerId,
        deletedAt: null,
        isActive: true,
      });
      if (!manager) throw new HttpException(400, 'invalid_manager', 'Manager not found');
    }
    const exists = await User.findOne({ email: req.body.email.toLowerCase() });
    if (exists) throw new HttpException(409, 'duplicate_key', 'Email already in use');

    const phone = normalizeStaffPhone(req.body.phone);

    const user = await User.create({
      ...req.body,
      email: req.body.email.toLowerCase(),
      phone: phone ?? null,
      managerId: req.body.managerId ?? null,
      createdBy: req.user.id,
    });


    await writeAudit({
      req,
      action: 'create',
      resource: 'users',
      resourceId: user._id.toString(),
      after: {
        email: user.email,
        name: user.name,
        roleIds: user.roleIds,
        managerId: user.managerId,
      },
    });
    const populated = await User.findById(user._id)
      .populate('roleIds', 'key name permissions')
      .populate('managerId', 'name email');
    res.status(201).json({ success: true, data: populated });
  }

  async update(req: Request, res: Response) {
    const user = await User.findOne({ _id: req.params.id, deletedAt: null }).select('+password');
    if (!user) throw new HttpException(404, 'not_found', 'User not found');
    const before = {
      name: user.name,
      email: user.email,
      phone: user.phone,
      roleIds: user.roleIds,
      managerId: user.managerId,
      isActive: user.isActive,
    };

    if (req.body.roleIds) {
      const roles = await Role.find({ _id: { $in: req.body.roleIds }, isActive: true });
      if (roles.length !== req.body.roleIds.length) {
        throw new HttpException(400, 'invalid_roles', 'One or more roles are invalid');
      }
    }
    if (req.body.managerId) {
      if (req.body.managerId === user._id.toString()) {
        throw new HttpException(400, 'invalid_manager', 'User cannot be their own manager');
      }
      const manager = await User.findOne({
        _id: req.body.managerId,
        deletedAt: null,
        isActive: true,
      });
      if (!manager) throw new HttpException(400, 'invalid_manager', 'Manager not found');
    }

    const phone = normalizeStaffPhone(req.body.phone);
    const { password, phone: _ignoredPhone, ...rest } = req.body;
    Object.assign(user, rest, { updatedBy: req.user.id });
    if (typeof password === 'string' && password.length >= 8) {
      user.password = password;
    }
    if (phone !== undefined) user.phone = phone;
    if (req.body.managerId === null) user.managerId = null;
    await user.save();


    await writeAudit({
      req,
      action: 'update',
      resource: 'users',
      resourceId: user._id.toString(),
      before,
      after: {
        name: user.name,
        email: user.email,
        phone: user.phone,
        roleIds: user.roleIds,
        managerId: user.managerId,
        isActive: user.isActive,
      },
    });
    const populated = await User.findById(user._id)
      .populate('roleIds', 'key name permissions')
      .populate('managerId', 'name email');
    res.json({ success: true, data: populated });
  }

  async remove(req: Request, res: Response) {
    const user = await User.findOne({ _id: req.params.id, deletedAt: null });
    if (!user) throw new HttpException(404, 'not_found', 'User not found');
    user.deletedAt = new Date();
    user.isActive = false;
    user.updatedBy = req.user.id as any;
    await user.save();


    await writeAudit({
      req,
      action: 'delete',
      resource: 'users',
      resourceId: user._id.toString(),
    });
    res.json({ success: true, message: 'User deleted' });
  }
}

export const userController = new UserController();

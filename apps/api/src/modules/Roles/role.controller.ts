import { Request, Response } from 'express';
import { Role } from './role.model';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import { permissionCatalog } from './role.validator';
import { ALL_PERMISSIONS as SHARED_PERMS } from '@dropv-ops/shared';

class RoleController {
  async list(_req: Request, res: Response) {
    const items = await Role.find().sort({ key: 1 });
    res.json({ success: true, data: items });
  }

  async catalog(_req: Request, res: Response) {
    res.json({
      success: true,
      data: {
        ...permissionCatalog,
        permissions: SHARED_PERMS,
      },
    });
  }

  async getById(req: Request, res: Response) {
    const item = await Role.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Role not found');
    res.json({ success: true, data: item });
  }

  async create(req: Request, res: Response) {
    const exists = await Role.findOne({ key: req.body.key });
    if (exists) throw new HttpException(409, 'duplicate_key', 'Role key already exists');
    const role = await Role.create({ ...req.body, isSystem: false });
    await writeAudit({
      req,
      action: 'create',
      resource: 'roles',
      resourceId: role._id.toString(),
      after: role.toObject() as any,
    });
    res.status(201).json({ success: true, data: role });
  }

  async update(req: Request, res: Response) {
    const role = await Role.findById(req.params.id);
    if (!role) throw new HttpException(404, 'not_found', 'Role not found');
    const before = role.toObject();
    Object.assign(role, req.body);
    await role.save();
    await writeAudit({
      req,
      action: 'update',
      resource: 'roles',
      resourceId: role._id.toString(),
      before: before as any,
      after: role.toObject() as any,
    });
    res.json({ success: true, data: role });
  }

  async remove(req: Request, res: Response) {
    const role = await Role.findById(req.params.id);
    if (!role) throw new HttpException(404, 'not_found', 'Role not found');
    if (role.isSystem) throw new HttpException(400, 'system_role', 'Cannot delete system roles');
    await role.deleteOne();
    await writeAudit({
      req,
      action: 'delete',
      resource: 'roles',
      resourceId: role._id.toString(),
    });
    res.json({ success: true, message: 'Role deleted' });
  }
}

export const roleController = new RoleController();

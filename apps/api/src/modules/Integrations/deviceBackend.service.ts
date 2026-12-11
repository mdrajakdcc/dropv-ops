import axios from 'axios';
import { IJob } from '../Jobs/job.model';
import { Customer, ICustomer } from '../Customers/customer.model';
import { HttpException } from '../../core/error-handlers/httpException';
import { logger } from '../../core/logger';

async function getBackendToken(): Promise<string | null> {
  const base = process.env.DEVICE_BACKEND_URL;
  const email = process.env.DEVICE_BACKEND_EMAIL;
  const password = process.env.DEVICE_BACKEND_PASSWORD;
  if (!base || !email || !password) return null;

  const res = await axios.post(`${base}/api/auth/login`, { email, password });
  return res.data?.token || res.data?.data?.token || res.data?.accessToken || null;
}

export async function provisionDeviceBackend(job: IJob): Promise<{
  userId?: string;
  boxId?: string;
  addressId?: string;
  skipped?: boolean;
  message?: string;
}> {
  const base = process.env.DEVICE_BACKEND_URL;
  if (!base) {
    return { skipped: true, message: 'DEVICE_BACKEND_URL not configured' };
  }

  const token = await getBackendToken();
  if (!token) {
    logger.warn('DROPV backend credentials missing — returning stub provision result');
    return {
      skipped: true,
      message: 'Backend auth not configured; set DEVICE_BACKEND_EMAIL/PASSWORD',
      boxId: `stub-box-${job.deviceSerial}`,
      addressId: `stub-addr-${job._id}`,
      userId: `stub-user-${job.customerId}`,
    };
  }

  const customer =
    typeof (job.customerId as any).email === 'string'
      ? (job.customerId as unknown as ICustomer)
      : await Customer.findById(job.customerId);

  if (!customer) throw new HttpException(404, 'not_found', 'Customer not found');

  const headers = { Authorization: `Bearer ${token}` };

  let userId = customer.deviceBackendUserId;
  if (!userId) {
    const userRes = await axios.post(
      `${base}/api/users/new`,
      {
        email: customer.email,
        user_name: customer.name,
        phone_number: customer.phone,
      },
      { headers }
    );
    userId = userRes.data?.data?.id || userRes.data?.id || userRes.data?.user_id;
  }

  const addressRes = await axios.post(
    `${base}/api/address/new`,
    {
      country_id: 1,
      city_id: 1,
      district: customer.state || 'N/A',
      street: customer.addressLine || customer.addressLine2 || 'N/A',
      building_type: 'villa',
      building_number: customer.addressLine2 || '1',
    },
    { headers }
  );
  const addressId =
    addressRes.data?.data?.id || addressRes.data?.id || addressRes.data?.address_id;

  let boxId = job.deviceBackendBoxId;
  if (!boxId) {
    try {
      const boxRes = await axios.post(
        `${base}/api/box/new`,
        {
          serial_number: job.deviceSerial,
          box_label: `${customer.name} Box`,
          has_empty_lockers: true,
          address_id: addressId,
        },
        { headers }
      );
      boxId = boxRes.data?.data?.id || boxRes.data?.id || boxRes.data?.box_id;
    } catch (err: any) {
      // Box may already exist from MQTT — try assign by serial via stub id
      logger.warn(`Box create failed, continuing: ${err?.response?.data || err.message}`);
      boxId = job.deviceSerial;
    }
  }

  if (userId && boxId && addressId) {
    await axios.post(
      `${base}/api/user-box/assign-box-to-user`,
      { userId, boxId, addressId },
      { headers }
    );
  }

  return { userId, boxId, addressId };
}

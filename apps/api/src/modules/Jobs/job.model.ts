import mongoose, { Document, Schema } from 'mongoose';
import { PRODUCT_INSTALLATION_TYPES, type ProductInstallationType } from '../Products/product.model';
import {
  DELIVERY_STATUSES,
  JOB_STATUSES,
  type DeliveryStatus,
  type JobStatus,
  type OrderSource,
  type PaymentStatus,
  type PaymentType,
  type ScheduleConfirmer,
  type StatusRequestDecision,
} from '@dropv-ops/shared';

export interface ILegalAcceptance {
  accepted: boolean;
  signatureDataUrl?: string;
  signedAt?: Date;
  signedByName?: string;
  ip?: string;
  userAgent?: string;
}

export interface ISurveyData {
  completed: boolean;
  score?: number;
  formUrl?: string;
  externalId?: string;
  completedAt?: Date;
  responses?: Record<string, unknown>;
}

export interface IDeliveryAddress {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  zip?: string;
  country?: string;
}

/** A delivery window offered to (or chosen by) the customer */
export interface IDeliverySlot {
  startAt: Date;
  endAt: Date;
}

export interface IDeliveryEvent {
  status: DeliveryStatus;
  at: Date;
  note?: string;
  byUserId?: mongoose.Types.ObjectId | null;
}

/** QA failure / failed delivery that moved the job backwards */
export interface ISendBackEvent {
  fromStatus: JobStatus;
  toStatus: JobStatus;
  reason: string;
  at: Date;
  byUserId?: mongoose.Types.ObjectId | null;
}

export interface IJobOrderItem {
  kind: 'product' | 'accessory' | 'civil_work' | 'custom_color';
  slug: string;
  name: string;
  qty: number;
  listPrice: number;
  unitPrice: number;
  customColorPrice: number;
  lineTotal: number;
  accessType?: 'oneWay' | 'twoWay';
  boxTypeCode?: string;
  boxColorRal?: string;
  doorColorRal?: string;
  paintType?: string;
  customColor?: boolean;
  /** How the box is mounted: floor_standing / wall_mounted / wall_insert / ground_insert. */
  installationType?: ProductInstallationType;
}

export interface IJob extends Document {
  _id: mongoose.Types.ObjectId;
  jobNumber: string;
  leadId?: mongoose.Types.ObjectId | null;
  customerId: mongoose.Types.ObjectId;
  status: JobStatus;
  source: OrderSource;
  boxTypeCode: string;
  boxColorRal: string;
  doorColorRal: string;
  paintType: string;
  amount: number;
  paymentType: PaymentType;
  paymentStatus: PaymentStatus;
  stripeCheckoutSessionId?: string;
  stripePaymentIntentId?: string;
  stripePaymentLinkUrl?: string;
  stripePaymentLinkSentAt?: Date;
  invoiceNumber?: string;
  invoiceSentAt?: Date;
  depositAmount?: number;
  orderItems?: IJobOrderItem[];
  orderSubtotal?: number;
  shipmentFee?: number;
  /** US sales tax rate in percent (e.g. 8.875) */
  taxRate?: number;
  taxAmount?: number;
  /** subtotal − discount + shipment + tax */
  orderTotal?: number;
  stripeAmount?: number;
  promoCode?: string;
  promoDiscount?: number;
  currency?: string;
  expectedDeliveryAt?: Date;
  deliveryAddress?: IDeliveryAddress;
  /** IANA timezone used for customer-facing times */
  timezone?: string;
  proposedSlots?: IDeliverySlot[];
  slotsProposedAt?: Date;
  /** Customer asked for a different time (free text) */
  slotChangeRequest?: string;
  scheduleConfirmedBy?: ScheduleConfirmer;
  scheduleConfirmedAt?: Date;
  deliveryStatus: DeliveryStatus;
  deliveryHistory: IDeliveryEvent[];
  carrier?: string;
  trackingNumber?: string;
  deliveredAt?: Date;
  sendBackHistory: ISendBackEvent[];
  signatureRequestedAt?: Date;
  signatureReminderSentAt?: Date;
  completedAt?: Date;
  engineerId?: mongoose.Types.ObjectId | null;
  labourIds: mongoose.Types.ObjectId[];
  deviceSerial?: string;
  inventorySerial?: string;
  reservedUnitBarcode?: string;
  inventoryStockKey?: string;
  inventoryProductTypeId?: string;
  /** Ops product (Products section) slug */
  productSlug?: string;
  inventoryColorName?: string;
  inventoryColorCode?: string;
  deviceBackendBoxId?: string;
  deviceBackendAddressId?: string;
  provisionedAt?: Date;
  stageDeadlines: Partial<Record<JobStatus, Date>>;
  arrivalCheckedInAt?: Date;
  customerSignatureDataUrl?: string;
  legalAcceptance?: ILegalAcceptance;
  survey?: ISurveyData;
  /** Who worked each box-prep / delivery stage (engineerId = current stage assignee) */
  mechanicalAssigneeId?: mongoose.Types.ObjectId | null;
  hardwareAssigneeId?: mongoose.Types.ObjectId | null;
  softwareAssigneeId?: mongoose.Types.ObjectId | null;
  driverId?: mongoose.Types.ObjectId | null;
  salesOwnerId?: mongoose.Types.ObjectId | null;
  createdBy?: mongoose.Types.ObjectId | null;
  /** Users this job was assigned to or passed through. Never removed on reassign. */
  participantIds: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const JobSchema = new Schema<IJob>(
  {
    jobNumber: { type: String, required: true, unique: true },
    leadId: { type: Schema.Types.ObjectId, ref: 'Lead', default: null },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    status: { type: String, enum: [...JOB_STATUSES], default: 'order_received' },
    source: { type: String, enum: ['website', 'manual'], default: 'manual' },
    boxTypeCode: { type: String, required: true },
    boxColorRal: { type: String, required: true },
    doorColorRal: { type: String, required: true },
    paintType: { type: String, trim: true, default: 'matt' },
    amount: { type: Number, required: true },
    paymentType: { type: String, enum: ['deposit', 'full'], required: true },
    paymentStatus: {
      type: String,
      enum: ['pending', 'partial', 'paid', 'refunded'],
      default: 'pending',
    },
    stripeCheckoutSessionId: { type: String },
    stripePaymentIntentId: { type: String },
    stripePaymentLinkUrl: { type: String },
    stripePaymentLinkSentAt: { type: Date },
    invoiceNumber: { type: String, trim: true },
    invoiceSentAt: { type: Date },
    depositAmount: { type: Number },
    orderItems: {
      type: [
        {
          kind: { type: String, enum: ['product', 'accessory', 'civil_work', 'custom_color'], required: true },
          slug: { type: String, required: true, trim: true },
          name: { type: String, required: true, trim: true },
          qty: { type: Number, required: true, min: 1 },
          listPrice: { type: Number, required: true, min: 0 },
          unitPrice: { type: Number, required: true, min: 0 },
          customColorPrice: { type: Number, default: 0, min: 0 },
          lineTotal: { type: Number, required: true, min: 0 },
          accessType: { type: String, enum: ['oneWay', 'twoWay'] },
          boxTypeCode: { type: String },
          boxColorRal: { type: String },
          doorColorRal: { type: String },
          paintType: { type: String, trim: true },
          customColor: { type: Boolean },
          installationType: { type: String, enum: PRODUCT_INSTALLATION_TYPES },
          _id: false,
        },
      ],
      default: undefined,
    },
    orderSubtotal: { type: Number },
    shipmentFee: { type: Number, min: 0 },
    taxRate: { type: Number, min: 0, default: 0 },
    taxAmount: { type: Number, min: 0, default: 0 },
    orderTotal: { type: Number, min: 0 },
    stripeAmount: { type: Number },
    promoCode: { type: String, trim: true, uppercase: true },
    promoDiscount: { type: Number, min: 0 },
    currency: { type: String, trim: true },
    expectedDeliveryAt: { type: Date },
    deliveryAddress: {
      line1: { type: String, trim: true },
      line2: { type: String, trim: true },
      city: { type: String, trim: true },
      state: { type: String, trim: true, uppercase: true },
      zip: { type: String, trim: true },
      country: { type: String, trim: true, default: 'US' },
    },
    timezone: { type: String, trim: true },
    proposedSlots: {
      type: [{ startAt: { type: Date, required: true }, endAt: { type: Date, required: true }, _id: false }],
      default: [],
    },
    slotsProposedAt: { type: Date },
    slotChangeRequest: { type: String, trim: true },
    scheduleConfirmedBy: { type: String, enum: ['customer', 'staff'] },
    scheduleConfirmedAt: { type: Date },
    deliveryStatus: { type: String, enum: [...DELIVERY_STATUSES], default: 'pending' },
    deliveryHistory: {
      type: [
        {
          status: { type: String, enum: [...DELIVERY_STATUSES], required: true },
          at: { type: Date, required: true },
          note: { type: String },
          byUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
          _id: false,
        },
      ],
      default: [],
    },
    carrier: { type: String, trim: true },
    trackingNumber: { type: String, trim: true },
    deliveredAt: { type: Date },
    sendBackHistory: {
      type: [
        {
          fromStatus: { type: String, required: true },
          toStatus: { type: String, required: true },
          reason: { type: String, required: true },
          at: { type: Date, required: true },
          byUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
          _id: false,
        },
      ],
      default: [],
    },
    signatureRequestedAt: { type: Date },
    signatureReminderSentAt: { type: Date },
    completedAt: { type: Date },
    engineerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    labourIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    deviceSerial: { type: String },
    inventorySerial: { type: String },
    reservedUnitBarcode: { type: String },
    inventoryStockKey: { type: String },
    inventoryProductTypeId: { type: String },
    productSlug: { type: String, trim: true },
    inventoryColorName: { type: String },
    inventoryColorCode: { type: String },
    deviceBackendBoxId: { type: String },
    deviceBackendAddressId: { type: String },
    provisionedAt: { type: Date },
    stageDeadlines: { type: Schema.Types.Mixed, default: {} },
    arrivalCheckedInAt: { type: Date },
    customerSignatureDataUrl: { type: String },
    legalAcceptance: {
      accepted: { type: Boolean, default: false },
      signatureDataUrl: String,
      signedAt: Date,
      signedByName: String,
      ip: String,
      userAgent: String,
    },
    survey: {
      completed: { type: Boolean, default: false },
      score: Number,
      formUrl: String,
      externalId: String,
      completedAt: Date,
      responses: Schema.Types.Mixed,
    },
    mechanicalAssigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    hardwareAssigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    softwareAssigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    driverId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    salesOwnerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    participantIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

function toUserObjectId(value: unknown): mongoose.Types.ObjectId | null {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) return value;
  const raw =
    typeof value === 'object' && value !== null && '_id' in value
      ? String((value as { _id: unknown })._id)
      : String(value);
  if (!mongoose.isValidObjectId(raw)) return null;
  return new mongoose.Types.ObjectId(raw);
}

/** Current + historical people on a job (assignees are merged into participantIds). */
export function collectJobParticipantIds(job: {
  participantIds?: unknown[];
  engineerId?: unknown;
  labourIds?: unknown[];
  salesOwnerId?: unknown;
  createdBy?: unknown;
  mechanicalAssigneeId?: unknown;
  hardwareAssigneeId?: unknown;
  softwareAssigneeId?: unknown;
  driverId?: unknown;
}): mongoose.Types.ObjectId[] {
  const seen = new Set<string>();
  const ids: mongoose.Types.ObjectId[] = [];
  const add = (value: unknown) => {
    const id = toUserObjectId(value);
    if (!id) return;
    const key = id.toString();
    if (seen.has(key)) return;
    seen.add(key);
    ids.push(id);
  };
  for (const existing of job.participantIds || []) add(existing);
  add(job.engineerId);
  add(job.salesOwnerId);
  add(job.createdBy);
  add(job.mechanicalAssigneeId);
  add(job.hardwareAssigneeId);
  add(job.softwareAssigneeId);
  add(job.driverId);
  for (const labourId of job.labourIds || []) add(labourId);
  return ids;
}

export function addJobParticipants(
  job: IJob,
  ...ids: Array<string | mongoose.Types.ObjectId | null | undefined>
) {
  job.participantIds = collectJobParticipantIds({
    participantIds: [...(job.participantIds || []), ...ids.filter(Boolean)],
    engineerId: job.engineerId,
    labourIds: job.labourIds,
    salesOwnerId: job.salesOwnerId,
    createdBy: job.createdBy,
    mechanicalAssigneeId: job.mechanicalAssigneeId,
    hardwareAssigneeId: job.hardwareAssigneeId,
    softwareAssigneeId: job.softwareAssigneeId,
    driverId: job.driverId,
  });
}

JobSchema.pre('save', function mergeParticipants() {
  this.participantIds = collectJobParticipantIds(this);
});

JobSchema.index({ status: 1, engineerId: 1 });
JobSchema.index({ deliveryStatus: 1 });
JobSchema.index({ salesOwnerId: 1 });
JobSchema.index({ participantIds: 1, status: 1 });
JobSchema.index({ stripeCheckoutSessionId: 1 }, { sparse: true });


export const Job = mongoose.model<IJob>('Job', JobSchema);

export interface IStatusChangeRequest extends Document {
  _id: mongoose.Types.ObjectId;
  jobId: mongoose.Types.ObjectId;
  fromStatus: JobStatus;
  toStatus: JobStatus;
  engineerId?: mongoose.Types.ObjectId | null;
  previousEngineerId?: mongoose.Types.ObjectId | null;
  requestedBy: mongoose.Types.ObjectId;
  decision: StatusRequestDecision;
  decidedBy?: mongoose.Types.ObjectId | null;
  decisionNote?: string;
  decidedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const StatusChangeRequestSchema = new Schema<IStatusChangeRequest>(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true },
    fromStatus: { type: String, required: true },
    toStatus: { type: String, required: true },
    engineerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    previousEngineerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    decision: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decisionNote: { type: String },
    decidedAt: { type: Date },
  },
  { timestamps: true }
);

StatusChangeRequestSchema.index({ decision: 1, createdAt: -1 });
StatusChangeRequestSchema.index({ jobId: 1, decision: 1 });

export const StatusChangeRequest = mongoose.model<IStatusChangeRequest>(
  'StatusChangeRequest',
  StatusChangeRequestSchema
);

export interface ISchedule extends Document {
  _id: mongoose.Types.ObjectId;
  jobId: mongoose.Types.ObjectId;
  startAt: Date;
  endAt: Date;
  lat?: number;
  lng?: number;
  notes?: string;
  /** Delivery driver for this visit */
  driverId?: mongoose.Types.ObjectId | null;
  confirmedBy?: ScheduleConfirmer;
  createdBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ScheduleSchema = new Schema<ISchedule>(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true, unique: true },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    lat: { type: Number },
    lng: { type: Number },
    notes: { type: String },
    driverId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    confirmedBy: { type: String, enum: ['customer', 'staff'] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

ScheduleSchema.index({ startAt: 1, endAt: 1 });

export const Schedule = mongoose.model<ISchedule>('Schedule', ScheduleSchema);

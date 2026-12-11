import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { canAdvance, formatUsd, type JobStatus } from '@dropv-ops/shared';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { AdminTabs } from '../components/admin/AdminTabs';
import { AdminModal } from '../components/admin/AdminModal';
import { StageReviewModal } from '../components/jobs/detail/StageReviewModal';
import { SkeletonRows } from '../components/admin/EmptyState';
import { toast } from '../components/Toast';
import { JobChecklistPanel } from '../components/jobs/detail/JobChecklistPanel';
import { JobCommentsPanel } from '../components/jobs/detail/JobCommentsPanel';
import { JobDetailHeader } from '../components/jobs/detail/JobDetailHeader';
import { JobFilesPanel } from '../components/jobs/detail/JobFilesPanel';
import { JobOverviewPanel } from '../components/jobs/detail/JobOverviewPanel';
import type { Readiness } from '../components/jobs/detail/NextStepPanel';
import { DeliveryPanel } from '../components/jobs/detail/DeliveryPanel';
import { EmailLogPanel } from '../components/jobs/detail/EmailLogPanel';
import { PhotoUploadModal } from '../components/jobs/detail/PhotoUploadModal';
import { jobCapabilities } from '../components/jobs/jobCapabilities';
import { customerMapsUrl, statusLabel } from '../components/jobs/types';

type Tab = 'overview' | 'checklist' | 'delivery' | 'files' | 'comments' | 'emails';
type PopupTab = 'checklist' | 'delivery' | 'files';
const POPUP_TITLES: Record<PopupTab, string> = { checklist: 'Box prep checklist', delivery: 'Delivery', files: 'Files' };

const BOX_PREP: string[] = ['box_mechanical', 'box_hardware', 'box_software'];
const DELIVERY_STAGES: string[] = ['box_ready', 'delivery_scheduled', 'out_for_delivery', 'delivered'];

export function JobDetailPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const caps = useMemo(() => jobCapabilities(user), [user]);
  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [assignees, setAssignees] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [uploads, setUploads] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  // Empty = auto-assign the least-loaded person for the next stage
  const [assigneeId, setAssigneeId] = useState('');
  const [requestBusy, setRequestBusy] = useState(false);
  const [comment, setComment] = useState('');
  const [paymentLinkBusy, setPaymentLinkBusy] = useState(false);
  const [photoUploadKind, setPhotoUploadKind] = useState<string | null>(null);
  const [photoUploadBusy, setPhotoUploadBusy] = useState(false);
  const [tabChosen, setTabChosen] = useState(false);
  /** Stage work (checklist / delivery / files) shown as a pop-up instead of switching tabs */
  const [popup, setPopup] = useState<PopupTab | null>(null);
  /** Completed / current stage whose filled-in details are shown read-only */
  const [reviewStage, setReviewStage] = useState<string | null>(null);

  async function load(opts?: { soft?: boolean }) {
    if (!opts?.soft) setLoading(true);
    try {
      const res = await api<{ data: any }>(`/jobs/${id}`);
      setData(res.data);
      const leadId = res.data.job?.leadId?._id || res.data.job?.leadId || null;
      const [c, u, jobAuditRes, leadAuditRes, r] = await Promise.all([
        caps.canViewComments
          ? api<{ data: any[] }>(`/comments/job/${id}`).catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] as any[] }),
        caps.canViewFiles
          ? api<{ data: any[] }>(`/uploads?jobId=${id}`).catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] as any[] }),
        caps.canViewAudit
          ? api<{ data: { items: any[] } }>(`/audit?resource=jobs&resourceId=${id}&limit=100`).catch(() => ({
              data: { items: [] },
            }))
          : Promise.resolve({ data: { items: [] as any[] } }),
        caps.canViewAudit && leadId
          ? api<{ data: { items: any[] } }>(`/audit?resource=leads&resourceId=${leadId}&limit=100`).catch(
              () => ({ data: { items: [] } })
            )
          : Promise.resolve({ data: { items: [] as any[] } }),
        api<{ data: Readiness }>(`/jobs/${id}/readiness`).catch(() => ({ data: null })),
      ]);
      setComments(c.data);
      setUploads(u.data);
      setAudit(
        [...(leadAuditRes.data.items || []), ...(jobAuditRes.data.items || [])]
          .filter((item, index, arr) => arr.findIndex((x) => x._id === item._id) === index)
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      );
      setReadiness(r.data);
      const role = r.data?.requiredAssigneeRole;
      if (role && can(user, 'users:read', 'users:manage', 'jobs:assign', 'jobs:update', 'jobs:update_own')) {
        const us = await api<{ data: any[] }>(`/users/assignees?role=${encodeURIComponent(role)}`).catch(() => ({
          data: [],
        }));
        setAssignees(us.data);
      } else {
        setAssignees([]);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setTabChosen(false);
    setPopup(null);
    setReviewStage(null);
    load().catch((e) => toast.error(e.message || 'Failed to load order'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Land box-prep people on their checklist and delivery staff on the delivery tab
  useEffect(() => {
    if (!data?.job || tabChosen) return;
    const s = data.job.status;
    if (BOX_PREP.includes(s) && caps.canViewChecklist && !caps.salesHandoffOnly) setTab('checklist');
    else if (DELIVERY_STAGES.includes(s) && caps.canViewDelivery && !caps.salesHandoffOnly) setTab('delivery');
    setTabChosen(true);
  }, [data?.job, tabChosen, caps]);

  // Stripe webhooks often can't reach localhost — sync the Checkout Session on return
  useEffect(() => {
    if (!id || !data?.job) return;
    const job = data.job;
    if ((job.paymentStatus || 'pending') === 'paid' || !caps.canMarkPaid) return;
    const paymentQ = searchParams.get('payment');
    const sessionId = searchParams.get('session_id') || undefined;
    if (!(paymentQ === 'success' || job.stripeCheckoutSessionId)) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api<{ data: { updated: boolean } }>(`/jobs/${id}/sync-stripe-payment`, {
          method: 'POST',
          json: sessionId ? { sessionId } : {},
        });
        if (!cancelled && res.data.updated) {
          toast.success('Stripe payment confirmed — order marked paid');
          await load({ soft: true });
        }
      } catch (err: any) {
        if (!cancelled && paymentQ === 'success') toast.error(err.message || 'Could not confirm Stripe payment');
      } finally {
        if (paymentQ || sessionId) {
          const next = new URLSearchParams(searchParams);
          next.delete('payment');
          next.delete('session_id');
          setSearchParams(next, { replace: true });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, data?.job?._id, data?.job?.paymentStatus, data?.job?.stripeCheckoutSessionId, caps.canMarkPaid]);

  if (!data && loading) {
    return (
      <div className="jobs-page admin-page">
        <div className="adm-card">
          <SkeletonRows rows={6} cols={3} />
        </div>
      </div>
    );
  }
  if (!data) return <p className="muted">Loading…</p>;

  const job = data.job;
  const customer = job.customerId;
  const roles = (user?.roles || []) as string[];
  const isAdmin = roles.includes('admin');
  const canAdvanceNext = Boolean(
    readiness?.nextStatus &&
      canAdvance(roles, job.status as JobStatus, readiness.nextStatus as JobStatus, {
        userId: user?.id || '',
        assigneeId: job.engineerId?._id || job.engineerId || null,
      })
  );

  async function advanceTo(toStatus: string) {
    setRequestBusy(true);
    try {
      await api(`/jobs/${id}/advance`, {
        method: 'POST',
        json: { toStatus, engineerId: assigneeId || null },
      });
      toast.success(`Moved to ${statusLabel(toStatus)}`);
      setAssigneeId('');
      await load();
      // Stay on the current tab; show the new stage's work in a pop-up
      if (BOX_PREP.includes(toStatus)) setPopup('checklist');
      else if (DELIVERY_STAGES.includes(toStatus)) setPopup('delivery');
    } catch (err: any) {
      toast.error(err.message || 'Could not move the order forward');
    } finally {
      setRequestBusy(false);
    }
  }

  async function sendBack(toStatus: string, reason: string) {
    try {
      await api(`/jobs/${id}/send-back`, { method: 'POST', json: { toStatus, reason } });
      toast.success(`Sent back to ${statusLabel(toStatus)}`);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not send back');
      throw err;
    }
  }

  async function markPaid() {
    try {
      await api(`/jobs/${id}`, { method: 'PATCH', json: { paymentStatus: 'paid' } });
      toast.success('Payment recorded');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Payment update failed');
    }
  }

  async function sendPaymentLink() {
    setPaymentLinkBusy(true);
    try {
      const res = await api<{ data: { url: string; emailed: boolean; to?: string; amount?: number } }>(
        `/jobs/${id}/send-payment-link`,
        { method: 'POST', json: {} }
      );
      const amountNote = res.data.amount != null ? ` for ${formatUsd(Number(res.data.amount))}` : '';
      if (res.data.emailed) {
        toast.success(`Payment link${amountNote} emailed to ${res.data.to || 'customer'}`);
      } else {
        toast.success(`Payment link${amountNote} created — use Copy link if the email was not sent`);
        if (res.data.url && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(res.data.url).catch(() => undefined);
        }
      }
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not send payment link');
    } finally {
      setPaymentLinkBusy(false);
    }
  }

  async function saveSerials(boxSerial: string, tabletSerial: string) {
    try {
      await api(`/jobs/${id}`, { method: 'PATCH', json: { deviceSerial: boxSerial, inventorySerial: tabletSerial } });
      toast.success('Serial numbers saved');
      await load({ soft: true });
    } catch (err: any) {
      toast.error(err.message || 'Could not save serials');
    }
  }

  async function provision() {
    try {
      await api(`/jobs/${id}/provision`, { method: 'POST', json: {} });
      toast.success('Device registered');
      await load({ soft: true });
    } catch (err: any) {
      toast.error(err.message || 'Device registration failed');
    }
  }

  async function toggleChecklist(checklist: any, label: string, done: boolean) {
    try {
      const items = checklist.items.map((i: any) =>
        i.label === label ? { label: i.label, done } : { label: i.label, done: !!i.done }
      );
      await api(`/checklists/${checklist._id}/items`, { method: 'PATCH', json: { items } });
      await load({ soft: true });
    } catch (err: any) {
      toast.error(err.message || 'Could not update checklist');
    }
  }

  async function uploadFile(file: File, kind: string) {
    if (file.size > 100 * 1024 * 1024) throw new Error(`${file.name}: exceeds the 100 MB limit`);
    if (file.size <= 0) throw new Error(`${file.name}: file is empty`);
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('kind', kind);
    if (id) form.append('jobId', id);
    const t = localStorage.getItem('dropv_ops_token');
    const res = await fetch('/api/v1/uploads', {
      method: 'POST',
      headers: t ? { Authorization: `Bearer ${t}` } : {},
      body: form,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message || `Upload failed (${res.status})`);
  }

  async function uploadFiles(files: File[], kind: string) {
    const list = (files || []).filter(Boolean);
    if (!list.length) {
      toast.error('No file selected');
      return;
    }
    let done = 0;
    try {
      for (const file of list) {
        await uploadFile(file, kind);
        done += 1;
      }
      toast.success(done === 1 ? 'File uploaded' : `${done} files uploaded`);
      await load({ soft: true });
    } catch (err: any) {
      toast.error(
        done > 0 ? `${err.message || 'Upload failed'} (${done}/${list.length} saved)` : err.message || 'Upload failed'
      );
      await load({ soft: true });
      throw err;
    }
  }

  async function postComment(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/comments/job/${id}`, { method: 'POST', json: { body: comment } });
      setComment('');
      toast.success('Comment posted');
      await load({ soft: true });
    } catch (err: any) {
      toast.error(err.message || 'Could not post comment');
    }
  }

  const alertTabs = new Set((readiness?.requirements || []).filter((r) => !r.met).map((r) => r.tab));
  const allTabs: { id: Tab; label: string; count?: number; alert?: boolean; visible: boolean }[] = [
    { id: 'overview', label: 'Overview', visible: caps.canViewOverview },
    {
      id: 'checklist',
      label: 'Box prep',
      alert: alertTabs.has('checklist'),
      visible: caps.canViewChecklist,
    },
    {
      id: 'delivery',
      label: 'Delivery',
      alert: alertTabs.has('delivery') || Boolean(job.slotChangeRequest),
      visible: caps.canViewDelivery,
    },
    { id: 'files', label: 'Files', count: uploads.length, alert: alertTabs.has('files'), visible: caps.canViewFiles },
    { id: 'comments', label: 'Comments', count: comments.length, visible: caps.canViewComments },
    { id: 'emails', label: 'Emails', visible: caps.canViewEmails },
  ];
  const visibleTabs = allTabs.filter((t) => t.visible);
  const activeTab = visibleTabs.some((t) => t.id === tab) ? tab : (visibleTabs[0]?.id ?? 'overview');
  const reload = () => load({ soft: true });

  function renderPanel(which: PopupTab) {
    if (which === 'checklist') {
      return (
          <JobChecklistPanel
            job={job}
            checklists={data.checklists || []}
            uploads={uploads}
            userId={user?.id || ''}
            roles={roles}
            canEdit={caps.canEditChecklist}
            canUpload={caps.canUpload}
            canPatchJob={caps.canPatchJob}
            canProvision={caps.canProvision}
            onToggle={toggleChecklist}
            onRequestPhotoUpload={(kind) => setPhotoUploadKind(kind)}
            onSaveSerials={saveSerials}
            onProvision={provision}
          />
      );
    }
    if (which === 'delivery') {
      return <DeliveryPanel job={job} schedule={data.schedule} caps={caps} onChanged={reload} />;
    }
    return <JobFilesPanel uploads={uploads} onUpload={uploadFiles} canUpload={caps.canUpload} />;
  }

  // Only show the pop-up when this user can see that panel, and not if it's already the open tab
  const popupOpen =
    popup !== null && popup !== activeTab && visibleTabs.some((t) => t.id === popup);

  return (
    <div className="jobs-page admin-page jd-page">
      <JobDetailHeader
        jobNumber={job.jobNumber}
        customerName={customer?.name}
        state={job.deliveryAddress?.state || customer?.state}
        city={job.deliveryAddress?.city || customer?.city}
        mapsUrl={customerMapsUrl(customer)}
        status={job.status}
        paymentStatus={job.paymentStatus}
        engineerName={job.engineerId?.name}
        loading={loading}
        onRefresh={() => load().catch((e) => toast.error(e.message || 'Failed to refresh'))}
      />

      <AdminTabs
        value={activeTab}
        onChange={(t) => setTab(t as Tab)}
        tabs={visibleTabs.map(({ id, label, count, alert }) => ({ id, label, count, alert }))}
      />

      <div className="adm-tab-panel" role="tabpanel">
        {activeTab === 'overview' && (
          <JobOverviewPanel
            job={job}
            customer={customer}
            audit={audit}
            assignees={assignees}
            readiness={readiness}
            isAdmin={isAdmin}
            assigneeId={assigneeId}
            requestBusy={requestBusy}
            canAdvanceNext={canAdvanceNext}
            caps={caps}
            uploads={uploads}
            onAssigneeId={setAssigneeId}
            onAdvance={advanceTo}
            onSendBack={sendBack}
            onNavigateTab={(t) => {
              if (!visibleTabs.some((vt) => vt.id === t)) return;
              if (t === 'checklist' || t === 'delivery' || t === 'files') setPopup(t);
              else setTab(t as Tab);
            }}
            onMarkPaid={markPaid}
            onStageClick={setReviewStage}
            onOpenPhotoUpload={(kind) => setPhotoUploadKind(kind)}
            onSendPaymentLink={sendPaymentLink}
            paymentLinkBusy={paymentLinkBusy}
          />
        )}
        {activeTab === 'checklist' && renderPanel('checklist')}
        {activeTab === 'delivery' && renderPanel('delivery')}
        {activeTab === 'files' && renderPanel('files')}
        {activeTab === 'comments' && (
          <JobCommentsPanel
            comments={comments}
            comment={comment}
            onCommentChange={setComment}
            onSubmit={postComment}
            canComment={caps.canComment}
          />
        )}
        {activeTab === 'emails' && <EmailLogPanel jobId={id!} canResend={caps.canAdvance} />}
      </div>

      <StageReviewModal
        stage={reviewStage}
        job={job}
        customer={customer}
        checklists={data.checklists || []}
        uploads={uploads}
        schedule={data.schedule}
        audit={audit}
        onClose={() => setReviewStage(null)}
      />

      <AdminModal
        open={popupOpen}
        title={popup ? POPUP_TITLES[popup] : ''}
        description={`${job.jobNumber} · ${statusLabel(job.status)}`}
        onClose={() => setPopup(null)}
        size="xl"
      >
        {popupOpen && popup ? renderPanel(popup) : null}
      </AdminModal>

      <PhotoUploadModal
        open={Boolean(photoUploadKind)}
        kind={photoUploadKind}
        busy={photoUploadBusy}
        onClose={() => setPhotoUploadKind(null)}
        onUpload={async (files, kind) => {
          setPhotoUploadBusy(true);
          try {
            await uploadFiles(files, kind);
            setPhotoUploadKind(null);
          } finally {
            setPhotoUploadBusy(false);
          }
        }}
      />
    </div>
  );
}

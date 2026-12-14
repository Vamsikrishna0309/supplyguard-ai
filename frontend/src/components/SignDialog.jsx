import { useForm } from 'react-hook-form'
import { Loader2, PenLine, ShieldCheck } from 'lucide-react'
import { api, session } from '../api'
import { useApiMutation, ROLE_LABEL } from '../lib/query'
import { toast } from '../lib/store'
import { fmt } from '../lib/format'
import { ErrorState, Modal } from './ui'

/** Electronic-signature dialog for approving / rejecting a recommendation. Calls the existing decision endpoint. */
export default function SignDialog({ rec, decision, onClose, onDone }) {
  const u = session.get()?.user
  const { register, handleSubmit, formState: { errors } } = useForm({ defaultValues: { comment: '', password: '' } })
  const m = useApiMutation(
    ({ comment, password }) => api(`/api/recommendations/${rec.id}/decision`, { method: 'POST', body: { decision, comment, password } }),
    {
      invalidate: ['/api/recommendations', '/api/dashboard', '/api/audit', '/api/skus'],
      onSuccess: (r) => {
        toast({ tone: 'success', title: `Recommendation ${r.status}`, body: `${r.title} · signed by ${r.decided_by}` })
        onDone?.(r)
      },
    },
  )
  const approve = decision === 'approve'
  return (
    <Modal open={!!rec} onClose={onClose} label="Electronic signature" className="max-w-lg">
      {rec && (
        <form onSubmit={handleSubmit((v) => m.mutate(v))} className="space-y-4">
          <div className="flex items-center gap-3">
            <span className={`grid h-10 w-10 place-items-center rounded-xl border ${approve ? 'border-accent/40 bg-accent/10 text-accent' : 'border-crit/40 bg-crit/10 text-crit'}`}><PenLine size={18} /></span>
            <div>
              <h3 className="text-base font-semibold">Electronic signature · {approve ? 'Approve' : 'Reject'}</h3>
              <div className="text-xs text-fg-3">Recommendation #{rec.id} · <span className="font-mono">{rec.sku_code}</span></div>
            </div>
          </div>
          <div className="rounded-xl border border-line-soft bg-ink-950/50 p-3">
            <div className="text-sm text-fg">{rec.title}</div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
              <div><div className="text-fg-3">Est. cost</div><div className="tnum text-fg">{fmt.usdFull(rec.est_cost)}</div></div>
              <div><div className="text-fg-3">Projected avoided loss</div><div className="tnum text-low">{fmt.usdFull(rec.est_avoided_loss)}</div></div>
              <div><div className="text-fg-3">Net benefit</div><div className="tnum text-fg">{fmt.usdFull(rec.net_benefit)}</div></div>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-xl border border-cyan/20 bg-cyan/[0.05] p-3 text-xs leading-relaxed text-fg-2">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-cyan" />
            <span>Signing as <b className="text-fg">{u?.full_name}</b> ({ROLE_LABEL[u?.role]}). Meaning of signature: <b className="text-fg">{approve ? 'Approved for execution' : 'Rejected'}</b>.
              Recorded with timestamp in the hash-chained audit trail. Approval is a decision record; no ERP transaction is executed.</span>
          </div>
          <label className="block">
            <span className="text-xs text-fg-2">{approve ? 'Comment (optional)' : 'Reason for rejection (required)'}</span>
            <textarea rows={2} className="input mt-1.5 w-full" {...register('comment', approve ? {} : { validate: (v) => v.trim().length >= 5 || 'Give a reason of at least 5 characters' })} />
            {errors.comment && <span className="mt-1 block text-xs text-crit">{errors.comment.message}</span>}
          </label>
          <label className="block">
            <span className="text-xs text-fg-2">Re-enter your password to sign</span>
            <input type="password" autoComplete="current-password" autoFocus className="input mt-1.5 w-full" {...register('password', { required: 'Password is required to sign' })} />
            {errors.password && <span className="mt-1 block text-xs text-crit">{errors.password.message}</span>}
          </label>
          {m.error && <ErrorState error={m.error} compact />}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
            <button className={approve ? 'btn-primary' : 'btn-danger'} disabled={m.isPending}>
              {m.isPending && <Loader2 size={15} className="animate-spin" />}Sign & {approve ? 'approve' : 'reject'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}

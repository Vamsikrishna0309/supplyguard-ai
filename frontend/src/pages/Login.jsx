import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { AnimatePresence, motion } from 'motion/react'
import { Eye, EyeOff, Loader2, ArrowRight, FlaskConical, ShieldCheck, Lock, User, CheckCircle2 } from 'lucide-react'
import { api, session } from '../api'
import { queryClient } from '../lib/query'
import { Wordmark } from '../components/Logo'
import LoginBackdrop from '../components/LoginBackdrop'
import { ErrorState } from '../components/ui'

const DEMO = [
  ['planner', 'planner123', 'Supply planner', 'Generates & approves supply actions'],
  ['qa', 'qa123', 'QA lead', 'Approves quarantine prioritisation'],
  ['admin', 'admin123', 'Director', 'High-value approvals, model retraining'],
  ['exec', 'exec123', 'Executive', 'Read-only dashboards & reports'],
]

export default function Login() {
  const [params] = useSearchParams()
  const loc = useLocation()
  const nav = useNavigate()
  const [show, setShow] = useState(false)
  const [err, setErr] = useState(null)
  const [done, setDone] = useState(null)
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm({ defaultValues: { username: 'planner', password: 'planner123' } })

  const onSubmit = async ({ username, password }) => {
    setErr(null)
    try {
      const r = await api('/api/auth/login', { method: 'POST', body: { username: username.trim(), password } })
      session.set({ token: r.access_token, user: r.user })
      queryClient.clear()
      setDone(r.user)
      setTimeout(() => nav(loc.state?.from && loc.state.from !== '/login' ? loc.state.from : '/', { replace: true }), 650)
    } catch (e) { setErr(e) }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-ink-950">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_500px_at_70%_45%,rgba(20,217,177,0.10),transparent_65%)]" />
      <LoginBackdrop />
      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1400px] flex-col px-6 py-6 sm:px-10">
        <header className="flex items-center justify-between">
          <Wordmark />
          <span className="chip border-accent/40 bg-accent/[0.06] text-accent"><FlaskConical size={12} />Demonstration environment · synthetic data</span>
        </header>

        <div className="flex flex-1 items-center py-10">
          <div className="grid w-full items-center gap-10 lg:grid-cols-[minmax(0,460px)_1fr]">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
              <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">
                Anticipate disruption.<br /><span className="bg-gradient-to-r from-accent via-accent-2 to-cyan bg-clip-text text-transparent">Protect supply.</span>
              </h1>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-fg-2">
                Calibrated stock-out predictions, an inventory digital twin and human-approved mitigation for an outsourced generics portfolio.
              </p>

              <div className="glass mt-8 rounded-3xl p-6 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.85)] sm:p-7">
                <AnimatePresence mode="wait">
                  {done ? (
                    <motion.div key="ok" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center py-8 text-center" role="status">
                      <span className="grid h-14 w-14 place-items-center rounded-2xl border border-accent/40 bg-accent/10 text-accent"><CheckCircle2 size={26} /></span>
                      <div className="mt-4 text-lg font-semibold">Welcome, {done.full_name}</div>
                      <div className="mt-1 text-sm text-fg-3">Opening the command center…</div>
                    </motion.div>
                  ) : (
                    <motion.form key="form" exit={{ opacity: 0, y: -8 }} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
                      <div>
                        <div className="text-lg font-semibold">Sign in</div>
                        <div className="text-xs text-fg-3">Role-based access · sessions expire after 8 hours</div>
                      </div>
                      {params.get('expired') && !err && (
                        <div className="rounded-xl border border-med/30 bg-med/10 px-3 py-2 text-xs text-med" role="status">Your session expired. Please sign in again.</div>
                      )}
                      <label className="block">
                        <span className="text-xs text-fg-2">Username</span>
                        <div className="relative mt-1.5">
                          <User size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
                          <input className="input w-full pl-9" autoComplete="username" aria-invalid={!!errors.username}
                            {...register('username', { required: 'Enter your username', maxLength: { value: 50, message: 'Too long' } })} />
                        </div>
                        {errors.username && <span className="mt-1 block text-xs text-crit">{errors.username.message}</span>}
                      </label>
                      <label className="block">
                        <span className="text-xs text-fg-2">Password</span>
                        <div className="relative mt-1.5">
                          <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
                          <input type={show ? 'text' : 'password'} className="input w-full pl-9 pr-10" autoComplete="current-password" aria-invalid={!!errors.password}
                            {...register('password', { required: 'Enter your password' })} />
                          <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-fg-3 hover:text-fg" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
                            {show ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                        {errors.password && <span className="mt-1 block text-xs text-crit">{errors.password.message}</span>}
                      </label>
                      {err && <ErrorState error={err.status === 401 ? { message: 'Invalid username or password.' } : err} compact />}
                      <button type="submit" className="btn-primary h-11 w-full text-[15px]" disabled={isSubmitting}>
                        {isSubmitting ? <><Loader2 size={16} className="animate-spin" />Authenticating…</> : <>Sign in<ArrowRight size={16} /></>}
                      </button>
                      <div>
                        <div className="label-xs mb-2">Demo accounts</div>
                        <div className="grid grid-cols-2 gap-2">
                          {DEMO.map(([u, p, r, d]) => (
                            <button type="button" key={u} onClick={() => { setValue('username', u); setValue('password', p); setErr(null) }}
                              className="rounded-xl border border-line-soft bg-white/[0.02] px-3 py-2 text-left transition hover:border-accent/40 hover:bg-accent/[0.05]">
                              <div className="text-xs font-medium text-fg">{r} <span className="font-mono text-fg-3">· {u}</span></div>
                              <div className="mt-0.5 text-[11px] leading-snug text-fg-3">{d}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
            <div className="hidden lg:block" />
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-fg-3">
          <span className="flex items-center gap-1.5"><ShieldCheck size={13} className="text-accent" />Independent prototype. All products, manufacturers, prices and volumes are synthetic. Decision support only; not a validated GxP system.</span>
          <span>Flows shown are illustrative, not shipment tracking.</span>
        </footer>
      </div>
    </div>
  )
}

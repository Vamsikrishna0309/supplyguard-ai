import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { session } from './api'
import Layout from './components/Layout'
import Login from './pages/Login'
import { SkeletonPanel } from './components/ui'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Network = lazy(() => import('./pages/Network'))
const RiskExplorer = lazy(() => import('./pages/RiskExplorer'))
const SkuDetail = lazy(() => import('./pages/SkuDetail'))
const CmoNetwork = lazy(() => import('./pages/CmoNetwork'))
const Scenarios = lazy(() => import('./pages/Scenarios'))
const Intelligence = lazy(() => import('./pages/Intelligence'))
const Approvals = lazy(() => import('./pages/Approvals'))
const Roi = lazy(() => import('./pages/Roi'))
const ModelCard = lazy(() => import('./pages/ModelCard'))
const DataReports = lazy(() => import('./pages/DataReports'))
const AuditTrail = lazy(() => import('./pages/AuditTrail'))
const Settings = lazy(() => import('./pages/Settings'))
const Presentation = lazy(() => import('./pages/Presentation'))

function Protected({ children }) {
  const loc = useLocation()
  return session.get()?.token ? children : <Navigate to="/login" replace state={{ from: loc.pathname }} />
}

const PageFallback = () => (
  <div className="grid gap-5 lg:grid-cols-3"><SkeletonPanel className="lg:col-span-2" rows={6} /><SkeletonPanel rows={6} /></div>
)

export default function App() {
  return (
    <Suspense fallback={<div className="p-6"><PageFallback /></div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/present" element={<Protected><Presentation /></Protected>} />
        <Route element={<Protected><Layout /></Protected>}>
          <Route index element={<Suspense fallback={<PageFallback />}><Dashboard /></Suspense>} />
          <Route path="network" element={<Suspense fallback={<PageFallback />}><Network /></Suspense>} />
          <Route path="risk" element={<Suspense fallback={<PageFallback />}><RiskExplorer /></Suspense>} />
          <Route path="sku/:id" element={<Suspense fallback={<PageFallback />}><SkuDetail /></Suspense>} />
          <Route path="cmos" element={<Suspense fallback={<PageFallback />}><CmoNetwork /></Suspense>} />
          <Route path="scenarios" element={<Suspense fallback={<PageFallback />}><Scenarios /></Suspense>} />
          <Route path="intelligence" element={<Suspense fallback={<PageFallback />}><Intelligence /></Suspense>} />
          <Route path="approvals" element={<Suspense fallback={<PageFallback />}><Approvals /></Suspense>} />
          <Route path="roi" element={<Suspense fallback={<PageFallback />}><Roi /></Suspense>} />
          <Route path="model" element={<Suspense fallback={<PageFallback />}><ModelCard /></Suspense>} />
          <Route path="data" element={<Suspense fallback={<PageFallback />}><DataReports /></Suspense>} />
          <Route path="audit" element={<Suspense fallback={<PageFallback />}><AuditTrail /></Suspense>} />
          <Route path="settings" element={<Suspense fallback={<PageFallback />}><Settings /></Suspense>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

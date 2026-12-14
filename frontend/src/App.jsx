import { Navigate, Route, Routes } from 'react-router-dom'
import { session } from './api'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import RiskExplorer from './pages/RiskExplorer'
import SkuDetail from './pages/SkuDetail'
import CmoNetwork from './pages/CmoNetwork'
import Scenarios from './pages/Scenarios'
import Approvals from './pages/Approvals'
import ModelCard from './pages/ModelCard'
import Roi from './pages/Roi'
import DataReports from './pages/DataReports'
import AuditTrail from './pages/AuditTrail'

function Protected({ children }) {
  return session.get()?.token ? children : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="risk" element={<RiskExplorer />} />
        <Route path="sku/:id" element={<SkuDetail />} />
        <Route path="cmos" element={<CmoNetwork />} />
        <Route path="scenarios" element={<Scenarios />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="model" element={<ModelCard />} />
        <Route path="roi" element={<Roi />} />
        <Route path="data" element={<DataReports />} />
        <Route path="audit" element={<AuditTrail />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

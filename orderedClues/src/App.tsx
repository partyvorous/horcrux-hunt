import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Atmosphere } from './components/Atmosphere'
import { Brand, FullScreenMessage, Spinner } from './components/ui'
import { isConfigured } from './lib/supabase'

const PlayerApp = lazy(() => import('./pages/player/PlayerApp'))
const VolunteerApp = lazy(() => import('./pages/volunteer/VolunteerApp'))
const AdminApp = lazy(() => import('./pages/admin/AdminApp'))
const Story = lazy(() => import('./pages/Story'))
const MapDemo = import.meta.env.DEV ? lazy(() => import('./pages/MapDemo')) : null
const AuctionDemo = import.meta.env.DEV ? lazy(() => import('./pages/AuctionDemo')) : null
const TrackingDemo = import.meta.env.DEV ? lazy(() => import('./pages/TrackingDemo')) : null
const RichDemo = import.meta.env.DEV ? lazy(() => import('./pages/RichDemo')) : null
const LookDemo = import.meta.env.DEV ? lazy(() => import('./pages/LookDemo')) : null

function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center text-gold-300">
      <Spinner size={30} />
    </div>
  )
}

export default function App() {
  if (!isConfigured && !(import.meta.env.DEV && window.location.pathname.endsWith('-demo'))) {
    return (
      <FullScreenMessage title="Almost ready">
        <div className="space-y-3 text-left">
          <p>
            Copy <code className="text-gold-300">.env.example</code> to <code className="text-gold-300">.env</code> and
            set <code className="text-gold-300">VITE_SUPABASE_URL</code> and <code className="text-gold-300">VITE_SUPABASE_PUBLISHABLE_KEY</code> (or the older <code className="text-gold-300">VITE_SUPABASE_ANON_KEY</code>), then restart the dev server.
          </p>
          <Brand small />
        </div>
      </FullScreenMessage>
    )
  }
  return (
    <BrowserRouter>
      <Atmosphere />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Navigate to="/play" replace />} />
          <Route path="/play" element={<PlayerApp />} />
          <Route path="/volunteer" element={<VolunteerApp />} />
          <Route path="/admin/*" element={<AdminApp />} />
          <Route path="/story" element={<Story />} />
          {MapDemo && <Route path="/map-demo" element={<MapDemo />} />}
          {AuctionDemo && <Route path="/auction-demo" element={<AuctionDemo />} />}
          {TrackingDemo && <Route path="/tracking-demo" element={<TrackingDemo />} />}
          {RichDemo && <Route path="/rich-demo" element={<RichDemo />} />}
          {LookDemo && <Route path="/look-demo" element={<LookDemo />} />}
          <Route path="*" element={<Navigate to="/play" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

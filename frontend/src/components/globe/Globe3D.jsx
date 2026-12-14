import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { Html, Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { US_HUB, angularDistance, latLonToXYZ } from '../../lib/geo'
import { fmt, riskColor } from '../../lib/format'

const HOME = { lat: 30, lon: 18, dist: 3.25 }

const earthVert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  void main() {
    vUv = uv;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const earthFrag = /* glsl */ `
  uniform sampler2D dayTex;
  uniform sampler2D nightTex;
  uniform vec3 lightDir;
  varying vec2 vUv;
  varying vec3 vNormalV;
  void main() {
    vec3 n = normalize(vNormalV);
    float diff = clamp(dot(n, normalize(lightDir)), 0.0, 1.0);
    vec3 day = texture2D(dayTex, vUv).rgb;
    vec3 night = texture2D(nightTex, vUv).rgb;
    vec3 tint = vec3(0.34, 0.62, 0.78);
    vec3 col = day * tint * (0.07 + 0.46 * diff);
    float dark = pow(1.0 - diff, 1.6);
    col += night * vec3(1.0, 0.80, 0.52) * 1.9 * (0.25 + 0.75 * dark);
    float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.6);
    col += vec3(0.13, 0.83, 0.93) * rim * 0.55;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`
const atmoVert = /* glsl */ `
  varying vec3 vNormalV;
  void main() {
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const atmoFrag = /* glsl */ `
  varying vec3 vNormalV;
  void main() {
    float i = pow(0.68 - dot(vNormalV, vec3(0.0, 0.0, 1.0)), 3.2);
    gl_FragColor = vec4(0.16, 0.80, 0.95, 1.0) * i * 1.6;
  }`

function Earth({ onReady }) {
  const [day, night] = useLoader(THREE.TextureLoader, ['/textures/earth_atmos_2048.jpg', '/textures/earth_lights_2048.jpg'])
  const gl = useThree((s) => s.gl)
  const uniforms = useMemo(() => {
    for (const t of [day, night]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy()) }
    return { dayTex: { value: day }, nightTex: { value: night }, lightDir: { value: new THREE.Vector3(-0.75, 0.45, 0.55) } }
  }, [day, night, gl])
  useEffect(() => { onReady?.() }, [onReady])
  return (
    <group>
      {/* stopPropagation makes the earth occlude markers on the far side for hover / click */}
      <mesh onPointerOver={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <sphereGeometry args={[1, 96, 96]} />
        <shaderMaterial vertexShader={earthVert} fragmentShader={earthFrag} uniforms={uniforms} />
      </mesh>
      <mesh scale={1.13}>
        <sphereGeometry args={[1, 64, 64]} />
        <shaderMaterial vertexShader={atmoVert} fragmentShader={atmoFrag} side={THREE.BackSide} blending={THREE.AdditiveBlending} transparent depthWrite={false} />
      </mesh>
    </group>
  )
}

function Marker({ site, selected, hovered, dim, emphasized, onHover, onSelect, reduced }) {
  const pos = useMemo(() => new THREE.Vector3(...latLonToXYZ(site.lat, site.lon, 1.004)), [site.lat, site.lon])
  const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize()), [pos])
  const ring = useRef()
  const color = riskColor(site.risk_level)
  const high = site.risk_level === 'High'
  useFrame(({ clock }) => {
    if (!ring.current) return
    if (reduced || !(high || selected || emphasized)) { ring.current.scale.setScalar(1); ring.current.material.opacity = 0.65; return }
    const k = (clock.elapsedTime * 0.7 + site.id * 0.13) % 1
    ring.current.scale.setScalar(1 + k * 2.4)
    ring.current.material.opacity = 0.75 * (1 - k)
  })
  const s = selected ? 1.5 : hovered ? 1.3 : 1
  return (
    <group position={pos} quaternion={quat}>
      <mesh scale={s}>
        <circleGeometry args={[high ? 0.016 : 0.012, 24]} />
        <meshBasicMaterial color={color} transparent opacity={dim ? 0.25 : 1} toneMapped={false} depthWrite={false} />
      </mesh>
      <mesh ref={ring} position={[0, 0, 0.001]}>
        <ringGeometry args={[0.02, 0.025, 40]} />
        <meshBasicMaterial color={color} transparent opacity={0.6} toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {(high || selected || emphasized) && !dim && (
        <Line points={[[0, 0, 0], [0, 0, selected ? 0.2 : 0.11]]} color={color} lineWidth={selected ? 2 : 1.2} transparent opacity={0.85} />
      )}
      <mesh onPointerOver={(e) => { e.stopPropagation(); onHover(site.id); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { onHover(null); document.body.style.cursor = '' }}
        onClick={(e) => { e.stopPropagation(); onSelect(site.id) }}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  )
}

function Route({ site, highlight, dim, reduced }) {
  const { points, curve } = useMemo(() => {
    const a = new THREE.Vector3(...latLonToXYZ(site.lat, site.lon, 1.005))
    const b = new THREE.Vector3(...latLonToXYZ(US_HUB.lat, US_HUB.lon, 1.005))
    const ang = angularDistance([site.lat, site.lon], [US_HUB.lat, US_HUB.lon])
    const mid = a.clone().add(b).normalize().multiplyScalar(1 + 0.06 + ang * 0.09)
    const c1 = a.clone().lerp(mid, 0.66).normalize().multiplyScalar(mid.length())
    const c2 = b.clone().lerp(mid, 0.66).normalize().multiplyScalar(mid.length())
    const cv = new THREE.CubicBezierCurve3(a, c1, c2, b)
    return { curve: cv, points: cv.getPoints(80) }
  }, [site.lat, site.lon])
  const dash = useRef()
  const dot = useRef()
  const color = site.risk_level === 'High' ? '#FF6B72' : site.risk_level === 'Medium' ? '#FFB547' : '#36F5C4'
  useFrame((_, dt) => {
    if (reduced) return
    if (dash.current?.material) dash.current.material.dashOffset -= dt * 0.35
    if (dot.current) {
      const t = (performance.now() / 1000 * 0.09 + site.id * 0.071) % 1
      dot.current.position.copy(curve.getPoint(t))
    }
  })
  const o = dim ? 0.08 : highlight ? 0.95 : 0.45
  return (
    <group>
      <Line points={points} color={color} lineWidth={highlight ? 1.6 : 1} transparent opacity={o * 0.45} />
      <Line ref={dash} points={points} color={color} lineWidth={highlight ? 2 : 1.3} dashed dashSize={0.035} gapSize={0.05} transparent opacity={o} />
      {!dim && !reduced && (
        <mesh ref={dot}>
          <sphereGeometry args={[highlight ? 0.011 : 0.008, 10, 10]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      )}
    </group>
  )
}

function Hub() {
  const pos = useMemo(() => new THREE.Vector3(...latLonToXYZ(US_HUB.lat, US_HUB.lon, 1.005)), [])
  const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize()), [pos])
  return (
    <group position={pos} quaternion={quat}>
      <mesh><ringGeometry args={[0.018, 0.026, 32]} /><meshBasicMaterial color="#22D3EE" toneMapped={false} side={THREE.DoubleSide} /></mesh>
      <mesh><circleGeometry args={[0.009, 20]} /><meshBasicMaterial color="#22D3EE" toneMapped={false} /></mesh>
    </group>
  )
}

function CameraRig({ focus, resetKey, autoRotate, reduced }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls)
  const target = useRef(null)
  useEffect(() => {
    if (focus) target.current = { dir: new THREE.Vector3(...latLonToXYZ(focus.lat, focus.lon, 1)).normalize(), dist: 2.25 }
  }, [focus])
  const lastReset = useRef(resetKey)
  useEffect(() => {
    if (lastReset.current === resetKey) return
    lastReset.current = resetKey
    target.current = { dir: new THREE.Vector3(...latLonToXYZ(HOME.lat, HOME.lon, 1)).normalize(), dist: HOME.dist }
  }, [resetKey])
  useFrame((_, dt) => {
    if (controls) controls.autoRotate = autoRotate && !target.current && !reduced
    const t = target.current
    if (!t) return
    const k = reduced ? 1 : 1 - Math.exp(-dt * 3.2)
    const dir = camera.position.clone().normalize()
    const dist = camera.position.length()
    dir.lerp(t.dir, k).normalize()
    const nd = dist + (t.dist - dist) * k
    camera.position.copy(dir.multiplyScalar(nd))
    camera.lookAt(0, 0, 0)
    controls?.update()
    if (camera.position.clone().normalize().angleTo(t.dir) < 0.002 && Math.abs(nd - t.dist) < 0.005) target.current = null
  })
  return null
}

function Scene({ sites, selectedId, onSelect, autoRotate, highlightIds, resetKey, focusId, reduced, showRoutes, onReady }) {
  const [hover, setHover] = useState(null)
  const hovered = sites.find((s) => s.id === hover)
  const selected = sites.find((s) => s.id === selectedId)
  const focus = useMemo(() => sites.find((s) => s.id === (focusId ?? selectedId)) || null, [sites, focusId, selectedId])
  const hl = highlightIds && highlightIds.size ? highlightIds : null
  return (
    <>
      <Earth onReady={onReady} />
      <Hub />
      {showRoutes && sites.map((s) => <Route key={`r${s.id}`} site={s} reduced={reduced} highlight={hl ? hl.has(s.id) : s.id === selectedId || s.risk_level === 'High'} dim={hl ? !hl.has(s.id) : false} />)}
      {sites.map((s) => (
        <Marker key={s.id} site={s} selected={s.id === selectedId} hovered={s.id === hover} emphasized={hl?.has(s.id)} dim={hl ? !hl.has(s.id) && s.id !== selectedId : false}
          onHover={setHover} onSelect={onSelect} reduced={reduced} />
      ))}
      {hovered && hovered.id !== selectedId && (
        <Html position={latLonToXYZ(hovered.lat, hovered.lon, 1.03)} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
          <div className="pointer-events-none -translate-x-1/2 -translate-y-[calc(100%+12px)] whitespace-nowrap rounded-xl border border-line bg-ink-900/95 px-3 py-2 text-xs shadow-2xl backdrop-blur">
            <div className="font-semibold text-fg">{hovered.name}</div>
            <div className="text-fg-3">{hovered.city}, {hovered.country} · {hovered.site_type}</div>
            <div className="mt-1 flex items-center gap-2 tnum">
              <span style={{ color: riskColor(hovered.risk_level) }}>● {hovered.risk_level} · index {hovered.risk_index?.toFixed(0)}</span>
              <span className="text-fg-2">{hovered.skus_primary} SKUs · {fmt.usd(hovered.expected_exposure)}</span>
            </div>
          </div>
        </Html>
      )}
      {selected && (
        <Html position={latLonToXYZ(selected.lat, selected.lon, 1.2)} style={{ pointerEvents: 'none' }} zIndexRange={[19, 0]}>
          <div className="pointer-events-none -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs shadow-2xl backdrop-blur"
            style={{ borderColor: `${riskColor(selected.risk_level)}88`, background: 'rgba(6,23,30,0.88)' }}>
            <div className="font-semibold text-fg">{selected.name} · {selected.city}</div>
            <div style={{ color: riskColor(selected.risk_level) }}>{selected.risk_level} risk · index {selected.risk_index?.toFixed(0)}</div>
          </div>
        </Html>
      )}
      <CameraRig focus={focus} resetKey={resetKey} autoRotate={autoRotate} reduced={reduced} />
    </>
  )
}

export default function Globe3D(props) {
  const start = useMemo(() => latLonToXYZ(HOME.lat, HOME.lon, HOME.dist), [])
  return (
    <Canvas camera={{ position: start, fov: 38, near: 0.1, far: 50 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); props.onContextLost?.() })
      }}>
      <OrbitControls makeDefault enablePan={false} enableDamping dampingFactor={0.08} rotateSpeed={0.55} zoomSpeed={0.6} minDistance={1.45} maxDistance={4.2} autoRotateSpeed={0.35} />
      <Scene {...props} />
    </Canvas>
  )
}

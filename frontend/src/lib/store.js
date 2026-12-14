import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** UI preferences that survive reloads (stored in localStorage, never sent to the server). */
export const usePrefs = create(persist((set) => ({
  sidebarCollapsed: false,
  motion: 'system', // system | reduced | full
  autoRotate: true,
  readNotifications: [],
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMotion: (motion) => set({ motion }),
  setAutoRotate: (autoRotate) => set({ autoRotate }),
  markRead: (ids) => set((s) => ({ readNotifications: [...new Set([...s.readNotifications, ...ids])].slice(-200) })),
}), { name: 'sg_prefs' }))

/** Transient UI state shared across the shell. */
export const useUi = create((set) => ({
  paletteOpen: false,
  notificationsOpen: false,
  mobileNav: false,
  setPalette: (paletteOpen) => set({ paletteOpen }),
  setNotifications: (notificationsOpen) => set({ notificationsOpen }),
  setMobileNav: (mobileNav) => set({ mobileNav }),
}))

let toastId = 0
export const useToasts = create((set) => ({
  toasts: [],
  push: (t) => {
    const id = ++toastId
    set((s) => ({ toasts: [...s.toasts, { id, tone: 'info', ...t }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), t.duration ?? 4500)
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}))
export const toast = (t) => useToasts.getState().push(t)

export function useReducedMotion() {
  const pref = usePrefs((s) => s.motion)
  if (pref === 'reduced') return true
  if (pref === 'full') return false
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

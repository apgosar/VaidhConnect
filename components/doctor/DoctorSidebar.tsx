'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LogOut, Menu, X, Search, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import type { Role } from '@/lib/auth/access'
import { cx } from '@/components/ui/cx'
import { useFocusTrap } from '@/components/ui/useFocusTrap'
import { activeHref, navGroupsFor, SIDEBAR_COOKIE } from '@/components/doctor/nav'
import { openQuickSearch } from '@/components/doctor/QuickSearch'

interface DoctorSidebarProps {
  doctorName: string
  clinicName: string
  logoUrl?: string | null
  role?: Role
  /** What the user chose last time (see SIDEBAR_COOKIE). Only for the sidebar on big screens. */
  defaultCollapsed?: boolean
}

const rememberCollapsed = (collapsed: boolean) => {
  document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? 'collapsed' : 'open'}; path=/doctor; max-age=31536000; samesite=lax`
}

// Subtle botanical leaf watermark for the lower half of the sidebar
function SidebarBotanical() {
  return (
    <svg
      className="botanical-watermark"
      style={{ bottom: '60px', left: '10px', width: '220px', height: '200px', opacity: 0.05 }}
      viewBox="0 0 220 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path d="M90 190 C85 160 80 130 90 100 C100 70 95 35 90 5" stroke="white" strokeWidth="1.2" strokeLinecap="round"/>
      <path d="M88 30 C70 20 45 28 38 45 C35 52 42 58 52 52 C68 43 80 38 88 30Z" stroke="white" strokeWidth="1" fill="none"/>
      <path d="M92 50 C110 37 135 43 142 60 C145 67 138 74 128 68 C112 58 100 53 92 50Z" stroke="white" strokeWidth="1" fill="none"/>
      <path d="M86 80 C65 68 38 76 30 95 C27 104 35 111 47 104 C68 92 80 87 86 80Z" stroke="white" strokeWidth="1" fill="none"/>
      <path d="M94 95 C115 80 144 88 152 110 C155 120 147 127 135 119 C116 107 102 102 94 95Z" stroke="white" strokeWidth="1" fill="none"/>
      <path d="M85 135 C62 122 32 132 23 153 C20 164 29 172 42 164 C63 150 76 144 85 135Z" stroke="white" strokeWidth="1" fill="none"/>
      <path d="M95 148 C118 133 150 143 159 167 C162 178 153 186 140 177 C119 163 104 156 95 148Z" stroke="white" strokeWidth="1" fill="none"/>
      <circle cx="90" cy="5" r="3" stroke="white" strokeWidth="1" fill="none"/>
      <circle cx="86" cy="13" r="2" stroke="white" strokeWidth="0.8" fill="none"/>
      <circle cx="94" cy="13" r="2" stroke="white" strokeWidth="0.8" fill="none"/>
      {/* Second stem — offset for depth */}
      <path d="M155 190 C152 162 148 138 155 112 C162 86 158 55 155 30" stroke="white" strokeWidth="0.8" strokeLinecap="round" strokeDasharray="3 3"/>
      <path d="M153 55 C138 45 120 52 114 66 C112 73 118 78 126 73 C138 65 148 60 153 55Z" stroke="white" strokeWidth="0.8" fill="none"/>
      <path d="M157 90 C172 78 192 85 196 100 C198 107 192 113 184 108 C172 100 163 96 157 90Z" stroke="white" strokeWidth="0.8" fill="none"/>
    </svg>
  )
}

interface NavContentProps extends Omit<DoctorSidebarProps, 'defaultCollapsed'> {
  /** `merged`: the selected item runs into the page beside it. The phone menu floats above the page, so there it is a plain pill. */
  merged?: boolean
  collapsed?: boolean
  onToggle?: () => void
  onNavigate?: () => void
}

function NavContent({ doctorName, clinicName, logoUrl, role, merged = false, collapsed = false, onToggle, onNavigate }: NavContentProps) {
  const current = activeHref(usePathname())
  const router = useRouter()
  // With only icons showing, the name appears beside the one under the pointer or the keyboard focus.
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null)
  const tipFor = (label: string) => {
    if (!collapsed) return {}
    const show = (e: React.SyntheticEvent<HTMLElement>) => {
      const box = e.currentTarget.getBoundingClientRect()
      setTip({ label, top: box.top + box.height / 2 })
    }
    const hide = () => setTip(null)
    return { 'aria-label': label, onMouseEnter: show, onMouseLeave: hide, onFocus: show, onBlur: hide }
  }

  const handleSignOut = async () => {
    try {
      const { auth } = await import('@/lib/firebase/client')
      await auth.signOut()
      await fetch('/api/auth/session', { method: 'DELETE' })
      router.push('/doctor/login')
      router.refresh()
    } catch (e) {
      console.error(e)
    }
  }

  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar'

  return (
    <div className={cx('sidebar', merged && 'sidebar-merged', collapsed && 'sidebar-collapsed')}>
      {/* Clinic, and the button that collapses the sidebar */}
      <div className="sidebar-head">
        <div className="sidebar-logo">
          {logoUrl ? (
            <Image src={logoUrl} alt={`${clinicName} logo`} width={40} height={40} className="w-full h-full object-contain bg-white" />
          ) : (
            <span aria-hidden="true">🌿</span>
          )}
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="font-bold text-sm line-clamp-2 leading-snug" style={{ fontFamily: 'var(--font-display)' }}>{clinicName}</p>
            <p className="text-xs truncate mt-0.5">Dr. {doctorName}</p>
          </div>
        )}
        {onToggle && (
          <button type="button" onClick={() => { setTip(null); onToggle() }} className="sidebar-toggle" aria-expanded={!collapsed} {...tipFor(toggleLabel)} aria-label={toggleLabel}>
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
          </button>
        )}
      </div>

      <div className="sidebar-search">
        <button type="button" onClick={() => { setTip(null); onNavigate?.(); openQuickSearch() }} {...tipFor('Quick search (Ctrl+K)')}>
          <Search size={16} aria-hidden="true" className="shrink-0" />
          {!collapsed && <><span className="flex-1 text-left">Jump to…</span><kbd aria-hidden="true" className="hidden lg:block">Ctrl K</kbd></>}
        </button>
      </div>

      <nav aria-label="Main" className="sidebar-nav" onScroll={() => setTip(null)}>
        {navGroupsFor(role).map(({ title, items }) => (
          <div key={title ?? 'main'} role="group" aria-label={title ?? 'Daily work'} className="sidebar-group">
            {title && <p aria-hidden="true" className="sidebar-group-title">{collapsed ? '' : title}</p>}
            {items.map(({ href, icon: Icon, label }) => (
              <Link key={href} href={href} onClick={() => { setTip(null); onNavigate?.() }} aria-current={href === current ? 'page' : undefined} className="sidebar-item" {...tipFor(label)}>
                <span className="sidebar-icon"><Icon size={17} aria-hidden="true" /></span>
                {!collapsed && <span className="truncate">{label}</span>}
              </Link>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot">
        <button type="button" onClick={handleSignOut} className="sidebar-item" {...tipFor('Sign Out')}>
          <span className="sidebar-icon"><LogOut size={17} aria-hidden="true" /></span>
          {!collapsed && 'Sign Out'}
        </button>
      </div>

      {!collapsed && <SidebarBotanical />}
      {collapsed && tip && <div aria-hidden="true" className="sidebar-tip" style={{ top: tip.top }}>{tip.label}</div>}
    </div>
  )
}

export default function DoctorSidebar({ defaultCollapsed = false, ...clinic }: DoctorSidebarProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(defaultCollapsed)
  const drawer = useRef<HTMLElement>(null)

  // Escape closes the menu, Tab stays inside it while open, and focus returns to the hamburger afterwards.
  useFocusTrap(drawer, mobileOpen, () => setMobileOpen(false))

  const toggle = () => {
    setCollapsed(!collapsed)
    rememberCollapsed(!collapsed)
  }

  return (
    <>
      {/* Desktop sidebar */}
      <aside className={cx('sidebar-desktop hidden lg:flex h-screen sticky top-0 flex-col flex-shrink-0 z-40', collapsed ? 'w-16' : 'w-64')}>
        <NavContent {...clinic} merged collapsed={collapsed} onToggle={toggle} />
      </aside>

      {/* Mobile hamburger */}
      <button
        className="lg:hidden fixed top-3 right-4 z-50 p-2 rounded-lg shadow-md"
        style={{
          background: 'var(--color-forest)',
          border: '1px solid rgba(255,255,255,0.12)',
          color: 'white',
        }}
        onClick={() => setMobileOpen(true)}
        aria-label="Open menu"
        aria-expanded={mobileOpen}
        aria-controls="mobile-menu"
      >
        <Menu size={20} />
      </button>

      {/* Mobile drawer */}
      {mobileOpen && (
        <>
          <div
            role="presentation"
            className="lg:hidden fixed inset-0 z-40"
            style={{ background: 'rgba(15,61,46,0.60)', backdropFilter: 'blur(2px)' }}
            onClick={() => setMobileOpen(false)}
          />
          <aside
            id="mobile-menu"
            ref={drawer}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="lg:hidden fixed left-0 top-0 bottom-0 w-72 z-50 flex flex-col"
            style={{ background: 'var(--color-forest)' }}
          >
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-3 z-10 p-2 rounded-lg"
              style={{ color: '#FFFFFF' }}
              aria-label="Close menu"
            >
              <X size={20} />
            </button>
            <NavContent {...clinic} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </>
      )}
    </>
  )
}

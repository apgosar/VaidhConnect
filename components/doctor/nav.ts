import {
  LayoutDashboard, Calendar, Users, Settings, CalendarOff, MessageSquare, CalendarPlus, UserCog, ScrollText, FilePlus2, BarChart3,
} from 'lucide-react'
import { can, type Permission, type Role } from '@/lib/auth/access'

export interface NavItem { href: string; icon: typeof Calendar; label: string; permission?: Permission }
export interface NavGroup { title: string | null; items: NavItem[] }

/** The doctor portal's menu, grouped by how often each page is used. The first group needs no heading. */
export const NAV_GROUPS: NavGroup[] = [
  {
    title: null,
    items: [
      { href: '/doctor/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
      { href: '/doctor/calendar', icon: Calendar, label: 'Calendar', permission: 'appointments:manage' },
      { href: '/doctor/patients', icon: Users, label: 'Patients', permission: 'patients:manage' },
    ],
  },
  {
    title: 'Create',
    items: [
      { href: '/doctor/appointments/new', icon: CalendarPlus, label: 'New Appointment', permission: 'appointments:manage' },
      { href: '/doctor/quick-prescription', icon: FilePlus2, label: 'Quick Prescription', permission: 'prescriptions:manage' },
    ],
  },
  {
    title: 'Manage',
    items: [
      { href: '/doctor/blocked-slots', icon: CalendarOff, label: 'Block Schedule', permission: 'blocked:manage' },
      { href: '/doctor/insights', icon: BarChart3, label: 'Insights', permission: 'insights:view' },
      { href: '/doctor/whatsapp-logs', icon: MessageSquare, label: 'WhatsApp Logs', permission: 'logs:view' },
    ],
  },
  {
    title: 'Admin',
    items: [
      { href: '/doctor/team', icon: UserCog, label: 'Team', permission: 'team:manage' },
      { href: '/doctor/audit', icon: ScrollText, label: 'Activity Log', permission: 'audit:view' },
      { href: '/doctor/settings', icon: Settings, label: 'Settings', permission: 'settings:manage' },
    ],
  },
]

/** The menu this user may see. A group with nothing in it is left out, heading included. */
export const navGroupsFor = (role: Role | undefined): NavGroup[] =>
  NAV_GROUPS
    .map(g => ({ ...g, items: g.items.filter(i => !i.permission || can(role, i.permission)) }))
    .filter(g => g.items.length > 0)

/** The menu item a page belongs to. A visit has no item of its own: it is part of the Calendar. */
export function activeHref(pathname: string): string | undefined {
  const exact = NAV_GROUPS.flatMap(g => g.items).find(i => pathname === i.href || pathname.startsWith(`${i.href}/`))
  if (exact) return exact.href
  return pathname.startsWith('/doctor/appointments/') ? '/doctor/calendar' : undefined
}

/** Remembers a collapsed sidebar. A cookie, so the server draws the right width straight away and the page does not jump. */
export const SIDEBAR_COOKIE = 'sidebar'

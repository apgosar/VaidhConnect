'use client'

import { useEffect, useRef } from 'react'

export interface TabItem<K extends string> { key: K; label: string; icon?: React.ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }> }

export const tabId = (prefix: string, key: string) => `${prefix}-tab-${key}`
export const panelId = (prefix: string, key: string) => `${prefix}-panel-${key}`

/**
 * Tabs whose selected one runs into the page below it, like the selected item in the sidebar. Arrow keys, Home and End
 * move between them. Pair each with <TabPanel idPrefix=... tab=... />.
 */
export function TabStrip<K extends string>({ tabs, value, onChange, label, idPrefix }: {
  tabs: ReadonlyArray<TabItem<K>>
  value: K
  onChange: (key: K) => void
  label: string
  idPrefix: string
}) {
  const strip = useRef<HTMLDivElement>(null)

  // On a phone the strip scrolls sideways: keep the selected tab in sight.
  useEffect(() => {
    const el = strip.current, tab = el?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!el || !tab) return
    if (tab.offsetLeft < el.scrollLeft || tab.offsetLeft + tab.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = tab.offsetLeft - 24
  }, [value])

  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex(t => t.key === value)
    const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    onChange(tabs[next].key)
    document.getElementById(tabId(idPrefix, tabs[next].key))?.focus()
  }

  return (
    // The tabs inside take the focus, not the strip (the ARIA tabs pattern).
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus
    <div ref={strip} role="tablist" aria-label={label} className="tab-strip" onKeyDown={onKeyDown}>
      {tabs.map(({ key, label: text, icon: Icon }) => (
        <button key={key} type="button" role="tab" id={tabId(idPrefix, key)} aria-selected={key === value} aria-controls={panelId(idPrefix, key)}
          tabIndex={key === value ? 0 : -1} onClick={() => onChange(key)} className="tab-strip-tab">
          {Icon && <Icon size={16} aria-hidden="true" />}{text}
        </button>
      ))}
    </div>
  )
}

/** A tab's content. It stays on the page while hidden, so nothing typed in it is lost by switching tabs. */
export function TabPanel({ idPrefix, tab, active, children, className }: { idPrefix: string; tab: string; active: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div role="tabpanel" id={panelId(idPrefix, tab)} aria-labelledby={tabId(idPrefix, tab)} hidden={!active} className={active ? className : undefined}>
      {children}
    </div>
  )
}

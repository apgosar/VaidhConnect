import { describe, it, expect } from 'vitest'
import { themeCss, themeColorOf, isUsablePrimary } from '@/lib/tenant/theme'
import { hasFeature } from '@/lib/tenant/features'

describe('themeCss', () => {
  it('emits nothing when a clinic has no theme (default look unchanged)', () => {
    expect(themeCss(undefined)).toBe('')
    expect(themeCss({})).toBe('')
  })

  it('derives tokens from a valid primary colour', () => {
    const css = themeCss({ primary: '#0B6E4F' })
    expect(css).toContain('--color-forest:#0B6E4F')
    expect(css).toContain('--color-primary-bg:rgba(11,110,79,0.06)')
  })

  it('rejects anything that could break out of the style tag', () => {
    expect(themeCss({ primary: '#000000;}</style><script>alert(1)</script>' })).toBe('')
    expect(themeCss({ primary: 'red' })).toBe('')
    expect(themeCss({ primary: '#fff' })).toBe('')
  })

  it('rejects colours too light to carry white text', () => {
    expect(themeCss({ primary: '#FFFF00' })).toBe('')
    expect(themeCss({ primary: '#F5F5F5' })).toBe('')
  })

  it('requires AA contrast for white text AND for the colour used as text on the cream page', () => {
    // #2E8B57 (sea green) passes the old 3:1 rule but would read as 4.1:1 text on the page background
    expect(isUsablePrimary('#2E8B57')).toBe(false)
    expect(themeCss({ primary: '#2E8B57' })).toBe('')
    for (const ok of ['#0F3D2E', '#0B6E4F', '#1E3A8A', '#7A1F1F']) {
      expect(isUsablePrimary(ok), ok).toBe(true)
      expect(themeCss({ primary: ok })).toContain(`--color-forest:${ok}`)
    }
  })

  it('keeps badges, buttons and headings readable, even on the lightest colours a clinic may choose', () => {
    type Rgb = number[]
    const rgb = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
    const over = (top: Rgb, alpha: number, under: Rgb): Rgb => top.map((c, i) => c * alpha + under[i] * (1 - alpha))
    const lum = (c: Rgb) => { const [r, g, b] = c.map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const contrast = (a: Rgb, b: Rgb) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
    const white = [255, 255, 255], black = [0, 0, 0], linen = rgb('#F6F3EA'), goldLight = rgb('#F0DEB8')
    // the staging clinic's green, and colours just inside the limit in several hues
    for (const primary of ['#0B6E4F', '#1D7F4E', '#2563EB', '#C2410C', '#BE185D', '#0E7490']) {
      expect(isUsablePrimary(primary), primary).toBe(true)
      const pine = rgb(themeCss({ primary }).match(/--color-pine:(#[0-9a-f]{6})/)![1])
      const badge = over(rgb('#1C5C46'), 0.12, linen)
      expect(contrast(pine, badge), `badge text, ${primary}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(white, pine), `button text, ${primary}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(over(white, 0.95, rgb(primary)), rgb(primary)), `menu heading, ${primary}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(goldLight, over(black, 0.15, rgb(primary))), `Insights label, ${primary}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('falls back for the browser theme colour', () => {
    expect(themeColorOf({ primary: '#0B6E4F' })).toBe('#0B6E4F')
    expect(themeColorOf({ primary: 'nope' })).toBe('#0F3D2E')
  })
})

describe('feature flags', () => {
  it('defaults every feature on so existing clinics keep what they have', () => {
    expect(hasFeature(undefined, 'prescriptions')).toBe(true)
    expect(hasFeature({}, 'payments')).toBe(true)
    expect(hasFeature({ features: {} }, 'payments')).toBe(true)
  })

  it('turns a feature off only when explicitly false', () => {
    expect(hasFeature({ features: { payments: false } }, 'payments')).toBe(false)
    expect(hasFeature({ features: { payments: false } }, 'prescriptions')).toBe(true)
  })
})

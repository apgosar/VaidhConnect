import { describe, it, expect } from 'vitest'
import {
  isWhatsAppUndeliverableError,
  normalizePhoneDigits,
  isPatientWhatsAppUndeliverable,
} from '@/lib/whatsappStatus'

describe('normalizePhoneDigits', () => {
  it('strips non-digits so E.164 and bare numbers match', () => {
    expect(normalizePhoneDigits('+91 98765-43210')).toBe('919876543210')
    expect(normalizePhoneDigits('919876543210')).toBe('919876543210')
    expect(normalizePhoneDigits(null)).toBe('')
    expect(normalizePhoneDigits(undefined)).toBe('')
  })
})

describe('isWhatsAppUndeliverableError', () => {
  it('detects Meta #131026 Message Undeliverable errors', () => {
    expect(
      isWhatsAppUndeliverableError('Message undeliverable, (#131026) Message Undeliverable.')
    ).toBe(true)
    expect(isWhatsAppUndeliverableError('Error 131026')).toBe(true)
    expect(isWhatsAppUndeliverableError('Message Undeliverable')).toBe(true)
  })

  it('detects Gupshup 1002 not-on-WhatsApp message', () => {
    expect(isWhatsAppUndeliverableError('That number is not on WhatsApp')).toBe(true)
  })

  it('ignores unrelated WhatsApp failures', () => {
    expect(isWhatsAppUndeliverableError('The WhatsApp template is paused')).toBe(false)
    expect(isWhatsAppUndeliverableError('The WhatsApp sending balance is empty')).toBe(false)
    expect(isWhatsAppUndeliverableError(null)).toBe(false)
    expect(isWhatsAppUndeliverableError('')).toBe(false)
  })
})

describe('isPatientWhatsAppUndeliverable', () => {
  it('flags patient from persisted field or undeliverable phone set', () => {
    const set = new Set(['919876543210'])
    expect(isPatientWhatsAppUndeliverable({ phone: '+91 98765 43210' }, set)).toBe(true)
    expect(isPatientWhatsAppUndeliverable({ phone: '+919999999999', whatsappUndeliverable: true }, new Set())).toBe(true)
    expect(isPatientWhatsAppUndeliverable({ phone: '+919999999999', whatsappUndeliverable: false }, new Set())).toBe(false)
    expect(isPatientWhatsAppUndeliverable({ phone: '' }, set)).toBe(false)
  })
})

export interface ComplaintUse { text: string; uses: number }

/** "Fever, dry cough" is two complaints: commas, semicolons and new lines separate them. */
export const splitComplaints = (s: string): string[] => s.split(/[,;\n]/).map(p => p.trim().replace(/\s+/g, ' ')).filter(Boolean)

/** Counts every complaint, ignoring case, most used first. */
export function countComplaints(saved: (string | null | undefined)[]): ComplaintUse[] {
  const seen = new Map<string, ComplaintUse>()
  for (const s of saved) {
    if (typeof s !== 'string') continue
    for (const text of splitComplaints(s)) {
      const hit = seen.get(text.toLowerCase())
      if (hit) hit.uses++
      else seen.set(text.toLowerCase(), { text, uses: 1 })
    }
  }
  return [...seen.values()].sort((a, b) => b.uses - a.uses || a.text.localeCompare(b.text))
}

/** The complaint being typed: what follows the last separator before the cursor, up to the next one. */
export function complaintAt(value: string, caret: number) {
  const start = Math.max(...[',', ';', '\n'].map(c => value.lastIndexOf(c, caret - 1))) + 1
  const next = value.slice(caret).search(/[,;\n]/)
  const end = next < 0 ? value.length : caret + next
  return { start: caret === 0 ? 0 : start, end, text: value.slice(caret === 0 ? 0 : start, end).trim() }
}

/** Puts the chosen complaint in place of the one being typed, leaving the others alone. */
export function replaceComplaint(value: string, caret: number, chosen: string) {
  const { start, end } = complaintAt(value, caret)
  const lead = start > 0 && value[start - 1] !== '\n' ? ' ' : ''
  return value.slice(0, start) + lead + chosen + value.slice(end)
}

/** Complaints matching what is typed: those that start with it first, then those with a later word that does. */
export function matchComplaints(all: ComplaintUse[], typed: string, limit = 8): ComplaintUse[] {
  const q = typed.trim().toLowerCase().replace(/\s+/g, ' ')
  if (q.length < 2) return []
  const starts: ComplaintUse[] = [], inside: ComplaintUse[] = []
  for (const c of all) {
    const t = c.text.toLowerCase()
    if (t === q) continue // already typed in full
    if (t.startsWith(q)) starts.push(c)
    else if (t.includes(` ${q}`)) inside.push(c)
  }
  return [...starts, ...inside].slice(0, limit)
}

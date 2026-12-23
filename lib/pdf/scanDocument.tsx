import { Document, Page, Image, StyleSheet } from '@react-pdf/renderer'
import type { PdfImage } from './common'

export interface ScanPage extends PdfImage { landscape: boolean }

const styles = StyleSheet.create({
  page: { padding: 12 },
  photo: { width: '100%', height: '100%', objectFit: 'contain' },
})

/**
 * A handwritten prescription: the photos and nothing else, one A4 page each, fitted whole. It takes no
 * prescription fields on purpose: what the doctor typed beside the photo is for the clinic only.
 */
export function ScanDocument({ pages, clinicName }: { pages: ScanPage[]; clinicName: string }) {
  return (
    <Document title="Prescription" author={clinicName}>
      {pages.map((p, i) => (
        <Page key={i} size="A4" orientation={p.landscape ? 'landscape' : 'portrait'} style={styles.page}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- a react-pdf image, not an HTML one */}
          <Image src={{ data: p.data, format: p.format }} style={styles.photo} />
        </Page>
      ))}
    </Document>
  )
}

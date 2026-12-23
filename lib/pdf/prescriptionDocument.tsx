import { Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer'
import type { Medicine } from '@/lib/constants'
import { dayRangeLabel, taperSchedule } from '@/lib/taper'
import { vitalsRows, type VitalsInput } from '@/lib/vitals'
import { Txt, accentOf, printableRegistration, type PdfImage } from './common'
import { FONT_LATIN } from './fonts'
import { mmToPt, STANDARD_LAYOUT, type PdfLayout } from './layout'

const A4 = { width: 595.28, height: 841.89 }

const styles = StyleSheet.create({
  page: { fontFamily: FONT_LATIN, fontSize: 10, color: '#1e293b' },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 24, borderBottomWidth: 2, borderBottomStyle: 'solid', paddingBottom: 12 },
  clinicName: { fontSize: 18, fontWeight: 700 },
  doctorName: { fontSize: 11, color: '#475569', marginTop: 2 },
  small: { fontSize: 9, color: '#64748b', marginTop: 2 },
  rxBig: { fontSize: 48, color: '#DBEAFE', position: 'absolute', right: 40, top: 58, fontWeight: 700 },
  section: { marginBottom: 16 },
  sectionTitle: { fontSize: 9, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 },
  patientRow: { flexDirection: 'row', gap: 16, marginBottom: 12 },
  patientField: { flex: 1, backgroundColor: '#f8fafc', borderRadius: 4, padding: 8 },
  fieldLabel: { fontSize: 8, color: '#94a3b8', marginBottom: 2 },
  fieldValue: { fontSize: 10, fontWeight: 700 },
  diagnosisBox: { backgroundColor: '#EFF6FF', borderRadius: 6, padding: 10, marginBottom: 16 },
  vitals: { width: 170, alignSelf: 'flex-start', borderWidth: 1, borderStyle: 'solid', borderColor: '#e2e8f0', borderRadius: 4, marginBottom: 12 },
  vitalsTitle: { color: 'white', fontSize: 9, fontWeight: 700, paddingVertical: 4, paddingHorizontal: 8, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  vitalsRow: { flexDirection: 'row', paddingVertical: 4, paddingHorizontal: 8 },
  medHeader: { flexDirection: 'row', borderRadius: 4, paddingVertical: 5, paddingHorizontal: 8, marginBottom: 4 },
  medHeaderCell: { color: 'white', fontWeight: 700, fontSize: 9 },
  medRow: { flexDirection: 'row', paddingVertical: 5, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: '#f1f5f9' },
  medCell: { fontSize: 9 },
  stepRow: { flexDirection: 'row', paddingVertical: 2, paddingHorizontal: 8 },
  col1: { width: '30%' },
  col2: { width: '18%' },
  col3: { width: '22%' },
  col4: { width: '15%' },
  col5: { width: '15%' },
  notes: { backgroundColor: '#fefce8', borderRadius: 6, padding: 10, marginBottom: 16 },
  footer: { position: 'absolute', bottom: 30, left: 40, right: 40, borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: '#e2e8f0', paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between' },
  footerText: { fontSize: 8, color: '#94a3b8' },
  signature: { borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: '#94a3b8', marginTop: 40, paddingTop: 4, fontSize: 9, textAlign: 'center' },
})

export interface PrescriptionDocProps {
  prescription: { id: string; diagnosis?: string | null; medicines: Medicine[]; notes?: string | null; history?: string | null; vitals?: VitalsInput | null; investigationsDone?: string | null; onExamination?: string | null; investigations?: string | null; advice?: string[]; adviceOther?: string | null; /** Already formatted, e.g. "12 Nov 2026". */ followUpText?: string }
  /** The patient's number is deliberately not printed. */
  patient: { name: string; /** Their age at the visit, already worded ("36 years"); empty when unknown. */ age?: string; /** "Male", "Female" or "Other"; empty when not recorded. */ gender?: string }
  visit: { /** Already formatted in the clinic's timezone. */ dateText: string; chiefComplaint?: string | null; consultationType?: string | null }
  doctor: {
    name: string
    clinicName: string
    qualifications?: string
    address?: string
    phone?: string
    registrationNumber?: string
    /** #RRGGBB brand colour. */
    primary?: string
    logo?: PdfImage
    /** Printed above the doctor's name. */
    signature?: PdfImage
  }
  layout?: PdfLayout
}

/** The medicine's name with its generic name, when given, in smaller type below. */
function MedicineName({ med }: { med: Medicine }) {
  return (
    <View style={styles.col1}>
      <Txt style={[styles.medCell, { fontWeight: 700 }]}>{med.name}</Txt>
      {med.genericName?.trim() ? <Txt style={{ fontSize: 8, color: '#64748b', marginTop: 1 }}>{med.genericName.trim()}</Txt> : null}
    </View>
  )
}

function MedicineRow({ med, index }: { med: Medicine; index: number }) {
  const shade = index % 2 === 1 ? { backgroundColor: '#f8fafc' } : {}
  const steps = med.taper?.steps?.length ? taperSchedule(med.taper.steps) : null

  if (!steps) {
    return (
      <View wrap={false} style={[styles.medRow, shade]}>
        <MedicineName med={med} />
        <Txt style={[styles.medCell, styles.col2]}>{med.dosage}</Txt>
        <Txt style={[styles.medCell, styles.col3]}>{med.frequency}</Txt>
        <Txt style={[styles.medCell, styles.col4]}>{med.duration}</Txt>
        <Txt style={[styles.medCell, styles.col5]}>{med.instructions}</Txt>
      </View>
    )
  }

  // A tapering medicine: its name, then one line per stage with the days it covers.
  return (
    <View wrap={false} style={[{ paddingVertical: 5, borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: '#f1f5f9' }, shade]}>
      <View style={{ flexDirection: 'row', paddingHorizontal: 8, marginBottom: 2 }}>
        <MedicineName med={med} />
        <Text style={[styles.medCell, { width: '55%', color: '#64748b' }]}>{`Tapering dose, ${steps[steps.length - 1].to} days in all`}</Text>
        <Txt style={[styles.medCell, styles.col5]}>{med.instructions}</Txt>
      </View>
      {steps.map((s, i) => (
        <View key={i} style={styles.stepRow}>
          <Text style={[styles.medCell, styles.col1, { color: '#64748b', paddingLeft: 8 }]}>{dayRangeLabel(s)}</Text>
          <Txt style={[styles.medCell, styles.col2]}>{s.dose}</Txt>
          <Txt style={[styles.medCell, styles.col3]}>{s.frequency}</Txt>
          <Text style={[styles.medCell, styles.col4]}>{`${s.days} ${s.days === 1 ? 'day' : 'days'}`}</Text>
          <Txt style={[styles.medCell, styles.col5]}>{s.instructions}</Txt>
        </View>
      ))}
    </View>
  )
}

export function PrescriptionDocument({ prescription, patient, visit, doctor, layout = STANDARD_LAYOUT }: PrescriptionDocProps) {
  const accent = accentOf(doctor.primary, '#1e40af')
  const registration = printableRegistration(doctor.registrationNumber)
  const adviceLines = [...(prescription.advice ?? []), ...(prescription.adviceOther ?? '').split(/\r?\n/)].filter(a => a.trim())

  const vitals = vitalsRows(prescription.vitals)

  // Our own header and footer are used only when nothing else says who the clinic is.
  const ownBranding = layout.mode === 'standard' && !layout.letterhead
  const pagePadding = ownBranding
    ? { padding: 40, paddingBottom: 60 } // the footer line sits 50pt up; text must stop above it
    : {
        paddingTop: mmToPt(layout.margins.top), paddingBottom: mmToPt(layout.margins.bottom),
        paddingLeft: mmToPt(layout.margins.left), paddingRight: mmToPt(layout.margins.right),
      }

  return (
    <Document title={`Prescription - ${patient.name} - ${visit.dateText}`} author={doctor.clinicName}>
      <Page size="A4" style={[styles.page, pagePadding]}>
        {layout.mode === 'standard' && layout.letterhead && (
          <Image
            fixed
            src={{ data: layout.letterhead.data, format: layout.letterhead.format }}
            style={{ position: 'absolute', top: 0, left: 0, width: A4.width, height: A4.height }}
          />
        )}

        {ownBranding ? (
          <>
            <Text style={styles.rxBig}>Rx</Text>
            <View style={[styles.header, { borderBottomColor: accent }]}>
              <View style={{ flexDirection: 'row', gap: 10, flex: 1 }}>
                {doctor.logo && <Image src={{ data: doctor.logo.data, format: doctor.logo.format }} style={{ width: 48, height: 48, objectFit: 'contain' }} />}
                <View style={{ flex: 1 }}>
                  <Txt style={[styles.clinicName, { color: accent }]}>{doctor.clinicName}</Txt>
                  <Txt style={styles.doctorName}>{`Dr. ${doctor.name}`}</Txt>
                  {doctor.qualifications && <Txt style={styles.small}>{doctor.qualifications}</Txt>}
                  {registration && <Txt style={styles.small}>{registration}</Txt>}
                  {doctor.address && <Txt style={styles.small}>{doctor.address}</Txt>}
                  {doctor.phone && <Txt style={styles.small}>{`Tel: ${doctor.phone}`}</Txt>}
                </View>
              </View>
              <View style={{ textAlign: 'right' }}>
                <Text style={{ fontSize: 9, color: '#64748b' }}>{`Date: ${visit.dateText}`}</Text>
              </View>
            </View>
          </>
        ) : (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 14 }}>
            <Text style={{ fontSize: 22, fontWeight: 700, color: accent }}>Rx</Text>
            <Text style={{ fontSize: 9, color: '#64748b' }}>{`Date: ${visit.dateText}`}</Text>
          </View>
        )}

        {/* Patient */}
        <View style={styles.patientRow}>
          <View style={styles.patientField}>
            <Text style={styles.fieldLabel}>PATIENT NAME</Text>
            <Txt style={styles.fieldValue}>{patient.name}</Txt>
          </View>
          {patient.age ? (
            <View style={styles.patientField}>
              <Text style={styles.fieldLabel}>AGE</Text>
              <Text style={styles.fieldValue}>{patient.age}</Text>
            </View>
          ) : null}
          {patient.gender ? (
            <View style={styles.patientField}>
              <Text style={styles.fieldLabel}>GENDER</Text>
              <Text style={styles.fieldValue}>{patient.gender}</Text>
            </View>
          ) : null}
          {/* On record for the doctor: whether the patient was seen in person or by phone or video */}
          {visit.consultationType?.trim() ? (
            <View style={styles.patientField}>
              <Text style={styles.fieldLabel}>CONSULTATION TYPE</Text>
              <Txt style={styles.fieldValue}>{visit.consultationType.trim()}</Txt>
            </View>
          ) : null}
        </View>

        {/* What was found, with the vitals as a small table on the right. Only what was filled in: no empty headings */}
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <View style={{ flex: 1 }}>
            {visit.chiefComplaint?.trim() ? (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.sectionTitle}>Chief Complaint</Text>
                <Txt style={{ fontSize: 10, color: '#475569' }}>{visit.chiefComplaint.trim()}</Txt>
              </View>
            ) : null}
            {prescription.history?.trim() ? (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.sectionTitle}>History</Text>
                <Txt style={{ fontSize: 10, color: '#475569' }}>{prescription.history.trim()}</Txt>
              </View>
            ) : null}
            {prescription.investigationsDone?.trim() ? (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.sectionTitle}>Investigations Done</Text>
                <Txt style={{ fontSize: 10, color: '#475569' }}>{prescription.investigationsDone.trim()}</Txt>
              </View>
            ) : null}
            {prescription.onExamination?.trim() ? (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.sectionTitle}>On Examination (O/E)</Text>
                <Txt style={{ fontSize: 10, color: '#475569' }}>{prescription.onExamination.trim()}</Txt>
              </View>
            ) : null}
          </View>
          {vitals.length > 0 ? (
            <View style={styles.vitals} wrap={false}>
              <Text style={[styles.vitalsTitle, { backgroundColor: accent }]}>Vitals</Text>
              {vitals.map((v, i) => (
                <View key={v.label} style={[styles.vitalsRow, i > 0 ? { borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: '#e2e8f0' } : {}]}>
                  <Text style={{ width: '45%', fontSize: 9, color: '#64748b' }}>{v.label}</Text>
                  <Txt style={{ width: '55%', fontSize: 9, fontWeight: 700 }}>{v.value}</Txt>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {prescription.diagnosis ? (
          <View style={styles.diagnosisBox}>
            <Text style={{ fontSize: 8, color: accent, marginBottom: 2 }}>DIAGNOSIS</Text>
            <Txt style={{ fontSize: 11, fontWeight: 700, color: accent }}>{prescription.diagnosis}</Txt>
          </View>
        ) : null}

        {/* Medicines */}
        {prescription.medicines.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Prescribed Medicines</Text>
            <View style={[styles.medHeader, { backgroundColor: accent }]} wrap={false}>
              <Text style={[styles.medHeaderCell, styles.col1]}>Medicine</Text>
              <Text style={[styles.medHeaderCell, styles.col2]}>Dosage</Text>
              <Text style={[styles.medHeaderCell, styles.col3]}>Frequency</Text>
              <Text style={[styles.medHeaderCell, styles.col4]}>Duration</Text>
              <Text style={[styles.medHeaderCell, styles.col5]}>Instructions</Text>
            </View>
            {prescription.medicines.map((med, i) => <MedicineRow key={i} med={med} index={i} />)}
          </View>
        )}

        {prescription.investigations?.trim() ? (
          <View style={styles.section} wrap={false}>
            <Text style={styles.sectionTitle}>Advised Investigations</Text>
            <Txt style={{ fontSize: 10 }}>{prescription.investigations.trim()}</Txt>
          </View>
        ) : null}

        {adviceLines.length > 0 ? (
          <View style={styles.section} wrap={false}>
            <Text style={styles.sectionTitle}>Advice</Text>
            {adviceLines.map((line, i) => {
              // Advice the doctor typed as "1. ..." keeps its own number instead of getting a bullet as well.
              const m = line.match(/^(\d+[.)])\s+([\s\S]*)$/)
              return (
                <View key={i} style={{ flexDirection: 'row', marginBottom: 2 }}>
                  <Text style={{ width: m ? 16 : 12, fontSize: 10 }}>{m ? m[1] : '•'}</Text>
                  <Txt style={{ flex: 1, fontSize: 10 }}>{m ? m[2] : line}</Txt>
                </View>
              )
            })}
          </View>
        ) : null}

        {prescription.notes ? (
          <View style={styles.notes}>
            <Text style={{ fontSize: 8, color: '#713f12', fontWeight: 700, marginBottom: 3 }}>INSTRUCTIONS / NOTES</Text>
            <Txt style={{ fontSize: 9, color: '#713f12' }}>{prescription.notes}</Txt>
          </View>
        ) : null}

        {prescription.followUpText ? (
          <View style={[styles.diagnosisBox, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]} wrap={false}>
            <Text style={{ fontSize: 8, color: accent }}>FOLLOW-UP VISIT</Text>
            <Text style={{ fontSize: 11, fontWeight: 700, color: accent }}>{prescription.followUpText}</Text>
          </View>
        ) : null}

        {/* Signature: the picture (when uploaded) above the doctor's name, qualifications and registration number */}
        <View style={{ marginTop: 12, alignItems: 'flex-end' }} wrap={false}>
          {doctor.signature && (
            <Image src={{ data: doctor.signature.data, format: doctor.signature.format }} style={{ width: 130, height: 34, objectFit: 'contain', marginBottom: 2 }} />
          )}
          <View style={{ paddingTop: 4, fontSize: 9, textAlign: 'right' }}>
            <Txt style={{ fontWeight: 700 }}>{`Dr. ${doctor.name}`}</Txt>
            {(doctor.qualifications || (!ownBranding && registration)) && (
              <Txt style={{ fontSize: 8, color: '#64748b' }}>{[doctor.qualifications, !ownBranding ? registration : ''].filter(Boolean).join('  |  ')}</Txt>
            )}
          </View>
        </View>

        {ownBranding && (
          <View style={styles.footer} fixed>
            <Txt style={styles.footerText}>{`Generated by ${doctor.clinicName}`}</Txt>
            <Text style={styles.footerText}>{`Prescription ID: ${prescription.id.slice(0, 8).toUpperCase()}`}</Text>
          </View>
        )}
      </Page>
    </Document>
  )
}

import { Document, Image, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import { fmtDate, groupsFor, type Group } from '../lib/data';
import { CHECKLIST_LABEL, ORDER_TYPE_LABEL, type MaintenanceOrder } from '../types/maintenance';

export interface ReportData {
  order: MaintenanceOrder;
  client: string;
  equipment: string;
  catalog: Group[];
  photos: { src: string; phase: string; caption: string }[];
  signatures: { tech?: string; client?: string };
}

const c = StyleSheet.create({
  page: { padding: 32, paddingBottom: 48, fontSize: 9, fontFamily: 'Helvetica', color: '#0f172a' },
  head: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 2, borderBottomColor: '#4d7c0f', paddingBottom: 8 },
  brand: { fontSize: 20, fontFamily: 'Helvetica-Bold', color: '#4d7c0f' },
  doc: { fontSize: 13, fontFamily: 'Helvetica-Bold', textAlign: 'right' },
  box: { marginTop: 10, borderWidth: 1, borderColor: '#cbd5e1', padding: 8 },
  h: { marginTop: 10, marginBottom: 3, padding: 4, backgroundColor: '#ecfccb', fontFamily: 'Helvetica-Bold' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2, borderBottomWidth: 0.5, borderBottomColor: '#e2e8f0' },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  photo: { width: 165, height: 125, objectFit: 'contain' },
  signs: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 24 },
  sign: { width: 220, borderTopWidth: 1, paddingTop: 4 },
  foot: { position: 'absolute', bottom: 20, left: 32, right: 32, flexDirection: 'row', justifyContent: 'space-between', fontSize: 8, color: '#64748b' },
});

const Block = ({ title, text }: { title: string; text: string | null }) =>
  text ? <View><Text style={c.h}>{title}</Text><Text>{text}</Text></View> : null;

function Report({ order: o, client, equipment, catalog, photos, signatures }: ReportData) {
  return (
    <Document title={o.doc_number ?? 'Borrador'}>
      <Page size="LETTER" style={c.page}>
        <View style={c.head}>
          <View>
            <Text style={c.brand}>TecniExpress</Text>
            <Text>Informe de mantenimiento: {ORDER_TYPE_LABEL[o.order_type]}</Text>
          </View>
          <View>
            <Text style={c.doc}>{o.doc_number ?? 'BORRADOR'}</Text>
            <Text style={{ textAlign: 'right' }}>{fmtDate(o.performed_at)}</Text>
            {o.status === 'VOIDED' && <Text style={{ textAlign: 'right', color: '#dc2626' }}>ANULADA</Text>}
          </View>
        </View>
        <View style={c.box}>
          <Text>Técnico: {o.technician_name}  {o.technician_email ?? ''}  {o.technician_phones.join(' / ')}</Text>
          <Text>Cliente: {client}    Responsable: {o.responsible_name ?? '-'}</Text>
          <Text>Equipo: {equipment}</Text>
          <Text>Marca: {o.equipment_brand ?? '-'}    Modelo: {o.equipment_model ?? '-'}    Serie: {o.equipment_serial ?? '-'}    Horómetro: {o.hour_meter ?? '-'}</Text>
        </View>
        <Block title="Falla" text={o.failure_description} />
        <Block title="Correctivo" text={o.corrective_action} />
        {o.order_type !== 'CORRECTIVE' && groupsFor(catalog, o.order_type).map((g) => {
          const items = g.items.filter((i) => o.checklist_data[g.code]?.[i.code]);
          if (!items.length) return null;
          return (
            <View key={g.id}>
              <Text style={c.h} minPresenceAhead={30}>{g.name}</Text>
              {items.map((i) => {
                const e = o.checklist_data[g.code]![i.code]!;
                return (
                  <View key={i.id} style={c.row} wrap={false}>
                    <Text style={{ width: '45%' }}>{i.name}</Text>
                    <Text style={{ width: '33%', color: '#475569' }}>{e.comment ?? ''}</Text>
                    <Text style={{ width: '20%', fontFamily: 'Helvetica-Bold', color: e.value === 'R' ? '#dc2626' : e.value === 'A' ? '#b45309' : '#0f172a' }}>
                      {CHECKLIST_LABEL[e.value]}
                    </Text>
                  </View>
                );
              })}
            </View>
          );
        })}
        <Block title="Observaciones" text={o.observations} />
        {['BEFORE', 'AFTER', 'GENERAL'].map((phase) => {
          const list = photos.filter((p) => p.phase === phase);
          if (!list.length) return null;
          return (
            <View key={phase}>
              <Text style={c.h} minPresenceAhead={140}>{phase === 'BEFORE' ? 'ANTES' : phase === 'AFTER' ? 'DESPUÉS' : 'FOTOS'}</Text>
              <View style={c.photos}>
                {list.map((p, i) => <View key={i} wrap={false}><Image style={c.photo} src={p.src} /><Text>{p.caption}</Text></View>)}
              </View>
            </View>
          );
        })}
        <View style={c.signs} wrap={false}>
          {([['Firma técnico', signatures.tech], ['Firma cliente', signatures.client]] as const).map(([label, src]) => (
            <View key={label}>
              {src ? <Image src={src} style={{ width: 220, height: 70, objectFit: 'contain' }} /> : <View style={{ height: 70 }} />}
              <Text style={c.sign}>{label}</Text>
            </View>
          ))}
        </View>
        <View style={c.foot} fixed>
          <Text>ID {o.trace_hash}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export const buildPdf = (data: ReportData) => pdf(<Report {...data} />).toBlob();

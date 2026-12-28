// =========================
// DETAIL GOAL - semua lembar (sheet) dari halaman detail: tambah/ubah pos, jenis anak, termin, Hari-H, impor, tautkan, catat pembayaran
// Dipecah dari GoalDetailPage.jsx (< 350 baris per file). vSheet = { type, node?, vNew?, nAmount?, sNote? }
// =========================
import Sheet from '../../../shared/Sheet.jsx'
import { t } from '../../../i18n/index.js'
import TransactionForm from '../../transactions/TransactionForm.jsx'
import ItemForm from './ItemForm.jsx'
import { TermsForm } from './Terms.jsx'
import ImportSheet from './ImportSheet.jsx'
import LinkSheet from './LinkSheet.jsx'
import { ChildKindSheet, EventSheet } from './GoalDetailParts.jsx'

export default function GoalSheets({ vSheet, setSheet, vData, aFlat, vOptions, done }) {
  return (
    <>
  {vSheet?.type === 'add' && <ItemForm vData={vData} vNew={vSheet.vNew} aFlat={aFlat} onClose={() => setSheet(null)} onSaved={done} />}
  {vSheet?.type === 'edit' && <ItemForm vData={vData} vNode={vSheet.node} aFlat={aFlat} onClose={() => setSheet(null)} onSaved={done} />}
  {vSheet?.type === 'addChild' && (
    <ChildKindSheet
      vNode={vSheet.node}
      onPick={(sKind) => setSheet({ type: 'add', vNew: { kind: sKind, parentId: vSheet.node.ItemId } })}
      onClose={() => setSheet(null)}
    />
  )}
  {vSheet?.type === 'terms' && <TermsForm v={vSheet.node} vData={vData} onClose={() => setSheet(null)} onSaved={done} />}
  {vSheet?.type === 'event' && <EventSheet vData={vData} onClose={() => setSheet(null)} onSaved={done} />}
  {vSheet?.type === 'import' && <ImportSheet vData={vData} onClose={() => setSheet(null)} onDone={done} />}
  {vSheet?.type === 'link' && (
    <LinkSheet vData={vData} aFlat={aFlat} iTarget={vSheet.node?.ItemId} onClose={() => setSheet(null)} onSaved={done} />
  )}
  {vSheet?.type === 'pay' && vOptions && (
    <Sheet sTitle={`${t('recordPayment')} · ${vSheet.node.Name}`} onClose={() => setSheet(null)} sWidth="sm:max-w-xl" bStatic>
      <TransactionForm
        vOptions={vOptions}
        vPreset={{ goalId: vData.GoalId, itemId: vSheet.node.ItemId, markDone: vSheet.node.Kind === 'ITEM', amount: vSheet.nAmount != null ? Math.round(vSheet.nAmount) : Math.round(Math.max(0, vSheet.node.PerPerson?.find((p) => p.UserId === vData.People.find((x) => x.IsMe)?.UserId)?.Remaining ?? vSheet.node.Remaining)) || '', note: vSheet.sNote || vSheet.node.Name }}
        onSaved={done}
        onCancel={() => setSheet(null)}
      />
    </Sheet>
  )}
    </>
  )
}

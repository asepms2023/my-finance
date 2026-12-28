// =========================
// IMPORT EXCEL ANGGARAN GOAL (pop-up, tidak tertutup kalau klik di luar)
// 1 Unggah .xlsx -> 2 Cocokkan kolom (sheet, baris judul, kolom -> field; diingat per bentuk judul)
// -> 3 Periksa (baru / diperbarui / sama / error / dilewati) -> 4 Simpan
// Tidak ada yang dihapus; pembayaran tidak diimpor.
// =========================
import { useEffect, useMemo, useState } from 'react'
import { apiDownload, apiFetch } from '../../../shared/api.service.js'
import { Note } from '../../../shared/Explain.jsx'
import { formatRp } from '../../../shared/money.js'
import Sheet from '../../../shared/Sheet.jsx'
import { useToast } from '../../../shared/Toast.jsx'
import { t } from '../../../i18n/index.js'
import { aFIELDS, aSINGLE, guessField } from './importWords.js'

const sMAPKEY = 'myf.importMap:'
const readMap = (aHead) => {
  try {
    const s = window.localStorage.getItem(sMAPKEY + aHead.join('|'))
    return s ? JSON.parse(s) : null
  } catch {
    return null
  }
}
const saveMap = (aHead, aMap) => {
  try {
    window.localStorage.setItem(sMAPKEY + aHead.join('|'), JSON.stringify(aMap))
  } catch {
    /* penyimpanan browser tidak tersedia: tebakan dipakai lagi lain kali */
  }
}
const cellText = (v) => (v == null ? '' : String(v))
const vRES = {
  NEW: ['bg-success-soft text-success', 'impNew'],
  UPDATE: ['bg-info-soft text-link', 'impUpdate'],
  SAME: ['bg-sunken text-muted', 'impSame'],
  ERROR: ['bg-danger-soft text-danger', 'impError'],
  SKIP: ['bg-sunken text-faint', 'impSkip'],
}

// Konfigurasi bawaan = import anggaran. Persiapan memberi vCfg sendiri (endpoint, field, tebakan, kolom periksa).
const vBUDGET = {
  sBase: 'import',
  aFields: aFIELDS,
  aSingle: aSINGLE,
  guess: guessField,
  bPos: true,
  bSplit: true,
  sTitle: 'impTitle',
  aRules: ['impRule1', 'impRule2', 'impRule3'],
  sMapHint: 'impMapHint',
  sCheckHint: 'impCheckHint',
  hasName: (aMap) => aMap.includes('item') || aMap.includes('group') || aMap.includes('pos'),
  sNeedName: 'impNeedName',
  aCols: ['impResult', 'kindPos', 'kindGroup', 'colJenis', 'kindItem', 'itemBudget', 'itemEstimate', 'itemDeal', 'impNote'],
  aRight: [5, 6, 7],
  cells: (r) => [
    r.Pos || '–',
    r.Group || '–',
    r.Jenis || '–',
    <span key="i" className="font-medium text-ink">
      {r.Item || '—'}
      {r.Links?.length > 0 && <span className="ml-1 text-link">↗{r.Links.length > 1 ? r.Links.length : ''}</span>}
    </span>,
    r.Budget != null ? formatRp(r.Budget) : '–',
    r.Estimate != null ? formatRp(r.Estimate) : '–',
    r.Deal != null ? formatRp(r.Deal) : '–',
  ],
}

export default function ImportSheet({ vData, onClose, onDone, vCfg = vBUDGET }) {
  const toast = useToast()
  const [sStep, setStep] = useState('upload')
  const [sFile, setFile] = useState('')
  const [vIns, setIns] = useState(null)
  const [iSheet, setSheet] = useState(0)
  const [iHead, setHead] = useState(0)
  const [aMap, setMap] = useState([])
  const [sPos, setPos] = useState('')
  const [vPrev, setPrev] = useState(null)
  const [sShow, setShow] = useState('ALL')
  const [bBusy, setBusy] = useState(false)
  const [sErr, setErr] = useState('')

  // kunci ingatan pemetaan kolom: anggaran memakai judul kolom saja (kompatibel versi lama)
  const mapKey = (aH) => (vCfg.sBase === 'import' ? aH : [vCfg.sBase, ...aH])
  const vSheet = vIns?.Sheets[iSheet]
  const aHead = useMemo(() => (vSheet ? vSheet.Rows[iHead].map(cellText) : []), [vSheet, iHead])
  const vPartner = vData.People.find((p) => !p.IsMe)

  function pickHead(vS, nHead) {
    const aH = vS.Rows[nHead].map(cellText)
    setHead(nHead)
    setMap(readMap(mapKey(aH)) || aH.map((h) => vCfg.guess(h) || 'ignore'))
  }
  function pickSheet(i, vI = vIns) {
    setSheet(i)
    pickHead(vI.Sheets[i], vI.Sheets[i].HeaderRow)
  }

  // template bawaan (kosong + 3 contoh dummy). Mode demo: boleh dipakai, tidak boleh diunduh.
  const bAgenda = vCfg.sBase !== 'import'
  const [vTpl, setTpl] = useState(null)
  useEffect(() => {
    apiFetch(`/goals/${vData.GoalId}/templates`).then(setTpl).catch(() => setTpl(null))
  }, [vData.GoalId])
  async function applyTemplate(sCode) {
    if (bBusy) return
    setErr('')
    setFile(t('tpl' + sCode))
    setBusy(true)
    try {
      const d = await apiFetch(`/goals/${vData.GoalId}/${vCfg.sBase}/inspect`, { sMethod: 'POST', vBody: { template: sCode } })
      setIns(d)
      pickSheet(d.Suggested, d)
      setStep('map')
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }
  async function downloadTemplate(sCode) {
    try {
      const sName = await apiDownload(`/goals/${vData.GoalId}/templates/${sCode}/download`, 'template.xlsx')
      toast.success(t('downloadedName', { name: sName }))
    } catch (x) {
      toast.error(x.message)
    }
  }

  const [bDrag, setDrag] = useState(false)
  async function upload(e) {
    const f = e.target.files?.[0]
    e.target.value = '' // file yang sama bisa dipilih lagi
    if (f) await read(f)
  }
  // seret & lepas file ke kotak unggah
  function drop(e) {
    e.preventDefault()
    setDrag(false)
    const f = e.dataTransfer.files?.[0]
    if (!f) return
    if (!/\.xlsx$/i.test(f.name)) return setErr(t('impOnlyXlsx'))
    read(f)
  }
  async function read(f) {
    if (bBusy) return
    setErr('')
    setFile(f.name)
    setBusy(true)
    try {
      const sB64 = await new Promise((ok, bad) => {
        const r = new FileReader()
        r.onload = () => ok(String(r.result).split(',')[1] || '')
        r.onerror = bad
        r.readAsDataURL(f)
      })
      const d = await apiFetch(`/goals/${vData.GoalId}/${vCfg.sBase}/inspect`, { sMethod: 'POST', vBody: { file: sB64 } })
      setIns(d)
      pickSheet(d.Suggested, d)
      setStep('map')
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  // baris data -> objek field (split dibalik kalau judul kolomnya menyebut nama pasangan)
  const aRows = useMemo(() => {
    if (!vSheet) return []
    const iSplit = aMap.indexOf('split')
    // judul kolom "Ditanggung Anti %": persennya milik pasangan
    const aTok = vPartner ? vPartner.Name.toLowerCase().replace(/\./g, '').split(/\s+/).filter((x) => x.length >= 3) : []
    const bInvert = vCfg.bSplit && iSplit >= 0 && aTok.some((x) => aHead[iSplit].toLowerCase().includes(x))
    return vSheet.Rows.slice(iHead + 1)
      .map((r, i) => {
        const v = { _row: iHead + i + 2, link: [] }
        r.forEach((x, j) => {
          const f = aMap[j]
          if (!f || f === 'ignore' || x == null || x === '') return
          if (f === 'link') v.link.push(x)
          else if (f === 'note' && v.note) v.note = `${v.note} · ${x}`
          else v[f] = x
        })
        if (bInvert && v.split != null) v._splitPartner = true // dibalik di server: persen milik pasangan
        return v
      })
      .filter((v) => Object.keys(v).length > 2 || v.link.length)
  }, [vSheet, iHead, aMap, aHead, vPartner, vCfg.bSplit])

  const bHasPos = aMap.includes('pos')
  const bHasName = vCfg.hasName(aMap)
  const aDup = vCfg.aSingle.filter((f) => aMap.filter((x) => x === f).length > 1)

  async function check() {
    setErr('')
    setBusy(true)
    try {
      saveMap(mapKey(aHead), aMap)
      setPrev(await apiFetch(`/goals/${vData.GoalId}/${vCfg.sBase}/preview`, { sMethod: 'POST', vBody: { rows: aRows, defaultPos: sPos || null } }))
      setShow('ALL')
      setStep('check')
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    setBusy(true)
    try {
      const d = await apiFetch(`/goals/${vData.GoalId}/${vCfg.sBase}/apply`, { sMethod: 'POST', vBody: { rows: aRows, defaultPos: sPos || null } })
      if (d.Failed.length) toast.error(t('impSavedSomeFailed', { n: d.New + d.Updated, f: d.Failed.length, rows: d.Failed.map((x) => x.Row).join(', ') }))
      else toast.success(t('impSaved', { n: d.New, u: d.Updated }))
      onDone()
    } catch (x) {
      setErr(x.message)
      setBusy(false)
    }
  }

  const why = (r) => {
    if (r.Result === 'UPDATE') return r.Changes.map((c) => t(`${vCfg.sFieldPrefix || 'impF_'}${c.Field}`)).join(', ')
    if (r.Result === 'NEW' && r.Missing?.length) return t('impWillCreate', { names: r.Missing.join(', ') })
    if (!r.Why) return ''
    if (r.Why === 'badValue') return t('impBadValue', { cols: r.Cols.map((c) => t(`${vCfg.sFieldPrefix || 'impF_'}${c}`)).join(', ') })
    if (r.Why === 'dupInFile') return t('impDupInFile', { row: r.First })
    if (r.Why === 'parentIsItem') return t('impParentIsItem', { name: r.Parent })
    if (r.Why === 'noTitle') return t('impWhy_noTitle')
    return t(`impWhy_${r.Why}`)
  }
  const nSave = vPrev ? (vPrev.Count.NEW || 0) + (vPrev.Count.UPDATE || 0) : 0
  const aShown = vPrev ? vPrev.Rows.filter((r) => sShow === 'ALL' || r.Result === sShow) : []
  const aSteps = ['impStepUpload', 'impStepMap', 'impStepCheck', 'impStepSave']
  const nStep = { upload: 0, map: 1, check: 2 }[sStep]

  return (
    <Sheet sTitle={t(vCfg.sTitle, { name: vData.Name })} onClose={onClose} sWidth="sm:max-w-5xl" bStatic>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {aSteps.map((s, i) => (
            <span key={s} className="flex items-center gap-1.5">
              {i > 0 && <span className="text-faint">›</span>}
              <span className={`rounded-full px-2.5 py-0.5 font-semibold ${i === nStep ? 'bg-accent text-white' : i < nStep ? 'bg-accent-soft text-accent' : 'border border-line text-muted'}`}>
                {i + 1} {t(s)}
                {i < nStep ? ' ✓' : ''}
              </span>
            </span>
          ))}
          {sFile && <span className="ml-auto text-muted">{sFile}</span>}
        </div>

        {sStep === 'upload' && (
          <div className="space-y-3">
            <label
              onDragOver={(e) => (e.preventDefault(), setDrag(true))}
              onDragLeave={() => setDrag(false)}
              onDrop={drop}
              className={`block cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center hover:bg-sunken/50 ${bDrag ? 'border-accent bg-accent-soft/50' : 'border-line-strong'}`}
            >
              <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={upload} disabled={bBusy} />
              <p className="font-semibold text-heading">{bBusy ? t('impReading') : t('impPick')}</p>
              <p className="mt-1 text-xs text-muted">{t('impPickHint')}</p>
            </label>
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
              {vCfg.aRules.map((k) => (
                <li key={k}>{t(k)}</li>
              ))}
            </ul>
            {vTpl && (
              <div className="rounded-xl border border-line p-3">
                <p className="font-semibold text-heading">{t('tplTitle')}</p>
                <Note className="mt-1 text-xs text-muted" sTitle={t('howToRead')}>
                  {t('tplIntro')} {bAgenda ? t('tplAgendaHint') : t('tplEduHint')}
                  <span className="mt-1 block">{t('tplFlow')}</span>
                </Note>
                <ul className="mt-2 divide-y divide-line">
                  {vTpl.Templates.filter((x) => x.Code !== 'BLANK' && (!bAgenda || x.Agenda > 0)).map((x) => (
                    <li key={x.Code} className="flex flex-wrap items-center gap-2 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-ink">{t('tpl' + x.Code)}</span>
                        <span className="block text-xs text-muted">
                          {bAgenda ? t('tplAgendaCount', { n: x.Agenda }) : t('tplCount', { pos: x.Pos, items: x.Items })} · {t('tplDummy')}
                        </span>
                      </span>
                      <button type="button" className="btn btn-sm" disabled={bBusy} onClick={() => applyTemplate(x.Code)}>{t('tplUse')}</button>
                      {vTpl.CanDownload && (
                        <button type="button" className="btn btn-sm" onClick={() => downloadTemplate(x.Code)}>{t('tplDownload')}</button>
                      )}
                    </li>
                  ))}
                </ul>
                {vTpl.CanDownload ? (
                  <button type="button" className="mt-1 text-sm text-link hover:underline" onClick={() => downloadTemplate('BLANK')}>
                    {t('tplBlank')}
                  </button>
                ) : (
                  <p className="mt-1 text-xs text-muted">{t('demoNoDownload')}</p>
                )}
              </div>
            )}
          </div>
        )}

        {sStep === 'map' && vSheet && (
          <div className="space-y-3">
            <div className={`grid gap-3 ${vCfg.bPos ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
              <label className="block">
                <span className="font-medium text-body">{t('impSheet')}</span>
                <select className="mt-1 w-full input" value={iSheet} onChange={(e) => pickSheet(Number(e.target.value))}>
                  {vIns.Sheets.map((s, i) => (
                    <option key={s.Name} value={i}>{s.Name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-medium text-body">{t('impHeaderRow')}</span>
                <select className="mt-1 w-full input" value={iHead} onChange={(e) => pickHead(vSheet, Number(e.target.value))}>
                  {vSheet.Rows.slice(0, 60).map((r, i) => {
                    const s = r.filter((x) => x != null).slice(0, 3).map(cellText).join(' · ')
                    return s ? (
                      <option key={i} value={i}>
                        {t('impRowN', { n: i + 1 })}: {s.slice(0, 50)}
                      </option>
                    ) : null
                  })}
                </select>
                <span className="mt-1 block text-xs text-muted">{t('impHeaderHint')}</span>
              </label>
              {vCfg.bPos && (
              <label className="block">
                <span className="font-medium text-body">{bHasPos ? t('impPosEmpty') : t('impPosAll')}</span>
                <input className="mt-1 w-full input" list="imp-pos" value={sPos} onChange={(e) => setPos(e.target.value)} placeholder={t('impPosPlaceholder')} maxLength={80} />
                <datalist id="imp-pos">
                  {vData.Items.map((p) => (
                    <option key={p.ItemId} value={p.Name} />
                  ))}
                </datalist>
                <span className="mt-1 block text-xs text-muted">{bHasPos ? t('impPosEmptyHint') : t('impPosAllHint')}</span>
              </label>
              )}
            </div>
            <div className="max-h-[45vh] overflow-auto rounded-xl border border-line">
              <table className="w-full text-sm">
                <thead className="thead-acc sticky top-0 text-xs">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">{t('impColFile')}</th>
                    <th className="px-3 py-2 text-left font-semibold">{t('impColAs')}</th>
                    <th className="px-3 py-2 text-left font-semibold">{t('impColSample')}</th>
                  </tr>
                </thead>
                <tbody>
                  {aHead.map((h, j) => (
                    <tr key={j} className="border-t border-line">
                      <td className="px-3 py-1.5 font-medium text-ink">{h || <span className="text-faint">{t('impNoName', { n: j + 1 })}</span>}</td>
                      <td className="px-3 py-1.5">
                        <select
                          className={`w-full input !py-1 ${aDup.includes(aMap[j]) ? '!border-danger' : ''}`}
                          value={aMap[j] || 'ignore'}
                          onChange={(e) => setMap((a) => a.map((x, k) => (k === j ? e.target.value : x)))}
                        >
                          {vCfg.aFields.map((f) => (
                            <option key={f} value={f}>{t(`${vCfg.sFieldPrefix || 'impF_'}${f}`)}</option>
                          ))}
                        </select>
                      </td>
                      <td className="max-w-[260px] truncate px-3 py-1.5 text-xs text-muted">
                        {cellText(vSheet.Rows.slice(iHead + 1).find((r) => r[j] != null)?.[j])}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="rounded-lg bg-sunken px-3 py-2 text-xs text-muted">{t(vCfg.sMapHint)}</p>
            {aDup.length > 0 && <p className="text-xs text-danger">{t('impDupField', { names: aDup.map((f) => t(`${vCfg.sFieldPrefix || 'impF_'}${f}`)).join(', ') })}</p>}
            {!bHasName && <p className="text-xs text-danger">{t(vCfg.sNeedName)}</p>}
            {vCfg.bPos && !bHasPos && !sPos.trim() && <p className="text-xs text-warning">{t('impNeedPos')}</p>}
          </div>
        )}

        {sStep === 'check' && vPrev && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {['ALL', 'NEW', 'UPDATE', 'SAME', 'ERROR', 'SKIP'].map((k) =>
                k === 'ALL' || vPrev.Count[k] ? (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setShow(k)}
                    aria-pressed={sShow === k}
                    className={`rounded-full px-2.5 py-1 font-semibold ${sShow === k ? 'ring-2 ring-accent' : ''} ${k === 'ALL' ? 'border border-line' : vRES[k][0]}`}
                  >
                    {k === 'ALL' ? t('impAll', { n: vPrev.Rows.length }) : `${vPrev.Count[k]} ${t(vRES[k][1])}`}
                  </button>
                ) : null,
              )}
            </div>
            <p className="rounded-lg bg-sunken px-3 py-2 text-xs text-muted">{t(vCfg.sCheckHint)}</p>
            <div className="max-h-[48vh] overflow-auto rounded-xl border border-line">
              <table className="w-full min-w-[860px] text-xs">
                <thead className="thead-acc sticky top-0">
                  <tr>
                    {vCfg.aCols.map((s, i) => (
                      <th key={s} className={`px-2 py-2 font-semibold whitespace-nowrap ${vCfg.aRight.includes(i) ? 'text-right' : 'text-left'}`}>{t(s)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {aShown.map((r) => (
                    <tr key={r.Row} className="border-t border-line align-top">
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${vRES[r.Result][0]}`}>{t(vRES[r.Result][1])}</span>
                        <span className="ml-1 text-faint">#{r.Row}</span>
                      </td>
                      {vCfg.cells(r, vData).map((c, i) => (
                        <td key={i} className={`px-2 py-1.5 ${vCfg.aRight.includes(i + 1) ? 'text-right tabular-nums' : ''}`}>{c}</td>
                      ))}
                      <td className={`px-2 py-1.5 ${r.Result === 'ERROR' ? 'text-danger' : 'text-muted'}`}>{why(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {vPrev.Count.ERROR > 0 && <p className="text-xs text-danger">{t('impErrorsNote', { n: vPrev.Count.ERROR })}</p>}
          </div>
        )}

        {sErr && <p className="text-sm text-danger">{sErr}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {sStep === 'upload' && (
            <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
          )}
          {sStep === 'map' && (
            <>
              <button type="button" className="btn btn-primary" disabled={bBusy || !bHasName || aDup.length > 0 || !aRows.length} onClick={check}>
                {bBusy ? t('impChecking') : t('impToCheck', { n: aRows.length })}
              </button>
              <button type="button" className="btn" onClick={() => (setStep('upload'), setIns(null), setFile(''))}>{t('back')}</button>
            </>
          )}
          {sStep === 'check' && (
            <>
              <button type="button" className="btn btn-primary" disabled={bBusy || nSave === 0} onClick={save}>
                {bBusy ? t('saving') : nSave ? t('impSaveN', { n: nSave }) : t('impNothing')}
              </button>
              <button type="button" className="btn" onClick={() => setStep('map')} disabled={bBusy}>{t('back')}</button>
            </>
          )}
        </div>
      </div>
    </Sheet>
  )
}

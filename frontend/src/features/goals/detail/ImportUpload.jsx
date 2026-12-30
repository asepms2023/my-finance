// =========================
// IMPOR EXCEL - langkah 1: pilih / seret file, aturan isi, dan template contoh (data dummy)
// Dipecah dari ImportSheet.jsx (< 350 baris per file)
// =========================
import { t } from '../../../i18n/index.js'
import { Note } from '../../../shared/Explain.jsx'
import { useDemo } from '../../../shared/demo.js'
import { DemoLocked } from '../../../shared/DemoParts.jsx'

export default function UploadStep({ vCfg, bBusy, bDrag, setDrag, drop, upload, vTpl, bAgenda, applyTemplate, downloadTemplate }) {
  const bDemo = useDemo() // demo: unggah file sendiri dimatikan, template contoh tetap bisa dipakai
  return (
    <div className="space-y-3">
      {bDemo ? (
        <DemoLocked sText={t('demoNoUpload')} />
      ) : (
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
      )}
      {!bDemo && (
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
        {vCfg.aRules.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
      )}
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
  
  )
}

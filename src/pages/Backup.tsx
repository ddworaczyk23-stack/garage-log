import { useState } from 'preact/hooks'
import { db } from '../db/db'
import {
  downloadBackup,
  exportGarage,
  importGarage,
  readBackupFile,
  serializeBackupToJson,
} from '../db/backup'
import { backupFilename, preRestoreFilename, summarizeBackup, validateBackup, type BackupFile } from '../domain/backup'
import { formatShortDate, localDateISO } from '../domain/format'
import { useQuery } from '../db/useQuery'
import { ConfirmButton, PageHeader } from '../components/ui'
import { Reveal } from '../components/motion/Reveal'

type Notice = { kind: 'success' | 'error'; text: string } | null

// Backup & restore (Milestone 8). Two independent flows on one screen:
//   • Export  → build a single portable JSON, trigger a download.
//   • Restore → pick a file, validate it, PREVIEW its contents, and only on an
//               explicit confirm REPLACE the whole local database with it.
// Nothing here touches reminder math, templates, or ranking.
export function Backup() {
  const lastBackup = useQuery(() => db.appMeta.get('lastBackupAt'))
  const lastBackupAt = typeof lastBackup?.value === 'string' ? lastBackup.value : null
  const [exporting, setExporting] = useState(false)
  const [exportNotice, setExportNotice] = useState<Notice>(null)

  const [pending, setPending] = useState<BackupFile | null>(null)
  const [fileName, setFileName] = useState('')
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreNotice, setRestoreNotice] = useState<Notice>(null)
  // Web only: a browser can't tell us whether the safety copy was really saved
  // (the download prompt can be cancelled), so the restore waits for a second,
  // explicit "I saved it" tap. The store app's share sheet reports cancels itself.
  const [safetyOffered, setSafetyOffered] = useState(false)

  async function onExport() {
    setExporting(true)
    setExportNotice(null)
    try {
      const backup = await exportGarage()
      if (!(await downloadBackup(serializeBackupToJson(backup), backupFilename(new Date())))) return
      await db.appMeta.put({ key: 'lastBackupAt', value: new Date().toISOString() })
      setExportNotice({
        kind: 'success',
        text: `Backup downloaded: ${backup.counts.vehicles} vehicles, ${backup.counts.events} events, ${backup.counts.documents} documents.`,
      })
    } catch (e) {
      setExportNotice({ kind: 'error', text: `Export failed: ${(e as Error).message}` })
    } finally {
      setExporting(false)
    }
  }

  async function onFile(e: Event) {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = '' // allow re-picking the same file
    setFileName(file?.name ?? '')
    setPending(null)
    setSafetyOffered(false)
    setRestoreError(null)
    setRestoreNotice(null)
    if (!file) return
    try {
      const raw = await readBackupFile(file)
      const result = validateBackup(raw, db.verno)
      if (!result.ok) {
        setRestoreError(result.error)
        return
      }
      setPending(result.backup)
    } catch {
      setRestoreError('Couldn’t read that file. It isn’t valid JSON.')
    }
  }

  async function onConfirmRestore() {
    if (!pending) return
    if (!safetyOffered) {
      setRestoring(true)
      setRestoreNotice(null)
      try {
        const snapshot = await exportGarage()
        if (!(await downloadBackup(serializeBackupToJson(snapshot), preRestoreFilename(new Date())))) {
          setRestoreNotice({
            kind: 'error',
            text: 'Restore cancelled: your current data wasn’t saved first, so nothing was changed.',
          })
          return
        }
        if (import.meta.env.MODE !== 'capacitor') {
          setSafetyOffered(true)
          setRestoreNotice({
            kind: 'success',
            text: 'Your current data was downloaded as a before-restore file. Check that it saved, then tap “I saved it, restore now”.',
          })
          return
        }
      } catch (e) {
        setRestoreNotice({ kind: 'error', text: `Couldn’t save a copy first: ${(e as Error).message}. Nothing was changed.` })
        return
      } finally {
        setRestoring(false)
      }
    }
    const when = new Date(pending.exportedAt).toLocaleString()
    setRestoring(true)
    setRestoreNotice(null)
    try {
      await importGarage(pending)
      setRestoreNotice({
        kind: 'success',
        text: `Restore complete. Local data replaced with the backup from ${when}.`,
      })
      setPending(null)
      setSafetyOffered(false)
    } catch (e) {
      setRestoreNotice({
        kind: 'error',
        text: `Restore failed: ${(e as Error).message}. Your existing data was left unchanged.`,
      })
    } finally {
      setRestoring(false)
    }
  }

  return (
    <section class="page">
      <a class="back-link" href="#/settings">
        ‹ Settings
      </a>
      <PageHeader title="Backup & restore">
        <p class="page-header-prose">Stored only on this device.</p>
      </PageHeader>

      <Reveal>
        <section class="card box">
          <div class="box-head"><h3>Export</h3><span class="box-key">{lastBackupAt ? `Last backup: ${formatShortDate(localDateISO(new Date(lastBackupAt)))}` : 'No backup yet'}</span></div>
          <div class="box-body">
          <p class="muted small">One file with everything, photos included.</p>
          <button class="btn btn-wide" onClick={onExport} disabled={exporting}>
            {exporting ? 'Preparing…' : 'Download backup'}
          </button>
          {exportNotice && (
            <p
              class={`notice notice-${exportNotice.kind}`}
              role={exportNotice.kind === 'error' ? 'alert' : 'status'}
            >
              {exportNotice.text}
            </p>
          )}
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section class="card box">
          <div class="box-head"><h3>Restore</h3></div>
          <div class="box-body">
          <p class="muted small">Replaces <strong>all data on this device</strong>. A copy of your current data is saved first.</p>

          <div class="admin-field">
            <span class="muted small">Backup file (.json)</span>
            <label class="file-picker">
              <input
                class="sr-only"
                type="file"
                accept="application/json,.json"
                onChange={onFile}
                disabled={restoring}
              />
              <span class="btn btn-secondary btn-wide file-picker-button">Choose backup file</span>
              <span class="file-picker-summary">{fileName || 'No file chosen'}</span>
            </label>
          </div>

          {restoreError && <p class="notice notice-error" role="alert">{restoreError}</p>}

          {pending && (
            <div class="restore-preview">
              <p class="muted small">
                Backup from <strong>{new Date(pending.exportedAt).toLocaleString()}</strong>{' '}
                (format v{pending.version}). Contents:
              </p>
              <ul class="restore-summary">
                {summarizeBackup(pending).map((row) => (
                  <li key={row.label}>
                    <span class="muted small">{row.label}</span>
                    <span>{row.count}</span>
                  </li>
                ))}
              </ul>
              <div class="form-actions">
                <ConfirmButton
                  class="btn btn-danger"
                  label={safetyOffered ? 'I saved it, restore now' : 'Replace all data & restore'}
                  confirmLabel={restoring ? 'Restoring…' : safetyOffered ? 'Yes, replace everything now' : 'Yes, save a copy first'}
                  busyLabel="Restoring…"
                  onConfirm={onConfirmRestore}
                />
                <button class="btn-link" type="button" onClick={() => { setPending(null); setSafetyOffered(false) }} disabled={restoring}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {restoreNotice && (
            <p
              class={`notice notice-${restoreNotice.kind}`}
              role={restoreNotice.kind === 'error' ? 'alert' : 'status'}
            >
              {restoreNotice.text}
            </p>
          )}
          </div>
        </section>
      </Reveal>
    </section>
  )
}

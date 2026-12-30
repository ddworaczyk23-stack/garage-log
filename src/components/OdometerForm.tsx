import { useState } from 'preact/hooks'
import { recordOdometerReading, updateOdometerReading } from '../db/events'
import { localDateISO, parseNumberInput } from '../domain/format'
import { ConfirmButton } from './ui'
import type { OdometerReading } from '../types'

interface Props {
  vehicleId: string
  existing?: OdometerReading
  onDone: (result: OdometerFormSaveResult) => void
  onCancel: () => void
  /** When editing: adds Delete at the end of the form. */
  onDelete?: () => Promise<void>
}

export interface OdometerFormSaveResult {
  miles: number
  editing: boolean
}

const todayISO = () => localDateISO(new Date())

export function OdometerForm({ vehicleId, existing, onDone, onCancel, onDelete }: Props) {
  const [date, setDate] = useState(existing?.date ?? todayISO())
  const [miles, setMiles] = useState(existing?.miles?.toString() ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e: Event) {
    e.preventDefault()
    if (saving) return
    const parsedMiles = parseNumberInput(miles)
    if (parsedMiles == null || parsedMiles < 0) {
      setError('Enter the current odometer reading in miles.')
      return
    }
    setError('')
    setSaving(true)
    try {
      if (existing) {
        await updateOdometerReading(existing.id, { date, miles: parsedMiles })
      } else {
        await recordOdometerReading(vehicleId, parsedMiles, date)
      }
      onDone({ miles: parsedMiles, editing: !!existing })
    } catch (err) {
      console.error('[OdometerForm]', err)
      setError('Something went wrong saving this reading. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form class="card event-form" onSubmit={submit}>
      <h3 class="card-title">{existing ? 'Edit' : 'Log'} odometer reading</h3>
      <div class="admin-when">
        <label class="admin-field">
          <span class="muted small">Date</span>
          <input type="date" value={date} onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
        </label>
        <label class="admin-field">
          <span class="muted small">Miles</span>
          <input
            type="number"
            inputMode="numeric"
            value={miles}
            onInput={(e) => setMiles((e.target as HTMLInputElement).value)}
          />
        </label>
      </div>
      {error && <p class="notice notice-error" role="alert">{error}</p>}
      {onDelete && (
        <div class="form-delete">
          <ConfirmButton class="btn btn-wide btn-delete" label="Delete this reading" confirmLabel="Yes, delete it" onConfirm={onDelete} />
        </div>
      )}
      <div class="form-actions">
        <button class="btn" type="submit" disabled={saving}>
          {saving ? 'Saving…' : existing ? 'Save changes' : 'Log reading'}
        </button>
        <button class="btn-link" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

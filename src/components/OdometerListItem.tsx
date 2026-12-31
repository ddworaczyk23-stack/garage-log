import { useState } from 'preact/hooks'
import { deleteOdometerReading } from '../db/events'
import { formatMiles, formatShortDate } from '../domain/format'
import { OdometerForm } from './OdometerForm'
import { Sheet } from './ui'
import { useDeleteRow } from '../motion/leave'
import type { OdometerReading } from '../types'

interface Props {
  vehicleId: string
  reading: OdometerReading
}

export function OdometerListItem({ vehicleId, reading }: Props) {
  const [editing, setEditing] = useState(false)
  const { row, remove, failed } = useDeleteRow(() => setEditing(false), () => deleteOdometerReading(reading.id))

  return (
    <li ref={row} class="box-row odometer-row">
      <span class="box-row-main">
        <span class="box-row-title">Mileage reading</span>
        <span class="muted small">
          {formatShortDate(reading.date)} · {reading.source === 'quick-log' ? 'manual reading' : 'from service log'}
        </span>
      </span>
      <span class="box-row-value">{formatMiles(reading.miles)}</span>
      <span class="row-actions">
        <button type="button" class="btn-link" aria-label={`Edit reading, ${formatShortDate(reading.date)}`} onClick={() => setEditing(true)}>
          Edit
        </button>
      </span>
      {failed && <span class="notice notice-error row-failed" role="alert">Couldn’t delete it. Please try again.</span>}
      {editing && (
        <Sheet eyebrow={formatShortDate(reading.date)} title="Edit odometer reading" onClose={() => setEditing(false)}>
          <OdometerForm
            vehicleId={vehicleId}
            existing={reading}
            onDone={() => setEditing(false)}
            onCancel={() => setEditing(false)}
            onDelete={remove}
          />
        </Sheet>
      )}
    </li>
  )
}

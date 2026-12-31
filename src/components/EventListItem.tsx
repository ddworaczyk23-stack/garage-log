import { useState } from 'preact/hooks'
import { useQuery } from '../db/useQuery'
import { deleteEvent } from '../db/events'
import { formatMiles, formatMoney, formatShortDate } from '../domain/format'
import { EventForm, loadEventDocs } from './EventForm'
import { Sheet } from './ui'
import { useDeleteRow } from '../motion/leave'
import { serviceHref } from '../domain/serviceHistory'
import { CATEGORY_LABELS, type MaintenanceCategory, type MaintenanceEvent } from '../types'
import { ChevronRightIcon, DocumentIcon } from './icons'

interface Props {
  vehicleId: string
  event: MaintenanceEvent
  /** Set on a service's own page, to that service: the page title already names
   * it, so each row leads with its date instead of repeating it. */
  onServicePage?: MaintenanceCategory
}

// One row in the maintenance/repair history list. "Edit" opens the shared
// EventForm (pre-filled) in the same bottom sheet as logging. No onChanged plumbing needed — Dexie's
// liveQuery already re-runs every dependent query (history list, reminders,
// documents) automatically whenever the underlying tables change.
export function EventListItem({ vehicleId, event, onServicePage }: Props) {
  const [editing, setEditing] = useState(false)
  const { row, remove, failed } = useDeleteRow(() => setEditing(false), () => deleteEvent(event.id))
  const docs = useQuery(() => (editing ? loadEventDocs(event) : Promise.resolve([])), [editing, event.id])

  const dateAndMiles = `${formatShortDate(event.date)} · ${formatMiles(event.odometerMiles)}`
  const plainTitle = onServicePage != null && event.title === CATEGORY_LABELS[onServicePage]
  const also = (event.additionalCategories ?? []).filter((c) => c !== onServicePage)

  return (
    <li ref={row} class="box-row event-row">
      <span class="box-row-main">
        {onServicePage == null ? (
          <a class="box-row-title list-row-link row-link" href={serviceHref(vehicleId, event.category)}>
            <span class="row-link-text">{event.title}</span><ChevronRightIcon class="row-link-arrow" />
          </a>
        ) : (
          <span class="box-row-title">{formatShortDate(event.date)}</span>
        )}
        <span class="muted small">{onServicePage == null ? dateAndMiles : formatMiles(event.odometerMiles)}</span>
        {onServicePage != null && !plainTitle && (
          <span class="muted small">
            {event.category === onServicePage ? event.title : `Done with ${event.title}`}
          </span>
        )}
        {event.documentIds.length > 0 && (
          <span class="muted small"><DocumentIcon class="clip-icon" /> {event.documentIds.length} {event.documentIds.length === 1 ? 'file' : 'files'}</span>
        )}
        {event.notes && <span class="muted small">{event.notes}</span>}
        {also.length > 0 && (
          <span class="also-tag-row">
            <span class="muted small">Also:</span>
            {also.map((c) => (
              <span key={c} class="doc-tag">{CATEGORY_LABELS[c]}</span>
            ))}
          </span>
        )}
      </span>
      {event.cost > 0 && <span class="box-row-value">{formatMoney(event.cost)}</span>}
      <span class="row-actions">
        <button type="button" class="btn-link" aria-label={`Edit ${event.title}, ${formatShortDate(event.date)}`} onClick={() => setEditing(true)}>
          Edit
        </button>
      </span>
      {failed && <span class="notice notice-error row-failed" role="alert">Couldn’t delete it. Please try again.</span>}
      {editing && (
        <Sheet
          eyebrow={formatShortDate(event.date)}
          title={`Edit ${event.kind === 'repair' ? 'repair' : 'service'}`}
          onClose={() => setEditing(false)}
        >
          <EventForm
            vehicleId={vehicleId}
            kind={event.kind}
            existing={event}
            existingDocs={docs ?? []}
            onDone={() => setEditing(false)}
            onCancel={() => setEditing(false)}
            onDelete={remove}
          />
        </Sheet>
      )}
    </li>
  )
}

import { useState } from 'preact/hooks'
import { shouldOfferReminders } from '../db/push'
import { useQuery } from '../db/useQuery'
import { RemindersOffer, RemindersOn, type RemindersStage } from './RemindersOffer'
import { SignInOffer } from './SignInOffer'

/** One offer at a time on Home, so they never pile up: reminders once there is
 *  a service to be reminded of, otherwise sign-in. */
export function HomeOffers({ hasHistory }: { hasHistory: boolean }) {
  const reminders = useQuery(() => shouldOfferReminders(hasHistory), [hasHistory])
  // Kept here: the answer is saved a moment before turning on finishes, and the
  // card must not swap for the next offer in between.
  const [stage, setStage] = useState<RemindersStage>('idle')
  if (stage === 'on') return <RemindersOn />
  if (reminders === undefined) return null
  return reminders || stage === 'busy' ? <RemindersOffer busy={stage === 'busy'} setStage={setStage} /> : <SignInOffer />
}

import { cloudConfigured, useCloudUser } from '../db/cloud'
import { declineSignIn, openSignIn, shouldOfferSignIn } from '../db/signIn'
import { useQuery } from '../db/useQuery'

/** Home, once the first car is in: offered until it is answered, then never
 *  again. Settings keeps the way in. */
export function SignInOffer() {
  const user = useCloudUser()
  const offer = useQuery(shouldOfferSignIn, [user?.isLoggedIn])
  if (!offer) return null
  return (
    <section class="card box" aria-labelledby="signin-offer-title">
      <div class="box-head"><h3 id="signin-offer-title">Keep your records safe</h3></div>
      <div class="box-body">
        <p class="muted small">Right now they are only on this device. Sign in to see them on your other devices too. It’s optional.</p>
        <div class="fr-actions">
          <button type="button" class="btn" onClick={openSignIn}>Sign in</button>
          <button type="button" class="btn-link" onClick={declineSignIn}>Not now</button>
        </div>
      </div>
    </section>
  )
}

/** For the empty first screen: someone with cars already, on a new phone. */
export function SignInLink() {
  const user = useCloudUser()
  if (!cloudConfigured || !user || user.isLoggedIn) return null
  return (
    <p class="fr-note">
      Already use Coast? <button type="button" class="btn-link" onClick={openSignIn}>Sign in</button>
    </p>
  )
}

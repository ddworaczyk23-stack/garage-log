import { inAndroidBrowser } from '../db/push'
import { InstallGuide } from './InstallGuide'
import { useInstallPrompt } from './installPrompt'

/** Android, in a browser tab. Unlike an iPhone, the Home Screen app there
 *  shares its cars with the browser, so nothing has to be done first. */
export function AndroidInstallCard() {
  const install = useInstallPrompt()
  if (!inAndroidBrowser()) return null
  return (
    <section class="card box fr-install">
      <div class="box-head"><h3>Put Coast on your Home Screen</h3></div>
      <div class="box-body">
        <p class="muted small">It opens like any other app, and your cars come along.</p>
        {install ? (
          <div class="fr-actions">
            <button type="button" class="btn btn-wide" onClick={install}>Add to Home Screen</button>
          </div>
        ) : (
          <InstallGuide phone="android" />
        )}
      </div>
    </section>
  )
}

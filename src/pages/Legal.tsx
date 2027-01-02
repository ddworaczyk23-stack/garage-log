import type { ComponentChildren } from 'preact'
import { PageHeader } from '../components/ui'
import { CONTACT } from '../domain/contact'

// The privacy policy and the terms. Plain words, and every line must match what
// the code does: change what Coast stores or sends, and change this page too,
// with its date.

const UPDATED = 'January 2, 2027'

function Box({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section class="card box">
      <div class="box-head"><h3>{title}</h3></div>
      <div class="box-body">{children}</div>
    </section>
  )
}

function Contact() {
  return <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
}

function LegalPage({ title, lead, children }: { title: string; lead: string; children: ComponentChildren }) {
  return (
    <section class="page legal">
      <a class="back-link" href="#/settings">
        ‹ Settings
      </a>
      <PageHeader title={title}>
        <p class="page-header-prose">{lead} Updated {UPDATED}.</p>
      </PageHeader>
      {children}
    </section>
  )
}

export function Privacy() {
  return (
    <LegalPage title="Privacy policy" lead="What Coast keeps, where it goes, and how to delete it.">
      <Box title="The short version">
        <ul>
          <li>Your cars, history, photos and receipts stay on your device unless you turn on something that sends them.</li>
          <li>You don't need an account.</li>
          <li>Coast has no ads, sells nothing about you, and doesn't follow you around the web.</li>
        </ul>
      </Box>

      <Box title="On your device">
        <p>
          Everything you enter is saved in this browser: cars, mileage, services, costs, notes, photos and files.
          Screenshots you import are read on your device and never uploaded to be read.
        </p>
      </Box>

      <Box title="What leaves your device">
        <ul>
          <li>
            <strong>Sync, if you sign in.</strong> Your email address and everything you've entered, photos and files
            included, are stored by <a href="https://dexie.org/privacy">Dexie Cloud</a>, on servers in the United States.
            About once a month, the person who runs Coast also saves a private copy of the synced data on their own
            computer, in case the sync service loses it. Copies are deleted after about six months.
          </li>
          <li>
            <strong>Notifications, if you turn them on.</strong> Coast's server, run on Cloudflare, keeps the address your
            browser gives for reaching this device and a list of upcoming alerts: car names, services and dates. Apple,
            Google, Mozilla or Microsoft delivers them, scrambled so they can't read them.
          </li>
          <li>
            <strong>The live calendar, if you add it.</strong> Coast's server keeps car names, services and due dates
            behind a long private link. Anyone with that link can see them, and so can the calendar company you add it to.
          </li>
          <li>
            <strong>Car lookups.</strong> A VIN you look up goes to NHTSA, a US government agency. Makes, models and years
            you pick may go to NHTSA or the EPA's fueleconomy.gov.
          </li>
          <li>
            <strong>A visit count.</strong> Once a day your device tells Coast's server it was opened, and the first time,
            that it's new. The server only adds one to that day's total. It saves no name, ID, address or car. Coast
            doesn't count browsers that send the Global Privacy Control signal.
          </li>
        </ul>
      </Box>

      <Box title="Internet addresses">
        <p>
          Any site you visit sees your internet (IP) address. Coast is hosted on GitHub Pages, and{' '}
          <a href="https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages">GitHub logs
          visitors' addresses for security</a>. When you use notifications or the live calendar, Coast's server also notes
          your address to stop abuse. Old notes are cleared from time to time, not on a fixed day.
        </p>
      </Box>

      <Box title="No cookies for ads or tracking">
        <p>Coast saves small settings in your browser, like your theme and the last day it was counted. They aren't used to identify you.</p>
      </Box>

      <Box title="How to delete your data">
        <ul>
          <li><strong>One car:</strong> Settings, Vehicles, Delete. If you're signed in, it's removed from sync too.</li>
          <li><strong>Notifications:</strong> Settings, Notifications, Turn off. That deletes this device's alerts from the server.</li>
          <li>
            <strong>Live calendar:</strong> Add reminders to Calendar, Stop sharing. Do this before you remove Coast. A
            calendar you leave on stays on the server.
          </li>
          <li><strong>Your sync account:</strong> write to <Contact /> and ask for it to be deleted. Signing out only clears this device. Monthly copies that still hold it are deleted within about six months.</li>
          <li><strong>Everything on this device:</strong> delete Coast's site data in your browser settings. Without sync or a backup, it can't be brought back.</li>
        </ul>
      </Box>

      <Box title="Children">
        <p>Coast is for people who look after a car. It isn't meant for children under 13.</p>
      </Box>

      <Box title="Changes and questions">
        <p>If this policy changes, the date at the top changes too. Questions: <Contact />.</p>
      </Box>
    </LegalPage>
  )
}

export function Terms() {
  return (
    <LegalPage title="Terms" lead="The ground rules for using Coast.">
      <Box title="Coast is a guide, not a mechanic">
        <p>
          What Coast says about your car is general information. It can't see, hear or test your car, and it can be wrong.
          Its answers are not a diagnosis, and "Can coast" is not a promise that a car is safe to drive.
        </p>
        <p>
          <strong>If something feels unsafe, stop driving and have a mechanic look at it</strong>, whatever Coast says.
        </p>
      </Box>

      <Box title="Schedules and prices are estimates">
        <ul>
          <li>Due dates depend on what you enter and on typical schedules. Your owner's manual comes first.</li>
          <li>Repair prices are rough ranges. Real ones depend on your car, your area and the shop. They aren't quotes.</li>
        </ul>
      </Box>

      <Box title="Your records">
        <p>
          What you enter is yours. Phones get lost and browsers can clear their storage, so save a backup now and then
          (Settings, Back up &amp; restore).
        </p>
      </Box>

      <Box title="Free, and as it is">
        <p>
          Coast is a free personal project. It comes as it is, with no guarantee that it will always work, stay the same or
          stay online. As far as the law allows, the person who makes Coast isn't responsible for repairs, costs, damage or
          lost records that come from using it.
        </p>
      </Box>

      <Box title="Fair use">
        <p>Use Coast for cars you own or look after. Don't try to break it, overload it, or get at other people's data.</p>
      </Box>

      <Box title="Changes and questions">
        <p>
          If these terms change, the date at the top changes too. See also the <a href="#/privacy">privacy policy</a>.
          Questions: <Contact />.
        </p>
      </Box>
    </LegalPage>
  )
}

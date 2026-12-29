# Updating Coast's servers, and going back

Coast has two small servers on Cloudflare. They do **not** update when the site
does. You update them from a computer that is signed in to Cloudflare.

| Short name | Cloudflare name | What it does |
|---|---|---|
| `push` | `coast-push` | Sends notifications |
| `calendar` | `coast-calendar-feed` | Serves the calendar feed |

Run everything below from the `garage-log` folder. If Cloudflare says you're not
signed in, run `npx wrangler login` once.

## See what is live

```
npm run worker
```

For each server this shows the version that is live, any changes on `main` that
are waiting to go live, and up to three earlier versions with their ids. It
changes nothing.

"Commit unknown" means that version was deployed some other way, or that a
secret was changed. The next deploy with the command below fixes the label.

## Update a server

```
npm run worker -- deploy push
npm run worker -- deploy calendar
```

It shows what is live, then asks you to type `yes`. It refuses if you are not on
`main`, have uncommitted changes, are not level with GitHub, or if the database
needs a change (a "migration") first. When it refuses, it says what to run.

## Go back to an earlier version

Do this when an update broke something. It takes effect right away.

1. Run `npm run worker`. Under **Earlier**, find the last version that worked
   and copy its long id.
2. Run the line for the broken server, with that id:

   ```
   npx wrangler rollback <id> --name coast-push
   npx wrangler rollback <id> --name coast-calendar-feed
   ```

   It asks for a short reason, then asks you to confirm.
3. Run `npm run worker` again and check that **Live now** shows that version.
4. Test it. Notifications: Settings, send a test. Calendar: open the feed.
5. Fix or undo the bad change on `main` **before the next deploy**. Going back
   does not touch the code on `main`, so a new deploy would put the problem back.

**What going back does not undo**

- **The database.** Saved data and migrations stay as they are. If the bad
  update came with a migration, check that the older version still works with
  the changed database before you go back.
- **The hourly schedule.** If the update changed `crons` in `wrangler.toml`,
  fix that with a new deploy.

Cloudflare lets you go back to any of the 100 most recent versions. For ones
older than the list shows, run `npx wrangler versions list --name coast-push`,
or open the server's Deployments page in the Cloudflare dashboard.

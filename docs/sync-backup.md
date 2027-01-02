# A copy of the sync data

Once a month David's Mac saves a copy of everything people have synced, in case
the sync service loses it. People who don't sign in to sync aren't in it: their
own backup (Settings, Back up) is their copy.

**The copies hold other people's records.** They stay in `Coast sync copies` in
the Mac's home folder. Never put one in this public repo, in an email or in a
shared folder.

## Commands

Run these from the `garage-log` folder. They need `dexie-cloud.json` and
`dexie-cloud.key` there, and they only read from the sync service. On a computer
without those two files, run this once in the folder and type the code it emails
to the database's owner:
`npx dexie-cloud connect https://zcrqdxpc7.dexie.cloud`

```
npm run sync-backup                 make a copy now
npm run sync-backup -- list         show the copies
npm run sync-backup -- install      make one every month by itself
npm run sync-backup -- uninstall    stop that; the copies stay
```

- The Mac looks once a day at 10am, and when you sign in. It makes a copy only
  if this month has none, so a day when it was off or offline costs nothing.
- Each copy is opened and checked: it must have cars in it, and every photo.
- `log.txt` beside the copies gets one line for each, with how many cars and
  visits it held. If a copy fails, a notification says so.
- Copies older than about six months are deleted. The newest always stays. The
  privacy policy promises this: change both together.
- After changing `scripts/sync-backup.mjs`, run `install` again. The Mac runs
  its own copy of the script.

## Putting a copy back

Importing adds and overwrites. It deletes nothing, but it does bring back things
people deleted since the copy was made, and replaces newer edits with old ones.
So look at a copy in a new, empty database first. This has not been tried yet.

1. In an empty folder outside the repo: `npx dexie-cloud create`
2. `npx dexie-cloud import "<path to the copy>"`
3. Only if the real data is gone: run the import from the `garage-log` folder.

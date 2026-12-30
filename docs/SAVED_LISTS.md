# Saved lists in CSV Manager

Contact lists that stay on the private SATCOM host, with a check before every import and a log of every change.
The rest of CSV Manager is unchanged, except that an uploaded file is no longer kept in the browser's storage.

## Switch it on

It is off until the host sets two values: `SATCOM_LISTS_DIR` (a folder outside the app, on an encrypted disk) and
`SATCOM_LISTS_OWNERS` (sign-in emails). It refuses to run on Vercel. It needs Node 22.13 or later and adds no package.
Storage is one SQLite file, `lists.db`, readable only by the account that runs SATCOM.

## Rules

| Step | What happens |
|---|---|
| Sign-in | The existing SATCOM gate runs first. Then the account needs a role. No role means no access. |
| New list | Needs a source, its date, the license or terms, when the license ends, and the allowed uses. It starts on hold. |
| Import | The file is parsed strictly and checked row by row. Rejected rows show their line and reason. Nothing is saved until someone types APPLY. A check lapses after 24 hours, or as soon as the list changes. |
| Same contact twice | In one list: name, business, street address and ZIP (or phone, or email). In other lists: flagged, never merged, and exported once. |
| Undo | The latest import on a list can be undone. Opt-outs stay. |
| Release | A reviewer releases a list. The person who created it can't, unless they are an owner, and the log says so. A change to source, license or uses puts it back on hold. |
| Export | One use at a time: mail, a call by a person, or email. Blocked while a list is on hold or past its license. Calls to residents need a Do Not Call check from the last 31 days. Email needs consent with a source and date. |
| Opt-outs | Kept forever, across every list and every new import. Only a reviewer can lift one, with proof. |
| Subscribers | The subscriber sheet stays the master. A row can carry a subscriber ID, and that row can't be edited here. |
| Log | Append-only and chained, so a changed entry shows. It holds ids, counts and field names, never a contact. |

Roles: list admin (import, export, edit, access), campaign manager and operator (view, edit, record opt-outs),
compliance reviewer (view, hold, release, log), release guardian (log and access list only).

Limits: 7 MB and 50,000 rows a file. There is no text-message or automatic-call export.

## Backup

`SATCOM_LISTS_DIR=... node scripts/lists-snapshot.mjs /encrypted/disk/lists-YYYY-MM-DD.db` makes a safe copy while
SATCOM runs, checks it, and prints counts only. To restore, stop SATCOM, put the copy back as `lists.db` and remove any
`lists.db-wal` and `lists.db-shm` beside it.

Never put a real list in this repository, a test, a screenshot or a pull request. The tests use made-up rows.

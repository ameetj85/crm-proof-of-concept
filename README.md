# CRM

Leads, contacts, companies, deals, follow-ups, customer onboarding and reports, with admin, manager and rep roles.

## Setup

Requires Node.js 22.18+ or 24.11+.

```bash
npm install
cp .env.example .env         # then set BETTER_AUTH_SECRET
npx prisma migrate dev
npx prisma generate
npx prisma db seed           # optional sample data
npm run dev
```

Open http://localhost:3000. To sign in, create the first admin as described under Accounts.

## Accounts

Registration is by invitation only. An admin uses **Users → Invite user**, and the person is emailed a link that works once, for 7 days. The admin also sees the link, in case the email can't be sent.

Email uses the `SMTP_*` settings in `.env`; `.env.example` has the values for Gmail. Links point to `BETTER_AUTH_URL`, so set that to the address people actually use.

On a new install, create the first admin's link from the command line:

```bash
npm run invite -- you@example.com admin
```

Reps see only their own records and can archive but not delete. Managers see and can delete all team records. Admins also manage users, pipeline stages and playbooks, custom fields and lead capture.

Everyone can change their password and set up two-factor sign-in by clicking their name in the menu. Two-factor is required for admins: until it's set up, the account page is the only one they can open.

If someone can't get in:

- **Forgotten password:** "Forgot password?" on the sign-in page emails a link that works once, for an hour. If email isn't working, an admin can create the link with **Users → Reset password**.
- **Lost phone:** they can sign in with a backup code, or an admin can use **Users → Reset two-factor**.
- **No admin can get in:** run `npm run recover -- you@example.com reset-2fa` on the server. It turns off two-factor for that account and prints a password reset link. Leave out `reset-2fa` to only get the link.

## Everyday use

- **Find anything:** the box at the top (or Ctrl+K) looks through leads, contacts, companies and deals as you type, and shows each match with where it was found. Enter opens the full results.
- **Lists:** click a column heading to sort. **Save filter** keeps the current search, filters and order under a name only you see. CSV exports follow both.
- **Several rows at once:** tick rows to archive them, change the tags of contacts and companies, or, for managers and admins, reassign them. When a list has more than one page, ticking the whole page offers **Select all** for everything the filters match. To hand over a departing rep's records, filter each list by that owner and reassign.
- **Notifications:** the bell shows leads, deals, tasks and onboardings that others assign to you.
- **Task email:** while the app is running, everyone with due or overdue tasks gets one email a day, after 8:00 server time. `REMINDER_HOUR` in `.env` changes the hour, each person can turn it off under **My account**, and `npm run remind` sends today's straight away. If the mail server refuses, the server log says `TASK REMINDERS NOT SENT` and it tries again every hour.

## Backups

While the app is running, it copies the database to `backups/` once a day, checks the copy and keeps the newest 14. Failures are shown on the **Backups** page and written to the server log as `DATABASE BACKUP FAILED`.

Admins can use the **Backups** page to back up now, download a copy or restore one. Restoring replaces all data, asks for your password, saves a safety copy first and signs everyone out. The same can be done from the command line:

```bash
npm run backup               # make one now
npm run restore              # list them
npm run restore -- <file>    # go back to one; the current data is saved first
```

By default the copies are on the same disk as the database, so set `BACKUP_DIR` in `.env` to another drive or a synced folder. `BACKUP_KEEP` changes how many are kept. Backups contain all customer data, so protect them like the database.

Also keep a copy of `BETTER_AUTH_SECRET` somewhere safe. Two-factor sign-in can't be used after a restore without it.

A backup marked **Older version** was made before an update changed the database, so it can only be restored from the command line. Stop the app, run `npm run restore -- <file>`, then `npx prisma migrate deploy`, and start the app again.

## Capturing leads

Under **Lead capture**, admins find the public form link, routing rules, API keys and a webhook example. Email opens and clicks count towards a lead's score if your email tool posts them to `/api/leads/events`.

## Tests

```bash
npx playwright install chromium   # once
npx playwright test
```

The tests use their own database (`test.db`) and port 3100.

# CRM

Leads, contacts, companies, deals, follow-ups, customer onboarding and reports, with admin, manager and rep roles.

## Setup

Requires Node.js 22.18+ or 24.11+.

```bash
npm install
cp .env.example .env         # then set BETTER_AUTH_SECRET
npx prisma migrate dev
npx prisma generate
npx prisma db seed
npm run dev
```

Open http://localhost:3000. The seed creates these development accounts, all with the password `password123`:

| Email | Role |
| --- | --- |
| admin@crm.local | admin |
| manager@crm.local | manager |
| rep@crm.local | rep |
| rep2@crm.local | rep |

## Accounts

Registration is by invitation only. An admin uses **Users → Invite user**, and the person is emailed a link that works once, for 7 days. The admin also sees the link, in case the email can't be sent.

Email uses the `SMTP_*` settings in `.env`; `.env.example` has the values for Gmail. Links point to `BETTER_AUTH_URL`, so set that to the address people actually use.

On a new install without the demo data, create the first admin's link from the command line:

```bash
npm run invite -- you@example.com admin
```

Reps see only their own records and can archive but not delete. Managers see and can delete all team records. Admins also manage users, pipeline stages and playbooks, custom fields and lead capture.

## Capturing leads

Under **Lead capture**, admins find the public form link, routing rules, API keys and a webhook example. Email opens and clicks count towards a lead's score if your email tool posts them to `/api/leads/events`.

## Tests

```bash
npx playwright install chromium   # once
npx playwright test
```

The tests use their own database (`test.db`) and port 3100.

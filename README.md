# Service CRM

CRM for local service businesses. Next.js, TypeScript, Tailwind, Postgres. Hosted on Netlify and Neon.

## Run locally
Needs Node 22+ and Docker.

```bash
npm install
cp .env.example .env.local
npm run db:start              # database and mail catcher
npm run dev                   # http://127.0.0.1:3000
```

Emails sent locally (password reset) land in the mail catcher at http://127.0.0.1:54330.

## Release
1. New migrations: `DATABASE_ADMIN_URL=... npm run db:migrate` with the owner login of the hosted database.
2. Site: a production deploy on Netlify. Each one costs 15 of the 300 free monthly credits, so release in batches.

The first owner: `scripts/create-owner.mjs` makes the account and prints a temporary password.

The variables of the hosted site are listed in `.env.example`; their values live only in Netlify.

Commands, rules and terms: [CLAUDE.md](CLAUDE.md). Decisions: [DECISIONS.md](DECISIONS.md).

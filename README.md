# Service CRM

CRM for local service businesses. Next.js, TypeScript, Tailwind, Supabase.

## Run locally
Needs Node 22+ and Docker.

```bash
npm install
npx supabase start            # prints the publishable key
cp .env.example .env.local    # paste the key
npm run dev                   # http://127.0.0.1:3000
```

Emails sent locally (password reset) land in the mail catcher at http://127.0.0.1:54324.

Commands, rules and terms: [CLAUDE.md](CLAUDE.md). Decisions: [DECISIONS.md](DECISIONS.md).

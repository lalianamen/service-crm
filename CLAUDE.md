@AGENTS.md

# Service CRM

CRM for local service businesses: field service (HVAC first) and workshops. The product owner is
Armen: explain decisions to them in Russian and in plain words. Code, comments and commits are in English.

## How we work
- Build the stages in order (list below), without stopping between them: Armen checks everything at the end
  (decided 2026-12-23). Each stage ends with passing tests and a "what to press to check" list for that final check.
- Nothing outside the current stage. Ideas go to `BACKLOG.md`, decisions to `DECISIONS.md`.
- Never say "done" without running the tests. Show the result.
- Real customer data never enters the repository, tests or logs. The repository is public.
- Housecall Pro is only an example of the process. Do not copy its design, texts or price book.
- Client documents are in English by default; the interface is in Russian and English.

Stages: 1 foundation · 2 price list and jobs · 3 invoices and payments · 4 estimates · 5 import ·
6 schedule and reports · 7 AI assistant · 8 API and connectors · 9 telephony with an AI operator.

## Commands
| Command | What it does |
|---|---|
| `npm run db:start` | local database and mail catcher (needs Docker), applies new migrations |
| `npm run files` | storage for photos during development, in memory |
| `npm run dev` | the app on http://127.0.0.1:3000 |
| `npm run db:reset` | rebuild the local database from migrations (erases local data) |
| `npm run db:types` | regenerate `src/lib/database.types.ts` after a migration |
| `npm run lint` · `npm run typecheck` | static checks |
| `npm test` · `npm run test:db` · `npm run test:e2e` | logic · access rules and SQL · browser |

## Rules of the code
- `src/server` holds every action. Screens, and later the API and the AI operator, call the same functions.
- The site reaches business tables only through `asUser` / `db` from `requireCompany`: one transaction as that person.
- The site logs in as `crm_app` (no rights of its own), sign-in code as `crm_auth` (schema `auth` only). Never use the owner login in the app.
- Never log database error texts: they may quote customer data. `DbError` keeps only the code.
- Migrations are files in `db/migrations`, applied in order. An applied file is never edited; add a new one.
- Rights live in the database (RLS), are repeated in `requireCompany(roles)`, and only then in the interface.
- Every business table has `company_id`, RLS, soft deletion, and foreign keys that include `company_id`.
- New SQL functions are closed by default: grant `execute` on purpose. `security definer` needs its own rights check.
- Money is an integer number of cents. Time is stored in UTC and shown in the company's time zone.
- `activity_events` is written by triggers and is append-only.
- Creation takes a request id, so a repeated submit returns the same record.
- One Zod schema per form in `src/schemas`, used by the form and the server.
- Every text goes to both `messages/ru.json` and `messages/en.json`.
- Phone first: 390 px, touch targets of at least 44 px for main actions.

## Terms
| In code | In Russian | Meaning |
|---|---|---|
| owner / office / technician | Владелец / Администратор / Сотрудник | roles |
| customer | Клиент | who the work is for |
| asset | Объект | what is repaired: an air conditioner, a customer's car |
| supplier | Supply | where equipment and materials are bought; purchase prices are for the owner and the office |
| estimate, option | Смета, вариант | offer with one or more variants |
| job | Работа | the visit or the repair; carries the line items |
| item kind: service / equipment / material / warranty | Работы / Оборудование / Материалы / Гарантия | the four blocks of a document and sections of the price list; `blocks_off` leaves the total, `block_show` only changes what the customer sees |
| invoice, revision | Счёт, версия | an invoice and its frozen sent copies |
| issuer | От какой компании | the company whose name and logo a document carries: the base itself or one added to it (`base_id`); numbers belong to the base |
| credential | Лицензия, страховка, бонд, сертификат | a paper of a company or of a person; `show_customer` prints it in documents |
| work mode: field / shop | Выезд / мастерская | where the job is done |

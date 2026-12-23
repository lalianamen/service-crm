# API

Address: `https://<the site>/api/v1`. Every request carries a key made by the owner in Settings → Connections:

```
Authorization: Bearer crm_…
```

A key works in one company, as the owner who made it, and stops at once when it is turned off or the person is no longer an owner.
A key that "may only look" can call only `GET`. Purchase prices, suppliers and profit are never returned.

Money is an integer number of cents. Times are UTC in ISO 8601, unless the name says `local`.

```bash
curl https://<the site>/api/v1/leads \
  -H "Authorization: Bearer $CRM_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: 5b0c1d1e-6a0c-4a57-9c39-0f5f3b0f8a11" \
  -d '{"name": "Test Person", "phone": "323-555-0100", "note": "AC does not cool", "source": "Website"}'
```

| Call | What it does | Fields |
|---|---|---|
| `GET /customers` | customers, newest first | `q`, `page` |
| `GET /customers/{id}` | one with contacts and addresses | |
| `POST /customers` | new one; somebody who looks the same gives 409 with the list | `type` (`homeowner`, `business`), `first_name`, `last_name`, `company_name`, `phone`, `email`, `street`, `unit`, `city`, `state`, `zip`, `source`, `allow_duplicate` |
| `GET /leads` | requests | `q`, `page`, `tab` (`open`, `converted`, `lost`, `all`) |
| `POST /leads` | new request; a name, a phone or an email is required | `name`, `phone`, `email`, `address`, `note`, `source` |
| `GET /jobs` | jobs | `q`, `page`, `from`, `to`, `tab` (`all`, `open`, `unscheduled`, `scheduled`, `active`, `completed`, `canceled`) |
| `GET /jobs/{id}` | one with its line items | |
| `POST /jobs` | new job | `customer_id`, `title`, `note`, `street`, `unit`, `city`, `state`, `zip`, `scheduled` (local, `2026-12-24T09:00`), `minutes`, `items` (`kind`: `service`, `equipment`, `material`, `warranty`; `name`, `description`, `quantity`, `price_cents`) |
| `POST /jobs/{id}/status` | next step | `status` (`on_my_way`, `in_progress`, `completed`) |
| `GET /schedule` | visits, today when no days are given | `from`, `to` |
| `GET /estimates` | estimates | `q`, `page`, `from`, `to`, `tab` (`all`, `open`, `won`, `lost`) |
| `POST /estimates` | draft of an estimate, nothing is sent; prices come only from the price list, other items stay without a price. Answers with `id`, `number`, `url`, and the total and `without_price` of each option | `customer_id`, `title`, `company` (name of the issuing company), `message`, `note`, `street`, `unit`, `city`, `state`, `zip`, `options` (`name`, `items`: `price_item_id` or `kind` and `name`; `description`, `quantity`) |
| `GET /invoices` | invoices with debts | `q`, `page`, `from`, `to`, `tab` (`all`, `open`, `overdue`, `closed`, `draft`, `void`) |
| `GET /price-items` | selling prices | `kind`, `q`, `page` |

Lists answer `{"total": 57, "records": [ … ]}`, 25 on a page. `POST` answers `{"id": "…"}`.
Send an `Idempotency-Key` (a UUID) with `POST`: a repeated request then returns the same record instead of a second one.

Errors are `{"error": "code", "details": …}`: 400 wrong fields, 401 wrong key, 403 the key may only look, 404 no such record,
409 duplicates, 422 refused by a rule, 429 more than 120 requests a minute.

## For AI assistants (MCP)

`https://<the site>/api/mcp`, Streamable HTTP, the same key in the same header, the same calls as tools. Claude Code:

```bash
claude mcp add --transport http crm https://<the site>/api/mcp --header "Authorization: Bearer $CRM_KEY"
```

## Notices (webhooks)

The CRM sends `POST` to your address after an event:

```json
{"id": 123, "type": "lead.created", "company_id": "…", "record": {"type": "lead", "id": "…"}, "created_at": "…"}
```

There is no customer data in it: ask for the record with your key. `invoice.created` and `payment.created` point at the job.
Answer with any 2xx within 8 seconds. Otherwise the notice is sent again, up to 6 times with growing pauses, while somebody works in the CRM.
The same notice may come twice: `id` tells.

Check that it is from the CRM: `X-CRM-Signature: t=<unix time>,v1=<hex>`, where `v1` is HMAC-SHA256 of `<t>.<body>` with the secret from Settings → Connections.

# ⚠️ Stale backend snapshot — do not treat as the contract

This directory is an out-of-date copy of the `plants-api` service. It is
kept only for reference and is **not** what runs in any environment.

Known ways it disagrees with the deployed API (per the backend's
*Plantera Mobile — Backend Handoff*):

| Here | Actually deployed |
| --- | --- |
| Client supplies `id` on create | Server generates `areaId` / `plantId` |
| `DELETE /v2/areas/:id`, `/v2/plants/:id` | No hard delete — `POST .../archive` only |
| No `PATCH` routes | `PATCH /v2/areas/:areaId`, `/v2/plants/:plantId` |
| `GET /v2/plants/:id` returns a plant | Returns `{ plant, species }` |
| `/v2/species` behind auth | Public, cursor-paginated |
| Entitlement via DynamoDB lookup, always on, `"Active subscription required"` | `custom:entitlements` claim, off unless `ENFORCE_ENTITLEMENTS=true`, `"Not entitled to this product"` |
| No `/v2/ai/*` routes | Served behind the same gateway |

**The mobile client is built against the handoff, not against this
code.** See [`../docs/MOBILE_API.md`](../docs/MOBILE_API.md). For the
real service, use the backend repository.

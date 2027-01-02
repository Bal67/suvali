# Backend budget follow-up — December 30, 2026

Scope: existing Nova 2 Lite Lambda, existing DynamoDB budget table and existing
$10 monthly AWS budget. No frontend change, new service, permission expansion,
budget increase or reset of an existing counter.

## v0.23.0 recognition release candidate

An enhanced default Nova meal-photo scan with up to five images in one request uses **2 weighted lifetime units** and reserves **$0.006** under the same atomic cap. The optional operator-configured Qwen3 VL meal model reserves three units ($0.009); no IAM or production model setting has been changed. Ordinary label/menu scans and food reviews remain one unit ($0.003). The original 2,500-unit lifetime limit and $7 monthly metered guard are unchanged. No budget reset or increase is required. The original rollout details below are historical.

## Limits

- Lifetime global limit: 2,500 weighted units, **not** renewed monthly.
- Ordinary photo/label/menu scan and food review: 1 unit each.
- Uncached grounded restaurant lookup: 20 units (up from 10). Previously
  reserved units are not repriced retroactively.
- Separate lifetime limits, per-person and per-day restrictions are unchanged,
  including 120 grounded lookups, 2,000 Places suggestions, 10,000 cache hits,
  600 food reviews and 200 outbound USDA lookups.
- A monthly reservation counter adds conservative integer microdollar costs
  to the same atomic DynamoDB transaction as existing quotas. It starts only
  after rollout; no existing counts are deleted or decremented.

| Action | Lifetime weight | Monthly reservation (USD) |
| --- | ---: | ---: |
| One Nova photo/label/menu scan | 1 | 0.003 |
| One food review | 1 | 0.003 |
| Uncached restaurant web-grounded lookup | 20 | 0.060 |
| Cached restaurant result | 0 | 0.00025 |
| Places suggestion | 0 | 0.001 |
| Uncached external USDA lookup | 0 | 0.00025 |
| Explicit operator translation draft | 2 | 0.006 |

Each month's planned variable ceiling is $7.00; a $1.00 allowance for prior
and other unmetered account expenses targets $8.00 with a $2.00 emergency
buffer under the existing $10 AWS budget. These reservations are planning
rates, not AWS price quotes or measured costs. December's observed gross
account spending before rollout was approximately $0.53, within that $1
allowance. No credits are assumed in the planning rates. The $1 allowance
should be re-evaluated if hosting or other account costs grow.

## Enforcement and retention

The server uses the UTC calendar month, e.g. `spend-month:v1:2026-12`. The
DynamoDB `used` attribute contains integer microdollars, with an expiry 95 days
after the last successful reservation. Month keys are independent and the
lifetime counter never expires. Every accepted action checks the same shared
monthly counter, so concurrent requests cannot overshoot the reservation
limit. When a reservation fails, neither the feature nor lifetime counter is
charged, and the model or downstream request is not initiated. Accepted
reservations are not refunded after errors or timeouts. A cached USDA result is
covered by its parent food review; an uncached external request needs its
additional reservation. The operator translation draft script uses the same
atomic limits and has no effect without its explicit request flag.

This is not an exact metered-spend system: service prices, model token counts,
internal grounding calls, retries outside this handler, unsuccessful API
traffic, monitoring, data transfer, taxes, hosting/auth, other workloads and
billing delays can differ from these rates. AWS Budgets alerts are not a hard
stop. The counter cannot control charges outside the guarded actions. Review
actual account spend and pricing regularly; stop or reduce paid features if
other charges exceed the planning buffer. Do not treat the cost estimate as a
guarantee of staying below $10. Existing client manual/on-device alternatives
remain available when cloud limits are exhausted.

## Verification

Offline tests exercise exact lifetime and monthly boundaries, concurrent
transaction semantics (modeled by the fake conditional transaction), next-month
rollover without a lifetime reset, cache, Places, reviews, USDA, blocked model
calls, failed inference reservations and inline template parity. No paid
requests are necessary for the deterministic tests.

Offline release verification: 47/47 Python tests, 114/114 JavaScript tests.
The private screenshot fixture was used only locally; no user image is
included. Operator translation script dry-run passed. The reference template
contains exactly the deployed handler.

Live release verification: Lambda update successful; the code SHA-256 matched
the tested ZIP. A single budget-reserved request using the bundled public
sample photo returned HTTP 200, recognized pizza, and updated the existing
lifetime counter from 296 to 297. The new December ledger recorded exactly
3,000 microdollars ($0.003 estimated reservation), while the lifetime restaurant
lookup counter remained 10. No private image was sent or committed. This
verifies reservation transport and the basic production scan path, not general
recognition accuracy or an exact AWS billing ceiling.

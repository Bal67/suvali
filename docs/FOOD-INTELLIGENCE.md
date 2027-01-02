> **v0.23.0 release candidate:** see [multi-view recognition](MEAL-RECOGNITION-V2.md) for the new meal recognition pipeline, component limit, testing and weighted scan reservation. The original v0.22.7 description below is historical.

# Food intelligence — v0.22.7 implementation

## Scope

The live AWS resources were inspected read-only: `SuvaliNovaPreview` (Python 3.13, 26-second timeout) in us-east-2, `SuvaliNovaPreviewExecution`, and active on-demand DynamoDB table `SuvaliNovaPreviewUsage`, partition key `pk`, TTL attribute `expires_at` enabled. The Lambda execution role grants UpdateItem on that table and GetItem for menu-cache keys only. The included additive policy permits GetItem for food name/USDA keys only. No new table or model provider is required. The rollout adds the scoped read-only policy to the existing role.

The release adds the food-intelligence changes to v0.22.6 without reverting recent design or feature changes. The public source uses blank deployment configuration; the deployed build uses the existing authorized public configuration. Do not embed private credentials in a frontend bundle.

## How the pipeline works

1. Optional restaurant + city/branch context is entered before the meal photo. Nova receives the resized image, optional context and up to eight corroborated food names for an exact restaurant/branch match. Without a venue, an exact food-name hint can retrieve a corroborated global identity record. Unrelated food names are never injected.
2. A single Nova 2 Lite request (existing model ID, temperature, 600-token output cap and atomic budget reservation) identifies up to four separate components. Separate foods are not alternative classifications of a whole plate. Unknown regions can be labeled unidentified.
3. The scan returns short-lived signed receipt tied to its caller and predicted names. The browser allows users to edit, include/exclude or add foods. Changing a label drops the previous model's recipe conjecture. The final personalized allergen check runs locally. It does not require another model invocation.
4. Reviewed names can be looked up automatically against USDA FoodData Central. Search only general data types: Survey (FNDDS), Foundation, SR Legacy. Retain FDC ID, description and data type, with direct USDA links. Do not read or use USDA labels/recipes as restaurant allergen evidence.
5. A verified-account reviewer can explicitly choose to share food identity corrections. Only opt-in reviews populate the shared identity catalog. Three distinct scoped pseudonymous account votes are required before a name becomes eligible as a recognition hint. Repeated submissions from one account do not increment evidence; signed receipts cannot be replayed. Quorum is community corroboration, not proof of the identity or safety of any meal.
6. Future requests retrieve exact-scope corroborated names through GetItem, no table scans, embedding model or dedicated index. The global catalog grows one key per normalized food name; each venue stores up to 32 names with uncorroborated records evicted first. This is a bounded, contextual retrieval MVP, not a visual similarity search and not model fine-tuning.
7. Aggregate and daily opt-in metrics count reviewed predictions, unchanged labels, added/removed labels and reviews with changes. Read with `scripts/food-metrics.py`. These are agreement/correction proxies subject to selection and labeling bias, not independent measured accuracy. Unknown labels are excluded from the recognized-name denominator.

## Key schema in the existing table

| Key | Payload | Retention |
| --- | --- | --- |
| `food:v1:scope:<hash of normalized restaurant+city>` | At most 32 names; up to 3 scoped vote HMACs per name; optimistic version | 180 days after last update |
| `food:v1:scope:label:<normalized-name hash>` | One global canonical identity and up to 3 scoped votes | 180 days after last update |
| `food:v1:usda:<normalized-name hash>` | Up to 3 public FDC reference records; no raw recipe | 30 days (1 day for empty results) |
| `food:v1:receipt:<random id>` | Receipt-use marker only | 24 hours |
| `food:v1:metrics` | Aggregate opt-in counts | Persistent, no account or food names |
| `food:v1:metrics:<UTC date>` | Daily aggregate counts | 180 days |
| `food-review-*`, `food-usda-*` | Atomic counters, pseudonymous daily actor limits | Lifetime caps never expire; daily/hourly counters expire |

Read-time expiry is enforced. TTL deletion is asynchronous. Shared names are not kept with raw user account IDs or raw venue strings; restaurant text is hashed for exact matching. Rate-limit keys use existing pseudonymous account/network identifiers. No image, embeddings, personal allergy profile, or private ingredient claims enter the shared database. No actual image retention has been enabled.

## Spending controls

No new cloud resources or model provider. Each scan consumes one existing non-expiring Nova lifetime unit. Each accepted food-review consumes another unit in the same lifetime pool to conservatively cover the added DynamoDB/HTTP traffic. Separate limits: 600 lifetime reviews, 100/day, 10/day per principal; 200 lifetime external USDA lookups, 30/day and 20/hour. A review can reference up to four reviewed food names; every uncached USDA call reserves its own limits first. No retries/refunds on attempted model, review transaction or USDA request. Existing scope rows and cache reads are bounded; no scans or background crawlers. The December 30 budget follow-up sets the lifetime limit to 2,500 units and grounded restaurant weight to 20; all other feature and daily limits remain unchanged. A separate monthly estimated-spend ledger covers these routes and USDA network calls. See [budget guard](BUDGET-GUARD.md). These are application controls, not a guaranteed AWS billing hard cap. Verify actual remaining quota and metered usage before deployment; do not reset counters.

USDA FoodData Central is CC0/public-domain general food data. The preview uses its documented DEMO_KEY (stricter limits above); production should use a free private data.gov API key. If the API key is disabled or USDA is unavailable, the local review remains available with no references. Never confuse USDA composition data with actual restaurant ingredients.

Sources:
- https://fdc.nal.usda.gov/api-guide/
- https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html

## Validation and rollout gates

Offline:
```sh
npm ci
npm run build
npm test
python -m unittest discover -s tests -p 'test_*.py'
```

The Jimmy Changas issue is captured in deterministic tests: mock the separated rice/beans/unknown response, ensure both items remain separate, and mock the old taco-rice-bowl mistake so the user can correct it and add missing beans without carrying forward the wrong model ingredients. Tests simulate Bedrock and DynamoDB transactions; they do not measure real Nova accuracy.

Optional browser test (requires functioning Chromium + Playwright):
```sh
python tests/food_intelligence_browser_test.py
# Optional: use the user's private screenshot locally without distributing it:
ALLERWISE_JIMMY_FIXTURE=/path/to/private/IMG_8174.webp python tests/food_intelligence_browser_test.py
```

The supplied file is an app screenshot containing a displayed meal and the prior incorrect classification, not the original meal photo. The screenshot is intentionally excluded from this package. The real Chromium mobile and desktop browser tests passed with simulated API responses; these are not model accuracy tests. For a measured accuracy claim, obtain original photos and perform a budget-reserved A/B regression against representative multi-food images. Measure independent component precision/recall, abstention, correction rate, latency and costs. Do not claim an accuracy improvement until evaluated.

Deployment (requires approval):
1. Back up live Lambda code, environment configuration and last frontend deployment; verify remaining `lifetime` quota, IAM and account budget without modifying counters.
2. Add only scoped read permission in `backend/food-intelligence-policy.json` to the existing Lambda role (fill ACCOUNT_ID). Do not create a new role/table.
3. Package `backend/nova_handler.py` using the existing deployed handler entry point, preserving existing Lambda settings and environment. CloudFormation template inline code is synchronized with the working handler; do not recreate the production stack.
4. Verify staged backend response against a test client. Rollback if existing label, barcode, place or restaurant routes regress. Reserve normal budget for an approved real Nova test; USDA response must be general reference data only.
5. Build v0.22.7 with the existing public frontend settings (AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY, SUVALI_AUTH_ORIGIN, SUVALI_NOVA_ENDPOINT). Never embed the USDA API key or GUEST_RATE_KEY in frontend.
6. Test mobile + desktop browser flow, signed-in opt-in and guest/no-share. Publish only after approval and successful smoke test. Release assets and service worker version were incremented.
7. Use the metrics script with an authorized read-only IAM principal with GetItem for metrics keys, e.g. `python scripts/food-metrics.py --days 7`. It supports offline typed DynamoDB JSON input, too.
8. Rollback frontend to previous deployment and Lambda to the prior code if errors or safety problems appear. Preserve all lifetime counters. Leave food records inactive until reviewed; do not delete them just to reset usage.

## Safety boundary

Neither the model, generic USDA records, nor user consensus establishes actual ingredients, hidden allergens, preparation or shared-equipment exposures. All recipe matches from meal photos remain possible, never direct ingredient evidence or safety clearance. Confirm the actual ingredients and cross-contact with the food preparer.

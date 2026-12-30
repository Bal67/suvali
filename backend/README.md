# Optional Nova backend setup

The Python Lambda handler is the reference implementation. The parameterized CloudFormation template creates only the Lambda itself and assumes the other resources already exist. Review all current AWS service pricing and available regions. Never deploy using another person's credentials.

1. Provision one on-demand DynamoDB table with partition key pk (String), TTL attribute expires_at, and no stored images or profile records.
2. Create a dedicated Lambda role with scoped logging, DynamoDB TransactWriteItems/UpdateItem and GetItem permissions on the usage table, and Bedrock invocation permission limited to the Nova 2 Lite inference profile and its underlying routed model ARNs. Web menu grounding additionally requires scoped Bedrock InvokeTool access. The JSON policy files show two additive policy fragments with ACCOUNT_ID placeholders; they are not a complete execution role.
3. Create an API Gateway HTTP API and POST /analyze route which invokes the Lambda; set throttling and CORS for your authorized app origin. Supply the actual HTTP API ID to the function so it can validate API Gateway request context. Do not expose a Lambda function URL. Use the handler's guest/network and verified-account checks; do not rely on CORS as authentication.
4. Supply BackendUrl and BackendKey (Amplify **publishable** key), ExecutionRoleArn, FunctionName, UsageTableName, HttpApiId, and a strong random GuestRateKey to the CloudFormation template. Keep GuestRateKey private. Review IAM, TTL, model availability, API throttling, limits and cost estimates before enabling.
5. Inject your HTTPS route as SUVALI_NOVA_ENDPOINT during the frontend build.

Restaurant autocomplete uses an additive role policy in `restaurant-places-policy.json` (only `geo-places:Suggest` on the Ohio default provider). Replace the region if deploying elsewhere. No API key, additional Places feature, permanent place directory, or new table is required. Separate atomic lifetime (2,000), shared daily (250), user daily (30), guest network daily (20) and guest shared daily (180) counters reserve before calls and never refund an attempted request. Manual restaurant entry remains available at the cap. Never delete the lifetime counter to bypass the budget. The service queries only business search text and optional coarse coordinates; it does not send allergy data.

The template's inline code mirrors nova_handler.py. Rebuild the Lambda template inline code whenever the handler changes. The server enforces non-expiring model/lookup counters, cache freshness and independent hit limits; never delete or reset usage counters merely to bypass the configured budget. Monitor AWS actual costs. The app is not a medical safety authority.


## Food intelligence (v0.22.7)

Reuse the existing usage table with partition key `pk` and `expires_at` TTL. Add the read-only IAM fragment in `food-intelligence-policy.json` after replacing ACCOUNT_ID with the authorized account ID. The live Lambda role already grants UpdateItem on the existing table; do not extend the role to other tables, add model access or reset counters. AWS DynamoDB transaction permissions are controlled by their underlying item actions.

The existing POST /analyze route now accepts food scans with optional restaurantName and restaurantLocation together plus `kind: food-review` with a signed scan receipt, reviewed food names and explicit share flag. The receipt is bound to its caller and expires in one hour. Sharing is only permitted for verified accounts. No uploaded photos are retained. USDA receives only reviewed food names; the preview uses the documented DEMO_KEY with stricter local limits. Set FDC_API_KEY to a private free data.gov key for production; set it empty to disable network lookups. Never include the key in frontend config or logs.

See ../docs/FOOD-INTELLIGENCE.md before deploying. Do not run live inference until the owner approves. Keep the existing handler, Lambda environment, execution role, API, limits and deployment settings available for rollback.

## Budget guard (December 30, 2026)

The 2,500-unit non-expiring lifetime limit and 20-unit grounded lookup weight are enforced atomically alongside the existing daily and feature-specific limits. The new monthly ledger uses `spend-month:v1:YYYY-MM` keys in the same DynamoDB table, integer microdollars, a $7 variable reservation limit, and 95-day TTL from last reservation; it never expires during the month. The $8 planning target includes a $1 unmetered allowance and keeps $2 of the existing $10 monthly budget in reserve. No IAM expansion or new table is needed. Keep all historic counters intact. See ../docs/BUDGET-GUARD.md for scope, reservation weights and limitations.

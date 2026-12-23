# Optional Nova backend setup

The Python Lambda handler is the reference implementation. The parameterized CloudFormation template creates only the Lambda itself and assumes the other resources already exist. Review all current AWS service pricing and available regions. Never deploy using another person's credentials.

1. Provision one on-demand DynamoDB table with partition key pk (String), TTL attribute expires_at, and no stored images or profile records.
2. Create a dedicated Lambda role with scoped logging, DynamoDB TransactWriteItems/UpdateItem and GetItem permissions on the usage table, and Bedrock invocation permission limited to the Nova 2 Lite inference profile and its underlying routed model ARNs. Web menu grounding additionally requires scoped Bedrock InvokeTool access. The JSON policy files show two additive policy fragments with ACCOUNT_ID placeholders; they are not a complete execution role.
3. Create an API Gateway HTTP API and POST /analyze route which invokes the Lambda; set throttling and CORS for your authorized app origin. Supply the actual HTTP API ID to the function so it can validate API Gateway request context. Do not expose a Lambda function URL. Use the handler's guest/network and verified-account checks; do not rely on CORS as authentication.
4. Supply BackendUrl and BackendKey (Amplify **publishable** key), ExecutionRoleArn, FunctionName, UsageTableName, HttpApiId, and a strong random GuestRateKey to the CloudFormation template. Keep GuestRateKey private. Review IAM, TTL, model availability, API throttling, limits and cost estimates before enabling.
5. Inject your HTTPS route as SUVALI_NOVA_ENDPOINT during the frontend build.

The template's inline code mirrors nova_handler.py. Rebuild the Lambda template inline code whenever the handler changes. The server enforces non-expiring model/lookup counters, cache freshness and independent hit limits; never delete or reset usage counters merely to bypass the configured budget. Monitor AWS actual costs. The app is not a medical safety authority.

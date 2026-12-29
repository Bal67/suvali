# Release verification — December 29, 2026

- Frontend production build: PASS (npm run build).
- Full JavaScript deterministic suite: 114/114 passed, including the independent meal components, corrected identity, USDA reference and review transport tests.
- Python deterministic suite: 40/40 passed with the private Jimmy Changas screenshot set through ALLERWISE_JIMMY_FIXTURE. Without the screenshot, the public distributable suite skips one private fixture test. All paid AWS and USDA calls were mocked.
- Inline CloudFormation code matches the Lambda handler: PASS.
- Offline metrics reader using typed DynamoDB fixture: PASS.
- Live AWS inspection (read-only): confirmed existing Lambda role/table and active TTL; IAM read access for new key prefixes was added to the existing role during rollout.
- Full Chromium E2E: PASS, desktop and mobile flows with a real browser and mocked API responses. Tested correction of the private screenshot, adding missing beans, review confirmation and guest/no-share behavior.
- Live Nova 2 Lite smoke test: PASS for separation of rice and beans. A private crop of the previously misclassified screenshot (not the original camera image) returned Rice, Beans, Enchilada and Unidentified food as separate components in one request. Corrected labels Spanish rice and Refried beans were submitted in a guest/no-share review. The live USDA endpoint returned three general reference matches per label; no personal data was contributed to the shared catalog. Response status: HTTP 200 for both requests. The model did not identify the exact rice and bean varieties on its own. The other candidates were not independently verified.
- Live Lambda: updated from v0.22.6 to v0.22.7; AWS confirmed Successful and matching SHA-256 of the deployed ZIP. Scoped IAM reads added to the existing role. The temporary private S3 release artifact and bucket were deleted. The source is deliberately sanitized; no user photo is distributed.

- Production Amplify deployment: SUCCEEDED (v0.22.7). Live index, versioned app module, service worker and both public configuration files returned HTTP 200 and matched SHA-256 of the published archive. Live Chromium smoke passed at mobile 390×844 and desktop 1440×900: all four scan entry points and restaurant controls opened without page errors or horizontal overflow.
- DynamoDB lifetime usage: 294 before deployment, 296 after the two budget-reserved live requests; food-review lifetime 1, USDA external lookup lifetime 2. Existing counters were not reset.

Perform a representative labeled original-image regression before claiming a measured accuracy improvement.

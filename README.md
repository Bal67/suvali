# AllerWise (working name)

**Food allergies. For you and the people you love.** AllerWise is a food-allergy investigation companion for grocery shopping, cooking and dining out. Built for the AWS Amplify Your Ideas Competition, Daily Life Enhancement category.

[Try the app](https://suvali.amplify.app/) · [Original preview address](https://preview-c6aq--allerlens.amplify.app/)

## What it does

- **Instant first visit:** fictional, interactive label evidence with adjustable sample allergens; separate from the real profile or history until explicitly added. The three primary jobs are packaged food, restaurant menus and allergy cards.
- **Family table:** select all diners, see per-person and group counts, and prioritize menu descriptions with no selected terms detected for discussion with staff. No dish is certified suitable.
- **Offline basics and saved menus:** after a successful cached visit, use guest manual checks, local profile, card and saved menu snapshots offline. Menu snapshots store text, source and date on the device only, not the allergy profile; live lookups, model downloads and cloud sync require a connection. Saved menus may be outdated.
- **Dietary tracking:** additional gluten-containing grain terms and custom ingredient words are supported. These do not establish celiac suitability, halal certification or low-FODMAP compliance. Card text can be shared through the device's native share sheet when supported.


- Scan or enter barcodes to retrieve available product ingredients and allergen declarations from Open Food Facts.
- Photograph ingredient labels for device-first recognition and automatic structured ingredient registration, with optional Nova fallback. Ingredient entries are displayed individually, compound subingredients stay together, and allergen declarations and shared-equipment warnings stay separate. Barcode results use the same registered ingredient view. Original source wording is available only on demand for verification; manual correction is optional. Saved scans retain structured entries when history is enabled. A direct selected-allergen match displays a prominent avoid warning and highlighted ingredient evidence; advisory-only evidence is shown separately. Saved barcode and label results are automatically rechecked against the active profile without modifying the original record. This comparison runs locally and does not consume paid model calls.
- Upload or take a meal photo for automatic Amazon Nova 2 Lite recognition (or opt out for on-device Food-101). Select the dish that looks right to immediately see typical ingredients and possible allergens; no second analysis button is required.
- Photograph, paste or look up restaurant menus. Menu photos use device-first reading and optional Nova fallback, then show per-dish results automatically. Nova grounding returns public menu sources; one restaurant lookup immediately displays all retrieved dishes, per-dish allergen evidence indicators and questions to ask the kitchen. No review checkbox or second analysis request is required. The menu is unverified, not a safety rating. Manual source or description edits are optional. Equivalent requests can reuse a source-linked, six-hour DynamoDB cache.
- **Evidence Check:** after a barcode lookup, scan the exact package’s ingredient panel. Compare selected-allergen signals side by side from the crowdsourced database and the provisional package text, retaining findings from both sources. Differences are prompts for verification, not proof that a product changed.
- **Table Mode:** compare a single retrieved or photographed menu against up to eight diners, including signed-in family profiles and session-only guests. See each diner’s findings for every dish and combined questions for the kitchen. Comparisons run on-device, do not call Nova per diner, and are not stored in individual scan histories.
- Compare evidence against personal or family allergy profiles, generate an allergy card, and optionally save scan history, with read-only saved evidence separate from the new scan workflow. A guest can investigate without signing up.

**Important:** Suvali does not determine whether food is safe to eat. Photos and recipe models cannot confirm actual ingredients or cross-contact. Always verify the current label and preparation with the manufacturer or food preparer. The prototype has not been clinically validated.

## Try it locally

Node.js 22+ and Python 3.11+ recommended. The prebuilt guest UI needs no AWS keys.

```sh
npm ci
npm run build
npm test
python3 -m unittest discover -s tests -p test_nova_handler.py
npm run serve
```

Visit http://localhost:8000. Camera access needs HTTPS or localhost. External barcode, OCR and model data require internet access. With no cloud configuration, guest mode, local recognition and manual checks remain available; cloud accounts and restaurant search are disabled. Never use real allergy data in a demo account.

## Architecture

```mermaid
flowchart TD
  User[Responsive browser app] --> Amplify[AWS Amplify Gen 3 hosting]
  User --> Evidence[Local deterministic evidence engine]
  User --> OFF[Open Food Facts barcode lookup]
  User --> Local[Browser OCR and Food-101 fallback]
  User --> Auth[Amplify Auth and Data API]
  Auth --> DB[(Managed PostgreSQL with RLS)]
  User --> HTTP[API Gateway HTTP API]
  HTTP --> Lambda[Bounded Lambda handler]
  Lambda --> DDB[(DynamoDB reservations and menu cache)]
  Lambda --> Nova[Amazon Bedrock Nova 2 Lite]
  Nova --> Grounding[Nova web grounding]
```

The app distinguishes explicit ingredient-term matches, advisory statements, typical recipe possibilities and missing evidence. Menu snapshots contain public menu data only, not allergy profiles or personal results. Images sent to Nova are resized in the browser and not persisted by the Lambda handler. Cloud authentication uses email verification and account-specific PostgreSQL row-level security; history is opt-in.

## Configure and deploy your own copy

The checked-in source is sanitized for independent deployment. Existing live infrastructure identifiers, publishable key and API endpoint are deliberately absent. Set your own public build configuration:

| Variable | Purpose |
| --- | --- |
| AMPLIFY_BACKEND_URL | Your Amplify Gen 3 backend HTTPS endpoint (injected by Amplify) |
| AMPLIFY_BACKEND_PUBLISHABLE_KEY | Client publishable key, not an AWS credential (injected by Amplify) |
| SUVALI_AUTH_ORIGIN | Optional stable HTTPS app origin for email verification/reset |
| SUVALI_NOVA_ENDPOINT | Optional HTTPS API Gateway POST endpoint for the Nova handler |

Follow the current [AWS Amplify Gen 3 tutorial](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html) to install AWS CLI v2 and the Agent Toolkit skill. Check your own account/region and use a new app name; never overwrite an app with the same name.

```sh
aws agent-toolkit add-skill --skill-name aws-amplify
# Restart your coding agent, and ask it to use the installed skill.
npm run build
npm test
```

The `amplify.jsonc` config specifies verified email/password auth and a one-BCU backend; the SQL migrations define data and RLS. For prebuilt hosting, zip the **contents** of `dist/` with index.html at the archive root. Use Amplify's existing/new preview environment and the documented prebuilt artifact upload flow. To create a backend, use Amplify Gen 3 full-stack setup/migrations first. The app source is already in dist; a conventional CLI source deployment excludes deploy.output_directory, so move the source to an input directory and adapt the build before using automatic source packaging.

For a second, frontend-only Amplify app, preserve the existing backend URL and publishable client key in its private deployment build configuration. Set the new stable HTTPS origin in `SUVALI_AUTH_ORIGIN`; add exactly that verified domain to the existing backend's `backend.auth.trustedOrigins` and the existing Nova HTTP API's CORS origins. Keep the previous trusted origins and verification settings unchanged. Do not provision another database or reset the shared quota counters. Sign-in sessions and guest-only local storage are per website origin, so returning users must sign in on the new hostname and guest-only data is not copied automatically.

The Nova backend is opt-in. See [backend setup](backend/README.md) before creating separately metered resources. The included Lambda function template expects an existing execution role, usage table and API. It does not provision all supporting infrastructure. The repo does not include credentials, real user data, private Figma files, or production configuration.

## Cost and reliability

The hackathon deployment uses the Amplify Basic plan with no monthly plan fee and AWS account Free plan. Separate services are metered. On December 23, 2026, account-wide AWS Cost Explorer reported roughly $0.01 estimated gross month-to-date charges before credits and billing delays. A $10 budget alerts at 70% and 90%; alerts are not a hard cap.

Restaurant autocomplete uses the Amazon Location Service Places Suggest API (SingleUse, Label bucket) via the existing bounded API. It displays real point-of-interest labels, not model-generated places. Typing is debounced; optionally search using a city or explicit coarse device location. Select a branch to auto-fill the address; manual entry still works. Suggestions and coordinates are not stored as a Places index. The public menu itself is independently retrieved by Nova; review the location and citations. [Location data attribution](https://docs.aws.amazon.com/location/latest/developerguide/data-attribution.html).

Server-side lifetime and daily reservation limits apply even to guests. Places has its own non-expiring 2,000-call counter and per-day limits; the Ohio Label price verified on December 23, 2026 was $0.20 per 1,000 requests, or $0.40 before free-tier credits and ancillary costs at the app limit. Grounded menu searches are weighted; the cache has separately bounded hits and an atomic lease to prevent duplicate paid searches. Monitor API Gateway, Lambda, DynamoDB, Bedrock and hosting actual usage. Never enable overage or upgrade a plan without reviewing costs.

## Tests

The deterministic suite includes ingredient and barcode validation, evidence boundaries, menu cache expiry/citations/atomic reservations, auth callback logic, and PostgreSQL two-account isolation, history opt-out and deletion. Optional Playwright browser tests under tests/ require an installed Chromium; some use live services or a simulated camera. Run live tests only against an authorized test environment, with explicit ALLERLENS_URL. The privileged cloud-smoke script creates disposable test accounts and is not part of offline tests. Physical mobile camera and clinical validation remain separate.

## Sources and license

Original Suvali application code is MIT-licensed; see LICENSE. Third-party dependencies, images and font assets retain their own licenses and notices under dist/assets, dist/samples and dist/vendor/notices. No third-party content is relicensed.

- [AWS Amplify](https://docs.aws.amazon.com/amplify/latest/userguide/welcome.html)
- [Amazon Bedrock](https://aws.amazon.com/bedrock/)
- [Open Food Facts](https://openfoodfacts.github.io/documentation/)
- [Food-101 ONNX model](https://huggingface.co/onnx-community/swin-finetuned-food101-ONNX)
- [FDA food allergy information](https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/food-allergies)

### 0.18.4 — individual history management and international barcode evidence

Swipe left on a mobile history entry to reveal Delete, or use the desktop action / saved scan details. Deletion is confirmed and scoped to one scan and the current profile. Existing database row-level security remains in force. Exact barcode lookup requests localized ingredient fields, structured partial data and allergen/trace tags. Italian and German terms extend the existing English, Portuguese, Spanish and French matching dictionary. If the record has a public ingredient photo but no text, the device attempts OCR; these readings are provisional. Missing or unsupported-language data stays unknown and offers direct label capture linked to the barcode. A previous linked label is displayed separately with its date, never treated as current evidence. Neither a database match nor a previously read label guarantees safety. No additional cloud inference or service is required for these features.

### Product memory

Suvali can remember ingredient and allergen-advisory readings from real label scans linked to an exact barcode. Account-wide private memory is kept separate from allergy profiles and scan history, and earlier evidence is never a current safety verification. Opt-in community contributions make matching recent label readings available to other barcode scanners after two distinct verified accounts corroborate the text; conflicts suppress shared text. A separate reviewed catalog is reserved for authoritative review. See [Product memory](docs/PRODUCT-MEMORY.md).

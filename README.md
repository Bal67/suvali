# AllerWise (working name)

**Food allergies. For you and the people you love.** AllerWise is a food-allergy investigation companion for grocery shopping, cooking and dining out. Built for the AWS Amplify Your Ideas Competition, Daily Life Enhancement category.

[Try the app](https://suvali.amplify.app/) · [Original preview address](https://preview-c6aq--allerlens.amplify.app/)

## v0.23.0 · Multi-view meal recognition (release candidate)

A full photo and up to four overlapping detail views are sent in one bounded Nova 2 Lite request. Up to eight separate visible foods can be suggested, with approximate image regions, editable names, alternative matches, uncertainty states and optional recipe hypotheses. The prominent restaurant card from v0.22.9 and recent source-linked menu names can help identify dishes. Users can add, omit or correct names locally, or explicitly request another scan with a description. Opt-in community corrections and general USDA references are retained; neither verifies actual ingredients. See [recognition design and public-photo evaluation](docs/MEAL-RECOGNITION-V2.md). No new AWS service or paid subscription is required. The default Nova meal-photo request reserves two weighted units ($0.006 planning estimate); the optional operator-configured Qwen3 VL vision model reserves three ($0.009). Qwen performed well on the exploratory international examples, but activation requires authorization for its exact Bedrock model and a production smoke test. Other scan and review reservations are unchanged. A photo cannot establish ingredients, absence of allergens or cross-contact.

## v0.22.9 · Restaurant-aware meal scanner

A prominent optional restaurant card appears before the meal camera, accepts a restaurant name and city/branch, and shows the selected restaurant when collapsed. Recognition settings remain separate. No extra model calls or AWS service changes.

## v0.22.8 · Ingredients-first label results

Label and barcode results place readable ingredients immediately after the allergen finding, before account and profile details. A readable label with no selected terms matched is distinguished from an unreadable label; partial readings remain explicitly provisional. Compound ingredient wording is not misclassified as a standalone allergen statement. Differing device and Nova readings retain their exact wording for comparison, and both are checked for allergen terms. This release adds no cloud calls or changes to budget controls. The findings are not a safety determination; check the current package and cross-contact.

## v0.22.7 · Food intelligence

Nova identifies separate meal components. Review, correct, omit or add food names, then check possible exposures locally. Optional restaurant name and city/branch provide context before scanning. Verified-account users can explicitly share food identities; only names corroborated by three distinct accounts are retrieved as contextual hints, never as ingredient evidence. Reviewed food names automatically look up general USDA FoodData Central reference records through a bounded cache. No photos or allergy profiles are saved to the shared food database. The existing Nova 2 Lite, Lambda, DynamoDB, Amplify and API resources are reused; the new review path spends one existing lifetime budget unit and is separately capped.

See [food intelligence implementation and rollout](docs/FOOD-INTELLIGENCE.md) for schema, cost controls and limitations, and [release verification](docs/FOOD-INTELLIGENCE-TEST-RESULTS.md) for deterministic, browser and live API results.

## v0.22.5 · FAQ

The page is named FAQ on desktop and mobile. Links to `#about` now open `#faq`.

## v0.22.4 · Scan photos

Restored the food label and barcode scanner photography and framing from v0.22.1. Photo credits are in dist/assets/ATTRIBUTION.txt.

## v0.22.3 · About and FAQ

The About page at `#about` explains scan limitations, family profiles, restaurant cards and privacy. On mobile, use FAQ in the header. `#privacy` includes existing data controls and sources.

## v0.22.2 · Packaging photos

The food label and barcode views use photographs of printed packaging. Photo credits and licenses are available in About and in dist/assets/ATTRIBUTION.txt. The pasta hero and all other photography are unchanged.

## v0.22.1 · Photography

The scanner, recent checks and sign-in use locally hosted photography. See dist/assets/ATTRIBUTION.txt for the five new images and licenses. The pasta hero and scanner test inputs remain unchanged.

## v0.22.0 · Spiced Brick

Responsive desktop and mobile dashboards share the same profile and scan history. The mobile layout uses compact Figma shortcut illustrations, a single latest check and five fixed navigation tabs. The photos, typography, brand color and frosted top bar follow the approved AllerWise design. Run npm run build, npm test, python tests/web05_browser_test.py and python tests/card_browser_test.py. The source package omits deployment settings.

## v0.21.0 · Multilingual card preview

Open Card, choose a language with the dropdown or Find a language, and review the original names beside each translation. The 75 choices include English and regional variants. For a language outside the list or a custom translation, use Other and enter each line with a fluent speaker. That text stays in the current view. Changing the language, name setting or wording resets confirmation. Presentation, print, copy and share require the user to confirm review of non-English cards. The app cannot authenticate a reviewer or guarantee accuracy. All translated wording remains unverified. A fluent reviewer familiar with food allergies should validate each locale before public release.

Amazon Translate was blocked by the AWS organization policy. Standard public strings were drafted using Amazon Nova 2 Lite via Amazon Bedrock with DynamoDB usage reservations. No personal profiles, names or actual user-selected lists were sent to the model. Raw output contained mistakes including incorrect ingredients. The checked-in dictionary uses edited drafts, original English labels and alternate wording for failed responses. In some locales secondary instructions and review notices remain English. Built-in translations cover 15 predefined ingredient groups. Custom terms are preserved literally unless manually translated.

The package does not contact a translation API when a card opens. It works offline after a complete first load on HTTPS or localhost. Language preferences are local per profile. Only the three existing language codes are eligible for cloud sync. No new backend permissions, databases or deployments are needed for local previews. The saved archive has empty deployment settings. Serve dist on localhost to explore the guest UI.

For future drafts, scripts/draft-card-language.py takes a language code and runs in dry-run mode by default. The explicit request flag uses boto3 and BUDGET_TABLE, reserves two lifetime units and prints a review candidate. It never writes directly to the dictionary. Review the translated questions and individual allergen names independently. The optional AWS workflow is separate from npm run build.

Run npm test and python tests/card_browser_test.py with Python Playwright and Chromium to verify the behavior. Set CHROMIUM_PATH for a custom executable. Language coverage follows https://docs.aws.amazon.com/translate/latest/dg/what-is-languages.html.

## Web 05 · v0.20.1

Scan opens the barcode scanner from the desktop header and mobile tab bar. Switch to Meal, Label or Menu in the scanner. Quick scan on desktop requests camera access when you select Open camera.

The Sand & Warm Stone desktop layout starts at 901 CSS pixels. The four photo tiles open the existing food label, barcode, meal photo and restaurant menu flows. The smaller layout retains the family homepage.

The production bundle uses the existing account and scanner configuration. This source archive contains placeholders for both services. Edit the unversioned files in `dist` and run `npm run build` to regenerate the release. Run `python tests/web05_browser_test.py` after installing Python Playwright and Chromium. The test uses simulated accounts. Set `CHROMIUM_PATH` for a custom executable, and optionally point `BASELINE` to the previous release's dist directory for mobile screenshot comparisons.

## What it does

- **Sample checks:** fictional, interactive label evidence with adjustable sample allergens; separate from the real profile or history until explicitly added. The three primary jobs are packaged food, restaurant menus and allergy cards.
- **Offline basics and saved menus:** after a successful cached visit, use guest manual checks, local profile, card and saved menu snapshots offline. Menu snapshots store text, source and date on the device only, not the allergy profile; live lookups, model downloads and cloud sync require a connection. Saved menus may be outdated.
- **Dietary tracking:** additional gluten-containing grain terms and custom ingredient words are supported. These do not establish celiac suitability, halal certification or low-FODMAP compliance. Card text can be shared through the device's native share sheet when supported.


- Scan or enter barcodes to retrieve available product ingredients and allergen declarations from Open Food Facts.
- Photograph ingredient labels for device-first recognition and automatic structured ingredient registration, with optional Nova fallback. Ingredient entries are displayed individually, compound subingredients stay together, and allergen declarations and shared-equipment warnings stay separate. Barcode results use the same registered ingredient view. Original source wording is available only on demand for verification; manual correction is optional. Saved scans retain structured entries when history is enabled. A direct selected-allergen match displays a prominent avoid warning and highlighted ingredient evidence; advisory-only evidence is shown separately. Saved barcode and label results are automatically rechecked against the active profile without modifying the original record. This comparison runs locally and does not consume paid model calls.
- Upload or take a meal photo for automatic Amazon Nova 2 Lite recognition (or opt out for on-device Food-101). Review up to eight visible food components, compare alternatives and approximate regions, edit incorrect names or add missing foods, then check possible recipe hypotheses and allergens locally without another model invocation. Explicitly re-analyze with additional context if desired. On-device Food-101 remains a single-category fallback.
- Photograph, paste or look up restaurant menus. Menu photos use device-first reading and optional Nova fallback, then show per-dish results automatically. Nova grounding returns public menu sources; one restaurant lookup immediately displays all retrieved dishes, per-dish allergen evidence indicators and questions to ask the kitchen. No review checkbox or second analysis request is required. The menu is unverified, not a safety rating. Manual source or description edits are optional. Equivalent requests can reuse a source-linked, six-hour DynamoDB cache.
- **Barcode-to-label fallback:** after a barcode lookup, scan the exact package’s ingredient panel. Compare selected-allergen signals side by side from the crowdsourced database and the provisional package text, retaining findings from both sources. Differences are prompts for verification, not proof that a product changed.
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

**December 30, 2026 — backend budget follow-up:** The non-expiring global allowance is 2,500 weighted units, preserving previous usage. Ordinary Nova scans and food reviews use one unit; uncached grounded restaurant searches use 20. An additional atomic UTC-month ledger reserves integer microdollars for cloud actions, with a $7 variable reservation cap and $1 allowance for unmetered/earlier spending ($8 planning target, $2 buffer under the unchanged $10 AWS budget). This is an estimate, not a billing guarantee. See [budget guard](docs/BUDGET-GUARD.md). The v0.22.7 frontend and model are unchanged.

The hackathon deployment uses the Amplify Basic plan with no monthly plan fee and AWS account Free plan. Separate services are metered. On December 30, 2026, account-wide AWS Cost Explorer reported roughly $0.53 estimated gross December charges before credits and billing delays. A $10 budget alerts at 70% and 90%; alerts are not a hard cap.

Restaurant autocomplete uses the Amazon Location Service Places Suggest API (SingleUse, Label bucket) via the existing bounded API. It displays real point-of-interest labels, not model-generated places. Typing is debounced; optionally search using a city or explicit coarse device location. Select a branch to auto-fill the address; manual entry still works. Suggestions and coordinates are not stored as a Places index. The public menu itself is independently retrieved by Nova; review the location and citations. [Location data attribution](https://docs.aws.amazon.com/location/latest/developerguide/data-attribution.html).

Server-side lifetime and daily reservation limits apply even to guests. Places has its own non-expiring 2,000-call counter and per-day limits; the Ohio Label price verified on December 23, 2026 was $0.20 per 1,000 requests, or $0.40 before free-tier credits and ancillary costs at the app limit. Grounded menu searches are weighted; the cache has separately bounded hits and an atomic lease to prevent duplicate paid searches. Monitor API Gateway, Lambda, DynamoDB, Bedrock and hosting actual usage. Never enable overage or upgrade a plan without reviewing costs.

## Tests

The deterministic suite includes independent food component recognition contracts, signed review receipts, opt-in correction corroboration, restaurant scoping, USDA caching, correction metrics, ingredient and barcode validation, evidence boundaries, menu cache expiry/citations/atomic reservations, auth callback logic, and PostgreSQL two-account isolation, history opt-out and deletion. Optional Playwright browser tests under tests/ require an installed Chromium; some use live services or a simulated camera. Run live tests only against an authorized test environment, with explicit ALLERLENS_URL. The privileged cloud-smoke script creates disposable test accounts and is not part of offline tests. Physical mobile camera and clinical validation remain separate.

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

# AllerWise meal recognition v0.23.0

## Design

Cal AI publicly describes photo analysis, breaking a meal into foods, nutrition database matching and manual edits. MyFitnessPal and Foodvisor also describe photo-to-food workflows. AllerWise implements comparable **food identification functionality independently**, in its existing visual design. Competitors' internal models, training data, segmentation, scores and evaluation protocols are not public; this is not a reproduction of their proprietary architecture, UI or accuracy. In particular, calorie/mass estimates, phone depth sensors and nutrition logging are outside the allergy companion's scope.

- [Cal AI](https://www.calai.app/)
- [MyFitnessPal Meal Scan](https://support.myfitnesspal.com/hc/en-us/articles/360058391411-Meal-Scan)
- [Foodvisor](https://www.foodvisor.io/)
- [Amazon Nova multimodal understanding](https://docs.aws.amazon.com/nova/latest/userguide/what-is-nova.html)
- [USDA FoodData Central](https://fdc.nal.usda.gov/)

1. Decode the original meal photo on device. Preserve aspect ratio and encode a full 1400px image plus up to four overlapping detail crops (62% of the frame in both dimensions, up to 760px). Limit combined base64 to 980,000 characters; gracefully fall back to the full image alone when necessary. Label and menu scans stay single-image.
2. One server request validates the JPEGs and total size before using the existing atomic budget reservation. Nova 2 Lite receives the full meal and detail views in one request, with instructions to separate independent visible servings and avoid inventing hidden ingredients or treating a plate of sides as a single named dish.
3. Retrieve corroborated food-name hints and fresh, source-linked menu names for the exact optional restaurant context using existing DynamoDB records only. Do not start a second paid restaurant web search automatically. These are identity hints, not evidence of ingredients.
4. Validate the returned scene, quality issue, at most eight component names, alternative labels, visual clues and optional normalized region coordinates. Unidentified foods have no recipe hypotheses. Generic visually ambiguous food categories remain provisional. Oversize image markers on multi-food photos are hidden rather than presented as a useful localization.
5. Show editable names, alternatives, approximate image regions and possible recipe ingredients. All names remain visual suggestions. Users can correct or add names locally, omit items and check their profile. They can explicitly request another cloud scan with a description. The model never sees the allergy profile.
6. Existing opt-in food-name correction and bounded USDA name lookup remain available. USDA describes general foods, not the actual restaurant's preparation. Reviewed names, not meal photos or allergy profiles, contribute to the community catalog. A photo cannot establish actual ingredients, allergen absence or cross-contact.

## Exploratory model evaluation — January 2, 2027

Actual Bedrock InvokeModel responses, not simulated. Same model ID and source image for each baseline/first multi-view pair, baseline used one JPEG at max 850px and 600 output tokens; trial used the same full view and four overlapping detail crops at max 520px, 1800 output tokens. JPEG quality 64. Production uses up to 1400/760px. The two later prompt trials used the same multiview inputs. The selected release prompt is the uncertainty-focused second trial (called **final** in the JSON), with server-side bounds and conservative ambiguity normalization. The meal-level context trial was rejected due to invented cuisine/food details. These are exploratory examples, not held-out accuracy statistics; the same photos informed prompt changes and no competitor was run against the photos.

| Public image | Previous pipeline | Initial multi-view trial | Selected prompt / observations |
| --- | --- | --- | --- |
| Mexican plate | Rice, guacamole, salad, beans | Six items including refried beans, salsa, sour cream; Spanish/Mexican rice alternatives | Mexican rice, refried beans, guacamole, salsa, lettuce salad, sour cream; Spanish rice alternative |
| Full British breakfast | 4 suggestions | 7 suggestions including tomato, mushrooms and hash browns | First trial only; toast was included in an egg clue rather than independently listed |
| Nasi lemak | 4 suggestions | 8 suggestions; includes cucumber, other visible items | Still confused peanuts with beans; correct manually, not proof of allergen absence |
| Nasi lemak ayam | Not tested in baseline | Not tested in first trial | Lite identified chicken, egg, rice, but misidentified sauce and beans/peanuts. Pro identified peanuts and chili sauce in this particular photo. |
| Dumplings | Dumplings, sauce, garnish | Same three; full-image boxes unreliable | First trial only; suppress oversized markers on multi-food photos |
| Pizza | Pizza | Pizza, not separate toppings | First trial only |
| Salad | Four individual ingredients | Salad plus croutons and garnish | Still duplicates some integrated ingredients; user confirmation needed |
| Printed food label | No candidates | No candidates, explicit not-food result | First trial only |

Nova Pro was tested on three plates. It improved some details (peanuts on the ayam plate) but still mislabeled peanuts on the other nasi lemak plate and returned broader names on the Mexican plate. Nova 2 Lite remains the default deployment configuration; no production role or model permission has been changed. Claude profiles were listed as active, but the account's model agreement availability was NOT_AVAILABLE; no agreement, subscription or invocation was initiated. This evaluation cannot validate a competitor-level recognition rate.

Public photos:
- [La Casa Restaurant – Sarah Stierch – May 2018](https://commons.wikimedia.org/wiki/File:La_Casa_Restaurant_-_Sarah_Stierch_-_May_2018.jpg), Sarah Stierch/Missvain, CC BY 4.0.
- [British breakfast](https://commons.wikimedia.org/wiki/File:British_breakfast.jpg), Arnaud 25, CC BY-SA 4.0.
- [Malaysian cuisine – Nasi Lemak](https://commons.wikimedia.org/wiki/File:Malaysian_cuisine_-_Nasi_Lemak.jpg), Apluswiki, CC BY-SA 4.0.
- [Nasi Lemak Ayam](https://commons.wikimedia.org/wiki/File:Nasi_Lemak_Ayam.jpg), CherylGarnet, CC BY-SA 4.0.
- Existing bundled pizza, meal photo, salad and synthetic label: see dist/assets/ATTRIBUTION.txt.

Detailed observed labels, alternatives and model token counts: [public evaluation JSON](MEAL-RECOGNITION-BENCHMARK.json). No private food photo was submitted to AWS or included in the repository. At the published planning rates of Nova 2 Lite $0.30/$2.50 and Nova Pro $0.80/$3.20 per million input/output tokens, 25 successful comparison calls cost approximately $0.055 in model token charges; a preliminary public-photo pilot added less than $0.001. This is an estimate, not a finalized bill or exact overall AWS spend. See [AWS Bedrock pricing](https://aws.amazon.com/bedrock/pricing/).

## Vision-specialized model comparison and optional integration

Eight additional actual Bedrock InvokeModel requests used Qwen3 VL 235B (model ID `qwen.qwen3-vl-235b-a22b`) with the same selected prompt and JPEG views. The model already had agreement/authorization/entitlement and regional availability; no agreement or subscription was initiated. See the [AWS model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-qwen-qwen3-vl-235b-a22b.html). Results included Mexican rice, refried beans, guacamole, pico de gallo, sour cream and shredded lettuce; nasi lemak (with peanuts, dried anchovies and egg in visual clues/recipe hypotheses but grouped as a single dish); separate nasi lemak ayam components including roasted peanuts and sambal; seven breakfast components; gyoza/potsticker alternatives; Margherita pizza; and correctly rejected the printed label. On the salad image, it suggested multiple uncertain/possibly incorrect ingredients. No model can establish actual ingredient content. The models were not evaluated against a clinically annotated or representative dataset.

The Qwen model merits a controlled production pilot because it handled the two Malaysian examples more specifically, while preserving the Mexican component identities and simple-food behavior. An independent operator-only `FOOD_MODEL_ID` configuration has been implemented (default existing Nova 2 Lite; allowed alternative Qwen3 VL). Qwen takes a single native Bedrock InvokeModel request with the same bounded images and no automatic paid fallback. Reserve three weighted units ($0.009 estimated) for this path; label/menu OCR, grounding and food-reference reviews continue using their existing behavior and quota. The frontend accepts either identified provider and discloses AWS cloud recognition. Enabling Qwen in the existing Lambda requires owner approval and verified least-privilege `bedrock:InvokeModel` access to the exact Qwen model in us-east-1; no IAM changes or production configuration edits were made in this work. The code can be deployed with Nova unchanged while Qwen remains disabled. Qwen's actual response time under production concurrency and large-image token distribution must still be verified. No silent secondary model call occurs.

At estimated Qwen rates of $0.53/$2.66 per million tokens, its eight public-photo requests added about $0.019; the 33 successful comparison calls totaled about $0.074 before the under-$0.001 pilot. This is a token-based estimate, not a finalized bill.

## Budget and release gates

The default enhanced Nova meal scan reserves two lifetime units and $0.006 of the existing monthly planning cap, including if inference fails. Retain 2,500 lifetime units and $7 monthly variable guard under the existing $10 budget. The user allowed up to $20 for work on recognition, but no recurring budget increase was necessary. A full Nova scan followed by optional food-reference review reserves two plus one units; Qwen reserves three plus one units. The previous budget guard remains a planning control, not a guaranteed AWS hard stop. No new resources or permissions.

Local verification: build successful, 118 JavaScript tests passed; 53 Python tests passed and one optional private-fixture test skipped. The optional Qwen path has tests for the one-call request, three-unit reservation, no automatic fallback, operator-only model ID and unchanged OCR behavior. The Python protocol tests include one five-image call, malformed inputs rejected before spend, output bounds, one-image OCR compatibility, no-food output, and the atomic weighted reservation. Additional browser assertions cover food regions, alternate correction, user context rescan and no new request for local edits. Local Chromium was unavailable, so the branch-scoped GitHub Actions workflow ran build, JavaScript, Python and the intercepted public-fixture mobile and desktop Chromium tests on a standard public-repository runner. [Run 53319299130](https://github.com/Bal67/suvali/actions/runs/53319299130) completed successfully for the Nova-only release candidate. [Final run 53321250994](https://github.com/Bal67/suvali/actions/runs/53321250994) passed build, all 118 JavaScript tests, 53 Python tests (one optional private-fixture case skipped), mobile Qwen and desktop Nova mocked recognition, and the modernized legacy scanner regression covering label/barcode/menu/history. Earlier expanded runs exposed stale homepage and label-button selectors; the tests were updated to target current controls and rerun without skipping them. Production smoke tests and deployment remain pending owner authorization. No AWS credentials, paid inference or private photo were used during CI.


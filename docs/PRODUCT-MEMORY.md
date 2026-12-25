# Suvali product memory

Product memory is a separate account-wide evidence store, not a scan-history or allergy-profile store.

## Use

- Barcode first: scan a product and choose **Scan & remember label** to photograph the exact same package. A sufficiently complete automatic ingredient/advisory reading is saved.
- Label first: scan the label, choose **Link barcode & remember**, then scan the barcode on that same package.
- The scanner reads on-device first and uses the existing budget-limited Nova fallback only if needed. Memory does not call Nova.
- History → **Product memory** lists saved readings and permits single-reading deletion. History deletion is separate.
- Later barcode lookups display prior readings separately from current database results. Matching uses the active profile locally, with no account identity or allergy data in ingredient records.

## Identity and scope

UPC-A, EAN-8, EAN-13 and GTIN-14 are checksum-validated, then normalized to 14 digits without changing packaging indicator digits. UPC-E is expanded by the existing scanner when its symbology is recognized. Never guess a missing digit.

The private `suvali_product_labels` table stores the GTIN, product name (or code fallback), extracted ingredient and advisory text, language, reading source and timestamp. RLS restricts reads, inserts and deletes to the authenticated owner. The same account can reuse observations across family profiles; distinct accounts cannot see each other's saved readings. Duplicate identical readings do not consume additional slots. There are at most 100 readings per account, four per exact code and 6,000 bytes per label. No images or allergy settings are written to this table.

The separate `suvali_product_catalog` table is prepared for eventually publishing independently reviewed, nonpersonal product evidence. Clients have read-only access to published rows. This release does not anonymously submit or automatically publish user labels. A future contributor consent, moderation and review process is required before sharing. This prevents one incorrect or malicious entry from becoming everybody's ingredient record.

## Safety

Earlier package evidence is not verification of the current package. A brand may change recipes, label wording, manufacturing locations or regional variants. OCR can miss text. Prior positive matches are visible, and multiple differing readings are flagged, but never inferred as a current package's facts. An absent match is not evidence of safety. Require a new current label when uncertain; do not eat if a known allergen is listed or the product cannot be verified.

## Cost and deployment

The additive migration `20261225033200_product_memory.sql` reuses the existing Amplify Gen 3 managed PostgreSQL branch. No new model, Lambda, database instance, API gateway, storage bucket, or paid plan is required. Existing database capacity and storage limits remain; the per-account quota reduces excess growth but does not guarantee the total AWS account bill. Test with `npm test`; the PostgreSQL test checks actual role isolation, write limits and publication permissions. The browser UI test uses a mock SDK and no real AWS account or paid model calls.

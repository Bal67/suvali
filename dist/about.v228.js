// Public help uses the same in-app destinations as the scan and profile screens.
const questions = [
  [
    'Can a scan confirm food is safe?',
    'No. A scan can miss an ingredient, and it can’t tell you whether food touched an allergen during preparation. Check the full label every time. If anything is unclear, ask the manufacturer or the kitchen before you eat.'
  ],
  [
    'How do I check food for my child?',
    'Choose the allergies you want to check for, then scan the food label or barcode. If you have family profiles, switch to the right person first. Check the name and allergies shown on Home before each scan.',
    'data-page="profile"', 'Edit allergies'
  ],
  [
    'What if a barcode is missing or incorrect?',
    'A barcode looks up a product record. That record can be incomplete or out of date. Photograph the ingredients on the package in your hand, including any allergen warnings, and compare the text with the original.',
    'data-mode="label"', 'Check a food label'
  ],
  [
    'Can a meal photo reveal hidden ingredients?',
    'A photo can suggest separate food items and common recipe ingredients. Confirm, change or remove each suggested food before checking the meal. It can’t show what went into a sauce, which oil was used or whether a fryer was shared. Use the suggestions to decide what to ask the cook.'
  ],
  [
    'How do I use my allergy card?',
    'Open your allergy card, choose the language and review each ingredient before showing it to staff. Custom entries may stay in the original language. Ask the kitchen to confirm the ingredients and how the dish is prepared.',
    'data-page="passport"', 'Open allergy card'
  ],
  [
    'Do I need an account?',
    'You can check food as a guest. Your guest profile stays in this browser. Sign in if you want to sync profiles across devices or switch between family members.',
    'data-page="account"', 'Account and family profiles'
  ],
  [
    'Where do my photos go?',
    'Labels and menus are read on your device first. If cloud reading is on, an unclear image may be resized and sent to AWS. Meal photos use cloud recognition by default when available. Turn it off in the scan options to keep the photo on your device. Reviewed food names may be queried against USDA FoodData Central. Signed-in users can optionally share food-name corrections for recognition; photos and allergy profiles are not retained in the shared food database.'
  ],
  [
    'How do I delete my data?',
    'On this device, use Clear local data under Data & privacy for guest records. For a signed-in account, choose Manage synced data.',
    'data-page="privacy"', 'Data &amp; privacy'
  ]
];

export function aboutView() {
  return `<article class="aw-about" aria-labelledby="about-title">
    <div class="aw-about-intro">
      <h1 id="about-title">FAQ</h1>
      <p>AllerWise helps you check food labels for allergens and tell restaurant staff what you need to avoid.</p>
      <img src="assets/card.webp?v=222" alt="" width="950" height="1080">
      <button class="text-link" data-action="guided-label">Try a sample scan <span aria-hidden="true">↗</span></button>
    </div>
    <section class="aw-faq" aria-labelledby="faq-title">
      <h2 id="faq-title">Frequently asked questions</h2>
      ${questions.map(([question,answer,target,label],index)=>`
        <details${index===0?' open':''}>
          <summary>${question}<span aria-hidden="true"></span></summary>
          <div><p>${answer}</p>${target?`<button class="text-link" ${target}>${label} <span aria-hidden="true">→</span></button>`:''}</div>
        </details>`).join('')}
      <button class="text-link aw-privacy-link" data-page="privacy">Data, privacy &amp; sources <span aria-hidden="true">↗</span></button>
    </section>
  </article>`;
}

# UI update: MCP capture discoverability and readable type

- Promoted Create maternal card and Create child card into the MCP page hero so entry is visible immediately rather than below the record library.
- Added a clear upload instruction strip and empty-state actions. The editor shows Take photo and Upload image side by side, image preview, then Extract text for review.
- Added client-side validation for JPG, PNG and WEBP images up to 8 MB.
- Added a clear field-worker sign-in path in District Authority. District accounts remain read/print only; field-worker accounts perform medical field confirmation and save.
- Increased MCP labels, form values, buttons, record cards and helper text. Improved contrast and type sizes in Growth Predictor, Data Quality, care pages, tables and chart axes.
- Kept Mother & Child Care, Child Health Predictor, Data Trust Lab, Child Reports and other existing sections independent from Digital MCP Card.
- Kept the existing rule that extracted clinical information is only saved after every populated field has been confirmed by a field worker.


# Guest OCR and Maternal & Child Care reference layout

- Made Digital MCP Card entry available in guest mode from both District Authority and Worker workspaces. Camera capture, JPG/PNG/WEBP upload, 23-language OCR selection, review, editing and print preview no longer require login.
- Added a public, rate-limited OCR endpoint. Images are validated and processed in memory; neither the source image nor extracted data is retained by the OCR route.
- Guest saves are session-only and explicitly marked as previews. They remain available while navigating the current browser tab and are cleared when the guest exits the workspace or switches to a signed-in session. Official centre records still require an authenticated field worker, all populated fields confirmed and the final worker verification statement.
- Expanded the MCP card-language selector to all 23 language choices in the app input catalog. Fifteen use dedicated Tesseract packs and eight are clearly marked script fallbacks.
- Reworked Maternal & Child Care to follow the supplied reference: header and top actions, Maternal Register card, Upcoming Follow-ups card, and a larger Care Timeline panel with newest events first. Values and event counts are derived from the centre care register, not hardcoded sample figures.
- Actions and Referrals are now separate sidebar pages in both district and worker workspaces. Maternal & Child Care is focused on the maternal register and care timeline.
- Kept Digital MCP Card and Maternal & Child Care as separate sidebar sections. The worker label now matches the Maternal & Child Care section title.
- Kept the reference-page follow-up and service buttons usable for district administrators, including reopening a completed care record with an audited new follow-up. Field workers still cannot reopen a completed record outside their assignment.

## Validation for this update

- Backend: 27 tests passed against a fresh temporary SQLite database; one pre-existing test was skipped and the SimPy-only resource-clock test was excluded because SimPy is not available in this build environment.
- Frontend catalog: 1,070 translation keys verified.
- Modified TSX files: syntax parsing passed for Workspace, Care, DigitalMCPCard and AdminTools; the shared care helper also parsed successfully.
- OCR runtime: Tesseract reports the `eng`, `hin` and `mar` language packs in this environment.
- Full Vite production build was not verified because npm dependency downloads timed out. `Start_Windows.bat` now builds the frontend with `npm ci` and `npm run build` on first launch when Node.js 22.12+ is installed.


# Multilingual MCP and independent workspace navigation

- Kept Digital MCP Card available in both District Authority and Worker navigation while the interface is switched between English, Hindi and Marathi.
- Added all 23 Indian-language choices from the microphone input catalog to the MCP card OCR language selector. Fifteen languages have dedicated Tesseract traineddata packs; Konkani, Kashmiri, Sindhi, Santali, Manipuri, Bodo, Maithili and Dogri use related-script OCR fallbacks and display a manual-review warning.
- Added dedicated Tesseract language packages to `apt.txt`; guest OCR stays public, rate limited and non-persistent, and official saving remains worker verified.
- Renamed About Data to Data Trust Lab. Its navigation now contains separate Data Trust Lab and Data Quality Checker pages alongside district data and permitted imports.
- Added standalone Actions and Referrals pages to District Authority and field-worker navigation. Removed ActionCentre from Maternal & Child Care; worker daily tasks now link to the separate pages.
- ASHA and ANM views retain assignment-scoped records. Their action page is read-only where the API does not permit action status changes, while referral permissions remain unchanged.


## Validation for multilingual navigation update

- MCP-specific backend suite: 7 tests passed, including the complete 23-language OCR catalog and explicit script-fallback review mode.
- Frontend catalog and navigation verifier: 1,081 UI keys verified; all 23 MCP OCR language choices and 23 speech input options detected.
- Backend Python compilation passed.
- The full backend suite reports 29 passed and 1 skipped; one unrelated simulation resource-clock test requires SimPy, which is not installed in this environment.
- Frontend JSX/TSX syntax is validated separately. A full Vite production build remains unverified because frontend dependencies are not installed in this environment.

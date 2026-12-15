# UI update: MCP capture discoverability and readable type

- Promoted Create maternal card and Create child card into the MCP page hero so entry is visible immediately rather than below the record library.
- Added a clear upload instruction strip and empty-state actions. The editor shows Take photo and Upload image side by side, image preview, then Extract text for review.
- Added client-side validation for JPG, PNG and WEBP images up to 8 MB.
- Added a clear field-worker sign-in path in District Authority. District accounts remain read/print only; field-worker accounts perform medical field confirmation and save.
- Increased MCP labels, form values, buttons, record cards and helper text. Improved contrast and type sizes in Growth Predictor, Data Quality, care pages, tables and chart axes.
- Kept Mother & Child Care, Child Health Predictor, About Data, Child Reports and other existing sections independent from Digital MCP Card.
- Kept the existing rule that extracted clinical information is only saved after every populated field has been confirmed by a field worker.


# Guest OCR and Maternal & Child Care reference layout

- Made Digital MCP Card entry available in guest mode from both District Authority and Worker workspaces. Camera capture, JPG/PNG/WEBP upload, English/Hindi/Marathi OCR, review, editing and print preview no longer require login.
- Added a public, rate-limited OCR endpoint. Images are validated and processed in memory; neither the source image nor extracted data is retained by the OCR route.
- Guest saves are session-only and explicitly marked as previews. They remain available while navigating the current browser tab and are cleared when the guest exits the workspace or switches to a signed-in session. Official centre records still require an authenticated field worker, all populated fields confirmed and the final worker verification statement.
- Added an OCR language selector (Auto, English, Hindi and Marathi) so the matching Tesseract language packs can be selected instead of always combining all languages.
- Reworked Maternal & Child Care to follow the supplied reference: header and top actions, Maternal Register card, Upcoming Follow-ups card, and a larger Care Timeline panel with newest events first. Values and event counts are derived from the centre care register, not hardcoded sample figures.
- Consolidated district Actions and Referrals into in-page tabs below the maternal care register. Removed separate district navigation pages for those tabs. Worker referrals remain accessible inside Daily tasks.
- Kept Digital MCP Card and Maternal & Child Care as separate sidebar sections. The worker label now matches the Maternal & Child Care section title.
- Kept the reference-page follow-up and service buttons usable for district administrators, including reopening a completed care record with an audited new follow-up. Field workers still cannot reopen a completed record outside their assignment.

## Validation for this update

- Backend: 27 tests passed against a fresh temporary SQLite database; one pre-existing test was skipped and the SimPy-only resource-clock test was excluded because SimPy is not available in this build environment.
- Frontend catalog: 1,070 translation keys verified.
- Modified TSX files: syntax parsing passed for Workspace, Care, DigitalMCPCard and AdminTools; the shared care helper also parsed successfully.
- OCR runtime: Tesseract reports the `eng`, `hin` and `mar` language packs in this environment.
- Full Vite production build was not verified because npm dependency downloads timed out. `Start_Windows.bat` now builds the frontend with `npm ci` and `npm run build` on first launch when Node.js 22.12+ is installed.

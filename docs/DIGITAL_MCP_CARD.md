# Digital MCP Card

The Digital MCP Card area is available as its own sidebar section in both District Authority and Worker workspaces.

## Supported workflow

1. A guest or field worker starts a maternal or child record. Guests can complete a temporary preview without an account; field workers can create an official centre record.
2. The worker captures a physical card with a mobile camera or uploads a JPG, PNG, WEBP or TIFF image up to 8 MB.
3. The API runs transient Tesseract OCR with a 23-language card-language selector aligned to the app's Indian-language input list. Dedicated traineddata packs are used for English, Assamese, Bengali, Gujarati, Hindi, Kannada, Malayalam, Marathi, Nepali, Odia, Punjabi, Sanskrit, Tamil, Telugu and Urdu. Konkani, Kashmiri, Sindhi, Santali, Manipuri, Bodo, Maithili and Dogri use clearly identified related-script fallback models; these require especially careful manual comparison, and scripts without a compatible traineddata model may need manual entry. The response includes OCR text and only field suggestions that match an explicitly labelled value. OCR output is a suggestion, not a verified clinical fact.
4. The user reviews the original MCP card, corrects the suggested fields and confirms each populated field. This capture, OCR, editing and print-preview flow is available in guest mode without login.
5. Guest users may save a session-only preview in the current browser tab session. The preview is held in session storage so it remains available while navigating between app sections or refreshing the tab, and it is cleared when the guest exits the workspace or switches to a signed-in session. It is clearly marked as a preview, is not sent to the database and is not represented as a worker-verified health record.
6. To save an official centre record, an authenticated field worker must check the final verification statement and save. The API rejects the save if any populated field is unconfirmed or the final worker confirmation is missing.
7. The verified digital card can be edited by an assigned field-worker account and printed from its detail view.

Maternal cards support mother details, pregnancy history, LMP and EDD, ANC visit history, haemoglobin, blood pressure, linked pregnancy register records, birth details, breastfeeding guidance, immunisation, nutrition services and follow-ups. Child cards support child and caregiver details, birth information, breastfeeding guidance, immunisation, nutrition services and follow-ups.

## Permissions

- Field accounts (`worker`, `asha`, `anm`) can create and edit records assigned to their centre and verify them before saving.
- District and block management accounts can view and print cards within their visibility scope. They cannot submit a card as worker-verified.
- The API checks centre scope on MCP record reads, creates and updates. Each official saved change creates an audit event.
- OCR is exposed through a separate public, rate-limited endpoint. It validates image type and size, processes bytes in memory and does not write images or OCR suggestions to the database.
- Guest users can capture, extract, edit and print a session-only preview without login. Official database records and worker verification still require an authenticated field-worker account.

## OCR setup

### Render

The repository root contains `apt.txt` with Tesseract and 15 dedicated Indian-language OCR packs. `api/requirements.txt` includes Pillow and pytesseract. Render installs the system packages during its native-runtime build and the Python packages through the existing build command. The current Render start command runs `alembic upgrade head`, which applies migration `0004_digital_mcp_cards`.

### Windows local setup

Install Tesseract OCR 5 and the language data you intend to use (the recommended set is listed in the repository-root `apt.txt`), then make sure `tesseract.exe` is on `PATH`. Confirm with:

```powershell
tesseract --list-langs
```

The list should include the language packs you want to use (the recommended deployment set is listed in `apt.txt`). Restart the terminal after changing `PATH`. The application still allows manual data entry when OCR is unavailable; the extraction button will report that the OCR service is not configured.

## Data handling and clinical safety

- Source image bytes are processed in memory by the extraction endpoint and are not written to disk or retained in the MCP database.
- OCR text and suggestions are returned to the requesting browser, including guest sessions. The user must compare each populated value with the physical source card. No extracted medical field is automatically marked verified.
- Only the reviewed field values, verification field list, worker ID and timestamps are stored in `digital_mcp_cards`. The source image is not stored.
- The API rejects saves unless all non-empty fields are present in `verified_fields` and `worker_confirmed` is true. Editing an existing value clears its field confirmation in the browser until the worker reviews it again.
- Use HTTPS for deployed access, restrict accounts to assigned centres, protect database backups and follow the deployment authority's approved retention and consent policies. Do not use real beneficiary data in the guest preview.
- The digital copy supports continuity of record keeping. It is not a clinical diagnosis, does not replace the original MCP card and must be checked by qualified health personnel when clinical decisions are made.

## Database

The new table is `digital_mcp_cards`. Apply migrations from the `api` directory:

```sh
alembic upgrade head
```

Local development uses the existing `Base.metadata.create_all` initialisation path. Existing production databases receive the new table through Alembic migration `0004_digital_mcp_cards`.

## Where to find capture and upload actions

- In either the **District Authority** or **Worker** guest workspace, open **Digital MCP Card** in the sidebar. Guest mode also shows **Create maternal card** and **Create child card**; no login is required for capture, OCR, editing or print preview.
- After selecting a card type, use **Take photo** to open the phone camera, or **Upload image** to choose a saved JPG, PNG or WEBP file. The selected image is previewed in the Source Document panel before extraction.
- Choose one of the 23 card-language options, then **Extract text for review**. Dedicated language packs are available for 15 languages; eight use related-script models and need closer comparison with the physical card. Correct and confirm each populated field. Guest users can save a session-only preview, which is not an official record.
- For an official centre record, sign in as a field worker, verify every populated field and confirm the worker statement before saving. District accounts can still view and print centre records but cannot submit them as worker-verified.
- Maternal & Child Care is a separate sidebar section with the Maternal Register and Care Timeline reference layout. **Actions** and **Referrals** are independent sidebar pages in both district and worker workspaces. **Data Trust Lab** is a parent section with separate Data Trust Lab and Data Quality Checker views. The Child Growth Predictor and child reports remain separate.

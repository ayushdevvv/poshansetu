# Digital MCP Card

The Digital MCP Card area is available as its own sidebar section in both District Authority and Worker workspaces.

## Supported workflow

1. A field worker starts a maternal or child record.
2. The worker captures a physical card with a mobile camera or uploads a JPG, PNG, WEBP or TIFF image up to 8 MB.
3. The API runs local Tesseract OCR using the installed English, Hindi and Marathi language packs. The response includes the OCR text and only those field suggestions that match an explicitly labelled value. OCR output is a suggestion, not a verified clinical fact.
4. The worker checks the original MCP card, corrects the suggested fields and marks every populated field as confirmed.
5. The worker checks the final verification statement and saves. The API rejects the save if any populated field is unconfirmed or the final worker confirmation is missing.
6. The verified digital card can be edited by a field-worker account and printed from its detail view.

Maternal cards support mother details, pregnancy history, LMP and EDD, ANC visit history, haemoglobin, blood pressure, linked pregnancy register records, birth details, breastfeeding guidance, immunisation, nutrition services and follow-ups. Child cards support child and caregiver details, birth information, breastfeeding guidance, immunisation, nutrition services and follow-ups.

## Permissions

- Field accounts (`worker`, `asha`, `anm`) can create and edit records assigned to their centre and verify them before saving.
- District and block management accounts can view and print cards within their visibility scope. They cannot submit a card as worker-verified.
- The API checks centre scope on reads, OCR uploads, creates and updates. Each saved change creates an audit event.
- Guest preview has no database access for MCP records. It can exercise the editor in page memory only; OCR and persistent saving require a signed-in field-worker account.

## OCR setup

### Render

The repository root contains `apt.txt` with Tesseract and the English, Hindi and Marathi language packs. `api/requirements.txt` includes Pillow and pytesseract. Render installs the system packages during its native-runtime build and the Python packages through the existing build command. The current Render start command runs `alembic upgrade head`, which applies migration `0004_digital_mcp_cards`.

### Windows local setup

Install Tesseract OCR 5 and its English, Hindi and Marathi language data, then make sure `tesseract.exe` is on `PATH`. Confirm with:

```powershell
tesseract --list-langs
```

The list should include `eng`, `hin` and `mar`. Restart the terminal after changing `PATH`. The application still allows manual data entry when OCR is unavailable; the extraction button will report that the OCR service is not configured.

## Data handling and clinical safety

- Source image bytes are processed in memory by the extraction endpoint and are not written to disk or retained in the MCP database.
- OCR text and suggestions are returned to the authenticated worker's browser. The worker must compare each populated value with the physical source card. No extracted medical field is automatically marked verified.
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

- In the **Worker** workspace, open **Digital MCP Card** in the sidebar. The two large actions at the top are **Create maternal card** and **Create child card**.
- After selecting a card type, use **Take photo** to open the phone camera, or **Upload image** to choose a saved JPG, PNG or WEBP file. The selected image is previewed in the Source Document panel before extraction.
- Choose **Extract text for review** after the image preview appears. Then review and confirm every populated field before saving.
- In **District Authority**, Digital MCP Card is a read-and-print workspace. Use **Sign in as field worker** in the MCP Card page to switch to an assigned field-worker account for capture, extraction and worker verification. This is intentional: district accounts cannot save a record as though they were the verifying field worker.
- Maternal care, child growth prediction, child reports, district data and data-quality tools remain separate sections. MCP Card is an additional record-management section and does not replace those workflows.

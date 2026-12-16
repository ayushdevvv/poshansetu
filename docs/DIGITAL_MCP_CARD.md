# Digital MCP Card

A person can review a Mother and Child Protection card from a phone photo, an image or a PDF. Automatic recognition runs inside the browser. The extraction endpoint is optional. A failure of that endpoint does not block the upload workflow.

## From paper to a downloadable card

1. Open **Digital MCP Card** in either guest workspace, or sign into a centre as an Anganwadi worker, ASHA or ANM. Choose **Create maternal card** for a combined pregnancy and child record with 40 fields. **Create child card** has 26 fields.
2. Choose the card language. Automatic mode loads English, Hindi and Marathi. Photograph one page at a time, drag files onto the panel or choose **Upload card**. Use JPG, PNG, WebP or unlocked PDF, up to 16 MB per file and eight pages per card. Use **Add pages** for the reverse and the service history.
3. Review **Recorded fields**, **To confirm** and **Not recorded**. Each count opens the matching list. **Check closely** collects uncertain values, formatting issues and conflicting readings. Use the page number and source text to check what the reader saw. If two pages disagree on a single value, choose one, enter the correction or deliberately leave the field blank.
4. Enlarge a page to compare the photo. For better recognition use a straight, sharp, well-lit image. Rotate it or crop around one section. Applying a crop replaces that page. To keep both views, add the original again. **Read again** uses the selected language. **Stop** cancels the active scan.
5. Open **View captured text** on each page. Select an unmatched line to copy it to **Additional details**. Check names, units, dates, blood group signs and vaccine entries carefully. Blank fields may be inapplicable or absent from the uploaded pages. Never infer a treatment or a missing measurement.
6. Use **Preview card** or **Download draft PDF** after entering any value. For a reviewed save, supply a name, MCP card number or RCH ID, confirm every populated field against the original and tick the final statement. A maternal record can link to an existing pregnancy at the same centre. A correction removes that field's confirmation.
7. Search the library by name, card number or RCH ID. Filter by maternal or child. Open a record to download an A4 PDF, print or edit where authorised. PDF pages include the review status, recorded values and fields with no recorded value. No photograph is embedded in the export.

## Privacy and persistence

Use fictional records in guest workspaces. Guest copies stay in this browser tab for the session. Remove a copy in the card library or end the session. Downloads remain on the device. Use a private device, store exports securely and follow the applicable local data policy.

Signed-in field staff save reviewed fields to their assigned centre. District users can view and download records in scope. The server checks the assignment, verification list and linked pregnancy. The app guards against duplicate card numbers within the same centre and record type. If an edit is stale, download the draft, reopen the latest record and compare before reapplying changes. Saving an official card requires a connection. A draft PDF is available separately. An unsubmitted editor is temporary and should be saved or downloaded before switching pages or languages.

Automatic reading uses locally served Tesseract.js models. No uploaded page goes to a remote OCR service during this step. **Try server reader** requests permission to send the selected page to the configured PoshanSetu API. The application does not retain uploaded files or the OCR transcript as a record. Only the reviewed fields are submitted when the worker saves. The service worker caches public code and recognition models, never MCP responses. The operating system and browsers can manage temporary files independently.

## What the reader can recognise

The selector includes 23 language choices plus automatic mode. Fifteen packs are bundled. Eight choices use a related writing system and show a warning. Label matching covers English, Hindi and Marathi variants. Other languages can require manual mapping from the transcript. Scans can miss handwriting, filled boxes, stamps, tables and faint text. A source line is evidence for the operator to inspect, never a guarantee of correctness. The application does not make clinical decisions from OCR.

## Update Render and Vercel

1. Back up the database. Keep the Render root at the repository root so the API can open frontend/public/ocr/data and the model artifacts. Keep Python 3.12 on Linux x86_64. Build with **pip install -r api/requirements.txt**. The bundled Linux reader uses the tesserocr wheel when system Tesseract or its language files are absent. No OCR provider key is required.
2. Start the service with the command from render.yaml. It applies the database migrations, including the existing digital card table. Use the existing production database, secret key, origins and account settings.
3. Rebuild Vercel from **frontend** with Node 22.12 or later. Set VITE_API_URL to the actual Render API address ending in /api/v1. The build runs npm ci followed by npm run build. The prebuild script copies the worker and WebAssembly runtime. Keep all fifteen traineddata.gz files under frontend/public/ocr/data in source control. Put the Vercel HTTPS origin in ALLOWED_ORIGINS on Render.
4. Reload the deployed app. Check /ocr/engine/worker.min.js and /ocr/data/eng.traineddata.gz on the frontend. Both should return the requested asset. An HTML fallback indicates a broken deployment. Open a new card with a fictional printed page. The initial scan should make no POST to /public/mcp-cards/extract. Check PDF download, then a signed-in save, reopen and edit. Clear the old site's cache only after saving any pending work.

## When something fails

| Symptom | Recovery |
| --- | --- |
| The page opens but text is blank | Try a close-up of just the filled section, select the language, rotate if needed and retry. Enter any unreadable values manually after checking the original. |
| The browser cannot load the reader | Reconnect for the first load, check static asset paths, use a current browser and retry. The optional server reader can process one prepared page at a time. |
| Server responds with 503, 504 or 429 | Use **Read again** locally. Check the Python wheel and language files for 503, shorten the page for 504, or allow queued reads to finish for 429. |
| The record will not save | Check the assigned centre, identifier, pending confirmations and unresolved conflicts. Reconnect, then retry. Search for an existing record before recreating it. |
| PDF cannot open or a file is rejected | Use an unlocked PDF or a clear image within the size limits. If download fails, use **Print digital card** from a saved record. |

## Verification

Use a clean local copy and fictional data only. Run the following commands from the project root with Python 3.12 and an activated virtual environment. The browser test starts an isolated local API on port 8000. Stop any other local launcher first.

```sh
python -m pip install -r api/requirements.txt pytest playwright reportlab pymupdf
python -m playwright install chromium
python qa/check_mcp.py
cd api
python -m pytest -q
```

The browser and API share a field schema. Update both copies together. The automated checks cover printed input, conflicts, dates, negative blood groups, damaged files, a 503 response, edit verification, permissions, regional interfaces and downloaded files. The checks do not establish accuracy for handwritten cards.

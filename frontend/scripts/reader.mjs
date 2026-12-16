import { copyFileSync, mkdirSync, existsSync } from 'node:fs'
mkdirSync('public/ocr/engine', { recursive: true })
for (const file of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js']) {
  copyFileSync('node_modules/tesseract.js-core/' + file, 'public/ocr/engine/' + file)
}
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/engine/worker.min.js')
for (const lang of 'eng hin mar ben guj kan mal ori pan tam tel asm urd nep san'.split(' ')) {
  if (!existsSync('public/ocr/data/' + lang + '.traineddata.gz'))
    throw Error('Missing OCR model ' + lang)
}

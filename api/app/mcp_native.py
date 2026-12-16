"""Read one image from stdin. Only the bundled language files go to temporary storage."""

import gzip
import sys
import shutil
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory


def main():
    from tesserocr import PyTessBaseAPI, PSM, OEM
    from PIL import Image

    packs = Path(__file__).resolve().parents[2] / "frontend/public/ocr/data"
    language = sys.argv[1]
    with TemporaryDirectory() as path:
        for code in language.split("+"):
            if not (code.isalpha() and len(code) == 3):
                raise ValueError
            with gzip.open(packs / (code + ".traineddata.gz"), "rb") as src, open(
                Path(path) / (code + ".traineddata"), "wb"
            ) as dst:
                shutil.copyfileobj(src, dst)
        with PyTessBaseAPI(
            path=path, lang=language, psm=PSM.SINGLE_BLOCK, oem=OEM.LSTM_ONLY
        ) as api:
            with Image.open(BytesIO(sys.stdin.buffer.read())) as image:
                api.SetImage(image)
                sys.stdout.buffer.write(api.GetUTF8Text().encode("utf-8"))


if __name__ == "__main__":
    main()

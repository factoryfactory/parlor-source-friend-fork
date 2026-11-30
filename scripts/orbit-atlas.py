"""Pack the 40 rendered orbit frames. Pass the render folder as the argument."""
import sys
from pathlib import Path
from PIL import Image
folder=Path(sys.argv[1])
output=Path(__file__).resolve().parents[1]/'public/art/orbit'
output.mkdir(parents=True,exist_ok=True)
for room in ('living','sunroom'):
    (output/f'{room}.json').write_bytes((folder/f'{room}.json').read_bytes())
    for mode in ('day','night'):
        sheet=Image.new('RGBA',(448*8,368*5))
        for i in range(40):
            with Image.open(folder/f'{room}-{mode}-{i:02}.webp') as frame:
                tile=frame.convert('RGBA')
                sheet.paste(tile,((i%8)*448,(i//8)*368))
        sheet.save(output/f'{room}-{mode}.webp',quality=68,method=5)

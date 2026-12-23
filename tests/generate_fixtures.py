"""Create synthetic barcode/ingredient image fixtures (not food product certifications)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from reportlab.graphics.barcode import createBarcodeDrawing
from reportlab.graphics import renderSVG
import subprocess
ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/'dist'/'samples'
DEST.mkdir(exist_ok=True)
TESTS=ROOT/'tests'/'fixtures'
TESTS.mkdir(exist_ok=True)
code='3017620422003'
assert sum(int(v)*(1 if i%2==0 else 3) for i,v in enumerate(code[:-1]))%10==(10-int(code[-1]))%10
drawing=createBarcodeDrawing('EAN13',value=code[:-1],barHeight=100,barWidth=2.5,humanReadable=True,quiet=True)
svg=renderSVG.drawToString(drawing)
subprocess.run(["node","-e","require('sharp')(Buffer.from(process.argv[1]),{density:288}).flatten({background:'white'}).png().toFile(process.argv[2]).catch(e=>{console.error(e);process.exit(1)})",svg,str(DEST/'barcode.png')],check=True)
im=Image.open(DEST/'barcode.png').convert('RGB')
assert im.width>400
im.rotate(14,expand=True,fillcolor='white').save(TESTS/'barcode-rotated.png')
Image.new('RGB',(600,450),'white').save(TESTS/'no-barcode.png')
label=Image.new('RGB',(1400,850),'#fffdf8')
d=ImageDraw.Draw(label)
f='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
bf='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
title=ImageFont.truetype(bf,53);body=ImageFont.truetype(f,42);caption=ImageFont.truetype(f,29)
d.rectangle((50,50,1350,800),outline='#233e34',width=5)
d.text((95,90),'ALLERLENS TEST LABEL',fill='#20382f',font=title)
d.line((95,166,1295,166),fill='#20382f',width=3)
lines=['INGREDIENTS: Wheat flour, sugar, cocoa,','milk powder, sunflower oil.','CONTAINS: Wheat, milk.','MAY CONTAIN: Peanuts and tree nuts.']
for i,line in enumerate(lines):d.text((95,215+i*92),line,fill='#111111',font=body)
d.text((95,700),'SYNTHETIC TEST IMAGE — NOT A REAL PRODUCT',fill='#555555',font=caption)
label.save(DEST/'label.png')
print('Generated',[(p.name,p.stat().st_size) for p in DEST.iterdir()])

# Generates SYNTHETIC test images (no real patient data) for smoke tests.
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os, random
out = "test-assets/synthetic"
os.makedirs(out, exist_ok=True)
def font(size, bold=False):
    for f in (["arialbd.ttf"] if bold else []) + ["arial.ttf", "Nirmala.ttf", "DejaVuSans.ttf"]:
        try: return ImageFont.truetype(f, size)
        except OSError: pass
    return ImageFont.load_default()

# 1) printed-style prescription
im = Image.new("RGB", (1000, 1300), "white"); d = ImageDraw.Draw(im)
d.text((60, 40), "Dr. A. Sharma (SYNTHETIC)  MBBS", fill="black", font=font(40, True))
d.text((60, 100), "Patient: Test Patient   Age 70   Date 24/12/2026", fill="black", font=font(30))
d.line((60, 150, 940, 150), fill="black", width=3)
d.text((60, 180), "Rx", fill="black", font=font(60, True))
lines = ["1. Tab Glycomet 500 mg   1-0-1   PC   x 30 days",
         "2. Tab Amlong 5 mg   1-0-0   x 30 days",
         "3. Tab Atorva 10 mg   HS",
         "4. Tab Dolo 650   SOS"]
for i, l in enumerate(lines): d.text((80, 290 + i * 110), l, fill="navy", font=font(38))
im.rotate(2, fillcolor="white").save(f"{out}/rx_printed.jpg", quality=85)

# 2) strip with clear expiry
im = Image.new("RGB", (900, 500), (200, 205, 210)); d = ImageDraw.Draw(im)
d.text((40, 40), "GLYCOMET 500", fill=(30, 30, 30), font=font(64, True))
d.text((40, 130), "Metformin Hydrochloride Tablets IP 500 mg", fill=(40, 40, 40), font=font(30))
d.text((40, 260), "B.No. GX24117   MFG. 04/2025", fill=(60, 60, 60), font=font(34))
d.text((40, 320), "EXP. 03/2027   M.R.P. Rs 32.50", fill=(60, 60, 60), font=font(34))
im.filter(ImageFilter.GaussianBlur(0.8)).save(f"{out}/strip_clear.jpg", quality=80)

# 3) strip with the date cut off
im = Image.new("RGB", (900, 300), (205, 200, 195)); d = ImageDraw.Draw(im)
d.text((40, 40), "AMLONG 5", fill=(30, 30, 30), font=font(64, True))
d.text((40, 140), "Amlodipine Tablets IP 5 mg", fill=(40, 40, 40), font=font(30))
d.text((40, 250), "B.No. AM2391  EXP.", fill=(60, 60, 60), font=font(34))
im.crop((0, 0, 900, 285)).save(f"{out}/strip_cut.jpg", quality=80)

# 4) expired strip, MON-YY format
im = Image.new("RGB", (900, 400), (190, 195, 200)); d = ImageDraw.Draw(im)
d.text((40, 40), "ATORVA 10", fill=(30, 30, 30), font=font(64, True))
d.text((40, 260), "MFD: DEC-23   EXP: NOV-26", fill=(60, 60, 60), font=font(36))
im.save(f"{out}/strip_expired.jpg", quality=80)
print("written:", os.listdir(out))

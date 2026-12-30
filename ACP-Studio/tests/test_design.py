"""Visual invariants, independent of the server and the browser."""
import re,unittest
from pathlib import Path
from html.parser import HTMLParser

BASE=Path(__file__).resolve().parents[1]
def luminance(code):
    values=[int(code[i:i+2],16)/255 for i in (0,2,4)]
    linear=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in values]
    return sum(a*b for a,b in zip(linear,[.2126,.7152,.0722]))

class Style(unittest.TestCase):
    def test_contrast(self):
        css=(BASE/'web/ui.css').read_text(encoding='utf8')
        colors=dict(re.findall(r'--([a-z]+):#([a-f0-9]{6})',css))
        colors['white']='ffffff'
        for a,b in [('ink','paper'),('body','paper'),('sub','paper'),('sub','soft'),
                    ('sage','paper'),('sage','pale'),('white','sage'),('clay','pale')]:
            l,h=sorted(luminance(colors[k]) for k in (a,b))
            self.assertGreaterEqual((h+.05)/(l+.05),4.5,(a,b))
    def test_rhythm(self):
        for name in ['web/ui.css','office/public/style.css']:
            css=(BASE/name).read_text(encoding='utf8')
            self.assertNotRegex(css,r'(?i)gradient\(|box-shadow|backdrop-filter|drop-shadow|\b(?:Arial|Inter)\b')
            self.assertIn('prefers-reduced-motion',css)
            for value in re.findall(r'(?<![\w-])(?:gap|margin|padding)[a-z-]*:([^;{}]+)',css):
                for n in re.findall(r'(-?\d+(?:\.\d+)?)px',value):
                    self.assertEqual(float(n)%8,0,(name,value))
    def test_offline_cover(self):
        class Page(HTMLParser):
            def handle_starttag(self,tag,attrs):
                for k,v in attrs:
                    if k in ('href','src'):self.check(v)
        page=Page()
        page.check=lambda url:self.assertTrue(url.startswith('/') and not url.startswith('//'),url)
        page.feed((BASE/'web/index.html').read_text(encoding='utf8'))
        for f in ('Manrope.ttf','NotoSerifSC.ttf','Manrope-OFL.txt','Noto-OFL.txt'):
            self.assertTrue((BASE/'web/fonts'/f).is_file())

    def test_scene_palette_reaches_the_screen(self):
        for name in ('web/ui.css','office/public/style.css'):
            text=(BASE/name).read_text(encoding='utf8')
            self.assertNotRegex(text,r'(?i)filter\s*:[^;}]*saturate\(')
            self.assertIn('image-rendering:pixelated',text)

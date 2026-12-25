#!/usr/bin/env python3
"""Talaş'ı tek dosyaya (HTML+JS+CSS gömülü) çevirir ve gzip'ler.
Çıktı: esp/index.html.gz  -> ESP3D dosya sistemine yüklenir (ESP üzerinden http:// ile açılır)."""
import re, gzip, pathlib, sys
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'index.html').read_text(encoding='utf-8')

def inline_script(m):
    src = m.group(1)
    code = (root / src).read_text(encoding='utf-8')
    code = code.replace('</script', '<\\/script')
    return '<script>\n' + code + '\n</script>'

html = re.sub(r'<script src="([^"]+)"></script>', inline_script, html)
css = (root / 'css/styles.css').read_text(encoding='utf-8')
html = re.sub(r'<link rel="stylesheet" href="css/styles.css">', lambda m: '<style>\n' + css + '\n</style>', html)
# çevrimdışı (internetsiz ESP ağı) için Google Fonts ve manifest bağlantılarını çıkar
html = re.sub(r'<link[^>]*(fonts\.googleapis|fonts\.gstatic|manifest\.webmanifest|rel="icon"|apple-touch-icon)[^>]*>\s*', '', html)
out = root / 'esp' / 'index.html'
out.write_text(html, encoding='utf-8')
gz = gzip.compress(html.encode('utf-8'), 9)
(root / 'esp' / 'index.html.gz').write_bytes(gz)
print('index.html: %d KB, gzip: %d KB' % (len(html)//1024, len(gz)//1024))

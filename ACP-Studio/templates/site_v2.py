"""Offline website adapter. Keep site.py unchanged for jobs pinned to its digest."""
import html
import json
import sys
from pathlib import Path

task = json.load(sys.stdin)
out = Path.cwd()
inputs = out.parent / 'inputs'
en = task.get('siteLocale') == 'en'
if task['id'] == 'copy':
    copy = {'title': task['projectName'], 'body': task['goal']}
    (out / 'text.json').write_text(json.dumps(copy, ensure_ascii=False), encoding='utf-8')
elif task['id'] == 'theme':
    (out / 'main.css').write_text("""body{margin:0;background:#29392f;color:#f7f6eb;font:17px system-ui}
main{max-width:880px;padding:80px 32px;margin:auto;overflow-wrap:anywhere}
h1{font-size:clamp(36px,7vw,78px);line-height:1.15;margin-bottom:32px;letter-spacing:-.04em}
p{white-space:pre-wrap;line-height:1.7;max-width:68ch;color:#dce3d6;font-size:clamp(16px,2.3vw,22px)}
hr{border:0;border-top:1px solid #596b57;margin:80px 0 32px}
button{border:0;border-radius:8px;padding:16px 24px;background:#e1b49b;color:#2d382f;font:inherit;cursor:pointer}
body.paper{background:#fffcf4;color:#324635}.paper p{color:#53654f}""", encoding='utf-8')
elif task['id'] == 'page':
    content = json.loads((inputs / 'copy/text.json').read_bytes())
    if 'main' not in (inputs / 'theme/main.css').read_text(encoding='utf-8'):
        raise ValueError('Missing stylesheet' if en else '缺少样式表')
    title = html.escape(content['title'])
    body = html.escape(content['body'])
    language = 'en' if en else 'zh-CN'
    toggle = 'Switch theme' if en else '切换深浅色'
    (out / 'index.html').write_text(f"""<!doctype html>
<html lang="{language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<link rel="stylesheet" href="../theme/main.css">
</head>
<body>
<main>
<h1>{title}</h1>
<p>{body}</p>
<hr>
<button type="button" onclick="document.body.classList.toggle('paper')">{toggle}</button>
</main>
</body>
</html>""", encoding='utf-8')
else:
    raise ValueError('Unknown website task' if en else '本示例仅支持内置分工')

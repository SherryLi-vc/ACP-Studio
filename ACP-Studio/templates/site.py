"""Offline example adapter. Produces a small, working static project through three seats."""
import html,json,sys
from pathlib import Path

task=json.load(sys.stdin)
out=Path.cwd()
inputs=out.parent/'inputs'
if task['id']=='copy':
    (out/'text.json').write_text(json.dumps({'title':task['projectName'],'body':task['goal']},ensure_ascii=False),encoding='utf-8')
elif task['id']=='theme':
    (out/'main.css').write_text("""body{margin:0;background:#29392f;color:#f7f6eb;font:17px system-ui}main{max-width:880px;padding:80px 32px;margin:auto}strong{font-weight:500;color:#e1b49b;font-size:13px;letter-spacing:.2em}h1{font-size:clamp(36px,7vw,78px);line-height:1.15;margin-bottom:32px;letter-spacing:-.04em}p{white-space:pre-wrap;line-height:1.9;max-width:68px;color:#dce3d6;font-size:clamp(16px,2.3vw,22px)}main{overflow-wrap:anywhere}hr{border:0;border-top:1px solid #596b57;margin:80px 0 32px}button{border:0;border-radius:8px;padding:16px 24px;background:#e1b49b;color:#2d382f;font:inherit;cursor:pointer}body.paper{background:#fffcf4;color:#324635}.paper p,.paper strong{color:#53654f}""",encoding='utf-8')
elif task['id']=='page':
    content=json.loads((inputs/'copy/text.json').read_bytes())
    if 'main' not in (inputs/'theme/main.css').read_text(encoding='utf-8'):raise ValueError()
    title=html.escape(content['title']);body=html.escape(content['body'])
    (out/'index.html').write_text(f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title><link rel="stylesheet" href="../theme/main.css"><main><h1>{title}</h1><p>{body}</p><hr><button onclick="document.body.classList.toggle('paper')">切换深浅色</button></main></html>""",encoding='utf-8')
else:raise ValueError('本示例仅支持内置分工')

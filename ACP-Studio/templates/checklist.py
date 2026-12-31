"""Offline starter. No model or external project dependency."""
import html,json

STYLE="""*{box-sizing:border-box}body{background:#f4f5ef;color:#1c3933;font:16px system-ui;margin:0}main{max-width:720px;margin:64px auto;padding:24px}header{display:flex;align-items:center;gap:8px;margin:0 0 32px;color:#526b58;font-weight:700;font-size:13px;letter-spacing:2px}header i{height:16px;width:16px;background:#809679;transform:rotate(15deg);border-radius:5px}h1{font-size:clamp(28px,5vw,48px);letter-spacing:-.04em;overflow-wrap:anywhere}p{color:#637169;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65}form,li{display:flex;align-items:center;gap:8px;background:white;padding:16px;border-radius:16px}input[type=text]{font:inherit;flex:1;min-width:0;border:0;padding:8px}input[type=checkbox]{accent-color:#526b58;width:20px;height:20px}button{background:#526b58;color:white;padding:8px 16px;border:0;border-radius:8px;font:inherit;cursor:pointer}li button{color:#596962;background:#edf2ee;font-size:14px}ul{padding:0}li{margin-bottom:8px}li span{flex:1;overflow-wrap:anywhere}li:has(:checked) span{text-decoration:line-through;color:#7a847e}small{color:#497363}progress{display:block;width:100%;height:9px;accent-color:#526b58;margin:8px 0 24px}"""
SCRIPT="""'use strict'
const $=id=>document.getElementById(id)
const key='board.'+document.body.dataset.key
let entries=JSON.parse($('seed').textContent).map(text=>({text,done:false}))
try { const old=JSON.parse(localStorage.getItem(key)); if(Array.isArray(old))entries=old }catch{}
function render(){
  $('items').replaceChildren()
  let done=0
  entries.forEach((row,index)=>{
    const li=document.createElement('li'),check=document.createElement('input'),name=document.createElement('span'),remove=document.createElement('button')
    name.textContent=row.text
    check.type='checkbox';check.checked=row.done;check.setAttribute('aria-label',row.text)
    if(row.done)done++
    check.onchange=()=>{row.done=check.checked;render()}
    remove.textContent='删除';remove.onclick=()=>{entries.splice(index,1);render()}
    li.append(check,name,remove);$('items').append(li)
  })
  $('count').textContent='已完成 '+done+' / '+entries.length
  $('progress').max=entries.length||1;$('progress').value=done
  try{localStorage.setItem(key,JSON.stringify(entries))}catch{$('note').textContent='当前浏览器暂不支持保存，关闭页面会丢失改动。'}
}
$('add').onsubmit=event=>{
  event.preventDefault()
  const text=$('new').value.trim()
  if(!text)return
  entries.push({text,done:false});$('new').value='';render()
}
render()
"""

def generate(p,t):
    en=p.get('checklistLocale')=='en'
    if t['id']=='logic' and en:
        # Only substitute our fixed script strings, never the user's item list.
        return {'app.js':SCRIPT.replace('删除','Delete').replace('已完成 ','Completed ').replace(
            '当前浏览器暂不支持保存，关闭页面会丢失改动。','This browser cannot save changes. They will be lost when you close this page.')}
    if t['id']=='logic':
        return {'app.js':SCRIPT}
    data=json.dumps(p['items'],ensure_ascii=False).replace('<','\\u003c')
    title=html.escape(p['name'])
    language='en' if en else 'zh-CN'
    placeholder='Next item' if en else '下一件要完成的事'
    add='Add' if en else '添加'
    note='Saved in this browser.' if en else '清单保存在当前浏览器里。'
    page=f"""<!doctype html><html lang="{language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><link rel="stylesheet" href="style.css"></head>
<body data-key="{p['id']}-v{p['version']}"><main><header><i></i>MY LIST</header><h1>{title}</h1>
<p>{html.escape(p['goal'])}</p><small id="count"></small><progress id="progress"></progress>
<form id="add"><input id="new" type="text" maxlength="140" placeholder="{placeholder}" required><button>{add}</button></form>
<ul id="items"></ul><small id="note">{note}</small></main>
<script type="application/json" id="seed">{data}</script><script src="app.js"></script></body></html>"""
    return {'index.html':page,'style.css':STYLE}

def plan(p,b,line,need):
    p.update(accept='能添加、勾选、删除事项，进度随之变化，刷新后仍保留。',avoid='空白输入不能新增事项。')
    p['items']=[line(x,100) for x in b.get('items',[]) if x.strip()]
    need(1<=len(p['items'])<=30,'请输入 1 至 30 条初始事项')
    rows=[dict(id='view',name='界面',task='把你的事项排成清单',scope='view',deps=[]),
          dict(id='logic',name='功能',task='接好勾选、保存和进度统计',scope='logic',deps=[])]
    if b.get('locale')=='en':
        p.update(checklistLocale='en',accept='Add, check and delete items. Progress updates and changes survive a refresh.',
                 avoid='Blank entries must not create items.')
        rows[0].update(name='Layout',task='Lay out the checklist')
        rows[1].update(name='Actions',task='Enable checkboxes, saved items and progress')
    return rows

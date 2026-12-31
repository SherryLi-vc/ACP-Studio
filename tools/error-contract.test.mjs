// Cross-check the Python wire format against the actual web module.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {responseError} from '../ACP-Studio/web/errors.mjs'

test('every built-in failure crosses the language boundary without losing its meaning',async()=>{
  const script=`
import json
from adapters.errors import _MESSAGES, error_payload
from adapters.workspace_errors import _TABLE, workspace_error
inputs = list(_MESSAGES) + ['第 %d 条检查未通过，请查看文件并退回修正' % i for i in range(1,17)]
print(json.dumps(([error_payload(m) for m in inputs], [workspace_error(m,'en') for m,_,_ in _TABLE])))
`
  const [errors, workspace]=JSON.parse(execFileSync('python3',['-EsB','-c',script],{
    cwd:fileURLToPath(new URL('../ACP-Studio/',import.meta.url)),encoding:'utf8'
  }))
  const read=(body,locale)=>responseError(new Response(JSON.stringify(body),{status:409}),locale)
  for(const data of errors){
    const zh=await read(data,'zh-CN'),en=await read(data,'en')
    assert.equal(zh.message,data.error)
    assert.equal(en.reason,data.code)
    assert.doesNotMatch(en.message,/\p{Script=Han}/u)
    assert.equal(en.code,409)
    if(data.params.index)assert.ok(en.message.includes(String(data.params.index)))
  }
  for(const data of workspace){
    const err=await read(data,'en')
    assert.equal(err.message,data.error)
    assert.doesNotMatch(err.message,/\p{Script=Han}/u)
  }
})

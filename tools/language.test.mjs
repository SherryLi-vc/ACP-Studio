import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveLocale} from '../ACP-Studio/office/public/i18n.js'

test('explicit selection wins and unsupported preferences fall back safely',()=>{
  assert.equal(resolveLocale('zh-CN',['en-US']),'zh-CN')
  assert.equal(resolveLocale('en',['zh-Hans']),'en')
  assert.equal(resolveLocale(null,['ja','en-GB','zh-CN']),'en')
  assert.equal(resolveLocale('unsupported',['zh-TW','en']),'zh-CN')
  assert.equal(resolveLocale(null,[]),'zh-CN')
})

test('English demo does not mutate the source roster',async()=>{
  globalThis.window={parent:null}
  globalThis.localStorage={getItem:key=>key==='acp.language'?'en':null}
  // A fresh module instance reads the saved choice; Node imports default to Chinese.
  const lang=await import('../ACP-Studio/office/public/i18n.js?english')
  assert.equal(lang.t('中文','English'),'English')
  assert.equal(lang.locale,'en')
  const {englishDemo}=await import('../ACP-Studio/office/public/demo.js')
  const original={agents:[{id:'ruby',name:'Ruby',post:'发布'}]}
  assert.equal(englishDemo(original).agents[0].post,'Release')
  assert.equal(original.agents[0].post,'发布')
  delete globalThis.window
  delete globalThis.localStorage
})

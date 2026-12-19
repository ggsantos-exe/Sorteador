import { unstable_dev } from 'wrangler'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const key = randomBytes(32).toString('hex')
const server = await unstable_dev('worker.js', {
  config:'wrangler.jsonc', local:true, vars:{ADMIN_KEY:key},
  persistTo:mkdtempSync(join(tmpdir(),'sorteador-')),
  experimental:{disableExperimentalWarning:true}
})
try {
  async function send(path, token, body, method = body?'POST':'GET', expected=200) {
    const res = await server.fetch('/api/'+path, {
      method, headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify(body)
    })
    const data = await res.text()
    assert.equal(res.status,expected,data.slice(0,180))
    return JSON.parse(data)
  }
  await send('admin','invalid',{action:'listar'},'POST',403)
  const tokens = {}
  for (const name of ['Ana','Bia','Clara']) {
    const {senha} = await send('admin',key,{action:'adicionar',name})
    const {token} = await send('login','',{name,password:senha})
    tokens[name]=token
    await send('wishes',token,{wishes:name+' quer um livro'},'PUT')
  }
  await send('admin',key,{action:'sortear'})
  await send('admin',key,{action:'sortear'},'POST',400)
  for (const [name,token] of Object.entries(tokens)) {
    const friend = await send('friend',token)
    assert.notEqual(friend.name,name)
    assert.equal(friend.wishes,friend.name+' quer um livro')
  }
  console.log('Worker validado com 3 participantes fictícios.')
} finally { await server.stop() }

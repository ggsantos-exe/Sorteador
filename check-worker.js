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
  async function send(path, token, body, method = body?'POST':'GET', expected=200, profile) {
    const res = await server.fetch('/api/'+path, {
      method, headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(profile?{'X-Profile':String(profile)}:{})},
      body:JSON.stringify(body)
    })
    const data = await res.text()
    assert.equal(res.status,expected,path+' deveria responder '+expected)
    return JSON.parse(data)
  }
  await send('admin','invalid',{action:'listar'},'POST',403)
  const {token:admin} = await send('admin',key,{action:'entrar'})
  const tokens = {}
  for (const name of ['Ana','Bia','Clara']) {
    const {senha} = await send('admin',admin,{action:'adicionar',name})
    assert.match(senha,/^\d{6}$/)
    const {token} = await send('login','',{name,password:senha})
    tokens[name]=token
    await send('wishes',token,{wishes:name+' quer um livro'},'PUT')
  }
  const before = await send('admin',admin,{action:'listar'})
  const guardian = before.find(p=>p.nome==='Ana').id
  for (const name of ['Davi','Eva']) {
    const added = await send('admin',admin,{action:'adicionar',name,guardian})
    assert.equal(added.senha,null)
    await send('admin',admin,{action:'senha',name},'POST',400)
  }
  await send('admin',tokens.Ana,{action:'listar'},'POST',403)
  await send('admin',admin,{action:'remover',name:'Ana'},'POST',400)
  const {children} = await send('me',tokens.Ana)
  assert.equal(children.length,2)
  assert.equal((await send('me',tokens.Bia)).children,undefined)
  for (const c of children) {
    await send('me',tokens.Bia,undefined,'GET',403,c.id)
    await send('wishes',tokens.Bia,{wishes:'x'},'PUT',403,c.id)
    await send('wishes',tokens.Ana,{wishes:c.name+' quer um livro'},'PUT',200,c.id)
  }
  await send('admin',admin,{action:'sortear',people:before},'POST',400)
  const people = await send('admin',admin,{action:'listar'})
  await send('admin',admin,{action:'sortear',people})
  await send('admin',key,{action:'sortear'},'POST',400)
  for (const [name,token] of Object.entries(tokens)) {
    const friend = await send('friend',token)
    assert.notEqual(friend.name,name)
    assert.equal(friend.wishes,friend.name+' quer um livro')
  }
  for (const c of children) {
    const friend = await send('friend',tokens.Ana,undefined,'GET',200,c.id)
    assert.notEqual(friend.name,'Ana')
    assert.notEqual(friend.name,c.name)
    assert.equal((await send('me',tokens.Ana,undefined,'GET',200,c.id)).wishes,c.name+' quer um livro')
    await send('friend',tokens.Bia,undefined,'GET',403,c.id)
  }
  const reset = await send('admin',admin,{action:'senha',name:'Ana'})
  await send('me',tokens.Ana,undefined,'GET',401)
  const again = await send('login','',{name:'Ana',password:reset.senha})
  assert.deepEqual(again.children,children)
  await send('admin',admin,{action:'sair'})
  await send('admin',admin,{action:'listar'},'POST',403)
  console.log('Painel, sessões, perfis, desejos e sorteio validados.')
} finally { await server.stop() }

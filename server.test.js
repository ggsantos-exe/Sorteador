import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { openDB, register, draw, remove } from './db.js'
import { handlerFor } from './server.js'

test('lista fechada e um único ciclo sem repetições', () => {
  const db = openDB(':memory:')
  register(db, 'Ana')
  assert.throws(() => register(db, ' ANA '), /já foi cadastrado/)
  assert.throws(() => draw(db), /3 pessoas/)
  for (const name of ['Bia','Carlos','Davi','Eva','Fábio']) register(db,name)
  remove(db,'Eva')
  draw(db)
  assert.throws(() => draw(db), /fechada/)
  assert.throws(() => register(db,'Gabi'), /fechada/)
  assert.throws(() => remove(db,'Ana'), /fechada/)
  const pairs = new Map(db.prepare('SELECT id,friend FROM people').all().map(p=>[p.id,p.friend]))
  const seen = new Set()
  let id = 1
  for (let i=0;i<5;i++) {
    assert.ok(pairs.has(id) && !seen.has(id))
    seen.add(id)
    id = pairs.get(id)
  }
  assert.equal(id,1)
  db.close()
})

test('autenticação, desejos, sigilo, resultado estável e invalidação de sessões', async () => {
  const db = openDB(':memory:')
  const handle = handlerFor(db, 'https://teste.github.io')
  async function call(method, path, token, body, status = 200) {
    const req = Readable.from(body ? [JSON.stringify(body)] : [])
    Object.assign(req, {method, url:'/api/'+path, headers:{authorization:'Bearer '+token}})
    let result
    await handle(req, {
      setHeader(){},
      writeHead(code){ this.status = code },
      end(data){ result = {code:this.status, data:JSON.parse(data)} }
    })
    assert.equal(result.code,status)
    return result.data
  }
  await call('GET','friend',null,null,401)
  const tokens = new Map()
  for (const name of ['Ana','Bia','Carlos']) {
    const password = register(db,name)
    await call('POST','login',null,{name,password:'errada'},401)
    const account = await call('POST','login',null,{name,password})
    assert.deepEqual(Object.keys(account).sort(),['name','ready','token','wishes'])
    tokens.set(name,account.token)
    await call('PUT','wishes',account.token,{wishes:'Para '+name, id:1})
    await call('GET','friend',account.token,null,409)
  }
  draw(db)
  const ana = tokens.get('Ana')
  const friend = await call('GET','friend',ana)
  assert.notEqual(friend.name,'Ana')
  assert.deepEqual(friend, {name:friend.name,wishes:'Para '+friend.name})
  await call('PUT','wishes',tokens.get(friend.name),{wishes:'Uma caneca'})
  assert.deepEqual(await call('GET','friend',ana), {...friend,wishes:'Uma caneca'})
  assert.deepEqual(await call('GET','me',ana), {name:'Ana',wishes:'Para Ana',ready:true})
  await call('POST','logout',ana)
  await call('GET','me',ana,null,401)
  register(db,'Bia',true)
  await call('GET','me',tokens.get('Bia'),null,401)
  db.close()
})

test('apenas dependentes são impedidos de tirar o responsável e falhas não deixam sorteio parcial', () => {
  const db = openDB(':memory:')
  register(db,'Titular')
  register(db,'Filho',false,undefined,1)
  register(db,'Filha',false,undefined,1)
  assert.throws(()=>draw(db),/restrições/)
  assert.equal(db.prepare('SELECT count(*) AS n FROM people WHERE friend IS NOT NULL').get().n,0)
  register(db,'Outro')
  // Com apenas uma outra pessoa, ela deve tirar o titular. O titular precisa tirar um filho.
  for (let i=0;i<40;i++) {
    draw(db)
    const rows = db.prepare('SELECT id,friend FROM people ORDER BY id').all()
    assert.equal(rows[3].friend,1)
    assert.ok([2,3].includes(rows[0].friend))
    assert.ok([2,3].some(id=>[2,3].includes(rows[id-1].friend)))
    db.exec('UPDATE people SET friend=NULL')
  }
  db.close()
})

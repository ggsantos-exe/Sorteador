import { createServer } from 'vite'
import { openDB, register, draw } from './db.js'
import { handlerFor } from './server.js'

const demo = process.argv.includes('--demo')
const preview = process.argv.includes('--painel')
const db = openDB(demo || preview ? ':memory:' : undefined)
if (demo) {
  for (const name of ['Ana', 'Bia', 'Carlos', 'Davi']) {
    register(db, name, false, 'familia')
  }
  db.exec("UPDATE people SET wishes='Um livro de mistério, uma caneca ou chocolate.' WHERE name != 'Ana'")
  draw(db)
  console.log('Demonstração temporária — Ana, Bia, Carlos ou Davi. Senha: familia')
}
if (preview) {
  for (const name of ['Ana','Bia','Clara']) register(db,name,false,'familia')
  register(db,'Davi',false,undefined,1)
  register(db,'Eva',false,undefined,1)
}
const port = preview ? 5192 : demo ? 5190 : 5191
const handler = handlerFor(db, 'http://127.0.0.1:' + port,undefined,preview?'teste-local':undefined)
const vite = await createServer({
  server: {host:'127.0.0.1', port, strictPort:true},
  plugins: [{
    name: 'familia-api',
    configureServer(server) {
      server.middlewares.use((req,res,next) => {
        if (req.url.startsWith('/api/')) return handler(req,res)
        next()
      })
    }
  }]
})
await vite.listen()
vite.printUrls()

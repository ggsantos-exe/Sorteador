import { openDB, register, remove, draw } from './db.js'

const [action, ...parts] = process.argv.slice(2)
const name = parts.join(' ')
const db = openDB()
try {
  switch (action) {
    case 'adicionar':
    case 'senha':
      console.log(name, '— senha:', register(db, name, action === 'senha'))
      break
    case 'remover':
      remove(db, name)
      console.log('Participante removido.')
      break
    case 'listar':
      console.table(db.prepare('SELECT name AS nome, friend IS NOT NULL AS sorteado FROM people ORDER BY name').all())
      break
    case 'sortear':
      draw(db)
      console.log('Sorteio concluído. Cada pessoa pode revelar seu amigo secreto.')
      break
    default:
      throw Error('Use adicionar <nome>, senha <nome>, remover <nome>, listar ou sortear.')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  db.close()
}

# Amigo Secreto em família

A interface usa React e Vite. O servidor usa Node.js 24 e SQLite. O [GitHub Pages](https://ggsantos-exe.github.io/Sorteador/) exibe a entrada da brincadeira. A página de login fica no aplicativo separado. Quem administra o servidor tem acesso ao banco e aos resultados. Na interface, cada participante só consegue consultar o próprio sorteio.

## Testar no computador

Instale Node.js 24 e pnpm 11. Na pasta do projeto, execute

```sh
pnpm install --frozen-lockfile
pnpm dev --demo
```

Abra http://127.0.0.1:5190/ e use Ana, Bia, Carlos ou Davi com a senha `familia`. A demonstração fica na memória e perde os dados ao encerrar. Use Ctrl+C no terminal para encerrar. Se a demonstração foi aberta em segundo plano no Windows, encerre o processo correspondente antes de usar a mesma porta.

Para testar com dados persistentes, use `pnpm dev` sem a opção de demonstração e abra http://127.0.0.1:5191/. Execute os comandos de cadastro em outro terminal na mesma pasta. O arquivo padrão é `data/familia.sqlite`. Não exponha o servidor de desenvolvimento à internet.

## Administrar a versão online na Cloudflare

[Abrir o aplicativo](https://sorteador.ggsantos-exe.workers.dev)

### Pelo site

1. Clique em **Área do organizador** na tela de entrada do aplicativo. Cole apenas o valor de `ADMIN_KEY` do seu arquivo privado `.env.online`. A sessão administrativa dura 30 minutos e termina ao sair. O painel não lista resultados.
2. Use **Adicionar** para criar um acesso próprio com uma senha numérica de seis dígitos. Copie o acesso na hora e entregue-o individualmente. A opção **Nova senha** invalida a senha antiga e as sessões dessa conta, sem apagar desejos ou resultados.
3. Para quem precisa de ajuda, selecione o acesso de um responsável já cadastrado. O perfil vinculado participa normalmente, sem senha independente. Quem gerencia esses perfis escolhe o nome na tela para editar uma lista ou revelar um resultado de cada vez. Ao trocar de perfil, o resultado anterior é ocultado.
4. Confira a lista antes de clicar em **Realizar sorteio** e **Confirmar e sortear**. O sorteio fecha o cadastro. Ninguém tira a si mesmo nem forma uma dupla recíproca. Um perfil vinculado não tira seu responsável. O responsável pode tirar um perfil vinculado e dois perfis do mesmo responsável podem tirar um ao outro.

Para testar o painel sem dados reais, rode `node dev.js --painel` e abra http://127.0.0.1:5192/. A chave de teste é `teste-local` e o acesso fictício é Ana com a senha `familia`. Esse modo usa um banco temporário em memória.

### Pelo terminal

Na pasta deste projeto, com o arquivo privado `.env.online` presente, use Node.js 24. Substitua os nomes fictícios pelos participantes reais. Cada comando de inclusão mostra uma senha gerada para aquela pessoa. Entregue-a em particular.

```sh
node --env-file=.env.online online.js adicionar "Ana Silva"
node --env-file=.env.online online.js listar
```

Repita a inclusão para cada participante. Até o sorteio, use `node --env-file=.env.online online.js remover "Ana Silva"` para excluir um cadastro e seus desejos. Confira a lista e só então execute `node --env-file=.env.online online.js sortear` uma vez. Isso encerra o cadastro e fixa os resultados. Para trocar a senha e encerrar as sessões de uma pessoa, execute `node --env-file=.env.online online.js senha "Ana Silva"`.

O arquivo `.env.online` contém APP_URL (origem HTTPS do aplicativo) e ADMIN_KEY (chave de administração). Mantenha uma cópia segura, fora do repositório. A chave corresponde ao segredo ADMIN_KEY no Worker e nunca deve ser enviada à família. Para trocá-la, atualize o segredo com `pnpm exec wrangler secret put ADMIN_KEY` e o arquivo local.

O GitHub Actions publica a entrada do Pages. Para atualizar o aplicativo completo na Cloudflare, use `pnpm build`, `node check-worker.js` e `pnpm exec wrangler deploy` em um terminal autenticado com Wrangler, sem definir VITE_PAGES ou VITE_API_URL. O teste usa dados fictícios em armazenamento local separado. O SQLite do Durable Object persiste entre publicações. Mantenha o nome do Worker, da classe e do objeto para continuar usando o mesmo banco.

## Organizar uma versão local ou em servidor Node

No terminal **do servidor que hospeda a API**, usando o mesmo DB_PATH do serviço, execute um comando por pessoa. Substitua os nomes de exemplo.

```sh
node familia.js adicionar "Ana Silva"
node familia.js adicionar "João"
node familia.js adicionar "Bia"
node familia.js listar
```

Cada inclusão exibe uma senha aleatória uma única vez. Entregue o nome e a senha individualmente. Use nomes distintos, incluindo sobrenomes se necessário. Maiúsculas não importam. Os participantes já podem entrar e salvar desejos.

- Para remover alguém antes do sorteio, use `node familia.js remover "Ana Silva"`. Isso apaga a lista dessa pessoa.
- Para gerar uma nova senha, use `node familia.js senha "João"`. Isso encerra as sessões anteriores e preserva o sorteio.
- Confira a lista completa. Com pelo menos três nomes, execute **uma única vez** `node familia.js sortear`. Esse comando fecha o cadastro e salva uma roda aleatória sem repetições, sem tirar a si mesmo e sem pares recíprocos.
- Cada pessoa toca em **Revelar amigo secreto** para descobrir quem tirou. Para atualizar os desejos recebidos, oculte e revele novamente. As sugestões podem ser editadas a qualquer momento. Em aparelhos compartilhados, use **Sair**.
- Para uma nova edição, configure outro arquivo DB_PATH e reinicie o serviço. Guarde cópias privadas do banco e nunca inclua dados ou senhas no Git.

## Alternativa de hospedagem com Node e Docker

1. Hospede a API em um servidor com HTTPS, disco persistente e acesso ao terminal. Use apenas uma instância. O servidor usa somente módulos internos do Node. Inicie com `node server.js` ou use o Dockerfile incluído. Configure as variáveis abaixo.

| Variável da API | Exemplo | Uso |
| --- | --- | --- |
| SITE_ORIGIN | https://app.exemplo.com | Origem do aplicativo que recebe a senha |
| DB_PATH | /data/familia.sqlite | Arquivo no volume persistente com permissão de escrita |
| PORT | 3000 | Porta interna da API |

Exemplo para um servidor com Docker e um proxy HTTPS apontando para 127.0.0.1 na porta 3000

```sh
docker build -t amigo-api .
docker run -d --restart unless-stopped --name amigo-api -p 127.0.0.1:3000:3000 -v amigo-dados:/data -e SITE_ORIGIN=https://app.exemplo.com amigo-api
docker exec -it amigo-api node familia.js listar
```

Para os demais comandos de administração no Docker, use o mesmo prefixo `docker exec -it amigo-api`. Confira se `https://seu-dominio-da-api/health` retorna `{"ok":true}`.

2. Compile a interface com `pnpm build`, usando `VITE_API_URL` com a origem HTTPS da API, e hospede `dist/` em SITE_ORIGIN. Se a API e o aplicativo compartilham a mesma origem, mantenha VITE_API_URL vazia.
3. No GitHub, em **Settings → Pages → Source**, selecione **GitHub Actions**. Em **Settings → Secrets and variables → Actions → Variables**, crie a variável de repositório `VITE_APP_URL` com a origem pública do aplicativo, como `https://app.exemplo.com`, sem barra final. Sem essa variável, o Pages exibe um aviso de preparação. Nunca coloque segredos nela.
4. Envie o projeto para a branch `main`. O fluxo em `.github/workflows/pages.yml` executa os testes, compila a entrada e publica no Pages. Se mudar a variável depois, rode o fluxo de novo em **Actions**.
5. Cadastre a família usando o terminal do servidor. O banco local de desenvolvimento não é enviado junto com o site.

## Conferências locais

Execute `pnpm test` para testar o sorteio e os controles de acesso. Para compilar apenas a entrada do Pages, defina VITE_PAGES=true antes de executar `pnpm build`.

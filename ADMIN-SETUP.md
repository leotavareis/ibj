# Área restrita — configuração (fazer uma vez só)

> **Histórico.** O painel `/admin` foi retirado: a gestão agora fica dentro do
> App IBJ (app.ibjardins.com.br), com o login do app. Veja `servidor/LEIAME.md`.

Este site é estático (HTML/CSS/JS), mas a área restrita (`/admin`) precisa de um
pequeno backend para funcionar: funções em `/api` (que rodam na Vercel) e um
espaço para guardar os eventos (Vercel Blob). Sem os passos abaixo, a tela de
login aparece, mas o login sempre falha.

A conexão que a Claude tem com a sua conta Vercel não tem permissão para criar
armazenamento nem configurar variáveis de ambiente — por isso estes passos
precisam ser feitos manualmente, uma única vez, direto no painel da Vercel.

**Importante:** os valores reais (e-mail, senha e a chave de sessão) nunca
devem ir para um arquivo deste repositório — ele é público no GitHub. Eles
ficam só no painel da Vercel, em Environment Variables, e foram te passados
separadamente no chat (não aqui no arquivo).

## 1. Criar o armazenamento (Vercel Blob)

1. Acesse https://vercel.com/dashboard → projeto **ibj-site**.
2. Vá em **Storage** → **Create Database** → **Blob**.
3. Dê um nome (ex: `ibj-eventos`) e clique em **Create**.
4. Quando perguntar a qual projeto conectar, selecione **ibj-site**.

Isso cria sozinho a variável `BLOB_READ_WRITE_TOKEN` no projeto — não precisa
copiar nada manualmente.

## 2. Variáveis de ambiente

Ainda no projeto **ibj-site**: **Settings** → **Environment Variables**. Adicione
estas três, marcando **Production**, **Preview** e **Development** nas três
(os valores de cada uma estão na mensagem do chat, não aqui):

| Nome | O que é |
|---|---|
| `ADMIN_EMAIL` | O e-mail de login da área restrita |
| `ADMIN_PASSWORD` | A senha de login da área restrita |
| `SESSION_SECRET` | Uma chave aleatória só pra assinar o cookie de login |

O `SESSION_SECRET` pode ser trocado por qualquer outro texto aleatório longo
que você preferir gerar — só não mude depois de configurado, porque isso
derruba quem já estava logado.

## 3. Publicar

Depois de salvar as variáveis, basta um novo deploy pegar elas (qualquer `git
push` no repositório já dispara um deploy novo na Vercel). Se quiser forçar
sem esperar, use **Deployments** → menu "..." no último deploy → **Redeploy**.

## 4. Banco dos relatórios (acessos e pedidos de oração)

1. No projeto **ibj-site**: **Storage** → **Create Database** → **Upstash** →
   **Redis**, plano gratuito.
2. Conecte ao projeto **ibj-site**. Isso cria sozinho as variáveis
   `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. Faça um **Redeploy**.

A contagem de acessos e o registro de pedidos começam a partir daí: o que veio
antes não aparece nos relatórios. Este mesmo banco guarda as pessoas com acesso à
área restrita: sem ele, só o administrador principal consegue entrar.

## 5. (Opcional) Nome do administrador principal

No painel, o administrador principal aparece como "Administrador principal".
Para mostrar o seu nome, adicione a variável `ADMIN_NOME` (ex.: `Leonardo`)
nas Environment Variables e faça um Redeploy.

## Como usar o dia a dia

- Acesse `https://www.ibjardins.com.br/admin/` (não tem link nenhum no
  menu do site de propósito — é só pra quem sabe o endereço).
- O login fica válido por 7 dias no navegador; depois disso, basta entrar de novo.

### Agenda

- **Calendário** (no topo da Agenda): clique num dia para ver tudo o que
  acontece nele. Em cada culto semanal há **Tirar deste dia** e **Mudar só
  neste dia**; as outras semanas continuam iguais. Dias com mudança ganham
  um pontinho amarelo.
- **Cultos semanais** (domingo, quarta…): criar, editar e excluir. Eles
  aparecem toda semana no calendário "Nossa Agenda" do site.
- **Mudar só em um dia**: no ícone de calendário com "x" ao lado de um culto
  semanal, dá para dizer que, numa data específica, o culto **não acontece**
  ou **acontece diferente** (outro horário, título ou local). As outras
  semanas continuam iguais. Para desfazer, clique no "x" da mudança.
- **Eventos especiais** (data única): criar, editar e excluir. Se a data já
  tiver culto semanal, a janela pergunta se o culto será cancelado nesse dia.

### Imagens da Hero

- **Imagem principal**: a foto atrás da logo, a primeira do site. Dá para
  trocar e para voltar à original.
- **Outras imagens**: passam sozinhas depois da principal. Cabem 6.
- **Computador**: 1920 × 1080 px (deitada), obrigatória. **Celular**:
  1080 × 1920 px (em pé), opcional; sem ela, o celular mostra a do computador
  cortada.
- Título, texto e botão são opcionais. As setas mudam a ordem.
- Sem nenhuma imagem cadastrada, o site mostra só a abertura com a logo.

### Galeria

- **Enviar fotos e vídeos**: dá para escolher os dois juntos. As fotos (JPG,
  PNG ou WebP) são reduzidas automaticamente antes do envio.
- Cabem 20 fotos e 12 vídeos. Ao passar disso, os mais antigos saem do site;
  o painel avisa quantos antes de enviar.

### Usuários (só administradores)

Existem dois tipos de conta:

| Conta | Como entra | Observações |
|---|---|---|
| **Administrador principal** | `ADMIN_EMAIL` e `ADMIN_PASSWORD` da Vercel | Sempre funciona; não pode ser bloqueado nem excluído. Senha trocada só na Vercel. |
| **Pessoas cadastradas no painel** | E-mail + senha própria | Ficam no banco Upstash Redis (passo 4), com a senha criptografada. |

Perfis das pessoas cadastradas:

- **Agenda**: só a agenda (cultos semanais, eventos especiais e mudanças de um dia).
- **Editor**: agenda, galeria e relatórios.
- **Administrador**: tudo isso e também a tela de Usuários.

Para dar acesso a alguém:

1. Em **Usuários → Senha padrão**, defina uma senha provisória (uma vez só).
2. Em **Adicionar pessoa**, informe nome, e-mail e perfil. O painel oferece
   copiar uma mensagem pronta (endereço, e-mail e senha provisória) para mandar
   por WhatsApp ou e-mail.
3. No primeiro acesso, a pessoa é obrigada a criar uma senha própria antes de
   conseguir usar qualquer coisa.

Na lista de pessoas, para cada uma:

- **Editar**: nome e perfil.
- **Redefinir senha**: volta para a senha padrão e obriga a criar outra no
  próximo acesso (útil quando alguém esquece a senha).
- **Bloquear / Desbloquear**: bloquear tira a pessoa na hora de todos os
  aparelhos; desbloquear devolve o acesso com a senha que ela já tinha.
- **Excluir**: remove o acesso de vez.

Ninguém consegue bloquear, excluir ou mudar o perfil da própria conta.

Cada pessoa troca a própria senha em **Minha conta**.

## Se quiser trocar a senha do administrador principal

Basta editar o valor de `ADMIN_PASSWORD` nas Environment Variables da Vercel e
fazer um novo deploy. Não precisa mexer em nenhum arquivo do site.

## O que fazer se algo der errado

- **Login sempre diz "e-mail ou senha incorretos"**: confira se as variáveis
  de ambiente foram salvas certinho (sem espaço sobrando) e se houve um
  deploy novo depois de salvá-las.
- **"Muitas tentativas"**: são 20 tentativas de login por hora por conexão.
  Espere um pouco ou entre de outra rede.
- **A tela Usuários diz que o banco não foi configurado**: faça o passo 4.
- **Salvar evento dá erro**: confira se o passo 1 (Blob) foi feito e conectado
  ao projeto certo.
- Qualquer coisa, veja os logs em **Deployments** → deploy mais recente →
  **Functions** → clique na função (`/api/login`, `/api/eventos`,
  `/api/usuarios`…) pra ver o erro exato.

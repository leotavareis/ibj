# Site da IBJ na VM (157.151.23.174)

A VM também roda o OdontoWeb e a Evolution API. O site da IBJ não toca neles:
o nginx separa pelo domínio (`ibjardins.com.br`, `www`, `app`), e quem acessa
pelo IP continua caindo no OdontoWeb (`default_server`).

| O quê | Onde na VM |
|---|---|
| Arquivos do site (o nginx entrega direto) | `/opt/ibj/site` |
| API Node (contêiner `ibj-api`, porta 3002 local) | `servidor/server.js` + `api/` |
| Redis da IBJ (contêiner `ibj-redis`) | `/opt/ibj/dados/redis` |
| Fotos, vídeos, hero, agenda (antigo Vercel Blob) | `/opt/ibj/dados/blob` |
| Senhas e segredo da sessão | `/opt/ibj/ibj.env` (só root) |
| nginx | `/etc/nginx/sites-available/ibj` (cópia de `servidor/nginx-ibj.conf`) |

**Backup:** basta copiar `/opt/ibj/dados` (com os contêineres parados, ou
`docker exec ibj-redis redis-cli BGSAVE` antes).

## Gestão, perfis e auditoria

- A gestão fica dentro do App IBJ (`https://app.ibjardins.com.br/#gestao`):
  cada módulo aparece no menu para quem tem a permissão. Os arquivos ficam em
  `app/gestao/`. O `/admin` antigo foi retirado: `/admin` e `/gestao` levam
  para o app.
- O e-mail `ADMIN_EMAIL` (senha `ADMIN_PASSWORD`, em `/opt/ibj/ibj.env`) entra no
  app como Super admin e não pode ser bloqueado: é a chave reserva.
- Perfis e permissões: `api/_lib/acesso.js`. Auditoria: `api/_lib/auditoria.js`
  (lista `ibj:auditoria` no Redis, só acrescenta, registros encadeados).

**Cópia diária da auditoria:** a API grava uma vez por dia
`/opt/ibj/dados/auditoria/auditoria-AAAA-MM-DD.jsonl` (tudo, um registro por
linha). Essa pasta entra no backup do `publicar.sh`, mas continua na VM. Para
ter uma cópia **fora** da VM, use "Baixar cópia" na tela Auditoria, ou leve a
pasta para o Google Drive com o `rclone` (configurar uma vez com
`rclone config`, remoto `drive`), num cron diário do root:

```
15 4 * * * rclone copy /opt/ibj/dados/auditoria drive:IBJ-auditoria
```

Para conferir uma cópia antiga contra a atual: os campos `hash` e `anterior`
de cada linha têm que bater com os da tela Auditoria (registro nº igual).

## Publicar uma alteração

Faça o commit (e o `git push`) e rode, na pasta do projeto:

```powershell
.\servidor\publicar.ps1
```

(ou `bash servidor/publicar.sh` no Git Bash). O script:

1. publica o **último commit** (o que não está no git não sobe);
2. faz backup de `/opt/ibj/dados` em `/opt/ibj/backups` (guarda os 7 últimos);
3. troca a pasta do site de uma vez; a versão anterior fica em `/opt/ibj/site-anterior`;
4. reconstrói a API só se mudou `api/`, `servidor/` ou `package*.json`
   (`IBJ_FORCAR_API=1` força);
5. atualiza o nginx só se mudou `servidor/nginx-*.conf` (testa com `nginx -t` antes);
6. testa site, painel, API e app, e **volta a versão anterior sozinho** se algo falhar.

A chave SSH padrão está no próprio script (`IBJ_SSH_KEY` troca).

### Ou direto na VM (MobaXterm/SSH)

Depois do `git push`, conectado na VM:

```
sudo bash /opt/ibj/site/servidor/atualizar-na-vm.sh
```

(Se o script ainda não estiver na VM:
`curl -fsSL https://raw.githubusercontent.com/leotavareis/ibj/main/servidor/atualizar-na-vm.sh | sudo bash`.)

Faz o mesmo que o `publicar.sh`, mas baixa o último commit da `main` do
GitHub. Se a versão no ar já for a mais recente, não faz nada. Não mexe em
`/opt/ibj/dados`, no `ibj.env` nem no OdontoWeb/Evolution API; reconstrói a API
e o nginx só se eles mudaram. `IBJ_FORCAR_API=1` força a API.

**Certificado:** o timer do certbot renova sozinho; o gancho
`/etc/letsencrypt/renewal-hooks/deploy/recarregar-nginx.sh` recarrega o nginx depois.

## Dia da troca (sair da Vercel)

1. Copiar os dados pela última vez, logo antes de mudar o DNS:
   `servidor/migracao/exportar.js` (no computador) e depois `importar.js` (na VM).
   O que for cadastrado na Vercel depois disso não vem.
2. No registro do domínio, apontar `ibjardins.com.br`, `www` e `app` (registros A)
   para `157.151.23.174`.
3. Com o DNS já apontando: emitir o certificado (certbot já instalado, validação
   em `/var/www/html`) e ligar o HTTPS no nginx em `listen 127.0.0.1:8443 ssl
   proxy_protocol;`, com `set_real_ip_from 127.0.0.1; real_ip_header
   proxy_protocol;` e `proxy_set_header X-Forwarded-For $remote_addr` (já
   corrigido para o IP real do visitante).

## SSH (portas 22 e 443)

A 443 é dividida pelo próprio nginx (`servidor/nginx-porta-443.conf`): o que
for TLS vai para o HTTPS (127.0.0.1:8443), o resto (SSH) vai para a porta 22.
O `sslh`, que fazia isso antes, está desligado (`systemctl disable sslh`) porque
a versão do Ubuntu não repassa o IP do visitante para o site. Para voltar a ele:
tirar o bloco `stream` do fim do `/etc/nginx/nginx.conf`, recarregar o nginx e
`sudo systemctl enable --now sslh`.

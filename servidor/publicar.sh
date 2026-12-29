#!/usr/bin/env bash
# Publica o site da IBJ na VM a partir do último commit do git.
#
# Uso (no Git Bash, na pasta do projeto):   bash servidor/publicar.sh
# No PowerShell:                            .\servidor\publicar.ps1
#
# O que faz:
#   1. Confere o git: só vai para a VM o que está commitado (arquivos soltos,
#      vídeos e fotos da raiz que não estão no git nunca sobem).
#   2. Faz backup dos dados da VM (/opt/ibj/dados -> /opt/ibj/backups, guarda 7).
#   3. Envia o código e troca a pasta do site de uma vez (a versão anterior fica
#      em /opt/ibj/site-anterior).
#   4. Reconstrói a API só se mudou api/, servidor/ ou package*.json.
#   5. Atualiza o nginx só se mudou servidor/nginx-*.conf (testa antes).
#   6. Testa o site, a API e o app. Se algo falhar, volta a versão anterior.
#
# Variáveis opcionais: IBJ_SSH_KEY (chave), IBJ_VM (usuário@ip),
# IBJ_FORCAR_API=1 (reconstrói a API mesmo sem mudança).
set -euo pipefail

CHAVE="${IBJ_SSH_KEY:-C:/Users/Windows 11/OneDrive/Oracle/Alayane/ssh-key-2026-08-28.key}"
VM="${IBJ_VM:-ubuntu@157.151.23.174}"
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
cd "$RAIZ"

azul() { printf '\033[1;36m%s\033[0m\n' "$*"; }
erro() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

# ---------- 1. git ----------
[ -f "$CHAVE" ] || erro "Chave SSH não encontrada: $CHAVE (defina IBJ_SSH_KEY)."
git rev-parse --git-dir >/dev/null 2>&1 || erro "Rode dentro da pasta do projeto."

COMMIT="$(git rev-parse --short HEAD)"
TITULO="$(git log -1 --format=%s)"
azul "Publicando $COMMIT — $TITULO"

if ! git diff --quiet HEAD; then
  echo "Atenção: há alterações NÃO commitadas. Elas não vão para a VM:"
  git status --short --untracked-files=no | sed 's/^/   /'
  read -r -p "Continuar mesmo assim? [s/N] " r
  [[ "$r" =~ ^[sS]$ ]] || exit 1
fi

git fetch -q origin 2>/dev/null || true
RAMO="$(git rev-parse --abbrev-ref HEAD)"
if git rev-parse -q --verify "origin/$RAMO" >/dev/null && [ -n "$(git log --oneline "origin/$RAMO..HEAD")" ]; then
  echo "Atenção: este commit ainda não foi enviado ao GitHub (git push)."
fi

# ---------- 2. pacote ----------
TMP="$(mktemp -d)"
PACOTE="$TMP/ibj-site.tgz"
trap 'rm -rf "$TMP"' EXIT
# core.autocrlf=false: no Windows o git trocaria as quebras de linha por CRLF
git -c core.autocrlf=false archive --format=tar.gz -o "$PACOTE" HEAD
azul "Pacote: $(du -h "$PACOTE" | cut -f1). Enviando…"

SSH=(ssh -i "$CHAVE" -o BatchMode=yes -o ConnectTimeout=20 "$VM")
scp -q -i "$CHAVE" -o BatchMode=yes "$PACOTE" "$VM:/tmp/ibj-site.tgz"

# ---------- 3 a 6. na VM ----------
"${SSH[@]}" "sudo bash -s -- '$COMMIT' '${IBJ_FORCAR_API:-0}'" <<'REMOTO'
set -euo pipefail
COMMIT="$1"; FORCAR_API="$2"
cd /opt/ibj
azul() { printf '\033[1;36m%s\033[0m\n' "$*"; }

# backup dos dados (Redis grava em disco antes)
azul "Backup dos dados…"
mkdir -p backups
docker exec ibj-redis redis-cli SAVE >/dev/null
tar -czf "backups/dados-$(date +%Y%m%d-%H%M%S).tgz" dados
ls -1t backups/dados-*.tgz | tail -n +8 | xargs -r rm -f
# cópias diárias da auditoria: a API roda como o usuário 1000 (node) no contêiner
install -d -m 755 -o 1000 -g 1000 dados/auditoria

# nova versão em pasta separada
rm -rf site-nova && mkdir site-nova
tar -xzf /tmp/ibj-site.tgz -C site-nova && rm -f /tmp/ibj-site.tgz
echo "$COMMIT" > site-nova/.versao
chmod -R a+rX site-nova

# o que mudou em relação à versão no ar
mudou() { ! diff -rq "site/$1" "site-nova/$1" >/dev/null 2>&1; }
API=0; NGINX=0
for p in api servidor/server.js servidor/Dockerfile servidor/docker-compose.yml package.json package-lock.json; do
  mudou "$p" && API=1
done
[ "$FORCAR_API" = 1 ] && API=1
for p in servidor/nginx-ibj.conf servidor/nginx-ibj-https.conf servidor/nginx-porta-443.conf; do
  mudou "$p" && NGINX=1
done

# troca as pastas
rm -rf site-anterior
mv site site-anterior
mv site-nova site
echo "Versão anterior: $(cat site-anterior/.versao 2>/dev/null || echo '?') -> nova: $COMMIT"

voltar() {
  echo "!!! Falhou. Voltando a versão anterior…" >&2
  rm -rf site-falhou && mv site site-falhou && mv site-anterior site
  [ "$API" = 1 ] && docker compose -f site/servidor/docker-compose.yml up -d --build >/dev/null 2>&1
  if [ "$NGINX" = 1 ]; then
    cp site/servidor/nginx-ibj.conf /etc/nginx/sites-available/ibj
    cp site/servidor/nginx-ibj-https.conf /etc/nginx/snippets/ibj-https.conf
    cp site/servidor/nginx-porta-443.conf /etc/nginx/stream.d/porta-443.conf
    nginx -t 2>/dev/null && systemctl reload nginx
  fi
  echo "Versão anterior restaurada. A que falhou ficou em /opt/ibj/site-falhou." >&2
  exit 1
}

if [ "$API" = 1 ]; then
  azul "Reconstruindo a API…"
  docker compose -f site/servidor/docker-compose.yml up -d --build --quiet-pull 2>&1 | tail -3 || voltar
  docker image prune -f >/dev/null
else
  echo "API sem mudança: contêiner mantido."
fi

if [ "$NGINX" = 1 ]; then
  azul "Atualizando o nginx…"
  cp site/servidor/nginx-ibj.conf /etc/nginx/sites-available/ibj
  cp site/servidor/nginx-ibj-https.conf /etc/nginx/snippets/ibj-https.conf
  cp site/servidor/nginx-porta-443.conf /etc/nginx/stream.d/porta-443.conf
  nginx -t || voltar
  systemctl reload nginx
fi

# testes
azul "Testando…"
sleep 2
falhou=0
testar() {
  local cod
  cod="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$1" || true)"
  if [ "$cod" = "$2" ]; then echo "  ok   $cod $1"; else echo "  FALHA $cod (esperado $2) $1"; falhou=1; fi
}
testar https://www.ibjardins.com.br/ 200
testar https://www.ibjardins.com.br/admin/ 200
testar https://www.ibjardins.com.br/api/fotos 200
testar https://www.ibjardins.com.br/api/sessao 200
testar "https://app.ibjardins.com.br/api/app?acao=eu" 200
testar https://app.ibjardins.com.br/cadastro 200
testar https://app.ibjardins.com.br/gestao/ 200
testar https://app.ibjardins.com.br/app/gestao/nucleo.js 200
testar "https://app.ibjardins.com.br/api/leitura?acao=plano" 200
testar https://app.ibjardins.com.br/app/leitura/livros.json 200
[ "$falhou" = 0 ] || voltar
azul "Publicado: $COMMIT"
REMOTO

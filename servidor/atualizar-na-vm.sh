#!/usr/bin/env bash
# Atualiza o site da IBJ rodando DENTRO da VM, baixando a versão do GitHub.
# (O publicar.sh faz o mesmo a partir do computador; este é para usar pelo
# MobaXterm/SSH, sem precisar do projeto no computador.)
#
# Uso, na VM:
#   sudo bash /opt/ibj/site/servidor/atualizar-na-vm.sh
# ou, se o script ainda não estiver na VM:
#   curl -fsSL https://raw.githubusercontent.com/leotavareis/ibj/main/servidor/atualizar-na-vm.sh | sudo bash
#
# Só vai para a VM o que já está no GitHub (faça o git push antes).
#
# O que faz:
#   1. Faz backup dos dados (/opt/ibj/dados -> /opt/ibj/backups, guarda 7).
#   2. Baixa o último commit da main e troca a pasta do site de uma vez
#      (a versão anterior fica em /opt/ibj/site-anterior).
#   3. Reconstrói a API só se mudou api/, servidor/ ou package*.json.
#   4. Atualiza o nginx só se mudou servidor/nginx-*.conf (testa antes).
#   5. Testa o site, a API e o app. Se algo falhar, volta a versão anterior.
#
# Variáveis opcionais: IBJ_RAMO (padrão main), IBJ_FORCAR_API=1 (reconstrói a
# API mesmo sem mudança).

# Tudo dentro de main(): o bash lê o script inteiro antes de começar, então
# trocar a pasta do site (onde este arquivo mora) no meio não atrapalha.
main() {
set -euo pipefail

REPO="leotavareis/ibj"
RAMO="${IBJ_RAMO:-main}"
FORCAR_API="${IBJ_FORCAR_API:-0}"

azul() { printf '\033[1;36m%s\033[0m\n' "$*"; }
erro() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || erro "Rode com sudo:  sudo bash $0"
cd /opt/ibj || erro "Pasta /opt/ibj não encontrada."

# ---------- qual commit ----------
COMMIT="$(curl -fsSL "https://api.github.com/repos/$REPO/commits/$RAMO" 2>/dev/null \
  | sed -n 's/^  "sha": "\([0-9a-f]\{40\}\)".*/\1/p' | head -1 || true)"
if [ -n "$COMMIT" ]; then
  ALVO="$COMMIT"; COMMIT="${COMMIT:0:7}"
else
  echo "Aviso: não consegui ler o número do commit no GitHub; usando o ramo $RAMO."
  ALVO="refs/heads/$RAMO"; COMMIT="$RAMO-$(date +%Y%m%d-%H%M)"
fi
ATUAL="$(cat site/.versao 2>/dev/null || echo '?')"
azul "No ar: $ATUAL  ->  GitHub ($RAMO): $COMMIT"
if [ "$ATUAL" = "$COMMIT" ] && [ "$FORCAR_API" != 1 ]; then
  echo "Já está na versão mais recente. Nada a fazer."
  exit 0
fi

# ---------- download (antes de mexer em qualquer coisa) ----------
azul "Baixando do GitHub…"
rm -rf site-nova && mkdir site-nova
curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$ALVO" \
  | tar -xz -C site-nova --strip-components=1 \
  || { rm -rf site-nova; erro "Falha ao baixar do GitHub. Nada foi alterado."; }
[ -f site-nova/index.html ] || { rm -rf site-nova; erro "Pacote baixado parece incompleto. Nada foi alterado."; }
echo "$COMMIT" > site-nova/.versao
chmod -R a+rX site-nova

# ---------- backup dos dados ----------
azul "Backup dos dados…"
mkdir -p backups
docker exec ibj-redis redis-cli SAVE >/dev/null
tar -czf "backups/dados-$(date +%Y%m%d-%H%M%S).tgz" dados
ls -1t backups/dados-*.tgz | tail -n +8 | xargs -r rm -f
# cópias diárias da auditoria: a API roda como o usuário 1000 (node) no contêiner
install -d -m 755 -o 1000 -g 1000 dados/auditoria

# ---------- o que mudou ----------
mudou() { ! diff -rq "site/$1" "site-nova/$1" >/dev/null 2>&1; }
API=0; NGINX=0
for p in api servidor/server.js servidor/Dockerfile servidor/docker-compose.yml package.json package-lock.json; do
  mudou "$p" && API=1
done
[ "$FORCAR_API" = 1 ] && API=1
for p in servidor/nginx-ibj.conf servidor/nginx-ibj-https.conf servidor/nginx-porta-443.conf; do
  mudou "$p" && NGINX=1
done

# ---------- troca as pastas ----------
rm -rf site-anterior
mv site site-anterior
mv site-nova site
echo "Versão anterior: $ATUAL -> nova: $COMMIT"

copiar_nginx() {
  cp site/servidor/nginx-ibj.conf /etc/nginx/sites-available/ibj
  cp site/servidor/nginx-ibj-https.conf /etc/nginx/snippets/ibj-https.conf
  cp site/servidor/nginx-porta-443.conf /etc/nginx/stream.d/porta-443.conf
}

voltar() {
  echo "!!! Falhou. Voltando a versão anterior…" >&2
  rm -rf site-falhou && mv site site-falhou && mv site-anterior site
  [ "$API" = 1 ] && docker compose -f site/servidor/docker-compose.yml up -d --build >/dev/null 2>&1
  if [ "$NGINX" = 1 ]; then
    copiar_nginx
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
  copiar_nginx
  nginx -t || voltar
  systemctl reload nginx
fi

# ---------- testes ----------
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
}

main "$@"

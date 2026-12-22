#!/usr/bin/env bash
# Preparação única da VM (Oracle Cloud, Ubuntu 22.04/24.04, ARM ou AMD).
# Rode como o usuário padrão (ubuntu):  bash setup-server.sh
set -euo pipefail

echo ">> Instalando Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

echo ">> Liberando 80 e 443 no iptables da imagem Oracle"
# As imagens Ubuntu da Oracle bloqueiam tudo além do SSH no iptables local,
# além da Security List da VCN (que deve ser liberada no console).
for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null ||
    sudo iptables -I INPUT 6 -p tcp -m state --state NEW --dport "$port" -j ACCEPT
done
sudo iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null ||
  sudo iptables -I INPUT 6 -p udp --dport 443 -j ACCEPT
if ! command -v netfilter-persistent >/dev/null; then
  echo iptables-persistent iptables-persistent/autosave_v4 boolean true | sudo debconf-set-selections
  echo iptables-persistent iptables-persistent/autosave_v6 boolean true | sudo debconf-set-selections
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent >/dev/null
fi
sudo netfilter-persistent save

echo ">> Criando ~/bussola-nerd"
mkdir -p "$HOME/bussola-nerd"

cat <<'MSG'

Pronto. Próximos passos:
  1. Saia e entre de novo no SSH (para o grupo docker valer).
  2. Cadastre os secrets e variables do environment `production` no GitHub
     (lista em deploy/README.md).
  3. Faça um push na main (ou rode o workflow) para publicar a primeira versão.
MSG

#!/usr/bin/env bash
# Preparação única da VM (Ubuntu 22.04/24.04, ARM ou x86; Oracle Cloud, Google Cloud etc.).
# Rode como o usuário padrão (ubuntu):  bash setup-server.sh
set -euo pipefail

echo ">> Instalando Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

# As imagens Ubuntu da Oracle têm uma regra REJECT no INPUT que bloqueia tudo além
# do SSH (além da Security List da VCN). Outros provedores (ex.: Google Cloud) não
# têm essa regra e controlam as portas só no firewall da nuvem.
reject_line="$(sudo iptables -L INPUT --line-numbers -n | awk '$2 == "REJECT" {print $1; exit}')"
if [ -n "$reject_line" ]; then
  echo ">> Liberando 80 e 443 no iptables (regra REJECT na linha $reject_line)"
  sudo iptables -C INPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null ||
    sudo iptables -I INPUT "$reject_line" -p tcp --dport 80 -j ACCEPT
  sudo iptables -C INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null ||
    sudo iptables -I INPUT "$reject_line" -p tcp --dport 443 -j ACCEPT
  sudo iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null ||
    sudo iptables -I INPUT "$reject_line" -p udp --dport 443 -j ACCEPT
  if ! command -v netfilter-persistent >/dev/null; then
    echo iptables-persistent iptables-persistent/autosave_v4 boolean true | sudo debconf-set-selections
    echo iptables-persistent iptables-persistent/autosave_v6 boolean true | sudo debconf-set-selections
    sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent >/dev/null
  fi
  sudo netfilter-persistent save
else
  echo ">> iptables sem regra REJECT: portas controladas só pelo firewall da nuvem"
fi

if [ "$(swapon --show | wc -l)" -eq 0 ] && [ "$(awk '/MemTotal/ {print $2}' /proc/meminfo)" -lt 2000000 ]; then
  echo ">> Criando 2 GB de swap (VM com menos de 2 GB de RAM)"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swappiness.conf >/dev/null
  sudo sysctl -p /etc/sysctl.d/99-swappiness.conf >/dev/null
fi

echo ">> Criando ~/bussola-nerd"
mkdir -p "$HOME/bussola-nerd"

cat <<'MSG'

Pronto. Próximos passos:
  1. Saia e entre de novo no SSH (para o grupo docker valer).
  2. Cadastre os secrets e variables do environment `production` no GitHub
     (lista em deploy/README.md).
  3. Faça um push na main (ou rode o workflow) para publicar a primeira versão.
MSG

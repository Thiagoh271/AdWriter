#!/bin/bash
# Ad Writer — inicia o servidor local (se não estiver rodando) e abre o painel.
PORT=4910
DIR="$HOME/iaprojetos/AdWriter/.tools"
URL="http://localhost:$PORT"

# Já está rodando? Só abre.
if curl -s "$URL/api/niches" >/dev/null 2>&1; then
  open "$URL"
  exit 0
fi

# Sobe o servidor em background, desacoplado do Terminal.
cd "$DIR" || exit 1
nohup node server.js > "$DIR/server.log" 2>&1 &

# Espera o servidor responder (até ~8s).
for i in $(seq 1 16); do
  sleep 0.5
  if curl -s "$URL/api/niches" >/dev/null 2>&1; then
    open "$URL"
    exit 0
  fi
done

echo "Não consegui iniciar o servidor. Veja $DIR/server.log"
sleep 3

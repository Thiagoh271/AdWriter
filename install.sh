#!/bin/bash
# install.sh — instalação automática do AdWriter.
# Instala dependências, baixa o modelo Whisper e deixa o painel pronto pra rodar.
# Uso:  bash install.sh
set -e

ROOT="$(cd "$(dirname "$0")" && pwd)"
echo "▶ Instalando AdWriter em: $ROOT"
echo

# ── 1. Detecta o gerenciador de pacotes ──────────────────────────────
if command -v brew >/dev/null 2>&1; then
  PKG="brew install"
elif command -v apt-get >/dev/null 2>&1; then
  PKG="sudo apt-get install -y"
  sudo apt-get update -y
elif command -v dnf >/dev/null 2>&1; then
  PKG="sudo dnf install -y"
else
  echo "✗ Nenhum gerenciador de pacotes encontrado (brew/apt/dnf)."
  echo "  Instale manualmente: node, ffmpeg, whisper-cpp (whisper.cpp), python3"
  exit 1
fi

# ── 2. Instala dependências ──────────────────────────────────────────
echo "▶ Instalando dependências (node, ffmpeg, whisper, python3)..."
for dep in node ffmpeg python3; do
  if ! command -v $dep >/dev/null 2>&1; then
    echo "  → instalando $dep"
    $PKG $dep || echo "  ⚠ não consegui instalar $dep automaticamente — instale manualmente"
  else
    echo "  ✓ $dep já instalado"
  fi
done

# whisper-cli vem do pacote whisper-cpp (brew) ou whisper.cpp (build manual)
if ! command -v whisper-cli >/dev/null 2>&1; then
  echo "  → instalando whisper-cpp"
  if command -v brew >/dev/null 2>&1; then
    brew install whisper-cpp || echo "  ⚠ instale whisper.cpp manualmente: https://github.com/ggerganov/whisper.cpp"
  else
    echo "  ⚠ whisper-cli não encontrado. Build manual: https://github.com/ggerganov/whisper.cpp"
  fi
else
  echo "  ✓ whisper-cli já instalado"
fi

# ── 3. Baixa o modelo Whisper (~465MB) ───────────────────────────────
MODEL="$ROOT/.tools/models/ggml-small.bin"
if [ -f "$MODEL" ]; then
  echo "▶ Modelo Whisper já existe — pulando download."
else
  echo "▶ Baixando modelo Whisper (~465MB)..."
  mkdir -p "$ROOT/.tools/models"
  curl -L --fail -o "$MODEL" \
    https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
  echo "  ✓ modelo salvo em $MODEL"
fi

# ── 4. Pronto ────────────────────────────────────────────────────────
echo
echo "✅ AdWriter instalado!"
echo
echo "Para iniciar o painel:"
echo "    node \"$ROOT/.tools/server.js\""
echo "Depois abra:  http://localhost:4910"

# AdWriter

Ferramenta de geração de copy para anúncios (Meta Ads / video ads) com painel visual local.
Você cola seus anúncios campeões, escolhe um modo, e recebe anúncios prontos pra rodar —
cada um passado por 7 camadas de refinamento. Também transcreve áudio/vídeo de anúncios
(via Whisper) para alimentar a análise.

Saída em **inglês americano (US)**, formato voiceover, pronto pro Ads Manager ou gerador de vídeo.

---

## O que tem aqui

| Pasta | Conteúdo |
|---|---|
| `.tools/` | Servidor Node do painel (`server.js`), script de início (`start.command`), publish |
| `painel.html` | Interface visual do AdWriter (roda em `localhost:4910`) |
| `squads/ad-writer-light/` | O squad de copy: agentes, frameworks, templates, data, outputs gerados |
| `.claude/commands/` | Comandos do squad para Claude Code |

---

## Instalação

### 1. Pré-requisitos (instalar uma vez)

```bash
# macOS (Homebrew)
brew install node ffmpeg whisper-cpp python3
```

- **Node.js 18+** — roda o painel
- **ffmpeg** — extrai áudio dos vídeos antes de transcrever
- **whisper-cpp** — fornece o comando `whisper-cli` para transcrição
- **python3** — usado por scripts auxiliares de geração

> Em Linux: instale os equivalentes via `apt`/`dnf`. O `whisper-cli` vem do
> [whisper.cpp](https://github.com/ggerganov/whisper.cpp).

### 2. Baixar o modelo Whisper

O modelo (~465MB) não vem no repositório. Baixe e coloque em `.tools/models/`:

```bash
mkdir -p .tools/models
curl -L -o .tools/models/ggml-small.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
```

### 3. Iniciar o painel

```bash
node .tools/server.js
# ou, no macOS, dê dois cliques em .tools/start.command
```

Abra o navegador em **http://localhost:4910**

---

## Como funciona

São **6 modos** no total: 3 single (1 anúncio por execução) e 3 batch (1 a 30 anúncios por
execução, cada um com qualidade vertical completa, em pasta dedicada com `SUMMARY.md`).

Detalhes completos do squad em [`squads/ad-writer-light/README.md`](squads/ad-writer-light/README.md).

---

## Notas

- O painel roda **100% local** — nada é enviado pra fora.
- Os outputs gerados ficam em `squads/ad-writer-light/output/`.

# Guia de Instalação do AdWriter (para o Claude Code executar)

> **Para o usuário:** abra o Claude Code na máquina/servidor onde quer instalar e cole esta frase:
>
> > *"Clona o repositório https://github.com/Thiagoh271/AdWriter e instala ele seguindo o arquivo INSTALAR.md"*
>
> O Claude vai ler este guia e fazer tudo sozinho.

---

## Instruções para o agente Claude

Você está instalando o **AdWriter** — um painel local de geração de copy para anúncios,
com transcrição de áudio/vídeo via Whisper. Execute os passos abaixo em ordem. Pare e
avise o usuário se algum passo falhar.

### Passo 1 — Clonar o repositório

```bash
git clone https://github.com/Thiagoh271/AdWriter.git ~/AdWriter
cd ~/AdWriter
```

(Se o usuário preferir outro diretório, use o que ele indicar.)

### Passo 2 — Rodar o instalador automático

```bash
bash install.sh
```

Esse script instala as dependências (`node`, `ffmpeg`, `whisper-cpp`, `python3`),
baixa o modelo Whisper (~465MB) e deixa tudo pronto. Ele detecta automaticamente
o gerenciador de pacotes (brew no macOS, apt/dnf no Linux).

**Se o `install.sh` falhar em alguma dependência**, instale manualmente:

- macOS: `brew install node ffmpeg whisper-cpp python3`
- Linux (apt): `sudo apt-get install -y nodejs ffmpeg python3` + build do
  [whisper.cpp](https://github.com/ggerganov/whisper.cpp) para obter `whisper-cli`

E baixe o modelo manualmente, se necessário:

```bash
mkdir -p ~/AdWriter/.tools/models
curl -L -o ~/AdWriter/.tools/models/ggml-small.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
```

### Passo 3 — Iniciar o painel

```bash
node ~/AdWriter/.tools/server.js
```

Confirme que apareceu a mensagem `Ad Writer rodando em http://localhost:4910`.

### Passo 4 — Validar

Faça uma requisição de teste e confirme que responde:

```bash
curl -s http://localhost:4910/api/niches
```

Se retornar dados (não erro de conexão), está funcionando. Informe ao usuário:

> ✅ AdWriter instalado e rodando em http://localhost:4910

### Notas para o agente

- O painel roda 100% local — nenhum dado sai da máquina.
- Não há chaves de API nem `.env` para configurar.
- Se for um servidor sem interface gráfica, o painel ainda funciona via navegador
  apontando para a porta 4910 (use túnel SSH ou exponha a porta conforme a necessidade do usuário).
- O squad de copy fica em `squads/ad-writer-light/` e os comandos Claude em `.claude/commands/`.

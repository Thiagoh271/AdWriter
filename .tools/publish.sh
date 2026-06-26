#!/bin/bash
# publish.sh — organiza as copys geradas (output/) com nomes legíveis e publica
# no Drive da empresa (Adwriter_teste no shared drive DV GROUP), que sincroniza
# pros colaboradores. Localiza a pasta destino dinamicamente.

GDRIVE="$HOME/Library/CloudStorage/GoogleDrive-thiagoh271@hotmail.com"
DEST=$(find "$GDRIVE" -type d -iname "Adwriter_teste" 2>/dev/null | head -1)
if [ -z "$DEST" ]; then echo "✗ pasta Adwriter_teste não encontrada"; exit 1; fi
echo "Destino: $DEST"

OUT="$HOME/iaprojetos/AdWriter/squads/ad-writer-light/output"
rm -f "$DEST/_teste_adwriter.txt" 2>/dev/null

DEST="$DEST" OUT="$OUT" python3 <<'PY'
import os, re, shutil, glob

DEST = os.environ['DEST']
OUT  = os.environ['OUT']

MESES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez']

def parse_ts(run):
    m = re.search(r'(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})', run)
    if not m: return ''
    y,mo,d,h,mi = m.groups()
    return f"{int(d):02d}{MESES[int(mo)-1]}"

def tipo_e_detalhe(run):
    if 'jointpain' in run:        return 'Advertorial', 'JointPain'
    if run.startswith('static'):
        mol = re.search(r'(ad\d+[a-z]?)', run)
        return 'Estatico', f"molde-{mol.group(1)}" if mol else ''
    if 'transmute' in run:
        ref = re.search(r'tmt(\d+)', run)
        det = f"ref{int(ref.group(1))}" if ref else ''
        if 'mulher' in run.lower(): det += ' (mulher)'
        elif 'homem' in run.lower(): det += ' (homem)'
        return 'Transmute', det
    if 'generate' in run:         return 'Generate', ''
    if 'sexy' in run:             return 'Sexy', ''
    return 'Copy', ''

def tipo_pasta(run):
    if 'static' in run or 'jointpain' in run: return 'advertoriais-estaticos'
    if 'sexy' in run: return 'ads-sexy'
    return 'ads-curtos-video'

def get_score(txt):
    # na linha do "composite/composto": pega o número que precede /10, /100, ou em **negrito**
    for line in txt.splitlines():
        if not re.search(r'composit|composto', line, re.I): continue
        m = re.search(r'(\d(?:[.,]\d)?)\s*/\s*10\b', line)            # X / 10
        if m: return round(float(m.group(1).replace(',', '.')) * 10)
        m = re.search(r'(\d{2,3}(?:[.,]\d+)?)\s*/\s*100\b', line)     # X / 100
        if m:
            v = round(float(m.group(1).replace(',', '.')))
            if 50 <= v <= 100: return v
        m = re.search(r'\*\*\s*(\d{2,3}(?:[.,]\d+)?)\s*\*\*', line)   # **X**
        if m:
            v = round(float(m.group(1).replace(',', '.')))
            if 50 <= v <= 100: return v
    m = re.search(r'(\d{2,3})(?:[.,]\d+)?\s*/\s*100', txt)            # fallback
    if m:
        v = int(m.group(1))
        if 50 <= v <= 100: return v
    return None

def get_persona(txt):
    # 1. campo explícito "**Persona:** Nome ..." (mais confiável)
    m = re.search(r'\*\*Persona[^:]*:\*\*\s*([^\n(·]+)', txt)
    if m:
        raw = m.group(1).strip()
        nick = re.search(r'["“‘]([A-Z][a-z]+)["”’]', raw)  # apelido entre aspas
        if nick: return nick.group(1)
        mn = re.search(r'([A-Z][a-z]+)', raw)
        if mn: return mn.group(1)
    # 2. fallbacks
    for pat in [r'My name is ([A-Z][a-z]+)', r'Meu nome é ([A-Z][a-z]+)', r'~\s*([A-Z][a-z]+)']:
        m = re.search(pat, txt, re.M)
        if m: return m.group(1)
    return None

# limpa .md antigos nas subpastas de tipo (pra renomear limpo)
for sub in glob.glob(os.path.join(DEST, '*', '*')):
    if os.path.isdir(sub):
        for f in glob.glob(os.path.join(sub, '*.md')):
            os.remove(f)

count = 0
for niche in sorted(os.listdir(OUT)):
    ndir = os.path.join(OUT, niche)
    if not os.path.isdir(ndir): continue
    Niche = niche.capitalize()
    for run in sorted(os.listdir(ndir)):
        rdir = os.path.join(ndir, run)
        if not os.path.isdir(rdir): continue
        # arquivo principal
        cands = [os.path.join(rdir,'ad-copy.md')] + sorted(glob.glob(os.path.join(rdir,'ad-*.md')))
        seen=set()
        for f in cands:
            if not os.path.isfile(f) or f in seen: continue
            if 'working' in f.lower() or 'summary' in f.lower(): continue
            seen.add(f)
            txt = open(f, encoding='utf-8').read()
            tipo, det = tipo_e_detalhe(run)
            data = parse_ts(run)
            score = get_score(txt)
            persona = get_persona(txt) if tipo in ('Estatico','Advertorial','Transmute') else None
            # monta nome legível
            parts = [Niche, tipo]
            if det: parts.append(det)
            if persona: parts.append(persona)
            if score: parts.append(f"{score}pts")
            if data: parts.append(data)
            name = ' - '.join(parts) + '.md'
            destdir = os.path.join(DEST, niche, tipo_pasta(run))
            os.makedirs(destdir, exist_ok=True)
            shutil.copy(f, os.path.join(destdir, name))
            print(f"✓ {niche}/{tipo_pasta(run)}/{name}")
            count += 1
print(f"\n{count} copys publicadas com nomes legíveis.")
PY
echo "Sincronizando pro Drive dos colaboradores..."

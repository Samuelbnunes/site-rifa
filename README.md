# Rifa Aurée Parfums

Site estático (HTML + CSS + JS puro, sem build nem dependências) da Rifa Feminina e Masculina da Aurée Parfums.

```
index.html          página
css/styles.css      visual
js/app.js           números, seleção, WhatsApp, contagem, modo admin
data/rifas.json     ÚNICA fonte de verdade (vendidos, reservados, preço, data…)
assets/             imagens recortadas da arte + favicon
tools/recortar.py   gera os recortes a partir de assets/banner-original.jpg
```

## Hospedagem

### Cloudflare Pages (recomendado — grátis com repo privado)
1. Em <https://dash.cloudflare.com> → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Escolha o repositório `rifa-auree`.
3. Framework preset: **None** · Build command: *(vazio)* · Build output directory: `/`.
4. **Save and Deploy**. A partir daí, **cada commit na `main` publica sozinho** (~1 min).
5. Depois do 1º deploy, se o endereço não for `https://rifa-auree.pages.dev`, troque o domínio nas tags `og:url`, `og:image` e `twitter:image` do `index.html` (comentário `SITE_URL` no topo).

### Alternativa: GitHub Pages
Exige repositório **público** no plano grátis — tudo bem, o JSON não tem dados pessoais.
Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.

### Criar o repositório no GitHub (sem `gh`)
1. Crie um repo **privado** vazio chamado `rifa-auree` em <https://github.com/new> (sem README).
2. Na pasta do projeto:
   ```bash
   git remote add origin https://github.com/SEU-USUARIO/rifa-auree.git
   git push -u origin main
   ```
Com o GitHub CLI instalado e logado: `gh repo create rifa-auree --private --source . --push`.

## Atualizar números vendidos / reservados

1. Abra o site com `?admin=1` no fim do endereço (ex.: `https://rifa-auree.pages.dev/?admin=1`).
   Não há link para esse modo em lugar nenhum.
2. Clique nos números: **disponível → reservado → vendido → disponível**.
3. Clique em **Copiar JSON** (se o navegador bloquear, o texto aparece numa caixa para copiar).
4. No GitHub, abra `data/rifas.json` → ✏️ **Edit** → apague tudo → cole → **Commit changes**.
5. Em ~1 min o site está atualizado (o `atualizadoEm` já vem com a hora da cópia).

O modo admin **não salva nada** e não tem senha: só publica quem tem acesso ao repositório.

> **LGPD:** nunca coloque nome, telefone ou qualquer dado de comprador no JSON/repo. Só o status dos números.

Também dá para editar o JSON à mão. Regras:
- números sempre como **texto de 2 dígitos**: `"07"` (nunca `7` nem `07` sem aspas — quebra o JSON);
- um número não pode estar em `vendidos` e `reservados` ao mesmo tempo (o site ignora e avisa no console);
- valide em <https://jsonlint.com> se tiver dúvida.

## Registrar o número sorteado
Em `data/rifas.json`, na rifa certa: `"numeroSorteado": "37"`. O site destaca “Número sorteado: 37” e põe uma coroa na célula.

## Outras alterações (todas em `data/rifas.json`)
| O quê | Campo |
|---|---|
| Data do sorteio | `"dataSorteio": "2026-12-20"` (AAAA-MM-DD) |
| Hora do sorteio | `"horaSorteio": "19:00"` — com hora, a contagem mostra dias/horas/min e a seleção fecha nesse horário. Com `null`, fecha às 00:00 do dia seguinte. |
| Preço por número | `"precoNumero": 5` |
| Perfumes | lista `"perfumes"` de cada rifa |
| WhatsApp | `"whatsapp"` (só dígitos, com 55 + DDD) e `"whatsappExibicao"` |
| Regulamento | `"regulamento": ["Item 1", "Item 2"]` — a seção só aparece com itens |

Horários sempre no fuso de Brasília (America/Sao_Paulo).

Os textos fixos (“200 números · 2 ganhadores”, título/data no `<title>` e nas tags de compartilhamento) estão no `index.html`.

## Testar localmente
```bash
python -m http.server 8080
```
Abra <http://localhost:8080>. (Abrir o `index.html` direto pelo arquivo não funciona: o navegador bloqueia o `fetch` do JSON.)

Para simular outra data/hora: `http://localhost:8080/?agora=2026-12-21T00:00`.

## Regerar as imagens
Coloque a arte oficial em `assets/banner-original.jpg` e rode:
```bash
python -m pip install pillow
python tools/recortar.py
```

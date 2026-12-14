# Controle da Rifa · Aurée Parfums

Painel interno para marcar os números vendidos das rifas. HTML + CSS + JS puro, sem build nem dependências.
Publicado pelo GitHub Pages (`main` / root): <https://samuelbnunes.github.io/site-rifa/>

```
index.html          tela única
css/styles.css      visual
js/app.js           grade, pendências e gravação pela API do GitHub
data/rifas.json     ÚNICA fonte de verdade
assets/             imagens dos produtos + favicon
tools/recortar.py   regera as imagens a partir de assets/banner-original.jpg
```

## Criar o token (uma vez a cada 30 dias)
1. GitHub → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. **Expiration:** 30 dias.
3. **Repository access:** *Only select repositories* → **site-rifa**.
4. **Permissions** → *Repository permissions* → **Contents: Read and write**.
5. **Generate token** e copie (o GitHub só mostra uma vez).

## Usar
1. Abra o site → **⚙** → cole o token → **Salvar token**. ("Testar token" confere a permissão sem alterar nada.)
2. Clique nos números para alternar **livre ↔ vendido**. Os alterados ficam com borda tracejada.
3. **Salvar** grava todas as alterações em um único commit. **Descartar** desfaz o que não foi salvo.
4. **Recarregar** busca a versão mais recente. Se alguém salvar antes de você, suas alterações são reaplicadas para você conferir e salvar de novo.

Sem token a tela é só leitura. Sem token, os números vêm do site publicado, que pode levar ~1 min para refletir um salvamento.
O GitHub Pages limita a quantidade de publicações por hora: junte várias vendas antes de salvar.

## Segurança
- **Quem tiver o token pode alterar o repositório.** Não mande por print, mensagem ou grupo.
- O token fica só no navegador onde foi colado. Em aparelho emprestado, use **⚙ → Esquecer token** ao terminar.
- O navegador compartilha esse armazenamento entre todos os sites em `samuelbnunes.github.io`. Não publique nesse endereço páginas com scripts de terceiros.
- Vazou? Apague o token no GitHub (Developer settings) e gere outro.
- O repositório e a página são **públicos** (o `noindex` só evita aparecer em buscas). **Nunca grave nome ou telefone de comprador** (LGPD).

## Editar o JSON à mão
Números sempre como texto de 2 dígitos (`"07"`). Depois, clique em **Recarregar** no site.

## Testar localmente
```bash
python -m http.server 8080
```
Abra <http://localhost:8080>.

## Regerar as imagens
```bash
python -m pip install pillow
python tools/recortar.py
```

# Marca Acolira — exportação baseada no código-fonte

## Arquivos

- `acolira-logo.svg` — logo vetorial completa com folha, texto e ponto decorativo.
- `acolira-logo.png` — PNG transparente, rasterizado em alta resolução do HTML/CSS original.
- `acolira-simbolo.svg` — folha original como SVG vetorial.
- `acolira-simbolo.png` — folha original como PNG transparente.

## Fontes e fidelidade

O frontend não importa nem incorpora fonte dedicada para a marca. Ele usa `ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`, peso **650**, tamanho **29px**, tracking **−1,5px**. A bolinha usa tamanho **25px**. A separação entre ícone, palavra e ponto é **8px**.

O SVG contém texto vetorial **editável**, sem conversão em curvas. A forma da palavra pode variar entre plataformas, porque a família `system-ui` muda conforme o sistema operacional. No Windows, normalmente ela é Segoe UI; o PNG incluído foi rasterizado no Chromium/Linux e pode apresentar diferença tipográfica sutil em relação à tela do Windows. Para uma versão absolutamente idêntica e independente do sistema operacional, é necessário converter em contornos a fonte correta do Windows após abrir o SVG nessa plataforma. Não substituí a fonte por uma alternativa.

## Referências originais

- `apps/web/src/components/shell.tsx` (links da marca na barra e sidebar)
- `apps/web/src/components/auth.tsx` (marca em telas de autenticação)
- `apps/web/src/app/globals.css`, regras `.brand`, `.brand svg` e `.brand span`
- `lucide-react@1.49.0`, `dist/esm/icons/leaf.mjs` (caminhos exatos extraídos dos artefatos de build fornecidos).

## Cores originais

- Verde: `#365D4C`
- Ponto: `#D7A16C`

Os arquivos podem ser colocados na pasta `assets/brand` na raiz do repositório, sem alterar componentes do frontend. Nenhuma fonte é incluída.

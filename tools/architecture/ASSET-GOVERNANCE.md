# Governança de assets

## Implementação de 14/11/2026

O [manifesto versionado](../../assets/manifest.json) é a lista operacional das 45 fontes gerenciadas e de 27 derivados binariamente equivalentes. O inventário histórico abaixo continua válido como referência; não é uma autorização de exclusão. Não houve conversão, alteração de conteúdo clínico ou troca de URL pública.

Seis ilustrações equivalentes têm fonte em `assets/therapeutic-tools/`, com nomes kebab-case. Web e Mobile mantêm os arquivos nos caminhos públicos e de `require` existentes. Planejamento de ação e ritual de relaxamento preservam fontes diferentes por plataforma; não são sincronizados entre si. A marca permanece em `assets/brand`. Imagens de emails mantêm a fonte na API quando exclusivas: a allowlist e os CIDs não mudaram. Recursos nativos continuam sob seu gerador existente, sem regeneração nesta execução.

```sh
# Somente leitura: verifica hashes das fontes e de cada derivado gerenciado.
node tools/assets/sync-assets.mjs --check
# Escrita explícita, somente após revisão da fonte e atualização do hash no manifesto.
node tools/assets/sync-assets.mjs --write
```

SVGs institucionais têm hash de bytes de checkout e hash LF separado, para distinguir portabilidade Git de duplicação binária. A verificação nunca normaliza PNGs nem usa equivalência textual para afirmar igualdade binária.

O comando falha diante de fonte alterada sem revisão, derivado divergente ou travessia de diretório. A pré-validação rejeita symlinks/junctions em arquivos e pais, mesmo internos, e arquivos com hardlinks (nlink > 1). Também verifica identidade física (dev/ino) para impedir aliases entre fontes e derivados antes de qualquer escrita. Não remove arquivos e não procura mídia de pacientes. Copiar derivados continua necessário para os builds independentes; centralização da autoria não significa eliminar cópias de deploy. Não há novo pacote compartilhado.

| Família | Fonte operacional | Derivados / compatibilidade |
|---|---|---|
| Marca | `assets/brand` | Web/Mobile/email conforme manifesto, sem renomear consumidores |
| Seis ilustrações comuns | `assets/therapeutic-tools` | Web `public/tool-illustrations` e Mobile `assets/tool-illustrations` |
| Duas ilustrações divergentes | Fontes existentes em cada aplicação | Aprovação visual necessária antes de unificar |
| Emails exclusivos | Diretório existente de email-assets na API | Cópias Web preservadas; allowlist CID inalterada |
| Onboarding e etapas Mobile | Assets existentes do Mobile | Específicos da plataforma; não movidos |
| Ícones nativos | Símbolo institucional + gerador Mobile existente | Densidades/Android preservados; gerador não executado |
| Previews e possíveis residuais | Localização histórica | Sem promoção à produção ou exclusão automática |

Para alterar uma fonte: revisar consumidor, compatibilidade pública, peso e variante; atualizar os bytes/hash no manifesto; sincronizar apenas derivados declarados; executar a verificação e os testes dos consumidores. Para excluir, continuam obrigatórios os critérios de compatibilidade da seção final. O manifesto não declara sem uso os arquivos que não administra.

APROVADO: fonte canônica por recurso, derivados identificáveis e compartilhamento controlado. Não mover, converter ou excluir arquivos como efeito colateral da documentação. O inventário detalhado das auditorias anteriores é referência histórica, não lista automática de exclusão.

O futuro `apps/admin` é outro consumidor, ainda não criado. Reutilizar fontes institucionais existentes e registrar seus derivados de publicação, favicon e URLs. Não importar arquivos por caminhos internos de `apps/web`; cópias necessárias ao deploy devem ter fonte e processo identificados, sem novo pacote automático. Assets exclusivos podem acompanhar features do Admin; URLs estáveis podem ficar em seu `public/`.

## Fontes e consumidores

| Família | Fonte/consumo verificado | Política |
|---|---|---|
| Marca | [assets/brand](../../assets/brand/README.md) | Preservar fonte institucional e variantes aprovadas |
| Ícones Mobile | [generate-app-icons.cjs](../../apps/mobile/scripts/generate-app-icons.cjs) | Símbolo oficial gera derivados app-icon e Android |
| Emoções | [faces.json](../../packages/emotion-faces/faces.json) + [fixed.ts](../../packages/design-tokens/src/fixed.ts) | Geometria e cores canônicas; renderizadores próprios |
| Ferramentas Web | [toolIllustration.ts](../../apps/web/src/features/patient/tools/model/toolIllustration.ts) | URLs atuais em `public/tool-illustrations` preservadas |
| Ferramentas Mobile | `apps/mobile/assets/tool-illustrations` | Bundles e etapas usam referências próprias |
| Emails | [inline-assets.ts](../../apps/api/src/infrastructure/email/inline-assets.ts) | Allowlist/CID e diretório da API acompanham deploy |
| Onboarding | `apps/mobile/assets/onboarding` | Recursos específicos do fluxo |
| Previews | `previews/` e capturas locais | Documentação; não promover a produção automaticamente |

FATO no inventário anterior: 144 imagens rastreadas; 20 grupos de duplicatas binárias de imagem. Logo idêntica em cinco locais, 14 recursos de email replicados no Web e seis ilustrações idênticas Web/Mobile. Planejamento e relaxamento têm variantes diferentes. Contagens são baseline, não garantia de estado futuro.

## Classificação obrigatória

Para cada recurso, registrar: proprietário, fonte, consumidor, caminho, formato, dimensões, tamanho, hash, variantes, derivados, exposição pública, gerador e política de compatibilidade.

Distinguir fonte oficial, derivado necessário, variante legítima, duplicata binária, possível semelhança visual, produção, desenvolvimento/teste, aparentemente residual e finalidade desconhecida. Arquivos podem ter mais de uma classificação: cópia binária pode ser derivado necessário de deploy.

Hash de checkout, hash de blob Git e hash de texto normalizado são coisas diferentes. SVGs tiveram diferenças somente de CRLF/LF entre worktrees. Comparações de duplicação binária devem usar bytes exatos; equivalência textual/visual deve ser identificada separadamente.

## Arquitetura recomendada

- Manter `assets/brand`, `design-tokens` e `emotion-faces` existentes.
- PROPOSTA: fonte única para ilustrações realmente comuns, com exportações verificáveis Web/Mobile; não há aprovação para novo pacote.
- Asset exclusivo pode acompanhar sua feature quando tecnicamente apropriado. Arquivo que exige URL estável pode permanecer em `public`.
- Manter anexos de email na API; não tornar envio dependente da disponibilidade do site.
- Preservar recursos Android por densidade, adaptive icons, splash e plugins. Não apagar por parecerem gerados.
- Fotos/logos privados e dados de pacientes não pertencem a `public`, fontes institucionais ou inventários públicos.

## Nomenclatura e otimização

Para recursos novos, usar nomes descritivos e consistentes, preferencialmente `dominio-finalidade-variante.ext`. Preservar nomes exigidos por recursos nativos. Não renomear URL pública apenas por estética.

Avaliar SVG para vetores aprovados e WebP para raster Web, sem conversão automática. A logo SVG atual contém texto dependente de fonte de sistema; mudança para contornos exige aprovação da marca. Emails podem precisar de PNG por compatibilidade. Manter dimensões explícitas, lazy loading apropriado e evitar prioridade para catálogos inteiros. Medir bytes transferidos e qualidade, não apenas tamanho original.

## Migração e exclusão segura

| Etapa | Condição | Validação/reversão |
|---|---|---|
| Catalogar | Identificar consumidor real, CSS, require, template e URL dinâmica | Não executar exclusões |
| Escolher fonte | Aprovação de variantes e proprietário | Preservar originais |
| Produzir derivados | Gerador explícito e build reproduzível | Não sobrescrever fonte aprovada |
| Migrar consumidor | Imports/URLs e recursos nativos verificados | Manter alias/cópia compatível |
| Depreciar | Avaliar emails antigos, cache e consumidores externos | Período de compatibilidade definido |
| Excluir | Ausência comprovada de consumidores e aceite | Reversão por Git/artefato anterior sem dados privados |

Ausência de import estático não prova desuso. Recursos públicos podem estar em emails já enviados; previews podem conter dados sensíveis. Não inspecionar ou compartilhar capturas privadas sem autorização específica.

A extração Admin não muda automaticamente a origem de imagens, links de recuperação ou anexos de emails existentes. Validar caminhos absolutos/relativos, CSP, cache/CDN e consumidores antigos antes de migrar. Preservar URLs públicas Web durante a compatibilidade; não publicar feedback, dados administrativos privados ou mídia clínica no `public/` do novo painel.

# Decisões arquiteturais

Registro oficial de direção aprovada em 13/11/2026. Não autoriza implementação, integração de branches ou operação de infraestrutura por si só. Consulte o [plano](MIGRATION-PLAN.md) e o [registro de riscos](RISK-REGISTER.md).

Atualização sobre `ddd3bc3`: Admin independente aprovado. A decisão altera o destino arquitetural; `apps/web/src/features/admin` continua sendo a implementação atual. Documentação específica: [ADMIN-ARCHITECTURE.md](ADMIN-ARCHITECTURE.md).

## Aprovadas

| ID | Decisão | Consequência |
|---|---|---|
| D-01 | Web, Admin e Mobile seguem Feature-Based + Screens | Organização equivalente; particularidades técnicas preservadas |
| D-02 | `app/` integra o roteador de cada plataforma | Next Web e Expo Mobile permanecem; Next Admin é proposta técnica; rotas não mudam automaticamente |
| D-03 | Telas e componentes de domínio nas features | Sem segunda árvore canônica de screens na raiz |
| D-04 | `shared` não depende de features | Dependências atuais contrárias devem ser tratadas incrementalmente |
| D-05 | CSS Modules colocados junto ao TSX na Web | Global limitado progressivamente a fundamentos |
| D-06 | StyleSheet/estilos nativos colocados no Mobile | Não impor CSS Modules ao React Native |
| D-07 | UI DOM e React Native próprias | Compartilhar especificação/tokens, não componentes artificialmente |
| D-08 | Preservar design-tokens, contracts e emotion-faces | Compartilhamento controlado; novos pacotes exigem necessidade demonstrada |
| D-09 | API mantém autoridade de segurança | Preservar contratos, autenticação, autorização, vínculos, consentimentos e regras clínicas |
| D-10 | Web primeiro em `feat/web-modernization`; Mobile depois | API/Mobile continuam funcionais; refatoração Mobile em branch própria |
| D-11 | Não importar implementações entre aplicações | Recursos puros pertencem à camada compartilhada adequada |
| D-12 | Preservar sidebar curva integrada | Integrada em 0760185; evolução atual preserva base estável do usuário |
| D-13 | Home profissional é a primeira implementação visual completa | Quatro indicadores, acompanhamento, feed preservado e Quiet Clinical |
| D-14 | Monitoramento permanece trabalho separado | Não alterar contratos nem implementar regras clínicas nesta modernização |
| D-15 | Correções P1 têm trilha separada | Não mascarar dependências operacionais como parte de um redesign |
| D-16 | Documentação oficial em tools/architecture | Raiz histórica preservada; política de docs/ não alterada |
| D-17 | Monorepo-alvo com apps/web, apps/admin, apps/mobile e apps/api | Admin é uma quarta aplicação futura; Web/Mobile atendem psicólogas e pacientes |
| D-18 | Admin tem frontend, autenticação administrativa, navegação, layout e publicação próprios | Consumir autenticação administrativa da API; não duplicar usuários/banco nem compartilhar automaticamente a sessão do navegador |
| D-19 | API e PostgreSQL continuam compartilhados | Preservar autenticação, autorização, MFA, RLS e isolamento de dados; nenhum acesso direto de frontend/BFF ao banco |
| D-20 | Preservar rotas administrativas atuais até novos fluxos validados | Corte gradual e reversível; remoção exige aceite e compatibilidade, inclusive links antigos |
| D-21 | Extração Admin em etapa específica; modernização Web continua foco desta branch | Branch de extração e cronograma pendentes; nenhuma criação de app ou mudança de auth/API nesta documentação |
| D-22 | Preferência por admin.acolira.com.br | Endereço definitivo e roteamento DNS/TLS/ingress dependem de validação; não afirmar domínio publicado |

D-17 a D-22 substituem a responsabilidade permanente de administração na Web descrita no baseline histórico. D-01 e D-02 foram ampliadas; D-05 permanece obrigatória na Web e é o padrão proposto para Admin. D-10 mantém Web primeiro e Mobile posteriormente, sem fixar a posição da etapa Admin em relação ao Mobile. Sem mudança nas demais decisões ou contratos clínicos.

## Pendentes de produto

| ID | Questão | Limite até decisão |
|---|---|---|
| P-01 | Ordenação de “Para acompanhar” | Não criar prioridade clínica implícita |
| P-02 | Preencher seis pacientes e ajustar contrato que retorna cinco | Preservar contrato até coordenação; cinco respeita o teto aprovado |
| P-03 | Janela do indicador de registros | Preservar 24 horas enquanto não houver nova aprovação |
| P-04 | Nomenclatura do contador de ferramentas | Hoje representa versões distintas ativas; não mudar significado |
| P-05 | Homologação de aparência | Escopo global paciente/profissional aprovado nesta execução e implementado; aceite visual humano continua necessário |
| P-06 | Sidebar curva também no paciente | Commit observado atua em paciente/profissional; não retirar comportamento implicitamente |
| P-07 | Variantes de planejamento/relaxamento e logo SVG em contornos | Não substituir imagem nem redesenhar marca |
| P-08 | Compatibilidade de URLs de emails antigos | Não excluir por ausência de import |
| P-09 | Publicação de previews locais | Não presumir anonimização |

## Pendentes técnicas e operacionais

- Concluir a revisão da correção P1 e ampliar isolamento ao helper de integração API.
- Definir política versionada do contexto Docker e finalidade das imagens.
- Proteger geradores contra regravação de migrations históricas.
- Formalizar exports e testes do compartilhamento existente em contracts sem quebrar Mobile.
- Definir a branch Mobile na abertura da segunda fase; nenhum nome foi aprovado/criado por este documento.
- Evolução do roteamento Web e divisão do bundle dependem de evidência, medição e plano próprio.
- Nova centralização ou pacote de assets exige benefício demonstrado; não está aprovado automaticamente.
- Confirmar stack Next.js App Router/CSS Modules do Admin, nome de pacote/branch, porta local e plataforma de publicação; a direção aprovada exige aplicação independente e Feature-Based + Screens.
- Confirmar origem Admin e política final de cookies/CSRF, BFF, configuração de confiança/CORS e links gerados pela API. Nomes de cookies próprios e ausência de SSO são propostas de isolamento; não mudar contratos de sessão/JWT sem revisão específica.
- Aprovar matriz de rotas, semântica de logout global, período de coexistência, critérios de corte/rollback e data de retirada do Admin Web. Detalhes de infraestrutura e eventuais ajustes API têm autorização própria.

Alteração de decisão deve registrar motivo, impacto nos consumidores, validação, compatibilidade e aprovação. Fatos históricos não devem ser reescritos para parecer que a arquitetura-alvo já foi implementada.

## Implementação autorizada de 14/11/2026

D-23: executar a modernização estrutural de toda a Web, preservando as implementações existentes, sem extração Admin ou reorganização Mobile simultâneas. A autorização do usuário permite evoluir as alterações estáveis locais de Shell, aparência, tokens e dependências, preservando seu conteúdo. Não autoriza commits, merge ou push.

D-24: fontes compartilhadas somente quando equivalentes; seis ilustrações comuns passaram a ter autoria em assets/therapeutic-tools. Os derivados necessários a deploy continuam nos caminhos existentes. Variantes divergentes, mídia privada e recursos nativos não foram substituídos.

FATOS, métricas, exceções e gates da entrega estão em IMPLEMENTATION-STATUS.md; o manifesto de migração de estilos e a árvore são registros operacionais, não decisões novas de produto.

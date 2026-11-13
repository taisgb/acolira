# Decisões arquiteturais

Registro oficial de direção aprovada em 13/11/2026. Não autoriza implementação, integração de branches ou operação de infraestrutura por si só. Consulte o [plano](MIGRATION-PLAN.md) e o [registro de riscos](RISK-REGISTER.md).

## Aprovadas

| ID | Decisão | Consequência |
|---|---|---|
| D-01 | Web e Mobile seguem Feature-Based + Screens | Organização equivalente; particularidades técnicas preservadas |
| D-02 | `app/` integra o roteador de cada plataforma | Next e Expo permanecem; rotas não mudam automaticamente |
| D-03 | Telas e componentes de domínio nas features | Sem segunda árvore canônica de screens na raiz |
| D-04 | `shared` não depende de features | Dependências atuais contrárias devem ser tratadas incrementalmente |
| D-05 | CSS Modules colocados junto ao TSX na Web | Global limitado progressivamente a fundamentos |
| D-06 | StyleSheet/estilos nativos colocados no Mobile | Não impor CSS Modules ao React Native |
| D-07 | UI DOM e React Native próprias | Compartilhar especificação/tokens, não componentes artificialmente |
| D-08 | Preservar design-tokens, contracts e emotion-faces | Compartilhamento controlado; novos pacotes exigem necessidade demonstrada |
| D-09 | API mantém autoridade de segurança | Preservar contratos, autenticação, autorização, vínculos, consentimentos e regras clínicas |
| D-10 | Web primeiro em `feat/web-modernization`; Mobile depois | API/Mobile continuam funcionais; refatoração Mobile em branch própria |
| D-11 | Não importar implementações entre aplicações | Recursos puros pertencem à camada compartilhada adequada |
| D-12 | Integrar futuramente a sidebar curva | Preservar funcionalidades; não confundir commit e alterações locais |
| D-13 | Home profissional é a primeira implementação visual completa | Quatro indicadores, acompanhamento, feed preservado e Quiet Clinical |
| D-14 | Monitoramento permanece trabalho separado | Não alterar contratos nem implementar regras clínicas nesta modernização |
| D-15 | Correções P1 têm trilha separada | Não mascarar dependências operacionais como parte de um redesign |
| D-16 | Documentação oficial em tools/architecture | Raiz histórica preservada; política de docs/ não alterada |

## Pendentes de produto

| ID | Questão | Limite até decisão |
|---|---|---|
| P-01 | Ordenação de “Para acompanhar” | Não criar prioridade clínica implícita |
| P-02 | Preencher seis pacientes e ajustar contrato que retorna cinco | Preservar contrato até coordenação; cinco respeita o teto aprovado |
| P-03 | Janela do indicador de registros | Preservar 24 horas enquanto não houver nova aprovação |
| P-04 | Nomenclatura do contador de ferramentas | Hoje representa versões distintas ativas; não mudar significado |
| P-05 | Escopo de dark mode | Preservar onde aplicável; ampliação depende de definição e homologação |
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

Alteração de decisão deve registrar motivo, impacto nos consumidores, validação, compatibilidade e aprovação. Fatos históricos não devem ser reescritos para parecer que a arquitetura-alvo já foi implementada.

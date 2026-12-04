# Home profissional: "Para acompanhar" e divergências de planos

Status: aceita (2026-12-04). Substitui a leitura "BASIC retorna foco vazio" apenas para os critérios abaixo.

## Decisões
- **Sem IA.** Regras determinísticas no backend (`apps/api/src/modules/care/attention-rules.ts`), linguagem descritiva e não clínica.
- **Alta intensidade = 5 de 5 ("Muito forte")**, janela de 7 dias. A escala oficial segue 1–5.
- **Critérios** (consolidados em um item por paciente, no máximo 6 pacientes distintos):
  1. sem registro há 7+ dias, separando "nunca registrou" (vínculo com 7+ dias) de "interrompeu";
  2. mesma emoção em 3+ dias distintos nos últimos 14 dias (todas as emoções, não só desagradáveis);
  3. registro(s) de intensidade 5 nos últimos 7 dias.
- Só pacientes com vínculo ACTIVE, `app.can_access_patient` e registros após `history_access_from`. Nunca lê notas, texto, contexto ou áudio.
- Endpoint: `GET /api/v1/psychologist/attention` (qualquer plano com acesso ativo).
- D1 ("Para falar na próxima sessão") inalterada: a Home não expõe conteúdo de notas.

## Divergências registradas (antes de mexer em permissões)
1. O modo BASIC (Trial/Essencial) de `/psychologist/home-focus` retorna vazio; a spec pede frequência, alta intensidade e seleção simples em todos os planos. O novo endpoint `/attention` não depende do modo, então a permissão existente de `home-focus` **não foi alterada**.
2. Não existe entitlement de monitoramento (janelas/limites personalizados, combinação de critérios). Planejado: derivar de `ADVANCED_ANALYTICS` (Profissional, Avançado, Beta, Convidado), sem nova feature em `plan_features`.
3. Beta e Convidado herdam o Avançado (`ADVANCED_REPORTS`), coerente com a spec.
4. Profissional já tem PDF e análise avançada por paciente; "relatórios" não é exclusivo do Avançado (só `ADVANCED_REPORTS`).

## Pendências
- Configuração individual de monitoramento na ficha do paciente (tabela por paciente, emoções selecionadas, limites) ainda não existe: hoje os limiares são os padrões acima.
- Mobile: composição própria da Home (indicadores, variação 14×14 em pontos percentuais, "Mudanças no período", notificações).
- `EmotionalTrend` saiu da Home web; a ficha já tem a evolução descritiva (aba Relatórios). Realocação adicional a avaliar.

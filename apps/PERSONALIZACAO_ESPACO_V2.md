# Espaço Personalizado — integração UI v2

Esta versão amplia o recurso de Espaço Personalizado para funcionar como uma camada de identidade na experiência do paciente, sem transformar o Acolira em white label.

## Mobile do paciente

A identidade do espaço agora é aplicada em:

- Hoje / check-in;
- navegação inferior;
- novo registro emocional;
- edição de registro;
- Histórico;
- Para próxima sessão;
- Ferramentas terapêuticas;
- execução de ferramentas;
- Perfil;
- relacionamentos / vínculo com profissional.

O nome do espaço, profissional, logo/foto, mensagem de boas-vindas e cor de destaque são consumidos de uma única fonte (`ProfessionalSpaceProvider`). Se a configuração não estiver disponível, o app volta para a identidade padrão do Acolira.

## UI recente preservada

Foram consolidadas sobre a base do Espaço Personalizado as revisões recentes de:

- Histórico mobile;
- Sessão mobile;
- feature gating de áudio para itens da próxima sessão.

## Web do paciente

A identidade também aparece no shell e na home do paciente. O desktop/mobile browser herda a cor de destaque por variável de tema e mantém a assinatura visual do Acolira.

## Limites de produto

O recurso continua sendo Espaço Personalizado, não white label:

- Acolira continua identificado;
- sem CSS arbitrário;
- sem fontes externas por cliente;
- sem domínio totalmente próprio nesta versão;
- paleta controlada para consistência e acessibilidade.

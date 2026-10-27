
/**
 * Mock minimo de React Native para testes web.
 *
 * Evita carregar o runtime nativo e seu codigo Flow.
 * Nao deve ser usado no aplicativo de producao.
 */

export const Platform = {
  OS: "android" as const,

  select<T>(options: {
    android?: T;
    ios?: T;
    web?: T;
    default?: T;
  }): T | undefined {
    return options.android ?? options.default;
  },
};

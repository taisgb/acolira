
/**
 * Mock do Expo Constants para testes unitários.
 *
 * Não inicializa expo-modules-core.
 * Não contém dados de autenticação ou credenciais.
 * Exclusivo do ambiente de testes.
 */

const Constants = {
  expoConfig: {
    name: "Acolira",
    slug: "acolira",
    scheme: "acolira",
    extra: {},
  },

  manifest: null,
  manifest2: null,
};

export default Constants;

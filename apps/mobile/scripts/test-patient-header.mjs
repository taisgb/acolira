import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function render(state, variant = "editorial", width = 390) {
  const file = new URL("../src/features/professional-space/components/PatientEditorialSpaceHeader.tsx", import.meta.url);
  const jsx = (type, props) => ({ type, ...props });
  const modules = {
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-native": { Image: "Image", View: "View", Text: "Text", Platform: { select: x => x.android }, StyleSheet: { create: x => x, hairlineWidth: 1 }, useWindowDimensions: () => ({ width }) },
    "@/features/professional-space/components/ProfessionalSpaceBrand": { ProfessionalSpaceMark: "Mark" },
    "@/features/professional-space/components/PremiumPatientHomeHeader": { PremiumPatientHomeHeader: "Hero" },
    "@/providers/professional-space-provider": { useProfessionalSpace: () => ({ palette: { strong: "purple" }, ...state }) },
    "@/theme/tokens": { colors: {} },
  };
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  const context = { exports: {}, require: name => {
    if (name.endsWith(".png")) { assert.ok(existsSync(new URL(name, file))); return name; }
    assert.ok(name in modules, name); return modules[name];
  } };
  vm.runInNewContext(code, context);
  return context.exports.PatientEditorialSpaceHeader({ variant });
}
const space = { professionalName: "Profissional autorizada", spaceName: "Consultório" };
for (const width of [320, 390, 768]) {
  test(`standard identity reuses full Home asset at ${width}px without duplicate brand`, () => {
    const result = JSON.stringify(render({ status: "empty", space: null }, "editorial", width));
    assert.match(result, /assets\/patient\/home\/acolira-logo.png/);
    assert.doesNotMatch(result, /SEU ESPAÇO COM|por Acolira/);
  });
}
for (const status of ["loading", "error"]) {
  test(`${status} does not flash default or stale professional branding`, () => {
    const result = JSON.stringify(render({ status, space }));
    assert.doesNotMatch(result, /acolira-logo|Profissional autorizada|Consultório/);
    assert.match(result, /Identidade|identidade/);
  });
}
test("authorized professional retains editorial identity and palette", () => {
  const result = JSON.stringify(render({ status: "ready", space }));
  assert.match(result, /Profissional autorizada/); assert.match(result, /purple/);
  assert.doesNotMatch(result, /acolira-logo/);
});
test("Home preserves the approved personalized hero", () => {
  assert.equal(render({ status: "ready", space }, "home").type, "Hero");
});

for (const status of ["empty", "ready", "loading", "error"]) {
  test(`onboarding shares authorized identity with other screens: ${status}`, () => {
    const state = { status, space: status === "empty" ? null : space };
    const onboarding = JSON.stringify(render(state, "onboarding"));
    if (status === "empty") {
      assert.equal((onboarding.match(/acolira-logo.png/g) ?? []).length, 1);
      assert.doesNotMatch(onboarding, /SEU ACOMPANHAMENTO|por Acolira/);
    } else if (status === "ready") {
      assert.match(onboarding, /Profissional autorizada/);
      assert.doesNotMatch(onboarding, /acolira-logo/);
    } else assert.doesNotMatch(onboarding, /Profissional autorizada|acolira-logo/);
  });
}

function renderOnboarding(stepIndex, role = "PATIENT") {
  const file = new URL("../src/features/onboarding/components/OnboardingFlow.tsx", import.meta.url);
  const jsx = (type, props) => ({ type, ...props });
  let hook = 0;
  const modules = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "react": { useEffect() {}, useRef: () => ({ current: null }), useState: initial => [hook++ === 0 ? stepIndex : initial, () => {}] },
    "react-native": { ...Object.fromEntries(["Image", "Modal", "Pressable", "ScrollView", "Text", "View"].map(name => [name, name])), Platform: { select: x => x.android }, StyleSheet: { create: x => x }, useWindowDimensions: () => ({ width: 360, height: 800 }) },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView", useSafeAreaInsets: () => ({ top: 0 }) },
    "@expo/vector-icons/Ionicons": { default: "Ionicons" },
    "@/features/professional-space/components/PatientEditorialSpaceHeader": { PatientEditorialSpaceHeader: "SharedPatientHeader" },
    "@/features/professional-space/components/SecureProfessionalLogo": { SecureProfessionalLogo: "ProfessionalLogo" },
    "@/features/emotions/components/EmotionFace": { EmotionFace: "EmotionFace" },
    "@/features/emotions/model/emotion-presentation": { emotionLook: () => ({}) },
    "@/theme/tokens": { colors: {} },
  };
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  const context = { exports: {}, require: name => {
    if (name.endsWith(".png")) return name;
    assert.ok(name in modules, name); return modules[name];
  } };
  vm.runInNewContext(code, context);
  return JSON.stringify(context.exports.OnboardingFlow({ role, stage: "intro", userName: "Nome", palette: {}, onFinishIntro() {}, onCloseGuidance() {} }));
}
test("all five patient steps use the shared header and preserve navigation", () => {
  for (let step = 0; step < 5; step++) {
    const tree = renderOnboarding(step);
    assert.equal((tree.match(/SharedPatientHeader/g) ?? []).length, 1);
    assert.match(tree, /Pular/);
    assert.match(tree, step === 4 ? /Concluir/ : /Avançar/);
    assert.doesNotMatch(tree, /SEU ACOMPANHAMENTO|Acompanhamento emocional/);
  }
  const completion = renderOnboarding(5);
  assert.match(completion, /Começar/);
  assert.doesNotMatch(completion, /SharedPatientHeader/);
});
test("professional onboarding retains its own identity", () => {
  const tree = renderOnboarding(0, "PSYCHOLOGIST");
  assert.match(tree, /ProfessionalLogo/);
  assert.doesNotMatch(tree, /SharedPatientHeader/);
});

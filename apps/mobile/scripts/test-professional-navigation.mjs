import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(resolve(mobile, rel), 'utf8');

test('professional navigation registers four standard destinations and the guarded personalization route', () => {
  const layout = read('app/(psychologist)/(tabs)/_layout.tsx');
  const screens = [...layout.matchAll(/<Tabs\.Screen\s+name="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(screens.slice(0,5), ['index', 'patients', 'tools', 'personalization', 'profile']);
  for (const legacy of ['follow-up', 'session', 'invitations']) {
    assert.match(layout, new RegExp(`name="${legacy}" options=\\{\\{ href: null \\}\\}`));
  }
  assert.equal(screens.length, 8);
});

test('each destination and compatibility route is present', () => {
  const roots = ['(tabs)/follow-up.tsx', '(tabs)/library.tsx','(tabs)/space.tsx',
    'account/profile.tsx','invitations/manage.tsx','session/prepare.tsx','patients/[id]/goals.tsx'];
  for (const f of roots) {
    assert.ok(existsSync(resolve(mobile, 'app/(psychologist)',f)), f);
  }
  for (const oldRoute of ['tools']) {
    assert.match(read(`app/(psychologist)/(tabs)/${oldRoute}.tsx`), /Redirect/);
  }
});

test('duplicate legacy routes redirect to their active equivalents', () => {
  const expected = {
    '(tabs)/follow-up.tsx': '/(psychologist)/(tabs)',
    '(tabs)/tools.tsx': '/(psychologist)/(tabs)/library',
    '(tabs)/space.tsx': '/(psychologist)/(tabs)/personalization',
    'invitations/manage.tsx': '/(psychologist)/(tabs)/invitations',
    'account/profile.tsx': '/(psychologist)/(tabs)/profile',
    'account/settings.tsx': '/(psychologist)/(tabs)/profile',
    'account/notifications.tsx': '/(psychologist)/notifications',
    'account/professional-address.tsx': '/(psychologist)/(tabs)/personalization',
  };
  for (const [file, href] of Object.entries(expected)) {
    assert.ok(read(`app/(psychologist)/${file}`).includes(`<Redirect href="${href}" />`), file);
  }
  const prepare = read('app/(psychologist)/patients/[id]/prepare.tsx');
  assert.match(prepare, /<Redirect/);
  assert.match(prepare, /patients\/\[id\]\/session-items/);
  assert.doesNotMatch(read('app/(psychologist)/patients/[id]/session-items.tsx'), /Redirect/);
});

test('orphan legacy routes only redirect to current destinations', () => {
  assert.match(read('app/(psychologist)/(tabs)/session.tsx'), /<Redirect href="\/\(psychologist\)\/\(tabs\)" \/>/);
  assert.match(read('app/(psychologist)/session/prepare.tsx'), /<Redirect href="\/\(psychologist\)\/\(tabs\)\/patients" \/>/);
  assert.equal(existsSync(resolve(mobile, 'src/features/professional/care/screens/ProfessionalCareScreen.tsx')), false);
  assert.equal(existsSync(resolve(mobile, 'src/features/professional/session-notes/screens/ProfessionalSessionsScreen.tsx')), false);
  for (const removed of ['follow-up/screens/ProfessionalFollowUpScreen', 'space/screens/ProfessionalSpaceHubScreen',
    'components/ProfessionalActionCard', 'components/ProfessionalMetricCard', 'goals/screens/ProfessionalPatientGoalsScreen']) {
    assert.equal(existsSync(resolve(mobile, `src/features/professional/${removed}.tsx`)), false, removed);
  }
  assert.equal(existsSync(resolve(mobile, 'src/features/patient/session-notes/components/Session.tsx')), false);
});

test('patient routes and patient navigation remain separate', () => {
  const patientTabs = read('app/(patient)/(tabs)/_layout.tsx');
  assert.doesNotMatch(patientTabs, /ProfessionalFollowUpScreen|ProfessionalSpaceHubScreen/);
  const professionalLayout = read('app/(psychologist)/_layout.tsx');
  assert.match(professionalLayout, /user\.role !== "PSYCHOLOGIST"/);
});

test('goals are reachable independently from activities', () => {
  const overview = read('src/features/professional/patients/screens/PatientDetailScreen.tsx');
  const goals = read('app/(psychologist)/patients/[id]/goals.tsx');
  assert.ok(overview.includes('pathname: `/patients/[id]/${segment}`'), 'Patient destinations retain the scoped patient id');
  assert.ok(overview.includes('segment: "goals"'), 'Goal navigation remains independently reachable');
  assert.match(goals, /<CareGoals patientId=\{id\}/);
  assert.doesNotMatch(goals, /PatientActivities/);
});

function renderProfessionalBar(canPersonalize, current = 'invitations', ready = true) {
  const source = read('app/(psychologist)/(tabs)/_layout.tsx').replace('function ProfessionalTabBar(', 'export function ProfessionalTabBar(');
  const jsx = (type, props) => ({ type, ...props });
  const navigated = [];
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'expo-router': { Tabs: { Screen: 'Screen' } },
    '@expo/vector-icons/Ionicons': { default: 'Ionicons' },
    'react-native': { Pressable: 'Pressable', Text: 'Text', View: 'View', StyleSheet: { create: value => value }, useWindowDimensions: () => ({ width: 390, fontScale: 1 }) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 16 }) },
    '@/lib/haptics': { hapticSelection: async () => {} }, '@/theme/tokens': { colors: {} },
    '@/features/professional-space/model/use-professional-visual-theme': { useProfessionalVisualTheme: () => ({ ready, canPersonalize, strong: '#70566D', soft: '#F0EAF0' }) },
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, require: name => { assert.ok(name in modules, name); return modules[name]; } });
  const routes = ['index', 'patients', 'tools', 'personalization', 'profile', 'follow-up', 'session', 'invitations', 'library'].map(name => ({ name, key: name }));
  const tree = exports.ProfessionalTabBar({ state: { routes, index: routes.findIndex(route => route.name === current) }, navigation: { emit: () => ({ defaultPrevented: false }), navigate: name => navigated.push(name) } });
  return { tabs: tree.children ?? [], navigated };
}

test('standard accounts have four tabs and no Acompanhar or personalization entry', () => {
  const { tabs } = renderProfessionalBar(false);
  assert.deepEqual(Array.from(tabs, tab => tab.accessibilityLabel), ['Hoje', 'Pacientes', 'Biblioteca', 'Configurações']);
});
test('Advanced-equivalent permission adds Personalizar separately from Configurações', () => {
  const { tabs, navigated } = renderProfessionalBar(true, 'personalization');
  assert.deepEqual(Array.from(tabs, tab => tab.accessibilityLabel), ['Hoje', 'Pacientes', 'Biblioteca', 'Personalizar', 'Configurações']);
  assert.equal(tabs.find(tab => tab.accessibilityLabel === 'Personalizar').accessibilityState.selected, true);
  tabs.find(tab => tab.accessibilityLabel === 'Configurações').onPress();
  assert.deepEqual(navigated, ['profile']);
});
test('navigation waits for verified permissions without showing unauthorized tabs', () => {
  assert.equal(renderProfessionalBar(true, 'index', false).tabs.length, 0);
});
test('Convites retains the tab bar and returns to Pacientes in both plan configurations', () => {
  for (const permission of [false, true]) {
    const { tabs, navigated } = renderProfessionalBar(permission);
    const patients = tabs.find(tab => tab.accessibilityLabel === 'Pacientes');
    assert.equal(patients.accessibilityState.selected, true);
    patients.onPress(); assert.deepEqual(navigated, ['patients']);
  }
  assert.match(read('app/(psychologist)/(tabs)/invitations.tsx'), /ProfessionalInvitationsScreen/);
  assert.match(read('app/(psychologist)/invitations/manage.tsx'), /Redirect href="\/\(psychologist\)\/\(tabs\)\/invitations"/);
});
test('Biblioteca retains selection through its compatibility route', () => {
  const { tabs } = renderProfessionalBar(false, 'library');
  assert.equal(tabs.find(tab => tab.accessibilityLabel === 'Biblioteca').accessibilityState.selected, true);
});
test('removed follow-up route redirects to Hoje and settings no longer contain space customization', () => {
  assert.match(read('app/(psychologist)/(tabs)/follow-up.tsx'), /Redirect href="\/\(psychologist\)\/\(tabs\)"/);
  assert.match(read('app/(psychologist)/(tabs)/profile.tsx'), /ProfessionalProfileScreen/);
  assert.doesNotMatch(read('src/features/professional/profile/screens/ProfessionalProfileScreen.tsx'), /account\/professional-address/);
});

test('patient follow-up is split into an overview and four dedicated sub-screens', () => {
  const overview = read('src/features/professional/patients/screens/PatientDetailScreen.tsx');
  for (const segment of ['prepare', 'analytics', 'goals', 'tools']) {
    assert.ok(overview.includes(`segment: "${segment}"`) || overview.includes(`go("${segment}")`), segment);
    assert.ok(existsSync(resolve(mobile, `app/(psychologist)/patients/[id]/${segment}.tsx`)), `${segment} route`);
  }
  // The overview is short: no charts, record feed, goal lists or shared-note content.
  for (const forbidden of ['/analytics/', 'emotional-records', '/session-items', '/goals`', 'EmotionFace', 'warningSoft']) {
    assert.ok(!overview.includes(forbidden), `overview must not include ${forbidden}`);
  }
  assert.match(overview, /sharedNotesCount/);
  assert.match(overview, /Gerenciar vínculo/);
  assert.match(overview, /Alert\.alert\("Encerrar vínculo\?"/);
  assert.match(read('app/(psychologist)/patients/[id]/prepare.tsx'), /<Redirect[\s\S]*session-items/);
  assert.match(read('app/(psychologist)/patients/[id]/session-items.tsx'), /PatientSessionItemsScreen/);
  assert.doesNotMatch(read('src/features/professional/analytics/components/AnalyticsDetails.tsx'), /Preparar sessão/);
});

test('patient sub-screens use the authorized professional palette without color flash', () => {
  for (const file of [
    'src/features/professional/patients/screens/PatientDetailScreen.tsx',
    'src/features/professional/session-notes/screens/PatientSessionItemsScreen.tsx',
    'src/features/professional/analytics/screens/PatientAnalyticsScreen.tsx',
    'app/(psychologist)/patients/[id]/goals.tsx',
    'src/features/professional/tools/screens/PatientToolsScreen.tsx',
  ]) {
    const source = read(file);
    assert.match(source, /useProfessionalVisualTheme\(\)/, file);
    assert.match(source, /if \(!theme\.ready\) return <ThemePending ?\/>/, file);
  }
});

test('shared audio and photos use authenticated endpoints and no clinical content goes into routes', () => {
  const prepare = read('src/features/professional/session-notes/screens/PatientSessionItemsScreen.tsx');
  assert.match(prepare, /apiAudioBytes\(`\/psychologist\/patients\/\$\{id\}\/session-items\/\$\{item\.id\}\/audio`\)/);
  assert.doesNotMatch(prepare, /audio-url/);
  const overview = read('src/features/professional/patients/screens/PatientDetailScreen.tsx');
  assert.match(overview, /path=\{`\/psychologist\/patients\/\$\{patient\.id\}\/photo`\}/);
  const tools = read('src/features/professional/tools/screens/PatientToolsScreen.tsx');
  assert.match(tools, /featureAccess\(ents, "THERAPEUTIC_LIBRARY"\)/);
  assert.match(tools, /BILLING_ROUTE/);
  assert.doesNotMatch(tools, /\.catch\(\(\) => \{\}\)/);
  assert.match(tools, /params: \{ id, toolVersionId: tool\.toolVersionId \}/);
});

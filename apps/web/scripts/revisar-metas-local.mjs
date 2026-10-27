/**
 * Acolira — revisão visual local, somente leitura, sem credenciais no código.
 * Rodar com o aplicativo web já iniciado: node scripts/revisar-metas-local.mjs
 * Realize o login manualmente. O script não coleta tokens, respostas ou textos.
 * Capturas ficam EXCLUSIVAMENTE no computador local em test-results/metas-visual/.
 * ATENÇÃO: capturas podem conter dados clínicos; não enviar sem anonimização.
 */
import { chromium } from '@playwright/test';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { mkdir, writeFile, chmod } from 'node:fs/promises';
import path from 'node:path';

const TARGET = process.env.ACOLIRA_LOCAL_URL ?? 'http://localhost:5173/app/ferramentas';
const targetUrl = new URL(TARGET);
if (!['localhost', '127.0.0.1'].includes(targetUrl.hostname)) {
  throw new Error('Use apenas localhost ou 127.0.0.1 para a revisão local.');
}
if (!input.isTTY) {
  throw new Error('Este diagnóstico exige um terminal interativo para login manual.');
}

const destination = path.resolve('test-results', 'metas-visual');
await mkdir(destination, { recursive: true, mode: 0o700 });
// Impede que capturas de informações sensíveis sejam adicionadas ao Git sem querer.
try {
  await writeFile(path.join(destination, '.gitignore'), '*\n!.gitignore\n', { flag: 'wx' });
} catch (error) {
  if (error?.code !== 'EEXIST') throw error;
}
const readline = createInterface({ input, output });
let browser;
try {
  browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'pt-BR',
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(TARGET, { waitUntil: 'domcontentloaded' });
  const rows = [];
  for (const stage of [
    { key: 'paciente', message: 'Entre como PACIENTE e abra Ferramentas > Metas.' },
    { key: 'psicologa', message: 'Entre como PSICÓLOGA e abra as metas de um paciente.' },
  ]) {
    console.log(`\n${stage.message}`);
    console.log('Abra também a tela de criação/edição quando quiser conferir esse fluxo em uma segunda execução.');
    await readline.question('Quando a tela estiver pronta, pressione ENTER aqui no terminal: ');

    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(200);
      const result = await page.evaluate(() => {
        const root = document.documentElement;
        const visible = (selector) => Array.from(document.querySelectorAll(selector)).filter(el => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && box.height > 0;
        }).length;
        const circles = Array.from(document.querySelectorAll('.goal-checkin-progress .goal-week-mark'))
          .map(el => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return rect.width > 0 && rect.height > 0 &&
              Math.abs(rect.width - rect.height) <= 2 &&
              parseFloat(style.borderTopLeftRadius) >= rect.width * 0.44;
          });
        return {
          pageOverflowPx: Math.max(0, root.scrollWidth - root.clientWidth),
          cards: visible('section.analysis-insight:has(> .goal-list-heading),.care-goal-item'),
          checkins: visible('.goal-checkin'),
          editors: visible('.goal-editor'),
          calendars: visible('.goal-checkin-progress'),
          circlesChecked: circles.length,
          malformedCircles: circles.filter(ok => !ok).length,
          historyExpanded: document.querySelectorAll('section.analysis-insight:has(> .goal-list-heading)>details[open]').length,
        };
      });
      const name = `${stage.key}-${width}.png`;
      const file = path.join(destination, name);
      await page.screenshot({ path: file, fullPage: false, animations: 'disabled' });
      try { await chmod(file, 0o600); } catch { /* Windows controla permissões pelo ACL. */ }
      rows.push({ stage: stage.key, width, file: name, ...result });
      console.log(`${width}px — overflow: ${result.pageOverflowPx}px; cartões: ${result.cards}; calendários: ${result.calendars}; círculos inválidos: ${result.malformedCircles}`);
    }
  }
  const report = path.join(destination, 'diagnostico-visual.json');
  await writeFile(report, JSON.stringify(rows, null, 2), { mode: 0o600 });
  console.log(`\nRevisão encerrada. Imagens e diagnóstico em: ${destination}`);
  console.log('As capturas podem conter informações sensíveis. Anonimize antes de compartilhar.');
} finally {
  readline.close();
  await browser?.close();
}

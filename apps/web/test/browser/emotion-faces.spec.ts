import {test,expect} from '@playwright/test';
import catalog from '../../../api/catalog/emotions-v0.46.json' with {type:'json'};
import library from '../../../api/catalog/psychoeducation-v3.pt-BR.json' with {type:'json'};
const widths=[320,360,390,430,768,1024,1440];
for(const width of widths)test(`emotion faces responsive ${width}`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 await page.route('**/api/backend/**',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.endsWith('/me'))return r.fulfill({json:{id:'0199ac11-1000-7000-8000-000000000001',role:'PATIENT',displayName:'Paciente de teste',email:'patient@example.test',emailVerified:true}});
  if(path.endsWith('/emotions'))return r.fulfill({json:catalog});
  if(path.endsWith('/emotions/psychoeducation'))return r.fulfill({json:{enabled:true,version:library.version,entries:library.entries}});
  if(path.endsWith('professional-space'))return r.fulfill({json:null});
  return r.fulfill({json:[]});
 });
 await page.goto('/app/registro');
 const choices=page.locator('.emotion-choice');await expect(choices).toHaveCount(12);
 await expect(page.getByText('Entenda essa emoção')).toHaveCount(0);
 await page.getByRole('button',{name:'Alegria',exact:true}).click();
 await expect(page.getByRole('button',{name:'Continuar',exact:true})).toBeEnabled();
 const preview=page.locator('.emotion-preview');
 await expect(preview).toBeVisible();
 if(width<390)expect(await page.locator('.emotion-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(2);
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:/Entender melhor/}).click();
 await expect(page.getByRole('dialog',{name:'Alegria'})).toBeVisible();
 await expect(page.getByText('Por exemplo',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Fechar explicação'}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'Tranquilidade',exact:true}).click();
 await expect(preview).toContainText('Tranquilidade');
 await expect(page.locator('.emotion-face.is-selected')).toHaveCount(1);
 for(const part of ['brows','eyes','mouth']) {
   await expect(page.locator(`.is-selected .face-${part} .face-active`)).toHaveCount(1);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 for(const choice of await choices.all()){const box=await choice.boundingBox();expect(box!.height).toBeGreaterThanOrEqual(44);}
 expect(await page.locator('.is-selected .face-active').first().evaluate(e=>getComputedStyle(e).animationDuration)).toBe('2s');
 expect(await page.locator('.emotion-face:not(.is-selected) .face-eyes').first().evaluate(e=>getComputedStyle(e).animationName)).toBe('none');
 await page.emulateMedia({reducedMotion:'reduce'});
 expect(await page.locator('.is-selected .face-eyes').evaluate(e=>getComputedStyle(e).animationName)).toBe('none');
 await page.evaluate(()=>{(document.activeElement as HTMLElement)?.blur();window.scrollTo(0,0);});
 await page.screenshot({path:`test-results/emotion-faces-${width}.png`,fullPage:true});
 await page.getByRole('button',{name:/Entender melhor/}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await expect(page.locator(".emotion-flow-actions")).toHaveCSS("position","static");
 await expect(preview).toBeVisible();
 await page.setViewportSize({width,height:Math.max(1000,await page.evaluate(()=>document.documentElement.scrollHeight))});
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:`test-results/emotion-faces-expanded-${width}.png`,fullPage:true,animations:"disabled"});
 await page.setViewportSize({width,height:1000});
 await page.getByRole('button',{name:'Fechar explicação'}).click();
 await page.addStyleTag({content:'html{font-size:200%!important}'});
 await page.getByRole('button',{name:/Entender melhor/}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await page.getByRole('button',{name:'Fechar explicação'}).click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await expect(page.locator('.emotion-flow-progress')).toContainText('Etapa 2 de 5');
 await expect(page.getByRole('button',{name:'Continuar',exact:true})).toBeDisabled();
});
test('explanations failure does not prevent required subemotion flow',async({page})=>{
 await page.route('**/api/backend/**',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.endsWith('/me'))return r.fulfill({json:{id:catalog[0]!.id,role:'PATIENT',displayName:'Teste',email:'test@example.test',emailVerified:true}});
  if(path.endsWith('/emotions'))return r.fulfill({json:catalog});
  if(path.endsWith('/emotions/psychoeducation'))return r.fulfill({status:503,json:{code:'UNAVAILABLE'}});
  return r.fulfill({json:null});
 });
 await page.goto('/app/registro');await page.getByRole('button',{name:'Alegria',exact:true}).click();
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await expect(page.getByRole('button',{name:'Continuar',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Gratidão',exact:true}).click();
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await expect(page.locator('.emotion-flow-progress')).toContainText('Etapa 3 de 5');
});




for (const width of [390,1440]) test(`affection and relief flat flow ${width}`, async ({page}) => {
 await page.setViewportSize({width,height:1000});
 await page.route('**/api/backend/**', route => {
  const pathname=new URL(route.request().url()).pathname;
  if(pathname.endsWith('/me')) return route.fulfill({json:{id:catalog[0]!.id,role:'PATIENT',displayName:'Paciente de teste',email:'test@example.test',emailVerified:true}});
  if(pathname.endsWith('/emotions')) return route.fulfill({json:catalog});
  if(pathname.endsWith('/emotions/psychoeducation')) return route.fulfill({json:{enabled:true,version:library.version,entries:library.entries}});
  return route.fulfill({json:null});
 });
 await page.goto('/app/registro');
 await expect(page.locator('.emotion-choice')).toHaveCount(12);
 await expect(page.locator('.emotion-choice').filter({hasText:'Alívio'})).toHaveCount(0);
 await page.getByRole('button',{name:'Afeto',exact:true}).focus();
 await page.keyboard.press('Enter');
 await expect(page.locator('.emotion-preview')).toContainText('Afeto');
 await page.screenshot({path:`test-results/affection-${width}.png`,fullPage:true,animations:'disabled'});
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 for(const name of ['Amor','Paixão','Carinho','Ternura','Admiração']) await expect(page.getByRole('button',{name,exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Paixão',exact:true}).click();
 await expect(page.locator('.emotion-preview')).toContainText('atração');
 await page.screenshot({path:`test-results/passion-${width}.png`,fullPage:true,animations:'disabled'});
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await expect(page.locator('.emotion-flow-progress')).toContainText('Etapa 3 de 5');
 await page.goto('/app/registro');
 await page.getByRole('button',{name:'Tranquilidade',exact:true}).click();
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await expect(page.locator('.emotion-flow-progress')).toContainText('Etapa 2 de 5');
 for(const name of ['Calma','Serenidade','Equilíbrio','Relaxamento','Quietude','Segurança','Alívio','Descompressão','Conforto']) await expect(page.getByRole('button',{name,exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Alívio',exact:true}).click();
 await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await expect(page.locator('.emotion-flow-progress')).toContainText('Etapa 3 de 5');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

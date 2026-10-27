import {test,expect} from '@playwright/test';
import {GOAL_VISUALS} from '../../src/lib/goal-visuals';
const id='0199ac11-1000-7000-8000-000000000099';
for(const width of [320,390,768,1440])test('neutral goal icons '+width,async({page})=>{
 await page.setViewportSize({width,height:1000});
 const saved: Record<string,unknown>[]=[];
 await page.route('**/api/backend/**',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.endsWith('/me'))return r.fulfill({json:{id,role:'PSYCHOLOGIST',displayName:'Profissional teste',email:'test@example.test',emailVerified:true}});
  if(path.endsWith('/psychologist/patients'))return r.fulfill({json:[{id,displayName:'Paciente teste',relationshipId:id}]});
  if(path.includes('/relationships/'))return r.fulfill({json:{id,status:'ACTIVE',startedAt:'2026-01-01'}});
  if(path.endsWith('/goals') && r.request().method()==='POST'){saved.push(r.request().postDataJSON());return r.fulfill({status:201,json:{id}});}
  if(path.includes('/analytics/'))return r.fulfill({status:503,json:{code:'UNAVAILABLE'}});
  if(path.endsWith('professional-space'))return r.fulfill({json:null});
  return r.fulfill({json:[]});
 });
 await page.goto('/app/pacientes/'+id);
 await page.getByRole('tab',{name:'Metas',exact:true}).click();
 for(const item of GOAL_VISUALS){
  await page.getByRole('button',{name:'Nova meta',exact:true}).click();
  const group=page.getByRole('group',{name:'Ícone da meta',exact:true});
  await expect(group.getByRole('button')).toHaveCount(7);
  expect(await group.innerText()).toBe('Ícone da meta');
  const button=group.getByRole('button',{name:item.label,exact:true});
  await expect(button).not.toHaveAttribute('title');
  await button.focus();await page.keyboard.press('Space');
  await expect(button).toHaveAttribute('aria-pressed','true');
  const box=await button.boundingBox();expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(await group.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.getByLabel('Título da meta').fill('Meta teste');await page.getByLabel(/^Objetivo/).fill('Objetivo teste');
  await page.getByRole('button',{name:'Próximo',exact:true}).click();
  await page.getByRole('button',{name:'Próximo',exact:true}).click();
  await page.getByRole('button',{name:'Propor meta',exact:true}).click();
  await expect(page.getByRole('button',{name:'Nova meta',exact:true})).toBeVisible();
  expect(saved.at(-1)?.visual).toBe(item.id);
 }
});

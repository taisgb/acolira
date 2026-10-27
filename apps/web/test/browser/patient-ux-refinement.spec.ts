import {test,expect,type Page} from "@playwright/test";
const id="0199ac11-1000-7000-8000-000000000001";
const space={spaceName:"Espaço de escuta",professionalName:"Marina Silva",accentTheme:"PLUM",logoAvailable:true,slug:"marina",hostname:"marina.localhost",enabled:true,active:true,publicBio:"Atendimento com cuidado.",welcomeMessage:"Um espaço para acompanhar como você tem se sentido entre nossas sessões. ".repeat(3),guidance:"Registre no seu ritmo os momentos que gostaria de retomar em nossa conversa. ".repeat(5),registration:"CRP 03/12345",showCrp:true,showBio:true,siteUrl:null,schedulingUrl:null,whatsappUrl:null,instagramUrl:null};
async function fixture(page:Page,professional=false){
 await page.route("**/api/backend/**",route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith("/logo"))return route.fulfill({contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aT0kAAAAASUVORK5CYII=","base64")});
  if(path.endsWith("/me"))return route.fulfill({json:{id,role:professional?"PSYCHOLOGIST":"PATIENT",displayName:professional?"Marina Silva":"Paciente",email:"test@example.test",emailVerified:true}});
  if(path.endsWith("professional-space"))return route.fulfill({json:space});
  if(path.endsWith("/emotions"))return route.fulfill({json:[{id,code:"JOY",name:"Alegria",variants:[]}]});
  if(path.endsWith("/emotional-records"))return route.fulfill({json:[{id,emotionId:id,emotionVariantId:null,intensity:3,occurredAt:"2026-10-13T12:00:00Z",context:"Uma boa conversa",contextTags:[],contextAnalysisAllowed:false}]});
  if(path.endsWith("/relationships"))return route.fulfill({json:[{id,status:"ACTIVE",startedAt:"2026-10-01T12:00:00Z",historyAccessFrom:"0001-01-01T00:00:00Z"}]});
  return route.fulfill({json:[]});
 });
}
for(const width of [390,1440]){
 test(`patient settings and history actions at ${width}`,async({page})=>{
  await page.setViewportSize({width,height:1000});await fixture(page);await page.goto("/app/conta");
  await page.getByRole("button",{name:/Meu acompanhamento/}).click();
  await expect(page.getByText("Todo o histórico anterior está compartilhado.")).toBeVisible();
  await expect(page.getByRole("link",{name:"Acompanhamento",exact:true})).toHaveCount(0);
  await page.goto("/app/historico");
  const row=page.locator(".emotional-record-main").first();
  await expect(row.getByLabel("Ações do registro")).toBeVisible();
  await row.getByLabel("Ações do registro").click();await row.getByRole("button",{name:"Editar",exact:true}).click();
  await expect(page.getByRole("button",{name:/Cancelar/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
 test(`context categories at ${width}`,async({page})=>{
  await page.setViewportSize({width,height:1000});await fixture(page);await page.goto("/app/registro");
  await page.getByRole("button",{name:"Alegria",exact:true}).click();
  await page.getByRole("button",{name:/Continuar/}).click();
  await page.getByRole("button",{name:/Continuar/}).click();
  for(const name of ["Trabalho","Relacionamentos","Família","Saúde"]) await page.getByRole("checkbox",{name,exact:true}).check();
  await expect(page.getByRole("checkbox",{name:"Sono",exact:true})).toBeDisabled();
  await expect(page.getByRole("checkbox",{name:/Compartilhar categorias/})).toHaveCount(0);
  await expect(page.locator(".context-categories")).toContainText("Selecione de 1 a 4 categorias");
  await expect(page.locator(".context-category-chip").first()).toHaveCSS("flex-direction","row");
  await expect(page.locator(".context-consent")).toHaveCount(0);
  await page.screenshot({path:`test-results/context-${width}.png`,fullPage:true});
 });
 test(`preview contains logo and long text at ${width}`,async({page})=>{
  await page.setViewportSize({width,height:1000});await fixture(page,true);await page.goto("/app/espaco");
  const preview=page.getByLabel("Resultado da personalização");
  await expect(preview.locator(".professional-public-brand")).toHaveCSS("color","rgb(112, 86, 109)");
  const card=await preview.locator(".professional-public-card").boundingBox();
  const logo=await preview.locator(".professional-public-logo").boundingBox();
  expect(logo!.y-card!.y).toBeGreaterThanOrEqual(20);
  await page.getByRole("button",{name:"Espaço do paciente",exact:true}).click();
  const content=preview.locator(".patient-professional-content");await expect(content).toContainText(space.guidance);
  expect(await preview.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  const frame=await preview.boundingBox(),box=await content.boundingBox();
  expect(box!.x+box!.width).toBeLessThanOrEqual(frame!.x+frame!.width-15);
  await page.screenshot({path:`test-results/preview-long-${width}.png`,fullPage:true});
 });
}

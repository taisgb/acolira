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
  const menu = page.locator(".record-entry-menu").first();
  const trigger = menu.locator("summary");

  await expect(trigger).toBeVisible();
  await trigger.click();

  await expect(menu).toHaveAttribute("open", "");

  await menu.getByRole("button", {
    name: "Editar",
    exact: true,
  }).click();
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

test(`patient Home shows linked space and long text at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });

  // A identidade profissional é exibida na Home do paciente.
  await fixture(page);
  await page.goto("/app");

  const banner = page.locator(".patient-identity-featured");

  await expect(banner).toBeVisible();

  // Identidade do profissional e nome do espaço.
  await expect(
    banner.getByRole("heading", {
      name: space.professionalName,
      exact: true,
    })
  ).toBeVisible();

  await expect(banner).toContainText(space.spaceName);

  // Logotipo personalizado.
  const logo = banner.locator(".patient-professional-mark .space-image");

  await expect(logo).toBeVisible();
  await expect(logo).toHaveCSS("background-image", /url\(/);

  // Mensagens longas devem permanecer acessíveis.
  await expect(banner).toContainText(space.welcomeMessage);
  await expect(banner).toContainText(space.guidance);

  // Informações públicas não substituem a orientação do paciente.
  await expect(banner).not.toContainText(space.publicBio);

  // Responsividade: sem rolagem horizontal.
  const dimensions = await page.evaluate(() => ({
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));

  expect(dimensions.documentWidth).toBeLessThanOrEqual(
    dimensions.viewportWidth + 1
  );

  await page.screenshot({
    path: `test-results/patient-space-${width}.png`,
    fullPage: true,
  });
});

}

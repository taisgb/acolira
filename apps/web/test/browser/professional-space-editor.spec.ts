import { test, expect, type Page } from "@playwright/test";
const initial = {spaceName:"Espaço Marina",welcomeMessage:"Boas-vindas ao seu acompanhamento.",accentTheme:"SAGE",logoAvailable:false,slug:"marina",hostname:"marina.acolira.com.br",enabled:true,active:true,publicBio:"Atendimento e escuta com cuidado.",guidance:"Orientação apenas para pacientes.",registration:"CRP 03/12345",showCrp:true,showBio:true,siteUrl:null,schedulingUrl:null,whatsappUrl:null,instagramUrl:null};
async function fixture(page:Page, options:{enabled?:boolean;failSlug?:boolean}={}) {
 let saved={...initial,enabled:options.enabled ?? true};
 await page.route("**/api/backend/**", async route => {
  const request=route.request(), path=new URL(request.url()).pathname.replace("/api/backend", "");
  if(path === "/me") return route.fulfill({json:{id:"0199ac11-1000-7000-8000-000000000001",role:"PSYCHOLOGIST",displayName:"Marina Silva",email:"marina@example.test",emailVerified:true}});
  if(path === "/me/professional-space") { if(request.method()==="PUT") saved={...saved,...request.postDataJSON()}; return route.fulfill({json:saved}); }
  if(path === "/me/professional-space/logo") { saved={...saved,logoAvailable:request.method()!=="DELETE"}; return route.fulfill({json:saved}); }
  if(path === "/me/professional-slug") return options.failSlug ? route.fulfill({status:409,json:{code:"SLUG_UNAVAILABLE"}}) : route.fulfill({json:{slug:request.postDataJSON().slug}});
  if(path.includes("slug-availability")) return route.fulfill({json:{available:true}});
  return route.fulfill({json:[]});
 });
 await page.goto("/app/espaco");
 await expect(page.getByLabel("Nome do espaço",{exact:true})).toHaveValue(initial.spaceName);
}
for(const width of [360,390,768,1024,1280,1440]) test(`editor shows unsaved state and has no horizontal scroll at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000}); await fixture(page);
 await expect(page.getByRole("status").filter({hasText:"Configurações salvas"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Salvar alterações",exact:true})).toBeDisabled();
 await page.getByLabel("Nome do espaço",{exact:true}).fill("Espaço de escuta");
 await expect(page.getByText("Alterações não salvas",{exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Salvar alterações",exact:true})).toBeEnabled();
 for(const section of [/^Identidade/,/^Aparência/,/^Mensagens/,/^Presença digital/]){
  await section_(page,section);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
 }
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:`test-results/space-${width}.png`,fullPage:true});
});
async function section_(page:Page,name:RegExp){await page.getByRole("navigation",{name:"Seções da personalização"}).getByRole("button",{name}).click();}
test("logo upload preserves unsaved text and saving survives reload",async({page})=>{
 await fixture(page); await page.getByLabel("Nome do espaço",{exact:true}).fill("Nome em edição");
 await section_(page,/^Aparência/);
 await page.locator('input[type="file"]').setInputFiles({name:"logo.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aT0kAAAAASUVORK5CYII=","base64")});
 await expect(page.getByText("Imagem do espaço atualizada.",{exact:true})).toBeVisible();
 await section_(page,/^Identidade/);
 await expect(page.getByLabel("Nome do espaço",{exact:true})).toHaveValue("Nome em edição");
 await page.getByRole("button",{name:"Salvar alterações",exact:true}).click();
 await expect(page.getByText("Espaço profissional atualizado.",{exact:true})).toBeVisible();
 await page.reload(); await expect(page.getByLabel("Nome do espaço",{exact:true})).toHaveValue("Nome em edição");
});
test("invalid URL is reported beside field without saving",async({page})=>{
 await fixture(page);await section_(page,/^Presença digital/);await page.getByLabel("Site",{exact:true}).fill("javascript:alert(1)");
 await page.getByRole("button",{name:"Salvar alterações",exact:true}).click();
 await expect(page.getByLabel("Site",{exact:true})).toHaveAttribute("aria-invalid","true");
 await expect(page.getByText("Informe um endereço completo começando com https://.")).toBeVisible();
});
test("partial save retains failed slug and explains outcome",async({page})=>{
 await fixture(page,{failSlug:true});await section_(page,/^Presença digital/);await page.getByLabel("Seu endereço",{exact:true}).fill("novo-endereco");
 await page.getByRole("button",{name:"Salvar alterações",exact:true}).click();
 await expect(page.locator(".notice.error")).toContainText("A identidade foi salva, mas o endereço não foi atualizado");
 await expect(page.getByLabel("Seu endereço",{exact:true})).toHaveValue("novo-endereco");
 await expect(page.getByText("Alterações não salvas",{exact:true})).toBeVisible();
});
test("disabled capability cannot edit",async({page})=>{
 await fixture(page,{enabled:false});await expect(page.getByLabel("Nome do espaço",{exact:true})).toBeDisabled();
 await expect(page.getByRole("button",{name:"Salvar alterações",exact:true})).toBeDisabled();
});
test("unsaved navigation can be canceled",async({page})=>{
 await fixture(page);await page.getByLabel("Nome do espaço",{exact:true}).fill("Rascunho local");
 page.once("dialog",dialog=>dialog.dismiss());
 await page.getByRole("link",{name:"Pacientes",exact:true}).first().click();
 await expect(page).toHaveURL(/app\/espaco/);
 await expect(page.getByLabel("Nome do espaço",{exact:true})).toHaveValue("Rascunho local");
});

for (const width of [360,390,768,1024,1280,1440]) {
 test(`public page at ${width}px keeps patient guidance private`, async ({page}) => {
  await page.setViewportSize({width,height:1000});
  await page.route("**/api/session", route => route.fulfill({status:401,json:{code:"UNAUTHORIZED"}}));
  await page.route("**/api/backend/**", route => {
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith("/public/professional-spaces/marina")) return route.fulfill({json:{...initial,professionalName:"Marina Silva",guidance:undefined,siteUrl:"https://example.test"}});
   return route.fulfill({status:401,json:{code:"UNAUTHORIZED"}});
  });
  const base=new URL(process.env.PLAYWRIGHT_BASE_URL || "http://localhost:5173");
  base.hostname="marina.localhost";
  await page.goto(base.href);
  await expect(page.getByRole("heading",{name:initial.spaceName,exact:true})).toBeVisible();
  await expect(page.getByText(initial.publicBio,{exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:"Site",exact:true})).toHaveAttribute("rel","noopener noreferrer");
  await expect(page.locator("body")).not.toContainText(initial.guidance);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
  await page.screenshot({path:`test-results/space-public-${width}.png`,fullPage:true});
 });
 test(`patient identity at ${width}px uses linked space`, async ({page}) => {
  await page.setViewportSize({width,height:1000});
  await page.route("**/api/backend/**", route => {
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith("/me")) return route.fulfill({json:{id:"0199ac11-1000-7000-8000-000000000002",role:"PATIENT",displayName:"Paciente",email:"patient@example.test",emailVerified:true}});
   if(path.endsWith("/patient/professional-space")) return route.fulfill({json:{...initial,professionalName:"Marina Silva"}});
   return route.fulfill({json:[]});
  });
  await page.goto("/app");
  await expect(page.getByText(initial.guidance,{exact:true})).toBeVisible();
  await expect(page.locator("body")).not.toContainText(initial.publicBio);
  // Keep the overflow assertion: identify the element responsible instead of hiding it via CSS.
  const layout = await page.evaluate(() => ({
    viewport: innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    offendingElements: Array.from(document.querySelectorAll<HTMLElement>("body *"))
      .map((element) => ({ element, rect: element.getBoundingClientRect() }))
      .filter(({rect}) => rect.width > 0 && rect.right > innerWidth + 1)
      .slice(0, 15)
      .map(({element,rect}) => ({
        element: element.tagName.toLowerCase(),
        className: typeof element.className === "string" ? element.className.slice(0, 140) : "",
        right: Math.round(rect.right),
        width: Math.round(rect.width),
      })),
  }));
  expect(layout.documentWidth, JSON.stringify(layout, null, 2)).toBeLessThanOrEqual(layout.viewport + 1);
  await page.screenshot({path:`test-results/space-patient-${width}.png`,fullPage:true});
 });
}

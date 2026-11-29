import {test,expect,type Page} from "@playwright/test";
import {readFileSync} from "node:fs";
const id="0199ac11-1000-7000-8000-000000000001";
const catalog=JSON.parse(readFileSync(new URL("../../../api/catalog/library-v03.json",import.meta.url),"utf8"));
async function fixture(page:Page,options:{code?:string;status?:string;fail?:boolean;delay?:boolean}={}){
 const definition=options.code?catalog.find((x:{code:string})=>x.code===options.code):{code:"TEST",name:"Reflexão",version:"1",estimatedDuration:"1 min",category:"THERAPEUTIC",rules:{phases:["MAIN"]},steps:[{id,key:"01",title:"Sua reflexão",order:0,condition:null,config:{answer:{kind:"text",min:0,max:500}}}]};
 const data={id,definition,patientId:id,status:options.status||"IN_PROGRESS",phase:options.code==="TCC-002"?"REVIEW":"MAIN",revision:1,configuration:{},answers:options.code==="TCC-002"?[{stepId:definition.steps.find((x:{key:string})=>x.key==="10").id,key:"10",value:"ainda-nao"},{stepId:definition.steps.find((x:{key:string})=>x.key==="11A").id,key:"11A",value:"Motivo anterior"}]:[],sourceEmotionalRecordId:null,sourceContext:null,artifactContent:null,lastSavedAt:new Date().toISOString()};
 const calls:Record<string,unknown>[]=[];
 let release:(()=>void)|undefined;
 await page.route("**/api/backend/**",async route=>{
  const path=new URL(route.request().url()).pathname.replace("/api/backend","");
  if(path==="/me")return route.fulfill({json:{id,role:"PATIENT",displayName:"Pessoa",email:"test@example.test",emailVerified:true}});
  if(path==="/patient/professional-space")return route.fulfill({json:null});
  if(path===`/tool-sessions/${id}`&&route.request().method()==="PATCH"){
   const body=route.request().postDataJSON();calls.push(body);
   if(options.delay)await new Promise<void>(r=>{release=r;});
   if(options.fail)return route.fulfill({status:503,json:{code:"API_UNAVAILABLE"}});
   for(const a of body.answers){const step=definition.steps.find((x:{id:string})=>x.id===a.stepId);data.answers=data.answers.filter((x:{stepId:string})=>x.stepId!==a.stepId);if(a.value!==null)data.answers.push({stepId:a.stepId,key:step.key,value:a.value});}
   data.revision++;return route.fulfill({json:data});
  }
  if(path===`/tool-sessions/${id}/feedback`){calls.push(route.request().postDataJSON());return route.fulfill({status:204});}
  if(path===`/tool-sessions/${id}`)return route.fulfill({json:data});
  return route.fulfill({json:[]});
 });
 await page.goto(`/app/ferramentas/sessoes/${id}`);
 return {calls,definition,release:()=>release?.()};
}
for(const fail of [false,true])test(`edits during slow save remain visible; failure=${fail}`,async({page})=>{
 const f=await fixture(page,{delay:true,fail});
 await page.locator("textarea").fill("Primeira versão");await page.getByRole("button",{name:"Salvar progresso"}).click();
 await expect.poll(()=>f.calls.length).toBe(1);await page.locator("textarea").fill("Versão digitada durante o envio");f.release();
 await expect(page.getByRole("button",{name:"Salvar progresso"})).toBeEnabled();
 await expect(page.locator("textarea")).toHaveValue("Versão digitada durante o envio");
 await expect(page.getByText(/Alterações ainda não salvas/)).toBeVisible();
});
test("TCC-002 removes 11A after choosing sim and keeps one step visible", async ({ page }) => {
  const f = await fixture(page, { code: "TCC-002" });
  const target = f.definition.steps.find((x: { key: string }) => x.key === "10");

  await expect(
    page.getByRole("heading", { name: target.title, exact: true })
  ).toBeVisible();

  const option = page
    .getByRole("group", { name: "Selecione uma opção" })
    .getByRole("button", { name: "sim", exact: true });

  await option.click();
  await expect(option).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Salvar progresso" }).click();

  await expect.poll(() => f.calls.length).toBe(1);

  expect(f.calls[0].answers).toContainEqual({
    stepId: f.definition.steps.find((x: { key: string }) => x.key === "11A").id,
    value: null,
  });

  await expect(page.locator("textarea")).toHaveCount(0);
});
test("self-guided feedback has no text field and sends null", async ({ page }) => {
  const f = await fixture(page, {
    code: "SG-001",
    status: "COMPLETED",
  });

  // Abrir o modal de feedback.
  await page
    .locator(".tool-feedback-entry")
    .getByRole("button", { name: "Enviar feedback" })
    .click();

  const dialog = page.getByRole("dialog");

  await expect(dialog).toBeVisible();

  // Ferramentas autoguiadas não permitem comentário textual.
  await expect(
    dialog.locator('textarea[name="comment"]')
  ).toHaveCount(0);

  // Selecionar a avaliação.
  const rating = dialog.getByRole("button", {
    name: "Fácil de realizar",
  });

  await rating.click();
  await expect(rating).toHaveAttribute("aria-pressed", "true");

  // Enviar feedback.
  await dialog
    .getByRole("button", { name: "Enviar feedback" })
    .click();

  await expect.poll(() => f.calls.length).toBe(1);

  // Preservar a regra de ausência de comentário.
  expect(f.calls[0].comment).toBeNull();
});
test("CSP is enforced and restrictive",async({request})=>{const response=await request.get("/entrar");expect(response.headers()["content-security-policy-report-only"]).toBeUndefined();const csp=response.headers()["content-security-policy"];expect(csp).toContain("object-src 'none'");expect(csp).toContain("frame-ancestors 'none'");expect(csp).not.toContain("script-src *");expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);});

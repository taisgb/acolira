import {test,expect} from "@playwright/test";
for(const rejected of [false,true]) test(`invitation uses email-only contract (${rejected ? "validation failure" : "success"})`,async({page})=>{
 const sent: unknown[]=[];
 await page.route("**/api/backend/**",route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith("/me"))return route.fulfill({json:{id:"0199ac11-1000-7000-8000-000000000001",role:"PSYCHOLOGIST",displayName:"Profissional",email:"professional@example.test",emailVerified:true}});
  if(path.endsWith("/invitations") && route.request().method()==="POST"){
   const body=route.request().postDataJSON();sent.push(body);
   if(rejected || Object.keys(body).some(key=>key!=="email"))return route.fulfill({status:400,json:{code:"VALIDATION_ERROR"}});
   return route.fulfill({status:201,json:{id:"0199ac11-1000-7000-8000-000000000002"}});
  }
  return route.fulfill({json:[]});
 });
 await page.goto("/app/convites");
 await expect(page.getByLabel("Nome do paciente",{exact:false})).toHaveCount(0);
 await page.getByLabel("E-mail do paciente",{exact:false}).fill("patient@example.test");
 await page.getByRole("button",{name:"Enviar convite",exact:true}).click();
 if(rejected){
  await expect(page.getByText("Não foi possível validar o convite. Confira se o e-mail foi preenchido corretamente.")).toBeVisible();
  await expect(page.getByLabel("E-mail do paciente",{exact:false})).toHaveValue("patient@example.test");
 }else{
  await expect(page.getByText("Convite criado e encaminhado para envio por e-mail.")).toBeVisible();
  await expect(page.getByLabel("E-mail do paciente",{exact:false})).toHaveValue("");
 }
 expect(sent).toEqual([{email:"patient@example.test"}]);
});

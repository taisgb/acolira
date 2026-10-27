import {test,expect} from "@playwright/test";
for (const code of ["INVALID_VERIFICATION_TOKEN", "VALIDATION_ERROR", "SUCCESS"]) test(`email confirmation handles ${code}`,async({page})=>{
 let confirms=0,requests=0;
 const token="a".repeat(43);
 await page.route("**/api/backend/**",route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith("/me"))return route.fulfill({json:{id:"0199ac11-1000-7000-8000-000000000001",role:"PATIENT",displayName:"Paciente",email:"patient@example.test",emailVerified:false}});
  if(path.endsWith("/email-verification/confirm")){
   confirms++;expect(route.request().postDataJSON()).toEqual({token});
   return code==="SUCCESS"?route.fulfill({status:204}):route.fulfill({status:400,json:{code}});
  }
  if(path.endsWith("/email-verification/request")){requests++;return route.fulfill({status:202,json:{status:"accepted"}});}
  return route.fulfill({json:[]});
 });
 await page.goto(`/verify-email#token=${token}`);
 const confirm=page.getByRole("button",{name:"Confirmar meu e-mail",exact:true});
 await expect(confirm).toBeEnabled();await confirm.click();
 if(code==="SUCCESS"){
  await expect(page.getByText("E-mail confirmado com sucesso.")).toBeVisible();
  await expect(page.getByRole("button",{name:"Solicitar novo link"})).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe("");
 }else{
  await expect(page.locator(".link-action-card").getByRole("alert")).toContainText("não corresponde à conta conectada");
  await expect(confirm).toBeDisabled();
  await page.getByRole("button",{name:"Solicitar novo link"}).click();
  await expect(page.getByText(/Solicitação recebida. Se o e-mail/)).toBeVisible();
  expect(requests).toBe(1);expect(new URL(page.url()).hash).toBe("");
 }
 expect(confirms).toBe(1);
});

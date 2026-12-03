import {test,expect} from "@playwright/test";
const token="a".repeat(43);
const mockMe=async(page:import("@playwright/test").Page,handler:(path:string,route:import("@playwright/test").Route)=>Promise<boolean>|boolean)=>{
 await page.route("**/api/backend/**",async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith("/me"))return route.fulfill({status:401,json:{code:"AUTHENTICATION_REQUIRED"}});
  if(await handler(path,route))return;
  return route.fulfill({json:[]});
 });
 await page.route("**/api/session",route=>route.fulfill({status:401,json:{code:"AUTHENTICATION_REQUIRED"}}));
};
test("login screen links to the account recovery request page",async({page})=>{
 await mockMe(page,()=>false);
 await page.goto("/entrar");
 await page.getByRole("button",{name:"Ajuda"}).click();
 await page.getByRole("link",{name:/Encerrou sua conta/}).click();
 await expect(page).toHaveURL(/\/recuperar-conta$/);
 await expect(page.getByRole("heading",{name:"Recupere sua conta encerrada"})).toBeVisible();
});
test("request shows the same neutral message for any address and never reveals eligibility",async({page})=>{
 const bodies:unknown[]=[];
 await mockMe(page,(path,route)=>{
  if(path.endsWith("/account-recovery/request")){bodies.push(route.request().postDataJSON());route.fulfill({status:202,json:{status:"accepted"}});return true;}
  return false;
 });
 await page.goto("/recuperar-conta");
 await page.getByLabel("E-mail").fill("qualquer@example.com");
 await page.getByRole("button",{name:"Enviar link"}).click();
 await expect(page.getByRole("status")).toContainText("Se houver uma conta encerrada que ainda possa ser recuperada");
 expect(bodies).toEqual([{email:"qualquer@example.com"}]);
});
test("request reports rate limiting and lack of network without a neutral success",async({page})=>{
 let mode:"limit"|"offline"="limit";
 await mockMe(page,(path,route)=>{
  if(path.endsWith("/account-recovery/request")){if(mode==="limit")route.fulfill({status:429,json:{code:"RATE_LIMITED"}});else route.abort("failed");return true;}
  return false;
 });
 await page.goto("/recuperar-conta");
 await page.getByLabel("E-mail").fill("a@example.com");
 await page.getByRole("button",{name:"Enviar link"}).click();
 await expect(page.getByRole("alert").filter({hasText:"Muitas tentativas"})).toBeVisible();
 mode="offline";
 await page.getByRole("button",{name:"Enviar link"}).click();
 await expect(page.getByRole("alert").filter({hasText:"Sem conexão"})).toBeVisible();
});
test("confirmation with the current password reads the fragment, posts only the token and password and clears the address",async({page})=>{
 const posts:unknown[]=[];
 await mockMe(page,(path,route)=>{
  if(path.endsWith("/account-recovery/confirm")){posts.push(route.request().postDataJSON());route.fulfill({status:204});return true;}
  return false;
 });
 await page.goto(`/recuperar-conta#token=${token}`);
 await expect(page.getByRole("heading",{name:"Confirme a recuperação"})).toBeVisible();
 expect(await page.evaluate(()=>JSON.stringify([localStorage.length,sessionStorage.length]))).toBe("[0,0]");
 await page.getByLabel("Senha atual",{exact:true}).fill("minha-senha-atual");
 await page.getByRole("button",{name:"Recuperar minha conta"}).click();
 await expect(page.getByRole("status")).toContainText("Conta reativada");
 await expect(page.getByRole("link",{name:"Ir para o login"})).toHaveAttribute("href","/entrar");
 expect(posts).toEqual([{token,currentPassword:"minha-senha-atual"}]);
 expect(new URL(page.url()).hash).toBe("");
 expect(await page.evaluate(()=>JSON.stringify([localStorage.length,sessionStorage.length]))).toBe("[0,0]");
});
test("confirmation with a new password validates locally and posts only newPassword",async({page})=>{
 const posts:unknown[]=[];
 await mockMe(page,(path,route)=>{
  if(path.endsWith("/account-recovery/confirm")){posts.push(route.request().postDataJSON());route.fulfill({status:204});return true;}
  return false;
 });
 await page.goto(`/recuperar-conta#token=${token}`);
 await page.getByRole("radio",{name:"Definir uma nova senha"}).check();
 await page.getByLabel("Nova senha",{exact:true}).fill("curta-demai");
 await page.getByLabel("Confirme a nova senha").fill("curta-demai");
 await page.getByRole("button",{name:"Recuperar minha conta"}).click();
 expect(posts).toHaveLength(0);
 await page.getByLabel("Nova senha",{exact:true}).fill("uma-senha-nova-valida");
 await page.getByLabel("Confirme a nova senha").fill("outra-senha-diferente");
 await page.getByRole("button",{name:"Recuperar minha conta"}).click();
 await expect(page.getByRole("alert").filter({hasText:"As senhas não coincidem"})).toBeVisible();
 expect(posts).toHaveLength(0);
 await page.getByLabel("Confirme a nova senha").fill("uma-senha-nova-valida");
 await page.getByRole("button",{name:"Recuperar minha conta"}).click();
 await expect(page.getByRole("status")).toContainText("Conta reativada");
 expect(posts).toEqual([{token,newPassword:"uma-senha-nova-valida"}]);
});
for(const [name,status,code,text] of [["invalid or expired link",400,"INVALID_ACCOUNT_RECOVERY","Não foi possível recuperar a conta"],["attempt limit",429,"RATE_LIMITED","Muitas tentativas"],["unavailable",503,"API_UNAVAILABLE","não está disponível agora"]] as const)
test(`confirmation handles ${name}`,async({page})=>{
 await mockMe(page,(path,route)=>{if(path.endsWith("/account-recovery/confirm")){route.fulfill({status,json:{code}});return true;}return false;});
 await page.goto(`/recuperar-conta#token=${token}`);
 await page.getByLabel("Senha atual",{exact:true}).fill("senha");
 await page.getByRole("button",{name:"Recuperar minha conta"}).click();
 await expect(page.getByRole("alert").filter({hasText:text})).toBeVisible();
 await expect(page.getByRole("link",{name:"Solicitar um novo link"})).toBeVisible();
 expect(new URL(page.url()).hash).toBe(`#token=${token}`);
});
test("confirmation handles a lost connection and a malformed link",async({page})=>{
 await mockMe(page,(path,route)=>{if(path.endsWith("/account-recovery/confirm")){route.abort("failed");return true;}return false;});
 await page.goto(`/recuperar-conta#token=${token}`);
 await page.getByLabel("Senha atual",{exact:true}).fill("senha");
 await page.getByRole("button",{name:"Recuperar minha conta"}).click();
 await expect(page.getByRole("alert").filter({hasText:"Sem conexão"})).toBeVisible();
 await page.goto("/recuperar-conta#token=curto");
 await page.reload();
 await expect(page.getByRole("heading",{name:"Link inválido"})).toBeVisible();
 await page.getByRole("link",{name:"Solicitar novo link"}).click();
 await expect(page.getByRole("heading",{name:"Recupere sua conta encerrada"})).toBeVisible();
 expect(new URL(page.url()).hash).toBe("");
});

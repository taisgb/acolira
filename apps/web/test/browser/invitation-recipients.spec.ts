import {test,expect} from "@playwright/test";
for (const width of [390, 1440]) test(`recipient actions and server filters at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 const patientId="0199ac11-1000-7000-8000-000000000002";
 let status="PENDING",id="0199ac11-1000-7000-8000-000000000001";
 const queries:URLSearchParams[]=[];
 await page.route("**/api/backend/**",route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.pathname.endsWith("/me"))return route.fulfill({json:{id,role:"PSYCHOLOGIST",displayName:"Profissional",email:"professional@example.test",emailVerified:true}});
  if(url.pathname.endsWith("/invitations") && request.method()==="GET"){
   queries.push(url.searchParams);
   return route.fulfill({json:[{id,email:"patient@example.test",status,patientId:status==="ACCEPTED"?patientId:null,createdAt:"2026-10-01T10:00:00Z",updatedAt:"2026-10-14T10:00:00Z",expiresAt:"2026-10-21T10:00:00Z"}]});
  }
  if(request.method()==="DELETE"){status="CANCELED";return route.fulfill({status:204});}
  if(url.pathname.endsWith("/invitations") && request.method()==="POST"){status="PENDING";id=patientId;return route.fulfill({status:201,json:{id}});}
  return route.fulfill({json:[]});
 });
 await page.goto("/app/convites");
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 const rows=page.locator(".professional-invites-row");await expect(rows).toHaveCount(1);
 await page.getByRole("button",{name:"Cancelar",exact:true}).click();
 await page.getByRole("button",{name:"Cancelar convite",exact:true}).click();
 await expect(rows).toContainText("Cancelado");
 await page.getByRole("button",{name:"Novo convite",exact:true}).click();
 await page.getByRole("button",{name:"Enviar convite",exact:true}).click();
 await expect(rows).toHaveCount(1);await expect(rows).toContainText("Aguardando aceite");
 await page.getByRole("textbox",{name:"Buscar convite por e-mail",exact:true}).fill(" PATIENT ");
 await page.getByLabel(/Filtrar status/).selectOption("PENDING");
 await page.getByLabel(/Ordenação/).selectOption("OLDEST");
 await expect.poll(()=>queries.at(-1)?.get("sort")).toBe("OLDEST");
 expect(queries.at(-1)?.get("search")).toBe("patient");expect(queries.at(-1)?.get("status")).toBe("PENDING");expect(queries.at(-1)?.get("offset")).toBe("0");
 status="ACCEPTED";await page.getByRole("button",{name:"Atualizar",exact:true}).click();
 await expect(page.getByRole("link",{name:"Ver paciente",exact:false})).toHaveAttribute("href",`/app/pacientes/${patientId}`);
 await expect(page.getByRole("button",{name:"Novo convite",exact:true})).toHaveCount(0);
});

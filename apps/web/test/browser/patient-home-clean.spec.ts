import {test,expect} from "@playwright/test";
for(const width of [390,1024,1440])for(const state of ["empty","error","ready"]){
 test(`clean patient home ${width} ${state}`,async({page})=>{
  await page.setViewportSize({width,height:1000});
  await page.route("**/api/backend/**",route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith("/me"))return route.fulfill({json:{id:"0199ac11-1000-7000-8000-000000000001",role:"PATIENT",displayName:"Paciente Teste",email:"patient@example.test",emailVerified:true}});
   if(path.endsWith("professional-space"))return route.fulfill({json:{professionalName:"Marina Silva",spaceName:"Espaço de escuta",accentTheme:"PLUM",logoAvailable:false,welcomeMessage:"Um espaço para acompanhar suas emoções.",guidance:"Registre no seu ritmo.",active:true,enabled:true}});
   if(path.endsWith("/care-goals"))return state==="error"?route.fulfill({status:404,json:{code:"RESOURCE_NOT_FOUND"}}):route.fulfill({json:state==="ready"?[{id:"0199ac11-1000-7000-8000-000000000002",title:"Meta combinada",measurement:"Tempo percebido",unit:"minutos",status:"ACTIVE",baseline:0,target:10,version:1,observations:[{id:"obs",value:5,createdAt:"2026-10-16T12:00:00Z"}]}]:[]});
   return route.fulfill({json:[]});
  });
  await page.goto("/app");
  const home=page.locator(".patient-premium-home");
  await expect(home.getByRole("heading",{name:"Marina Silva",exact:true})).toHaveCount(1);
  await expect(home.getByRole("heading",{name:"Como você se sente agora?",exact:true})).toHaveCount(1);
  await expect(home.getByRole("heading",{name:"Seus últimos registros",exact:true})).toHaveCount(1);
  await expect(home.locator(".patient-home-quick-row")).toHaveCount(2);
  await expect(home.locator(".patient-quick-decoration")).toHaveCount(0);
  for(const pseudo of ["::before","::after"]){
   const styles=await home.locator(".patient-home-quick-row").evaluateAll((cards,p)=>cards.map(card=>({content:getComputedStyle(card,p).content,display:getComputedStyle(card,p).display})),pseudo);
   expect(styles).toEqual([{content:"none",display:"none"},{content:"none",display:"none"}]);
  }
  await expect(home.getByRole("button",{name:"Tentar novamente"})).toHaveCount(0);
  await expect(home.getByRole("heading",{name:"Metas de acompanhamento",exact:true})).toHaveCount(state==="ready"?1:0);
  if(state==="ready")await expect(home.getByText("Meta combinada",{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  if(state==="ready")await page.screenshot({path:`test-results/patient-home-clean-${width}.png`,fullPage:true});
 });
}

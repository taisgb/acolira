const bundleId="br.com.acolira.app";
export async function GET(){
  const teamId=process.env.APPLE_TEAM_ID?.trim();
  if(!teamId||!/^[A-Z0-9]{10}$/.test(teamId))return Response.json({error:"association_not_configured"},{status:503,headers:{"Cache-Control":"no-store"}});
  return Response.json({applinks:{apps:[],details:[{appID:`${teamId}.${bundleId}`,paths:["/accept-invitation","/confirm-email-change"]}]}},
    {headers:{"Cache-Control":"public, max-age=300","Content-Type":"application/json"}});
}

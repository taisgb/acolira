const packageName="br.com.acolira.app";
const fingerprintPattern=/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/i;
export async function GET(){
  const fingerprint=process.env.ANDROID_APP_SHA256_CERT_FINGERPRINT?.trim();
  if(!fingerprint||!fingerprintPattern.test(fingerprint))return Response.json({error:"association_not_configured"},{status:503,headers:{"Cache-Control":"no-store"}});
  return Response.json([{relation:["delegate_permission/common.handle_all_urls"],target:{namespace:"android_app",
    package_name:packageName,sha256_cert_fingerprints:[fingerprint.toUpperCase()]}}],{headers:{"Cache-Control":"public, max-age=300","Content-Type":"application/json"}});
}

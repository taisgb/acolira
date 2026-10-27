import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
// Never print Firebase keys or the source JSON.
const app=JSON.parse(readFileSync(new URL('../app.json',import.meta.url),'utf8')).expo;
const file=process.env.GOOGLE_SERVICES_JSON||resolve('google-services.json');
const report={projectIdPresent:Boolean(process.env.EXPO_PUBLIC_EAS_PROJECT_ID||app.extra?.eas?.projectId),applicationId:app.android.package,notificationsPlugin:app.plugins.some(p=>(Array.isArray(p)?p[0]:p)==='expo-notifications'),firebaseFilePresent:existsSync(file),firebasePackageMatches:false,firebaseProjectPresent:false,firebaseAppIdMatches:false,firebaseClientKeyPresent:false,privateKeyRejected:false};
if(report.firebaseFilePresent){
 try{
  const value=JSON.parse(readFileSync(file,'utf8'));
  report.privateKeyRejected=Boolean(value.private_key||value.type==='service_account');
  report.firebaseProjectPresent=Boolean(value.project_info?.project_id&&value.project_info?.project_number);
  const client=value.client?.find(c=>c.client_info?.android_client_info?.package_name===app.android.package);
  report.firebasePackageMatches=Boolean(client);
  report.firebaseAppIdMatches=typeof client?.client_info?.mobilesdk_app_id==='string'&&client.client_info.mobilesdk_app_id.startsWith('1:'+value.project_info?.project_number+':android:');
  report.firebaseClientKeyPresent=client?.api_key?.some(k=>typeof k.current_key==='string'&&k.current_key.length>=20)===true;
 }catch{console.error('FIREBASE_CONFIGURATION_INVALID');process.exit(1);}
}
console.log(JSON.stringify(report));
if(!report.projectIdPresent||!report.notificationsPlugin||!report.firebaseFilePresent||!report.firebaseProjectPresent||!report.firebasePackageMatches||!report.firebaseAppIdMatches||!report.firebaseClientKeyPresent||report.privateKeyRejected)process.exitCode=1;

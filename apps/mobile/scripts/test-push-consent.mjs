import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function runtime(filename){
 const secrets=new Map(),calls=[];
 let user='account-a',failure=null;
 class ApiError extends Error{constructor(status){super('test');this.status=status;}}
 const api=async(path,options={})=>{
  calls.push({path,method:options.method??'GET'});
  if(path==='/me')return {id:user};
  if(options.method==='DELETE'&&failure)throw failure==='revoked'?new ApiError(404):new Error('offline');
  if(path==='/me/push-device'&& !options.method)return {enabled:true};
 };
 const notifications={setNotificationHandler(){},getPermissionsAsync:async()=>({status:'granted'}),setNotificationChannelAsync:async()=>{},getExpoPushTokenAsync:async()=>({data:'synthetic-token'}),AndroidImportance:{DEFAULT:3}};
 const modules={
  'react-native':{Platform:{OS:'android'}},'expo-notifications':notifications,
  './api':{api,ApiError},'./installation':{installationId:async()=>'synthetic-installation'},
  './environment':{mobileEnvironment:{easProjectId:'synthetic-project',appVersion:'test'}},
  './device-storage':{readDeviceSecret:async key=>secrets.get(key),writeDeviceSecret:async(key,value)=>{secrets.set(key,value);}}
 };
 const code=ts.transpileModule(readFileSync(new URL('../src/lib/'+filename,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const context={exports:{},require:key=>{if(!(key in modules))throw Error('Unexpected import');return modules[key];}};
 vm.runInNewContext(code,context);
 return {functions:context.exports,secrets,calls,setUser:value=>{user=value;},setFailure:value=>{failure=value;}};
}
for(const filename of ['notifications.native.ts','notifications.ts']){
 test(filename+': OS permission alone never opts in and preferences stay account-scoped',async()=>{
  const r=runtime(filename);
  assert.equal(await r.functions.notificationPreferenceEnabled(),false);
  await r.functions.syncPushRegistrationIfGranted();
  assert.equal(r.calls.some(c=>c.method==='PUT'),false);
  await r.functions.enableRemoteNotifications();
  assert.equal(await r.functions.notificationPreferenceEnabled(),true);
  r.setUser('account-b');assert.equal(await r.functions.notificationPreferenceEnabled(),false);
 });
 test(filename+': already revoked device can be disabled without re-enabling',async()=>{
  const r=runtime(filename);await r.functions.enableRemoteNotifications();r.setFailure('revoked');
  await r.functions.disableRemoteNotifications();assert.equal(await r.functions.notificationPreferenceEnabled(),false);
 });
 test(filename+': offline opt-out persists locally and next sync never registers again',async()=>{
  const r=runtime(filename);await r.functions.enableRemoteNotifications();r.setFailure('offline');
  await assert.rejects(r.functions.disableRemoteNotifications());
  assert.equal(await r.functions.notificationPreferenceEnabled(),false);
  const before=r.calls.filter(c=>c.method==='PUT').length;
  r.setFailure(null);await r.functions.syncPushRegistrationIfGranted();
  assert.equal(r.calls.filter(c=>c.method==='PUT').length,before);
 });
}

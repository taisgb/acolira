import type pg from 'pg';
import { withSecurityCheck } from './security-check.js';
import { assertRuntimeRole } from './pool.js';
import approvedPolicies from './security-policies.json' with { type: 'json' };


//Isso é o contrato de privilégios de tempo de execução revisado, não uma convenção de concessão total.
//A futura migração que expõe recursos deve estender este contrato e seus testes negativos.

type Access = { select?: true | readonly string[]; insert?: readonly string[]; update?: readonly string[] };
const tables: Record<string, Access> = {
  'auth_private.push_devices': {},
  'auth_private.professional_emotion_notifications': {},
  // 0077: identidade da profissional; sem acesso direto do runtime (apenas via auth_api.register_user_with_identity).
  'auth_private.professional_personal_details': {},
  'auth_private.professional_session_notifications': {},
  'care_private.worker_heartbeats': {},
  'care_private.storage_cleanup': {},
  'care_private.patient_personal_details': {},
  'care_private.patient_photos': {},
  'care_private.professional_photos': {},
  'care_private.mail_outbox': {},
  'billing_private.recovery_jobs': {},
  'auth_private.email_changes': {},
  'auth_private.account_outbox': {},
  'auth_private.account_closures': {},
  'auth_private.account_closure_events': {},
  'auth_private.account_recovery_requests': {},
  'auth_private.account_recovery_buckets': {},
  'auth_private.account_reactivation_holds': {},
  'auth_private.admin_permissions': {},
  'billing_private.plan_grants': {},
  'billing_private.patient_limit_overrides': {},
  'app.sync_operations': {select:true,insert:['patient_id','dedupe_key','operation_id','resource_type','action','client_generated_id','resource_id','request_encrypted']},
  'app.therapeutic_approaches': {"select":true},
  'app.therapeutic_goals': {"select":true},
  'app.therapeutic_topics': {"select":true},
  'app.tools': {"select":true},
  'app.tool_versions': {"select":true},
  'app.tool_steps': {"select":true},
  'app.tool_approaches': {"select":true},
  'app.tool_goals': {"select":true},
  'app.tool_topics': {"select":true},
  'app.tool_beta_access': {},
  'app.patient_tool_assignments': {"select":true,"insert":["id","patient_id","psychologist_id","relationship_id","tool_version_id","custom_instruction_encrypted","config_encrypted","available_from","available_until","allow_reuse","idempotency_key","request_encrypted"],"update":["custom_instruction_encrypted","config_encrypted","available_from","available_until","allow_reuse","status","updated_at"]},
  'app.tool_sessions': {"select":true,"insert":["id","patient_id","assignment_id","tool_version_id","source_emotional_record_id","artifact_version_id","config_snapshot_encrypted","phase","idempotency_key","request_encrypted"],"update":["status","phase","revision","last_saved_at","completed_at","updated_at","draft_encrypted"]},
  'app.tool_answers': {"select":true,"insert":["id","session_id","tool_version_id","step_id","value_encrypted"],"update":["value_encrypted","updated_at"]},
  'app.tool_session_mutations': {"select":true,"insert":["session_id","idempotency_key","request_encrypted","result_revision"]},
  'app.tool_feedback': {"select":true,"insert":["id","session_id","actor_user_id","role","rating","comment_encrypted"],"update":["rating","comment_encrypted","updated_at"]},
  'app.tool_artifacts': {"select":true,"insert":["id","patient_id","tool_id"],"update":["status","updated_at"]},
  'app.tool_artifact_versions': {"select":true,"insert":["id","artifact_id","patient_id","session_id","version"]},
  'app.users': { select: true, update: ['display_name', 'updated_at'] },
  'app.sessions': { select: true },
  'app.audit_logs': {},
  'app.patient_profiles': { select: true },
  'app.psychologist_profiles': { select: true },
  'app.psychologist_patient_relationships': { select: true },
  'app.invitations': { select: ['id', 'psychologist_id', 'email', 'status', 'expires_at', 'accepted_at', 'created_at', 'suggested_patient_name', 'updated_at'] },
  'app.consents': { select: true },
  'app.emotions': { select: true },
  'app.emotion_variants': { select: true },
  'app.emotional_records': { select: true,
    insert: ['id', 'patient_id', 'emotion_id', 'emotion_variant_id', 'intensity', 'occurred_at', 'context_encrypted','client_generated_id','context_tags','context_analysis_allowed','time_zone'],
    update: ['emotion_id', 'emotion_variant_id', 'intensity', 'context_encrypted','context_tags','context_analysis_allowed', 'updated_at', 'deleted_at'] },
  'auth_private.credentials': {},
  'auth_private.admin_mfa': {},
  'auth_private.password_reset_tokens': {},
  'auth_private.recovery_requests': {},
  'auth_private.recovery_outbox': {},
  'auth_private.refresh_tokens': {},
  'auth_private.email_verification_tokens': {},
  'app.plans': {select:true},
  'app.plan_features': {select:true},
  'app.plan_prices': {select:true},
  'app.subscriptions': {select:true},
  'app.billing_events': {select:true},
  'app.payment_provider_customers': {},
  'billing_private.checkouts': {},
  'billing_private.webhook_events': {},
  'app.session_items': {
  select: true,
  insert: [
    'id',
    'patient_id',
    'type',
    'text_content_encrypted',
    'audio_storage_key',
    'audio_duration_seconds',
    'audio_size_bytes',
    'client_generated_id',
    'authored_at',
  ],
  update: [
    'text_content_encrypted',
    'updated_at',
    'deleted_at',
    'discussed_at',
  ],
},
  'app.professional_slugs': {select:true},
  'app.product_feedback': {},
  'app.care_goals': {},
  'app.care_goal_observations': {},
};
const schemas = ['app', 'auth_api', 'auth_private', 'care_api', 'care_private','billing_api','billing_private','admin_api'];
const unavailable = () => new Error('Unsafe database security configuration');

//Leitura apenas. Nunca repara concessões ou altera funções/configurações de segurança em tempo de execução.

export async function assertDatabaseSecurity(pool: pg.Pool): Promise<void> {
  await withSecurityCheck(pool, async (client) => {
    await assertRuntimeRole(client);
    //Opcional durante a implantação: uma fila privada conhecida ainda deve satisfazer o contrato completo RLS/ACL.

    const pushQueue=(await client.query<{present:boolean}>("SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='auth_private' AND c.relname='push_outbox') AS present")).rows[0]?.present===true;
    const professionalQueue=(await client.query<{present:boolean}>("SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='auth_private' AND c.relname='professional_push_outbox') AS present")).rows[0]?.present===true;
    // Compatibilidade somente com ausência TOTAL de 0057. O contrato aprovado permanece intacto.
    const sessionState=(await client.query<{present:boolean;functions:number}>(`
      SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='auth_private' AND c.relname='professional_session_notifications') AS present,
        (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
         WHERE (n.nspname='auth_private' AND p.proname IN ('capture_professional_session_notification','professional_session_notification_visible'))
            OR (n.nspname='auth_api' AND p.proname IN ('list_professional_session_updates','read_professional_session_update'))) AS functions
    `)).rows[0];
    if(!sessionState || sessionState.functions !== (sessionState.present ? 4 : 0)) throw unavailable();
    const activeTables = sessionState.present ? tables : Object.fromEntries(
      Object.entries(tables).filter(([name])=>name!=='auth_private.professional_session_notifications'));
    const activePolicies = sessionState.present ? approvedPolicies : approvedPolicies.filter(
      policy=>!(policy.schemaname==='auth_private' && policy.tablename==='professional_session_notifications'));
    const privateQueues=[...(pushQueue?['push_outbox']:[]),...(professionalQueue?['notification_preferences','professional_notifications','professional_push_outbox']:[])];
    const expectedTables:Record<string,Access>={...activeTables,...Object.fromEntries(privateQueues.map(name=>['auth_private.'+name,{}]))};
    const expectedPolicies=[...activePolicies,...privateQueues.map(tablename=>({schemaname:'auth_private',tablename,policyname:'migration_owner',permissive:'PERMISSIVE',roles:'{acolira_migrator}',cmd:'ALL',qual:'true',with_check:'true'}))].sort(
      (a,b)=>{const x=[a.schemaname,a.tablename,a.policyname].join('.'),y=[b.schemaname,b.tablename,b.policyname].join('.');return x<y?-1:x>y?1:0;});
    const base = await client.query<{ safe: boolean }>(`
      SELECT current_setting('row_security')='on'
        AND NOT has_database_privilege(current_database(),'CREATE')
        AND NOT has_database_privilege(current_database(),'TEMP')
        AND NOT has_schema_privilege('public','CREATE') AS safe`);
    if (base.rows[0]?.safe !== true) throw unavailable();
    const namespaces = await client.query<{ name: string; safe: boolean }>(`
      SELECT n.nspname AS name, r.rolname='acolira_migrator'
        AND NOT has_schema_privilege(n.oid,'CREATE')
        AND has_schema_privilege(n.oid,'USAGE')=(n.nspname IN ('app','auth_api','care_api','billing_api','admin_api'))
        AND NOT EXISTS (SELECT 1 FROM aclexplode(n.nspacl) a WHERE a.grantee=0) AS safe
      FROM pg_namespace n JOIN pg_roles r ON r.oid=n.nspowner WHERE n.nspname=ANY($1)`, [schemas]);
    if (namespaces.rowCount !== schemas.length || namespaces.rows.some(r => !r.safe)) throw unavailable();
    const relations = await client.query<{ name: string; safe: boolean }>(`
      SELECT n.nspname||'.'||c.relname AS name,
        c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity
        AND owner.rolname='acolira_migrator'
        AND NOT has_table_privilege(c.oid,'DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        AND NOT EXISTS (SELECT 1 FROM aclexplode(c.relacl) a WHERE a.grantee=0 OR a.is_grantable)
        AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid)
        AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid AND 0=ANY(p.polroles)) AS safe
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles owner ON owner.oid=c.relowner
      WHERE n.nspname=ANY($1) AND c.relkind IN ('r','p','v','m','f')`, [schemas]);
    if (relations.rowCount !== Object.keys(expectedTables).length || relations.rows.some(r => !r.safe || !expectedTables[r.name])) throw unavailable();

    // PostgreSQL 17 deparsed predicates from the reviewed, versioned migrations.
    // Detect changed/extra policies, including permissive OR policies for runtime.
    const policies = await client.query(`
      SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies
      WHERE schemaname=ANY($1)
      ORDER BY schemaname COLLATE "C",tablename COLLATE "C",policyname COLLATE "C"`, [schemas]);
    if (JSON.stringify(policies.rows) !== JSON.stringify(expectedPolicies)) throw unavailable();
    const columns = await client.query<{ name: string; column: string; privilege: 'select'|'insert'|'update'; allowed: boolean; unsafe_acl: boolean }>(`
      SELECT n.nspname||'.'||c.relname AS name, a.attname AS column, p.privilege,
        has_column_privilege(c.oid,a.attnum,p.privilege) AS allowed,
        EXISTS(SELECT 1 FROM aclexplode(a.attacl) acl WHERE acl.grantee=0 OR acl.is_grantable) AS unsafe_acl
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
      CROSS JOIN (VALUES ('select'),('insert'),('update')) p(privilege)
      WHERE n.nspname=ANY($1) AND c.relkind='r'`, [schemas]);
    for (const row of columns.rows) {
      const expected = expectedTables[row.name]?.[row.privilege];
      if (row.unsafe_acl || row.allowed !== (expected === true || Boolean(expected?.includes(row.column)))) throw unavailable();
    }
    const functions = await client.query<{ unsafe: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner
        WHERE n.nspname=ANY($1) AND (
          r.rolname<>'acolira_migrator' OR r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication
          OR EXISTS(SELECT 1 FROM pg_roles other WHERE other.oid<>r.oid AND pg_has_role(r.oid,other.oid,'MEMBER'))
          OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']::text[]
          OR EXISTS(SELECT 1 FROM aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 OR a.is_grantable)
          OR (n.nspname IN ('auth_private','care_private','billing_private') AND has_function_privilege(p.oid,'EXECUTE'))
        )) AS unsafe`, [schemas]);
    if (functions.rows[0]?.unsafe !== false) throw unavailable();
    const invitations=await client.query<{ready:boolean}>(`SELECT bool_and(to_regprocedure(signature) IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)) AS ready FROM unnest(ARRAY['care_api.create_named_invitation_mail(uuid,text,text,text,uuid,jsonb)','care_api.invitation_active_patient(text)','care_api.inspect_invitation(text)','care_api.redeem_invitation(text,uuid)','auth_api.register_invitation(text,uuid,text,text,uuid,uuid,text,timestamptz)','admin_api.create_beta_invitation(uuid,text,text,uuid,jsonb)']) AS signature`);
    if(invitations.rows[0]?.ready!==true)throw unavailable();
    const billing=await client.query<{ready:boolean}>(`SELECT bool_and(to_regprocedure(signature) IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)) AS ready FROM unnest(ARRAY['care_api.register_worker(uuid,text,boolean,integer)','care_api.pulse_workers(uuid)','care_api.start_worker_cycle(uuid,text,uuid)','care_api.finish_worker_cycle(uuid,text,uuid,text)','care_api.stop_workers(uuid)','admin_api.worker_status(integer,integer)','admin_api.queue_overview()','admin_api.set_beta(uuid,boolean)','admin_api.end_beta()','care_api.stage_storage_orphan(uuid,text,timestamptz)','care_api.claim_storage_cleanup(uuid)','care_api.finish_storage_cleanup(uuid,uuid,boolean)','care_api.issue_verification_mail(text,uuid,jsonb,text)','care_api.queue_welcome_mail(uuid,text,jsonb,text)','care_api.verify_email_with_welcome(text,uuid,text,jsonb,text)','care_api.create_invitation_mail(uuid,text,text,uuid,jsonb)','care_api.claim_mail(uuid)','care_api.prepare_mail(uuid,uuid,text,text)','care_api.finish_mail(uuid,uuid,boolean)','billing_api.claim_checkout_recovery(uuid)','billing_api.finish_checkout_recovery(uuid,uuid,boolean,text)','billing_api.own_checkout_recovery(uuid)','billing_api.checkout_by_key(uuid)','billing_api.recover_checkout(uuid,text,text,timestamptz,integer,text,text,text)','billing_api.set_professional_space(text,text,text)','billing_api.set_professional_space(text,text,text,boolean,text,text,text,boolean,boolean,text,text,text,text)','billing_api.set_professional_space(text,text,text,boolean,text,text,text,boolean,boolean,text,text,text,text,text,boolean)','billing_api.professional_slug_available(text)','billing_api.set_professional_logo(bytea,text)','billing_api.clear_professional_logo()','care_api.patient_professional_space()','care_api.patient_professional_space_by_slug(text)','care_api.patient_professional_logo()','billing_api.public_professional_space(text)','billing_api.public_professional_logo(text)','billing_api.set_slug(text)','billing_api.clear_slug()']) AS signature`);
    if(billing.rows[0]?.ready!==true)throw unavailable();
    const personalDetails=await client.query<{ready:boolean}>(`SELECT bool_and(
      to_regprocedure(signature) IS NOT NULL
      AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)
    ) AS ready FROM unnest(ARRAY[
      'care_api.read_own_patient_details()',
      'care_api.update_own_patient_details(text,text,text,text)',
      'care_api.linked_patient_full_name(uuid)'
    ]) AS signature`);
    if(personalDetails.rows[0]?.ready!==true)throw unavailable();
    const photos=await client.query<{ready:boolean}>(`SELECT bool_and(
      to_regprocedure(signature) IS NOT NULL
      AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)
    ) AS ready FROM unnest(ARRAY[
      'care_api.set_own_patient_photo(bytea)',
      'care_api.clear_own_patient_photo()',
      'care_api.own_patient_photo_status()',
      'care_api.read_patient_photo(uuid)',
      'care_api.visible_patient_photo_ids()',
      'care_api.export_own_product_feedback()'
    ]) AS signature`);
    if(photos.rows[0]?.ready!==true)throw unavailable();
    // A foto profissional e privada precisa existir apenas via funções escopadas à própria psicóloga.
    const professionalPhotos=await client.query<{ready:boolean}>(`SELECT bool_and(
      to_regprocedure(signature) IS NOT NULL
      AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)
    ) AS ready FROM unnest(ARRAY[
      'care_api.set_own_professional_photo(bytea)',
      'care_api.clear_own_professional_photo()',
      'care_api.own_professional_photo_status()',
      'care_api.read_own_professional_photo()'
    ]) AS signature`);
    if(professionalPhotos.rows[0]?.ready!==true)throw unavailable();
    // Exportação dos próprios dados (foto, dispositivos de push, eventos de conta): leituras escopadas ao titular.
    const ownExport=await client.query<{ready:boolean}>(`SELECT bool_and(
      to_regprocedure(signature) IS NOT NULL
      AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)
    ) AS ready FROM unnest(ARRAY[
      'care_api.export_own_photo_metadata()',
      'auth_api.export_own_push_devices()',
      'auth_api.export_own_account_events()'
    ]) AS signature`);
    if(ownExport.rows[0]?.ready!==true)throw unavailable();
    const storage=await client.query<{ready:boolean}>(`SELECT has_function_privilege('care_api.lock_storage_upload(text)','EXECUTE') AND EXISTS(
      SELECT 1 FROM pg_trigger WHERE tgrelid='app.session_items'::regclass AND tgname='storage_reference_guard'
      AND tgenabled='O' AND tgtype=23 AND tgqual IS NULL
      AND tgfoid=(SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='care_private' AND p.proname='guard_storage_reference' AND p.pronargs=0)
      AND tgattr::text=(SELECT attnum::text FROM pg_attribute WHERE attrelid='app.session_items'::regclass AND attname='audio_storage_key')
    ) AS ready`);
    if(storage.rows[0]?.ready!==true)throw unavailable();
    const legacyMail=await client.query<{unsafe:boolean}>("SELECT has_function_privilege('care_api.issue_verification(text)','EXECUTE') OR has_function_privilege('care_api.create_invitation(uuid,text,text)','EXECUTE') AS unsafe");
    if(legacyMail.rows[0]?.unsafe!==false)throw unavailable();
    const goals=await client.query<{ready:boolean}>(`SELECT bool_and(to_regprocedure(signature) IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)) AS ready FROM unnest(ARRAY['care_api.list_care_goals(uuid)','care_api.export_care_goals()','care_api.create_care_goal(uuid,uuid,jsonb)','care_api.set_care_goal_status(uuid,integer,text)','care_api.observe_care_goal(uuid,uuid,jsonb)','care_api.checkin_care_goal(uuid,uuid,date,jsonb,boolean)']) AS signature`);
    if(goals.rows[0]?.ready!==true)throw unavailable();
    const analytics = await client.query<{ready:boolean}>("SELECT to_regprocedure('care_api.audit_analytics(uuid,boolean)') IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure('care_api.audit_analytics(uuid,boolean)'),'EXECUTE'),false) AS ready");
    if(analytics.rows[0]?.ready!==true)throw unavailable();
    const reports=await client.query<{ready:boolean}>("SELECT to_regprocedure('care_api.audit_report(uuid)') IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure('care_api.audit_report(uuid)'),'EXECUTE'),false) AS ready");
    if(reports.rows[0]?.ready!==true)throw unavailable();
    const tools=await client.query<{ready:boolean}>(`SELECT bool_and(to_regprocedure(signature) IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)) AS ready
      FROM unnest(ARRAY['care_api.tool_event(text,uuid)','care_api.lock_tool_assignment(uuid)','care_api.lock_tool_session(uuid)']) AS signature`);
    if(tools.rows[0]?.ready!==true)throw unavailable();
    const feedback=await client.query<{ready:boolean}>(`SELECT bool_and(to_regprocedure(signature) IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)) AS ready FROM unnest(ARRAY['care_api.create_product_feedback(uuid,text,jsonb,text,text,boolean)','admin_api.list_product_feedback(text,text,text,integer,integer)','admin_api.set_product_feedback_status(uuid,text)','admin_api.reveal_product_feedback(uuid,text,text)','admin_api.simulate_product_feedback_retention(integer,integer)']) AS signature`);
    if(feedback.rows[0]?.ready!==true)throw unavailable();
    const timeZones=await client.query<{ready:boolean}>(`SELECT bool_and(to_regprocedure(signature) IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)) AS ready
      FROM unnest(ARRAY['app.is_valid_time_zone(text)','care_api.set_own_time_zone(text,text)','care_api.clear_own_time_zone()','care_api.patient_time_zone(uuid)']) AS signature`);
    if(timeZones.rows[0]?.ready!==true)throw unavailable();
    const pushDevices=await client.query<{ready:boolean}>(`SELECT bool_and(to_regprocedure(signature) IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)) AS ready FROM unnest(ARRAY['auth_api.register_push_device(uuid,uuid,text,text,text,jsonb,text)','auth_api.revoke_push_device(uuid)']) AS signature`);
    if(pushDevices.rows[0]?.ready!==true)throw unavailable();
    const accountRecovery=await client.query<{ready:boolean}>(`SELECT bool_and(to_regprocedure(signature) IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)) AS ready
      FROM unnest(ARRAY['auth_api.request_account_recovery(text,text,text)','auth_api.queue_account_recovery_mail(uuid,uuid,jsonb)','auth_api.account_recovery_target(text)','auth_api.record_account_recovery_failure(text)','auth_api.confirm_account_recovery(text,text,text,uuid,jsonb)']) AS signature`);
    if(accountRecovery.rows[0]?.ready!==true)throw unavailable();
    // set_user_status precisa ser a versao que grava o impedimento de reativacao (0073); a 0007 nao basta.
    const holdsWriter=await client.query<{ready:boolean}>(`SELECT COALESCE(bool_and(p.prosrc LIKE '%account_reactivation_holds%' AND has_function_privilege(p.oid,'EXECUTE')),false) AS ready
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='admin_api' AND p.proname='set_user_status' AND p.pronargs=2`);
    if(holdsWriter.rows[0]?.ready!==true)throw unavailable();
    // A reativacao de contas encerradas depende destes gatilhos; sem eles a regra de prazo nao e garantida.
    const accountRecoveryTriggers=await client.query<{ready:boolean}>(`SELECT count(*)=3 AS ready FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE t.tgenabled='O' AND ((n.nspname,c.relname,t.tgname) IN (('auth_private','account_closures','guard_account_closure_change'),('auth_private','account_closure_events','account_closure_events_immutable'),('app','users','guard_closed_account')))`);
    if(accountRecoveryTriggers.rows[0]?.ready!==true)throw unavailable();
    // Gestao administrativa de planos (0075): API administrativa presente e consumidores na versao que considera a concessao vigente.
    const planGrantsApi=await client.query<{ready:boolean}>(`SELECT bool_and(to_regprocedure(signature) IS NOT NULL AND COALESCE(has_function_privilege(to_regprocedure(signature),'EXECUTE'),false)) AS ready
      FROM unnest(ARRAY['admin_api.has_plan_grants()','admin_api.plan_access(uuid)','admin_api.create_plan_grant(uuid,uuid,timestamptz,timestamptz,text,text)','admin_api.revoke_plan_grant(uuid,text,text)','admin_api.set_patient_limit(uuid,integer,text,text)','admin_api.clear_patient_limit(uuid,text,text)']) AS signature`);
    if(planGrantsApi.rows[0]?.ready!==true)throw unavailable();
    // Funcoes internas existem, mas o runtime nao pode executa-las (inclui a escrita de permissoes, exclusiva do papel de migracao).
    const planGrantsPrivate=await client.query<{ok:boolean}>(`SELECT count(*)=7 AND COALESCE(bool_and(NOT has_function_privilege('acolira_app',p.oid,'EXECUTE')),false) AS ok
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE (n.nspname,p.proname,p.pronargs) IN (('admin_api','require_plan_grants',0),('auth_private','set_admin_permission',4),('auth_private','admin_permission_active',2),('billing_private','active_grant',1),('billing_private','effective_access',1),('billing_private','effective_feature',2),('billing_private','effective_patient_limit',1))`);
    if(planGrantsPrivate.rows[0]?.ok!==true)throw unavailable();
    const planGrantsConsumers=await client.query<{ready:boolean}>(`SELECT count(*)=7 AND COALESCE(bool_and(has_function_privilege(p.oid,'EXECUTE') OR n.nspname='billing_private'),false) AS ready
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE (n.nspname,p.proname) IN (('app','psychologist_has_access'),('billing_api','has_feature'),('billing_api','entitlements'),('billing_private','patient_limit'),('billing_api','public_professional_space'),('billing_api','public_professional_logo'),('app','tool_professional_access'))
        AND (strpos(p.prosrc,'effective_')>0 OR strpos(p.prosrc,'grant_feature')>0 OR strpos(p.prosrc,'active_grant')>0)`);
    if(planGrantsConsumers.rows[0]?.ready!==true)throw unavailable();
    // Busca de meta por identificador (0076, DB-006): sem ela, metas antigas ficam fora da janela de list_care_goals.
    const goalLookup=await client.query<{ready:boolean}>(`SELECT COALESCE(has_function_privilege(to_regprocedure('care_api.get_care_goal(uuid,uuid)'),'EXECUTE'),false) AS ready`);
    if(goalLookup.rows[0]?.ready!==true)throw unavailable();
    const pushTrigger=await client.query<{ready:boolean}>(`SELECT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='app.sessions'::regclass AND tgname='revoke_push_after_session_revoke' AND tgenabled='O' AND tgfoid=(SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='auth_private' AND p.proname='revoke_push_on_session_change' AND p.pronargs=0)) AS ready`);
    if(pushTrigger.rows[0]?.ready!==true)throw unavailable();
  });
}

/**
 * Invariantes de segurança INDEPENDENTES DE VERSÃO. Leitura apenas.
 *
 * `assertDatabaseSecurity` descreve o esquema atual (exige objetos de migrations
 * posteriores) e por isso não serve para um banco revertido a uma versão antiga.
 * Esta função não conhece nenhuma tabela/função específica: avalia somente o que
 * EXISTE nos esquemas da aplicação no momento da chamada, e precisa valer em
 * qualquer ponto do histórico de migrations.
 *  I1 papel de runtime sem superuser/BYPASSRLS/posse de objetos/membership em outros papéis;
 *  I2 toda tabela comum com RLS habilitado e forçado (o contrato atual não tem exceções);
 *  I3 PUBLIC sem privilégio em tabelas, colunas, sequências, funções nem nos esquemas;
 *  I4 runtime sem privilégio direto (nem por coluna) em tabelas dos esquemas *_private;
 *  I5 toda função SECURITY DEFINER com search_path fixado (sem public/$user).
 */
export async function assertDatabaseSecurityInvariants(pool: pg.Pool): Promise<void> {
  await withSecurityCheck(pool, async (client) => {
    const role = await client.query<{ safe: boolean }>(`
      SELECT NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication
        AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid)
        AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE c.relowner=r.oid AND n.nspname=ANY($1))
        AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
          WHERE p.proowner=r.oid AND n.nspname=ANY($1))
        AND NOT EXISTS (SELECT 1 FROM pg_namespace n WHERE n.nspowner=r.oid AND n.nspname=ANY($1)) AS safe
      FROM pg_roles r WHERE r.rolname='acolira_app'`, [schemas]);
    if (role.rows[0]?.safe !== true) throw unavailable();

    const violations = await client.query<{ bad: boolean }>(`
      WITH ns AS (SELECT oid, nspname, nspacl, nspowner FROM pg_namespace WHERE nspname=ANY($1)),
      rel AS (SELECT c.oid, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.relacl, c.relowner, ns.nspname
        FROM pg_class c JOIN ns ON ns.oid=c.relnamespace)
      SELECT (
        EXISTS (SELECT 1 FROM rel WHERE relkind IN ('r','p') AND NOT (relrowsecurity AND relforcerowsecurity))
        OR EXISTS (SELECT 1 FROM ns, aclexplode(COALESCE(ns.nspacl, acldefault('n'::"char", ns.nspowner))) a WHERE a.grantee=0)
        OR EXISTS (SELECT 1 FROM rel, aclexplode(COALESCE(rel.relacl, acldefault((CASE WHEN rel.relkind='S' THEN 's' ELSE 'r' END)::"char", rel.relowner))) a
          WHERE rel.relkind IN ('r','p','v','m','f','S') AND a.grantee=0)
        OR EXISTS (SELECT 1 FROM rel JOIN pg_attribute at ON at.attrelid=rel.oid AND at.attnum>0 AND NOT at.attisdropped,
          aclexplode(at.attacl) a WHERE a.grantee=0)
        OR EXISTS (SELECT 1 FROM pg_proc p JOIN ns ON ns.oid=p.pronamespace,
          aclexplode(COALESCE(p.proacl, acldefault('f'::"char", p.proowner))) a WHERE a.grantee=0)
        OR EXISTS (SELECT 1 FROM rel WHERE relkind IN ('r','p','v','m','f') AND nspname LIKE '%\\_private'
          AND (has_any_column_privilege('acolira_app', oid, 'SELECT,INSERT,UPDATE,REFERENCES')
            OR has_table_privilege('acolira_app', oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')))
        OR EXISTS (SELECT 1 FROM ns WHERE nspname LIKE '%\\_private' AND has_schema_privilege('acolira_app', oid, 'USAGE,CREATE'))
        OR EXISTS (SELECT 1 FROM pg_proc p JOIN ns ON ns.oid=p.pronamespace
          WHERE p.prosecdef AND NOT COALESCE((SELECT bool_or(cfg LIKE 'search_path=%' AND cfg !~ '(^|[=, ])("?\\$user"?|"?public"?)(,|$)')
            FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) cfg), false))
      ) AS bad`, [schemas]);
    if (violations.rows[0]?.bad !== false) throw unavailable();
  });
}

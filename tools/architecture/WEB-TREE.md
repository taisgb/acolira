# Árvore Web implementada

Snapshot real de apps/web em 14/11/2026: código, configuração, assets públicos, scripts e testes. Exclui dependências, caches, builds, resultados gerados, credenciais, worktrees e mídia privada. A presença de smoke-live.mjs é histórica e não autoriza sua execução. A árvore Mobile continua como alvo futuro no documento próprio.

```text
apps/web/
├── public/
│   ├── email-assets/
│   │   ├── account-updated-v2.png
│   │   ├── acolira-logo.png
│   │   ├── activity-v2.png
│   │   ├── activity.png
│   │   ├── footer-wave.png
│   │   ├── goal-v2.png
│   │   ├── goal.png
│   │   ├── password-reset-v2.png
│   │   ├── password-reset.png
│   │   ├── patient-invite-v2.png
│   │   ├── patient-invite.png
│   │   ├── payment-failed-v2.png
│   │   ├── payment-success-v2.png
│   │   ├── plan-renewal-v2.png
│   │   ├── security-alert-v2.png
│   │   ├── subscription-v2.png
│   │   ├── subscription.png
│   │   ├── verify-email-v2.png
│   │   ├── welcome-v2.png
│   │   └── welcome.png
│   ├── tool-illustrations/
│   │   ├── atencao_plena.png
│   │   ├── escaneamento_corporal.png
│   │   ├── grounding_54321.png
│   │   ├── pausa_consciente.png
│   │   ├── planejamento_acao.png
│   │   ├── registro_pensamento.png
│   │   ├── respiracao_guiada.png
│   │   └── ritual_relaxamento.png
│   ├── professional-dashboard-botanical.webp
│   └── professional-space-room.webp
├── scripts/
│   ├── check-goal-visuals.mjs
│   ├── generate-tokens-css.mjs
│   ├── revisar-metas-local.mjs
│   ├── smoke-live.mjs
│   ├── tokens-css.ts
│   └── ts-resolve-hook.mjs
├── src/
│   ├── app/
│   │   ├── _components/
│   │   │   ├── Shell.appearance.module.css
│   │   │   ├── Shell.module.css
│   │   │   ├── Shell.tsx
│   │   │   ├── workspace-navigation.ts
│   │   │   ├── Workspace.tsx
│   │   │   └── WorkspaceRoutes.tsx
│   │   ├── .well-known/
│   │   │   ├── apple-app-site-association/
│   │   │   │   └── route.ts
│   │   │   └── assetlinks.json/
│   │   │       └── route.ts
│   │   ├── (workspace)/
│   │   │   ├── [[...screen]]/
│   │   │   │   └── page.tsx
│   │   │   └── layout.tsx
│   │   ├── api/
│   │   │   ├── backend/
│   │   │   │   └── [...path]/
│   │   │   │       └── route.ts
│   │   │   └── session/
│   │   │       └── route.ts
│   │   ├── globals.css
│   │   └── layout.tsx
│   ├── features/
│   │   ├── account/
│   │   │   ├── components/
│   │   │   │   └── TimeZoneSettings.tsx
│   │   │   ├── hooks/
│   │   │   │   └── useAccountTimeZone.ts
│   │   │   └── screens/
│   │   │       ├── Account.module.css
│   │   │       └── Account.tsx
│   │   ├── admin/
│   │   │   ├── components/
│   │   │   │   ├── AdminActionMenu.module.css
│   │   │   │   ├── AdminActionMenu.tsx
│   │   │   │   ├── AdminCell.module.css
│   │   │   │   ├── AdminCell.tsx
│   │   │   │   ├── AdminPage.module.css
│   │   │   │   └── AdminPage.tsx
│   │   │   ├── dashboard/
│   │   │   │   └── screens/
│   │   │   │       ├── AdminHome.module.css
│   │   │   │       └── AdminHome.tsx
│   │   │   ├── feedback/
│   │   │   │   ├── components/
│   │   │   │   │   ├── RetentionSimulation.tsx
│   │   │   │   │   ├── RevealFeedbackDialog.module.css
│   │   │   │   │   └── RevealFeedbackDialog.tsx
│   │   │   │   ├── screens/
│   │   │   │   │   ├── AdminFeedback.module.css
│   │   │   │   │   └── AdminFeedback.tsx
│   │   │   │   ├── retention.ts
│   │   │   │   └── reveal-reasons.ts
│   │   │   ├── financial/
│   │   │   │   └── screens/
│   │   │   │       ├── Finance.module.css
│   │   │   │       └── Finance.tsx
│   │   │   ├── invitations/
│   │   │   │   └── components/
│   │   │   │       ├── BetaInvitationForm.module.css
│   │   │   │       └── BetaInvitationForm.tsx
│   │   │   ├── model/
│   │   │   │   ├── navigation.ts
│   │   │   │   └── presentation.ts
│   │   │   ├── operations/
│   │   │   │   └── screens/
│   │   │   │       ├── Operations.module.css
│   │   │   │       └── Operations.tsx
│   │   │   └── screens/
│   │   │       ├── Admin.tsx
│   │   │       └── AdminList.tsx
│   │   ├── auth/
│   │   │   ├── hooks/
│   │   │   │   └── useWorkspaceSession.ts
│   │   │   └── screens/
│   │   │       ├── Auth.module.css
│   │   │       ├── Auth.tsx
│   │   │       ├── LinkAction.module.css
│   │   │       ├── LinkAction.tsx
│   │   │       ├── PasswordResetScreen.module.css
│   │   │       └── PasswordResetScreen.tsx
│   │   ├── emotions/
│   │   │   ├── components/
│   │   │   │   ├── ContextCategories.module.css
│   │   │   │   ├── ContextCategories.tsx
│   │   │   │   ├── EmotionExplanation.module.css
│   │   │   │   ├── EmotionExplanation.tsx
│   │   │   │   ├── EmotionFace.module.css
│   │   │   │   ├── EmotionFace.tsx
│   │   │   │   └── EmotionGlyph.tsx
│   │   │   └── model/
│   │   │       ├── emotion-colors.ts
│   │   │       └── psychoeducation.ts
│   │   ├── feedback/
│   │   │   └── components/
│   │   │       ├── ProductFeedback.module.css
│   │   │       └── ProductFeedback.tsx
│   │   ├── goals/
│   │   │   ├── components/
│   │   │   │   ├── CareGoalEditor.module.css
│   │   │   │   ├── CareGoalEditor.tsx
│   │   │   │   ├── GoalDailyCheckin.module.css
│   │   │   │   ├── GoalDailyCheckin.tsx
│   │   │   │   ├── GoalEvolution.module.css
│   │   │   │   └── GoalEvolution.tsx
│   │   │   ├── model/
│   │   │   │   ├── goal-visuals.tsx
│   │   │   │   └── goal-weekly-trends.ts
│   │   │   └── screens/
│   │   │       ├── CareGoals.module.css
│   │   │       └── CareGoals.tsx
│   │   ├── invitations/
│   │   │   └── screens/
│   │   │       ├── Invitation.module.css
│   │   │       └── Invitation.tsx
│   │   ├── patient/
│   │   │   ├── emotional-history/
│   │   │   │   ├── components/
│   │   │   │   │   ├── RecordEditForm.module.css
│   │   │   │   │   ├── RecordEditForm.tsx
│   │   │   │   │   ├── Records.module.css
│   │   │   │   │   └── Records.tsx
│   │   │   │   └── screens/
│   │   │   │       ├── History.module.css
│   │   │   │       └── History.tsx
│   │   │   ├── emotional-records/
│   │   │   │   ├── components/
│   │   │   │   │   ├── EmotionForm.module.css
│   │   │   │   │   └── EmotionForm.tsx
│   │   │   │   ├── model/
│   │   │   │   │   ├── intensityLabels.ts
│   │   │   │   │   └── record-body.ts
│   │   │   │   └── screens/
│   │   │   │       ├── EmotionalRecordPage.module.css
│   │   │   │       └── EmotionalRecordPage.tsx
│   │   │   ├── goals/
│   │   │   │   └── screens/
│   │   │   │       ├── PatientGoalsPage.module.css
│   │   │   │       └── PatientGoalsPage.tsx
│   │   │   ├── home/
│   │   │   │   └── screens/
│   │   │   │       ├── PatientHome.module.css
│   │   │   │       ├── PatientHome.tsx
│   │   │   │       └── PatientHomePage.tsx
│   │   │   ├── relationships/
│   │   │   │   └── screens/
│   │   │   │       ├── Relationships.module.css
│   │   │   │       └── Relationships.tsx
│   │   │   ├── session-notes/
│   │   │   │   ├── components/
│   │   │   │   │   ├── Item.module.css
│   │   │   │   │   ├── Item.tsx
│   │   │   │   │   └── ItemList.tsx
│   │   │   │   └── screens/
│   │   │   │       ├── SessionItems.module.css
│   │   │   │       ├── SessionItems.tsx
│   │   │   │       └── SessionNotesPage.tsx
│   │   │   └── tools/
│   │   │       ├── components/
│   │   │       │   └── SessionHistory.tsx
│   │   │       ├── model/
│   │   │       │   └── toolIllustration.ts
│   │   │       └── screens/
│   │   │           ├── PatientTools.module.css
│   │   │           ├── PatientTools.tsx
│   │   │           ├── ToolSessionView.module.css
│   │   │           └── ToolSessionView.tsx
│   │   ├── professional/
│   │   │   ├── analytics/
│   │   │   │   └── screens/
│   │   │   │       ├── PatientAnalytics.module.css
│   │   │   │       └── PatientAnalytics.tsx
│   │   │   ├── dashboard/
│   │   │   │   ├── model/
│   │   │   │   │   └── trend.ts
│   │   │   │   └── screens/
│   │   │   │       ├── ProfessionalDashboard.module.css
│   │   │   │       └── ProfessionalDashboard.tsx
│   │   │   ├── emotional-records/
│   │   │   │   └── components/
│   │   │   │       └── ProfessionalRecordsTimeline.tsx
│   │   │   ├── goals/
│   │   │   │   └── components/
│   │   │   │       ├── ProfessionalGoalsDashboard.module.css
│   │   │   │       └── ProfessionalGoalsDashboard.tsx
│   │   │   ├── invitations/
│   │   │   │   └── screens/
│   │   │   │       ├── Invitations.module.css
│   │   │   │       └── Invitations.tsx
│   │   │   ├── patients/
│   │   │   │   ├── components/
│   │   │   │   │   ├── PatientPhotoBadge.tsx
│   │   │   │   │   ├── Patients.module.css
│   │   │   │   │   └── Patients.tsx
│   │   │   │   └── screens/
│   │   │   │       ├── PatientDetail.module.css
│   │   │   │       ├── PatientDetail.tsx
│   │   │   │       ├── ProfessionalPatientsPage.module.css
│   │   │   │       └── ProfessionalPatientsPage.tsx
│   │   │   ├── subscription/
│   │   │   │   └── screens/
│   │   │   │       ├── Billing.module.css
│   │   │   │       └── Billing.tsx
│   │   │   └── tools/
│   │   │       ├── components/
│   │   │       │   ├── PatientToolChooser.module.css
│   │   │       │   ├── PatientToolChooser.tsx
│   │   │       │   ├── ToolAssignmentForm.module.css
│   │   │       │   └── ToolAssignmentForm.tsx
│   │   │       └── screens/
│   │   │           ├── Library.module.css
│   │   │           ├── Library.tsx
│   │   │           ├── ProfessionalPatientTools.module.css
│   │   │           └── ProfessionalPatientTools.tsx
│   │   ├── professional-space/
│   │   │   ├── components/
│   │   │   │   ├── CustomAccentColorField.module.css
│   │   │   │   ├── CustomAccentColorField.tsx
│   │   │   │   ├── PatientProfessionalIdentity.module.css
│   │   │   │   ├── PatientProfessionalIdentity.tsx
│   │   │   │   ├── ProfessionalSpacePublic.module.css
│   │   │   │   └── ProfessionalSpacePublic.tsx
│   │   │   ├── hooks/
│   │   │   │   ├── usePatientIdentity.tsx
│   │   │   │   └── useProfessionalOwnSpace.tsx
│   │   │   ├── model/
│   │   │   │   ├── professional-space-form.ts
│   │   │   │   └── professional-space.ts
│   │   │   └── screens/
│   │   │       ├── ProfessionalSpaceSettings.module.css
│   │   │       └── ProfessionalSpaceSettings.tsx
│   │   ├── therapeutic-tools/
│   │   │   ├── components/
│   │   │   │   ├── ArtifactsList.module.css
│   │   │   │   ├── ArtifactsList.tsx
│   │   │   │   ├── FieldEditor.module.css
│   │   │   │   ├── FieldEditor.tsx
│   │   │   │   ├── ToolComponents.module.css
│   │   │   │   └── ToolComponents.tsx
│   │   │   ├── lib/
│   │   │   │   └── localDateTime.ts
│   │   │   └── model/
│   │   │       ├── library-presentation.tsx
│   │   │       ├── library-step-presentation.ts
│   │   │       ├── patient-tool-history.ts
│   │   │       ├── tool-runtime.ts
│   │   │       └── tool-state.ts
│   │   └── .gitkeep
│   ├── lib/
│   │   ├── api.ts
│   │   ├── calendar-date.ts
│   │   ├── device-time-zone.ts
│   │   ├── gateway.ts
│   │   ├── goal-visuals.tsx
│   │   ├── library-presentation.tsx
│   │   ├── patient-tool-history.ts
│   │   ├── professional-space-form.ts
│   │   ├── professional-space.ts
│   │   ├── request-body.ts
│   │   ├── time-zone.ts
│   │   ├── tool-runtime.ts
│   │   ├── tool-state.ts
│   │   ├── types.ts
│   │   ├── utils.ts
│   │   └── wav.ts
│   ├── shared/
│   │   ├── accessibility/
│   │   │   ├── SkipLink.module.css
│   │   │   └── SkipLink.tsx
│   │   ├── feedback/
│   │   │   ├── Resource.module.css
│   │   │   └── Resource.tsx
│   │   ├── hooks/
│   │   │   ├── useAppearance.ts
│   │   │   ├── useConfirmDialog.module.css
│   │   │   ├── useConfirmDialog.tsx
│   │   │   ├── useInputDialog.tsx
│   │   │   ├── useNavigationDrawer.ts
│   │   │   ├── useResource.ts
│   │   │   └── useSidebarCollapsed.ts
│   │   ├── layout/
│   │   │   ├── AppTopbar/
│   │   │   │   ├── AppTopbar.module.css
│   │   │   │   └── AppTopbar.tsx
│   │   │   ├── EntryLayout/
│   │   │   │   ├── EntryLayout.module.css
│   │   │   │   └── EntryLayout.tsx
│   │   │   ├── WorkspaceFrame/
│   │   │   │   ├── WorkspaceFrame.module.css
│   │   │   │   └── WorkspaceFrame.tsx
│   │   │   └── .gitkeep
│   │   ├── lib/
│   │   │   ├── css-modules.ts
│   │   │   ├── error-text.ts
│   │   │   └── utils.ts
│   │   ├── media/
│   │   │   ├── AudioRecorder.tsx
│   │   │   └── wav.ts
│   │   ├── styles/
│   │   │   └── .gitkeep
│   │   └── ui/
│   │       ├── AppearanceToggle/
│   │       │   ├── AppearanceToggle.module.css
│   │       │   └── AppearanceToggle.tsx
│   │       ├── Button/
│   │       │   └── Button.tsx
│   │       ├── Dialog/
│   │       │   ├── Dialog.module.css
│   │       │   └── Dialog.tsx
│   │       ├── SidebarNavItem/
│   │       │   └── SidebarNavItem.tsx
│   │       ├── Card.module.css
│   │       ├── Card.tsx
│   │       ├── Empty.module.css
│   │       ├── Empty.tsx
│   │       ├── ErrorState.module.css
│   │       ├── ErrorState.tsx
│   │       ├── Header.module.css
│   │       ├── Header.tsx
│   │       ├── Loading.module.css
│   │       ├── Loading.tsx
│   │       ├── Message.module.css
│   │       ├── Message.tsx
│   │       ├── Pager.module.css
│   │       ├── Pager.tsx
│   │       ├── SensitiveForm.tsx
│   │       └── Status.tsx
│   └── styles/
│       ├── 00-foundations.css
│       ├── 01-layout.css
│       ├── 02-professional-dashboard.css
│       ├── 03-patient-foundations.css
│       ├── 04-account-billing.css
│       ├── 05-layout-responsive.css
│       ├── 06-professional-space.css
│       ├── 07-admin.css
│       ├── 09-feedback-library.css
│       ├── 10-account-settings.css
│       ├── 11-patient-flows.css
│       ├── 12-professional-patients.css
│       ├── 13-patient-history-tools.css
│       ├── 14-auth-invitations.css
│       ├── 15-shared-states.css
│       ├── 16-accessibility-responsive.css
│       ├── 17-analytics-activity-preview.css
│       ├── 18-patient-professional-brand.css
│       ├── 19-patient-home-featured.css
│       ├── 20-patient-reports.css
│       ├── 21-professional-patient-profile.css
│       ├── 35-patient-goals-experience.css
│       └── tokens.generated.css
├── test/
│   ├── browser/
│   │   ├── fixtures/
│   │   │   └── workspace.ts
│   │   ├── account-security.spec.ts
│   │   ├── analytics-expansion.spec.ts
│   │   ├── appearance.spec.ts
│   │   ├── audit-regressions.spec.ts
│   │   ├── curved-sidebar.spec.ts
│   │   ├── device-time-zone.spec.ts
│   │   ├── email-verification.spec.ts
│   │   ├── emotion-detail-step.spec.ts
│   │   ├── emotion-faces.spec.ts
│   │   ├── goal-icon-selector.spec.ts
│   │   ├── invitation-recipients.spec.ts
│   │   ├── invitation-request-contract.spec.ts
│   │   ├── invitation.spec.ts
│   │   ├── patient-home-clean.spec.ts
│   │   ├── patient-identity-stability.spec.ts
│   │   ├── patient-professional-sidebar.spec.ts
│   │   ├── patient-ux-refinement.spec.ts
│   │   ├── product-feedback.spec.ts
│   │   ├── professional-space-editor.spec.ts
│   │   ├── screens.spec.ts
│   │   └── web.spec.ts
│   ├── mocks/
│   │   ├── expo-constants.ts
│   │   ├── expo-device.ts
│   │   └── react-native.ts
│   ├── stubs/
│   │   └── expo-constants.ts
│   └── unit/
│       ├── accent-theme-safety.test.ts
│       ├── access-errors.test.ts
│       ├── admin-password-recovery.test.ts
│       ├── appearance-theme.test.ts
│       ├── architecture-config.test.ts
│       ├── care-goal-checkin-gateway.test.ts
│       ├── css-modules.test.ts
│       ├── curved-sidebar.test.ts
│       ├── design-tokens-css.test.ts
│       ├── emotion-face.test.ts
│       ├── feature-boundaries.test.ts
│       ├── feedback-retention.test.ts
│       ├── feedback-reveal-reasons.test.ts
│       ├── gateway.test.ts
│       ├── goal-visuals.test.ts
│       ├── mobile-associations.test.ts
│       ├── mobile-auth.test.mjs
│       ├── mobile-flow.test.ts
│       ├── mobile-links.test.ts
│       ├── patient-tool-history.test.ts
│       ├── professional-effective-accent.test.ts
│       ├── professional-notifications-gateway.test.ts
│       ├── professional-space-form.test.ts
│       ├── professional-space.test.ts
│       ├── psychoeducation-gateway.test.ts
│       ├── request-body.test.ts
│       ├── session.test.ts
│       ├── space-palette.test.ts
│       ├── style-compilation.test.ts
│       ├── theme-aware-buttons.test.ts
│       ├── time-zone-calendar.test.ts
│       ├── tool-state.test.ts
│       ├── wav.test.ts
│       └── workspace-navigation.test.ts
├── AGENTS.md
├── CLAUDE.md
├── components.json
├── eslint.config.mjs
├── next-env.d.ts
├── next.config.ts
├── package.json
├── playwright.config.ts
├── postcss.config.mjs
├── tsconfig.json
└── vitest.config.ts
```

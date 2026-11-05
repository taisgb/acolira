"use client";

// Camada de compatibilidade para os consumidores antigos de @/components/tools.
// Novos componentes devem importar diretamente do modulo da funcionalidade.
export { PatientTools } from "@/features/patient/tools/screens/PatientTools";
export { ToolSessionView } from "@/features/patient/tools/screens/ToolSessionView";
export { FieldEditor } from "@/features/therapeutic-tools/components/FieldEditor";
export { ProfessionalPatientTools } from "@/features/professional/tools/screens/ProfessionalPatientTools";
export { ToolAssignmentForm } from "@/features/professional/tools/components/ToolAssignmentForm";

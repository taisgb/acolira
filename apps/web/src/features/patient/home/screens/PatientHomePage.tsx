"use client";
import type { User } from "@/lib/types";
import { PatientHomeScreen } from "@/features/patient/home/screens/PatientHome";
import { Records } from "@/features/patient/emotional-history/components/Records";
export function PatientHome({ user }: { user: User }) {
  return <PatientHomeScreen user={user} recentRecords={<Records compact />} />;
}

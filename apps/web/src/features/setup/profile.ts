import { EXAMS } from '@app/core';
import type { Session } from '@supabase/supabase-js';
import { useAccount } from '@/lib/account';
import { supabase } from '@/lib/supabase';

export type Exam = 'step1' | 'step2ck' | 'step3' | 'mrcpch';
export const STUDY_EXAMS = { step1: EXAMS.step1, step2ck: EXAMS.step2ck, step3: EXAMS.step3, mrcpch: EXAMS.mrcpch } as const;

export type Profile = {
  display_name: string;
  whatsapp: string;
  student_origin: 'pk' | 'intl';
  country: string;
  college: string;
  exam: Exam;
  class_year?: string; // optional: profiles saved before 0.3.4 have none
};

export const CLASS_YEARS = ['1st year', '2nd year', '3rd year', '4th year', 'Final year', 'House job', 'Graduate'];

/** The setup answers kept on the Supabase account (user_metadata), or undefined before setup. */
export function profileOf(session: Session | null | undefined): Profile | undefined {
  const m = session?.user.user_metadata;
  return m?.setup_done && m.exam in STUDY_EXAMS ? (m as Profile) : undefined;
}

export async function saveProfile(profile: Profile) {
  if (!supabase) return;
  const { error } = await supabase.auth.updateUser({ data: { ...profile, setup_done: true } });
  if (error) throw error;
  // A new token carries the new exam, which decides the banks the server opens; then check in to get them.
  await supabase.auth.refreshSession();
  void useAccount.getState().checkin(); // puts the student in the admin's directory now
}

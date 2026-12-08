import type { Session } from '@supabase/supabase-js';
import { EXAMS } from '@usmle/core';
import { useAccount } from '@/lib/account';
import { supabase } from '@/lib/supabase';

export type Exam = 'step1' | 'step2ck' | 'step3';
export const STUDY_EXAMS = { step1: EXAMS.step1, step2ck: EXAMS.step2ck, step3: EXAMS.step3 } as const;

export type Profile = {
  display_name: string;
  whatsapp: string;
  student_origin: 'pk' | 'intl';
  country: string;
  college: string;
  exam: Exam;
};

/** The setup answers kept on the Supabase account (user_metadata), or undefined before setup. */
export function profileOf(session: Session | null | undefined): Profile | undefined {
  const m = session?.user.user_metadata;
  return m?.setup_done && m.exam in STUDY_EXAMS ? (m as Profile) : undefined;
}

export async function saveProfile(profile: Profile) {
  if (!supabase) return;
  const { error } = await supabase.auth.updateUser({ data: { ...profile, setup_done: true } });
  if (error) throw error;
  void useAccount.getState().checkin(); // puts the student in the admin's directory now
}

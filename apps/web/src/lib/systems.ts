/**
 * Some imported banks glue the topic onto the system: "Neurology (Disorders of peripheral nerves and muscles)". That gives
 * hundreds of "systems". In such a bank (more than MANY systems) the last bracket becomes the topic.
 */
const MANY = 60;
export function tidySystems<T extends { system: string; topic?: string }>(questions: T[]): T[] {
  if (new Set(questions.map(q => q.system)).size <= MANY) return questions;
  return questions.map(q => {
    const m = q.topic ? null : /^(.+?) \(([^()]+)\)$/.exec(q.system);
    return m ? { ...q, system: m[1], topic: m[2] } : q;
  });
}

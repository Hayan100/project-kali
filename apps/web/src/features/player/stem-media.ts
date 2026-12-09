import type { Question } from '@app/core';

// Some imported stems say "Media 1" where the source had a player, while the file itself was filed under the
// explanation next to teaching videos whose titles give the answer away (UWorld Step 1 Q2096: the stem's heart
// sound is the only audio among "Exhibit 2-8"). Only the clip the stem names moves up: the one labelled
// "Media N", else the Nth audio clip. A video moves up only when the question has no other clips to confuse it with.
export const MEDIA_REF = /^(?:media|audio|video) (\d+)$/i;
export function stemMedia(question: Question) {
  const refs = [...new Set([...question.stem_html.matchAll(/\b(?:media|audio|video) (\d+)\b/gi)].map(m => Number(m[1])))];
  const media = (question.images ?? []).filter(img => img.mediaType && !img.inlineId);
  const audio = media.filter(img => img.mediaType === 'audio');
  return new Map(
    refs.flatMap(n => {
      const img =
        media.find(i => MEDIA_REF.exec(i.label.trim())?.[1] === String(n)) ??
        audio[n - 1] ??
        (media.length <= refs.length ? media[n - 1] : undefined);
      return img ? [[img, n] as const] : [];
    }),
  );
}

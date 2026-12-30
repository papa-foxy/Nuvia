/** Server-only: reads the activities shown in a screenshot with Gemini. */
import { activityScreenshotPrompt, normalizeScreenshotActivities, type ScreenshotActivity } from '@/lib/activity-screenshot';
import { geminiGenerate } from '@/lib/server/gemini';

/** Null when the AI could not answer; an empty list when no workout is shown. */
export async function readActivityScreenshot(params: {
  imageBase64: string;
  mimeType: string;
  today: string;
  weightKg: number;
}): Promise<ScreenshotActivity[] | null> {
  const weekday = new Date(`${params.today}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const text = await geminiGenerate({
    contents: [
      {
        parts: [
          { text: activityScreenshotPrompt(params.today, weekday) },
          { inlineData: { mimeType: params.mimeType, data: params.imageBase64 } },
        ],
      },
    ],
    generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    timeoutMs: 20_000,
    task: 'activity-screenshot',
  });
  if (!text) return null;
  try {
    const json = JSON.parse(text.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, ''));
    return normalizeScreenshotActivities(json, params);
  } catch {
    return null;
  }
}

import { handleSchedule } from '@vercel/schedules';
import { runCronTick } from '../lib/app.js';

/**
 * Scheduled tick (vercel.json "schedules" -> "api/cron").
 * Vercel's scheduler invokes this private function; no public URL.
 */
export const POST = handleSchedule(async () => {
  const r = await runCronTick();
  console.log('[ReelPostPro] cron tick:', JSON.stringify(r));
});

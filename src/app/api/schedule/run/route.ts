import { NextResponse } from "next/server";
import {
  ensureScheduleWorkerStarted,
  runDueScheduledJobs,
} from "@/lib/schedule-runner";

export async function GET() {
  ensureScheduleWorkerStarted();
  const result = await runDueScheduledJobs();
  return NextResponse.json({
    ok: true,
    ...result,
    at: new Date().toISOString(),
  });
}

export async function POST() {
  ensureScheduleWorkerStarted();
  const result = await runDueScheduledJobs();
  return NextResponse.json({
    ok: true,
    ...result,
    at: new Date().toISOString(),
  });
}

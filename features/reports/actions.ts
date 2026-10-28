"use server";

import { revalidatePath } from "next/cache";

import { IdParams, parseWith, runAction, type ApiResult } from "@/lib/utils/api";

import { createReport, retryReport } from "./commands";
import { CreateReportBody, RetryReportBody } from "./schemas";

type Result<F extends (...args: never[]) => Promise<unknown>> = Promise<
  ApiResult<Awaited<ReturnType<F>>>
>;

export async function createReportAction(input: CreateReportBody): Result<typeof createReport> {
  return runAction(async () => {
    const result = await createReport(parseWith(CreateReportBody, input));
    revalidatePath(`/reports/${result.report.id}`);
    return result;
  });
}

export async function retryReportAction(
  reportId: string,
  sectionIds?: readonly string[],
): Result<typeof retryReport> {
  return runAction(async () => {
    const id = parseWith(IdParams, { id: reportId }).id;
    const result = await retryReport(
      id,
      parseWith(RetryReportBody, sectionIds ? { sectionIds } : {}),
    );
    revalidatePath(`/reports/${id}`);
    return result;
  });
}

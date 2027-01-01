export function isNonRetryableWorkflowError(err: unknown): boolean {
  const msg = String((err as any)?.message ?? err ?? "");
  return /violates foreign key constraint|violates not-null constraint|violates check constraint|invalid input syntax|permission denied for table|relation .* does not exist/i.test(msg);
}

export function toWorkflowStepError(err: unknown): Error {
  const msg = String((err as any)?.message ?? err ?? "");
  if (isNonRetryableWorkflowError(err)) {
    const e = new Error(`permanent_workflow_error:${msg}`);
    (e as any).name = "NonRetryableError";
    (e as any).nonRetryable = true;
    return e;
  }
  return err instanceof Error ? err : new Error(msg);
}

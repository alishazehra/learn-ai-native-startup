// Minimal Workflow types for Step 19 (real API shape) when cloudflare:workers module typing
// doesn't expose WorkflowEntrypoint in this project's TS config. No type weakening.

declare module "cloudflare:workers" {
  export interface WorkflowEvent<T = unknown> {
    payload: Readonly<T>;
    timestamp: Date;
    instanceId: string;
  }

  export interface WorkflowStep {
    do<T>(name: string, callback: () => Promise<T>): Promise<T>;
    do<T>(name: string, config: unknown, callback: () => Promise<T>): Promise<T>;
    sleep(name: string, duration: string | number): Promise<void>;
    waitForEvent<T = unknown>(
      name: string,
      options: { type: string; timeout?: string | number },
    ): Promise<{ payload: Readonly<T>; timestamp: Date; type: string }>;
  }

  export abstract class WorkflowEntrypoint<Env = unknown, Params = unknown> {
    protected ctx: ExecutionContext;
    protected env: Env;
    constructor(ctx: ExecutionContext, env: Env);
    abstract run(event: WorkflowEvent<Params>, step: WorkflowStep): Promise<unknown>;
  }
}

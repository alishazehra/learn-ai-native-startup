declare module "pg" {
  export class Pool {
    constructor(opts: { connectionString: string });
    query(text: string, params?: any[]): Promise<{ rows: any[] }>;
    end(): Promise<void>;
    connect(): Promise<{ query(text: string, params?: any[]): Promise<{ rows: any[] }>; release(): void }>;
  }
}

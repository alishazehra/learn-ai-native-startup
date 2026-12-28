import { neon } from "@neondatabase/serverless";
import { DurableObject } from "cloudflare:workers";

export class CompanyCounter extends DurableObject {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		ctx.storage.sql.exec(
			"CREATE TABLE IF NOT EXISTS counter (id TEXT PRIMARY KEY, value INTEGER NOT NULL)",
		);
	}

	increment(): number {
		const row = this.ctx.storage.sql
			.exec<{ value: number }>(
				"INSERT INTO counter (id, value) VALUES ('count', 1) ON CONFLICT(id) DO UPDATE SET value = value + 1 RETURNING value",
			)
			.one();
		return row.value;
	}
}

export default {
	async fetch(request, env, ctx): Promise<Response> {
		const url = new URL(request.url);

		if (url.pathname === "/hello") {
			return new Response("Hello from ledger-desk-toolkit!");
		}

		const segments = url.pathname.split("/");
		if (segments[1] === "count") {
			const company = segments[2];
			if (segments.length !== 3 || !company) {
				return new Response("Use /count/<company>", { status: 400 });
			}

			const id = ctx.exports.CompanyCounter.idFromName(`company:${company}`);
			const counter = ctx.exports.CompanyCounter.get(id);
			const count = await counter.increment();
			return Response.json({ company, count });
		}

		if (url.pathname === "/rows") {
			// Toolkit only: x-company-id is a test header. From step 20 on, the
			// company always comes from the signed-in user, never from a header.
			const companyId = request.headers.get("x-company-id") ?? "";
			const filterCompanyId = url.searchParams.get("company_id");
			const sql = neon(env.DATABASE_URL);
			const selectRows =
				filterCompanyId === null
					? sql`SELECT company_id, body FROM notes ORDER BY company_id, body`
					: sql`SELECT company_id, body FROM notes WHERE company_id = ${filterCompanyId} ORDER BY company_id, body`;
			const [, rows] = await sql.transaction([
				sql`SELECT set_config('app.company_id', ${companyId}, true)`,
				selectRows,
			]);
			return Response.json(rows);
		}

		return new Response("Not found", { status: 404 });
	},
} satisfies ExportedHandler<Env>;

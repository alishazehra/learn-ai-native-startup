import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";

it("responds on /hello", async () => {
	const response = await exports.default.fetch("https://example.com/hello");
	expect(response.status).toBe(200);
	expect(await response.text()).toBe("Hello from ledger-desk-toolkit!");
});

it("keeps each company's counter separate", async () => {
	const first = await exports.default.fetch("https://example.com/count/shop-a");
	expect(await first.json()).toEqual({ company: "shop-a", count: 1 });

	const second = await exports.default.fetch("https://example.com/count/shop-a");
	expect(await second.json()).toEqual({ company: "shop-a", count: 2 });

	const other = await exports.default.fetch("https://example.com/count/shop-b");
	expect(await other.json()).toEqual({ company: "shop-b", count: 1 });

	const stillOther = await exports.default.fetch("https://example.com/count/shop-a");
	expect(await stillOther.json()).toEqual({ company: "shop-a", count: 3 });
});

it("returns only shop-a rows when queried as shop-a", async () => {
	const response = await exports.default.fetch("https://example.com/rows", {
		headers: { "x-company-id": "shop-a" },
	});
	expect(await response.json()).toEqual([{ company_id: "shop-a", body: "First note for Shop A" }]);
});

it("returns nothing when shop-a filters for shop-b", async () => {
	const response = await exports.default.fetch("https://example.com/rows?company_id=shop-b", {
		headers: { "x-company-id": "shop-a" },
	});
	expect(await response.json()).toEqual([]);
});

it("returns nothing when no company is set", async () => {
	const response = await exports.default.fetch("https://example.com/rows");
	expect(await response.json()).toEqual([]);
});

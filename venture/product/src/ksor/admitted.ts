export type AdmittedRule = {
  path: string;
  sha256: string;
  status: "stable";
  audience: string[];
  admitted: string[];
};

export const KSOR_BUILD_ID = "sha256:7e7a94e760593225cec4da4c3142cd449d057f43d12d3aaeef94fd057c15e7d8" as const;
export const KSOR_BUILD_AS_OF = "2026-12-28T23:17:55.232Z" as const;

// Admitted rules from venture/ksor/build.lock.json (format 1). Only these rules may be used.
export const ADMITTED_RULES: AdmittedRule[] = [
  { path: "rules/01-business-expense-vs-owner-personal.md", sha256: "b5e6b3f2bb0179fe58a2fb80ba561c46236c36e234788472cd3c4adebbecf1f5", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/02-cash-sale-record.md", sha256: "b3f740ba0da5478abf47f53fc2bd4759acd4a91829386b5f4b3a3c006bfaf7ff", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/03-bank-line-match-bill.md", sha256: "90ecf0aae88171dd2bcd7cc1ae9932b66cd19b5e865abcf4794421bfcea28bf7", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/04-duplicate-bill.md", sha256: "0ec1919d6699e60379fd35ec99ffeba258c03360f8d2adb82ab11b1d0f75f216", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/05-supplier-payment-vs-purchase.md", sha256: "b9ec9d020ecfa46275aa669b38744e3e03378a49df538e6b6327df01744fd5c2", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/06-udhaar-customer-credit.md", sha256: "0fb7a328235ad2497cc9c6368c659e680654e94a9f819404dc0b05b4200bb195", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/07-udhaar-received.md", sha256: "6d53750714aaf747cbaac5e44e62f39b840db06d59a7aca9236be1e609060707", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/08-rent.md", sha256: "0c7875cf00c715e10b73fe8a7a01b08b3ee64c0830fd36bc6ad821abd51d1258", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/09-salary.md", sha256: "1c50720a030f8eba40fd88f26254557a207b0734d0ec1490a33a01d61f40d0ff", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/10-electricity-utility.md", sha256: "fc129a28a181a8370c6befea87876be829a6f8e4e300798fe3e30f327081386a", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/11-transport-delivery.md", sha256: "07cd8690bc95541a44184fb5317535426fffbab5cab202a72868dd4c5a2076d4", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/12-packaging.md", sha256: "ebc59eca8473e32c141ae0dd78766de1ee38b18b97744707a78f6bcf20a78a33", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/13-bank-charges.md", sha256: "849f18fad51ca3a3eac741ea216066a58710dafb21cd48f1f79d12b10ca4e2aa", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/14-loan-installment-split.md", sha256: "e169666e66f65486f75e96c6ea48dceb80f18a067df13792b7cf35bebda881ff", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/15-owner-drawing.md", sha256: "6ae1a66aea0049cc303dc9fa6a7a67426e227758f21139da5a9f357e2abb03e0", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/16-refund-return.md", sha256: "3a30c8bb7f8a4ad456372a0edb5c136ac2ce5986e0a32581380104b67b123779", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/17-discount.md", sha256: "50d5958d3dbb5827ce361eba1237f9343dde7d56e9e75de1af88464857d20411", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/18-missing-bill-mark-unclear.md", sha256: "037350b77dc4271ee70428a869e3570fa0eea98da2b86ef795129ba4ff9105e1", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/19-month-close-cutoff.md", sha256: "dad92c4d8bca1b6333b1b3fb99ba642c61bfd08e026124459e81aea1ab45fabb", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
  { path: "rules/20-never-post-unclear-item.md", sha256: "8e5906f3dc889a7b8d6ef174c480b65d4bd2cceccdb3110bc877d52fbf47a0c3", status: "stable", audience: ["ai-worker","reviewer"], admitted: ["ai-worker","reviewer"] },
];

export function isAdmittedRule(path: string): boolean {
  return ADMITTED_RULES.some((r) => r.path === path);
}

export function ruleRef(path: string) {
  const rule = ADMITTED_RULES.find((r) => r.path === path);
  if (!rule) throw new Error(`Rule not admitted: ${path}`);
  return { rule_document: rule.path, version: KSOR_BUILD_ID, rule_sha256: rule.sha256 };
}




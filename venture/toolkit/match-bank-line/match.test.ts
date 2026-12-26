import { describe, expect, it } from "vitest";

type BankLine = {
  amount: number;
  date: string;
  reference: string;
  currency: string;
};

type Transaction = {
  id: string;
  amount: number;
  date: string;
  reference: string;
  currency: string;
};

async function runMatch(bankLine: BankLine, transactions: Transaction[]) {
  const { matchBankLine } = await import("./match");
  return matchBankLine(bankLine, transactions);
}

describe("matchBankLine", () => {
  it("(1) normal match: matches one transaction with the same amount and date", async () => {
    const bankLine: BankLine = {
      amount: 125,
      date: "2026-03-10",
      reference: "DEP-1001",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-1",
        amount: 125,
        date: "2026-03-10",
        reference: "DEP-1001",
        currency: "USD",
      },
    ];

    expect(await runMatch(bankLine, transactions)).toEqual({
      status: "matched",
      transactionId: "txn-1",
    });
  });

  it("(2) no match: the amount matches nothing", async () => {
    const bankLine: BankLine = {
      amount: 64,
      date: "2026-03-11",
      reference: "",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-2",
        amount: 46,
        date: "2026-03-11",
        reference: "",
        currency: "USD",
      },
    ];

    expect(await runMatch(bankLine, transactions)).toEqual({
      status: "no_match",
    });
  });

  it("(3) two possible matches: returns ambiguous with both transaction ids", async () => {
    const bankLine: BankLine = {
      amount: -75,
      date: "2026-03-12",
      reference: "",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-3a",
        amount: -75,
        date: "2026-03-12",
        reference: "",
        currency: "USD",
      },
      {
        id: "txn-3b",
        amount: -75,
        date: "2026-03-12",
        reference: "",
        currency: "USD",
      },
    ];

    const result = await runMatch(bankLine, transactions);

    expect(result.status).toBe("ambiguous");
    if (result.status === "ambiguous") {
      expect(result.transactionIds).toHaveLength(2);
      expect(result.transactionIds).toEqual(
        expect.arrayContaining(["txn-3a", "txn-3b"]),
      );
    }
  });

  it("(4) split payment: transactions adding up to the bank line do not match", async () => {
    const bankLine: BankLine = {
      amount: -100,
      date: "2026-03-13",
      reference: "",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-4a",
        amount: -60,
        date: "2026-03-13",
        reference: "",
        currency: "USD",
      },
      {
        id: "txn-4b",
        amount: -40,
        date: "2026-03-13",
        reference: "",
        currency: "USD",
      },
    ];

    expect(await runMatch(bankLine, transactions)).toEqual({
      status: "no_match",
    });
  });

  it("(5) refund: a negative bank line matches a negative transaction of the same amount", async () => {
    const bankLine: BankLine = {
      amount: -35,
      date: "2026-03-14",
      reference: "RF-005",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-5",
        amount: -35,
        date: "2026-03-14",
        reference: "RF-005",
        currency: "USD",
      },
    ];

    expect(await runMatch(bankLine, transactions)).toEqual({
      status: "matched",
      transactionId: "txn-5",
    });
  });

  it("(6) other currency: same amount in USD and PKR does not match", async () => {
    const bankLine: BankLine = {
      amount: -150,
      date: "2026-03-15",
      reference: "PAY-006",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-6",
        amount: -150,
        date: "2026-03-15",
        reference: "PAY-006",
        currency: "PKR",
      },
    ];

    expect(await runMatch(bankLine, transactions)).toEqual({
      status: "no_match",
    });
  });

  it("(7) date too far: same amount 10 days apart does not match", async () => {
    const bankLine: BankLine = {
      amount: 82,
      date: "2026-03-01",
      reference: "",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-7",
        amount: 82,
        date: "2026-03-11",
        reference: "",
        currency: "USD",
      },
    ];

    expect(await runMatch(bankLine, transactions)).toEqual({
      status: "no_match",
    });
  });

  it("(8) reference wins: matches the same-amount transaction with the bank line's reference", async () => {
    const bankLine: BankLine = {
      amount: -210,
      date: "2026-03-20",
      reference: "REF-888",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-8a",
        amount: -210,
        date: "2026-03-20",
        reference: "REF-111",
        currency: "USD",
      },
      {
        id: "txn-8b",
        amount: -210,
        date: "2026-03-18",
        reference: "REF-888",
        currency: "USD",
      },
    ];

    expect(await runMatch(bankLine, transactions)).toEqual({
      status: "matched",
      transactionId: "txn-8b",
    });
  });

  it("(9) reference mismatch: only a transaction with the bank line's reference can match", async () => {
    const bankLine: BankLine = {
      amount: -125,
      date: "2026-03-21",
      reference: "REF-999",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-9",
        amount: -125,
        date: "2026-03-21",
        reference: "REF-111",
        currency: "USD",
      },
    ];

    expect(await runMatch(bankLine, transactions)).toEqual({
      status: "no_match",
    });
  });

  it("(10) invalid date: 2026-02-30 returns no_match and never rolls over", async () => {
    const bankLine: BankLine = {
      amount: -50,
      date: "2026-02-30",
      reference: "",
      currency: "USD",
    };
    const transactions: Transaction[] = [
      {
        id: "txn-10",
        amount: -50,
        date: "2026-03-02",
        reference: "",
        currency: "USD",
      },
    ];

    expect(await runMatch(bankLine, transactions)).toEqual({
      status: "no_match",
    });
  });
});

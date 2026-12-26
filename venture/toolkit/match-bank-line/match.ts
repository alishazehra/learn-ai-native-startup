export type BankLine = {
  amount: number;
  date: string;
  reference: string;
  currency: string;
};

export type Transaction = {
  id: string;
  amount: number;
  date: string;
  reference: string;
  currency: string;
};

export type MatchResult =
  | { status: "matched"; transactionId: string }
  | { status: "no_match" }
  | { status: "ambiguous"; transactionIds: string[] };

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_DATE_DIFFERENCE_DAYS = 3;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(date: string): number | null {
  if (!ISO_DATE.test(date)) {
    return null;
  }
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(timestamp)) {
    return null;
  }
  const roundTrip = new Date(timestamp).toISOString().slice(0, 10);
  return roundTrip === date ? timestamp : null;
}

function isWithinThreeDays(left: string, right: string): boolean {
  const leftTimestamp = parseDate(left);
  const rightTimestamp = parseDate(right);
  if (leftTimestamp === null || rightTimestamp === null) {
    return false;
  }
  const difference = Math.abs(leftTimestamp - rightTimestamp);
  return difference <= MAX_DATE_DIFFERENCE_DAYS * MILLISECONDS_PER_DAY;
}

export function matchBankLine(
  bankLine: BankLine,
  transactions: Transaction[],
): MatchResult {
  const candidates = transactions.filter(
    (transaction) =>
      transaction.amount === bankLine.amount &&
      transaction.currency === bankLine.currency &&
      (bankLine.reference === "" ||
        transaction.reference === bankLine.reference) &&
      isWithinThreeDays(bankLine.date, transaction.date),
  );

  const [firstMatch, secondMatch] = candidates;
  if (!firstMatch) {
    return { status: "no_match" };
  }
  if (secondMatch) {
    return {
      status: "ambiguous",
      transactionIds: candidates.map((transaction) => transaction.id),
    };
  }
  return { status: "matched", transactionId: firstMatch.id };
}

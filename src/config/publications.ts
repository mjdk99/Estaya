// Only add approved, public data. Leave unknown figures absent.
export const directors: { name: string; role: string }[] = [];
export const reports: { title: string; url: string }[] = [];
export const stories: { title: string; story: string; quote: string; attribution: string }[] = [];
export const periods: {
  period: string; donations: number; requestedUnits: number;
  fulfilledUnits: number; shippedUnits: number; partners: number; methodology: string;
}[] = [];

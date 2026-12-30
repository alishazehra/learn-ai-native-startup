import type { DsorPort } from "./port";

export type CompanyDsorSettings = { dsor_adapter: "native-neon" | "fake" };

export function selectDsorAdapter(settings: CompanyDsorSettings, adapters: { native: DsorPort; fake: DsorPort }): DsorPort {
  if (settings.dsor_adapter === "fake") return adapters.fake;
  return adapters.native;
}

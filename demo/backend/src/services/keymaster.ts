import { Keymaster, KeymasterConfig } from "@selfidhq/siwys-api-js";

export async function startKeymaster(config: KeymasterConfig): Promise<void> {
  Keymaster.initialize(config);
  await Keymaster.start();
}

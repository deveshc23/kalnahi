import { getEnv } from "@/lib/env";
import { createMockSarvamAdapters } from "./mock";
import { createLiveSarvamAdapters } from "./live";
import type { SarvamAdapterSuite } from "./types";

let mockSuite: SarvamAdapterSuite | null = null;
let liveSuite: SarvamAdapterSuite | null = null;

/**
 * Single MOCK_MODE switch boundary for the entire application.
 * Routes and domain services NEVER inspect process.env.MOCK_MODE directly.
 */
export function getSarvamAdapters(): SarvamAdapterSuite {
  if (getEnv().effectiveMockMode) {
    if (!mockSuite) mockSuite = createMockSarvamAdapters();
    return mockSuite;
  }
  if (!liveSuite) liveSuite = createLiveSarvamAdapters();
  return liveSuite;
}

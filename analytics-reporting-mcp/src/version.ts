import { readFileSync } from 'node:fs';
import { z } from 'zod';

export const serverVersionSchema = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
});

export type ServerVersion = z.infer<typeof serverVersionSchema>;

// The release build writes the released version into package.json, so the
// version always matches the image tag and the chart's appVersion.
const PACKAGE_JSON_URL = new URL('../package.json', import.meta.url);

export function readServerVersion(packageJsonUrl: URL = PACKAGE_JSON_URL): ServerVersion {
  const packageJson: unknown = JSON.parse(readFileSync(packageJsonUrl, 'utf8'));
  const { name, version } = serverVersionSchema.parse(packageJson);
  return { name, version };
}

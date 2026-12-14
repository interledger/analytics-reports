import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readServerVersion } from '../src/version.js';
import { writeTempFile } from './helpers.js';

describe('readServerVersion', () => {
  it('reads the name and version of the package', () => {
    expect(readServerVersion().name).toBe('analytics-reporting-mcp');
  });

  it('reads the version the release build wrote into package.json', () => {
    const path = writeTempFile('package.json', '{"name":"x","version":"1.4.2","private":true}');
    expect(readServerVersion(pathToFileURL(path))).toEqual({ name: 'x', version: '1.4.2' });
  });
});

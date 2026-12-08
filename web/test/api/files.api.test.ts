import { ARTEMIS_API_PATHS } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { fileIdOf } from '../../src/api/files.api';

describe('a file of a conversation', () => {
  it('is known by its content’s address, as a message gives it', () => {
    expect(fileIdOf(fillPath(ARTEMIS_API_PATHS.fileContent, { fileId: 'file-1' }))).toBe('file-1');
    expect(fileIdOf('https://example.org/plan.csv')).toBeUndefined();
    expect(fileIdOf(fillPath(ARTEMIS_API_PATHS.fileContent, { fileId: '' }))).toBeUndefined();
  });
});

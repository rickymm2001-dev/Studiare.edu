import { describe, expect, it } from 'vitest';
import { templateKeys } from './templateKeys';

describe('templateKeys', () => {
  it('en pregrado no ofrece el caso clínico', () => {
    expect(templateKeys(true)).not.toContain('clinicalCase');
    expect(templateKeys(true)).toContain('class');
  });
  it('en el ENARM conserva todas', () => {
    expect(templateKeys(false)).toEqual(['blank', 'class', 'clinicalCase', 'topicSummary']);
  });
});

import type { ValidationError } from '@nestjs/common';
import { flattenValidationErrors } from './validation';

describe('flattenValidationErrors', () => {
  it('convierte restricciones en issues snake_case, con campos anidados y sin valores', () => {
    const errors = [
      { property: 'sessionSize', value: 99, constraints: { max: 'must not be greater than 20' }, children: [] },
      { property: 'extra', value: 'secreto', constraints: { whitelistValidation: 'should not exist' }, children: [] },
      {
        property: 'preferences',
        children: [{ property: 'reminderLocalTime', constraints: { isNotEmpty: 'x' }, children: [] }],
      },
    ] as unknown as ValidationError[];
    expect(flattenValidationErrors(errors)).toEqual([
      { field: 'sessionSize', issue: 'max' },
      { field: 'extra', issue: 'unknown_field' },
      { field: 'preferences.reminderLocalTime', issue: 'is_not_empty' },
    ]);
  });
});

'use strict';
const {
  hasPermission, hasAllPermissions, hasAnyPermission, missingPermissions,
} = require('../src/services/permissionEngine');

const granted = ['users.read', 'users.create'];

describe('hasPermission', () => {
  test('true when the permission is granted', () => {
    expect(hasPermission(granted, 'users.read')).toBe(true);
  });

  test('false when it is not granted', () => {
    expect(hasPermission(granted, 'users.delete')).toBe(false);
  });

  test('exact match only: no prefix, wildcard or case folding', () => {
    expect(hasPermission(granted, 'users')).toBe(false);
    expect(hasPermission(granted, 'users.*')).toBe(false);
    expect(hasPermission(granted, 'Users.Read')).toBe(false);
  });

  test.each([[undefined], [null], ['users.read'], [{}]])('non-array grant list %p denies', (bad) => {
    expect(hasPermission(bad, 'users.read')).toBe(false);
  });

  test.each([[undefined], [null], [42], [['users.read']]])('non-string required permission %p denies', (bad) => {
    expect(hasPermission(granted, bad)).toBe(false);
  });
});

describe('hasAllPermissions / hasAnyPermission', () => {
  test('all: true only when every permission is granted', () => {
    expect(hasAllPermissions(granted, ['users.read', 'users.create'])).toBe(true);
    expect(hasAllPermissions(granted, ['users.read', 'users.delete'])).toBe(false);
  });

  test('all: empty requirement is trivially true, non-array is false', () => {
    expect(hasAllPermissions(granted, [])).toBe(true);
    expect(hasAllPermissions(granted, 'users.read')).toBe(false);
  });

  test('any: true when at least one is granted', () => {
    expect(hasAnyPermission(granted, ['users.delete', 'users.read'])).toBe(true);
    expect(hasAnyPermission(granted, ['users.delete', 'roles.manage'])).toBe(false);
  });

  test('any: empty requirement and non-array are false', () => {
    expect(hasAnyPermission(granted, [])).toBe(false);
    expect(hasAnyPermission(granted, undefined)).toBe(false);
  });
});

describe('missingPermissions', () => {
  test('lists what is missing, in order', () => {
    expect(missingPermissions(granted, ['users.read', 'roles.manage', 'users.delete']))
      .toEqual(['roles.manage', 'users.delete']);
  });

  test('empty when everything is granted', () => {
    expect(missingPermissions(granted, ['users.read'])).toEqual([]);
  });

  test('throws when required is not an array', () => {
    expect(() => missingPermissions(granted, 'users.read')).toThrow(TypeError);
  });
});
'use strict';

// Loads src/config/env.js fresh with a given MONGO_MAX_POOL_SIZE.
function load(value) {
  const saved = process.env.MONGO_MAX_POOL_SIZE;
  if (value === null) delete process.env.MONGO_MAX_POOL_SIZE;
  else process.env.MONGO_MAX_POOL_SIZE = value;
  try {
    let cfg;
    jest.isolateModules(() => {
      cfg = require('../src/config/env');
    });
    return cfg;
  } finally {
    if (saved === undefined) delete process.env.MONGO_MAX_POOL_SIZE;
    else process.env.MONGO_MAX_POOL_SIZE = saved;
  }
}

describe('config: MONGO_MAX_POOL_SIZE', () => {
  test('valid value is used', () => {
    expect(load('30').maxPoolSize).toBe(30);
  });

  test('default is 20 when not set', () => {
    expect(load(null).maxPoolSize).toBe(20);
  });

  test.each(['0', 'abc'])('%s falls back to the default of 20', (value) => {
    expect(load(value).maxPoolSize).toBe(20);
  });

  test.each(['-5', '501', '2.5'])('%s is rejected at startup', (value) => {
    expect(() => load(value)).toThrow();
  });
});
'use strict';
/**
 * The frontend keeps its own copy of the permission and built-in role names. The backend decides
 * what is allowed, but a copy that differs would offer wrong options, so a change must be made in both.
 */
const { readFileSync } = require('fs');
const path = require('path');
const { ALL_PERMISSIONS, OWNER_ONLY_PERMISSIONS, BUILT_IN_ROLES } = require('../src/models/role.model');

const PAGES = path.join(__dirname, '../../frontend/src/pages');

/** Reads `const NAME = ["a", "b"];` from a page. The order does not matter. */
function listIn(page, name) {
  const match = new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(readFileSync(path.join(PAGES, page), 'utf8'));
  if (!match) throw new Error(`${name} was not found in ${page}. If it moved, update this test.`);
  return [...match[1].matchAll(/["']([^"']+)["']/g)].map((m) => m[1]).sort();
}

test.each([
  ['Roles.jsx', 'ALL_PERMISSIONS', ALL_PERMISSIONS],
  ['Roles.jsx', 'OWNER_ONLY_PERMISSIONS', OWNER_ONLY_PERMISSIONS],
  ['Roles.jsx', 'BUILT_IN_ROLES', BUILT_IN_ROLES],
  ['Users.jsx', 'BUILT_IN_ROLES', BUILT_IN_ROLES],
])('%s: %s matches role.model.js', (page, name, expected) => {
  expect(listIn(page, name)).toEqual([...expected].sort());
});

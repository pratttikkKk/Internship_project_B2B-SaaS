'use strict';
const AppError = require('../utils/AppError');
const { getUserModel } = require('../models/user.model');
const { getRoleModel, BUILT_IN_ROLES } = require('../models/role.model');
const { hasAllPermissions, getEffectivePermissions } = require('./permissionEngine');
const { withUserLimitLock, withRoleLock } = require('./ownerLock');

/**
 * The rules for giving someone a role. `db` is the tenant's connection and `actor` is whoever
 * gives the role: { role, permissions }.
 *
 * Lock order: the role lock (givingRole) is always taken outside the user limit lock
 * (createWithinLimit). The other way round could deadlock. Neither may be taken twice in one call.
 */

/**
 * Anti-escalation rule: an actor may create, assign, modify or delete a user holding
 * `roleName` only if the actor already has every permission that role grants.
 * With the default roles: owners manage everyone, admins manage admins and members.
 * A custom role never reaches owners, even in a tenant whose stored owner role is not stronger.
 */
async function assertCanActOnRole({ db, actor }, roleName, action) {
  const rolePermissions = await getEffectivePermissions(db, roleName);
  const customRoleOnOwner = roleName === 'owner' && !BUILT_IN_ROLES.includes(actor.role);
  if (customRoleOnOwner || !hasAllPermissions(actor.permissions, rolePermissions)) {
    throw new AppError(403, 'FORBIDDEN', `You cannot ${action} a user with the ${roleName} role`);
  }
}

/** A role can be assigned only if it is built-in or exists in this tenant's own roles collection. */
async function assertRoleExists(db, roleName) {
  if (BUILT_IN_ROLES.includes(roleName)) return;
  const exists = await getRoleModel(db).exists({ name: roleName });
  if (!exists) {
    const message = `Role does not exist in this workspace: ${roleName}`;
    throw new AppError(400, 'ROLE_NOT_FOUND', message, [{ field: 'role', message }]);
  }
}

/** Refuses a role that does not exist or that the actor may not give. */
async function assertCanGiveRole({ db, actor }, roleName, action) {
  await assertRoleExists(db, roleName);
  await assertCanActOnRole({ db, actor }, roleName, action);
}

/**
 * Runs `save` once the actor may give `roleName` to a user. A custom role can be changed or
 * deleted meanwhile, so for those the check and the save happen under the role lock.
 */
async function givingRole({ db, actor }, roleName, action, save) {
  const checkAndSave = async () => {
    await assertCanGiveRole({ db, actor }, roleName, action);
    return save();
  };
  return BUILT_IN_ROLES.includes(roleName) ? checkAndSave() : withRoleLock(db, checkAndSave);
}

/** Refuses when the workspace is full. No `maxUsers` means no limit. Only reliable inside createWithinLimit. */
async function assertBelowUserLimit({ db, maxUsers }) {
  if (Number.isInteger(maxUsers) && (await getUserModel(db).countDocuments()) >= maxUsers) {
    throw new AppError(403, 'USER_LIMIT_REACHED', 'Subscription user limit reached');
  }
}

/** Runs `create`, which adds one user, without letting simultaneous requests exceed the limit. */
async function createWithinLimit({ db, maxUsers }, create) {
  if (!Number.isInteger(maxUsers)) return create();
  return withUserLimitLock(db, async () => {
    await assertBelowUserLimit({ db, maxUsers });
    return create();
  });
}

module.exports = {
  assertRoleExists,
  assertCanActOnRole,
  assertCanGiveRole,
  givingRole,
  assertBelowUserLimit,
  createWithinLimit,
};

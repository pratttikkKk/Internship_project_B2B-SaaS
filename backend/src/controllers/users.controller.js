'use strict';
const AppError = require('../utils/AppError');
const { getUserModel } = require('../models/user.model');
const { getInvitationModel, invitationIdFor } = require('../models/invitation.model');
const { withOwnerLock } = require('../services/ownerLock');
const {
  assertCanActOnRole, assertCanGiveRole, givingRole, assertBelowUserLimit, createWithinLimit,
} = require('../services/roleAssignment');
const { hashPassword } = require('../utils/password');
const { validateCreateUser, validateUpdateUser, validateObjectId, validatePagination } = require('../utils/validators');

/** What the role rules need to know about the signed-in user. */
const actingUser = (req) => ({ db: req.db, actor: req.user });

/**
 * Someone can be invited and then added directly. That invitation cannot be accepted while the
 * account exists, but would work again once the email is free, so it goes first.
 */
const endInvitation = (db, email) => getInvitationModel(db).deleteOne({ _id: invitationIdFor(email) });

/** Refuses to remove the last active owner. Only reliable inside withOwnerLock. */
async function assertAnotherActiveOwner(User, targetId) {
  const others = await User.countDocuments({ role: 'owner', status: 'active', _id: { $ne: targetId } });
  if (others < 1) {
    throw new AppError(409, 'LAST_OWNER', 'The workspace must keep at least one active owner');
  }
}

/**
 * Matches the target only while it still has the role and status the checks were made on, so
 * a user promoted in the meantime is never changed under the rules for their old role.
 */
function unchanged(target) {
  // A value Mongoose filled in from the schema default is not in the database: null matches that.
  const stored = (field) => (target.$isDefault(field) ? null : target[field]);
  return { _id: target._id, role: stored('role'), status: stored('status') };
}

async function throwTargetChanged(User, target) {
  if (!(await User.exists({ _id: target._id }))) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  throw new AppError(409, 'USER_CHANGED', 'This user was changed by someone else. Please try again.');
}

async function findTargetUser(User, rawId) {
  const id = validateObjectId(rawId);
  const user = await User.findById(id);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return user;
}

async function listUsers(req, res) {
  const { limit, skip } = validatePagination(req.query);
  const User = getUserModel(req.db);
  const [items, total] = await Promise.all([
    // _id decides between users created at the same moment, so pages never overlap.
    User.find().sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
    User.countDocuments(),
  ]);
  res.json({ success: true, data: items, meta: { total, limit, skip } });
}

async function createUser(req, res) {
  const { password, ...data } = validateCreateUser(req.body);
  const role = data.role || 'member';
  const User = getUserModel(req.db);
  const limit = { db: req.db, maxUsers: req.tenant.subscription?.maxUsers };

  // Refuse early, before the expensive hash. Both checks are repeated when saving.
  await assertCanGiveRole(actingUser(req), role, 'create');
  await assertBelowUserLimit(limit);

  const passwordHash = await hashPassword(password);
  const create = () => User.create({ ...data, role, passwordHash });
  const user = await givingRole(actingUser(req), role, 'create', () => createWithinLimit(limit, create));
  res.status(201).json({ success: true, data: user }); // toJSON strips passwordHash
}

async function getUser(req, res) {
  const user = await findTargetUser(getUserModel(req.db), req.params.id);
  res.json({ success: true, data: user });
}

async function updateUser(req, res) {
  validateObjectId(req.params.id);
  const { password, ...changes } = validateUpdateUser(req.body); // validate input before touching the DB
  const User = getUserModel(req.db);
  const target = await findTargetUser(User, req.params.id);

  const roleChanges = changes.role !== undefined && changes.role !== target.role;
  const statusChanges = changes.status !== undefined && changes.status !== target.status;
  const isSelf = String(target._id) === req.user.id;
  if (isSelf && (roleChanges || statusChanges)) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot change your own role or status');
  }
  // That endpoint asks for the current password; allowing it here would let a stolen session skip that.
  if (isSelf && password !== undefined) {
    throw new AppError(403, 'FORBIDDEN', 'Use POST /api/auth/password to change your own password');
  }

  await assertCanActOnRole(actingUser(req), target.role, 'modify');
  if (roleChanges) await assertCanGiveRole(actingUser(req), changes.role, 'assign');

  const losesActiveOwner = target.role === 'owner' && target.status === 'active'
    && ((roleChanges && changes.role !== 'owner') || (statusChanges && changes.status !== 'active'));

  const update = { $set: { ...changes } };
  if (password !== undefined) update.$set.passwordHash = await hashPassword(password);
  // Ends all existing sessions, in the same write. For a deactivation this also keeps old
  // tokens dead if the user is activated again later.
  if (password !== undefined || (statusChanges && changes.status === 'inactive')) update.$inc = { tokenVersion: 1 };

  const write = async () => {
    if (changes.email !== undefined && changes.email !== target.email) await endInvitation(req.db, target.email);
    return User.findOneAndUpdate(unchanged(target), update, { returnDocument: 'after', runValidators: true });
  };
  const save = () => (losesActiveOwner
    ? withOwnerLock(req.db, async () => {
      await assertAnotherActiveOwner(User, target._id);
      return write();
    })
    : write());
  const updated = roleChanges ? await givingRole(actingUser(req), changes.role, 'assign', save) : await save();
  if (!updated) await throwTargetChanged(User, target);
  res.json({ success: true, data: updated });
}

async function deleteUser(req, res) {
  const User = getUserModel(req.db);
  const target = await findTargetUser(User, req.params.id);
  if (String(target._id) === req.user.id) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot delete your own account');
  }
  await assertCanActOnRole(actingUser(req), target.role, 'delete');

  const remove = async () => {
    await endInvitation(req.db, target.email);
    return User.deleteOne(unchanged(target));
  };
  const { deletedCount } = target.role === 'owner' && target.status === 'active'
    ? await withOwnerLock(req.db, async () => {
      await assertAnotherActiveOwner(User, target._id);
      return remove();
    })
    : await remove();
  if (!deletedCount) await throwTargetChanged(User, target);
  res.json({ success: true, data: { id: String(target._id) } });
}

module.exports = { listUsers, createUser, getUser, updateUser, deleteUser };

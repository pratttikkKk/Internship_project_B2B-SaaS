'use strict';
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { getUserModel } = require('../models/user.model');
const {
  getInvitationModel, invitationIdFor, createInvitationToken, hashInvitationToken,
} = require('../models/invitation.model');
const {
  assertCanActOnRole, givingRole, assertBelowUserLimit, createWithinLimit,
} = require('../services/roleAssignment');
const { hasPermission, getEffectivePermissions } = require('../services/permissionEngine');
const { hashPassword } = require('../utils/password');
const { validateInvitation, validateInvitationId, validateInvitationAcceptance } = require('../utils/validators');

const DUPLICATE_KEY = 11000;
const HOUR_MS = 60 * 60 * 1000;

const notFound = () => new AppError(404, 'INVITATION_NOT_FOUND', 'Invitation not found');
const noLongerValid = () => new AppError(410, 'INVITATION_INVALID', 'This invitation is no longer valid. Ask for a new one.');
const userLimit = (req) => ({ db: req.db, maxUsers: req.tenant.subscription?.maxUsers });

/** Invites an email address. The response is the only place the token is ever shown. */
async function createInvitation(req, res) {
  const { email, role } = validateInvitation(req.body);
  if (await getUserModel(req.db).exists({ email })) {
    throw new AppError(409, 'DUPLICATE', 'A user with this email already exists');
  }
  await assertBelowUserLimit(userLimit(req));

  const token = createInvitationToken();
  const save = async () => {
    const now = Date.now();
    const fields = {
      email,
      role,
      tokenHash: hashInvitationToken(token),
      invitedBy: req.user.id,
      expiresAt: new Date(now + config.invitationTtlHours * HOUR_MS),
    };
    try {
      // Matches only an expired invitation, which is replaced. If an open one exists the upsert
      // tries to insert the same _id and fails.
      return await getInvitationModel(req.db).findOneAndUpdate(
        { _id: invitationIdFor(email), expiresAt: { $lte: new Date(now) } },
        { $set: fields },
        { upsert: true, returnDocument: 'after', runValidators: true }
      );
    } catch (err) {
      if (err.code !== DUPLICATE_KEY) throw err;
      throw new AppError(409, 'INVITATION_EXISTS', 'This email already has an open invitation');
    }
  };
  const invitation = await givingRole({ db: req.db, actor: req.user }, role, 'invite', save);
  res.status(201).json({ success: true, data: { invitation, token } });
}

async function listInvitations(req, res) {
  const invitations = await getInvitationModel(req.db).find().sort({ updatedAt: -1 });
  const now = Date.now();
  res.json({ success: true, data: invitations.map((i) => ({ ...i.toJSON(), expired: i.expiresAt.getTime() <= now })) });
}

async function revokeInvitation(req, res) {
  const id = validateInvitationId(req.params.id);
  const Invitation = getInvitationModel(req.db);
  const invitation = await Invitation.findById(id).select('+tokenHash');
  if (!invitation) throw notFound();
  await assertCanActOnRole({ db: req.db, actor: req.user }, invitation.role, 'revoke the invitation of');

  // The hash makes sure this is still the invitation that was checked, not a newer one.
  const { deletedCount } = await Invitation.deleteOne({ _id: id, tokenHash: invitation.tokenHash });
  if (!deletedCount) throw notFound();
  res.json({ success: true, data: { id } });
}

/** The inviter as they are now, or null if they could not invite anyone any more. */
async function loadInviter(db, userId) {
  const inviter = await getUserModel(db).findById(userId);
  if (!inviter || inviter.status !== 'active') return null;
  const permissions = await getEffectivePermissions(db, inviter.role);
  return hasPermission(permissions, 'users.create') ? { role: inviter.role, permissions } : null;
}

/**
 * Uses up the invitation and creates its user. Deleting comes first and is atomic, so a token can
 * never create two users. If the server stops in between the invitation is lost, which is safer
 * than a token that still works.
 */
async function claimAndCreateUser(db, { _id, tokenHash, role }, { name, passwordHash }) {
  const Invitation = getInvitationModel(db);
  const claimed = await Invitation.findOneAndDelete({ _id, tokenHash, role, expiresAt: { $gt: new Date() } })
    .select('+tokenHash').lean();
  if (!claimed) throw notFound(); // used or revoked a moment ago
  try {
    return await getUserModel(db).create({ name, email: claimed.email, role: claimed.role, passwordHash });
  } catch (err) {
    // Put it back exactly as it was, unless the email has an account and can never accept it.
    if (err.code !== DUPLICATE_KEY) await Invitation.collection.insertOne(claimed).catch(() => {});
    throw err;
  }
}

/** Public. Whoever holds the token chooses a name and password; everything else is in the invitation. */
async function acceptInvitation(req, res) {
  const { token, name, password } = validateInvitationAcceptance(req.body);
  const tokenHash = hashInvitationToken(token);
  const invitation = await getInvitationModel(req.db).findOne({ tokenHash });
  if (!invitation) throw notFound();
  if (invitation.expiresAt.getTime() <= Date.now()) {
    throw new AppError(410, 'INVITATION_EXPIRED', 'This invitation has expired. Ask for a new one.');
  }

  // Expensive on purpose, so unknown tokens never get this far.
  const passwordHash = await hashPassword(password);
  // An invitation is only as good as its inviter: it ends when they leave or lose the right to give this role.
  const actor = await loadInviter(req.db, invitation.invitedBy);
  if (!actor) throw noLongerValid();

  const { _id, role } = invitation;
  const claimAndCreate = async () => {
    // Waiting for the locks can take seconds, in which the inviter may have been removed or demoted.
    const current = await loadInviter(req.db, invitation.invitedBy);
    if (!current) throw noLongerValid();
    await assertCanActOnRole({ db: req.db, actor: current }, role, 'invite');
    return claimAndCreateUser(req.db, { _id, tokenHash, role }, { name, passwordHash });
  };
  let user;
  try {
    user = await givingRole({ db: req.db, actor }, role, 'invite', () => createWithinLimit(userLimit(req), claimAndCreate));
  } catch (err) {
    // The role was deleted, or the inviter may not give it any more.
    if (err.code === 'ROLE_NOT_FOUND' || err.code === 'FORBIDDEN') throw noLongerValid();
    throw err;
  }
  res.status(201).json({ success: true, data: user });
}

module.exports = { createInvitation, listInvitations, revokeInvitation, acceptInvitation };

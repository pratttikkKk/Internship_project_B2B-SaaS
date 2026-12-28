'use strict';
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { getUserModel } = require('../models/user.model');
const {
  getInvitationModel, invitationIdFor, createInvitationToken, hashInvitationToken,
} = require('../models/invitation.model');
const { assertCanActOnRole, givingRole, assertBelowUserLimit } = require('../services/roleAssignment');
const { validateInvitation, validateInvitationId } = require('../utils/validators');

const DUPLICATE_KEY = 11000;
const HOUR_MS = 60 * 60 * 1000;

const notFound = () => new AppError(404, 'INVITATION_NOT_FOUND', 'Invitation not found');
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

module.exports = { createInvitation, listInvitations, revokeInvitation };

'use strict';
const { createHash, randomBytes } = require('crypto');
const mongoose = require('mongoose');

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/**
 * The id is derived from the email, so a tenant can hold only one invitation per email. _id is
 * always unique, which also covers tenants created before invitations existed.
 */
const invitationIdFor = (email) => sha256(email.toLowerCase());

/** The token goes to the invited person only; the database keeps just its hash. */
const createInvitationToken = () => randomBytes(32).toString('base64url');
const hashInvitationToken = (token) => sha256(token);

const invitationSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    role: { type: String, required: true, trim: true, lowercase: true, minlength: 2, maxlength: 50 },
    tokenHash: { type: String, required: true, select: false },
    // User id of the inviter, whose authority is checked again when the invitation is accepted.
    invitedBy: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'invitations', strict: 'throw', versionKey: false }
);

invitationSchema.set('toJSON', {
  transform(_doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    delete ret.tokenHash;
    return ret;
  },
});

/** Returns the Invitation model bound to a tenant connection; there is no global model. */
function getInvitationModel(conn) {
  if (!conn || typeof conn.model !== 'function') throw new Error('A tenant connection is required');
  return conn.models.Invitation || conn.model('Invitation', invitationSchema);
}

module.exports = { getInvitationModel, invitationIdFor, createInvitationToken, hashInvitationToken };

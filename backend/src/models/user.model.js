'use strict';
const mongoose = require('mongoose');

// Built-in role names. A user may also hold any custom role that exists in the tenant's own
// "roles" collection; the users controller checks that the role exists before assigning it.
const USER_ROLES = Object.freeze(['owner', 'admin', 'member']);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    // Role names are plain strings: a built-in role or a custom role of this tenant.
    role: { type: String, default: 'member', minlength: 2, maxlength: 50 },
    // scrypt hash (see utils/password.js). Never selected or serialised by default.
    passwordHash: { type: String, select: false },
    // Raised on every password change; tokens carry the value they were issued under.
    // Absent means 0, so existing users and tokens need no migration.
    tokenVersion: { type: Number, select: false },
  },
  { timestamps: true, collection: 'users', strict: 'throw', versionKey: false }
);
// Unique per tenant: the index lives inside each tenant's own database.
userSchema.index({ email: 1 }, { unique: true });

userSchema.set('toJSON', {
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    delete ret.passwordHash;
    delete ret.tokenVersion;
    return ret;
  },
});

/**
 * Returns the User model bound to a tenant connection.
 * There is deliberately no default/global User model, so user queries cannot
 * accidentally run against the master DB.
 */
function getUserModel(conn) {
  if (!conn || typeof conn.model !== 'function') throw new Error('A tenant connection is required');
  return conn.models.User || conn.model('User', userSchema);
}

module.exports = { getUserModel, USER_ROLES };

'use strict';
const mongoose = require('mongoose');

const ALL_PERMISSIONS = Object.freeze([
  'users.read',
  'users.create',
  'users.update',
  'users.delete',
  'roles.read',
  'roles.manage',
]);

const DEFAULT_ROLE_PERMISSIONS = Object.freeze({
  owner: [...ALL_PERMISSIONS],
  admin: ['users.read', 'users.create', 'users.update', 'users.delete', 'roles.read'],
  member: ['users.read'],
});

const roleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, lowercase: true, minlength: 2, maxlength: 50 },
    permissions: {
      type: [String],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.every((p) => ALL_PERMISSIONS.includes(p)),
        message: 'Invalid permission',
      },
    },
    isSystem: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'roles', strict: 'throw', versionKey: false }
);

roleSchema.index({ name: 1 }, { unique: true });

roleSchema.set('toJSON', {
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

function getRoleModel(conn) {
  if (!conn || typeof conn.model !== 'function') throw new Error('A tenant connection is required');
  return conn.models.Role || conn.model('Role', roleSchema);
}

module.exports = { getRoleModel, ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS };

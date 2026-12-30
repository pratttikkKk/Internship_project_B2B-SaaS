'use strict';
const mongoose = require('mongoose');

const usageEventSchema = new mongoose.Schema(
  {
    // Idempotency key: the same event id can only ever be stored once (see the unique index).
    eventId: { type: String, required: true, minlength: 8, maxlength: 100 },
    method: { type: String, required: true, enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] },
    // Route pattern such as /api/users/:id, never the raw URL (keeps the number of distinct values small).
    route: { type: String, required: true, maxlength: 200 },
    statusCode: { type: Number, required: true, min: 100, max: 599 },
    durationMs: { type: Number, default: 0, min: 0 },
    userId: { type: String, default: null },
    occurredAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'usage_events', strict: 'throw', versionKey: false }
);

usageEventSchema.index({ eventId: 1 }, { unique: true });
usageEventSchema.index({ occurredAt: 1 });

usageEventSchema.set('toJSON', {
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

/** Usage events live in the tenant's own database, so one tenant's usage never mixes with another's. */
function getUsageEventModel(conn) {
  if (!conn || typeof conn.model !== 'function') throw new Error('A tenant connection is required');
  return conn.models.UsageEvent || conn.model('UsageEvent', usageEventSchema);
}

module.exports = { getUsageEventModel };
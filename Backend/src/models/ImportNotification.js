import mongoose from 'mongoose';

const importNotificationSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: [
        'prospect',
        'company',
        'cdqa',
        'cd',
        'abm',
        'adjustment-request',
        'adjustment-approved',
        'adjustment-rejected',
        'quality-management',
      ],
      required: true,
    },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    uploaderName: {
      type: String,
      default: 'Unknown user',
    },
    totalImported: {
      type: Number,
      default: 0,
    },
    qualifiedCount: {
      type: Number,
      default: 0,
    },
    disqualifiedCount: {
      type: Number,
      default: 0,
    },
    companyCount: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['success', 'failed', 'info'],
      default: 'success',
    },
    message: {
      type: String,
      default: '',
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

importNotificationSchema.index({ recipientId: 1, createdAt: -1 });

export default mongoose.model(
  'ImportNotification',
  importNotificationSchema
);
import express from 'express';
import {
  getNotifications,
  markNotificationsRead,
  clearNotifications,
} from '../controllers/notification.controller.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

router.use(authenticate);
router.get('/', getNotifications);
router.patch('/read', markNotificationsRead);
router.delete('/', clearNotifications);

export default router;
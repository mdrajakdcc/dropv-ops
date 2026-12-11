import { Router } from 'express';
import multer from 'multer';
import { chatController } from './chat.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { HttpException } from '../../core/error-handlers/httpException';
import { getMaxUploadBytes } from '../Uploads/upload.s3';
import {
  addMembersSchema,
  createChannelSchema,
  createDmSchema,
  createMessageSchema,
  entitiesQuerySchema,
  idParamsSchema,
  memberParamsSchema,
  messagesQuerySchema,
  messageIdParamsSchema,
  patchChannelSchema,
  patchMessageSchema,
  reactionSchema,
  searchQuerySchema,
  createCallSchema,
  callIdParamsSchema,
} from './chat.validator';

const router = Router();
router.use(jwtBearerAuth());

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: getMaxUploadBytes(), files: 1 },
});

router.get('/unread-count', asyncHandler(chatController.unreadCount.bind(chatController)));
router.get('/call-config', asyncHandler(chatController.callConfig.bind(chatController)));
router.get('/users', asyncHandler(chatController.listUsers.bind(chatController)));
router.get('/sync', asyncHandler(chatController.sync.bind(chatController)));
router.get('/channels', asyncHandler(chatController.listChannels.bind(chatController)));
router.post(
  '/dms',
  validate(createDmSchema),
  asyncHandler(chatController.createDm.bind(chatController))
);
router.post(
  '/channels',
  validate(createChannelSchema),
  asyncHandler(chatController.createChannel.bind(chatController))
);
router.get(
  '/channels/:id/messages',
  validate(idParamsSchema, 'params'),
  validate(messagesQuerySchema, 'query'),
  asyncHandler(chatController.listMessages.bind(chatController))
);
router.get(
  '/channels/:id/members',
  validate(idParamsSchema, 'params'),
  asyncHandler(chatController.channelMembers.bind(chatController))
);
router.patch(
  '/channels/:id',
  validate(idParamsSchema, 'params'),
  validate(patchChannelSchema),
  asyncHandler(chatController.patchChannel.bind(chatController))
);
router.delete(
  '/channels/:id',
  validate(idParamsSchema, 'params'),
  asyncHandler(chatController.removeChannel.bind(chatController))
);
router.post(
  '/channels/:id/join',
  validate(idParamsSchema, 'params'),
  asyncHandler(chatController.joinChannel.bind(chatController))
);
router.post(
  '/channels/:id/leave',
  validate(idParamsSchema, 'params'),
  asyncHandler(chatController.leaveChannel.bind(chatController))
);
router.post(
  '/channels/:id/members',
  validate(idParamsSchema, 'params'),
  validate(addMembersSchema),
  asyncHandler(chatController.addMembers.bind(chatController))
);
router.delete(
  '/channels/:id/members/:userId',
  validate(memberParamsSchema, 'params'),
  asyncHandler(chatController.removeMember.bind(chatController))
);
router.post(
  '/channels/:id/messages',
  validate(idParamsSchema, 'params'),
  validate(createMessageSchema),
  asyncHandler(chatController.createMessage.bind(chatController))
);
router.post(
  '/channels/:id/read',
  validate(idParamsSchema, 'params'),
  asyncHandler(chatController.markRead.bind(chatController))
);
router.get(
  '/messages/:id/thread',
  validate(messageIdParamsSchema, 'params'),
  asyncHandler(chatController.listThread.bind(chatController))
);
router.patch(
  '/messages/:id',
  validate(messageIdParamsSchema, 'params'),
  validate(patchMessageSchema),
  asyncHandler(chatController.patchMessage.bind(chatController))
);
router.delete(
  '/messages/:id',
  validate(messageIdParamsSchema, 'params'),
  asyncHandler(chatController.deleteMessage.bind(chatController))
);
router.post(
  '/messages/:id/reactions',
  validate(messageIdParamsSchema, 'params'),
  validate(reactionSchema),
  asyncHandler(chatController.toggleReaction.bind(chatController))
);
router.get(
  '/search',
  validate(searchQuerySchema, 'query'),
  asyncHandler(chatController.search.bind(chatController))
);
router.get(
  '/entities',
  validate(entitiesQuerySchema, 'query'),
  asyncHandler(chatController.entities.bind(chatController))
);
router.post(
  '/channels/:id/calls',
  validate(idParamsSchema, 'params'),
  validate(createCallSchema),
  asyncHandler(chatController.startCall.bind(chatController))
);
router.post(
  '/calls/:callId/accept',
  validate(callIdParamsSchema, 'params'),
  asyncHandler(chatController.acceptCall.bind(chatController))
);
router.post(
  '/calls/:callId/reject',
  validate(callIdParamsSchema, 'params'),
  asyncHandler(chatController.rejectCall.bind(chatController))
);
router.post(
  '/calls/:callId/hangup',
  validate(callIdParamsSchema, 'params'),
  asyncHandler(chatController.hangupCall.bind(chatController))
);
router.post(
  '/uploads',
  (req, res, next) => {
    memoryUpload.single('file')(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new HttpException(400, 'file_too_large', `File exceeds the ${getMaxUploadBytes()} byte limit`)
          );
        }
        return next(new HttpException(400, 'upload_error', err.message));
      }
      return next(err);
    });
  },
  asyncHandler(chatController.upload.bind(chatController))
);

export default router;

'use strict';

/**
 * Custom Messages Controller for MoonChat
 */

module.exports = {
  /**
   * Create a new message
   * POST /api/messages
   */
  async create(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { conversationId, encryptedContent, nonce, type = 'text', encryptionHeader, tempFileId } = ctx.request.body;

    if (!conversationId || !encryptedContent || !nonce) {
      return ctx.badRequest('Conversation ID, encrypted content, and nonce are required');
    }

    // Check if user is participant in conversation
    const conversation = await strapi.entityService.findOne('api::conversation.conversation', conversationId, {
      populate: ['participants'],
    });

    if (!conversation) {
      return ctx.notFound('Conversation not found');
    }

    const isParticipant = conversation.participants.some((p) => p.id === user.id);
    if (!isParticipant) {
      return ctx.forbidden('You are not a participant in this conversation');
    }

    // Create message
    const message = await strapi.entityService.create('api::message.message', {
      data: {
        conversation: conversationId,
        sender: user.id,
        type,
        encryptedContent,
        nonce,
        encryptionHeader: encryptionHeader || null,
        tempFile: tempFileId || null,
        status: 'sent',
      },
      populate: ['sender', 'sender.avatar', 'tempFile'],
    });

    // Update conversation's lastMessageAt
    await strapi.entityService.update('api::conversation.conversation', conversationId, {
      data: { lastMessageAt: new Date() },
    });

    // Emit to other participants via socket
    if (strapi.io) {
      conversation.participants.forEach((p) => {
        if (p.id !== user.id) {
          strapi.io.to(`user:${p.id}`).emit('message:new', {
            id: message.id,
            conversationId,
            senderId: user.id,
            type,
            encryptedContent,
            nonce,
            encryptionHeader,
            tempFile: message.tempFile
              ? {
                  fileId: message.tempFile.fileId,
                  fileName: message.tempFile.fileName,
                  fileSize: message.tempFile.fileSize,
                  mimeType: message.tempFile.mimeType,
                }
              : null,
            createdAt: message.createdAt,
          });
        }
      });
    }

    return ctx.send({
      id: message.id,
      conversationId,
      type: message.type,
      encryptedContent: message.encryptedContent,
      nonce: message.nonce,
      encryptionHeader: message.encryptionHeader,
      sender: {
        id: message.sender.id,
        name: message.sender.name,
        avatar: message.sender.avatar,
      },
      status: message.status,
      createdAt: message.createdAt,
    });
  },

  /**
   * Mark message as read
   * PUT /api/messages/:id/read
   */
  async markRead(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    const message = await strapi.entityService.findOne('api::message.message', id, {
      populate: ['sender', 'readBy', 'conversation', 'conversation.participants'],
    });

    if (!message) {
      return ctx.notFound('Message not found');
    }

    // Check if user is participant in conversation
    const isParticipant = message.conversation.participants.some((p) => p.id === user.id);
    if (!isParticipant) {
      return ctx.forbidden('You are not a participant in this conversation');
    }

    // Don't mark your own messages as read
    if (message.sender.id === user.id) {
      return ctx.badRequest('Cannot mark your own message as read');
    }

    // Check if already read by this user
    const alreadyRead = message.readBy.some((u) => u.id === user.id);
    if (!alreadyRead) {
      const readBy = [...message.readBy.map((u) => u.id), user.id];

      await strapi.entityService.update('api::message.message', id, {
        data: {
          readBy,
          status: 'read',
        },
      });

      // Notify sender via socket
      if (strapi.io) {
        strapi.io.to(`user:${message.sender.id}`).emit('message:read', {
          messageIds: [id],
          readBy: user.id,
          conversationId: message.conversation.id,
        });
      }
    }

    return ctx.send({
      success: true,
    });
  },

  /**
   * Mark multiple messages as read
   * PUT /api/messages/read-bulk
   */
  async markReadBulk(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { messageIds } = ctx.request.body;

    if (!messageIds || !Array.isArray(messageIds)) {
      return ctx.badRequest('Message IDs array is required');
    }

    const readMessages = [];
    const senderNotifications = {};

    for (const id of messageIds) {
      const message = await strapi.entityService.findOne('api::message.message', id, {
        populate: ['sender', 'readBy', 'conversation', 'conversation.participants'],
      });

      if (!message) continue;

      // Check if user is participant
      const isParticipant = message.conversation.participants.some((p) => p.id === user.id);
      if (!isParticipant) continue;

      // Don't mark own messages
      if (message.sender.id === user.id) continue;

      // Check if already read
      const alreadyRead = message.readBy.some((u) => u.id === user.id);
      if (alreadyRead) continue;

      const readBy = [...message.readBy.map((u) => u.id), user.id];

      await strapi.entityService.update('api::message.message', id, {
        data: {
          readBy,
          status: 'read',
        },
      });

      readMessages.push(id);

      // Group by sender for notifications
      if (!senderNotifications[message.sender.id]) {
        senderNotifications[message.sender.id] = {
          messageIds: [],
          conversationId: message.conversation.id,
        };
      }
      senderNotifications[message.sender.id].messageIds.push(id);
    }

    // Send socket notifications to senders
    if (strapi.io) {
      for (const [senderId, data] of Object.entries(senderNotifications)) {
        strapi.io.to(`user:${senderId}`).emit('message:read', {
          messageIds: data.messageIds,
          readBy: user.id,
          conversationId: data.conversationId,
        });
      }
    }

    return ctx.send({
      success: true,
      readCount: readMessages.length,
    });
  },

  /**
   * Mark message as delivered
   * PUT /api/messages/:id/delivered
   */
  async markDelivered(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    const message = await strapi.entityService.findOne('api::message.message', id, {
      populate: ['sender', 'conversation', 'conversation.participants'],
    });

    if (!message) {
      return ctx.notFound('Message not found');
    }

    // Check if user is participant
    const isParticipant = message.conversation.participants.some((p) => p.id === user.id);
    if (!isParticipant) {
      return ctx.forbidden('You are not a participant in this conversation');
    }

    if (message.status === 'sent') {
      await strapi.entityService.update('api::message.message', id, {
        data: { status: 'delivered' },
      });

      // Notify sender via socket
      if (strapi.io) {
        strapi.io.to(`user:${message.sender.id}`).emit('message:delivered', {
          messageId: id,
          conversationId: message.conversation.id,
        });
      }
    }

    return ctx.send({
      success: true,
    });
  },
};

'use strict';

/**
 * Chat Socket Handler
 * Handles real-time messaging events
 */

module.exports = (strapi, io, socket) => {
  // Send a message
  socket.on('message:send', async (data) => {
    try {
      const { conversationId, encryptedContent, nonce, type = 'text', encryptionHeader, tempFileId } = data;

      if (!conversationId || !encryptedContent || !nonce) {
        socket.emit('error', { message: 'Missing required fields' });
        return;
      }

      // Check if user is participant
      const conversation = await strapi.entityService.findOne('api::conversation.conversation', conversationId, {
        populate: ['participants'],
      });

      if (!conversation) {
        socket.emit('error', { message: 'Conversation not found' });
        return;
      }

      const isParticipant = conversation.participants.some((p) => p.id === socket.userId);
      if (!isParticipant) {
        socket.emit('error', { message: 'Not a participant' });
        return;
      }

      // Create message
      const message = await strapi.entityService.create('api::message.message', {
        data: {
          conversation: conversationId,
          sender: socket.userId,
          encryptedContent,
          nonce,
          type,
          encryptionHeader: encryptionHeader || null,
          tempFile: tempFileId || null,
          status: 'sent',
        },
        populate: ['conversation.participants', 'sender', 'tempFile'],
      });

      // Update conversation lastMessageAt
      await strapi.entityService.update('api::conversation.conversation', conversationId, {
        data: { lastMessageAt: new Date() },
      });

      // Emit to other participants
      conversation.participants.forEach((p) => {
        if (p.id !== socket.userId) {
          io.to(`user:${p.id}`).emit('message:new', {
            id: message.id,
            conversationId,
            senderId: socket.userId,
            encryptedContent,
            nonce,
            type,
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

      // Confirm to sender
      socket.emit('message:sent', {
        id: message.id,
        conversationId,
        createdAt: message.createdAt,
      });
    } catch (error) {
      console.error('Error sending message:', error);
      socket.emit('error', { message: 'Failed to send message' });
    }
  });

  // Mark messages as read
  socket.on('message:read', async ({ messageIds, conversationId }) => {
    try {
      if (!messageIds || !Array.isArray(messageIds)) {
        return;
      }

      for (const id of messageIds) {
        const msg = await strapi.entityService.findOne('api::message.message', id, {
          populate: ['readBy', 'sender'],
        });

        if (msg && msg.sender.id !== socket.userId) {
          const alreadyRead = msg.readBy.some((u) => u.id === socket.userId);
          if (!alreadyRead) {
            const readBy = [...msg.readBy.map((u) => u.id), socket.userId];
            await strapi.entityService.update('api::message.message', id, {
              data: { readBy, status: 'read' },
            });

            // Notify sender
            io.to(`user:${msg.sender.id}`).emit('message:read', {
              messageIds: [id],
              readBy: socket.userId,
              conversationId,
            });
          }
        }
      }
    } catch (error) {
      console.error('Error marking messages as read:', error);
    }
  });

  // Typing indicators
  socket.on('typing:start', async ({ conversationId }) => {
    try {
      const conversation = await strapi.entityService.findOne('api::conversation.conversation', conversationId, {
        populate: ['participants'],
      });

      if (!conversation) return;

      // Emit to other participants
      conversation.participants.forEach((p) => {
        if (p.id !== socket.userId) {
          io.to(`user:${p.id}`).emit('typing:update', {
            conversationId,
            userId: socket.userId,
            isTyping: true,
          });
        }
      });
    } catch (error) {
      console.error('Error with typing start:', error);
    }
  });

  socket.on('typing:stop', async ({ conversationId }) => {
    try {
      const conversation = await strapi.entityService.findOne('api::conversation.conversation', conversationId, {
        populate: ['participants'],
      });

      if (!conversation) return;

      // Emit to other participants
      conversation.participants.forEach((p) => {
        if (p.id !== socket.userId) {
          io.to(`user:${p.id}`).emit('typing:update', {
            conversationId,
            userId: socket.userId,
            isTyping: false,
          });
        }
      });
    } catch (error) {
      console.error('Error with typing stop:', error);
    }
  });

  // Join conversation room
  socket.on('conversation:join', ({ conversationId }) => {
    socket.join(`conversation:${conversationId}`);
  });

  // Leave conversation room
  socket.on('conversation:leave', ({ conversationId }) => {
    socket.leave(`conversation:${conversationId}`);
  });
};

'use strict';

/**
 * Custom Conversations Controller for MoonChat
 */

module.exports = {
  /**
   * Get all conversations for current user
   * GET /api/conversations
   */
  async findAll(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    // Find all conversations where user is a participant
    const conversations = await strapi.db.query('api::conversation.conversation').findMany({
      where: {
        participants: {
          id: user.id,
        },
      },
      populate: ['participants', 'participants.avatar', 'groupAvatar'],
      orderBy: { lastMessageAt: 'desc' },
    });

    // Get last message and unread count for each conversation
    const conversationsWithDetails = await Promise.all(
      conversations.map(async (conv) => {
        // Get last message
        const lastMessage = await strapi.db.query('api::message.message').findOne({
          where: { conversation: conv.id },
          orderBy: { createdAt: 'desc' },
          populate: ['sender'],
        });

        // Get unread count
        const unreadCount = await strapi.db.query('api::message.message').count({
          where: {
            conversation: conv.id,
            sender: { id: { $ne: user.id } },
            status: { $ne: 'read' },
            readBy: {
              id: { $notIn: [user.id] },
            },
          },
        });

        return {
          id: conv.id,
          type: conv.type,
          groupName: conv.groupName,
          groupAvatar: conv.groupAvatar,
          participants: conv.participants
            .filter((p) => p.id !== user.id)
            .map((p) => ({
              id: p.id,
              name: p.name,
              phoneNumber: p.phoneNumber,
              avatar: p.avatar,
              isOnline: p.isOnline,
              lastSeen: p.lastSeen,
            })),
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                type: lastMessage.type,
                encryptedContent: lastMessage.encryptedContent,
                nonce: lastMessage.nonce,
                senderId: lastMessage.sender.id,
                createdAt: lastMessage.createdAt,
                status: lastMessage.status,
              }
            : null,
          unreadCount,
          lastMessageAt: conv.lastMessageAt,
        };
      })
    );

    return ctx.send(conversationsWithDetails);
  },

  /**
   * Create a new conversation
   * POST /api/conversations
   */
  async create(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { participantIds, type = 'private', groupName } = ctx.request.body;

    if (!participantIds || !Array.isArray(participantIds) || participantIds.length === 0) {
      return ctx.badRequest('Participant IDs are required');
    }

    // Ensure current user is included
    const allParticipants = [...new Set([...participantIds.map(id => parseInt(id)), user.id])];

    // For private chats, check if conversation already exists
    if (type === 'private' && allParticipants.length === 2) {
      const existingConversation = await strapi.db.query('api::conversation.conversation').findMany({
        where: {
          type: 'private',
        },
        populate: ['participants'],
      });

      const existing = existingConversation.find((conv) => {
        const participantIdsSet = new Set(conv.participants.map((p) => p.id));
        return (
          participantIdsSet.size === 2 &&
          allParticipants.every((id) => participantIdsSet.has(id))
        );
      });

      if (existing) {
        return ctx.send({
          id: existing.id,
          type: existing.type,
          participants: existing.participants.map((p) => ({
            id: p.id,
            name: p.name,
            phoneNumber: p.phoneNumber,
          })),
          existing: true,
        });
      }
    }

    // Create new conversation
    const conversation = await strapi.entityService.create('api::conversation.conversation', {
      data: {
        type,
        participants: allParticipants,
        groupName: type === 'group' ? groupName : null,
        lastMessageAt: new Date(),
      },
      populate: ['participants', 'participants.avatar'],
    });

    return ctx.send({
      id: conversation.id,
      type: conversation.type,
      groupName: conversation.groupName,
      participants: conversation.participants.map((p) => ({
        id: p.id,
        name: p.name,
        phoneNumber: p.phoneNumber,
        avatar: p.avatar,
      })),
      existing: false,
    });
  },

  /**
   * Get a single conversation
   * GET /api/conversations/:id
   */
  async findOne(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    const conversation = await strapi.entityService.findOne('api::conversation.conversation', id, {
      populate: ['participants', 'participants.avatar', 'groupAvatar'],
    });

    if (!conversation) {
      return ctx.notFound('Conversation not found');
    }

    // Check if user is a participant
    const isParticipant = conversation.participants.some((p) => p.id === user.id);
    if (!isParticipant) {
      return ctx.forbidden('You are not a participant in this conversation');
    }

    return ctx.send({
      id: conversation.id,
      type: conversation.type,
      groupName: conversation.groupName,
      groupAvatar: conversation.groupAvatar,
      participants: conversation.participants.map((p) => ({
        id: p.id,
        name: p.name,
        phoneNumber: p.phoneNumber,
        avatar: p.avatar,
        isOnline: p.isOnline,
        lastSeen: p.lastSeen,
      })),
      lastMessageAt: conversation.lastMessageAt,
    });
  },

  /**
   * Get messages for a conversation
   * GET /api/conversations/:id/messages
   */
  async getMessages(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;
    const { page = 1, limit = 50 } = ctx.query;

    const conversation = await strapi.entityService.findOne('api::conversation.conversation', id, {
      populate: ['participants'],
    });

    if (!conversation) {
      return ctx.notFound('Conversation not found');
    }

    // Check if user is a participant
    const isParticipant = conversation.participants.some((p) => p.id === user.id);
    if (!isParticipant) {
      return ctx.forbidden('You are not a participant in this conversation');
    }

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const offset = (pageNum - 1) * limitNum;

    const messages = await strapi.db.query('api::message.message').findMany({
      where: { conversation: id },
      populate: ['sender', 'sender.avatar', 'readBy', 'tempFile'],
      orderBy: { createdAt: 'desc' },
      limit: limitNum,
      offset,
    });

    const total = await strapi.db.query('api::message.message').count({
      where: { conversation: id },
    });

    return ctx.send({
      data: messages.reverse().map((msg) => ({
        id: msg.id,
        conversationId: id,
        type: msg.type,
        encryptedContent: msg.encryptedContent,
        nonce: msg.nonce,
        encryptionHeader: msg.encryptionHeader,
        sender: {
          id: msg.sender.id,
          name: msg.sender.name,
          avatar: msg.sender.avatar,
        },
        status: msg.status,
        readBy: msg.readBy.map((u) => u.id),
        tempFile: msg.tempFile
          ? {
              fileId: msg.tempFile.fileId,
              fileName: msg.tempFile.fileName,
              fileSize: msg.tempFile.fileSize,
              mimeType: msg.tempFile.mimeType,
              status: msg.tempFile.status,
            }
          : null,
        createdAt: msg.createdAt,
      })),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  },

  /**
   * Update conversation (for groups)
   * PUT /api/conversations/:id
   */
  async update(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;
    const { groupName, addParticipants, removeParticipants } = ctx.request.body;

    const conversation = await strapi.entityService.findOne('api::conversation.conversation', id, {
      populate: ['participants'],
    });

    if (!conversation) {
      return ctx.notFound('Conversation not found');
    }

    if (conversation.type !== 'group') {
      return ctx.badRequest('Can only update group conversations');
    }

    // Check if user is a participant
    const isParticipant = conversation.participants.some((p) => p.id === user.id);
    if (!isParticipant) {
      return ctx.forbidden('You are not a participant in this conversation');
    }

    const updateData = {};

    if (groupName) {
      updateData.groupName = groupName;
    }

    // Handle avatar upload
    if (ctx.request.files && ctx.request.files.groupAvatar) {
      const uploadedFiles = await strapi.plugins.upload.services.upload.upload({
        data: {},
        files: ctx.request.files.groupAvatar,
      });
      updateData.groupAvatar = uploadedFiles[0].id;
    }

    if (addParticipants || removeParticipants) {
      let currentParticipants = conversation.participants.map((p) => p.id);

      if (addParticipants) {
        currentParticipants = [...new Set([...currentParticipants, ...addParticipants])];
      }

      if (removeParticipants) {
        currentParticipants = currentParticipants.filter(
          (id) => !removeParticipants.includes(id)
        );
      }

      updateData.participants = currentParticipants;
    }

    const updated = await strapi.entityService.update('api::conversation.conversation', id, {
      data: updateData,
      populate: ['participants', 'participants.avatar', 'groupAvatar'],
    });

    return ctx.send({
      id: updated.id,
      type: updated.type,
      groupName: updated.groupName,
      groupAvatar: updated.groupAvatar,
      participants: updated.participants.map((p) => ({
        id: p.id,
        name: p.name,
        phoneNumber: p.phoneNumber,
        avatar: p.avatar,
      })),
    });
  },
};

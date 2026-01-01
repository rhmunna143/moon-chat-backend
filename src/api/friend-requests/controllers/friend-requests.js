'use strict';

/**
 * Custom Friend Request Controller for MoonChat
 */

const { parsePhoneNumberFromString } = require('libphonenumber-js');

module.exports = {
  /**
   * Get all friend requests (sent and received)
   * GET /api/friend-requests
   */
  async findAll(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    // Get received requests
    const received = await strapi.db.query('api::friend-request.friend-request').findMany({
      where: {
        $or: [
          { receiver: user.id },
          { receiverPhone: user.phoneNumber },
        ],
        status: 'pending',
      },
      populate: ['sender', 'sender.avatar'],
    });

    // Get sent requests
    const sent = await strapi.db.query('api::friend-request.friend-request').findMany({
      where: {
        sender: user.id,
      },
      populate: ['receiver', 'receiver.avatar'],
    });

    return ctx.send({
      received: received.map((r) => ({
        id: r.id,
        sender: r.sender ? {
          id: r.sender.id,
          name: r.sender.name,
          phoneNumber: r.sender.phoneNumber,
          avatar: r.sender.avatar,
        } : null,
        message: r.message,
        status: r.status,
        createdAt: r.createdAt,
      })),
      sent: sent.map((s) => ({
        id: s.id,
        receiverPhone: s.receiverPhone,
        receiver: s.receiver ? {
          id: s.receiver.id,
          name: s.receiver.name,
          phoneNumber: s.receiver.phoneNumber,
          avatar: s.receiver.avatar,
        } : null,
        message: s.message,
        status: s.status,
        createdAt: s.createdAt,
        respondedAt: s.respondedAt,
      })),
    });
  },

  /**
   * Send a friend request
   * POST /api/friend-requests
   */
  async create(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { receiverPhone, message } = ctx.request.body;

    if (!receiverPhone) {
      return ctx.badRequest('Receiver phone number is required');
    }

    // Validate phone number
    const parsedPhone = parsePhoneNumberFromString(receiverPhone);
    if (!parsedPhone || !parsedPhone.isValid()) {
      return ctx.badRequest('Invalid phone number format');
    }

    const normalizedPhone = parsedPhone.format('E.164');

    // Get current user's full data
    const currentUser = await strapi.entityService.findOne('plugin::users-permissions.user', user.id);

    // Can't send request to yourself
    if (normalizedPhone === currentUser.phoneNumber) {
      return ctx.badRequest("You can't send a friend request to yourself");
    }

    // Check if receiver exists
    const receiver = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { phoneNumber: normalizedPhone },
    });

    // Check for existing request
    const existingRequest = await strapi.db.query('api::friend-request.friend-request').findOne({
      where: {
        sender: user.id,
        receiverPhone: normalizedPhone,
        status: { $in: ['pending', 'accepted'] },
      },
    });

    if (existingRequest) {
      return ctx.badRequest('Friend request already exists');
    }

    // Check if already friends
    if (receiver) {
      const existingContact = await strapi.db.query('api::contact.contact').findOne({
        where: {
          owner: user.id,
          user: receiver.id,
        },
      });

      if (existingContact) {
        return ctx.badRequest('Already in contacts');
      }
    }

    // Create friend request
    const friendRequest = await strapi.entityService.create('api::friend-request.friend-request', {
      data: {
        sender: user.id,
        receiverPhone: normalizedPhone,
        receiver: receiver ? receiver.id : null,
        message: message || null,
        status: 'pending',
      },
      populate: ['sender', 'receiver'],
    });

    // Emit socket event if receiver is online
    if (receiver && strapi.io) {
      strapi.io.to(`user:${receiver.id}`).emit('friend-request:new', {
        id: friendRequest.id,
        sender: {
          id: currentUser.id,
          name: currentUser.name,
          phoneNumber: currentUser.phoneNumber,
        },
        message: message,
      });
    }

    return ctx.send({
      id: friendRequest.id,
      sender: {
        id: currentUser.id,
        name: currentUser.name,
      },
      receiverPhone: normalizedPhone,
      status: 'pending',
      message: message,
      createdAt: friendRequest.createdAt,
    });
  },

  /**
   * Accept a friend request
   * PUT /api/friend-requests/:id/accept
   */
  async accept(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    // Get current user's full data
    const currentUser = await strapi.entityService.findOne('plugin::users-permissions.user', user.id);

    const friendRequest = await strapi.entityService.findOne('api::friend-request.friend-request', id, {
      populate: ['sender', 'receiver'],
    });

    if (!friendRequest) {
      return ctx.notFound('Friend request not found');
    }

    // Check if user can accept this request
    const canAccept = 
      (friendRequest.receiver && friendRequest.receiver.id === user.id) ||
      friendRequest.receiverPhone === currentUser.phoneNumber;

    if (!canAccept) {
      return ctx.forbidden('You cannot accept this request');
    }

    if (friendRequest.status !== 'pending') {
      return ctx.badRequest('This request has already been processed');
    }

    // Update request status
    await strapi.entityService.update('api::friend-request.friend-request', id, {
      data: {
        status: 'accepted',
        receiver: user.id,
        respondedAt: new Date(),
      },
    });

    // Create contacts for both users
    const senderId = friendRequest.sender.id;

    // Create contact for current user (receiver)
    const contact1 = await strapi.entityService.create('api::contact.contact', {
      data: {
        owner: user.id,
        user: senderId,
      },
      populate: ['user', 'user.avatar'],
    });

    // Create contact for sender
    await strapi.entityService.create('api::contact.contact', {
      data: {
        owner: senderId,
        user: user.id,
      },
    });

    // Emit socket event to sender
    if (strapi.io) {
      strapi.io.to(`user:${senderId}`).emit('friend-request:accepted', {
        requestId: id,
        contact: {
          id: user.id,
          name: currentUser.name,
          phoneNumber: currentUser.phoneNumber,
        },
      });
    }

    return ctx.send({
      success: true,
      contact: {
        id: contact1.id,
        user: {
          id: contact1.user.id,
          name: contact1.user.name,
          phoneNumber: contact1.user.phoneNumber,
          avatar: contact1.user.avatar,
        },
        nickname: contact1.nickname,
        isFavorite: contact1.isFavorite,
        isBlocked: contact1.isBlocked,
        isVerified: contact1.isVerified,
      },
    });
  },

  /**
   * Reject a friend request
   * PUT /api/friend-requests/:id/reject
   */
  async reject(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    // Get current user's full data
    const currentUser = await strapi.entityService.findOne('plugin::users-permissions.user', user.id);

    const friendRequest = await strapi.entityService.findOne('api::friend-request.friend-request', id, {
      populate: ['sender', 'receiver'],
    });

    if (!friendRequest) {
      return ctx.notFound('Friend request not found');
    }

    // Check if user can reject this request
    const canReject = 
      (friendRequest.receiver && friendRequest.receiver.id === user.id) ||
      friendRequest.receiverPhone === currentUser.phoneNumber;

    if (!canReject) {
      return ctx.forbidden('You cannot reject this request');
    }

    if (friendRequest.status !== 'pending') {
      return ctx.badRequest('This request has already been processed');
    }

    // Update request status
    await strapi.entityService.update('api::friend-request.friend-request', id, {
      data: {
        status: 'rejected',
        receiver: user.id,
        respondedAt: new Date(),
      },
    });

    // Emit socket event to sender
    if (strapi.io) {
      strapi.io.to(`user:${friendRequest.sender.id}`).emit('friend-request:rejected', {
        requestId: id,
      });
    }

    return ctx.send({
      success: true,
    });
  },

  /**
   * Cancel a friend request (by sender)
   * DELETE /api/friend-requests/:id
   */
  async delete(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    const friendRequest = await strapi.entityService.findOne('api::friend-request.friend-request', id, {
      populate: ['sender'],
    });

    if (!friendRequest) {
      return ctx.notFound('Friend request not found');
    }

    if (friendRequest.sender.id !== user.id) {
      return ctx.forbidden('You can only cancel your own requests');
    }

    if (friendRequest.status !== 'pending') {
      return ctx.badRequest('This request has already been processed');
    }

    await strapi.entityService.delete('api::friend-request.friend-request', id);

    return ctx.send({
      success: true,
    });
  },
};

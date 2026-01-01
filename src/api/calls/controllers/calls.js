'use strict';

/**
 * Custom Calls Controller for MoonChat
 * Handles voice and video call management
 */

module.exports = {
  /**
   * Initiate a call
   * POST /api/calls
   */
  async create(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { receiverId, type } = ctx.request.body;

    if (!receiverId || !type) {
      return ctx.badRequest('Receiver ID and call type are required');
    }

    if (!['audio', 'video'].includes(type)) {
      return ctx.badRequest('Call type must be audio or video');
    }

    // Check if receiver exists
    const receiver = await strapi.entityService.findOne('plugin::users-permissions.user', receiverId);
    if (!receiver) {
      return ctx.notFound('Receiver not found');
    }

    // Check if they are contacts
    const contact = await strapi.db.query('api::contact.contact').findOne({
      where: {
        owner: user.id,
        user: receiverId,
        isBlocked: false,
      },
    });

    if (!contact) {
      return ctx.forbidden('You can only call your contacts');
    }

    // Check if there's an ongoing call
    const ongoingCall = await strapi.db.query('api::call.call').findOne({
      where: {
        $or: [
          { caller: user.id, status: { $in: ['initiating', 'ringing', 'ongoing'] } },
          { receiver: user.id, status: { $in: ['initiating', 'ringing', 'ongoing'] } },
        ],
      },
    });

    if (ongoingCall) {
      return ctx.badRequest('You already have an ongoing call');
    }

    // Create call record
    const call = await strapi.entityService.create('api::call.call', {
      data: {
        caller: user.id,
        receiver: receiverId,
        type,
        status: 'initiating',
      },
      populate: ['caller', 'caller.avatar', 'receiver', 'receiver.avatar'],
    });

    return ctx.send({
      id: call.id,
      caller: {
        id: call.caller.id,
        name: call.caller.name,
        avatar: call.caller.avatar,
      },
      receiver: {
        id: call.receiver.id,
        name: call.receiver.name,
        avatar: call.receiver.avatar,
      },
      type: call.type,
      status: call.status,
      createdAt: call.createdAt,
    });
  },

  /**
   * Update call status
   * PUT /api/calls/:id
   */
  async update(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;
    const { status, startedAt, endedAt } = ctx.request.body;

    const call = await strapi.entityService.findOne('api::call.call', id, {
      populate: ['caller', 'receiver'],
    });

    if (!call) {
      return ctx.notFound('Call not found');
    }

    // Check if user is part of the call
    if (call.caller.id !== user.id && call.receiver.id !== user.id) {
      return ctx.forbidden('You are not part of this call');
    }

    const updateData = {};

    if (status) {
      // Validate status transitions
      const validTransitions = {
        initiating: ['ringing', 'ended', 'missed'],
        ringing: ['ongoing', 'ended', 'missed', 'rejected'],
        ongoing: ['ended'],
      };

      if (validTransitions[call.status] && !validTransitions[call.status].includes(status)) {
        return ctx.badRequest(`Invalid status transition from ${call.status} to ${status}`);
      }

      updateData.status = status;
    }

    if (startedAt) {
      updateData.startedAt = startedAt;
    }

    if (endedAt || status === 'ended') {
      updateData.endedAt = endedAt || new Date();

      // Calculate duration if call had started
      if (call.startedAt) {
        const start = new Date(call.startedAt);
        const end = new Date(updateData.endedAt);
        updateData.duration = Math.floor((end - start) / 1000);
      }
    }

    const updatedCall = await strapi.entityService.update('api::call.call', id, {
      data: updateData,
      populate: ['caller', 'caller.avatar', 'receiver', 'receiver.avatar'],
    });

    return ctx.send({
      id: updatedCall.id,
      caller: {
        id: updatedCall.caller.id,
        name: updatedCall.caller.name,
        avatar: updatedCall.caller.avatar,
      },
      receiver: {
        id: updatedCall.receiver.id,
        name: updatedCall.receiver.name,
        avatar: updatedCall.receiver.avatar,
      },
      type: updatedCall.type,
      status: updatedCall.status,
      startedAt: updatedCall.startedAt,
      endedAt: updatedCall.endedAt,
      duration: updatedCall.duration,
    });
  },

  /**
   * Get call by ID
   * GET /api/calls/:id
   */
  async findOne(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    const call = await strapi.entityService.findOne('api::call.call', id, {
      populate: ['caller', 'caller.avatar', 'receiver', 'receiver.avatar'],
    });

    if (!call) {
      return ctx.notFound('Call not found');
    }

    // Check if user is part of the call
    if (call.caller.id !== user.id && call.receiver.id !== user.id) {
      return ctx.forbidden('You are not part of this call');
    }

    return ctx.send({
      id: call.id,
      caller: {
        id: call.caller.id,
        name: call.caller.name,
        avatar: call.caller.avatar,
      },
      receiver: {
        id: call.receiver.id,
        name: call.receiver.name,
        avatar: call.receiver.avatar,
      },
      type: call.type,
      status: call.status,
      startedAt: call.startedAt,
      endedAt: call.endedAt,
      duration: call.duration,
      createdAt: call.createdAt,
    });
  },

  /**
   * Get call history
   * GET /api/calls/history
   */
  async history(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { page = 1, limit = 20 } = ctx.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const offset = (pageNum - 1) * limitNum;

    const calls = await strapi.db.query('api::call.call').findMany({
      where: {
        $or: [{ caller: user.id }, { receiver: user.id }],
      },
      populate: ['caller', 'caller.avatar', 'receiver', 'receiver.avatar'],
      orderBy: { createdAt: 'desc' },
      limit: limitNum,
      offset,
    });

    const total = await strapi.db.query('api::call.call').count({
      where: {
        $or: [{ caller: user.id }, { receiver: user.id }],
      },
    });

    return ctx.send({
      data: calls.map((call) => ({
        id: call.id,
        caller: {
          id: call.caller.id,
          name: call.caller.name,
          avatar: call.caller.avatar,
        },
        receiver: {
          id: call.receiver.id,
          name: call.receiver.name,
          avatar: call.receiver.avatar,
        },
        type: call.type,
        status: call.status,
        startedAt: call.startedAt,
        endedAt: call.endedAt,
        duration: call.duration,
        createdAt: call.createdAt,
        // Indicate if user was caller or receiver
        direction: call.caller.id === user.id ? 'outgoing' : 'incoming',
      })),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  },
};

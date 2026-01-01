'use strict';

/**
 * Call Socket Handler
 * Handles WebRTC signaling for voice/video calls
 */

module.exports = (strapi, io, socket) => {
  // Initiate a call
  socket.on('call:initiate', async ({ receiverId, type, offer }) => {
    try {
      if (!receiverId || !type || !offer) {
        socket.emit('error', { message: 'Missing required fields for call' });
        return;
      }

      // Create call record
      const call = await strapi.entityService.create('api::call.call', {
        data: {
          caller: socket.userId,
          receiver: receiverId,
          type,
          status: 'ringing',
        },
        populate: ['caller', 'caller.avatar'],
      });

      // Emit to receiver
      io.to(`user:${receiverId}`).emit('call:incoming', {
        call: {
          id: call.id,
          type: call.type,
          caller: {
            id: call.caller.id,
            name: call.caller.name,
            avatar: call.caller.avatar,
          },
        },
        offer,
      });

      // Confirm to caller
      socket.emit('call:initiated', {
        callId: call.id,
      });
    } catch (error) {
      console.error('Error initiating call:', error);
      socket.emit('error', { message: 'Failed to initiate call' });
    }
  });

  // Answer a call
  socket.on('call:answer', async ({ callId, answer }) => {
    try {
      const call = await strapi.entityService.findOne('api::call.call', callId, {
        populate: ['caller', 'receiver'],
      });

      if (!call) {
        socket.emit('error', { message: 'Call not found' });
        return;
      }

      if (call.receiver.id !== socket.userId) {
        socket.emit('error', { message: 'You cannot answer this call' });
        return;
      }

      // Update call status
      await strapi.entityService.update('api::call.call', callId, {
        data: {
          status: 'ongoing',
          startedAt: new Date(),
        },
      });

      // Send answer to caller
      io.to(`user:${call.caller.id}`).emit('call:accepted', {
        callId,
        answer,
      });
    } catch (error) {
      console.error('Error answering call:', error);
      socket.emit('error', { message: 'Failed to answer call' });
    }
  });

  // Reject a call
  socket.on('call:reject', async ({ callId }) => {
    try {
      const call = await strapi.entityService.findOne('api::call.call', callId, {
        populate: ['caller', 'receiver'],
      });

      if (!call) {
        socket.emit('error', { message: 'Call not found' });
        return;
      }

      // Update call status
      await strapi.entityService.update('api::call.call', callId, {
        data: {
          status: 'rejected',
          endedAt: new Date(),
        },
      });

      // Notify caller
      io.to(`user:${call.caller.id}`).emit('call:rejected', {
        callId,
      });
    } catch (error) {
      console.error('Error rejecting call:', error);
      socket.emit('error', { message: 'Failed to reject call' });
    }
  });

  // End a call
  socket.on('call:end', async ({ callId }) => {
    try {
      const call = await strapi.entityService.findOne('api::call.call', callId, {
        populate: ['caller', 'receiver'],
      });

      if (!call) {
        socket.emit('error', { message: 'Call not found' });
        return;
      }

      // Calculate duration
      const duration = call.startedAt
        ? Math.floor((new Date() - new Date(call.startedAt)) / 1000)
        : 0;

      // Update call status
      await strapi.entityService.update('api::call.call', callId, {
        data: {
          status: 'ended',
          endedAt: new Date(),
          duration,
        },
      });

      // Notify the other party
      const otherId = call.caller.id === socket.userId ? call.receiver.id : call.caller.id;
      io.to(`user:${otherId}`).emit('call:ended', {
        callId,
        duration,
      });
    } catch (error) {
      console.error('Error ending call:', error);
      socket.emit('error', { message: 'Failed to end call' });
    }
  });

  // ICE candidate exchange
  socket.on('call:ice-candidate', async ({ callId, candidate }) => {
    try {
      const call = await strapi.entityService.findOne('api::call.call', callId, {
        populate: ['caller', 'receiver'],
      });

      if (!call) return;

      // Forward to the other party
      const otherId = call.caller.id === socket.userId ? call.receiver.id : call.caller.id;
      io.to(`user:${otherId}`).emit('call:ice-candidate', {
        callId,
        candidate,
      });
    } catch (error) {
      console.error('Error forwarding ICE candidate:', error);
    }
  });

  // Call timeout (no answer)
  socket.on('call:timeout', async ({ callId }) => {
    try {
      const call = await strapi.entityService.findOne('api::call.call', callId, {
        populate: ['caller', 'receiver'],
      });

      if (!call) return;

      if (call.status === 'ringing') {
        await strapi.entityService.update('api::call.call', callId, {
          data: {
            status: 'missed',
            endedAt: new Date(),
          },
        });

        // Notify receiver about missed call
        io.to(`user:${call.receiver.id}`).emit('call:missed', {
          callId,
          callerId: call.caller.id,
          type: call.type,
        });
      }
    } catch (error) {
      console.error('Error handling call timeout:', error);
    }
  });
};

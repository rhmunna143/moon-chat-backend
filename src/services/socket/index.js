'use strict';

/**
 * Socket.io initialization and configuration
 */

module.exports = (strapi) => {
  const io = require('socket.io')(strapi.server.httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL || '*',
      credentials: true,
    },
  });

  // Store reference in strapi
  strapi.io = io;

  // Authentication middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;

      if (!token) {
        return next(new Error('Authentication required'));
      }

      // Verify JWT
      const { id } = await strapi.plugins['users-permissions'].services.jwt.verify(token);

      if (!id) {
        return next(new Error('Invalid token'));
      }

      // Attach user ID to socket
      socket.userId = id;
      next();
    } catch (err) {
      console.error('Socket auth error:', err.message);
      next(new Error('Authentication failed'));
    }
  });

  // Connection handler
  io.on('connection', async (socket) => {
    console.log(`User ${socket.userId} connected via socket ${socket.id}`);

    try {
      // Update user online status
      await strapi.entityService.update('plugin::users-permissions.user', socket.userId, {
        data: {
          isOnline: true,
          socketId: socket.id,
        },
      });

      // Join personal room
      socket.join(`user:${socket.userId}`);

      // Broadcast online status
      socket.broadcast.emit('user:online', {
        userId: socket.userId,
      });

      // Also emit to presence subscribers
      io.to(`presence:${socket.userId}`).emit('presence:update', {
        userId: socket.userId,
        isOnline: true,
      });

      // Register socket handlers
      require('./chat.socket')(strapi, io, socket);
      require('./call.socket')(strapi, io, socket);
      require('./presence.socket')(strapi, io, socket);

      // Handle disconnection
      socket.on('disconnect', async (reason) => {
        console.log(`User ${socket.userId} disconnected: ${reason}`);

        try {
          // Update user offline status
          await strapi.entityService.update('plugin::users-permissions.user', socket.userId, {
            data: {
              isOnline: false,
              lastSeen: new Date(),
              socketId: null,
            },
          });

          // Broadcast offline status
          socket.broadcast.emit('user:offline', {
            userId: socket.userId,
            lastSeen: new Date(),
          });

          // Also emit to presence subscribers
          io.to(`presence:${socket.userId}`).emit('presence:update', {
            userId: socket.userId,
            isOnline: false,
            lastSeen: new Date(),
          });
        } catch (error) {
          console.error('Error updating user status on disconnect:', error);
        }
      });
    } catch (error) {
      console.error('Error in socket connection handler:', error);
    }
  });

  return io;
};

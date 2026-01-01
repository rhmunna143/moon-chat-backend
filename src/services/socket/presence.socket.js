'use strict';

/**
 * Presence Socket Handler
 * Handles user online/offline status
 */

module.exports = (strapi, io, socket) => {
  // Get online status of specific users
  socket.on('presence:check', async ({ userIds }) => {
    try {
      if (!userIds || !Array.isArray(userIds)) return;

      const users = await strapi.db.query('plugin::users-permissions.user').findMany({
        where: {
          id: { $in: userIds },
        },
        select: ['id', 'isOnline', 'lastSeen'],
      });

      socket.emit('presence:status', {
        users: users.map((u) => ({
          id: u.id,
          isOnline: u.isOnline,
          lastSeen: u.lastSeen,
        })),
      });
    } catch (error) {
      console.error('Error checking presence:', error);
    }
  });

  // Subscribe to presence updates for specific users
  socket.on('presence:subscribe', ({ userIds }) => {
    if (!userIds || !Array.isArray(userIds)) return;

    userIds.forEach((userId) => {
      socket.join(`presence:${userId}`);
    });
  });

  // Unsubscribe from presence updates
  socket.on('presence:unsubscribe', ({ userIds }) => {
    if (!userIds || !Array.isArray(userIds)) return;

    userIds.forEach((userId) => {
      socket.leave(`presence:${userId}`);
    });
  });
};

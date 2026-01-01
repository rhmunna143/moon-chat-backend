'use strict';

module.exports = {
  routes: [
    {
      method: 'POST',
      path: '/messages',
      handler: 'messages.create',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/messages/:id/read',
      handler: 'messages.markRead',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/messages/read-bulk',
      handler: 'messages.markReadBulk',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/messages/:id/delivered',
      handler: 'messages.markDelivered',
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};

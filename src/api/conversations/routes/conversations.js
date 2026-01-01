'use strict';

module.exports = {
  routes: [
    {
      method: 'GET',
      path: '/conversations',
      handler: 'conversations.findAll',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'POST',
      path: '/conversations',
      handler: 'conversations.create',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'GET',
      path: '/conversations/:id',
      handler: 'conversations.findOne',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'GET',
      path: '/conversations/:id/messages',
      handler: 'conversations.getMessages',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/conversations/:id',
      handler: 'conversations.update',
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};

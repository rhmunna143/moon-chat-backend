'use strict';

module.exports = {
  routes: [
    {
      method: 'GET',
      path: '/friend-requests',
      handler: 'friend-requests.findAll',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'POST',
      path: '/friend-requests',
      handler: 'friend-requests.create',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/friend-requests/:id/accept',
      handler: 'friend-requests.accept',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/friend-requests/:id/reject',
      handler: 'friend-requests.reject',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'DELETE',
      path: '/friend-requests/:id',
      handler: 'friend-requests.delete',
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};

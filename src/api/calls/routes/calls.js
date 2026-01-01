'use strict';

module.exports = {
  routes: [
    {
      method: 'POST',
      path: '/calls',
      handler: 'calls.create',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/calls/:id',
      handler: 'calls.update',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'GET',
      path: '/calls/history',
      handler: 'calls.history',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'GET',
      path: '/calls/:id',
      handler: 'calls.findOne',
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};

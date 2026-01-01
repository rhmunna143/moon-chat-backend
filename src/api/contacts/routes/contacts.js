'use strict';

module.exports = {
  routes: [
    {
      method: 'GET',
      path: '/contacts',
      handler: 'contacts.findAll',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/contacts/:id',
      handler: 'contacts.update',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/contacts/:id/block',
      handler: 'contacts.block',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/contacts/:id/unblock',
      handler: 'contacts.unblock',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'PUT',
      path: '/contacts/:id/verify',
      handler: 'contacts.verify',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'DELETE',
      path: '/contacts/:id',
      handler: 'contacts.delete',
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};

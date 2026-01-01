'use strict';

module.exports = {
  routes: [
    {
      method: 'POST',
      path: '/keys/bundle',
      handler: 'keys.uploadBundle',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'GET',
      path: '/keys/bundle/:userId',
      handler: 'keys.getBundle',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'POST',
      path: '/keys/onetime',
      handler: 'keys.addOneTimeKeys',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'DELETE',
      path: '/keys/onetime/:keyId',
      handler: 'keys.deleteOneTimeKey',
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};

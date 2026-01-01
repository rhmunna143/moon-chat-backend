'use strict';

module.exports = {
  routes: [
    {
      method: 'POST',
      path: '/files/init',
      handler: 'files.initUpload',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'POST',
      path: '/files/:fileId/chunk',
      handler: 'files.uploadChunk',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'POST',
      path: '/files/:fileId/complete',
      handler: 'files.completeUpload',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'GET',
      path: '/files/:fileId',
      handler: 'files.getFileInfo',
      config: {
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'GET',
      path: '/files/:fileId/chunk/:index',
      handler: 'files.downloadChunk',
      config: {
        auth: false, // Uses token-based auth
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'POST',
      path: '/files/:fileId/downloaded',
      handler: 'files.markDownloaded',
      config: {
        auth: false, // Uses token-based auth
        policies: [],
        middlewares: [],
      },
    },
    {
      method: 'DELETE',
      path: '/files/:fileId',
      handler: 'files.deleteFile',
      config: {
        policies: [],
        middlewares: [],
      },
    },
  ],
};

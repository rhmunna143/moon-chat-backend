'use strict';

const { createCoreController } = require('@strapi/strapi').factories;

module.exports = createCoreController('api::file-chunk.file-chunk');

'use strict';

const { createCoreController } = require('@strapi/strapi').factories;

module.exports = createCoreController('api::encryption-key.encryption-key');

'use strict';

const { createCoreController } = require('@strapi/strapi').factories;

module.exports = createCoreController('api::friend-request.friend-request');

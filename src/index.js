'use strict';

module.exports = {
  /**
   * An asynchronous register function that runs before
   * your application is initialized.
   *
   * This gives you an opportunity to extend code.
   */
  register(/*{ strapi }*/) {},

  /**
   * An asynchronous bootstrap function that runs before
   * your application gets started.
   *
   * This gives you an opportunity to set up your data model,
   * run jobs, or perform some special logic.
   */
  async bootstrap({ strapi }) {
    // Initialize Socket.io
    const initSocket = require('./services/socket');
    initSocket(strapi);

    console.log('✅ Socket.io initialized');

    // Create temp-files directory if it doesn't exist
    const fs = require('fs').promises;
    const tempFilesPath = process.env.TEMP_FILES_PATH || './temp-files';
    try {
      await fs.mkdir(tempFilesPath, { recursive: true });
      console.log('✅ Temp files directory ready');
    } catch (error) {
      console.error('Failed to create temp-files directory:', error);
    }

    // Setup default permissions for authenticated users
    await setupPermissions(strapi);
  },
};

/**
 * Setup default API permissions
 */
async function setupPermissions(strapi) {
  // Get authenticated role
  const authenticatedRole = await strapi.query('plugin::users-permissions.role').findOne({
    where: { type: 'authenticated' },
  });

  if (!authenticatedRole) {
    console.log('⚠️ Authenticated role not found, skipping permissions setup');
    return;
  }

  // Get public role
  const publicRole = await strapi.query('plugin::users-permissions.role').findOne({
    where: { type: 'public' },
  });

  // Permissions for authenticated users
  const authenticatedPermissions = [
    // Auth
    { action: 'api::auth.auth.me', enabled: true },
    { action: 'api::auth.auth.updateMe', enabled: true },
    // Keys
    { action: 'api::keys.keys.uploadBundle', enabled: true },
    { action: 'api::keys.keys.getBundle', enabled: true },
    { action: 'api::keys.keys.addOneTimeKeys', enabled: true },
    { action: 'api::keys.keys.deleteOneTimeKey', enabled: true },
    // Friend Requests
    { action: 'api::friend-requests.friend-requests.findAll', enabled: true },
    { action: 'api::friend-requests.friend-requests.create', enabled: true },
    { action: 'api::friend-requests.friend-requests.accept', enabled: true },
    { action: 'api::friend-requests.friend-requests.reject', enabled: true },
    { action: 'api::friend-requests.friend-requests.delete', enabled: true },
    // Contacts
    { action: 'api::contacts.contacts.findAll', enabled: true },
    { action: 'api::contacts.contacts.update', enabled: true },
    { action: 'api::contacts.contacts.block', enabled: true },
    { action: 'api::contacts.contacts.unblock', enabled: true },
    { action: 'api::contacts.contacts.verify', enabled: true },
    { action: 'api::contacts.contacts.delete', enabled: true },
    // Conversations
    { action: 'api::conversations.conversations.findAll', enabled: true },
    { action: 'api::conversations.conversations.create', enabled: true },
    { action: 'api::conversations.conversations.findOne', enabled: true },
    { action: 'api::conversations.conversations.getMessages', enabled: true },
    { action: 'api::conversations.conversations.update', enabled: true },
    // Messages
    { action: 'api::messages.messages.create', enabled: true },
    { action: 'api::messages.messages.markRead', enabled: true },
    { action: 'api::messages.messages.markReadBulk', enabled: true },
    { action: 'api::messages.messages.markDelivered', enabled: true },
    // Files
    { action: 'api::files.files.initUpload', enabled: true },
    { action: 'api::files.files.uploadChunk', enabled: true },
    { action: 'api::files.files.completeUpload', enabled: true },
    { action: 'api::files.files.getFileInfo', enabled: true },
    { action: 'api::files.files.downloadChunk', enabled: true },
    { action: 'api::files.files.markDownloaded', enabled: true },
    { action: 'api::files.files.deleteFile', enabled: true },
    // Calls
    { action: 'api::calls.calls.create', enabled: true },
    { action: 'api::calls.calls.update', enabled: true },
    { action: 'api::calls.calls.findOne', enabled: true },
    { action: 'api::calls.calls.history', enabled: true },
  ];

  // Permissions for public users (unauthenticated)
  const publicPermissions = [
    { action: 'api::auth.auth.sendOtp', enabled: true },
    { action: 'api::auth.auth.verifyOtp', enabled: true },
    { action: 'api::auth.auth.register', enabled: true },
  ];

  // Update authenticated permissions
  for (const perm of authenticatedPermissions) {
    const existingPerm = await strapi.query('plugin::users-permissions.permission').findOne({
      where: {
        action: perm.action,
        role: authenticatedRole.id,
      },
    });

    if (existingPerm) {
      if (!existingPerm.enabled) {
        await strapi.query('plugin::users-permissions.permission').update({
          where: { id: existingPerm.id },
          data: { enabled: perm.enabled },
        });
      }
    } else {
      await strapi.query('plugin::users-permissions.permission').create({
        data: {
          action: perm.action,
          role: authenticatedRole.id,
          enabled: perm.enabled,
        },
      });
    }
  }

  // Update public permissions
  if (publicRole) {
    for (const perm of publicPermissions) {
      const existingPerm = await strapi.query('plugin::users-permissions.permission').findOne({
        where: {
          action: perm.action,
          role: publicRole.id,
        },
      });

      if (existingPerm) {
        if (!existingPerm.enabled) {
          await strapi.query('plugin::users-permissions.permission').update({
            where: { id: existingPerm.id },
            data: { enabled: perm.enabled },
          });
        }
      } else {
        await strapi.query('plugin::users-permissions.permission').create({
          data: {
            action: perm.action,
            role: publicRole.id,
            enabled: perm.enabled,
          },
        });
      }
    }
  }

  console.log('✅ API permissions configured');
}

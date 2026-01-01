'use strict';

/**
 * Custom Encryption Key Controller for MoonChat
 * Handles E2EE key management
 */

module.exports = {
  /**
   * Upload key bundle
   * POST /api/keys/bundle
   */
  async uploadBundle(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { identityKey, signedPreKey, signedPreKeySignature, signedPreKeyId, oneTimePreKeys } = ctx.request.body;

    if (!identityKey || !signedPreKey || !signedPreKeySignature || signedPreKeyId === undefined) {
      return ctx.badRequest('Missing required key data');
    }

    // Check if user already has keys
    const existingKeys = await strapi.db.query('api::encryption-key.encryption-key').findOne({
      where: { user: user.id },
    });

    if (existingKeys) {
      // Update existing keys
      await strapi.entityService.update('api::encryption-key.encryption-key', existingKeys.id, {
        data: {
          identityKey,
          signedPreKey,
          signedPreKeySignature,
          signedPreKeyId,
          oneTimePreKeys: oneTimePreKeys || [],
        },
      });
    } else {
      // Create new keys
      await strapi.entityService.create('api::encryption-key.encryption-key', {
        data: {
          user: user.id,
          identityKey,
          signedPreKey,
          signedPreKeySignature,
          signedPreKeyId,
          oneTimePreKeys: oneTimePreKeys || [],
        },
      });
    }

    return ctx.send({
      success: true,
      message: 'Key bundle uploaded successfully',
    });
  },

  /**
   * Get key bundle for a user
   * GET /api/keys/bundle/:userId
   */
  async getBundle(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { userId } = ctx.params;

    const keys = await strapi.db.query('api::encryption-key.encryption-key').findOne({
      where: { user: userId },
    });

    if (!keys) {
      return ctx.notFound('No keys found for this user');
    }

    // Get one-time pre-key and remove it from the list
    let oneTimePreKey = null;
    if (keys.oneTimePreKeys && keys.oneTimePreKeys.length > 0) {
      oneTimePreKey = keys.oneTimePreKeys[0];
      const remainingKeys = keys.oneTimePreKeys.slice(1);
      
      await strapi.entityService.update('api::encryption-key.encryption-key', keys.id, {
        data: {
          oneTimePreKeys: remainingKeys,
        },
      });
    }

    return ctx.send({
      identityKey: keys.identityKey,
      signedPreKey: {
        id: keys.signedPreKeyId,
        publicKey: keys.signedPreKey.publicKey,
        signature: keys.signedPreKeySignature,
      },
      oneTimePreKey: oneTimePreKey,
    });
  },

  /**
   * Add one-time pre-keys
   * POST /api/keys/onetime
   */
  async addOneTimeKeys(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { keys: newKeys } = ctx.request.body;

    if (!newKeys || !Array.isArray(newKeys)) {
      return ctx.badRequest('Keys array is required');
    }

    const existingKeys = await strapi.db.query('api::encryption-key.encryption-key').findOne({
      where: { user: user.id },
    });

    if (!existingKeys) {
      return ctx.badRequest('No key bundle found. Please upload a bundle first.');
    }

    const combinedKeys = [...(existingKeys.oneTimePreKeys || []), ...newKeys];

    await strapi.entityService.update('api::encryption-key.encryption-key', existingKeys.id, {
      data: {
        oneTimePreKeys: combinedKeys,
      },
    });

    return ctx.send({
      success: true,
      count: combinedKeys.length,
    });
  },

  /**
   * Delete a one-time pre-key
   * DELETE /api/keys/onetime/:keyId
   */
  async deleteOneTimeKey(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { keyId } = ctx.params;

    const existingKeys = await strapi.db.query('api::encryption-key.encryption-key').findOne({
      where: { user: user.id },
    });

    if (!existingKeys) {
      return ctx.badRequest('No key bundle found');
    }

    const filteredKeys = (existingKeys.oneTimePreKeys || []).filter(
      (key) => key.id !== parseInt(keyId)
    );

    await strapi.entityService.update('api::encryption-key.encryption-key', existingKeys.id, {
      data: {
        oneTimePreKeys: filteredKeys,
      },
    });

    return ctx.send({
      success: true,
    });
  },
};

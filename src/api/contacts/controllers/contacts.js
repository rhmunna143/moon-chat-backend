'use strict';

/**
 * Custom Contacts Controller for MoonChat
 */

module.exports = {
  /**
   * Get all contacts
   * GET /api/contacts
   */
  async findAll(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const contacts = await strapi.db.query('api::contact.contact').findMany({
      where: { owner: user.id },
      populate: ['user', 'user.avatar'],
    });

    return ctx.send(
      contacts.map((contact) => ({
        id: contact.id,
        user: {
          id: contact.user.id,
          name: contact.user.name,
          phoneNumber: contact.user.phoneNumber,
          avatar: contact.user.avatar,
          about: contact.user.about,
          lastSeen: contact.user.lastSeen,
          isOnline: contact.user.isOnline,
        },
        nickname: contact.nickname,
        isFavorite: contact.isFavorite,
        isBlocked: contact.isBlocked,
        isVerified: contact.isVerified,
      }))
    );
  },

  /**
   * Update a contact
   * PUT /api/contacts/:id
   */
  async update(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;
    const { nickname, isFavorite } = ctx.request.body;

    const contact = await strapi.entityService.findOne('api::contact.contact', id, {
      populate: ['owner'],
    });

    if (!contact) {
      return ctx.notFound('Contact not found');
    }

    if (contact.owner.id !== user.id) {
      return ctx.forbidden('You can only update your own contacts');
    }

    const updateData = {};
    if (nickname !== undefined) updateData.nickname = nickname;
    if (isFavorite !== undefined) updateData.isFavorite = isFavorite;

    const updatedContact = await strapi.entityService.update('api::contact.contact', id, {
      data: updateData,
      populate: ['user', 'user.avatar'],
    });

    return ctx.send({
      id: updatedContact.id,
      user: {
        id: updatedContact.user.id,
        name: updatedContact.user.name,
        phoneNumber: updatedContact.user.phoneNumber,
        avatar: updatedContact.user.avatar,
      },
      nickname: updatedContact.nickname,
      isFavorite: updatedContact.isFavorite,
      isBlocked: updatedContact.isBlocked,
      isVerified: updatedContact.isVerified,
    });
  },

  /**
   * Block a contact
   * PUT /api/contacts/:id/block
   */
  async block(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    const contact = await strapi.entityService.findOne('api::contact.contact', id, {
      populate: ['owner'],
    });

    if (!contact) {
      return ctx.notFound('Contact not found');
    }

    if (contact.owner.id !== user.id) {
      return ctx.forbidden('You can only block your own contacts');
    }

    await strapi.entityService.update('api::contact.contact', id, {
      data: { isBlocked: true },
    });

    return ctx.send({
      isBlocked: true,
    });
  },

  /**
   * Unblock a contact
   * PUT /api/contacts/:id/unblock
   */
  async unblock(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    const contact = await strapi.entityService.findOne('api::contact.contact', id, {
      populate: ['owner'],
    });

    if (!contact) {
      return ctx.notFound('Contact not found');
    }

    if (contact.owner.id !== user.id) {
      return ctx.forbidden('You can only unblock your own contacts');
    }

    await strapi.entityService.update('api::contact.contact', id, {
      data: { isBlocked: false },
    });

    return ctx.send({
      isBlocked: false,
    });
  },

  /**
   * Verify a contact (security verification)
   * PUT /api/contacts/:id/verify
   */
  async verify(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    const contact = await strapi.entityService.findOne('api::contact.contact', id, {
      populate: ['owner'],
    });

    if (!contact) {
      return ctx.notFound('Contact not found');
    }

    if (contact.owner.id !== user.id) {
      return ctx.forbidden('You can only verify your own contacts');
    }

    await strapi.entityService.update('api::contact.contact', id, {
      data: { isVerified: true },
    });

    return ctx.send({
      isVerified: true,
    });
  },

  /**
   * Delete a contact
   * DELETE /api/contacts/:id
   */
  async delete(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { id } = ctx.params;

    const contact = await strapi.entityService.findOne('api::contact.contact', id, {
      populate: ['owner', 'user'],
    });

    if (!contact) {
      return ctx.notFound('Contact not found');
    }

    if (contact.owner.id !== user.id) {
      return ctx.forbidden('You can only delete your own contacts');
    }

    // Delete the contact for this user
    await strapi.entityService.delete('api::contact.contact', id);

    // Optionally delete the reverse contact
    const reverseContact = await strapi.db.query('api::contact.contact').findOne({
      where: {
        owner: contact.user.id,
        user: user.id,
      },
    });

    if (reverseContact) {
      await strapi.entityService.delete('api::contact.contact', reverseContact.id);
    }

    return ctx.send({
      success: true,
    });
  },
};

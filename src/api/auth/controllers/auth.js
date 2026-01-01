'use strict';

/**
 * Custom Auth Controller for MoonChat
 * Handles phone-based OTP authentication
 */

const { parsePhoneNumberFromString } = require('libphonenumber-js');
const bcrypt = require('bcryptjs');

module.exports = {
  /**
   * Send OTP to phone number
   * POST /api/auth/send-otp
   */
  async sendOtp(ctx) {
    const { phoneNumber, type = 'login' } = ctx.request.body;

    if (!phoneNumber) {
      return ctx.badRequest('Phone number is required');
    }

    // Validate phone number format
    const parsedPhone = parsePhoneNumberFromString(phoneNumber);
    if (!parsedPhone || !parsedPhone.isValid()) {
      return ctx.badRequest('Invalid phone number format');
    }

    const normalizedPhone = parsedPhone.format('E.164');

    // Check if user exists for login type
    if (type === 'login') {
      const existingUser = await strapi.db.query('plugin::users-permissions.user').findOne({
        where: { phoneNumber: normalizedPhone },
      });

      if (!existingUser) {
        return ctx.badRequest('User not found. Please register first.');
      }
    }

    // Check if user already exists for registration
    if (type === 'registration') {
      const existingUser = await strapi.db.query('plugin::users-permissions.user').findOne({
        where: { phoneNumber: normalizedPhone },
      });

      if (existingUser) {
        return ctx.badRequest('User already registered. Please login.');
      }
    }

    // Delete any existing OTPs for this phone
    await strapi.db.query('api::otp.otp').deleteMany({
      where: { phoneNumber: normalizedPhone },
    });

    // Generate 6-digit OTP
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    
    // Hash the OTP before storing
    const hashedCode = await bcrypt.hash(code, 10);

    // Set expiry (5 minutes from now)
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    // Create OTP record
    await strapi.entityService.create('api::otp.otp', {
      data: {
        phoneNumber: normalizedPhone,
        code: hashedCode,
        type,
        expiresAt,
        verified: false,
        attempts: 0,
      },
    });

    // In production, send SMS here
    // For development, log the OTP
    console.log(`[DEV] OTP for ${normalizedPhone}: ${code}`);

    return ctx.send({
      success: true,
      message: 'OTP sent successfully',
      expiresAt,
      // Include code in development mode for testing
      code: strapi.config.get('server.app.env') !== 'production' ? code : undefined,
    });
  },

  /**
   * Verify OTP and login
   * POST /api/auth/verify-otp
   */
  async verifyOtp(ctx) {
    const { phoneNumber, code, type = 'login' } = ctx.request.body;

    if (!phoneNumber || !code) {
      return ctx.badRequest('Phone number and code are required');
    }

    const parsedPhone = parsePhoneNumberFromString(phoneNumber);
    if (!parsedPhone || !parsedPhone.isValid()) {
      return ctx.badRequest('Invalid phone number format');
    }

    const normalizedPhone = parsedPhone.format('E.164');

    // Find OTP record
    const otpRecord = await strapi.db.query('api::otp.otp').findOne({
      where: {
        phoneNumber: normalizedPhone,
        type,
        verified: false,
      },
    });

    if (!otpRecord) {
      return ctx.badRequest('No OTP found or already verified');
    }

    // Check expiry
    if (new Date() > new Date(otpRecord.expiresAt)) {
      await strapi.db.query('api::otp.otp').delete({ where: { id: otpRecord.id } });
      return ctx.badRequest('OTP has expired');
    }

    // Check attempts
    if (otpRecord.attempts >= 3) {
      await strapi.db.query('api::otp.otp').delete({ where: { id: otpRecord.id } });
      return ctx.badRequest('Too many attempts. Please request a new OTP.');
    }

    // Verify OTP
    const isValid = await bcrypt.compare(code, otpRecord.code);

    if (!isValid) {
      await strapi.db.query('api::otp.otp').update({
        where: { id: otpRecord.id },
        data: { attempts: otpRecord.attempts + 1 },
      });
      return ctx.badRequest('Invalid OTP');
    }

    // Mark as verified
    await strapi.db.query('api::otp.otp').update({
      where: { id: otpRecord.id },
      data: { verified: true },
    });

    // For registration type, just confirm OTP is valid
    if (type === 'registration') {
      return ctx.send({
        success: true,
        message: 'OTP verified. Proceed with registration.',
        verified: true,
      });
    }

    // For login type, return JWT
    const user = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { phoneNumber: normalizedPhone },
      populate: ['role', 'avatar'],
    });

    if (!user) {
      return ctx.badRequest('User not found');
    }

    // Generate JWT
    const jwt = strapi.plugins['users-permissions'].services.jwt.issue({
      id: user.id,
    });

    // Update last seen
    await strapi.db.query('plugin::users-permissions.user').update({
      where: { id: user.id },
      data: { lastSeen: new Date() },
    });

    // Delete OTP record
    await strapi.db.query('api::otp.otp').delete({ where: { id: otpRecord.id } });

    return ctx.send({
      jwt,
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        name: user.name,
        avatar: user.avatar,
        about: user.about,
      },
    });
  },

  /**
   * Register new user
   * POST /api/auth/register
   */
  async register(ctx) {
    const { phoneNumber, code, name } = ctx.request.body;

    if (!phoneNumber || !code || !name) {
      return ctx.badRequest('Phone number, code, and name are required');
    }

    const parsedPhone = parsePhoneNumberFromString(phoneNumber);
    if (!parsedPhone || !parsedPhone.isValid()) {
      return ctx.badRequest('Invalid phone number format');
    }

    const normalizedPhone = parsedPhone.format('E.164');

    // Check if OTP was verified
    const otpRecord = await strapi.db.query('api::otp.otp').findOne({
      where: {
        phoneNumber: normalizedPhone,
        type: 'registration',
        verified: true,
      },
    });

    if (!otpRecord) {
      return ctx.badRequest('Please verify OTP first');
    }

    // Check if user already exists
    const existingUser = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { phoneNumber: normalizedPhone },
    });

    if (existingUser) {
      return ctx.badRequest('User already registered');
    }

    // Get default authenticated role
    const defaultRole = await strapi.db.query('plugin::users-permissions.role').findOne({
      where: { type: 'authenticated' },
    });

    // Handle avatar upload if present
    let avatarId = null;
    if (ctx.request.files && ctx.request.files.avatar) {
      const uploadedFiles = await strapi.plugins.upload.services.upload.upload({
        data: {},
        files: ctx.request.files.avatar,
      });
      avatarId = uploadedFiles[0].id;
    }

    // Create user
    const user = await strapi.entityService.create('plugin::users-permissions.user', {
      data: {
        username: normalizedPhone,
        email: `${normalizedPhone.replace('+', '')}@moonchat.local`,
        phoneNumber: normalizedPhone,
        name,
        password: Math.random().toString(36).slice(-8), // Random password (not used)
        confirmed: true,
        provider: 'local',
        role: defaultRole.id,
        avatar: avatarId,
      },
      populate: ['avatar'],
    });

    // Delete OTP record
    await strapi.db.query('api::otp.otp').delete({ where: { id: otpRecord.id } });

    // Generate JWT
    const jwt = strapi.plugins['users-permissions'].services.jwt.issue({
      id: user.id,
    });

    return ctx.send({
      jwt,
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        name: user.name,
        avatar: user.avatar,
        about: user.about,
      },
    });
  },

  /**
   * Get current user profile
   * GET /api/users/me
   */
  async me(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const fullUser = await strapi.entityService.findOne('plugin::users-permissions.user', user.id, {
      populate: ['avatar'],
    });

    return ctx.send({
      id: fullUser.id,
      phoneNumber: fullUser.phoneNumber,
      name: fullUser.name,
      avatar: fullUser.avatar,
      about: fullUser.about,
      lastSeen: fullUser.lastSeen,
      isOnline: fullUser.isOnline,
      privacySettings: fullUser.privacySettings,
    });
  },

  /**
   * Update current user profile
   * PUT /api/users/me
   */
  async updateMe(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { name, about, privacySettings } = ctx.request.body;

    const updateData = {};
    if (name) updateData.name = name;
    if (about !== undefined) updateData.about = about;
    if (privacySettings) updateData.privacySettings = privacySettings;

    // Handle avatar upload
    if (ctx.request.files && ctx.request.files.avatar) {
      const uploadedFiles = await strapi.plugins.upload.services.upload.upload({
        data: {},
        files: ctx.request.files.avatar,
      });
      updateData.avatar = uploadedFiles[0].id;
    }

    const updatedUser = await strapi.entityService.update('plugin::users-permissions.user', user.id, {
      data: updateData,
      populate: ['avatar'],
    });

    return ctx.send({
      id: updatedUser.id,
      phoneNumber: updatedUser.phoneNumber,
      name: updatedUser.name,
      avatar: updatedUser.avatar,
      about: updatedUser.about,
      privacySettings: updatedUser.privacySettings,
    });
  },
};

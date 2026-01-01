'use strict';

const fs = require('fs').promises;

module.exports = {
  /**
   * File Cleanup Job
   * Runs every 15 minutes to clean up expired and downloaded files
   */
  fileCleanup: {
    task: async ({ strapi }) => {
      console.log('[CRON] Running file cleanup job...');

      try {
        const now = new Date();

        // Find files to delete (expired or fully downloaded)
        const files = await strapi.db.query('api::temp-file.temp-file').findMany({
          where: {
            $or: [
              { expiresAt: { $lt: now } },
              { status: 'downloaded' },
              { status: 'expired' },
            ],
          },
        });

        let deletedCount = 0;

        for (const file of files) {
          try {
            // Delete chunks from filesystem
            const chunks = await strapi.db.query('api::file-chunk.file-chunk').findMany({
              where: { tempFile: file.id },
            });

            for (const chunk of chunks) {
              try {
                await fs.unlink(chunk.chunkPath);
              } catch (e) {
                // File may already be deleted
              }
              await strapi.db.query('api::file-chunk.file-chunk').delete({
                where: { id: chunk.id },
              });
            }

            // Delete file directory
            if (file.storagePath) {
              try {
                await fs.rm(file.storagePath, { recursive: true });
              } catch (e) {
                // Directory may already be deleted
              }
            }

            // Delete file record
            await strapi.db.query('api::temp-file.temp-file').delete({
              where: { id: file.id },
            });

            deletedCount++;
          } catch (error) {
            console.error(`[CRON] Error deleting file ${file.fileId}:`, error);
          }
        }

        if (deletedCount > 0) {
          console.log(`[CRON] File cleanup: Deleted ${deletedCount} files`);
        }
      } catch (error) {
        console.error('[CRON] File cleanup job error:', error);
      }
    },
    options: {
      rule: '*/15 * * * *', // Every 15 minutes
    },
  },

  /**
   * OTP Cleanup Job
   * Runs every hour to clean up expired OTPs
   */
  otpCleanup: {
    task: async ({ strapi }) => {
      console.log('[CRON] Running OTP cleanup job...');

      try {
        const result = await strapi.db.query('api::otp.otp').deleteMany({
          where: {
            expiresAt: { $lt: new Date() },
          },
        });

        if (result.count > 0) {
          console.log(`[CRON] OTP cleanup: Deleted ${result.count} expired OTPs`);
        }
      } catch (error) {
        console.error('[CRON] OTP cleanup job error:', error);
      }
    },
    options: {
      rule: '0 * * * *', // Every hour
    },
  },

  /**
   * Missed Calls Cleanup Job
   * Runs every 5 minutes to mark unanswered calls as missed
   */
  missedCallsCleanup: {
    task: async ({ strapi }) => {
      try {
        // Mark calls that have been ringing for more than 60 seconds as missed
        const oneMinuteAgo = new Date(Date.now() - 60 * 1000);

        const calls = await strapi.db.query('api::call.call').findMany({
          where: {
            status: 'ringing',
            createdAt: { $lt: oneMinuteAgo },
          },
          populate: ['receiver'],
        });

        for (const call of calls) {
          await strapi.db.query('api::call.call').update({
            where: { id: call.id },
            data: {
              status: 'missed',
              endedAt: new Date(),
            },
          });

          // Notify via socket if available
          if (strapi.io) {
            strapi.io.to(`user:${call.receiver.id}`).emit('call:missed', {
              callId: call.id,
            });
          }
        }

        if (calls.length > 0) {
          console.log(`[CRON] Marked ${calls.length} calls as missed`);
        }
      } catch (error) {
        console.error('[CRON] Missed calls cleanup error:', error);
      }
    },
    options: {
      rule: '*/5 * * * *', // Every 5 minutes
    },
  },
};

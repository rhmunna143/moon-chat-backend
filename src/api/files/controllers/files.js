'use strict';

/**
 * Custom Files Controller for MoonChat
 * Handles chunked file upload/download with zero-storage pattern
 */

const { v4: uuidv4 } = require('uuid');
const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

const TEMP_FILES_PATH = process.env.TEMP_FILES_PATH || './temp-files';
const MAX_FILE_SIZE = parseInt(process.env.MAX_FILE_SIZE) || 2147483648; // 2GB
const DEFAULT_EXPIRY_HOURS = parseInt(process.env.DEFAULT_FILE_EXPIRY_HOURS) || 24;

module.exports = {
  /**
   * Initialize file upload
   * POST /api/files/init
   */
  async initUpload(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { fileName, fileSize, mimeType, totalChunks, expiryHours, maxDownloads } = ctx.request.body;

    if (!fileName || !fileSize || !mimeType || !totalChunks) {
      return ctx.badRequest('Missing required fields');
    }

    if (fileSize > MAX_FILE_SIZE) {
      return ctx.badRequest(`File size exceeds maximum allowed (${MAX_FILE_SIZE} bytes)`);
    }

    const fileId = uuidv4();
    const uploadToken = crypto.randomBytes(32).toString('hex');
    const storagePath = path.join(TEMP_FILES_PATH, fileId);

    // Create storage directory
    await fs.mkdir(storagePath, { recursive: true });

    // Calculate expiry
    const hours = expiryHours || DEFAULT_EXPIRY_HOURS;
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

    // Create temp file record
    const tempFile = await strapi.entityService.create('api::temp-file.temp-file', {
      data: {
        fileId,
        uploadedBy: user.id,
        fileName,
        fileSize: fileSize.toString(),
        mimeType,
        totalChunks,
        uploadedChunks: 0,
        storagePath,
        downloadToken: uploadToken, // Use as both upload and initial token
        expiresAt,
        maxDownloads: maxDownloads || 1,
        downloadCount: 0,
        status: 'uploading',
      },
    });

    return ctx.send({
      fileId,
      uploadToken,
      storagePath: fileId, // Public reference
      expiresAt,
    });
  },

  /**
   * Upload a chunk
   * POST /api/files/:fileId/chunk
   */
  async uploadChunk(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { fileId } = ctx.params;
    const { chunkIndex, nonce } = ctx.request.body;

    if (chunkIndex === undefined || !nonce) {
      return ctx.badRequest('Chunk index and nonce are required');
    }

    // Get temp file
    const tempFile = await strapi.db.query('api::temp-file.temp-file').findOne({
      where: { fileId },
      populate: ['uploadedBy'],
    });

    if (!tempFile) {
      return ctx.notFound('File not found');
    }

    if (tempFile.uploadedBy.id !== user.id) {
      return ctx.forbidden('You can only upload to your own files');
    }

    if (tempFile.status !== 'uploading') {
      return ctx.badRequest('File upload is not in progress');
    }

    // Handle chunk file
    if (!ctx.request.files || !ctx.request.files.chunk) {
      return ctx.badRequest('Chunk data is required');
    }

    const chunkFile = ctx.request.files.chunk;
    const chunkPath = path.join(tempFile.storagePath, `chunk_${chunkIndex}`);

    // Read and save chunk
    const chunkData = await fs.readFile(chunkFile.filepath);
    await fs.writeFile(chunkPath, chunkData);

    // Create chunk record
    await strapi.entityService.create('api::file-chunk.file-chunk', {
      data: {
        tempFile: tempFile.id,
        chunkIndex: parseInt(chunkIndex),
        chunkPath,
        chunkSize: chunkData.length,
        nonce,
      },
    });

    // Update uploaded chunks count
    const newCount = tempFile.uploadedChunks + 1;
    await strapi.entityService.update('api::temp-file.temp-file', tempFile.id, {
      data: { uploadedChunks: newCount },
    });

    return ctx.send({
      success: true,
      uploadedChunks: newCount,
      totalChunks: tempFile.totalChunks,
    });
  },

  /**
   * Complete file upload
   * POST /api/files/:fileId/complete
   */
  async completeUpload(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { fileId } = ctx.params;
    const { checksum } = ctx.request.body;

    // Get temp file
    const tempFile = await strapi.db.query('api::temp-file.temp-file').findOne({
      where: { fileId },
      populate: ['uploadedBy'],
    });

    if (!tempFile) {
      return ctx.notFound('File not found');
    }

    if (tempFile.uploadedBy.id !== user.id) {
      return ctx.forbidden('You can only complete your own uploads');
    }

    if (tempFile.uploadedChunks !== tempFile.totalChunks) {
      return ctx.badRequest(
        `Upload incomplete: ${tempFile.uploadedChunks}/${tempFile.totalChunks} chunks uploaded`
      );
    }

    // Generate download token
    const downloadToken = crypto.randomBytes(32).toString('hex');

    // Update file status
    await strapi.entityService.update('api::temp-file.temp-file', tempFile.id, {
      data: {
        status: 'ready',
        checksum: checksum || null,
        downloadToken,
      },
    });

    return ctx.send({
      success: true,
      downloadToken,
      expiresAt: tempFile.expiresAt,
    });
  },

  /**
   * Get file info
   * GET /api/files/:fileId
   */
  async getFileInfo(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { fileId } = ctx.params;

    const tempFile = await strapi.db.query('api::temp-file.temp-file').findOne({
      where: { fileId },
    });

    if (!tempFile) {
      return ctx.notFound('File not found');
    }

    return ctx.send({
      fileId: tempFile.fileId,
      fileName: tempFile.fileName,
      fileSize: tempFile.fileSize,
      mimeType: tempFile.mimeType,
      totalChunks: tempFile.totalChunks,
      uploadedChunks: tempFile.uploadedChunks,
      status: tempFile.status,
      expiresAt: tempFile.expiresAt,
      downloadCount: tempFile.downloadCount,
      maxDownloads: tempFile.maxDownloads,
    });
  },

  /**
   * Download a chunk
   * GET /api/files/:fileId/chunk/:index
   */
  async downloadChunk(ctx) {
    const { fileId, index } = ctx.params;
    const { token } = ctx.query;

    if (!token) {
      return ctx.unauthorized('Download token is required');
    }

    // Get temp file
    const tempFile = await strapi.db.query('api::temp-file.temp-file').findOne({
      where: { fileId, downloadToken: token },
    });

    if (!tempFile) {
      return ctx.notFound('File not found or invalid token');
    }

    if (tempFile.status !== 'ready') {
      return ctx.badRequest('File is not ready for download');
    }

    if (new Date() > new Date(tempFile.expiresAt)) {
      return ctx.badRequest('File has expired');
    }

    // Get chunk
    const chunk = await strapi.db.query('api::file-chunk.file-chunk').findOne({
      where: {
        tempFile: tempFile.id,
        chunkIndex: parseInt(index),
      },
    });

    if (!chunk) {
      return ctx.notFound('Chunk not found');
    }

    // Read chunk data
    try {
      const chunkData = await fs.readFile(chunk.chunkPath);

      ctx.set('Content-Type', 'application/octet-stream');
      ctx.set('Content-Disposition', `attachment; filename="chunk_${index}"`);
      ctx.set('X-Chunk-Nonce', chunk.nonce);
      ctx.set('X-Chunk-Size', chunk.chunkSize.toString());

      ctx.body = chunkData;
    } catch (error) {
      return ctx.notFound('Chunk data not found');
    }
  },

  /**
   * Mark file as downloaded
   * POST /api/files/:fileId/downloaded
   */
  async markDownloaded(ctx) {
    const { fileId } = ctx.params;
    const { token } = ctx.request.body;

    if (!token) {
      return ctx.badRequest('Download token is required');
    }

    // Get temp file
    const tempFile = await strapi.db.query('api::temp-file.temp-file').findOne({
      where: { fileId, downloadToken: token },
      populate: ['uploadedBy'],
    });

    if (!tempFile) {
      return ctx.notFound('File not found or invalid token');
    }

    const newCount = tempFile.downloadCount + 1;
    const shouldDelete = newCount >= tempFile.maxDownloads;

    await strapi.entityService.update('api::temp-file.temp-file', tempFile.id, {
      data: {
        downloadCount: newCount,
        status: shouldDelete ? 'downloaded' : 'ready',
      },
    });

    // Notify uploader
    if (strapi.io) {
      strapi.io.to(`user:${tempFile.uploadedBy.id}`).emit('file:downloaded', {
        fileId,
        downloadCount: newCount,
        remaining: tempFile.maxDownloads - newCount,
      });
    }

    return ctx.send({
      success: true,
      remaining: tempFile.maxDownloads - newCount,
    });
  },

  /**
   * Delete a file
   * DELETE /api/files/:fileId
   */
  async deleteFile(ctx) {
    const user = ctx.state.user;

    if (!user) {
      return ctx.unauthorized('You must be logged in');
    }

    const { fileId } = ctx.params;

    const tempFile = await strapi.db.query('api::temp-file.temp-file').findOne({
      where: { fileId },
      populate: ['uploadedBy'],
    });

    if (!tempFile) {
      return ctx.notFound('File not found');
    }

    if (tempFile.uploadedBy.id !== user.id) {
      return ctx.forbidden('You can only delete your own files');
    }

    // Delete chunks from filesystem
    const chunks = await strapi.db.query('api::file-chunk.file-chunk').findMany({
      where: { tempFile: tempFile.id },
    });

    for (const chunk of chunks) {
      try {
        await fs.unlink(chunk.chunkPath);
      } catch (e) {
        // Ignore errors
      }
      await strapi.db.query('api::file-chunk.file-chunk').delete({ where: { id: chunk.id } });
    }

    // Delete directory
    try {
      await fs.rm(tempFile.storagePath, { recursive: true });
    } catch (e) {
      // Ignore errors
    }

    // Delete record
    await strapi.entityService.delete('api::temp-file.temp-file', tempFile.id);

    return ctx.send({
      success: true,
    });
  },
};

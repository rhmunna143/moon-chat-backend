# MoonChat Backend PRD v1.0 (Complete)
## Author: Rabbi Haque Munna | Supervisor: Brozolal Mondol

---

## Quick Reference

| Item | Value |
|------|-------|
| **Stack** | Strapi v4, Node.js 18+, Socket.io |
| **Database** | SQLite (dev), MySQL (prod) |
| **Security** | Zero-knowledge (encrypted messages only) |

---

## 1. Project Structure

```
moonchat-backend/
├── config/
│   ├── database.js
│   ├── server.js
│   ├── middlewares. js
│   └── cron-tasks.js
├── temp-files/                    # Encrypted file storage
├── src/
│   ├── api/
│   │   ├── otp/
│   │   ├── encryption-key/
│   │   ├── friend-request/
│   │   ├── contact/
│   │   ├── conversation/
│   │   ├── message/
│   │   ├── temp-file/
│   │   ├── file-chunk/
│   │   └── call/
│   ├── extensions/users-permissions/
│   ├── middlewares/
│   ├── policies/
│   └── services/
│       ├── socket/
│       │   ├── index.js
│       │   ├── chat.socket.js
│       │   ├── call.socket.js
│       │   └── presence.socket.js
│       └── jobs/
│           ├── file-cleanup.js
│           └── expired-otp.js
```

---

## 2. Dependencies

```json
{
  "@strapi/strapi": "^4.15.0",
  "@strapi/plugin-users-permissions": "^4.15.0",
  "socket.io":  "^4.7.0",
  "node-cron": "^3.0.0",
  "uuid": "^9.0.0",
  "libphonenumber-js": "^1.10.0",
  "bcryptjs":  "^2.4.3",
  "mime-types": "^2.1.0"
}
```

---

## 3. Database Schemas

### User (Extended)
```json
{
  "phoneNumber": { "type": "string", "unique": true, "required": true },
  "name":  { "type": "string", "required": true, "maxLength": 50 },
  "avatar": { "type": "media", "allowedTypes": ["images"] },
  "about": { "type": "string", "maxLength": 140, "default": "Hey there!  I'm using MoonChat 🌙" },
  "lastSeen": { "type": "datetime" },
  "isOnline": { "type": "boolean", "default": false },
  "socketId": { "type": "string", "private": true },
  "privacySettings": { "type": "json" }
}
```

### OTP
```json
{
  "phoneNumber": { "type": "string", "required": true },
  "code":  { "type": "string", "required": true, "private": true },
  "type": { "type": "enumeration", "enum": ["registration", "login"] },
  "expiresAt": { "type": "datetime", "required": true },
  "verified": { "type": "boolean", "default": false },
  "attempts": { "type": "integer", "default": 0 }
}
```

### Encryption Key (Public Keys Only)
```json
{
  "user": { "type": "relation", "relation": "oneToOne", "target": "user", "unique": true },
  "identityKey": { "type": "text", "required": true },
  "signedPreKey": { "type": "json", "required": true },
  "signedPreKeySignature": { "type": "text", "required": true },
  "signedPreKeyId": { "type": "integer", "required": true },
  "oneTimePreKeys": { "type": "json", "default": [] }
}
```

### Friend Request
```json
{
  "sender": { "type": "relation", "relation": "manyToOne", "target": "user", "required": true },
  "receiverPhone": { "type": "string", "required": true },
  "receiver": { "type": "relation", "relation": "manyToOne", "target": "user" },
  "status": { "type": "enumeration", "enum": ["pending", "accepted", "rejected", "blocked", "cancelled"], "default": "pending" },
  "message": { "type": "text", "maxLength": 200 },
  "respondedAt": { "type": "datetime" }
}
```

### Contact
```json
{
  "owner": { "type": "relation", "relation": "manyToOne", "target": "user", "required": true },
  "user": { "type": "relation", "relation": "manyToOne", "target": "user", "required": true },
  "nickname": { "type": "string", "maxLength": 50 },
  "isFavorite": { "type": "boolean", "default": false },
  "isBlocked": { "type": "boolean", "default":  false },
  "isVerified": { "type": "boolean", "default": false }
}
```

### Conversation
```json
{
  "type": { "type": "enumeration", "enum": ["private", "group"], "default": "private" },
  "participants": { "type":  "relation", "relation": "manyToMany", "target": "user" },
  "lastMessageAt": { "type": "datetime" },
  "groupName": { "type": "string", "maxLength": 100 },
  "groupAvatar": { "type": "media" }
}
```

### Message (Encrypted)
```json
{
  "conversation": { "type": "relation", "relation": "manyToOne", "target": "conversation", "required": true },
  "sender": { "type": "relation", "relation": "manyToOne", "target": "user", "required": true },
  "type": { "type": "enumeration", "enum": ["text", "image", "video", "audio", "document", "voice_note", "large_file"], "default": "text" },
  "encryptedContent": { "type":  "text", "required": true },
  "nonce": { "type": "string", "required": true },
  "encryptionHeader": { "type": "json" },
  "tempFile": { "type": "relation", "relation": "oneToOne", "target": "temp-file" },
  "status": { "type": "enumeration", "enum": ["sent", "delivered", "read"], "default": "sent" },
  "readBy": { "type": "relation", "relation": "manyToMany", "target": "user" }
}
```

### Temp File (Zero-Storage)
```json
{
  "fileId": { "type": "uid", "required": true },
  "uploadedBy": { "type": "relation", "relation": "manyToOne", "target": "user", "required": true },
  "fileName": { "type": "string", "required": true },
  "fileSize": { "type": "biginteger", "required": true },
  "mimeType": { "type": "string", "required": true },
  "totalChunks": { "type":  "integer", "required": true },
  "uploadedChunks": { "type": "integer", "default": 0 },
  "checksum": { "type": "string" },
  "storagePath": { "type": "string", "private": true },
  "downloadToken": { "type": "string", "private": true },
  "expiresAt":  { "type": "datetime", "required": true },
  "maxDownloads": { "type":  "integer", "default": 1 },
  "downloadCount": { "type": "integer", "default": 0 },
  "status": { "type": "enumeration", "enum": ["uploading", "ready", "downloaded", "expired", "deleted"], "default": "uploading" }
}
```

### File Chunk
```json
{
  "tempFile": { "type": "relation", "relation": "manyToOne", "target": "temp-file", "required": true },
  "chunkIndex": { "type": "integer", "required": true },
  "chunkPath": { "type": "string", "required": true, "private": true },
  "chunkSize": { "type":  "integer", "required": true },
  "nonce": { "type": "string", "required": true }
}
```

### Call
```json
{
  "caller": { "type": "relation", "relation": "manyToOne", "target": "user", "required": true },
  "receiver": { "type": "relation", "relation": "manyToOne", "target": "user", "required": true },
  "type": { "type": "enumeration", "enum": ["audio", "video"], "required": true },
  "status": { "type": "enumeration", "enum": ["initiating", "ringing", "ongoing", "ended", "missed", "rejected"], "default": "initiating" },
  "startedAt": { "type": "datetime" },
  "endedAt": { "type": "datetime" },
  "duration": { "type": "integer", "default": 0 }
}
```

---

## 4. API Endpoints

### Authentication
```javascript
// POST /api/auth/send-otp
{ phoneNumber:  "+8801712345678", type: "login" }
-> { success: true, expiresAt: "..." }

// POST /api/auth/verify-otp
{ phoneNumber: "+8801712345678", code: "123456", type: "login" }
-> { jwt: "...", user: { id, phoneNumber, name, avatar } }

// POST /api/auth/register
FormData { phoneNumber, code, name, avatar?  }
-> { jwt: "...", user: {... } }

// GET /api/users/me
-> { id, phoneNumber, name, avatar, about, ...  }

// PUT /api/users/me
{ name?, about? }
-> { id, name, about, ... }
```

### Encryption Keys
```javascript
// POST /api/keys/bundle
{ identityKey, signedPreKey:  { id, publicKey }, signedPreKeySignature, signedPreKeyId, oneTimePreKeys: [{ id, publicKey }] }
-> { success: true }

// GET /api/keys/bundle/: userId
-> { identityKey, signedPreKey:  { id, publicKey, signature }, oneTimePreKey?:  { id, publicKey } }

// POST /api/keys/onetime
{ keys: [{ id, publicKey }] }
-> { success: true, count: 100 }

// DELETE /api/keys/onetime/: keyId
-> { success: true }
```

### Friend Requests
```javascript
// GET /api/friend-requests
-> { received: [... ], sent: [...] }

// POST /api/friend-requests
{ receiverPhone: "+8801712345678", message?:  "Hi!" }
-> { id, sender, receiverPhone, status:  "pending", ...  }

// PUT /api/friend-requests/:id/accept
-> { success: true, contact: {... } }

// PUT /api/friend-requests/:id/reject
-> { success: true }

// DELETE /api/friend-requests/:id
-> { success: true }
```

### Contacts
```javascript
// GET /api/contacts
-> [{ id, user: {... }, nickname, isFavorite, isBlocked, isVerified }]

// PUT /api/contacts/:id
{ nickname?:  "Best Friend" }
-> { id, nickname, ...  }

// PUT /api/contacts/:id/block
-> { isBlocked: true }

// PUT /api/contacts/:id/verify
-> { isVerified: true }
```

### Conversations & Messages
```javascript
// GET /api/conversations
-> [{ id, type, participants, lastMessage, unreadCount }]

// POST /api/conversations
{ participantIds: ["userId"], type?:  "private" }
-> { id, participants, ...  }

// GET /api/conversations/:id/messages? page=1&limit=50
-> { data: [{ id, encryptedContent, nonce, sender, type, status }], pagination }

// POST /api/messages
{ conversationId, encryptedContent, nonce, type, encryptionHeader?, tempFileId? }
-> { id, conversationId, ... }

// PUT /api/messages/:id/read
-> { success: true }
```

### Files (Zero-Storage)
```javascript
// POST /api/files/init
{ fileName, fileSize, mimeType, totalChunks, expiryHours?:  24, maxDownloads?: 1 }
-> { fileId, uploadToken, storagePath }

// POST /api/files/: fileId/chunk
FormData { chunk:  Blob, chunkIndex:  number, nonce: string }
-> { success: true, uploadedChunks: 5 }

// POST /api/files/:fileId/complete
{ checksum:  "sha256..." }
-> { downloadToken, expiresAt }

// GET /api/files/: fileId
-> { fileName, fileSize, mimeType, totalChunks, expiresAt, downloadCount, maxDownloads, status }

// GET /api/files/:fileId/chunk/:index? token=xxx
-> Binary chunk data

// POST /api/files/:fileId/downloaded
-> { success: true }  // Triggers cleanup if maxDownloads reached
```

### Calls
```javascript
// POST /api/calls
{ receiverId, type:  "video" }
-> { id, caller, receiver, type, status }

// PUT /api/calls/:id
{ status: "ongoing", startedAt: "..." }
-> { id, status, ... }

// GET /api/calls/history
-> [{ id, caller, receiver, type, status, duration }]
```

---

## 5. Socket.io Implementation

### Setup (src/index.js)
```javascript
module.exports = {
  async bootstrap({ strapi }) {
    const io = require('socket.io')(strapi.server. httpServer, {
      cors: { origin: process.env.FRONTEND_URL, credentials: true }
    });
    strapi.io = io;

    // Auth middleware
    io.use(async (socket, next) => {
      try {
        const token = socket. handshake.auth.token;
        const { id } = await strapi.plugins['users-permissions'].services.jwt.verify(token);
        socket.userId = id;
        next();
      } catch (err) {
        next(new Error('Auth failed'));
      }
    });

    io.on('connection', async (socket) => {
      // Update online status
      await strapi.entityService.update('plugin::users-permissions. user', socket.userId, {
        data: { isOnline: true, socketId: socket.id }
      });
      
      socket.join(`user: ${socket.userId}`);
      socket.broadcast.emit('user:online', { userId: socket.userId });

      // Register handlers
      require('./services/socket/chat.socket')(strapi, io, socket);
      require('./services/socket/call.socket')(strapi, io, socket);

      socket.on('disconnect', async () => {
        await strapi.entityService.update('plugin::users-permissions.user', socket.userId, {
          data: { isOnline: false, lastSeen: new Date(), socketId: null }
        });
        socket.broadcast.emit('user:offline', { userId: socket.userId, lastSeen: new Date() });
      });
    });
  }
};
```

### Chat Socket (services/socket/chat.socket.js)
```javascript
module.exports = (strapi, io, socket) => {
  socket.on('message: send', async (data) => {
    const { conversationId, encryptedContent, nonce, type, encryptionHeader } = data;
    
    const message = await strapi.entityService.create('api::message. message', {
      data: { conversation: conversationId, sender: socket.userId, encryptedContent, nonce, type, encryptionHeader, status: 'sent' },
      populate: ['conversation. participants']
    });

    await strapi.entityService.update('api::conversation.conversation', conversationId, {
      data: { lastMessageAt: new Date() }
    });

    message.conversation.participants.forEach(p => {
      if (p.id !== socket.userId) {
        io.to(`user:${p.id}`).emit('message:new', {
          id: message.id, conversationId, senderId: socket.userId,
          encryptedContent, nonce, type, encryptionHeader, createdAt: message.createdAt
        });
      }
    });

    socket.emit('message:sent', { id: message.id, conversationId });
  });

  socket.on('message:read', async ({ messageIds }) => {
    for (const id of messageIds) {
      const msg = await strapi.entityService. findOne('api::message.message', id, { populate: ['readBy', 'sender'] });
      if (msg && msg.sender.id !== socket.userId) {
        const readBy = [... msg.readBy. map(u => u.id), socket.userId];
        await strapi.entityService.update('api::message.message', id, { data: { readBy, status: 'read' } });
        io.to(`user:${msg.sender.id}`).emit('message:read', { messageIds: [id], readBy:  socket.userId });
      }
    }
  });

  socket.on('typing:start', ({ conversationId }) => {
    socket.to(`conversation:${conversationId}`).emit('typing:update', { conversationId, userId: socket.userId, isTyping: true });
  });

  socket.on('typing:stop', ({ conversationId }) => {
    socket.to(`conversation:${conversationId}`).emit('typing:update', { conversationId, userId: socket.userId, isTyping: false });
  });
};
```

### Call Socket (services/socket/call.socket. js)
```javascript
module.exports = (strapi, io, socket) => {
  socket.on('call:initiate', async ({ receiverId, type, offer }) => {
    const call = await strapi.entityService.create('api::call.call', {
      data: { caller: socket.userId, receiver: receiverId, type, status: 'ringing' },
      populate: ['caller']
    });
    io.to(`user:${receiverId}`).emit('call:incoming', { call, offer });
  });

  socket.on('call:answer', async ({ callId, answer }) => {
    const call = await strapi.entityService.findOne('api::call. call', callId, { populate:  ['caller'] });
    await strapi.entityService.update('api::call.call', callId, { data: { status: 'ongoing', startedAt: new Date() } });
    io.to(`user:${call.caller.id}`).emit('call:accepted', { callId, answer });
  });

  socket.on('call:reject', async ({ callId }) => {
    const call = await strapi.entityService.findOne('api::call.call', callId, { populate: ['caller'] });
    await strapi.entityService.update('api::call.call', callId, { data: { status: 'rejected', endedAt: new Date() } });
    io.to(`user:${call.caller.id}`).emit('call:rejected', { callId });
  });

  socket.on('call:end', async ({ callId }) => {
    const call = await strapi.entityService.findOne('api::call.call', callId, { populate: ['caller', 'receiver'] });
    const duration = call.startedAt ?  Math.floor((new Date() - new Date(call.startedAt)) / 1000) : 0;
    await strapi.entityService.update('api::call. call', callId, { data:  { status: 'ended', endedAt: new Date(), duration } });
    const otherId = call.caller.id === socket.userId ? call.receiver.id : call.caller.id;
    io.to(`user:${otherId}`).emit('call:ended', { callId, duration });
  });

  socket.on('call:ice-candidate', async ({ callId, candidate }) => {
    const call = await strapi.entityService.findOne('api::call.call', callId, { populate: ['caller', 'receiver'] });
    const otherId = call.caller.id === socket.userId ? call.receiver. id : call.caller.id;
    io.to(`user:${otherId}`).emit('call:ice-candidate', { callId, candidate });
  });
};
```

---

## 6. Cron Jobs (File Cleanup)

### config/cron-tasks.js
```javascript
module.exports = {
  fileCleanup: {
    task: async ({ strapi }) => {
      const now = new Date();
      const files = await strapi.db.query('api::temp-file.temp-file').findMany({
        where: {
          $or: [
            { expiresAt: { $lt:  now } },
            { status:  'downloaded' }
          ]
        }
      });

      for (const file of files) {
        // Delete chunks from filesystem
        const chunks = await strapi.db.query('api::file-chunk.file-chunk').findMany({
          where: { tempFile: file. id }
        });
        
        for (const chunk of chunks) {
          try { await require('fs').promises.unlink(chunk.chunkPath); } catch {}
          await strapi.db.query('api::file-chunk.file-chunk').delete({ where: { id: chunk.id } });
        }

        // Delete file directory
        if (file.storagePath) {
          try { await require('fs').promises.rm(file.storagePath, { recursive: true }); } catch {}
        }

        // Delete record
        await strapi.db.query('api::temp-file.temp-file').delete({ where: { id: file.id } });
      }
    },
    options: { rule: '*/15 * * * *' }  // Every 15 minutes
  },

  otpCleanup: {
    task: async ({ strapi }) => {
      await strapi.db.query('api::otp.otp').deleteMany({
        where: { expiresAt: { $lt: new Date() } }
      });
    },
    options: { rule:  '0 * * * *' }  // Every hour
  }
};
```

### File Download Service (marks for cleanup)
```javascript
// In temp-file service
async markAsDownloaded(fileId, token) {
  const file = await strapi.db.query('api::temp-file.temp-file').findOne({
    where: { fileId, downloadToken: token }
  });

  if (! file || file.status === 'expired') throw new Error('File not available');

  const newCount = file.downloadCount + 1;
  const shouldDelete = newCount >= file.maxDownloads;

  await strapi.db.query('api::temp-file.temp-file').update({
    where: { id: file.id },
    data: { downloadCount: newCount, status: shouldDelete ? 'downloaded' : 'ready' }
  });

  // Notify sender
  if (strapi.io) {
    strapi.io.to(`user:${file.uploadedBy}`).emit('file:downloaded', { fileId });
  }

  return { remaining: file.maxDownloads - newCount };
}
```

---

## 7. Database Configuration

### Development (SQLite)
```javascript
// config/database.js
module. exports = ({ env }) => ({
  connection:  {
    client: 'sqlite',
    connection: { filename: '. tmp/data.db' },
    useNullAsDefault: true
  }
});
```

### Production (MySQL)
```javascript
module.exports = ({ env }) => ({
  connection: {
    client: 'mysql',
    connection: {
      host: env('DATABASE_HOST'),
      port: env. int('DATABASE_PORT', 3306),
      database: env('DATABASE_NAME'),
      user: env('DATABASE_USERNAME'),
      password: env('DATABASE_PASSWORD'),
      ssl: env.bool('DATABASE_SSL', false)
    }
  }
});
```

---

## 8. Environment Variables

```env
# Server
HOST=0.0.0.0
PORT=1337
NODE_ENV=development

# Secrets
APP_KEYS=key1,key2,key3,key4
API_TOKEN_SALT=your-salt
JWT_SECRET=your-jwt-secret

# Database (Dev)
DATABASE_FILENAME=. tmp/data.db

# Database (Prod)
DATABASE_HOST=localhost
DATABASE_PORT=3306
DATABASE_NAME=moonchat
DATABASE_USERNAME=moonchat
DATABASE_PASSWORD=password

# Frontend
FRONTEND_URL=http://localhost:3000

# Files
TEMP_FILES_PATH=./temp-files
MAX_FILE_SIZE=2147483648
DEFAULT_FILE_EXPIRY_HOURS=24
```

---

## 9. Development Phases

| Phase | Weeks | Tasks |
|-------|-------|-------|
| 1. Setup | 1 | Strapi, schemas |
| 2. Auth | 2 | Phone/OTP |
| 3. Keys | 3 | E2EE endpoints |
| 4. Social | 4 | Friend requests, contacts |
| 5. Chat | 5-6 | Messages, Socket.io |
| 6. Files | 7-8 | Chunked upload, cleanup |
| 7. Calls | 9 | WebRTC signaling |
| 8. Polish | 10 | Testing |

---

## 10. Copilot Prompts

```
"Create the Strapi content-type for temp-file with auto-cleanup"
"Implement the chat socket handler with message: send and typing events"
"Build the file cleanup cron job for MoonChat"
"Create the friend request controller with accept/reject"
"Implement chunked file upload endpoint"
```

---

**Version 1.0.0 | Rabbi Haque Munna | Brozolal Mondol**
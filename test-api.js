const http = require('http');

const baseUrl = 'http://localhost:1337';

// Helper function to make HTTP requests
function request(method, path, data = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });

    req.on('error', (e) => {
      reject(e);
    });

    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

// Helper to wait for server
async function waitForServer(maxAttempts = 30) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      await request('GET', '/api');
      return true;
    } catch (e) {
      console.log(`Waiting for server... (${i + 1}/${maxAttempts})`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  return false;
}

// Test results
const results = {
  passed: [],
  failed: [],
};

function logTest(name, passed, details = '') {
  if (passed) {
    results.passed.push(name);
    console.log(`✅ ${name}`);
  } else {
    results.failed.push({ name, details });
    console.log(`❌ ${name}: ${details}`);
  }
}

// Main test function
async function runTests() {
  console.log('🚀 Starting API Tests...\n');

  // Wait for server
  console.log('Waiting for server to be ready...');
  const serverReady = await waitForServer();
  if (!serverReady) {
    console.log('❌ Server did not start in time');
    process.exit(1);
  }
  console.log('Server is ready!\n');

  let jwt = null;
  let userId = null;
  let otpCode = null;
  const testPhone = '+12025551234';

  // ============ AUTH TESTS ============
  console.log('--- Authentication Tests ---\n');

  // Test 1: Send OTP for registration (new user flow)
  try {
    const res = await request('POST', '/api/auth/send-otp', {
      phoneNumber: testPhone,
      type: 'registration',
    });
    const passed = res.status === 200 && res.data.message;
    logTest('Send OTP (Registration)', passed, res.data.error?.message || JSON.stringify(res.data));
    
    // Get the OTP code from response
    if (res.data.code) {
      otpCode = res.data.code;
      console.log(`   OTP Code (dev): ${otpCode}`);
    }
  } catch (e) {
    logTest('Send OTP (Registration)', false, e.message);
  }

  // Test 2: Verify OTP for registration (if we got a code)
  if (otpCode) {
    try {
      const res = await request('POST', '/api/auth/verify-otp', {
        phoneNumber: testPhone,
        code: otpCode,
        type: 'registration',
      });
      const passed = res.status === 200;
      logTest('Verify OTP (Registration)', passed, res.data.error?.message || JSON.stringify(res.data));
    } catch (e) {
      logTest('Verify OTP (Registration)', false, e.message);
    }
  }

  // Test 3: Register user
  try {
    const res = await request('POST', '/api/auth/register', {
      phoneNumber: testPhone,
      code: otpCode, // Include the verified OTP code
      name: 'Test User',
      about: 'Testing MoonChat',
    });
    const passed = res.status === 200 && res.data.jwt;
    logTest('Register User', passed, res.data.error?.message || '');
    
    if (res.data.jwt) {
      jwt = res.data.jwt;
      userId = res.data.user.id;
      console.log(`   JWT obtained, User ID: ${userId}`);
    }
  } catch (e) {
    logTest('Register User', false, e.message);
  }

  // Test 4: Send OTP for login (existing user)
  otpCode = null;
  try {
    const res = await request('POST', '/api/auth/send-otp', {
      phoneNumber: testPhone,
      type: 'login',
    });
    const passed = res.status === 200 && res.data.message;
    logTest('Send OTP (Login)', passed, res.data.error?.message || '');
    
    if (res.data.code) {
      otpCode = res.data.code;
      console.log(`   OTP Code (dev): ${otpCode}`);
    }
  } catch (e) {
    logTest('Send OTP (Login)', false, e.message);
  }

  // Test 5: Verify OTP for login
  if (otpCode) {
    try {
      const res = await request('POST', '/api/auth/verify-otp', {
        phoneNumber: testPhone,
        code: otpCode,
        type: 'login',
      });
      const passed = res.status === 200 && res.data.jwt;
      logTest('Verify OTP (Login)', passed, res.data.error?.message || '');
      
      if (res.data.jwt) {
        jwt = res.data.jwt;
        userId = res.data.user.id;
        console.log(`   JWT refreshed, User ID: ${userId}`);
      }
    } catch (e) {
      logTest('Verify OTP (Login)', false, e.message);
    }
  }

  // Test 6: Get Current User (authenticated)
  if (jwt) {
    try {
      const res = await request('GET', '/api/auth/me', null, jwt);
      const passed = res.status === 200 && res.data.id;
      logTest('Get Current User', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Get Current User', false, e.message);
    }

    // Test 7: Update Current User
    try {
      const res = await request('PUT', '/api/auth/me', {
        name: 'Updated User',
        about: 'Updated status',
      }, jwt);
      const passed = res.status === 200;
      logTest('Update Current User', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Update Current User', false, e.message);
    }
  }

  // ============ KEYS TESTS ============
  console.log('\n--- Encryption Keys Tests ---\n');

  if (jwt) {
    // Test 6: Upload Key Bundle
    try {
      const res = await request('POST', '/api/keys/bundle', {
        identityKey: 'test-identity-key-base64',
        signedPreKey: {
          keyId: 1,
          publicKey: 'test-signed-prekey-base64',
          signature: 'test-signature-base64',
        },
        oneTimePreKeys: [
          { keyId: 1, publicKey: 'test-onetime-key-1' },
          { keyId: 2, publicKey: 'test-onetime-key-2' },
        ],
      }, jwt);
      const passed = res.status === 200;
      logTest('Upload Key Bundle', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Upload Key Bundle', false, e.message);
    }

    // Test 7: Get Key Bundle
    try {
      const res = await request('GET', `/api/keys/bundle/${userId}`, null, jwt);
      const passed = res.status === 200 && res.data.identityKey;
      logTest('Get Key Bundle', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Get Key Bundle', false, e.message);
    }

    // Test 8: Add One-Time Keys
    try {
      const res = await request('POST', '/api/keys/onetime', {
        oneTimePreKeys: [
          { keyId: 100, publicKey: 'test-new-onetime-key' },
        ],
      }, jwt);
      const passed = res.status === 200;
      logTest('Add One-Time Keys', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Add One-Time Keys', false, e.message);
    }
  }

  // ============ FRIEND REQUEST TESTS ============
  console.log('\n--- Friend Request Tests ---\n');

  if (jwt) {
    // Test 9: Get Friend Requests
    try {
      const res = await request('GET', '/api/friend-requests?type=all', null, jwt);
      const passed = res.status === 200 && Array.isArray(res.data);
      logTest('Get Friend Requests', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Get Friend Requests', false, e.message);
    }

    // Test 10: Send Friend Request
    try {
      const res = await request('POST', '/api/friend-requests', {
        phoneNumber: '+15559876543',
        message: 'Hi! Let\'s connect',
      }, jwt);
      // Either success or user not found is acceptable for testing
      const passed = res.status === 200 || res.status === 404 || res.status === 400;
      logTest('Send Friend Request', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Send Friend Request', false, e.message);
    }
  }

  // ============ CONTACT TESTS ============
  console.log('\n--- Contact Tests ---\n');

  if (jwt) {
    // Test 11: Get Contacts
    try {
      const res = await request('GET', '/api/contacts', null, jwt);
      const passed = res.status === 200 && Array.isArray(res.data);
      logTest('Get Contacts', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Get Contacts', false, e.message);
    }
  }

  // ============ CONVERSATION TESTS ============
  console.log('\n--- Conversation Tests ---\n');

  if (jwt) {
    // Test 12: Get Conversations
    try {
      const res = await request('GET', '/api/conversations', null, jwt);
      const passed = res.status === 200 && Array.isArray(res.data);
      logTest('Get Conversations', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Get Conversations', false, e.message);
    }
  }

  // ============ FILES TESTS ============
  console.log('\n--- File Tests ---\n');

  let fileId = null;
  if (jwt) {
    // Test 13: Initialize File Upload
    try {
      const res = await request('POST', '/api/files/init', {
        fileName: 'test.txt',
        fileSize: 1024,
        mimeType: 'text/plain',
        totalChunks: 1,
      }, jwt);
      const passed = res.status === 200 && res.data.fileId;
      logTest('Initialize File Upload', passed, res.data.error?.message || '');
      
      if (res.data.fileId) {
        fileId = res.data.fileId;
        console.log(`   File ID: ${fileId}`);
      }
    } catch (e) {
      logTest('Initialize File Upload', false, e.message);
    }

    // Test 14: Upload File Chunk
    if (fileId) {
      try {
        const res = await request('POST', `/api/files/${fileId}/chunk`, {
          chunkIndex: 0,
          chunkData: 'dGVzdCBkYXRh', // base64 "test data"
          nonce: 'test-nonce',
        }, jwt);
        const passed = res.status === 200;
        logTest('Upload File Chunk', passed, res.data.error?.message || '');
      } catch (e) {
        logTest('Upload File Chunk', false, e.message);
      }

      // Test 15: Complete File Upload
      try {
        const res = await request('POST', `/api/files/${fileId}/complete`, null, jwt);
        const passed = res.status === 200;
        logTest('Complete File Upload', passed, res.data.error?.message || '');
      } catch (e) {
        logTest('Complete File Upload', false, e.message);
      }

      // Test 16: Get File Info
      try {
        const res = await request('GET', `/api/files/${fileId}`, null, jwt);
        const passed = res.status === 200;
        logTest('Get File Info', passed, res.data.error?.message || '');
      } catch (e) {
        logTest('Get File Info', false, e.message);
      }
    }
  }

  // ============ CALL TESTS ============
  console.log('\n--- Call Tests ---\n');

  if (jwt) {
    // Test 17: Get Call History
    try {
      const res = await request('GET', '/api/calls/history', null, jwt);
      const passed = res.status === 200 && Array.isArray(res.data);
      logTest('Get Call History', passed, res.data.error?.message || '');
    } catch (e) {
      logTest('Get Call History', false, e.message);
    }
  }

  // ============ SUMMARY ============
  console.log('\n' + '='.repeat(50));
  console.log('TEST SUMMARY');
  console.log('='.repeat(50));
  console.log(`✅ Passed: ${results.passed.length}`);
  console.log(`❌ Failed: ${results.failed.length}`);
  
  if (results.failed.length > 0) {
    console.log('\nFailed tests:');
    results.failed.forEach((f) => {
      console.log(`  - ${f.name}: ${f.details}`);
    });
  }
  
  console.log('\n🎉 API Testing Complete!');
}

runTests().catch(console.error);

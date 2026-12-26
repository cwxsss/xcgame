import { MongoMemoryServer } from 'mongodb-memory-server-core';

export async function createTestMongo(): Promise<MongoMemoryServer> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await MongoMemoryServer.create({
        // Tests use loopback TCP; do not require additional Unix socket permissions.
        instance: { args: process.platform === 'win32' ? [] : ['--nounixsocket'] },
      });
    } catch (error) {
      // Port discovery releases the socket before mongod binds; retry only that race.
      // On Windows the wrapper may only report mongod's listener exit code.
      const portCollision =
        error instanceof Error &&
        (/^Port "\d+" already in use$/.test(error.message) ||
          /^Instance closed unexpectedly with code "48" and signal "null"$/.test(error.message));
      if (!portCollision || attempt >= 3) {
        throw error;
      }
    }
  }
}

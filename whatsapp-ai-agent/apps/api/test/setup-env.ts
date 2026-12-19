// Entorno de pruebas: BD y Redis reales y aislados (waa_test, Redis db 1). Sin claves externas.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://waa:waa_dev_password@localhost:5432/waa_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1';
process.env.JWT_ACCESS_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.AI_DEBOUNCE_MS = '0';
process.env.LOG_LEVEL = 'silent';
process.env.STORAGE_DIR = require('path').join(require('os').tmpdir(), `waa-test-storage-${process.pid}`);
delete process.env.ANTHROPIC_API_KEY;
delete process.env.VOYAGE_API_KEY;
delete process.env.ELEVENLABS_API_KEY;

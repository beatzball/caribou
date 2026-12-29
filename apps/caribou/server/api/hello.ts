import { defineEventHandler } from 'nitro/h3';

export default defineEventHandler(() => ({
  message: 'Hello from caribou!',
  timestamp: new Date().toISOString(),
}));

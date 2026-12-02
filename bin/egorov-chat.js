#!/usr/bin/env node
const { openEgorov } = require('../open-egorov');

try {
  openEgorov();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

// Lets the asset scripts take their API keys from a .env file next to package.json
// (git ignores it) as well as from the terminal: ELEVENLABS_API_KEY=… and OPENAI_API_KEY=….
// A key set in the terminal wins. Import this first, before anything that reads a key.
import { existsSync } from 'node:fs';

const file = new URL('../.env', import.meta.url);
if (existsSync(file)) process.loadEnvFile(file);

const http = require('node:http');
const { timingSafeEqual } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT = __dirname;
const HOST = '127.0.0.1';
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'gemma3:1b';
const MAX_BODY_BYTES = 16 * 1024;
const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 1200;
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(value));
}

function allowLocalBrowserOrigin(request, response) {
  const origin = request.headers.origin;
  if (!origin) return true;

  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  const sameOriginBehindProxy = parsedOrigin.host === request.headers.host &&
    ['http:', 'https:'].includes(parsedOrigin.protocol);
  const localDevelopmentOrigin = parsedOrigin.protocol === 'http:' &&
    ['localhost', '127.0.0.1'].includes(parsedOrigin.hostname);
  if (!sameOriginBehindProxy && !localDevelopmentOrigin) {
    return false;
  }

  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  response.setHeader('Access-Control-Max-Age', '600');
  response.setHeader('Vary', 'Origin');
  return true;
}

function isAuthorizedDemoRequest(request) {
  const password = process.env.DEMO_PASSWORD;
  if (!password) return true;

  const authorization = request.headers.authorization || '';
  if (!authorization.startsWith('Basic ')) return false;

  const credentials = Buffer.from(authorization.slice(6), 'base64').toString('utf8');
  const expected = Buffer.from(`${process.env.DEMO_USER || 'demo'}:${password}`);
  const provided = Buffer.from(credentials);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function readJsonBody(request) {
  if (Number(request.headers['content-length']) > MAX_BODY_BYTES) {
    throw new HttpError(413, 'The chat request is too large.');
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, 'The chat request is too large.');
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'The chat request must contain valid JSON.');
  }
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    throw new HttpError(400, `Send between 1 and ${MAX_MESSAGES} chat messages.`);
  }

  const validated = messages.map(message => {
    if (!message || !['user', 'assistant'].includes(message.role) ||
        typeof message.text !== 'string' || !message.text.trim() ||
        message.text.length > MAX_MESSAGE_LENGTH) {
      throw new HttpError(400, 'A chat message is invalid or too long.');
    }
    return { role: message.role, text: message.text.trim() };
  });

  if (validated[validated.length - 1].role !== 'user') {
    throw new HttpError(400, 'The last chat message must be from the user.');
  }
  return validated;
}

function buildPrompt(messages) {
  const latestMessage = messages[messages.length - 1].text;
  const likelyTagalog = /\b(ako|ko|ikaw|ka|po|opo|hindi|huwag|wag|salamat|kumusta|kamusta|gusto|lungkot|pagod|takot|nahihirapan|mabuhay|sarili|sana|namin|kami|nila|kayo|siya|ito|iyon|ba|dahil|pero|at|ang|ng|sa|na|may)\b/i.test(latestMessage);
  const languageInstruction = likelyTagalog
    ? 'Reply only in Tagalog/Filipino for this message. Do not switch to English.'
    : 'Reply in the same language as the latest user message.';

  return `You are MindCare, a warm and respectful mental-wellness support companion.
${languageInstruction}
Listen carefully, acknowledge the user's feelings, and offer gentle, practical support without assumptions.
You are not a therapist, doctor, or emergency service. Do not diagnose, prescribe medication, or claim professional expertise. For urgent danger or possible self-harm, encourage contacting local emergency services and a trusted person immediately. Do not invent hotline numbers.
  Reply in no more than 3 short sentences. Do not use lists or markdown. Be empathetic and conversational, and do not promise confidentiality.`;
}

async function getLocalModelStatus() {
  let response;
  try {
    response = await fetch(`${OLLAMA_URL}/api/tags`, {
      signal: AbortSignal.timeout(2500)
    });
  } catch {
    return {
      ready: false,
      model: OLLAMA_MODEL,
      message: 'Ollama is not running. Start Ollama, then check again. / Hindi tumatakbo ang Ollama. Buksan ito at subukan muli.'
    };
  }

  if (!response.ok) {
    return {
      ready: false,
      model: OLLAMA_MODEL,
      message: `Ollama returned HTTP ${response.status}. Restart Ollama and try again.`
    };
  }

  let result;
  try {
    result = await response.json();
  } catch {
    return {
      ready: false,
      model: OLLAMA_MODEL,
      message: 'Ollama returned an unreadable model list. Restart Ollama and try again.'
    };
  }

  const models = Array.isArray(result.models) ? result.models : [];
  const ready = models.some(model => model.name === OLLAMA_MODEL || model.model === OLLAMA_MODEL);
  return {
    ready,
    model: OLLAMA_MODEL,
    message: ready
      ? ''
      : `The local model ${OLLAMA_MODEL} is not downloaded yet. Run "ollama pull ${OLLAMA_MODEL}" and check again. / I-download muna ang local model gamit ang "ollama pull ${OLLAMA_MODEL}".`
  };
}

async function generateReply(messages) {
  if (!/^[a-zA-Z0-9._:-]+$/.test(OLLAMA_MODEL)) {
    throw new HttpError(500, 'OLLAMA_MODEL contains invalid characters.');
  }

  let providerResponse;
  try {
    providerResponse = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [
          { role: 'system', content: buildPrompt(messages) },
          ...messages.map(message => ({
            role: message.role,
            content: message.text
          }))
        ],
        stream: false,
        options: { num_predict: 180, temperature: 0.6 }
      }),
      signal: AbortSignal.timeout(300000)
    });
  } catch (error) {
    const reason = error && error.cause && error.cause.code
      ? error.cause.code
      : error && error.name
        ? error.name
        : 'NetworkError';
    console.error(`Ollama connection failed: ${reason}`);
    if (error && error.name === 'TimeoutError') {
      throw new HttpError(504, 'The local AI took too long to reply. Please try again.');
    }
    throw new HttpError(503, 'Could not reach Ollama. Start Ollama and make sure the local model is installed.');
  }

  if (!providerResponse.ok) {
    let details = '';
    try {
      const errorResult = await providerResponse.json();
      details = typeof errorResult.error === 'string' ? errorResult.error : '';
    } catch {
      details = '';
    }
    console.error(`Ollama returned HTTP ${providerResponse.status}.`);
    if (providerResponse.status === 404 || /model .* not found/i.test(details)) {
      throw new HttpError(503, `The local model ${OLLAMA_MODEL} is missing. Run "ollama pull ${OLLAMA_MODEL}" and try again.`);
    }
    throw new HttpError(502, details || `Ollama could not complete the request (HTTP ${providerResponse.status}).`);
  }

  let result;
  try {
    result = await providerResponse.json();
  } catch {
    throw new HttpError(502, 'Ollama returned an unreadable response.');
  }

  const reply = typeof result.message?.content === 'string' ? result.message.content.trim() : '';
  if (!reply) {
    throw new HttpError(502, 'The local AI did not return a text reply.');
  }
  return reply;
}

async function serveStatic(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end('Method not allowed');
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400);
    response.end('Invalid path');
    return;
  }
  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^[/\\]+/, '');
  const filePath = path.resolve(ROOT, relativePath);
  if (filePath !== ROOT && !filePath.startsWith(`${ROOT}${path.sep}`)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    const file = await fs.readFile(filePath);
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(request.method === 'HEAD' ? undefined : file);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error;
    response.writeHead(404);
    response.end('Not found');
  }
}

function createServer() {
  return http.createServer(async (request, response) => {
    const url = new URL(request.url, `http://${HOST}`);
    if (url.pathname === '/api/status' || url.pathname === '/api/chat') {
      if (!allowLocalBrowserOrigin(request, response)) {
        sendJson(response, 403, { error: 'Only local browser origins can access the MindCare API.' });
        return;
      }
      if (request.method === 'OPTIONS') {
        response.writeHead(204, { Allow: 'GET, POST, OPTIONS' });
        response.end();
        return;
      }
    }

    if (!isAuthorizedDemoRequest(request)) {
      response.writeHead(401, {
        'WWW-Authenticate': 'Basic realm="MindCare school demo", charset="UTF-8"',
        'Cache-Control': 'no-store'
      });
      response.end('Authentication required.');
      return;
    }

    if (url.pathname === '/api/status') {
      if (request.method !== 'GET') {
        response.writeHead(405, { Allow: 'GET' });
        response.end('Method not allowed');
        return;
      }
      sendJson(response, 200, await getLocalModelStatus());
      return;
    }

    if (url.pathname === '/api/chat') {
      if (request.method !== 'POST') {
        response.writeHead(405, { Allow: 'POST' });
        response.end('Method not allowed');
        return;
      }
      if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
        sendJson(response, 415, { error: 'The chat request must use JSON.' });
        return;
      }

      try {
        const body = await readJsonBody(request);
        const messages = validateMessages(body && body.messages);
        const reply = await generateReply(messages);
        sendJson(response, 200, { reply });
      } catch (error) {
        const status = error instanceof HttpError ? error.status : 500;
        const message = error instanceof HttpError ? error.message : 'The chat service encountered an unexpected error.';
        if (!(error instanceof HttpError)) console.error('Chat service error:', error);
        sendJson(response, status, { error: message });
      }
      return;
    }

    try {
      await serveStatic(request, response, url.pathname);
    } catch (error) {
      console.error('Static file error:', error);
      response.writeHead(500);
      response.end('Could not serve this file.');
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  createServer().listen(port, HOST, () => {
    console.log(`MindCare is available at http://${HOST}:${port}`);
  });
}

module.exports = { buildPrompt, createServer, validateMessages };

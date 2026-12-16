const http = require('node:http');
const { checkout } = require('./cart');

function log(level, message) {
  const ts = new Date().toISOString();
  console.log(`${ts} ${level} [checkout] ${message}`);
}

function createServer() {
  return http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/api/checkout') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'NOT_FOUND' }));
      return;
    }
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        const { cart, address } = JSON.parse(body || '{}');
        log('INFO', `POST /api/checkout country=${address && address.country} items=${cart && cart.items ? cart.items.length : 0}`);
        const order = checkout(cart, address);
        log('INFO', `order completed total=${order.total} shipping=${order.shipping}`);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(order));
      } catch (err) {
        log('ERROR', `POST /api/checkout failed: ${err.message}`);
        console.error(err.stack);
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  createServer().listen(port, () => log('INFO', `shoplite listening on :${port}`));
}

module.exports = { createServer };

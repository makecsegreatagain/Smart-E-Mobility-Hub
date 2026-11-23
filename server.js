const { createServer } = require('./src/server');

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const operatorEmails = (process.env.OPERATOR_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
  createServer({ ephemeral: process.env.DEMO_EPHEMERAL === '1', requireAuth: true, operatorEmails }).listen(port, '127.0.0.1', () => console.log(`Smart E-Mobility UI: http://127.0.0.1:${port}`));
}

module.exports = require('./src/server');
